// First-run guide (DESIGN.md chapter 5): five short steps, one question per screen,
// a recommended default everywhere, a Back button and never a technical word.
//
// It opens by itself when a completed scan finds no display and the guide was never
// finished or skipped, and again from the help button in the rail. Everything it
// does goes through the panel's existing actions (_scan, _saveDeviceName,
// _openDisplaySettings), so it adds no new backend behaviour.

const STEPS = 5;
const SEARCH_TIMEOUT_MS = 60000;

export const wizardMixin = {
  _wizardDone() {
    return this._loadUiPreference?.("wizard-done", "0") === "1";
  },

  _openWizard() {
    this._wizardOpen = true;
    this._wizardStep = 0;
    this._wizardPick = this._wizardPick || "gateway";
    this._wizardNames = {};
    this._render();
    this._paint();
  },

  _closeWizard(finished = true) {
    this._wizardOpen = false;
    window.clearTimeout(this._wizardTimer);
    if (finished) this._saveUiPreference?.("wizard-done", "1");
    this._render();
    this._paint();
  },

  // Called from every render: decides whether the guide should appear on its own.
  _wizardAutoStart() {
    if (this._wizardOpen || this._wizardAutoChecked) return;
    const result = this._result;
    const fresh = result && Object.prototype.hasOwnProperty.call(result, "scanner_count");
    if (!fresh || this._loading) return;
    this._wizardAutoChecked = true;
    if (!this._wizardDone() && !(result.devices || []).length) {
      this._wizardOpen = true;
      this._wizardStep = 0;
      this._wizardPick = "gateway";
      this._wizardNames = {};
    }
  },

  _wizardGo(step) {
    this._wizardStep = Math.max(0, Math.min(STEPS - 1, step));
    window.clearTimeout(this._wizardTimer);
    if (this._wizardStep === 2) {
      this._wizardSearchStartedAt = Date.now();
      this._scan?.({ background: false });
      this._wizardTimer = window.setTimeout(() => {
        if (this._wizardOpen && this._wizardStep === 2) {
          this._render();
          this._paint();
        }
      }, SEARCH_TIMEOUT_MS + 500);
    }
    this._render();
    this._paint();
  },

  _renderWizard() {
    this._wizardAutoStart();
    if (!this._wizardOpen) return "";
    const step = this._wizardStep || 0;
    const devices = this._result?.devices || [];
    const dots = `<div class="wiz-dots" aria-label="Krok ${step + 1} z ${STEPS}">${[...Array(STEPS)].map((_, i) => `<i class="${i <= step ? "on" : ""}"></i>`).join("")}</div>`;
    let body = "";
    let back = step > 0 && step < STEPS - 1;
    let next = "";
    if (step === 0) {
      body = `<span class="wiz-badge"><ha-icon icon="mdi:monitor"></ha-icon></span><h2 id="wizTitle">Vítejte u DRÁTEK eInk</h2>
        <p>Za pár minut uvidíte na displeji svůj první obsah. Nemusíte nic programovat, provedeme vás krok za krokem.</p>`;
      next = `<button type="button" class="studio-btn is-primary-soft is-big" data-wizard-next>Začít</button>`;
    } else if (step === 1) {
      const pick = this._wizardPick || "gateway";
      const choice = (id, icon, title, text, tag = "") => `<button type="button" class="wiz-choice ${pick === id ? "on" : ""}" role="radio" aria-checked="${pick === id}" data-wizard-pick="${id}"><ha-icon icon="${icon}"></ha-icon><span><b>${title}</b>${tag}<small>${text}</small></span></button>`;
      body = `<h2 id="wizTitle">Jak budete displeje ovládat?</h2><p>Neváhejte vybrat, později to můžete změnit.</p>
        <div class="wiz-choices" role="radiogroup" aria-label="Způsob připojení">
          ${choice("gateway", "mdi:router-wireless", "Mám gateway DRÁTEK", "Dosah přes celý dům, spolehlivé. Najdeme ji v síti.", `<em class="wiz-tag">Doporučeno</em>`)}
          ${choice("bluetooth", "mdi:bluetooth", "Použít Bluetooth v Home Assistantu", "Bez gatewaye, displej musí být do 10 metrů.")}
          ${choice("unknown", "mdi:help-circle-outline", "Zatím nevím", "Zkusíme to přes Bluetooth, gateway můžete přidat později.")}
        </div>`;
      next = `<button type="button" class="studio-btn is-primary-soft is-big" data-wizard-next>Pokračovat</button>`;
    } else if (step === 2) {
      const waited = Date.now() - (this._wizardSearchStartedAt || Date.now());
      const timedOut = !devices.length && !this._loading && waited >= SEARCH_TIMEOUT_MS;
      if (timedOut) {
        body = `<span class="wiz-badge is-warn"><ha-icon icon="mdi:alert-circle-outline"></ha-icon></span><h2 id="wizTitle">Nenašli jsme žádný displej</h2>
          <p>Zkontrolujte, že má displej nabitou baterii a je do 10 metrů od ${this._wizardPick === "gateway" ? "gatewaye" : "Home Assistantu"}. Pak to zkuste znovu.</p>`;
        next = `<button type="button" class="studio-btn is-primary-soft is-big" data-wizard-retry>Hledat znovu</button>`;
      } else {
        body = `<span class="wiz-radar" aria-hidden="true"><i></i><i></i><ha-icon icon="mdi:radar"></ha-icon></span><h2 id="wizTitle">Hledáme vaše displeje…</h2>
          <p class="wiz-count" aria-live="polite">${devices.length ? `Nalezeno: <b>${devices.length}</b>` : "Zatím jsme nic nenašli."}</p>
          <p>Na displeji není potřeba nic dělat, hlásí se sám. Hledání trvá asi 30 sekund.</p>`;
        next = devices.length ? `<button type="button" class="studio-btn is-primary-soft is-big" data-wizard-next>Pokračovat</button>` : "";
      }
    } else if (step === 3) {
      body = `<h2 id="wizTitle">Pojmenujte displeje</h2><p>Název vám pomůže poznat displej v seznamu, například „Ceník dílna“.</p>
        <div class="wiz-names">${devices.slice(0, 8).map((device) => {
          const key = String(device.address || "");
          const value = this._wizardNames?.[key] ?? (device.display_name || "");
          return `<label class="wiz-name"><span>${this._escape(device.physical_code || device.model || "Displej")}</span><input type="text" data-wizard-name="${this._escape(key)}" value="${this._escape(value)}" placeholder="Například Kuchyň" aria-label="Název displeje ${this._escape(device.physical_code || "")}"></label>`;
        }).join("")}</div>`;
      next = `<button type="button" class="studio-btn is-primary-soft is-big" data-wizard-save-names>Pokračovat</button>`;
    } else {
      body = `<span class="wiz-badge is-ok"><ha-icon icon="mdi:check-circle-outline"></ha-icon></span><h2 id="wizTitle">Hotovo!</h2>
        <p>Displeje jsou připravené. Teď vyberte, co se na prvním z nich má zobrazit.</p>`;
      next = `<button type="button" class="studio-btn is-primary-soft is-big" data-wizard-finish>Vybrat první obsah</button>`;
    }
    return `<div class="wizard-backdrop" data-wizard-backdrop>
      <section class="wizard" role="alertdialog" aria-modal="true" aria-labelledby="wizTitle">
        <header class="wiz-top">${dots}</header>
        <div class="wiz-body">${body}</div>
        <footer class="wiz-actions">${back ? `<button type="button" class="studio-btn is-text" data-wizard-back><ha-icon icon="mdi:arrow-left"></ha-icon>Zpět</button>` : step < STEPS - 1 ? `<button type="button" class="studio-btn is-text" data-wizard-skip>Přeskočit</button>` : "<span></span>"}${next}</footer>
      </section>
    </div>`;
  },

  _bindWizard() {
    const root = this.shadowRoot;
    root.querySelectorAll("[data-wizard-skip]").forEach((b) => b.addEventListener("click", () => this._closeWizard(true)));
    root.querySelectorAll("[data-wizard-back]").forEach((b) => b.addEventListener("click", () => this._wizardGo((this._wizardStep || 0) - 1 === 2 ? 1 : (this._wizardStep || 0) - 1)));
    root.querySelectorAll("[data-wizard-next]").forEach((b) => b.addEventListener("click", () => this._wizardGo((this._wizardStep || 0) + 1)));
    root.querySelectorAll("[data-wizard-retry]").forEach((b) => b.addEventListener("click", () => this._wizardGo(2)));
    root.querySelectorAll("[data-wizard-pick]").forEach((b) => b.addEventListener("click", () => {
      this._wizardPick = b.dataset.wizardPick;
      this._render();
      this._paint();
    }));
    root.querySelectorAll("[data-wizard-name]").forEach((input) => input.addEventListener("input", () => {
      this._wizardNames = { ...(this._wizardNames || {}), [input.dataset.wizardName]: input.value };
    }));
    root.querySelectorAll("[data-wizard-save-names]").forEach((b) => b.addEventListener("click", async () => {
      const names = this._wizardNames || {};
      for (const [address, name] of Object.entries(names)) {
        if (String(name || "").trim()) await this._saveDeviceName?.(address, String(name).trim());
      }
      this._wizardGo(4);
    }));
    root.querySelectorAll("[data-wizard-finish]").forEach((b) => b.addEventListener("click", async () => {
      const first = (this._result?.devices || [])[0];
      this._closeWizard(true);
      if (first) await this._openDisplaySettings?.(first.address);
    }));
    root.querySelectorAll("[data-wizard-backdrop]").forEach((backdrop) => backdrop.addEventListener("keydown", (event) => {
      if (event.key === "Escape") this._closeWizard(true);
    }));
  },
};

export const WIZARD_CSS = `
.wizard-backdrop{position:fixed;inset:0;z-index:620;display:grid;place-items:center;padding:var(--s4);background:rgba(5,25,28,.6);backdrop-filter:blur(3px)}
.wizard{display:block;width:min(620px,100%);max-height:calc(100vh - 32px);overflow:auto;padding:var(--s6);border-radius:var(--r-l);background:var(--surface);color:var(--text);box-shadow:var(--shadow-3)}
.wiz-top{display:block;margin-bottom:var(--s5)}
.wiz-dots{display:flex;gap:6px}
.wiz-dots i{flex:1;height:6px;border-radius:3px;background:var(--line)}
.wiz-dots i.on{background:var(--primary)}
.wiz-body{display:grid;justify-items:stretch;gap:var(--s3);text-align:left;min-height:200px;align-content:start}
.wiz-body:has(.wiz-badge){justify-items:center;text-align:center;align-content:center}
.wiz-body h2{margin:0;font-size:var(--fs-xl);line-height:1.3;font-weight:700;text-transform:none;letter-spacing:0;color:var(--text)}
.wiz-body:has(.wiz-badge) h2{font-size:26px;line-height:1.2}
.wiz-body p{margin:0;font-size:var(--fs-m);color:var(--text-2);max-width:46ch}
.wiz-body:has(.wiz-badge) p{max-width:46ch}
.wiz-body h2+p{margin-bottom:var(--s3)}
.wiz-badge{display:grid;place-items:center;width:84px;height:84px;border-radius:50%;background:var(--primary-soft);color:var(--primary)}
.wiz-badge.is-ok{background:var(--ok-soft);color:var(--ok)}.wiz-badge.is-warn{background:var(--warn-soft);color:var(--warn)}
.wiz-badge ha-icon{--mdc-icon-size:40px}
.wiz-radar{position:relative;display:grid;place-items:center;justify-self:center;width:120px;height:120px;margin:var(--s5) 0;border-radius:50%;border:3px solid var(--primary);color:var(--primary)}
.wiz-radar ha-icon{--mdc-icon-size:40px}
.wiz-radar i{position:absolute;inset:-3px;border-radius:50%;border:3px solid var(--primary);opacity:0;animation:wiz-ping 1.8s ease-out infinite}
.wiz-radar i:nth-child(2){animation-delay:.9s}
@keyframes wiz-ping{0%{transform:scale(.8);opacity:.7}100%{transform:scale(1.7);opacity:0}}
.wiz-count{font-size:var(--fs-s)!important;color:var(--text-2)!important;text-align:center;max-width:none!important}
.wiz-choices{display:grid;gap:var(--s3);width:100%;text-align:left}
.wiz-choice{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:var(--s4);min-height:0;padding:var(--s4);border:2px solid var(--line);border-radius:var(--r-m);background:var(--surface);color:var(--text);box-shadow:none;text-align:left;font-weight:400}
.wiz-choice ha-icon{display:grid;place-items:center;box-sizing:content-box;width:28px;height:28px;padding:14px;border-radius:var(--r-m);background:var(--primary-soft);color:var(--primary);--mdc-icon-size:28px}
.wiz-choice b{font-size:var(--fs-m)}.wiz-choice small{display:block;font-size:var(--fs-s);color:var(--text-2)}
.wiz-choice:hover{border-color:var(--primary)}
.wiz-choice.on{border-color:var(--primary);background:var(--primary-soft)}
.wiz-choice.on ha-icon{background:var(--surface)}
.wiz-tag{margin-left:var(--s2);padding:3px 10px 3px 8px;border-radius:var(--r-pill);background:var(--primary-soft);color:var(--primary-ink);font-size:var(--fs-xs);font-style:normal;font-weight:700}
.wiz-choice.on .wiz-tag{background:var(--surface)}
.wiz-names{display:grid;gap:var(--s4);width:100%;text-align:left}
.wiz-name{display:grid;gap:6px;font-size:var(--fs-s);font-weight:700;color:var(--text)}
.wiz-name input{height:48px;padding:0 var(--s3);border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface);color:var(--text);font:inherit;font-size:var(--fs-m);font-weight:400}
.wiz-actions{display:flex;justify-content:space-between;align-items:center;gap:var(--s3);margin-top:var(--s6)}
.wiz-actions .studio-btn{height:44px;font-size:var(--fs-m)}
.wiz-actions .studio-btn.is-big{height:52px;font-size:var(--fs-l)}
`;
