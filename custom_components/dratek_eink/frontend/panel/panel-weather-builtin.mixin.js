// Vestavěné počasí (Open-Meteo, bez API klíče): panelová polovina backendu weather_source.py.
//
// Vazba "builtin:weather" není entita Home Assistantu. Hodnoty, ikona a předpověď se berou z websocket
// příkazu dratek_eink/weather/builtin (stejná 10minutová cache, z jaké kreslí automatické obnovení),
// takže náhled odpovídá tomu, co displej dostane. Totéž platí, když je navázaná weather.* entita
// nedostupná (typicky Met.no na hostiteli s obsazeným portem 5353).

export const BUILTIN_WEATHER_ID = "builtin:weather";
const CACHE_MS = 600000;
const RETRY_MS = 60000;

export const weatherBuiltinMixin = {
  _isBuiltinWeather(binding) {
    return String(binding || "").trim() === BUILTIN_WEATHER_ID;
  },

  // weather.* entita, která chybí nebo hlásí unavailable/unknown.
  _weatherEntityUnavailable(entityId) {
    const id = String(entityId || "");
    if (!id.startsWith("weather.")) return false;
    const state = this._hass?.states?.[id];
    return !state || ["unavailable", "unknown", ""].includes(String(state.state).toLowerCase());
  },

  // Platí vestavěný zdroj pro tuto vazbu? (priorita: funkční entita > vestavěný zdroj)
  _builtinWeatherApplies(binding) {
    return this._isBuiltinWeather(binding) || this._weatherEntityUnavailable(binding);
  },

  _hasAvailableWeatherEntity() {
    return Object.keys(this._hass?.states || {}).some((id) => id.startsWith("weather.") && !this._weatherEntityUnavailable(id));
  },

  // Data z cache; když chybí nebo jsou stará, na pozadí se dotáhnou a panel se překreslí.
  _builtinWeather() {
    const cache = (this._builtinWeatherCache ||= { at: 0, data: null, pending: false, failedAt: 0 });
    const now = Date.now();
    if (!cache.pending && now - cache.at > CACHE_MS && now - cache.failedAt > RETRY_MS && this._hass?.callWS) {
      cache.pending = true;
      Promise.resolve()
        .then(() => this._hass.callWS({ type: "dratek_eink/weather/builtin" }))
        .then((result) => {
          if (result?.available) {
            cache.data = result;
            cache.at = Date.now();
            this._scheduleTemplateDataRepaint?.();
          } else {
            cache.failedAt = Date.now();
          }
        })
        .catch(() => { cache.failedAt = Date.now(); })
        .finally(() => { cache.pending = false; });
    }
    return cache.data;
  },

  _builtinWeatherEntries(kind = "daily") {
    const data = this._builtinWeather();
    const rows = kind === "hourly" ? data?.hourly : data?.daily;
    return Array.isArray(rows) && rows.length ? rows : null;
  },

  // Text jednoho údaje stejně jako backend (automation.py _builtin_weather_text); undefined = nemáme ho.
  _builtinWeatherText(kind, normalizedLabel = "") {
    const current = this._builtinWeather()?.current;
    if (!current) return undefined;
    const number = (value) => (Number.isFinite(Number(value)) && value !== null
      ? new Intl.NumberFormat("cs-CZ", { maximumFractionDigits: 2 }).format(Number(value)) : "");
    if (kind === "weather") return this._weatherConditionLabel(current.condition) || undefined;
    let text = "";
    if (kind === "temperature" || normalizedLabel.includes("teplot")) text = number(current.temperature) && `${number(current.temperature)} °C`;
    else if (kind === "humidity") text = number(current.humidity) && `${number(current.humidity)} %`;
    else if (kind === "wind_speed") text = number(current.wind_speed) && `${number(current.wind_speed)} km/h`;
    else if (kind === "pressure") text = number(current.pressure) && `${number(current.pressure)} hPa`;
    return text || undefined;
  },
};
