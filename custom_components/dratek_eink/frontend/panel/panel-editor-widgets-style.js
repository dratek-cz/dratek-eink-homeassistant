// Styl widgetů v editoru (galerie, formulář, motivy).
export const E3W_STYLE = `
.e3w-tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-bottom:8px}
@media(min-width:560px){.e3w-tiles{grid-template-columns:repeat(3,minmax(0,1fr))}}
.e3w-tile{display:flex;flex-direction:column;gap:6px;padding:8px;border:1px solid var(--e3-line);border-radius:14px;background:var(--e3-surface);color:var(--e3-text);text-align:left;cursor:pointer;min-width:0}
.e3w-tile:hover{border-color:color-mix(in srgb,var(--e3-primary) 45%,var(--e3-line));background:var(--e3-soft)}
.e3w-prev{position:relative;display:block;width:100%;height:0;padding-bottom:60%;flex:0 0 auto;border:1px solid var(--e3-line);border-radius:var(--r-s);background:#fff;overflow:hidden}
.e3w-prev svg{position:absolute;inset:6px;display:block;width:calc(100% - 12px);height:calc(100% - 12px)}
.e3w-name{font-weight:700;font-size:14px;line-height:1.25}
.e3w-tile small{color:var(--e3-text2);font-size:13px;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
[data-e3w-states]>.e3w-field,[data-e3w-states]>*+*{margin-top:10px}
.e3w-note{margin:0 0 8px;padding:9px 11px;border-radius:var(--r-m);background:var(--e3-soft);font-size:13px;line-height:1.4}
.e3w-sug{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.e3w-chip{display:inline-flex;align-items:center;gap:5px;min-height:44px;padding:0 10px;border:1px solid var(--e3-line);border-radius:999px;background:var(--e3-surface);color:var(--e3-text);font-size:13px;cursor:pointer;max-width:100%}
.e3w-chip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.e3w-chip:hover{border-color:var(--e3-primary);color:var(--e3-primary)}
.e3w-themes{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.e3w-theme{display:grid;gap:4px;padding:5px;border:1px solid var(--e3-line);border-radius:var(--r-s);background:var(--e3-surface);color:var(--e3-text);font-size:13px;cursor:pointer;text-align:center}
.e3w-theme{min-width:0;overflow:hidden}
.e3w-theme .e3w-prev{padding-bottom:50%;border-radius:6px}
.e3w-theme .e3w-prev svg{inset:2px;width:calc(100% - 4px);height:calc(100% - 4px)}
.e3w-sw{display:block;width:22px;height:22px;border-radius:6px;border:2px solid currentColor;box-sizing:border-box}
.e3w-sw.is-simple{border-style:dashed;opacity:.7}
.e3w-sw.is-bold{background:#e31b1b;border-color:#e31b1b}
.e3w-sw.is-dark{background:#111;border-color:#111}
.e3w-theme.is-on{border-color:var(--e3-primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--e3-primary) 30%,transparent)}
.e3w-field select,.e3w-field input[type=text],.e3w-field input[type=number]{width:100%;min-height:44px;padding:0 10px;border:1px solid var(--e3-line);border-radius:var(--r-s);background:var(--e3-surface);color:var(--e3-text);font:inherit}
.e3w-check{display:flex;align-items:center;gap:10px;min-height:44px;font-size:14px}
.e3w-check input{width:22px;height:22px}
.e3-sec-mini summary{display:flex;align-items:center;min-height:44px;cursor:pointer;font-size:14px}
.e3w-fmt{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:6px}
.e3w-fmt label{display:grid;gap:2px;font-size:13px;color:var(--e3-text2)}
.e3w-icons summary{display:flex;align-items:center;gap:10px;min-height:44px;padding:0 10px;border:1px solid var(--e3-line);border-radius:var(--r-s);cursor:pointer;background:var(--e3-surface)}
.e3w-icongrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(44px,1fr));gap:4px;margin-top:6px;max-height:220px;overflow:auto}
.e3w-icongrid button{display:grid;place-items:center;min-height:44px;border:1px solid var(--e3-line);border-radius:8px;background:var(--e3-surface);color:var(--e3-text);cursor:pointer}
.e3w-icongrid button.is-on{border-color:var(--e3-primary);background:var(--e3-soft)}
.e3w-icongrid svg,.e3w-icons summary svg{width:22px;height:22px;fill:currentColor}
.e3-shell .e3w-g{font-size:13px}
.e3w-linked{font-size:13px;color:var(--e3-text2);margin:4px 0}
.e3w-colors{display:flex;flex-wrap:wrap;gap:6px}
.e3w-colors button{display:grid;place-items:center;width:44px;height:44px;padding:0;border:1px solid var(--e3-line);border-radius:var(--r-s);background:var(--e3-surface);color:var(--e3-text);font:700 14px/1 inherit;cursor:pointer}
.e3w-colors button span{display:block;width:24px;height:24px;border-radius:50%;background:var(--c,transparent);box-shadow:inset 0 0 0 1px rgba(127,127,127,.7)}
.e3w-colors button.is-auto span{display:grid;place-items:center;box-shadow:none}
.e3w-colors button.is-on{border-color:var(--e3-primary);box-shadow:0 0 0 2px var(--e3-primary);background:var(--e3-soft)}
.e3w-seg{display:flex;flex-wrap:wrap;gap:6px}
.e3w-seg button{display:inline-flex;align-items:center;justify-content:center;gap:6px;flex:1 1 auto;min-height:44px;padding:0 10px;border:1px solid var(--e3-line);border-radius:var(--r-s);background:var(--e3-surface);color:var(--e3-text);font:600 13px/1.2 inherit;cursor:pointer}
.e3w-seg button.is-on{border-color:var(--e3-primary);box-shadow:0 0 0 2px var(--e3-primary);background:var(--e3-soft)}
.e3w-colorrow{display:grid;gap:6px;margin-bottom:10px}
.e3w-unit{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:end}
.e3w-unit .e3w-check{margin-bottom:0}
.e3w-unit .e3-flabel{white-space:nowrap}
.e3w-unit>*{min-width:0}.e3w-unit>:first-child{grid-template-columns:minmax(0,1fr)}.e3w-unit input[type=text]{box-sizing:border-box}
.e3w-iconbtn{display:flex;align-items:center;gap:10px;width:100%;min-height:48px;padding:0 12px;border:1px solid var(--e3-line);border-radius:var(--r-s);background:var(--e3-surface);color:var(--e3-text);font:600 14px/1.2 inherit;cursor:pointer;text-align:left}
.e3w-iconbtn span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.e3w-iconbtn svg{width:26px;height:26px;fill:currentColor;flex:none}
.e3w-iconpop{display:grid;gap:8px;margin-top:8px;padding:8px;border:1px solid var(--e3-line);border-radius:var(--r-m);background:var(--e3-soft)}
.e3w-iconpop input,.e3w-iconcustom input{width:100%;min-height:44px;padding:0 10px;border:1px solid var(--e3-line);border-radius:var(--r-s);background:var(--e3-surface);color:var(--e3-text);font:inherit}
.e3w-icongrid button[hidden]{display:none}
.e3w-iconcustom{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px}
.e3w-field input:disabled{opacity:.5}
.e3w-check input[type=checkbox]{accent-color:var(--e3-primary)}
.e3w-fixunit{display:grid;gap:2px;margin-top:6px;font-size:13px;color:var(--e3-text2)}
.e3-sec-mini input[type=text],.e3-sec-mini select{width:100%;min-height:44px;padding:0 10px;border:1px solid var(--e3-line);border-radius:var(--r-s);background:var(--e3-surface);color:var(--e3-text);font:inherit}
.e3-shell .e3p-sub-title{margin:14px 0 8px;font-size:15px;color:var(--e3-text2)}

/* ---- výběr widgetů (panel-editor-widgets-picker.mixin.js) ---- */
.e3p{position:absolute;left:0;top:0;bottom:0;z-index:30;width:min(960px,calc(100% - 110px));display:grid;grid-template-columns:230px minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto;background:var(--e3-surface);color:var(--e3-text);border-right:1px solid var(--e3-line);box-shadow:14px 0 44px rgba(15,35,40,.24);animation:e3pop .14s ease-out}
.e3p.is-dragging{opacity:0;pointer-events:none;transition:opacity .15s}
.e3p-head{grid-column:1/-1;display:flex;align-items:center;flex-wrap:wrap;gap:10px 14px;padding:10px 14px;border-bottom:1px solid var(--e3-line)}
.e3p-title{flex:0 0 auto;font-size:19px}
.e3p-search{flex:1 1 260px;display:flex;align-items:center;gap:8px;min-height:46px;padding:0 12px;border:1px solid var(--e3-line);border-radius:var(--r-s);background:var(--e3-surface2)}
.e3p-search:focus-within{border-color:var(--e3-primary);background:var(--e3-surface)}
.e3p-search input{flex:1 1 auto;min-width:0;min-height:42px;border:0;background:transparent;color:var(--e3-text);font:inherit;font-size:16px;outline:none}
.e3p-search kbd{flex:0 0 auto;min-width:24px;padding:1px 7px;border:1px solid var(--e3-line);border-radius:6px;color:var(--e3-text2);font:inherit;font-size:14px;text-align:center}
.e3p-disp{display:inline-flex;align-items:center;gap:6px;color:var(--e3-text2);font-size:14px;white-space:nowrap}
.e3p-nav{grid-row:2/4;display:flex;flex-direction:column;gap:2px;overflow-y:auto;padding:10px;border-right:1px solid var(--e3-line);background:var(--e3-surface2)}
.e3p-nav-item{display:flex;align-items:center;gap:10px;min-height:46px;padding:0 12px;border:0;border-radius:var(--r-s);background:transparent;color:var(--e3-text);font:inherit;font-size:15px;text-align:left;cursor:pointer}
.e3p-nav-item{justify-content:flex-start}
.e3p-nav-item small{margin-left:auto;color:var(--e3-text2);font-size:14px}
.e3p-nav-item:hover{background:var(--e3-soft)}
.e3p-nav-item.is-on{background:var(--e3-soft);color:var(--e3-primary);font-weight:700;box-shadow:inset 3px 0 0 var(--e3-primary)}
.e3p-nav-item[hidden]{display:none}
.e3p-nav-item.is-minor{font-size:14px;color:var(--e3-text2)}
.e3p-nav-item.is-minor.is-on{color:var(--e3-primary)}
.e3p-nav-sep{display:block;height:1px;margin:8px 4px;background:var(--e3-line)}
.e3p-body.e3-add-body{grid-row:2;grid-column:2;overflow-y:auto;padding:6px 18px 24px;scroll-behavior:smooth}
.e3p-foot{grid-row:3;grid-column:2;display:flex;align-items:center;flex-wrap:wrap;gap:6px 16px;padding:8px 18px;border-top:1px solid var(--e3-line);font-size:14px;color:var(--e3-text2)}
.e3p-hint{display:inline-flex;align-items:center;gap:6px}
.e3p-last{display:inline-flex;align-items:center;gap:6px;color:var(--e3-ok);font-weight:700}
.e3p-keep{margin-left:auto;display:inline-flex;align-items:center;gap:8px;min-height:44px;cursor:pointer}
.e3p-keep input{width:22px;height:22px}
.e3p-sec-title{display:flex;align-items:baseline;gap:8px;margin:22px 0 12px;font-size:18px}
.e3p-sec:first-child .e3p-sec-title{margin-top:8px}
.e3p-sec-title small{color:var(--e3-text2);font-size:14px;font-weight:600}
.e3p-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:16px}
.e3p-card{display:flex;flex-direction:column;min-width:0;border:1px solid var(--e3-line);border-radius:var(--r-m);background:var(--e3-surface);overflow:hidden;transition:border-color .15s,box-shadow .15s}
.e3p-card:hover,.e3p-card:focus-within{border-color:color-mix(in srgb,var(--e3-primary) 55%,var(--e3-line));box-shadow:0 6px 18px rgba(15,35,40,.12)}
.e3p-main{flex:1 1 auto;display:flex;flex-direction:column;align-items:stretch;gap:6px;padding:10px 10px 8px;border:0;background:transparent;color:var(--e3-text);font:inherit;text-align:left;cursor:pointer;min-width:0}
.e3p-main:focus-visible{outline:3px solid var(--brand-orange,#ff6600);outline-offset:-3px}
.e3p-prev{position:relative;display:block;width:100%;height:0;padding-bottom:62%;flex:0 0 auto;background:#fff;border:1px solid var(--e3-line);border-radius:var(--r-s);overflow:hidden}
.e3p-prev svg{position:absolute;inset:10px;display:block;width:calc(100% - 20px);height:calc(100% - 20px)}
.e3p-map{position:absolute;right:8px;bottom:8px;display:block;width:44px;border:1.5px solid #8aa2a6;background:#eef3f3;border-radius:3px}
.e3p-map i{position:absolute;left:50%;top:50%;display:block;transform:translate(-50%,-50%);background:color-mix(in srgb,var(--e3-primary) 55%,#fff);border-radius:1px}
.e3p-grab{position:absolute;left:6px;top:6px;display:grid;place-items:center;color:#5d7378;opacity:0;transition:opacity .15s}
.e3p-main:hover .e3p-grab,.e3p-main:focus-visible .e3p-grab{opacity:.85}
.e3p-name{font-size:16px;font-weight:700;line-height:1.25}
.e3p-desc{font-size:14px;line-height:1.4;color:var(--e3-text2)}
.e3p-ctl{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px 8px;padding:6px 8px 10px;border-top:1px solid var(--e3-line)}
.e3p-seg{display:inline-flex;border:1px solid var(--e3-line);border-radius:var(--r-s);overflow:hidden}
.e3p-seg button{min-width:44px;min-height:44px;margin:0;padding:0 6px;border:0;background:var(--e3-surface);color:var(--e3-text);font:inherit;font-size:14px;font-weight:700;cursor:pointer}
.e3p-seg button+button{border-left:1px solid var(--e3-line)}
.e3p-seg button.is-on{background:var(--e3-primary);color:var(--e3-on,#fff)}
.e3p-themes{display:inline-flex;gap:2px}
.e3p-themes button{display:grid;place-items:center;width:44px;height:44px;margin:0;padding:0;border:0;border-radius:var(--r-s);background:transparent;cursor:pointer}
.e3p-themes button.is-on{background:var(--e3-soft);box-shadow:inset 0 0 0 2px var(--e3-primary)}
.e3p-themes .e3w-sw{color:#51666b;background:#fff}
.e3p-themes .e3w-sw.is-bold{background:#e31b1b;border-color:#e31b1b}
.e3p-themes .e3w-sw.is-dark{background:#111;border-color:#111}
.e3p-themes .e3w-sw.is-contrast{border-width:3px;border-radius:8px}
.e3p-chips{display:flex;gap:8px;overflow-x:auto;padding:6px 0 12px}
.e3p-chip{flex:0 0 auto;min-height:44px;padding:0 16px;border:1px solid var(--e3-line);border-radius:999px;background:var(--e3-surface);color:var(--e3-text);font:inherit;font-size:14px;cursor:pointer;white-space:nowrap}
.e3p-chip.is-on{background:var(--e3-primary);border-color:var(--e3-primary);color:var(--e3-on,#fff);font-weight:700}
.e3p-legacy .e3-tile small,.e3p-legacy .e3-tile-name{font-size:14px}
@media(max-width:899px){
 .e3p{position:fixed;left:0;right:0;top:6dvh;bottom:0;width:auto;z-index:40;border-right:0;border-top:1px solid var(--e3-line);border-radius:18px 18px 0 0;box-shadow:0 -12px 40px rgba(15,35,40,.3);grid-template-columns:200px minmax(0,1fr)}
 .e3p-keep{display:none}
 .e3p-grid{grid-template-columns:repeat(auto-fill,minmax(220px,1fr))}
}
@media(max-width:699px){
 .e3p{grid-template-columns:minmax(0,1fr);grid-template-rows:auto auto minmax(0,1fr) auto}
 .e3p-head{gap:8px}
 .e3p-search{flex-basis:100%;order:3}
 .e3p-title{flex:1 1 auto}
 .e3p-disp{display:none}
 .e3p-nav{grid-row:2;grid-column:1;flex-direction:row;overflow-x:auto;overflow-y:hidden;gap:8px;padding:8px 10px;border-right:0;border-bottom:1px solid var(--e3-line)}
 .e3p-nav-item{flex:0 0 auto;min-height:44px;border:1px solid var(--e3-line);border-radius:999px;background:var(--e3-surface);white-space:nowrap;padding:0 14px}
 .e3p-nav-item.is-on{box-shadow:none;border-color:var(--e3-primary)}
 .e3p-nav-item ha-icon,.e3p-nav-sep{display:none}
 .e3p-body.e3-add-body{grid-row:3;grid-column:1;padding:6px 10px 18px}
 .e3p-foot{grid-row:4;grid-column:1;padding:6px 12px}
 .e3p-hint{display:none}
 .e3p-map{display:none}
 .e3p-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
 .e3p-main{padding:8px 8px 6px}
 .e3p-ctl{padding:4px 6px 8px;justify-content:flex-start}
 .e3p-themes{display:grid;grid-template-columns:repeat(2,44px);gap:0}
}
@media(prefers-reduced-motion:reduce){.e3p{animation:none}.e3p-body.e3-add-body{scroll-behavior:auto}}
`;
