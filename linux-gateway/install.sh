#!/usr/bin/env bash
# DRATEK Gateway PRO - installer for Raspberry Pi OS / Debian.
#
#   sudo ./install.sh install     first installation (or reinstall)
#   sudo ./install.sh update      install this directory as a new release; rolls back by itself if it does not start
#   sudo ./install.sh rollback    go back to the previous release
#   sudo ./install.sh status      releases, service state, health check
#   sudo ./install.sh token       print the pairing token
#   sudo ./install.sh uninstall   remove program and service (keeps /var/lib/dratek-gateway unless --purge)
#
# Needs root only to install; the service itself runs as the unprivileged user
# "dratek-gateway" and reaches BlueZ through D-Bus (group "bluetooth").
# Options: --no-apt (do not install OS packages), --purge (with uninstall), DRY_RUN=1 (print, change nothing).
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/dratek-gateway}"
STATE_DIR="${STATE_DIR:-/var/lib/dratek-gateway}"
ETC_DIR="${ETC_DIR:-/etc/dratek-gateway}"
UNIT_PATH="${UNIT_PATH:-/etc/systemd/system/dratek-gateway.service}"
SERVICE_USER="dratek-gateway"
KEEP_RELEASES=3
PORT="${DRATEK_GATEWAY_PORT:-8080}"
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DRY_RUN="${DRY_RUN:-0}"
USE_APT=1
PURGE=0

log()  { printf '==> %s\n' "$*"; }
die()  { printf 'CHYBA: %s\n' "$*" >&2; exit 1; }
run()  { if [ "$DRY_RUN" = 1 ]; then printf '[dry-run] %s\n' "$*"; else "$@"; fi; }

COMMAND="${1:-}"; shift || true
for arg in "$@"; do
  case "$arg" in
    --no-apt) USE_APT=0 ;;
    --purge) PURGE=1 ;;
    *) die "neznamy parametr: $arg" ;;
  esac
done

need_root() { [ "$DRY_RUN" = 1 ] || [ "$(id -u)" -eq 0 ] || die "spustte pres sudo"; }

version() { sed -n 's/^SERVICE_VERSION = "\(.*\)"/\1/p' "$SRC_DIR/dratek_gateway/const.py"; }

check_python() {
  command -v python3 >/dev/null || die "python3 nenalezen"
  python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)' || die "je potreba Python 3.11 nebo novejsi"
}

install_os_packages() {
  [ "$USE_APT" = 1 ] || return 0
  log "OS balicky: python3-venv, bluez, curl"
  run apt-get update -qq
  run apt-get install -y --no-install-recommends python3-venv bluez curl
}

ensure_user() {
  if ! id "$SERVICE_USER" >/dev/null 2>&1; then
    log "vytvarim systemoveho uzivatele $SERVICE_USER"
    run useradd --system --home-dir "$STATE_DIR" --shell /usr/sbin/nologin "$SERVICE_USER"
  fi
  getent group bluetooth >/dev/null || run groupadd --system bluetooth
  run usermod -aG bluetooth "$SERVICE_USER"
}

current_release() { readlink -f "$APP_DIR/current" 2>/dev/null || true; }

health_check() {
  local tries=30
  while [ $tries -gt 0 ]; do
    if curl -fsS --max-time 3 "http://127.0.0.1:${PORT}/api/status" 2>/dev/null | grep -q '"chip":"dratekpro"'; then
      return 0
    fi
    sleep 1; tries=$((tries - 1))
  done
  return 1
}

switch_to() {   # atomically point "current" at a release directory
  local target="$1"
  run ln -sfn "$target" "$APP_DIR/current.new"
  run mv -T "$APP_DIR/current.new" "$APP_DIR/current"
}

prune_old_releases() {
  [ "$DRY_RUN" = 1 ] && return 0
  local keep_cur; keep_cur="$(current_release)"
  ls -1dt "$APP_DIR"/releases/*/ 2>/dev/null | tail -n +$((KEEP_RELEASES + 1)) | while read -r dir; do
    dir="${dir%/}"
    [ "$dir" = "$keep_cur" ] || [ "$dir" = "$(cat "$APP_DIR/previous" 2>/dev/null)" ] || rm -rf "$dir"
  done
}

deploy_release() {
  local ver stamp rel
  ver="$(version)"; [ -n "$ver" ] || die "nelze zjistit verzi"
  stamp="$(date +%Y%m%d-%H%M%S)"
  rel="$APP_DIR/releases/${ver}-${stamp}"
  log "nova verze $ver -> $rel"
  run install -d -m 0755 "$APP_DIR/releases"
  run install -d -m 0755 "$rel"
  run cp -r "$SRC_DIR/dratek_gateway" "$rel/dratek_gateway"
  run cp "$SRC_DIR/requirements.txt" "$SRC_DIR/README.md" "$SRC_DIR/INSTALL.md" "$rel/"
  run python3 -m venv "$rel/venv"
  run "$rel/venv/bin/pip" install --quiet --disable-pip-version-check -r "$rel/requirements.txt"
  if [ "$DRY_RUN" != 1 ]; then
    "$rel/venv/bin/python" - <<'PY'
import importlib
for name in ("aiohttp", "bleak", "zeroconf"):
    importlib.import_module(name)
PY
    find "$rel" -name __pycache__ -prune -exec rm -rf {} + 2>/dev/null || true
    chown -R root:root "$rel"
  fi
  NEW_RELEASE="$rel"
}

install_config_and_unit() {
  run install -d -m 0750 -o root -g "$SERVICE_USER" "$ETC_DIR"
  if [ ! -e "$ETC_DIR/gateway.env" ]; then
    run install -m 0640 -o root -g "$SERVICE_USER" "$SRC_DIR/packaging/gateway.env.example" "$ETC_DIR/gateway.env"
  fi
  run install -d -m 0750 -o "$SERVICE_USER" -g "$SERVICE_USER" "$STATE_DIR"
  run install -m 0644 "$SRC_DIR/packaging/dratek-gateway.service" "$UNIT_PATH"
  run systemctl daemon-reload
  run systemctl enable dratek-gateway.service
}

show_token() {
  log "parovaci token (zadejte ho jednou v Home Assistantu; nikam ho neukladejte do URL):"
  run runuser -u "$SERVICE_USER" -- env DRATEK_GATEWAY_STATE_DIR="$STATE_DIR" \
    PYTHONPATH="$APP_DIR/current" "$APP_DIR/current/venv/bin/python" -m dratek_gateway show-token
}

do_install() {
  need_root; check_python
  install_os_packages; ensure_user
  local old; old="$(current_release)"
  NEW_RELEASE=""
  deploy_release
  install_config_and_unit
  [ -n "$old" ] && run sh -c "printf '%s' '$old' > '$APP_DIR/previous'"
  switch_to "$NEW_RELEASE"
  run systemctl restart dratek-gateway.service
  if [ "$DRY_RUN" = 1 ]; then return 0; fi
  if health_check; then
    log "sluzba bezi"
    prune_old_releases
    show_token
    log "Dalsi krok: v Home Assistantu pridejte DRATEK Gateway PRO (hledani v siti nebo rucne http://<ip-pi>:${PORT})."
  else
    journalctl -u dratek-gateway.service -n 30 --no-pager || true
    if [ -n "$old" ] && [ -d "$old" ]; then
      log "nova verze nenastartovala, vracim predchozi"
      switch_to "$old"; systemctl restart dratek-gateway.service
    fi
    die "sluzba nenastartovala (vypis vyse)"
  fi
}

do_rollback() {
  need_root
  local prev; prev="$(cat "$APP_DIR/previous" 2>/dev/null || true)"
  [ -n "$prev" ] && [ -d "$prev" ] || die "neni se kam vratit (zadna predchozi verze)"
  local cur; cur="$(current_release)"
  log "navrat na $prev"
  switch_to "$prev"
  run sh -c "printf '%s' '$cur' > '$APP_DIR/previous'"
  run systemctl restart dratek-gateway.service
  [ "$DRY_RUN" = 1 ] || { health_check && log "sluzba bezi (verze z $prev)" || die "sluzba po navratu nenastartovala"; }
}

do_status() {
  echo "aktualni:  $(current_release)"
  echo "predchozi: $(cat "$APP_DIR/previous" 2>/dev/null || echo -)"
  systemctl --no-pager --lines=0 status dratek-gateway.service || true
  if curl -fsS --max-time 3 "http://127.0.0.1:${PORT}/api/status" >/dev/null 2>&1; then echo "HTTP: odpovida"; else echo "HTTP: neodpovida"; fi
}

do_uninstall() {
  need_root
  run systemctl disable --now dratek-gateway.service || true
  run rm -f "$UNIT_PATH"
  run systemctl daemon-reload
  run rm -rf "$APP_DIR"
  if [ "$PURGE" = 1 ]; then
    run rm -rf "$STATE_DIR" "$ETC_DIR"
    run userdel "$SERVICE_USER" || true
    log "odstraneno vcetne stavu a tokenu"
  else
    log "ponechano: $STATE_DIR (stav, token, identita) a $ETC_DIR; --purge je smaze"
  fi
}

case "$COMMAND" in
  install|update) do_install ;;
  rollback) do_rollback ;;
  status) do_status ;;
  token) need_root; show_token ;;
  uninstall) do_uninstall ;;
  *) sed -n '2,13p' "${BASH_SOURCE[0]}"; exit 2 ;;
esac
