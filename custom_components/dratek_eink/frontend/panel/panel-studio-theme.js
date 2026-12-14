// DRATEK Studio theme: the left navigation rail, softer cards and the new
// overview cards. It is a style layer on top of the existing panel markup, so
// every screen keeps working while the look is replaced; it is appended after
// the panel's own CSS and therefore wins at equal specificity.
//
// Colours that come from the Home Assistant theme (card, divider, text) are
// kept as variables so a dark HA theme still works; only the accent, the
// navigation rail and the geometry are the panel's own.
//
// The rail is NOT part of the page flow: _syncStickyOffset (panel-render-ui)
// recognises it and keeps sticky offsets at a small constant, instead of
// measuring a header that is as tall as the screen.
const TOKEN_MAP = `--primary-background-color:var(--bg);--card-background-color:var(--surface);--secondary-background-color:var(--surface-2);--primary-text-color:var(--text);--secondary-text-color:var(--text-2);--divider-color:var(--line);
--primary-color:var(--primary);--text-primary-color:var(--on-primary);--accent-color:var(--primary);
--dratek-teal:var(--brand);--dratek-teal-dark:var(--primary-ink);--dratek-teal-fg:var(--primary-ink);--dratek-orange:var(--primary);--dratek-orange-dark:var(--primary-hover);
--dratek-status-ok-fg:var(--ok);--dratek-status-ok-bg:var(--ok-soft);--dratek-status-ok-line:color-mix(in srgb,var(--ok) 45%,transparent);--dratek-status-warn-fg:var(--warn);--dratek-status-warn-bg:var(--warn-soft);--dratek-status-warn-line:color-mix(in srgb,var(--warn) 45%,transparent);
--dratek-status-missing-fg:var(--accent-ink);--dratek-status-missing-bg:var(--accent-soft);--dratek-status-missing-line:color-mix(in srgb,var(--accent-ink) 45%,transparent);--dratek-status-note-bg:var(--accent-soft);--dratek-status-note-line:color-mix(in srgb,var(--accent-ink) 40%,transparent);--dratek-status-bad-fg:var(--bad);
--dratek-ink-ok:var(--ok);--dratek-ink-teal:var(--primary-ink);--dratek-ink-warn:var(--warn);--dratek-ink-bad:var(--bad);--dratek-ink-danger:var(--bad);`;

export const STUDIO_THEME_CSS = `
:host{font-family:"DRATEK eInk Sans",Arimo,"Segoe UI",system-ui,Roboto,Arial,sans-serif;font-size:16px;line-height:1.45}
/* ---- design tokens (DESIGN.md, chapter 7) ----
   Buttons use --primary (#007f7f: white text 4.9:1, AA). The brand turquoise
   #009999 stays on the logo and on accents and large surfaces. Orange is an
   accent only (counters, focus ring) and never carries a button.
   The panel mirrors hass.themes.darkMode onto data-dratek-dark; without the
   attribute (standalone harness) the OS preference decides. The e-ink "paper"
   stays light in both modes because it is physical paper. */
:host{--brand:#009999;--brand-orange:#ff6600;--bg:#eef4f4;--surface:#ffffff;--surface-2:#f5f9f9;--line:#d6e2e2;--text:#14262a;--text-2:#4c6166;
--primary:#007f7f;--primary-hover:#006a6a;--on-primary:#ffffff;--primary-soft:#e0f3f3;--primary-ink:#006666;
--accent-soft:#fff0e4;--accent-ink:#a13f00;--ok:#17794a;--ok-soft:#e2f4ea;--warn:#9a5b00;--warn-soft:#fff3d6;--bad:#b3261e;--bad-soft:#fde8e6;--wait:#445d78;--wait-soft:#e5ecf4;--focus:#ff6600;
--paper:#fbfbf8;--ink:#111111;--ink-red:#d41414;--bezel:#e4e9e9;
--shadow-1:0 1px 2px rgba(10,40,45,.07),0 2px 8px rgba(10,40,45,.05);--shadow-2:0 2px 4px rgba(10,40,45,.08),0 12px 28px rgba(10,40,45,.12);--shadow-3:0 8px 16px rgba(10,40,45,.14),0 28px 60px rgba(10,40,45,.22);
--s1:4px;--s2:8px;--s3:12px;--s4:16px;--s5:24px;--s6:32px;--s7:48px;--r-s:8px;--r-m:14px;--r-l:20px;--r-pill:999px;
--fs-xs:13px;--fs-s:14px;--fs-m:16px;--fs-l:18px;--fs-xl:22px;--fs-xxl:30px;
--nav-h:64px;--studio-gap:24px;--studio-radius:var(--r-m);--studio-shadow:var(--shadow-1);--studio-shadow-hover:var(--shadow-2)}
:host([data-dratek-dark="true"]){--bg:#0d1819;--surface:#152325;--surface-2:#1a2b2e;--line:#2a3e41;--text:#e9f2f2;--text-2:#a3b8bb;
--primary:#35c4c4;--primary-hover:#5ad6d6;--on-primary:#032a2a;--primary-soft:#12393b;--primary-ink:#6fdede;
--accent-soft:#3a2615;--accent-ink:#ffb27a;--ok:#5fd394;--ok-soft:#14352a;--warn:#f3bf62;--warn-soft:#3a2f12;--bad:#ff8f86;--bad-soft:#40201e;--wait:#a9c1da;--wait-soft:#1f2c3b;--bezel:#26373a;
--shadow-1:0 1px 2px rgba(0,0,0,.4);--shadow-2:0 6px 20px rgba(0,0,0,.45);--shadow-3:0 20px 60px rgba(0,0,0,.6)}
@media(prefers-color-scheme:dark){:host(:not([data-dratek-dark])){--bg:#0d1819;--surface:#152325;--surface-2:#1a2b2e;--line:#2a3e41;--text:#e9f2f2;--text-2:#a3b8bb;
--primary:#35c4c4;--primary-hover:#5ad6d6;--on-primary:#032a2a;--primary-soft:#12393b;--primary-ink:#6fdede;
--accent-soft:#3a2615;--accent-ink:#ffb27a;--ok:#5fd394;--ok-soft:#14352a;--warn:#f3bf62;--warn-soft:#3a2f12;--bad:#ff8f86;--bad-soft:#40201e;--wait:#a9c1da;--wait-soft:#1f2c3b;--bezel:#26373a;
--shadow-1:0 1px 2px rgba(0,0,0,.4);--shadow-2:0 6px 20px rgba(0,0,0,.45);--shadow-3:0 20px 60px rgba(0,0,0,.6)}}
/* The panel's older stylesheet (and Home Assistant's own names) read these; they now follow the tokens.
   Repeated for dark mode because the older stylesheet sets its own dark values on those selectors. */
:host,:host([data-dratek-dark="true"]),:host([data-dratek-dark="false"]){${TOKEN_MAP}}
@media(prefers-color-scheme:dark){:host(:not([data-dratek-dark="false"])){${TOKEN_MAP}}}
:host{color:var(--text);background:var(--bg)}
:host([data-dratek-dark="true"]){--dratek-teal:#2fb8b8}
@media(prefers-color-scheme:dark){:host(:not([data-dratek-dark])){--dratek-teal:#2fb8b8}}
/* One button colour: every older "orange" action button is now --primary, with the matching text colour. */
.display-template-send-button,.template-designer-save-btn,.custom-image-studio-submit button.primary{color:var(--on-primary)}
:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
button:focus-visible,a:focus-visible,[role=button]:focus-visible,summary:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}
/* ---- shell: the mockup's top bar (logo, four sections, theme, help) over a 1240 px column ---- */
.page{max-width:none;margin:0;padding:0 0 120px;display:grid;grid-template-columns:minmax(0,1fr);row-gap:0;align-content:start}
.page>*{grid-column:1;min-width:0}
.page>:not(.app-header){width:min(var(--page-max,1760px),100%);box-sizing:border-box;margin-inline:auto;padding:var(--s5) var(--page-pad,32px) 0}
.page>.app-header{position:sticky;top:0;z-index:60;width:100%;min-height:0;margin:0;box-sizing:border-box}
.app-header{display:flex;align-items:center;gap:var(--s5);height:calc(var(--nav-h) + 1px);padding:0 var(--page-pad,32px);background:var(--surface);border:0;border-bottom:1px solid var(--line);border-radius:0;box-shadow:none}
.app-header .topbar{display:contents}
.app-header .brand{order:0;display:flex;align-items:center;flex:none;width:auto;margin:0;padding:0;background:none;border:0}
.app-header .header-actions{width:auto;align-self:center;justify-content:flex-end}
.app-header .brand-description,.app-header .header-brand-mark{display:none}
.app-header .header-brand-link{display:flex;align-items:center;height:44px;padding:2px 8px;overflow:hidden;border-radius:var(--r-s);background:#fff;box-shadow:none;border:0}
/* dark mode: no white plate behind the logo; the bar's own dark surface shows through */
:host([data-dratek-dark="true"]) .app-header .header-brand-link{background:transparent}
@media(prefers-color-scheme:dark){:host(:not([data-dratek-dark])) .app-header .header-brand-link{background:transparent}}
.app-header .header-brand-logo,.topbar .header-brand-logo{display:block;width:auto;height:36px;max-width:none;object-fit:contain}
.app-header .version-badge{display:none}
.app-header .tabbar{order:1;display:flex;flex-direction:row;align-items:center;gap:var(--s1);width:auto;max-width:none;margin-left:var(--s2);padding:0;background:none;border:0;box-shadow:none}
.app-header .tab{position:relative;display:flex;flex-direction:row;align-items:center;justify-content:center;gap:var(--s2);min-height:44px;height:44px;padding:0 var(--s4);border:0;border-radius:var(--r-pill);background:transparent;box-shadow:none;color:var(--text-2);font-size:var(--fs-m);font-weight:700;line-height:1.2;text-align:center;white-space:nowrap}
.app-header .tab ha-icon{--mdc-icon-size:20px;color:inherit}
.app-header .tab:hover{background:var(--primary-soft);color:var(--primary-ink)}
.app-header .tab.active,.app-header .tab[aria-current="page"]{background:var(--primary-soft);color:var(--primary-ink);box-shadow:none}
.app-header .tab.active ha-icon{color:inherit}
.app-header .tab .nav-badge{position:static;display:grid;place-items:center;flex:none;box-sizing:border-box;width:20px;height:20px;min-width:20px;padding:0;border-radius:50%;background:var(--brand-orange);color:#1b0b00;font-size:13px;font-weight:700;line-height:1;letter-spacing:-.02em}
.app-header .header-actions{order:2;margin:0 0 0 auto;display:flex;flex-direction:row;align-items:center;gap:var(--s1)}
.app-header .rail-icon-button{display:grid;place-items:center;width:44px;height:44px;padding:0;border:0;border-radius:var(--r-pill);background:none;color:var(--text-2);box-shadow:none}
.app-header .rail-icon-button:hover{background:var(--primary-soft);color:var(--primary-ink)}
.app-header .rail-icon-button ha-icon{--mdc-icon-size:24px}
.app-header .theme-auto-icon{display:block;width:24px;height:24px}
/* ---- cards ---- */
.page .card{border-radius:var(--studio-radius);box-shadow:var(--studio-shadow);border-color:var(--divider-color)}
.page .system-alert{border-radius:var(--r-m)}
.page .tab-panel{display:grid;gap:var(--studio-gap);align-content:start}
/* ---- page heading and the four overview figures ---- */
.studio-stat{display:flex;align-items:center;gap:14px;padding:14px 18px;border-radius:var(--studio-radius);background:var(--card-background-color);border:1px solid var(--divider-color);box-shadow:var(--studio-shadow);min-width:0}
.studio-stat-icon{display:grid;place-items:center;width:42px;height:42px;border-radius:var(--r-s);flex:none}
.studio-stat-icon ha-icon{--mdc-icon-size:24px}
.studio-stat strong{display:block;font-size:24px;line-height:1.05;letter-spacing:-.4px}
.studio-stat small{display:block;color:var(--secondary-text-color);font-size:13px;line-height:1.25}
.studio-stat.is-teal .studio-stat-icon{background:rgba(0,155,155,.13);color:#00aaa5}
.studio-stat.is-green .studio-stat-icon{background:rgba(22,128,60,.14);color:#2e9c58}
.studio-stat.is-amber .studio-stat-icon{background:rgba(224,161,0,.16);color:#d69a00}
.studio-stat.is-orange .studio-stat-icon{background:rgba(255,107,0,.15);color:#ff7a1a}
/* ---- toolbar ---- */
/* ---- overview cards ---- */
.page .display-grid{gap:var(--studio-gap)}
/* ---- sticky bars must be opaque, or the content they pass over shows through ---- */
/* ---- Automatické zápisy: list on the left, the selected write on the right ---- */
.studio-chip{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 11px;border-radius:99px;font-size:13px;font-weight:700;white-space:nowrap;background:rgba(127,127,127,.14);color:var(--secondary-text-color)}
.studio-chip.ok{background:var(--ok-soft);color:var(--ok)}.studio-chip.bad{background:var(--bad-soft);color:var(--bad)}.studio-chip.warn{background:var(--warn-soft);color:var(--warn)}.studio-chip.teal{background:var(--primary-soft);color:var(--primary-ink)}
.au-switch{position:relative;flex:none;width:42px;height:24px;padding:0;border:0;border-radius:99px;background:#a9b8b8;cursor:pointer;transition:background .15s ease}
.au-switch::after{content:"";position:absolute;left:3px;top:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.35);transition:left .15s ease}
.au-switch.is-on{background:var(--dratek-teal)}.au-switch.is-on::after{left:21px}
.au-switch:disabled{opacity:.55;cursor:wait}
.au-grow{flex:1}
.au-saving{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--secondary-text-color)}
.au-saving ha-icon{--mdc-icon-size:16px}
.au-label{margin-top:6px;font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:var(--secondary-text-color)}
.au-options{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.au-option{display:grid;grid-template-columns:minmax(0,1fr);justify-content:stretch;gap:7px;align-content:start;justify-items:start;text-align:left;padding:14px;border:2px solid var(--divider-color);border-radius:14px;background:var(--card-background-color);color:var(--primary-text-color);cursor:pointer;box-shadow:none;min-width:0;transition:border-color .15s ease,background .15s ease}
.au-option:hover:not(:disabled){border-color:var(--dratek-teal)}
.au-option.is-on{border-color:var(--dratek-teal);background:rgba(0,155,155,.1)}
.au-option:disabled{cursor:wait}
.au-option-icon{display:grid;place-items:center;width:36px;height:36px;border-radius:var(--r-s);background:rgba(127,127,127,.14);color:var(--secondary-text-color)}
.au-option.is-on .au-option-icon{background:var(--dratek-teal);color:#fff}
.au-option strong{font-size:14.5px}
.au-option small{font-size:13px;line-height:1.35;font-weight:600;color:var(--secondary-text-color)}
.au-presets{display:flex;flex-wrap:wrap;gap:8px}
.au-preset{padding:8px 14px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--card-background-color);color:var(--primary-text-color);font-weight:700;font-size:13px;cursor:pointer;box-shadow:none}
.au-preset:hover:not(:disabled){border-color:var(--dratek-teal)}
.au-preset.is-on{background:var(--primary-text-color);border-color:var(--primary-text-color);color:var(--card-background-color)}
.au-preset:disabled{cursor:wait}
.au-help{margin:0;font-size:13px;line-height:1.45;color:var(--secondary-text-color)}
.au-toggle-row{display:flex;align-items:flex-start;gap:14px;padding-top:14px;border-top:1px solid var(--divider-color);cursor:pointer}
.au-toggle-row input{position:absolute;opacity:0;pointer-events:none}
.au-switch-look{position:relative;flex:none;width:42px;height:24px;border-radius:99px;background:#a9b8b8;margin-top:2px;transition:background .15s ease}
.au-switch-look::after{content:"";position:absolute;left:3px;top:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.35);transition:left .15s ease}
.au-toggle-row input:checked+.au-switch-look{background:var(--dratek-teal)}.au-toggle-row input:checked+.au-switch-look::after{left:21px}
.au-toggle-row input:focus-visible+.au-switch-look{outline:3px solid rgba(0,155,155,.4);outline-offset:2px}
.au-toggle-row strong{display:block;font-size:14px}.au-toggle-row small{display:block;margin-top:2px;font-size:13px;line-height:1.4;color:var(--secondary-text-color)}
.au-entity{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:var(--r-s);background:rgba(127,127,127,.1);font-size:13px;overflow-wrap:anywhere}
.au-entity i{width:7px;height:7px;border-radius:50%;background:var(--dratek-teal);flex:none}
.au-facts{display:grid;gap:8px;padding-top:6px;border-top:1px solid var(--divider-color)}
.au-facts small{display:block;color:var(--secondary-text-color);font-size:13px}.au-facts strong{display:flex;align-items:center;gap:6px;font-size:13px}
.au-hist{display:flex;align-items:center;gap:12px;padding:9px 0;border-bottom:1px solid var(--divider-color)}
.au-hist:last-child{border-bottom:0}
.au-hist-time{width:44px;flex:none;font-size:13px;font-weight:700;color:var(--secondary-text-color)}
.au-hist-copy{flex:1;min-width:0;display:grid}.au-hist-copy strong{font-size:13px}.au-hist-copy small{font-size:13px;color:var(--secondary-text-color);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.au-empty-note{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--secondary-text-color)}
.au-delete{display:flex;align-items:center;justify-content:center;gap:8px;padding:11px 14px;border:1px solid var(--bad);border-radius:var(--r-s);background:transparent;color:var(--bad);font-weight:700;font-size:13px;cursor:pointer;box-shadow:none}
.au-delete:hover:not(:disabled){background:var(--bad-soft)}
:host([data-w~="m1000"]) .au-options{grid-template-columns:minmax(0,1fr)}
/* ---- display page: Šablony / Nastavení displeje ---- */
.dd-settings{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(260px,1fr);gap:var(--studio-gap);align-items:start}
.dd-column{display:grid;gap:var(--studio-gap);align-content:start;min-width:0}
.dd-card{display:grid;gap:12px;padding:20px 22px;align-content:start;min-width:0}
.dd-card-head{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.dd-card-icon{display:grid;place-items:center;width:38px;height:38px;border-radius:var(--r-s);background:rgba(0,155,155,.14);color:#00aaa5;flex:none}
.dd-card-title{display:grid;min-width:0}
.dd-card-title strong{font-size:16px}.dd-card-title small{font-size:13px;color:var(--secondary-text-color)}
.dd-select{width:100%;padding:11px 12px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--card-background-color);color:var(--primary-text-color);font:inherit;font-weight:600}
.dd-select:disabled{opacity:.6}
.dd-facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;padding-top:6px;border-top:1px solid var(--divider-color)}
.dd-facts small{display:block;color:var(--secondary-text-color);font-size:13px}.dd-facts strong{display:block;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dd-link{display:inline-flex;align-items:center;gap:8px;justify-self:start;padding:10px 14px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--card-background-color);color:var(--primary-text-color);font-weight:700;font-size:13px;cursor:pointer;box-shadow:none}
.dd-link:hover{border-color:var(--dratek-teal);color:var(--dratek-teal-dark)}
:host([data-w~="m1300"]) .dd-settings{grid-template-columns:minmax(0,1fr)}
:host([data-w~="m1300"]) .au-options{grid-template-columns:minmax(0,1fr)}
:host([data-w~="m1300"]) .au-option{grid-template-columns:36px minmax(0,1fr);grid-template-rows:auto auto;column-gap:12px;row-gap:2px;align-items:center;padding:10px 14px}
:host([data-w~="m1300"]) .au-option .au-option-icon{grid-row:1/3}
:host([data-w~="m1300"]) .au-option strong,:host([data-w~="m1300"]) .au-option small{grid-column:2}
/* ---- connection map ---- */
.studio-map{display:grid;gap:12px;padding:18px 20px}
.studio-map .section-title{margin:0}
.map-toolbar{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.map-legend{display:inline-flex;align-items:center;gap:8px;font-size:13px;color:var(--secondary-text-color)}
.map-legend i{display:inline-block;width:22px;height:4px;border-radius:3px;margin-left:8px}
.map-legend{flex-wrap:wrap;font-size:14px}.map-legend i.ok{background:#17794a}.map-legend i.mid{background:#c98a00}.map-legend i.bad{background:#c62828}.map-legend i.bt{background:radial-gradient(circle,#4c6166 0 2px,transparent 2.5px) 0 50%/7px 4px repeat-x}.map-legend i.off,.map-legend i.backup{background:repeating-linear-gradient(90deg,#8b98a5 0 6px,transparent 6px 10px)}.map-note{font-size:16px;color:var(--text);font-weight:600}
.map-check{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:700;cursor:pointer}
.map-btn{display:inline-flex;align-items:center;gap:7px;padding:8px 12px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--card-background-color);color:var(--primary-text-color);font-weight:700;font-size:13px;cursor:pointer;box-shadow:none}
.map-btn:hover{border-color:var(--dratek-teal)}
.map-btn ha-icon{--mdc-icon-size:18px}
.map-stage{position:relative;height:calc(100vh - 290px);min-height:460px;border-radius:14px;overflow:hidden;border:1px solid var(--divider-color);background:#e8eeee}
.map-host{position:absolute;inset:0}
.map-host .map-canvas.leaflet-container,.map-host .map-canvas{position:absolute;inset:0;width:100%;height:100%}
.map-canvas{background-color:#e9efef;background-image:radial-gradient(#c5d3d3 1.2px,transparent 1.2px);background-size:22px 22px}
.map-note{margin:0;min-height:1em;font-size:13px;color:var(--secondary-text-color)}
.mm-icon{background:none;border:0}
.mm-card{position:absolute;left:0;top:0;transform:translate(-50%,-50%);display:flex;align-items:center;gap:9px;padding:7px 10px 7px 7px;border-radius:14px;background:#fff;color:#172033;box-shadow:0 4px 16px rgba(23,32,51,.28);white-space:nowrap;cursor:grab;border:2px solid transparent}
.mm-card:active{cursor:grabbing}
.mm-hub{border-color:#009b9b}.mm-hub.is-ha{border-color:#172033}
.mm-hub-icon{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:#009b9b;color:#fff;flex:none}
.mm-hub.is-ha .mm-hub-icon{background:#172033}
.mm-hub-icon ha-icon{--mdc-icon-size:20px}
.mm-thumb{width:64px;flex:none;border-radius:6px;background:#eef3f3;padding:3px}
.mm-thumb .device-preview-wrap{min-height:0;padding:0;background:none}
.mm-display{flex-direction:column;align-items:center;gap:3px;padding:5px 6px 4px;border-radius:var(--r-s);max-width:112px;box-shadow:0 2px 9px rgba(23,32,51,.28)}
.mm-display .mm-thumb{width:72px;padding:0;background:none;border-radius:4px}
.mm-display .mm-label{justify-items:center;max-width:100%;text-align:center}
.mm-display .mm-label strong{display:block;max-width:100px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}
.mm-label{display:grid;line-height:1.2}
.mm-label strong{font-size:13px}.mm-label small{font-size:13px;color:#5d6b7a}
.map-host .leaflet-container{font:inherit;background:transparent}
.map-host .leaflet-control-attribution{font-size:13px}
/* ---- phone (mockup, max-width 760): slim top bar, the four sections move to a bottom bar ---- */
:host([data-w~="m760"]){--nav-h:56px}
:host([data-w~="m760"]) .page{padding-bottom:150px}
:host([data-w~="m760"]) .page>:not(.app-header){padding:var(--s4) var(--s4) 0}
:host([data-w~="m760"]) .app-header{padding:0 var(--s4);gap:var(--s2)}
:host([data-w~="m760"]) .app-header .tabbar{position:fixed;left:var(--dratek-left,0px);width:var(--dratek-w,100%);box-sizing:border-box;bottom:0;z-index:70;display:grid;grid-template-columns:repeat(4,1fr);gap:0;margin:0;padding:6px 4px calc(6px + env(safe-area-inset-bottom,0px));background:var(--surface);border-top:1px solid var(--line)}
:host([data-w~="m760"]) .app-header .tab{flex-direction:column;justify-content:flex-start;gap:2px;height:auto;min-height:54px;padding:6px 2px;border-radius:var(--r-s);font-size:13px}
:host([data-w~="m760"]) .app-header .tab .nav-badge{position:absolute;top:2px;left:calc(50% + 6px)}
`;

// The last word on the look: everything the mockup (design-proposal/mockup.html)
// specifies, restated on top of the older layers with the mockup's own numbers.
// It is appended after every other stylesheet, so it wins at equal specificity.
export const STUDIO_FINISH_CSS = `
.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.page{background:var(--bg)}
.page .tab-panel{gap:0}
.page .tab-panel>*+*{margin-top:var(--s4)}
.page .tab-panel.studio-devices>*+*,.page .tab-panel>.studio-head+*{margin-top:0}
/* the physical display model keeps its shape; only its frame takes the mockup's "bezel" colour */
.designer-device-bezel{border-color:#ece9e9!important;background:#fff;box-shadow:none!important}
/* ---- Displeje ---- */
.studio-head{display:flex;align-items:flex-end;justify-content:space-between;gap:var(--s4);flex-wrap:wrap;margin:0 0 var(--s5)}
.studio-head-title{flex:1 1 auto;min-width:0;display:block}
.studio-head-title h1{margin:0;font-size:var(--fs-xxl);line-height:1.2;font-weight:700;letter-spacing:-.01em}
.studio-head-title span{display:block;margin-top:var(--s1);color:var(--text-2);font-size:var(--fs-m);line-height:1.5;font-weight:400}
.studio-head-title span b{font-weight:700;color:var(--text)}
.studio-btn{display:inline-flex;align-items:center;justify-content:center;gap:var(--s2);height:44px;min-height:44px;padding:0 var(--s4);border-radius:var(--r-s);border:1px solid var(--line);background:var(--surface);color:var(--text);font-size:var(--fs-m);font-weight:700;box-shadow:none;transition:background .15s,border-color .15s}
.studio-btn ha-icon{--mdc-icon-size:20px}
.studio-btn:hover{border-color:var(--primary);color:var(--primary-ink);background:var(--surface)}
.studio-btn.is-primary,.studio-btn.is-teal,.studio-btn.is-primary-soft{border-color:transparent;background:var(--primary);color:var(--on-primary)}
.studio-btn.is-primary:hover,.studio-btn.is-teal:hover,.studio-btn.is-primary-soft:hover{border-color:transparent;background:var(--primary-hover);color:var(--on-primary)}
.studio-search{flex:1 1 240px;width:auto;max-width:none;height:48px;gap:10px;padding:0 var(--s4) 0 14px;border:1px solid var(--line);border-radius:var(--r-pill);background:var(--surface);color:var(--text-2)}
.studio-search ha-icon{--mdc-icon-size:20px}
.studio-search input{font-size:var(--fs-m);color:var(--text)}
.studio-search:focus-within{border-color:var(--line);box-shadow:none;outline:3px solid var(--focus);outline-offset:1px}
.studio-search input:focus-visible{outline:0}
.studio-chips{display:flex;gap:var(--s2);flex-wrap:wrap}
.studio-chip-btn{height:40px;min-height:40px;padding:0 var(--s4);border:1px solid var(--line);border-radius:var(--r-pill);background:var(--surface);color:var(--text-2);font-size:var(--fs-m);font-weight:700;box-shadow:none;cursor:pointer}
.studio-chip-btn:hover{border-color:var(--primary);color:var(--primary-ink)}
.studio-chip-btn[aria-pressed="true"]{background:var(--primary);border-color:var(--primary);color:var(--on-primary)}
.studio-chip{display:inline-flex;align-items:center;gap:6px;height:auto;padding:3px 10px 3px 8px;border-radius:var(--r-pill);font-size:var(--fs-xs);font-weight:700;line-height:1.4;white-space:nowrap}
.studio-chip ha-icon{--mdc-icon-size:16px}
.studio-chip.is-neutral{background:var(--surface-2);color:var(--text-2);box-shadow:none;border:1px solid var(--line)}
.studio-icon-btn{width:44px;height:44px;border:0;border-radius:var(--r-pill);background:none;color:var(--text-2)}
.studio-icon-btn:hover{background:var(--primary-soft);color:var(--primary-ink);border:0}
/* ---- Detail displeje ---- */
.detail-v2{gap:var(--s5)}
.detail-head{display:grid;gap:var(--s2)}
.detail-back{min-height:44px;padding:0 var(--s3);font-size:var(--fs-m)}
.detail-back ha-icon{--mdc-icon-size:20px}
.detail-title{gap:var(--s3)}
.detail-title h1~.studio-chip{order:1}
.detail-title h1~.display-settings-name-button{order:2}
.detail-title h1{font-size:var(--fs-xxl);font-weight:700;line-height:1.2}
.detail-trouble{display:flex;gap:var(--s4);align-items:flex-start;padding:var(--s4) var(--s5);border:1px solid color-mix(in srgb,var(--warn) 35%,transparent);border-radius:var(--r-m);background:var(--warn-soft)}
.detail-trouble.is-bad{border-color:color-mix(in srgb,var(--bad) 35%,transparent);background:var(--bad-soft)}
.detail-trouble-ico{display:grid;place-items:center;flex:none;width:40px;height:40px;border-radius:50%;background:var(--warn);color:#fff}
.detail-trouble.is-bad .detail-trouble-ico{background:var(--bad)}
:host([data-dratek-dark="true"]) .detail-trouble-ico{color:#101010}
.detail-trouble-ico ha-icon{--mdc-icon-size:24px;color:inherit}
.detail-trouble-body{flex:1;min-width:0}
.detail-trouble strong{display:block;font-size:var(--fs-l)}
.detail-trouble-title{display:none}
.detail-trouble ol{margin:var(--s2) 0 0;padding-left:20px;display:grid;gap:var(--s1);font-size:var(--fs-m);line-height:1.5}
.detail-trouble-acts{display:flex;flex-wrap:wrap;gap:var(--s2);margin-top:var(--s3)}
.detail-trouble-acts .studio-btn{height:36px;min-height:36px;font-size:var(--fs-s);padding:0 var(--s3)}
:host(:not([data-w~="m1000"])) .detail-grid{grid-template-columns:minmax(300px,400px) minmax(0,1fr)}
.detail-grid{gap:var(--s5)}
.detail-side{gap:var(--s4);top:calc(var(--dratek-sticky-top,0px) + var(--s4));max-height:calc(100vh - var(--dratek-sticky-top,0px) - var(--s5));padding:3px;margin:-3px}
.detail-main{gap:var(--s4)}
.detail-preview-card{padding:var(--s4)!important;gap:var(--s3)!important}
.detail-v2 .display-template-drop-panel{padding:var(--s4)!important;gap:var(--s3)!important}
.detail-v2 .display-template-dropzone{background:none;border-radius:0}
.detail-v2 .display-template-dropzone .template-physical-preview{padding:0!important}
.detail-meta{display:flex;flex-wrap:wrap;gap:var(--s3);color:var(--text-2);font-size:var(--fs-s);line-height:1.5}
.detail-meta span{display:inline-flex;align-items:center;gap:5px}
.detail-meta ha-icon{--mdc-icon-size:18px}
.detail-v2 .display-template-drop-controls{padding:0}
.detail-v2 .display-template-orientation button{height:40px;min-height:40px;font-size:var(--fs-s);padding:0 var(--s3)}
.detail-send-card{gap:var(--s3)!important;padding:var(--s4)!important}
.detail-sendbar{display:grid;gap:var(--s3)}
.detail-v2 .display-template-send-button{min-height:52px;font-size:var(--fs-l);border-radius:var(--r-m);padding:0 var(--s5);box-shadow:none}
.detail-v2 .display-template-send-button ha-icon{--mdc-icon-size:20px}
.detail-v2 .display-template-send-button strong{font-size:var(--fs-l);font-weight:700}
.detail-send-hint{font-size:var(--fs-xs);line-height:1.5;color:var(--text-2);text-align:center}
.detail-send-card .detail-refresh{display:block;padding-top:var(--s3);border-top:1px solid var(--line)}
.detail-refresh-head{justify-content:space-between;gap:var(--s3)}
.detail-refresh-copy{display:grid;gap:2px;min-width:0}
.detail-refresh-copy strong{font-size:var(--fs-m);font-weight:700}
.detail-refresh-copy small{font-size:var(--fs-s);color:var(--text-2)}
.detail-refresh.is-empty{display:flex}
.au-switch{width:52px;height:30px;background:var(--line)}
.au-switch::after{left:3px;top:3px;width:24px;height:24px}
.au-switch.is-on{background:var(--primary)}
.au-switch.is-on::after{left:25px}
.au-switch:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
/* step cards */
.step-card{display:block;padding:var(--s5)!important}
.step-head{display:flex;align-items:center;gap:var(--s3);margin:0 0 var(--s4)}
.step-head h2{font-size:var(--fs-xl);line-height:1.3;font-weight:700}
.step-head p{margin:0;font-size:var(--fs-s);color:var(--text-2)}
.step-n{width:32px;height:32px;font-size:var(--fs-m)}
.step-n ha-icon{--mdc-icon-size:20px}
.step-card>*+*{margin-top:var(--s4)}
.step-card>.step-head+*{margin-top:0}
.detail-v2 .display-template-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,190px),1fr));gap:var(--s3)}
/* gallery tile: picture in its bezel, name, one line about it - the mockup's .tpl */
.detail-v2 .display-template-library .display-template-card{display:grid;grid-template-rows:none!important;grid-auto-rows:auto;gap:var(--s2)!important;padding:var(--s2)!important;border:2px solid var(--line)!important;border-radius:var(--r-m)!important;background:var(--surface)!important;box-shadow:none!important;align-content:start!important;overflow:hidden;transition:border-color .15s}
.detail-v2 .display-template-library .display-template-card:hover{border-color:var(--primary)!important;transform:none}
.detail-v2 .display-template-library .display-template-card.is-used,.detail-v2 .display-template-library .display-template-card.is-used.is-on-display{border-color:var(--primary)!important;background:var(--primary-soft)!important}
.detail-v2 .display-template-library .display-template-card.is-used::after{top:10px;right:10px;width:24px;height:24px;background-size:16px}
.detail-v2 .display-template-library .display-template-tile-preview{order:0;padding:6px!important;border-radius:var(--r-s)!important;background:var(--bezel)!important;overflow:hidden}
.detail-v2 .display-template-library .display-template-preview{border:0!important;border-radius:4px;background:var(--paper);box-shadow:inset 0 0 0 1px rgba(0,0,0,.12);overflow:hidden}
.detail-v2 .display-template-library .display-template-tile-header{order:1;display:block!important;padding:0 var(--s1)!important}
.detail-v2 .display-template-library .display-template-tile-identity{display:grid;gap:2px;padding-right:0}
.detail-v2 .display-template-library .display-template-tile-identity strong{font-size:var(--fs-s);font-weight:700;line-height:1.4;overflow:visible;white-space:normal}
.detail-v2 .display-template-library .display-template-tile-identity small{display:block!important;order:2;padding:0 0 var(--s1);font-size:var(--fs-xs);line-height:1.3;color:var(--text-2);font-weight:400;white-space:normal;overflow:hidden;display:-webkit-box!important;-webkit-box-orient:vertical;-webkit-line-clamp:2}
.detail-v2 .display-template-library .display-template-tile-actions{order:3;padding:0!important}
.detail-v2 .display-template-library .display-template-card-action,.detail-v2 .display-template-library .display-template-card.is-used .display-template-card-action{display:flex;align-items:center;justify-content:center;gap:var(--s1);width:100%;min-height:36px;padding:0 var(--s2);border:0!important;border-top:1px solid color-mix(in srgb,var(--primary) 25%,transparent)!important;border-radius:0 0 var(--r-s) var(--r-s);background:none!important;color:var(--primary-ink)!important;font-size:var(--fs-s);font-weight:700;box-shadow:none}
.detail-v2 .display-template-library .display-template-card-action:hover{background:var(--primary-soft)!important}
.detail-v2 .display-template-library .display-template-card-action ha-icon{--mdc-icon-size:18px}
.detail-v2 .display-template-library .display-template-blank-card .display-template-card-action{border-top:0!important;min-height:40px}
/* advanced: the mockup's dashed, quiet <details> */
.detail-v2 .detail-advanced{padding:var(--s3) var(--s4)!important;border:1px dashed var(--line)!important;border-radius:var(--r-m)!important;background:none!important;box-shadow:none!important;overflow:visible}
.detail-advanced>summary{min-height:44px;padding:0;gap:var(--s2);color:var(--text-2);font-weight:700}
.detail-advanced>summary>ha-icon:first-child{color:inherit;--mdc-icon-size:20px}
.detail-advanced>summary strong{font-size:var(--fs-m);font-weight:700;color:var(--text-2)}
.detail-advanced>summary small,.detail-advanced-chevron{display:none}
.detail-advanced-body{padding:var(--s2) 0 0}
:host([data-w~="m1000"]) .detail-side{position:static;max-height:none;padding:0;margin:0}
/* ---- segmented switch under the page head (Automatika, Připojení): the mockup's .tabs ---- */
.sub-nav{display:inline-flex;justify-self:start;width:max-content;max-width:100%;gap:var(--s1);padding:var(--s1);margin:0 0 var(--s5);background:var(--surface-2);border:1px solid var(--line);border-radius:var(--r-pill)}
.sub-nav-tab{height:40px;min-height:40px;padding:0 var(--s5);gap:6px;font-size:var(--fs-m);font-weight:700;color:var(--text-2);background:none;border:0;border-radius:var(--r-pill);box-shadow:none}
.sub-nav-tab ha-icon{display:none}
.sub-nav-tab.on{background:var(--surface);color:var(--primary-ink);box-shadow:var(--shadow-1)}
.sub-nav-tab:hover:not(.on){background:none;color:var(--primary-ink)}
.page .tab-panel>.sub-nav+*{margin-top:0}
/* ---- Automatika: Obnovování (one card per display) ---- */
.auto-list{display:grid;gap:var(--s3)}
.auto-card{display:grid;grid-template-columns:130px minmax(0,1fr);gap:var(--s4);align-items:start;padding:var(--s5);background:var(--surface);border:1px solid var(--line);border-radius:var(--r-m);box-shadow:var(--shadow-1)}
.auto-card.is-paused .auto-title{opacity:.85}
.auto-thumb{display:grid;place-items:center;padding:var(--s2);border-radius:var(--r-m);background:var(--bezel);min-height:0}
.auto-thumb .device-preview-wrap{min-height:0;padding:0;background:none}
.auto-main{display:grid;gap:var(--s3);min-width:0}
.auto-top{display:flex;justify-content:space-between;align-items:flex-start;gap:var(--s3)}
.auto-title h3{margin:0;font-size:var(--fs-l);line-height:1.3;font-weight:700}
.auto-title p{margin:0;font-size:var(--fs-s);color:var(--text-2)}
.auto-switch{display:flex;align-items:center;gap:var(--s3);flex:none}
.auto-switch>span{font-size:var(--fs-s);color:var(--text-2)}
.auto-freq-label{margin:0 0 6px;font-size:var(--fs-s);font-weight:700}
.auto-note{margin:var(--s2) 0 0;font-size:var(--fs-s);color:var(--text-2)}
.auto-main>.auto-note{margin:0}
.auto-card .detail-chips{gap:var(--s2)}
.detail-chip,.au-preset{height:40px;min-height:40px;padding:0 var(--s4);border:1px solid var(--line);border-radius:var(--r-pill);background:var(--surface);color:var(--text-2);font-size:var(--fs-m);font-weight:700;box-shadow:none}
.detail-chip:hover:not(:disabled),.au-preset:hover:not(:disabled){border-color:var(--primary);color:var(--primary-ink)}
.detail-chip.is-on,.au-preset.is-on{background:var(--primary);border-color:var(--primary);color:var(--on-primary)}
.auto-card .au-adv{margin-top:var(--s1);border-top:1px solid var(--line);padding-top:var(--s2)}
.auto-card .au-adv>summary{color:var(--text-2);font-size:var(--fs-s)}
.auto-card .automation-countdown-widget{margin:0}
:host([data-w~="m620"]) .auto-card{grid-template-columns:minmax(0,1fr)}
:host([data-w~="m620"]) .auto-thumb{width:150px}
:host([data-w~="m620"]) .auto-top{flex-wrap:wrap}
/* ---- Automatika: Odesílání ---- */
/* ---- Připojení: gateway cards ---- */
.gateway-workspace.is-flat{display:block;grid-template-columns:none}
.gateway-workspace.is-flat,.gateway-workspace.is-flat>.gateway-workspace-content{display:block;min-width:0;background:none;border:0;box-shadow:none;padding:0;border-radius:0}
.gateway-back{display:inline-flex;align-items:center;gap:var(--s2);min-height:44px;margin:0 0 var(--s3);padding:0 var(--s3);border:0;border-radius:var(--r-s);background:none;color:var(--primary-ink);font-size:var(--fs-m);font-weight:700;box-shadow:none}
.gateway-back:hover{background:var(--primary-soft)}
.gateway-routing-tucked{display:none}
.gateway-view-head{margin:0}
.gateway-card-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));gap:var(--s5);align-items:stretch}
.gw-card{display:grid;align-content:start;gap:var(--s4);padding:var(--s5);background:var(--surface);border:1px solid var(--line);border-radius:var(--r-m);box-shadow:var(--shadow-1);overflow:visible}
.gw-card.offline{border-color:color-mix(in srgb,var(--bad) 55%,var(--line))}
.gw-top{display:flex;align-items:center;gap:var(--s3) var(--s4);flex-wrap:wrap;padding:0;border:0;background:none}
.gw-name{flex:1 1 140px;min-width:0}
.gw-name h3{margin:0;font-size:var(--fs-l);line-height:1.3;font-weight:700}
.gw-name span{display:block;font-size:var(--fs-s);color:var(--text-2)}
.gw-ico{display:grid;place-items:center;flex:none;width:56px;height:56px;border-radius:var(--r-m);background:var(--primary-soft);color:var(--primary)}
.gw-ico ha-icon{--mdc-icon-size:28px}
.gw-card.offline .gw-ico{background:var(--bad-soft);color:var(--bad)}
.gw-meta{display:flex;flex-wrap:wrap;gap:var(--s3);color:var(--text-2);font-size:var(--fs-s)}
.gw-meta span{display:inline-flex;align-items:center;gap:5px}
.gw-meta ha-icon{--mdc-icon-size:18px}
.gw-meta .gw-busy{color:var(--primary-ink);font-weight:700}
.gw-update{display:flex;align-items:center;justify-content:space-between;gap:var(--s3);flex-wrap:wrap;padding-top:var(--s3);border-top:1px solid var(--line);font-size:var(--fs-s)}
.gw-update span{display:grid}
.gw-update b{color:var(--accent-ink)}
.gw-update small{font-size:var(--fs-s);color:var(--text-2)}
.gw-update .studio-btn{height:36px;min-height:36px;font-size:var(--fs-s);padding:0 var(--s3)}
.gw-card .gateway-note{margin:0;padding:var(--s3) var(--s4);border-radius:var(--r-s);font-size:var(--fs-s)}
.gw-card .gateway-note.is-bad{background:var(--bad-soft);color:var(--text)}
.gw-card .gateway-note b{display:block;font-size:var(--fs-m)}
.gw-card .gateway-diagnostics{border:0;border-top:1px solid var(--line);border-radius:0;background:none;padding:var(--s2) 0 0;box-shadow:none}
.gw-card .gateway-diagnostics>summary{color:var(--text-2);font-size:var(--fs-s);font-weight:700;min-height:36px}
.gw-card .gateway-card-board-art{width:140px;margin:var(--s2) auto}
.gw-card .gateway-icon-actions{display:flex;gap:var(--s2);margin-top:var(--s3)}
.gw-card .gateway-icon-action{display:grid;place-items:center;width:44px;height:44px;border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface);color:var(--text-2);box-shadow:none}
.gw-card .gateway-icon-action:hover:not(:disabled){border-color:var(--primary);color:var(--primary-ink)}
.gw-card .gateway-icon-action.is-danger:hover:not(:disabled){border-color:var(--bad);color:var(--bad)}
.gw-add{justify-items:center;align-content:center;min-height:200px;text-align:center;background:var(--surface-2);border-style:dashed;box-shadow:none}
.gw-add h3{margin:0;font-size:var(--fs-l)}
.gw-add p{margin:0;font-size:var(--fs-s);color:var(--text-2)}
.gw-add-actions{display:flex;flex-wrap:wrap;justify-content:center;gap:var(--s2)}
.gw-add-actions .studio-btn{height:36px;min-height:36px;font-size:var(--fs-s)}
.studio-btn.is-text{border-color:transparent;background:none;color:var(--primary-ink)}
.studio-btn.is-text:hover{background:var(--primary-soft);border-color:transparent}
.gateway-empty{display:flex;align-items:center;gap:var(--s4);flex-wrap:wrap;padding:var(--s5);background:var(--surface);border:1px solid var(--line);border-radius:var(--r-m);box-shadow:var(--shadow-1)}
.gateway-empty h2{margin:0;font-size:var(--fs-xl)}
.gateway-empty p{margin:var(--s1) 0 0;font-size:var(--fs-m);color:var(--text-2)}
.gateway-empty-actions button{height:44px;min-height:44px;padding:0 var(--s4);border-radius:var(--r-s);font-size:var(--fs-m);font-weight:700}
.studio-map .gateway-back{margin:0 0 var(--s2)}
/* ---- empty state: the mockup's .empty-box ---- */
.studio-empty-state{display:grid;justify-items:center;gap:var(--s3);padding:var(--s7) var(--s5);text-align:center;background:var(--surface);border:1px solid var(--line);border-radius:var(--r-m);box-shadow:var(--shadow-1)}
.studio-empty-state h1{margin:0;font-size:var(--fs-xxl);line-height:1.2;font-weight:700;letter-spacing:-.01em;color:var(--text)}
.studio-empty-state p{margin:0;max-width:46ch;font-size:var(--fs-m);color:var(--text-2)}
.studio-empty-badge{display:grid;place-items:center;width:84px;height:84px;border-radius:50%;background:var(--primary-soft);color:var(--primary)}
.studio-empty-badge ha-icon{--mdc-icon-size:40px}
.studio-empty-actions{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:var(--s3);margin-top:var(--s2)}
.studio-btn.is-big{height:52px;min-height:52px;padding:0 var(--s5);font-size:var(--fs-l);border-radius:var(--r-m)}
.studio-empty-actions .studio-btn{height:44px}
.studio-empty-actions .studio-btn.is-big{height:52px}
.empty-steps{display:grid;grid-template-columns:repeat(3,1fr);gap:var(--s4);margin-top:var(--s5);text-align:left;max-width:860px;width:100%}
.empty-step{display:grid;gap:var(--s2);padding:var(--s4);background:var(--surface);border:1px solid var(--line);border-radius:var(--r-m);align-content:start}
.empty-step b{font-size:var(--fs-m)}
.empty-step>span:last-child{font-size:var(--fs-s);color:var(--text-2)}
.empty-step-n{display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:var(--primary);color:var(--on-primary);font-weight:700}
:host([data-w~="m760"]) .empty-steps{grid-template-columns:1fr}
/* ---- the one red banner (a real fault): the mockup's .banner.bad ---- */
.page .system-alert:not(.is-info){display:grid;grid-template-columns:40px minmax(0,1fr);column-gap:var(--s4);row-gap:var(--s3);align-items:start;padding:var(--s4) var(--s5);border:1px solid color-mix(in srgb,var(--bad) 35%,transparent);border-radius:var(--r-m);background:var(--bad-soft);box-shadow:none}
.page .system-alert:not(.is-info) .system-alert-icon{display:grid;place-items:center;width:40px;height:40px;border-radius:50%;background:var(--bad);color:#fff;box-shadow:none}
:host([data-dratek-dark="true"]) .page .system-alert:not(.is-info) .system-alert-icon{color:#101010}
.page .system-alert:not(.is-info) .system-alert-icon ha-icon{--mdc-icon-size:24px;color:inherit}
.page .system-alert:not(.is-info) .system-alert-copy{min-width:0}
.page .system-alert:not(.is-info) .system-alert-copy strong{display:block;font-size:var(--fs-l);line-height:1.3;color:var(--text)}
.page .system-alert:not(.is-info) .system-alert-copy p{margin:0;font-size:var(--fs-m);line-height:1.5;color:var(--text)}
.page .system-alert:not(.is-info) .system-alert-action{grid-column:2;justify-self:start;display:inline-flex;align-items:center;gap:var(--s2);height:36px;min-height:36px;padding:0 var(--s3);border:0;border-radius:var(--r-s);background:var(--primary);color:var(--on-primary);font-size:var(--fs-s);font-weight:700;box-shadow:none}
.page .system-alert:not(.is-info) .system-alert-action:hover{background:var(--primary-hover)}
.page .system-alert:not(.is-info) .system-alert-action ha-icon{--mdc-icon-size:18px}
.page .system-alert-stack{display:grid;gap:var(--s3)}
:host([data-w~="m520"]) .page .system-alert:not(.is-info){padding:var(--s4);grid-template-columns:34px minmax(0,1fr)}
:host([data-w~="m520"]) .page .system-alert:not(.is-info) .system-alert-icon{width:34px;height:34px}
:host([data-w~="m760"]) .page .system-alert:not(.is-info) .system-alert-action{width:auto;justify-self:start}
/* ---- QA pass 1: tap targets (>=40), minimum font (13), no overflow ---- */
.au-switch{position:relative}
.au-switch::before{content:"";position:absolute;inset:-8px -4px}
.detail-v2 .display-template-library .display-template-card-action,.detail-v2 .display-template-library .display-template-card.is-used .display-template-card-action{min-height:40px}
.adv-link{display:inline-flex;align-items:center;min-height:40px}
.page .system-alert:not(.is-info) .system-alert-action{height:40px;min-height:40px}
.gateway-step-rail span{width:28px;height:28px;font-size:var(--fs-xs)}
.map-btn,.refresh-ports-btn,.gateway-view-actions button{min-height:40px;font-size:var(--fs-s)}
.gateway-create-block select,.gateway-create-block input:not([type=checkbox]):not([type=radio]),.gateway-form-fields input,.gateway-form-fields select{min-height:44px}
.section-title small,.studio-map small,.map-note{font-size:var(--fs-xs)}
.gateway-empty>div{flex:1 1 260px;min-width:0}
.gateway-empty .gateway-empty-actions{flex:0 1 auto;margin-left:0;flex-wrap:wrap}
/* ---- QA pass 2 ---- */
.gateway-empty .gateway-empty-actions{display:flex;flex:0 0 auto;margin-left:auto}
.gateway-create-block .refresh-ports-btn,.gateway-create-block .board-option-pick,.gateway-create-block button.secondary{min-height:40px}
.gateway-create-block small,.studio-map small{font-size:var(--fs-xs)!important}
/* ---- QA pass 3: long names never push the page wider ---- */
.detail-v2,.detail-head,.detail-title,.detail-grid>*,.studio-card,.studio-card-head,.studio-card-title,.auto-title,.gw-name{min-width:0}
.detail-title h1{min-width:0;max-width:100%;overflow-wrap:anywhere}
.studio-card-title strong,.auto-title h3,.gw-name h3{overflow-wrap:anywhere}
.detail-title .display-settings-name-input{min-width:0;max-width:100%;flex:1 1 200px}
:host([data-w~="m760"]) .detail-title h1{font-size:26px}
.detail-v2{grid-template-columns:minmax(0,1fr)}
.detail-facts{grid-template-columns:repeat(auto-fill,minmax(min(100%,180px),1fr))}
.gateway-empty .gateway-empty-actions{flex-wrap:wrap;max-width:100%}
.gateway-empty .gateway-empty-actions button{white-space:normal}
.gateway-empty>span.gateway-empty-actions{width:auto;height:auto;min-width:0;border-radius:0;background:none}
.detail-advanced,.detail-advanced-body{min-width:0}
.detail-advanced-body{grid-template-columns:minmax(0,1fr)}
.detail-facts code,.detail-facts strong{overflow-wrap:anywhere}
.dd-facts.detail-facts strong{white-space:normal;text-overflow:clip;overflow:visible}
:host([data-w~="m520"]) .studio-btn{white-space:normal;height:auto;min-height:44px;padding-top:6px;padding-bottom:6px;max-width:100%}
:host([data-w~="m520"]) .studio-chip-btn{white-space:normal;height:auto;min-height:40px}
:host([data-w~="m900"]:not([data-w~="m760"])) .app-header{gap:var(--s3)}
:host([data-w~="m900"]:not([data-w~="m760"])) .app-header .tabbar{margin-left:0;gap:2px;min-width:0}
:host([data-w~="m900"]:not([data-w~="m760"])) .app-header .tab{padding:0 var(--s3);font-size:var(--fs-s)}
:host([data-w~="m900"]:not([data-w~="m760"])) .app-header .tab ha-icon{display:none}
.gw-update .studio-btn,.gw-card .gateway-diagnostics>summary{min-height:40px;height:40px}
.gw-card .gateway-diagnostics>summary{height:auto;min-height:44px}
/* ---- QA pass 4: the two dialogs that used to be cramped (template menu, "Zdroje dat") ---- */
/* Karta šablony: hlavní tlačítko „Upravit šablonu“ + drobné „⋯“ se vzácnými akcemi (malé menu, na mobilu spodní list) */
.display-template-card.has-edit-overlay{overflow:visible!important;position:relative;z-index:700;transform:none!important;transition:none!important}
.step-card:has(.has-edit-overlay){position:relative;z-index:700}
.detail-main.display-template-library:has(.tpl-more){z-index:80}
.detail-v2 .display-template-library .display-template-grid:has(.tpl-more){z-index:900}
.display-template-more-btn{flex:none;display:grid;place-items:center;box-sizing:border-box;width:48px;min-height:40px;padding:0;border:0;border-top:1px solid color-mix(in srgb,var(--primary) 25%,transparent);border-left:1px solid color-mix(in srgb,var(--primary) 25%,transparent);border-radius:0 0 var(--r-s) 0;background:none;color:var(--text-2);cursor:pointer;box-shadow:none}
.display-template-more-btn ha-icon{--mdc-icon-size:24px}
.display-template-more-btn:hover,.display-template-more-btn[aria-expanded=true]{background:var(--primary-soft);color:var(--primary-ink)}
.tpl-more-scrim{position:fixed;inset:0;z-index:640;background:transparent}
.tpl-more{position:absolute;right:var(--s2);bottom:calc(var(--s2) + 44px);z-index:650;display:grid;gap:2px;box-sizing:border-box;min-width:240px;max-width:min(320px,calc(var(--dratek-w,100vw) - 32px));padding:var(--s1);border:1px solid var(--line);border-radius:var(--r-m);background:var(--surface);color:var(--text);box-shadow:var(--shadow-3)}
.tpl-more-title,.tpl-more-close{display:none}
.tpl-more-item{display:flex;align-items:center;justify-content:flex-start;white-space:nowrap;gap:var(--s3);box-sizing:border-box;width:100%;min-height:44px;padding:0 var(--s3);border:0;border-radius:var(--r-s);background:none;color:var(--text);font:inherit;font-size:var(--fs-m);font-weight:600;text-align:left;cursor:pointer;box-shadow:none}
.tpl-more-item ha-icon{--mdc-icon-size:24px;flex:none;color:var(--text-2)}
.tpl-more-item:hover:not([disabled]),.tpl-more-item:focus-visible{background:var(--primary-soft)}
.tpl-more-item[disabled]{opacity:.5;cursor:not-allowed}
.tpl-more-item.is-danger,.tpl-more-item.is-danger ha-icon{color:var(--bad)}
.tpl-more-item.is-danger:hover{background:var(--bad-soft)}
@media(max-width:760px){
.tpl-more-scrim{background:rgba(5,25,28,.6)}
.tpl-more-item{white-space:normal}
.tpl-more{position:fixed;top:auto;right:auto;bottom:0;left:var(--dratek-left,0px);width:var(--dratek-w,100vw);min-width:0;max-width:none;max-height:min(88dvh,calc(100dvh - 72px));overflow:auto;gap:var(--s1);padding:var(--s4) var(--s4) calc(var(--s4) + env(safe-area-inset-bottom,0px));border:0;border-radius:var(--r-l) var(--r-l) 0 0}
.tpl-more-title{display:block;margin:0 0 var(--s1);padding:0 var(--s3);font-size:var(--fs-l);font-weight:700;overflow-wrap:anywhere}
.tpl-more-item{min-height:52px}
.tpl-more-close{display:flex;align-items:center;justify-content:center;width:100%;min-height:48px;margin-top:var(--s2);border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface);color:var(--text);font:inherit;font-size:var(--fs-m);font-weight:700;cursor:pointer}
}
/* Hledání zastávky (Zdroje dat): popisek 13 px, pole a tlačítko 44 px */
section.transit-stop-picker>label{font-size:13px}
section.transit-stop-picker input{height:44px;font-size:14px}
section.transit-stop-picker button.primary-action{min-height:44px;font-size:13px}
/* "Zdroje dat": one readable size floor,bigger controls{width:min(1180px,calc(var(--dratek-w,100vw) - 32px))!important;max-width:none!important}
.detail-advanced strong,.dd-settings strong{white-space:normal;text-overflow:clip}
/* ---- QA pass 5: fluid page, aligned bar, detail screen polish, summary panel ---- */
:host{--page-max:1760px;--page-pad:32px}
:host([data-w~="m1000"]){--page-pad:24px}
:host([data-w~="m760"]){--page-pad:16px}
.page>:not(.app-header){width:min(var(--page-max),100%);padding-left:var(--page-pad);padding-right:var(--page-pad)}
.app-header{padding-left:max(var(--page-pad),calc((100% - var(--page-max)) / 2 + var(--page-pad)));padding-right:max(var(--page-pad),calc((100% - var(--page-max)) / 2 + var(--page-pad)))}
.studio-head-title span,.step-note,.auto-note,.au-help,.adv-note,.adv-row-copy small,.empty-step>span:last-child,.studio-empty-state p{max-width:70ch}
.auto-list{grid-template-columns:repeat(auto-fill,minmax(min(100%,560px),1fr));align-items:start}
/* few displays: cards stay a sensible size, the room on the right shows the system at a glance */
.studio-few{display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:var(--s5);align-items:start}
.studio-few-cards .studio-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),360px))}
:host([data-w~="m1100"]) .studio-few{grid-template-columns:minmax(0,1fr)}
.studio-summary{display:grid;gap:var(--s4);padding:var(--s5);position:sticky;top:calc(var(--dratek-sticky-top,0px) + var(--s4))}
.studio-summary h2{margin:0;font-size:20px;line-height:1.3}
.studio-summary ul{display:grid;gap:var(--s3);margin:0;padding:0;list-style:none}
.studio-summary li{display:grid;grid-template-columns:auto 1fr auto;gap:var(--s3);align-items:center;font-size:15px;color:var(--text-2)}
.studio-summary li ha-icon{--mdc-icon-size:20px;color:var(--primary-ink)}
.studio-summary li b{color:var(--text);font-weight:700}
.studio-summary-step{display:grid;gap:var(--s2);margin:0;padding:var(--s3) var(--s4);border-radius:var(--r-s);background:var(--surface-2);border:1px solid var(--line);font-size:14px;line-height:1.5;color:var(--text)}
.studio-summary-step b{display:block;margin-bottom:2px}
.studio-summary .studio-btn{justify-self:stretch}
.studio-summary-step>span{display:block}
.studio-summary-step.is-warn{border-color:var(--warn);background:var(--warn-soft,var(--surface-2))}
.studio-step-actions{display:grid;gap:var(--s2);margin-top:var(--s2)}
.studio-scan{display:grid;gap:var(--s2);justify-items:stretch}
.studio-scan-note{font-size:var(--fs-s);line-height:1.4;color:var(--text-2);font-weight:400}
.studio-scan-note:empty{display:none}
.studio-scan.is-toolbar{position:relative;display:flex;align-items:center;gap:var(--s3);flex:none;order:3}
.studio-toolbar .studio-scan.is-toolbar .studio-btn{height:42px;min-height:42px;padding:0 16px;border-radius:var(--r-pill);font-size:var(--fs-s);white-space:nowrap}
.studio-scan.is-toolbar .studio-scan-note{max-width:22ch;font-size:var(--fs-xs);line-height:1.25}
.studio-empty-state .studio-scan-note{margin:var(--s3) 0 0;text-align:center;max-width:none}
/* a button that is busy must stay readable: full colour and a turning icon */
.studio-btn[disabled],.studio-btn.is-primary-soft[disabled]{opacity:1;cursor:progress;background:var(--primary);border-color:transparent;color:var(--on-primary)}
.studio-btn[disabled][aria-live] ha-icon{animation:studio-spin 1.2s linear infinite}
.display-template-send-button:disabled{opacity:1;background:var(--surface-2);color:var(--text-2);border:1px solid var(--line);cursor:not-allowed;box-shadow:none}
/* ---- detail screen ---- */
:host([data-w~="m1000"]) .detail-grid{grid-template-columns:minmax(0,1fr)}
:host(:not([data-w~="m1000"])) .detail-grid{grid-template-columns:minmax(380px,440px) minmax(0,1fr)}
.detail-head{gap:var(--s1)}
.detail-title{gap:var(--s2);align-items:center}
.detail-title h1{font-size:28px;line-height:1.2}
.detail-title .display-settings-name-button{width:36px;height:36px;min-height:36px}
.detail-title .studio-chip{margin-left:var(--s1)}
.detail-sub{margin:0 0 var(--s2);font-size:var(--fs-xs);color:var(--text-2)}
.detail-preview-card .device-preview-fit,.detail-preview-card .device-preview-wrap,.detail-preview-card .display-template-dropzone{width:100%!important;max-width:100%!important}
.detail-meta{gap:var(--s2)}
.detail-meta span{padding:4px 10px;border-radius:var(--r-pill);background:var(--surface-2);border:1px solid var(--line);font-size:var(--fs-xs);color:var(--text)}
.detail-meta ha-icon{--mdc-icon-size:16px;color:var(--primary-ink)}
.detail-v2 .display-template-drop-controls{justify-content:center}
.detail-v2 .display-template-orientation button{height:36px;min-height:36px;font-size:var(--fs-xs);padding:0 var(--s3)}
.step-n{background:var(--primary);color:var(--on-primary)}
.step-head h2{font-size:20px}
.detail-send-hint{font-size:var(--fs-xs);color:var(--text-2)}
.detail-v2 .display-template-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,210px),1fr));align-items:stretch}
.detail-v2 .display-template-library .display-template-tile-preview{background:var(--surface-2)!important;border:1px solid var(--line)!important;padding:8px!important}
.detail-v2 .display-template-library .display-template-preview{border-radius:4px;box-shadow:0 0 0 1px var(--line)}
.detail-v2 .display-template-library .display-template-tile-identity strong{font-size:15px}
.detail-v2 .display-template-library .display-template-card{height:100%}
/* the chosen look: a clear 2px frame, a soft halo and a tick inside the corner */
.detail-v2 .display-template-library .display-template-card.is-used,.detail-v2 .display-template-library .display-template-card.is-used.is-on-display{border-color:var(--primary)!important;box-shadow:0 0 0 3px color-mix(in srgb,var(--primary) 22%,transparent)!important}
.detail-v2 .display-template-library .display-template-card.is-used::after{top:14px;right:14px;width:24px;height:24px;z-index:4;box-shadow:0 1px 3px rgba(0,0,0,.3)}
.detail-title .display-settings-name-button{width:40px;height:40px;min-height:40px}
.detail-v2 .display-template-orientation button{height:40px;min-height:40px}
:host([data-w~="m760"]) .app-header{gap:var(--s1)}
:host([data-w~="m760"]) .app-header .brand{min-width:0;flex:0 1 auto}
:host([data-w~="m760"]) .app-header .header-brand-logo{height:30px}
:host([data-w~="m760"]) .app-header .header-brand-link{height:38px;padding:2px 6px}
:host([data-w~="m760"]) .app-header .rail-icon-button{width:40px;height:40px}
:host([data-w~="m760"]) .app-header .header-actions{gap:0;min-width:0;flex:0 0 auto}
:host([data-w~="m760"]) .app-header .lang-btn{min-width:40px;width:40px;height:40px;padding:0}
:host([data-w~="m760"]) .app-header .lang-code{display:none}
:host([data-w~="m760"]) .detail-title h1~.display-settings-name-button{order:1}
:host([data-w~="m760"]) .detail-title h1~.studio-chip{order:2}
/* ---- QA pass 6: paper-only previews, friendly empty preview, "Co dál", mobile ---- */
.device-preview-fit.is-cropped{width:100%!important;max-width:100%!important;height:auto;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:var(--paper);box-shadow:none}
.device-preview-empty span{display:grid;justify-items:center;gap:6px;font-size:var(--fs-s);font-weight:700;color:var(--text-2)}
.device-preview-empty ha-icon{--mdc-icon-size:28px;color:var(--primary-ink)}
.studio-empty-preview{display:grid;place-content:center;justify-items:center;gap:var(--s1);width:100%;padding:var(--s4);border:2px dashed color-mix(in srgb,var(--primary) 45%,var(--line));border-radius:8px;background:var(--primary-soft);color:var(--primary-ink);text-align:center;box-shadow:none;cursor:pointer;min-height:120px}
.studio-empty-preview:hover{border-color:var(--primary);background:color-mix(in srgb,var(--primary-soft) 70%,var(--surface))}
.studio-empty-preview .ep-art svg{width:56px;height:56px}
.studio-empty-preview strong{font-size:var(--fs-l);color:var(--primary-ink)}
.studio-empty-preview small{font-size:var(--fs-s);color:var(--text-2);max-width:26ch}
.studio-next{display:grid;gap:var(--s3);margin-top:var(--s6)}
.studio-next h2{margin:0;font-size:20px;line-height:1.3}
.studio-next-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:var(--s4)}
.studio-next-tile{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:var(--s3);padding:var(--s4);border:1px solid var(--line);border-radius:var(--r-m);background:var(--surface);color:var(--text);text-align:left;box-shadow:var(--shadow-1);min-height:76px}
.studio-next-tile:hover{border-color:var(--primary);box-shadow:var(--shadow-2)}
.studio-next-icon{display:grid;place-items:center;width:44px;height:44px;border-radius:var(--r-s);background:var(--primary-soft);color:var(--primary-ink)}
.studio-next-tile b{display:block;font-size:var(--fs-m)}
.studio-next-tile small{display:block;font-size:var(--fs-s);color:var(--text-2);font-weight:400}
.studio-next-go{color:var(--text-2)}
:host([data-w~="m760"]) .page{padding-bottom:calc(190px + env(safe-area-inset-bottom,0px))}
:host([data-w~="m760"]) .detail-title h1{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;max-width:calc(100% - 52px)}
:host([data-w~="m760"]) .detail-title h1~.studio-chip{flex-basis:auto;margin-left:0}
:host([data-w~="m760"]) .detail-title{row-gap:var(--s1)}
.studio-next h2,.studio-summary h2{text-transform:none;letter-spacing:0;color:var(--text);font-size:20px}
.template-selection-fixed-tools button{min-height:40px;min-width:40px}
.template-selection-fixed-tools span,.template-selection-fixed-tools b{font-size:var(--fs-xs)!important}
:host([data-w~="m760"]) .app-header .header-brand-logo{height:28px}
.detail-v2 .display-template-library .display-template-card.is-span{grid-template-columns:minmax(0,1.15fr) minmax(0,1fr)!important;grid-template-areas:"p h" "p a";align-items:center;column-gap:var(--s4)}
.detail-v2 .display-template-library .display-template-card.is-span .display-template-tile-preview{grid-area:p}
.detail-v2 .display-template-library .display-template-card.is-span .display-template-tile-header{grid-area:h;align-self:end}
.detail-v2 .display-template-library .display-template-card.is-span .display-template-tile-actions{grid-area:a;align-self:start}
.detail-v2 .display-template-library .display-template-card.is-span .display-template-tile-meta{display:none}
.gw-add-actions .studio-btn{height:40px;min-height:40px}
/* ---- QA pass 7: preview card with its own header, portrait displays, no horizontal overflow ---- */
:host{display:block}
.detail-preview-card{display:grid!important;gap:var(--s3)!important;min-width:0;height:auto!important;max-height:none!important;grid-template-rows:none!important;align-content:start!important}
.detail-preview-card .display-template-dropzone,.detail-preview-card .device-preview-wrap{height:auto!important;min-height:0!important;align-self:start}
.detail-preview-card .display-template-drop-controls{order:-1;display:flex;align-items:center;justify-content:space-between;gap:var(--s3);width:100%;padding:0}
.detail-preview-title{font-size:var(--fs-m);font-weight:700;color:var(--text)}
.detail-preview-card .template-preview-mouse-hint{display:none}
.detail-preview-card .display-template-orientation{margin:0;padding:3px;gap:2px}
.detail-preview-card .display-template-orientation button{height:36px;min-height:40px;padding:0 var(--s3);gap:6px}
.detail-preview-card .display-template-orientation button ha-icon{--mdc-icon-size:20px}
.detail-meta{justify-content:center}
.detail-meta span{min-height:32px;box-sizing:border-box}
.detail-preview-card .display-template-dropzone{display:grid;place-items:center;min-width:0}
.detail-preview-card .display-template-dropzone .device-preview-wrap{display:grid;place-items:center}
/* a display standing upright: the preview keeps its proportions and never grows taller than the screen allows */
.detail-preview-card:not(.is-portrait) .device-preview-fit{width:min(100%,calc(150px * var(--frame-ratio,2.2)))!important;margin-inline:auto}
.detail-preview-card.is-portrait .device-preview-fit{width:min(100%,calc(min(340px,40vh) * var(--frame-ratio,.45)))!important;max-width:100%!important;height:auto!important;aspect-ratio:var(--frame-ratio,.45)}
.detail-preview-card.is-portrait .display-template-dropzone{padding:var(--s2) 0}
.studio-card-preview .device-preview-fit,.auto-thumb .device-preview-fit{width:min(100%,calc(min(260px,40vh) * var(--frame-ratio,2.4)))!important;max-width:100%;height:auto!important;aspect-ratio:var(--frame-ratio,2.4);margin:0 auto}
.auto-card .auto-thumb{display:grid;place-items:center}
/* gallery in portrait: smaller columns, every thumbnail in the same upright box */
.detail-v2 .display-template-grid:has(.display-template-tile-preview.is-portrait){grid-template-columns:repeat(auto-fill,minmax(min(100%,150px),1fr))}
.detail-v2 .display-template-library .display-template-tile-preview.is-portrait{display:grid;place-items:center;height:236px;box-sizing:border-box}
.detail-v2 .display-template-library .display-template-tile-preview.is-portrait .display-template-preview{height:100%!important;width:auto!important;max-width:100%}
.detail-v2 .display-template-library .display-template-tile-preview.is-landscape .display-template-preview{width:100%!important}
/* nothing may push the page wider */
.detail-grid>*,.detail-main,.detail-side,.step-card,.display-template-library,.display-template-grid>*{min-width:0}
.detail-v2 .display-template-card{min-width:0}
.detail-meta span{max-width:100%}
.detail-meta span{overflow-wrap:anywhere}
.detail-preview-title{white-space:nowrap}
:host([data-w~="m520"]) .detail-preview-card .display-template-orientation button{padding:0 var(--s2);gap:4px}
:host([data-w~="m520"]) .detail-preview-card .display-template-orientation button span{font-size:var(--fs-xs)}
:host([data-w~="m520"]) .detail-preview-title{font-size:var(--fs-s)}
/* ---- ONE toggle for the whole panel: 52x30 track, 24 px thumb, 3 px gap on every side, thumb travels 22 px ---- */
:host{--tg-off:color-mix(in srgb,var(--text-2) 75%,var(--surface));--tg-on:var(--primary)}
/* button switches (role="switch") and the decorative twins next to a hidden checkbox */
.au-switch,.au-switch-look,.custom-image-cycle-switch i{position:relative!important;display:inline-block!important;flex:none!important;box-sizing:border-box!important;width:52px!important;min-width:52px!important;height:30px!important;min-height:30px!important;margin:0!important;padding:0!important;border:0!important;border-radius:999px!important;background:var(--tg-off)!important;overflow:visible;cursor:pointer;transition:background .15s ease}
.au-switch::after,.au-switch-look::after,.custom-image-cycle-switch i::after,.custom-image-cycle-switch i:after{content:""!important;position:absolute!important;top:3px!important;left:3px!important;right:auto!important;bottom:auto!important;width:24px!important;height:24px!important;border-radius:50%!important;background:#fff!important;box-shadow:0 1px 3px rgba(0,0,0,.35)!important;transform:translateX(0)!important;transition:transform .15s ease!important}
.au-switch.is-on,.au-switch[aria-checked="true"],.au-toggle-row input:checked+.au-switch-look,.custom-image-cycle-switch>input:checked+span i{background:var(--tg-on)!important}
.au-switch.is-on::after,.au-switch[aria-checked="true"]::after,.au-toggle-row input:checked+.au-switch-look::after,.custom-image-cycle-switch>input:checked+span i::after,.custom-image-cycle-switch>input:checked+span i:after{left:3px!important;transform:translateX(22px)!important}
.au-switch:disabled{opacity:.5;cursor:not-allowed}
.au-switch:focus-visible,.au-toggle-row input:focus-visible+.au-switch-look,.custom-image-cycle-switch>input:focus-visible+span i{outline:3px solid var(--focus);outline-offset:2px}
.au-switch::before{content:"";position:absolute;inset:-8px -4px}
.au-toggle-row>input,.custom-image-cycle-switch>input{position:absolute!important;opacity:0!important;width:1px!important;height:1px!important;min-width:0!important;pointer-events:none}
/* native checkboxes used as switches (Zdroje dat, mapa, Designer, meteoradar ...) */
input[type=checkbox]{-webkit-appearance:none!important;appearance:none!important;position:relative;flex:none;box-sizing:border-box!important;width:52px!important;min-width:52px;height:30px!important;margin:0!important;padding:0!important;border:0!important;border-radius:999px!important;background:var(--tg-off)!important;cursor:pointer;transition:background .15s ease;vertical-align:middle}
input[type=checkbox]::before{content:"";position:absolute;top:3px;left:3px;width:24px;height:24px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.35);transform:translateX(0);transition:transform .15s ease}
input[type=checkbox]:checked{background:var(--tg-on)!important}
input[type=checkbox]:checked::before{transform:translateX(22px)}
input[type=checkbox]:disabled{opacity:.5;cursor:not-allowed}
input[type=checkbox]:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.au-toggle-row>input,.custom-image-cycle-switch>input{position:absolute!important}
input[type=checkbox][data-custom-image-cycle]{-webkit-appearance:auto!important;appearance:auto!important;width:20px!important;min-width:20px;height:20px!important;border-radius:4px!important;background:none!important;accent-color:var(--primary)}
input[type=checkbox][data-custom-image-cycle]::before{content:none}
.template-option-switch{grid-template-columns:auto minmax(0,1fr)!important;align-items:center!important}
.template-option-switch,.meteoradar-layer-toggle,.map-check,.gwmap-legend-toggle,.template-component-toggles label,.au-toggle-row,.custom-image-cycle-switch{min-height:40px;cursor:pointer}
.map-check,.gwmap-legend-toggle,.template-component-toggles label,.meteoradar-layer-toggle{display:inline-flex;align-items:center;gap:var(--s2)}
/* real sliders */
input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:30px;margin:0;background:transparent;cursor:pointer;accent-color:var(--primary)}
input[type=range]::-webkit-slider-runnable-track{height:6px;border-radius:999px;background:var(--tg-off)}
input[type=range]::-moz-range-track{height:6px;border:0;border-radius:999px;background:var(--tg-off)}
input[type=range]::-moz-range-progress{height:6px;border-radius:999px;background:var(--tg-on)}
input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;box-sizing:border-box;width:24px;height:24px;margin-top:-9px;border:3px solid var(--tg-on);border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.35)}
input[type=range]::-moz-range-thumb{box-sizing:border-box;width:24px;height:24px;border:3px solid var(--tg-on);border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.35)}
input[type=range]:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
input[type=range]:disabled{opacity:.5;cursor:not-allowed}
:host([data-w~="m1100"]:not([data-w~="m760"])) .app-header{gap:var(--s3)}
:host([data-w~="m1100"]:not([data-w~="m760"])) .app-header .tabbar{margin-left:0;gap:2px;overflow:visible}
:host([data-w~="m1100"]:not([data-w~="m760"])) .app-header .tab{padding:0 var(--s3);font-size:var(--fs-s)}
:host([data-w~="m1100"]:not([data-w~="m760"])) .app-header .tab ha-icon{display:none}
.studio-bar{container:tbar/inline-size;min-width:0}
.studio-toolbar{display:flex;align-items:center;gap:8px;margin:0 0 var(--s4)}
.studio-toolbar .studio-search{order:1;flex:1 1 220px;min-width:220px;width:auto;height:42px}
.studio-toolbar .studio-tools{order:2;display:flex;align-items:center;gap:8px;flex:none}
.studio-toolbar .studio-chips{flex-wrap:nowrap;gap:var(--s2)}
.studio-toolbar .studio-chip-btn{height:42px;min-height:42px;padding:0 12px;font-size:var(--fs-s);white-space:nowrap}
.studio-toolbar .studio-sort{display:flex;align-items:center;gap:var(--s2);height:42px;margin:0;color:var(--text-2);font-size:var(--fs-s)}
.studio-toolbar .studio-sort>span{display:none}
.studio-toolbar .studio-sort select{field-sizing:content;height:42px;min-height:42px;padding:0 10px;border:1px solid var(--line);border-radius:var(--r-pill);background:var(--surface);color:var(--text);font:inherit;font-size:var(--fs-s);font-weight:700}
.studio-toolbar .studio-seg{display:inline-flex;flex:none;height:42px;box-sizing:border-box;padding:0;gap:0;border:1px solid var(--line);border-radius:var(--r-pill);background:var(--surface-2)}
.studio-toolbar .studio-seg button{display:inline-flex;align-items:center;justify-content:center;gap:var(--s2);height:40px;min-height:40px;min-width:40px;padding:0 10px;border:0;border-radius:var(--r-pill);background:transparent;color:var(--text-2);font:inherit;font-size:var(--fs-s);font-weight:700;white-space:nowrap;box-shadow:none;cursor:pointer}
.studio-toolbar .studio-seg button ha-icon{--mdc-icon-size:20px}
.studio-toolbar .studio-seg button.on{background:var(--surface);color:var(--primary-ink);box-shadow:0 1px 3px rgba(23,32,51,.14)}
.studio-toolbar .studio-seg button>span{display:none}
@container tbar (min-width:1700px){
.studio-toolbar .studio-sort>span{display:inline}
.studio-toolbar .studio-seg button{padding:0 var(--s3)}
.studio-toolbar .studio-seg button>span{display:inline}
}
@container tbar (max-width:1479px){
.studio-toolbar .studio-scan-note{position:absolute;top:calc(100% + 2px);right:0;max-width:none;white-space:nowrap}
.studio-toolbar:has(.studio-scan-note:not(:empty)){margin-bottom:var(--s5)}
}
@container tbar (max-width:1279px){
.studio-toolbar{flex-wrap:wrap}
.studio-toolbar .studio-tools{order:3;flex:1 1 100%;flex-wrap:wrap}
.studio-toolbar .studio-scan.is-toolbar{order:2}
.studio-toolbar .studio-seg{margin-left:auto}
.studio-toolbar:has(.studio-scan-note:not(:empty)){margin-bottom:var(--s4);row-gap:var(--s5)}
}
@container tbar (max-width:480px){
.studio-toolbar .studio-scan-label{display:none}
.studio-toolbar .studio-scan.is-toolbar .studio-btn{width:42px;padding:0}
.studio-toolbar .studio-chips{flex:1 1 100%}
.studio-toolbar .studio-chip-btn{flex:1 1 auto}
.studio-toolbar .studio-sort{flex:1 1 100%;min-width:0}
.studio-toolbar .studio-sort select{flex:1;width:100%;min-width:0}
.studio-toolbar .studio-seg{margin-left:0}
}
.studio-few{grid-template-columns:minmax(0,1fr) 340px;gap:var(--s5);align-items:start}
.studio-summary{margin:0}
.detail-v2 .display-template-library .display-template-tile-header{order:2}
.detail-v2 .display-template-library .display-template-tile-actions{order:3}
.detail-v2 .display-template-library .display-template-card.is-span{grid-template-areas:"p s" "p h" "p a"}
.gal-actionbar{position:sticky;bottom:var(--s3);z-index:6;display:flex;align-items:center;justify-content:space-between;gap:var(--s3);margin-top:var(--s5);padding:var(--s2) var(--s2) var(--s2) var(--s4);border:1px solid var(--line);border-radius:var(--r-pill);background:var(--surface);color:var(--text);box-shadow:var(--shadow-2,0 6px 20px rgba(0,0,0,.18));font-size:var(--fs-m)}
.gal-actionbar .studio-btn{flex:none;min-height:40px;white-space:nowrap}
.step-status{display:grid;grid-template-columns:auto 1fr;gap:var(--s3);align-items:start;padding:var(--s3) var(--s4);border-radius:var(--r-s);border:1px solid var(--line);font-size:var(--fs-s);line-height:1.5}
.step-status b{display:block;font-size:var(--fs-m)}
.step-status ha-icon{--mdc-icon-size:24px;margin-top:2px}
.step-status.is-complete{background:var(--ok-soft);color:var(--text)}.step-status.is-complete ha-icon{color:var(--ok)}
.step-status.is-partial{background:var(--warn-soft);color:var(--text)}.step-status.is-partial ha-icon{color:var(--warn)}
.step-status.is-empty{background:var(--bad-soft);color:var(--text)}.step-status.is-empty ha-icon{color:var(--bad)}
:host([data-w~="m760"]) .step-card[data-step="choose"]{display:flex;flex-direction:column}
:host([data-w~="m760"]) .step-card[data-step="choose"]>.step-head{order:-3;margin:0}
:host([data-w~="m760"]) .step-card[data-step="choose"]>.gal-actionbar{order:-1;position:static;margin:0;border-radius:var(--r-m);background:var(--primary-soft);border-color:transparent;box-shadow:none;color:var(--primary-ink);padding:var(--s2) var(--s2) var(--s2) var(--s3)}
/* tablet (761-1200 px): the "Vybráno / Dál" bar sits in the flow above the cards instead of floating over their top row */
:host([data-w~="m1200"]:not([data-w~="m760"])) .step-card[data-step="choose"]{display:flex;flex-direction:column}
:host([data-w~="m1200"]:not([data-w~="m760"])) .step-card[data-step="choose"]>.step-head{order:-3}
:host([data-w~="m1200"]:not([data-w~="m760"])) .step-card[data-step="choose"]>.gal-actionbar{order:-1;position:static;margin:0 0 var(--s5);border-radius:var(--r-m);background:var(--primary-soft);border-color:transparent;box-shadow:none;color:var(--primary-ink);padding:var(--s2) var(--s2) var(--s2) var(--s4)}
/* ---- gallery v3: larger, calmer cards; colour preview switch ---- */
.cp-box{display:grid;gap:var(--s2);padding:var(--s3) var(--s4);border:1px solid var(--line);border-radius:var(--r-m);background:var(--surface-2);min-width:0}
.cp-head{display:flex;align-items:center;gap:var(--s2);font-size:var(--fs-s);color:var(--text)}
.cp-head ha-icon{--mdc-icon-size:20px;color:var(--primary-ink)}
.cp-inks{margin-left:auto;display:flex;gap:4px}
.cp-ink{display:block;width:14px;height:14px;border-radius:50%;box-shadow:0 0 0 1px var(--line)}
.cp-chips{display:flex;flex-wrap:wrap;gap:var(--s2)}
.cp-chip{min-height:40px;padding:0 14px;border-radius:var(--r-pill);border:1px solid var(--line);background:var(--surface);color:var(--text);font:inherit;font-size:var(--fs-xs);font-weight:700;cursor:pointer;white-space:nowrap}
.cp-chip:hover{border-color:var(--primary)}
.cp-chip[aria-pressed="true"]{background:var(--primary);border-color:var(--primary);color:var(--on-primary)}
.cp-note{margin:0;font-size:var(--fs-xs);line-height:1.45;color:var(--text-2)}
.cp-note.is-warn{color:var(--text);padding:var(--s2) var(--s3);border-radius:var(--r-s);background:var(--warn-soft)}
.detail-preview-card .cp-box{margin-top:var(--s3)}.detail-preview-card .cp-inks{display:none}.detail-preview-card .cp-chips{gap:6px}.detail-preview-card .cp-chip{padding:0 12px}
:host([data-w~="m520"]) .cp-chips{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;padding-bottom:2px}
:host([data-w~="m520"]) .cp-chips::-webkit-scrollbar{display:none}
:host([data-w~="m520"]) .cp-chip{flex:none}
/* ---- Výběr šablon (krok 1): jeden ovládací pruh = hledání + stav + barevný náhled ---- */
.cp-strips{display:flex;align-items:center;gap:var(--s3);min-width:0}
.cp-label{display:inline-flex;align-items:center;gap:var(--s2);flex:none;font-size:var(--fs-s);font-weight:700;color:var(--text)}
.cp-label ha-icon{--mdc-icon-size:18px;color:var(--primary-ink)}
.cp-opts{flex:1 1 auto;display:flex;flex-wrap:wrap;gap:var(--s2);min-width:0}
.cp-opt{position:relative;display:grid;grid-template-columns:minmax(0,1fr);align-content:center;gap:4px;flex:0 1 auto;min-width:0;min-height:40px;padding:4px 12px;border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface);color:var(--text);font:inherit;font-size:var(--fs-xs);font-weight:700;line-height:1.2;text-align:left;white-space:nowrap;cursor:pointer}
.cp-opt:hover{border-color:var(--primary)}
.cp-opt[aria-pressed="true"]{border-color:var(--primary);background:var(--primary-soft);color:var(--primary-ink);box-shadow:inset 0 0 0 1px var(--primary)}
.cp-bar{display:block;line-height:0}
.cp-name{display:inline-flex;align-items:center;gap:6px}
.cp-flag{display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--text-2);opacity:.75}
:host([data-w~="m520"]) .cp-opts{gap:6px}
:host([data-w~="m520"]) .cp-opt{flex:1 1 auto;padding:4px 8px}
.gal-actionbar{border-radius:var(--r-m)}
:host([data-w~="m1200"]) .cp-strips{display:grid;gap:var(--s2)}
.detail-v2 .display-template-library .display-template-card{display:flex;flex-direction:column;gap:var(--s3);padding:var(--s3);border:1px solid var(--line);border-radius:var(--r-l);background:var(--surface);box-shadow:var(--shadow-1);transition:transform .15s ease,box-shadow .15s ease,border-color .15s ease}
.detail-v2 .display-template-library .display-template-card:hover{transform:translateY(-2px);box-shadow:var(--shadow-2)}
.detail-v2 .display-template-library .display-template-card .display-template-tile-preview{padding:10px!important;border:0!important;border-radius:var(--r-m);background:linear-gradient(150deg,var(--surface-2),color-mix(in srgb,var(--primary) 9%,var(--surface-2)))!important}
.detail-v2 .display-template-library .display-template-card .display-template-preview{border-radius:5px;box-shadow:0 0 0 1px rgba(0,0,0,.12),0 3px 10px rgba(10,40,45,.2)}
.detail-v2 .display-template-library .display-template-drag-card .display-template-kind-icon{display:none}
.detail-v2 .display-template-library .display-template-card .display-template-tile-header{order:1;display:block;padding:0 var(--s1)}
.detail-v2 .display-template-library .display-template-card .display-template-tile-identity{display:grid;gap:var(--s1);min-width:0}
.detail-v2 .display-template-library .display-template-card .display-template-tile-identity strong{font-size:var(--fs-l);line-height:1.25;font-weight:700;color:var(--text);white-space:normal;overflow:visible}
.detail-v2 .display-template-library .display-template-card .display-template-tile-identity small{font-size:var(--fs-s);line-height:1.4;color:var(--text-2);white-space:normal!important;display:-webkit-box!important;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden!important;max-height:2.85em}
.detail-v2 .display-template-library .display-template-drag-card .display-template-tile-meta{display:none}
.detail-v2 .display-template-library .display-template-card .display-template-tile-actions{order:3;margin-top:auto}
/* potvrzení smazání vlastní šablony: řádek na kartě / v menu, bez modálního okna */
.tpl-del-confirm{display:flex;align-items:center;gap:var(--s2);flex-wrap:wrap;box-sizing:border-box;padding:var(--s2) var(--s3);border:1px solid var(--bad);border-radius:var(--r-s);background:var(--surface);color:var(--text)}
.tpl-del-confirm.is-card{position:absolute;left:var(--s2);right:var(--s2);bottom:var(--s2);z-index:30;box-shadow:var(--shadow-2,0 6px 20px rgba(0,0,0,.25))}
.tpl-del-confirm.is-menu{margin:2px 0;background:var(--bad-soft)}
.tpl-del-confirm.is-card .tpl-del-q{flex:1 1 100%}
.tpl-del-confirm.is-card button{flex:1 1 0}
.tpl-del-q{flex:1 1 auto;font-weight:700;font-size:var(--fs-s,14px)}
.tpl-del-yes,.tpl-del-no{min-height:44px;padding:0 var(--s3);border-radius:var(--r-s);font:inherit;font-weight:700;cursor:pointer}
.tpl-del-yes{border:1px solid var(--bad);background:var(--bad);color:#fff}
.tpl-del-yes:hover{filter:brightness(.92)}
.tpl-del-no{border:1px solid var(--line);background:var(--surface);color:var(--text)}
.tpl-del-yes:focus-visible,.tpl-del-no:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
`;
