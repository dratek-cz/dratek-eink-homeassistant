// DRATEK Studio design system (the shared visual language of the whole panel).
// Spec: design-proposal/SJEDNOCENI.md. This layer is appended LAST to the panel stylesheet
// (panel-render-ui.mixin.js) and, for the template editor, after the editor styles, so it wins at
// equal specificity. It adds tokens, and the "one look" rules that the screens used to
// each define a little differently. It introduces no new markup and no behaviour.
//
// Scales (the existing Studio tokens stay; this file only completes them):
//   space   --s1..--s7   4 8 12 16 24 32 48
//   radius  --r-xs 6 (tiny parts) / --r-s 8 (controls: buttons, fields) / --r-m 14 (cards) /
//           --r-l 20 (dialogs, sheets) / --r-pill (chips, segments, tabs, toggles, round icon buttons)
//   height  --ctl-h 40 (every visible button, chip and field) / --ctl-h-lg 48 (primary call to action)
//           44 stays only for hit areas without a box (back links, list rows, navigation)
//   type    --fs-xs 13 / --fs-s 14 / --fs-m 16 / --fs-l 18 / --fs-xl 22 / --fs-xxl 30
//   shadow  --shadow-1 cards at rest / --shadow-2 raised, menus, popovers / --shadow-3 dialogs
//   motion  --t 150ms ease (everything), reduced motion switches it off in panel-studio-theme.js
//   layers  --z-sticky 30 / --z-nav 40 / --z-menu 60 / --z-modal 600 / --z-editor 1500
export const DS_TOKENS_CSS = `
:host{--r-xs:6px;--ctl-h:40px;--ctl-h-lg:48px;--hit:44px;--t:.15s ease;--scrim:rgba(8,20,22,.55);
--fw-regular:400;--fw-medium:600;--fw-bold:700;--lh-tight:1.25;--lh-body:1.45;
--content-max:1680px;--page-gutter:var(--s5);--section-gap:var(--s5);--stack-gap:var(--s3);
--z-sticky:30;--z-nav:40;--z-menu:60;--z-modal:600;--z-editor:1500}
:host([data-dratek-dark="true"]){--scrim:rgba(0,0,0,.62)}
@media(prefers-color-scheme:dark){:host(:not([data-dratek-dark])){--scrim:rgba(0,0,0,.62)}}
@media(pointer:coarse){:host{--ctl-h:44px;--ctl-h-lg:52px}}
`;

export const DS_CSS = `
/* ===== buttons: one height, one radius. Action buttons are rounded rectangles, chips and tabs are pills ===== */
.studio-btn,.map-btn,.refresh-ports-btn,.price-sale-btn{min-height:var(--ctl-h);height:var(--ctl-h);border-radius:var(--r-s);font-size:var(--fs-s);font-weight:var(--fw-bold)}
.studio-btn.is-big,.display-template-send-button,.gateway-cta-primary,.gateway-create-block .gateway-cta-primary,.custom-image-studio-submit button{min-height:var(--ctl-h-lg);height:var(--ctl-h-lg);border-radius:var(--r-m);font-size:var(--fs-m);font-weight:var(--fw-bold)}
.studio-btn.is-text,.studio-btn.is-ghost{border-radius:var(--r-s)}
.page .system-alert .system-alert-action,.page .system-alert.is-info .system-alert-action,.system-alert-action,.au-delete{min-height:var(--ctl-h);height:auto;padding:0 var(--s4);border-radius:var(--r-s);font-size:var(--fs-s);font-weight:var(--fw-bold)}
.gal2-btn,.gal2-cat{height:var(--ctl-h);min-height:var(--ctl-h)}
.gal2-btn{min-width:var(--ctl-h)}
@media(max-width:760px){.gal2-btn{padding:0;width:var(--ctl-h)}}
.system-alert-action{background:var(--bad);color:var(--on-primary)}
/* ===== fields: one box for text input, select and textarea in forms ===== */
.field input,.field select,.field textarea,#deviceSelect,.tset-input,.dd-select,.dk-select,.gw-manual input,.gw-rename input,.field-with-icon select,.field-with-icon input,.gateway-form-fields input,.gateway-create-block .gateway-form-fields input,.gateway-create-block .field-with-icon select,.gateway-name-edit input,.studio-name-input,.e3w-field select,.e3w-field input[type=text],.e3w-field input[type=number]{border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface);color:var(--text);font-size:var(--fs-m);font-weight:var(--fw-regular);line-height:var(--lh-tight);box-sizing:border-box}
.field input,.field select,.tset-input,.dd-select,.dk-select,.gw-manual input,.gw-rename input,.field-with-icon select,.field-with-icon input,.gateway-form-fields input,.gateway-create-block .gateway-form-fields input,.gateway-create-block .field-with-icon select,.gateway-name-edit input,.studio-name-input,.e3w-field select,.e3w-field input[type=text],.e3w-field input[type=number]{min-height:var(--ctl-h);height:auto}
.field input:focus,.field select:focus,.field textarea:focus,.tset-input:focus,.dd-select:focus,.dk-select:focus,.gw-manual input:focus,.gw-rename input:focus,.field-with-icon select:focus,.field-with-icon input:focus,.gateway-form-fields input:focus,.studio-name-input:focus{outline:3px solid var(--focus);outline-offset:1px;border-color:var(--primary);box-shadow:none}
.field-with-icon select,.field-with-icon input,.gateway-create-block .field-with-icon select{padding-left:36px}
/* ===== cards: one outline, one radius, one resting shadow ===== */
.card,.adv-panel,.gateway-panel,.gw-card,.auto-card,.sd-card,.connection-map-card,.studio-card{border:1px solid var(--line);border-radius:var(--r-m);background:var(--surface);box-shadow:var(--shadow-1)}
.gateway-panel{background:var(--surface)}
/* ===== dialogs and sheets: one scrim, one radius, one shadow, a bottom sheet on phones ===== */
.send-dialog-backdrop,.wizard-backdrop,.modal-backdrop,.price-sale-dialog-backdrop{background:var(--scrim);backdrop-filter:none}
.send-dialog,.wizard,.template-space-dialog,.price-sale-dialog{border-radius:var(--r-l);background:var(--surface);color:var(--text);box-shadow:var(--shadow-3)}
.template-space-dialog{border:0}
.wizard-backdrop,.price-sale-dialog-backdrop{padding:var(--s4)}
@media(max-width:760px){.send-dialog,.wizard{border-radius:var(--r-l) var(--r-l) 0 0}}
/* dialog titles: 22 / 700, the same everywhere */
.send-dialog h2,.gw-wiz-head h2,.step-head h2,.template-space-dialog h2,.price-sale-header-text h2,.help-pop h2{font-size:var(--fs-xl);font-weight:var(--fw-bold);line-height:var(--lh-tight);letter-spacing:0;color:var(--text)}
.template-space-dialog h2,.price-sale-header-text h2{margin-top:0}
/* ===== typography: page title 30 / section title 18 / small label 13 ===== */
.page h1,.detail-title h1,.studio-head-title h1,.studio-head h1{font-size:var(--fs-xxl);font-weight:var(--fw-bold);line-height:1.2;letter-spacing:-.01em;color:var(--text)}
:host([data-w~="m760"]) .page h1,:host([data-w~="m760"]) .detail-title h1,:host([data-w~="m760"]) .studio-head-title h1{font-size:26px}
.adv-section h2,.gal2-sec h3,.gal-group h3,.gw-found-top h3,.connection-map-card>.section-title h2,.map-route-list .section-title h2{font-size:var(--fs-l);font-weight:var(--fw-bold);line-height:var(--lh-tight);letter-spacing:0;text-transform:none;color:var(--text)}
.sd-body h4,.e3-pop h4{font-size:var(--fs-xs);font-weight:var(--fw-bold);letter-spacing:.05em;text-transform:uppercase;color:var(--text-2)}
/* ===== empty states: 22 / 700 title, centred, same spacing ===== */
.sd-empty h2,.studio-empty-state h2,.empty-state h2,.automation-empty h2{font-size:var(--fs-xl);font-weight:var(--fw-bold);line-height:var(--lh-tight);letter-spacing:0;text-transform:none;color:var(--text)}
.empty-state,.automation-empty,.studio-empty-state,.sd-empty{gap:var(--s3);color:var(--text-2)}
/* ===== gateway stall protection (panel-gateway.mixin.js) ===== */
/* The older compact-card rule gave the second row the spare height, so a taller neighbour tore the name away from the picture. */
.gw-card{grid-template-rows:none}
.gw-card.stuck{border-color:color-mix(in srgb,var(--warn) 65%,var(--line))}
.gw-card .gateway-note.is-warn{background:var(--warn-soft);color:var(--text)}
.gw-card .gateway-note.is-warn ha-icon{color:var(--warn)}
.gwd-actions{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--s2) var(--s3)}
.gwd-actions .studio-chip{white-space:normal}
.gwd-body{display:grid;gap:var(--s2);padding:var(--s2) 0 0;font-size:var(--fs-s);color:var(--text)}
.gwd-check{display:flex;align-items:center;gap:var(--s3);min-height:var(--hit);font-weight:var(--fw-bold);cursor:pointer}
.gwd-check input{width:20px;height:20px;flex:none;margin:0;accent-color:var(--primary)}
.gwd-check input:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.gwd-field{display:grid;gap:var(--s1);margin-top:var(--s2);min-width:0}
.gwd-field label{font-weight:var(--fw-bold)}
.gwd-field select{width:100%;min-width:0;padding:0 var(--s3)}
.gwd-help,.gwd-last{margin:0;line-height:var(--lh-body);overflow-wrap:anywhere}
.gwd-help{color:var(--text-2)}
.gwd-help.is-warn{color:var(--warn)}
.gwd-last{margin-top:var(--s2)}
/* ===== layout: pages share one width; focused flows (wizards) stay narrow on purpose ===== */
.adv-page{max-width:none}
`;

// Template editor: the editor keeps its own 44 px touch size (it is a tool surface used on tablets),
// but its fields, menus and popovers share the radius, shadow and scrim of the rest of the panel.
export const DS_EDITOR_CSS = `
.e3-shell .e3-menu,.e3-shell .e3-ctx,.e3-shell .e3-pop,.e3-shell .e3-view{box-shadow:var(--shadow-2)}
.e3-shell .e3-guide-card{border-radius:var(--r-l);box-shadow:var(--shadow-3)}
`;
