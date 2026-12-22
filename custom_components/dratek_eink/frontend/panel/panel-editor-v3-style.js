// Styl editoru šablon v3 (viz design-proposal/editor-v3/NAVRH.md).
// Tokeny a světlý/tmavý režim přebírá z panel-studio-theme.js (--bg, --surface, --line, --text, --primary ...).
// Vše je pod .e3-shell, aby se starší pravidla pro plátno a inspektor (panel-render-ui) nepletla do rozvržení.

export const E3_STYLE = `
.e3-shell{--e3-bg:var(--bg,#eef4f4);--e3-surface:var(--surface,#fff);--e3-surface2:var(--surface-2,#f5f9f9);--e3-line:var(--line,#d6e2e2);--e3-text:var(--text,#14262a);--e3-text2:var(--text-2,#4c6166);--e3-primary:var(--primary,#007f7f);--e3-on:var(--on-primary,#fff);--e3-soft:color-mix(in srgb,var(--e3-primary) 11%,transparent);--e3-bad:var(--bad,#b3261e);--e3-ok:var(--ok,#1b7a3d);--e3-sel:#2b7fff;--e3-shadow:0 10px 32px rgba(15,35,40,.20);--e3-s:1;
position:fixed;inset:0;z-index:1500;display:flex;flex-direction:column;height:100vh;height:100dvh;min-height:0;overflow:hidden;background:var(--e3-bg);color:var(--e3-text);font-size:14px;line-height:1.35;font-family:inherit;-webkit-tap-highlight-color:transparent}
.e3-shell *,.e3-shell *::before,.e3-shell *::after{box-sizing:border-box}
.e3-shell button{font:inherit;margin:0}
.e3-shell ha-icon{--mdc-icon-size:20px;flex:0 0 auto}
.e3-shell [hidden]{display:none!important}
/* ---- tlačítka ---- */
.e3-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:44px;padding:0 14px;border:1px solid var(--e3-line);border-radius:var(--r-s);background:var(--e3-surface);color:var(--e3-text);font-weight:700;font-size:14px;cursor:pointer;box-shadow:none;white-space:nowrap}
.e3-btn:hover:not(:disabled){background:var(--e3-soft);border-color:color-mix(in srgb,var(--e3-primary) 40%,var(--e3-line));transform:none}
.e3-btn:disabled{opacity:.45;cursor:default}
.e3-btn.is-primary{background:var(--e3-primary);border-color:var(--e3-primary);color:var(--e3-on)}
.e3-btn.is-primary:hover:not(:disabled){background:color-mix(in srgb,var(--e3-primary) 88%,#000);color:var(--e3-on)}
.e3-btn.is-ghost{border-color:transparent;background:transparent;color:var(--e3-primary)}
.e3-btn.is-attn{border-color:var(--e3-primary);color:var(--e3-primary)}
.e3-btn.is-danger{color:var(--e3-bad)}
.e3-ib{flex:0 0 auto;min-width:44px;display:inline-grid;place-items:center;width:44px;height:44px;min-height:44px;padding:0;border:1px solid transparent;border-radius:var(--r-s);background:transparent;color:var(--e3-text);cursor:pointer;box-shadow:none;position:relative}
.e3-ib:hover:not(:disabled){background:var(--e3-soft);color:var(--e3-primary);transform:none}
.e3-ib:disabled{opacity:.35;cursor:default}
.e3-ib.e3-border{border-color:var(--e3-line)}
.e3-ib.is-active{background:var(--e3-soft);color:var(--e3-primary);border-color:color-mix(in srgb,var(--e3-primary) 40%,transparent)}
.e3-ib.is-danger:hover:not(:disabled){background:color-mix(in srgb,var(--e3-bad) 12%,transparent);color:var(--e3-bad)}
.e3-btn:focus-visible,.e3-ib:focus-visible,.e3-tile:focus-visible,.e3-sw:focus-visible,.e3-seg button:focus-visible{outline:3px solid var(--brand-orange,#ff6600);outline-offset:1px}
/* ---- horní lišta ---- */
.e3-top{flex:0 0 auto;display:flex;align-items:center;gap:8px;min-height:58px;padding:7px 12px;background:var(--e3-surface);border-bottom:1px solid var(--e3-line);position:relative;z-index:30}
.e3-title{min-width:0;flex:1 1 auto;display:grid;gap:1px}
.e3-title strong{font-size:17px;line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.e3-title small{display:flex;align-items:center;gap:6px;color:var(--e3-text2);font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.e3-title small::before{content:"";flex:0 0 auto;width:8px;height:8px;border-radius:50%;background:var(--e3-ok)}
.e3-title small.is-dirty::before{background:#d98a00}
.e3-title small.is-saving::before{background:var(--e3-primary);animation:e3pulse 1s infinite}
.e3-title small.is-bad::before{background:var(--e3-bad)}
.e3-title small.is-bad{color:var(--e3-bad)}
.e3-title{position:relative;max-width:460px}
.e3-title.is-unsaved strong::after{content:" •";color:#d98a00}
.e3-title.is-unsaved::after{content:"";position:absolute;right:4px;top:6px;width:9px;height:9px;border-radius:50%;background:#d98a00}
.e3-name{min-width:0;width:100%;box-sizing:border-box;min-height:40px;padding:0 8px;margin:-6px 0 -2px -8px;border:1px solid transparent;border-radius:var(--r-s);background:transparent;color:var(--e3-text);font:inherit;font-size:17px;font-weight:800;line-height:1.2;text-overflow:ellipsis;cursor:text}
.e3-name:hover{border-color:var(--e3-line);background:var(--e3-soft)}
.e3-name:focus{outline:none;border-color:var(--e3-primary);background:var(--e3-surface);box-shadow:0 0 0 3px color-mix(in srgb,var(--e3-primary) 22%,transparent)}
.e3-title.is-unsaved .e3-name{border-bottom-color:#d98a00}
.e3-btn.is-busy{opacity:.85;cursor:progress}
.e3-btn .spin{animation:e3spin 1.1s linear infinite}
@keyframes e3spin{from{transform:rotate(0)}to{transform:rotate(360deg)}}
.e3-lbl-wide{display:inline}
@media(max-width:1100px){.e3-top .e3-btn .e3-lbl-wide{display:none}}
@keyframes e3pulse{50%{opacity:.25}}
.e3-top-actions{margin-left:auto;display:flex;align-items:center;gap:6px;flex:0 0 auto}
.e3-menu-wrap{position:relative}
.e3-menu{position:absolute;right:0;top:calc(100% + 6px);min-width:280px;max-width:min(94vw,340px);max-height:calc(100dvh - 90px);overflow-y:auto;padding:6px;border:1px solid var(--e3-line);border-radius:var(--r-m);background:var(--e3-surface);box-shadow:var(--e3-shadow);z-index:40;display:grid;gap:2px}
.e3-menu button{display:flex;align-items:center;gap:11px;width:100%;min-height:46px;padding:0 12px;border:0;border-radius:var(--r-s);background:transparent;color:var(--e3-text);font-weight:600;font-size:14px;text-align:left;cursor:pointer;box-shadow:none}
.e3-menu button:hover{background:var(--e3-soft);color:var(--e3-primary);transform:none}
.e3-menu button.is-danger{color:var(--e3-bad)}
.e3-menu button kbd{margin-left:auto;color:var(--e3-text2);font:inherit;font-size:13px;font-weight:600}
.e3-menu .e3-confirm{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:8px 10px;border:1px solid var(--e3-bad);border-radius:var(--r-m);background:color-mix(in srgb,var(--e3-bad) 8%,var(--e3-surface))}
.e3-menu .e3-confirm span{flex:1 1 100%;font-weight:700;font-size:14px;color:var(--e3-text)}
.e3-menu .e3-confirm button{flex:1 1 0;width:auto;justify-content:center;min-height:44px;border:1px solid var(--e3-line);background:var(--e3-surface)}
.e3-menu .e3-confirm button.is-danger{background:var(--e3-bad);border-color:var(--e3-bad);color:#fff}
.e3-menu .e3-confirm button.is-danger:hover{background:var(--e3-bad);color:#fff;filter:brightness(.92)}
.e3-menu hr{border:0;border-top:1px solid var(--e3-line);margin:4px 0;width:100%}
/* ---- tělo ---- */
.e3-body{flex:1 1 auto;min-height:0;position:relative;display:grid;grid-template-columns:minmax(0,1fr) 340px;grid-template-rows:minmax(0,1fr)}
.e3-main{min-width:0;min-height:0;position:relative;display:flex;flex-direction:column}
.e3-shell .e3-stage{flex:1 1 auto;min-height:0;height:auto;width:100%;position:relative;display:block;padding:0;overflow:hidden;border:0;border-radius:0;background-color:var(--e3-bg);background-image:none;touch-action:none;cursor:default;user-select:none;-webkit-user-select:none;contain:layout paint}
.e3-shell .e3-stage.is-panning{cursor:grabbing}
.e3-world{position:absolute;left:50%;top:50%;transform-origin:0 0;will-change:transform}
.e3-shell .e3-art{position:absolute;inset:0;width:100%;height:100%;max-width:none;max-height:none;aspect-ratio:auto;border:1px solid #111;border-radius:0;box-shadow:0 6px 26px rgba(15,35,40,.18);transition:none;overflow:hidden;background:#fff;transform:none}
.e3-shell .e3-art>.template-display-slot{transform:none;transition:none}
.e3-world.is-grid::after{content:"";position:absolute;inset:0;pointer-events:none;z-index:30;background-image:linear-gradient(rgba(43,127,255,.22) 1px,transparent 1px),linear-gradient(90deg,rgba(43,127,255,.22) 1px,transparent 1px);background-size:10% 10%}
.e3-precise{position:absolute;inset:0;width:100%;height:100%;z-index:40;image-rendering:pixelated;background:#fff;display:block}
.e3-note{position:absolute;left:50%;bottom:68px;transform:translateX(-50%);z-index:21;max-width:calc(100% - 24px);padding:7px 14px;border-radius:99px;background:rgba(20,38,42,.9);color:#fff;font-size:13px;font-weight:600;text-align:center;pointer-events:none}
/* výběr: rámeček s úchyty žije uvnitř vrstvy prvků, takže se otáčí s prvkem */
.e3-shell .template-overlay-selection{display:none!important}
.e3-shell .template-overlay.is-selected{outline:none}
.e3-msel{position:absolute;pointer-events:none;border:calc(2px / var(--e3-s)) solid var(--e3-sel);box-shadow:0 0 0 calc(1px / var(--e3-s)) rgba(255,255,255,.9);transform-origin:center;z-index:60}
.e3-gframe{position:absolute;pointer-events:none;z-index:59;border:calc(1.5px / var(--e3-s)) dashed var(--e3-sel);outline:calc(1px / var(--e3-s)) solid rgba(255,255,255,.85);outline-offset:calc(4px / var(--e3-s))}
.e3-lasso{position:absolute;pointer-events:none;z-index:58;border:calc(1.5px / var(--e3-s)) solid var(--e3-sel);background:color-mix(in srgb,var(--e3-sel) 14%,transparent)}
.e3-shell .e3-stage.is-space{cursor:grab}
.e3-shell.is-multimode .e3-stage{cursor:crosshair}
.e3-multibtn{position:absolute;left:150px;top:14px;display:inline-flex;align-items:center;gap:8px;min-height:50px;padding:0 16px 0 12px;border:1px solid var(--e3-line);border-radius:99px;background:var(--e3-surface);color:var(--e3-text);font-weight:700;font-size:15px;cursor:pointer;box-shadow:var(--e3-shadow)}
.e3-multibtn ha-icon{--mdc-icon-size:24px}
.e3-multibtn.is-active{background:var(--e3-soft);border-color:var(--e3-primary);color:var(--e3-primary)}
.e3-multibtn:focus-visible{outline:2px solid var(--e3-primary);outline-offset:2px}
.e3-multi-chip{display:inline-flex;align-items:center;gap:6px;padding:0 10px;min-height:36px;font-weight:700;font-size:14px;white-space:nowrap;color:var(--e3-text)}
.e3-multi-chip ha-icon{--mdc-icon-size:20px;color:var(--e3-primary)}
.e3-act-row .e3-btn[disabled]{opacity:.5;cursor:not-allowed}
.e3-btn kbd{margin-left:auto;color:var(--e3-text2);font:inherit;font-size:12px;font-weight:600}
.e3-frame{position:absolute;z-index:60;pointer-events:none;border:calc(2px / var(--e3-s)) solid var(--e3-sel);box-shadow:0 0 0 calc(1px / var(--e3-s)) rgba(255,255,255,.9);transform-origin:center}
.e3-h{position:absolute;pointer-events:auto;width:calc(12px / var(--e3-s));height:calc(12px / var(--e3-s));margin:calc(-6px / var(--e3-s)) 0 0 calc(-6px / var(--e3-s));border:calc(2px / var(--e3-s)) solid var(--e3-sel);border-radius:50%;background:#fff;touch-action:none}
.e3-h::before{content:"";position:absolute;left:50%;top:50%;width:calc(34px / var(--e3-s));height:calc(34px / var(--e3-s));transform:translate(-50%,-50%);border-radius:50%}
.e3-h.is-nw{left:0;top:0;cursor:nwse-resize}.e3-h.is-n{left:50%;top:0;cursor:ns-resize}.e3-h.is-ne{left:100%;top:0;cursor:nesw-resize}
.e3-h.is-e{left:100%;top:50%;cursor:ew-resize}.e3-h.is-se{left:100%;top:100%;cursor:nwse-resize}.e3-h.is-s{left:50%;top:100%;cursor:ns-resize}
.e3-h.is-sw{left:0;top:100%;cursor:nesw-resize}.e3-h.is-w{left:0;top:50%;cursor:ew-resize}
.e3-frame.is-small .e3-h.is-n,.e3-frame.is-small .e3-h.is-s,.e3-frame.is-small .e3-h.is-e,.e3-frame.is-small .e3-h.is-w{display:none}
.e3-frame.is-small .e3-h::before{width:calc(26px / var(--e3-s));height:calc(26px / var(--e3-s))}
.e3-guide{position:absolute;z-index:59;pointer-events:none;background:#ff2d7a;opacity:.95}
.e3-guide.is-v{top:0;bottom:0;width:calc(1px / var(--e3-s));margin-left:calc(-.5px / var(--e3-s))}
.e3-guide.is-h{left:0;right:0;height:calc(1px / var(--e3-s));margin-top:calc(-.5px / var(--e3-s))}
.e3-shell .template-editable-part.is-selected{outline:calc(2px / var(--e3-s)) solid var(--e3-sel);outline-offset:calc(2px / var(--e3-s))}
.e3-shell .template-overlay{cursor:move}
.e3-shell .template-overlay:focus-visible{outline:calc(2px / var(--e3-s)) dashed var(--e3-sel);outline-offset:calc(2px / var(--e3-s))}
/* ---- dok: Přidat + kontextová lišta ---- */
.e3-dock{position:absolute;inset:0;z-index:12;pointer-events:none}
.e3-dock>*{pointer-events:auto}
.e3-dock-only{display:none;flex:1 1 auto}
.e3-add{position:absolute;left:14px;top:14px;display:inline-flex;align-items:center;gap:8px;min-height:50px;padding:0 20px 0 14px;border:0;border-radius:99px;background:var(--e3-primary);color:var(--e3-on);font-weight:700;font-size:16px;cursor:pointer;box-shadow:0 6px 18px color-mix(in srgb,var(--e3-primary) 45%,transparent)}
.e3-add ha-icon{--mdc-icon-size:28px}
.e3-add:hover{background:color-mix(in srgb,var(--e3-primary) 88%,#000);transform:none}
.e3-add:focus-visible{outline:3px solid var(--brand-orange,#ff6600);outline-offset:2px}
.e3-ctx{position:absolute;left:0;top:0;display:flex;flex-wrap:wrap;align-items:center;gap:4px 2px;width:max-content;max-width:min(640px,calc(100% - 20px));padding:6px;border:1px solid var(--e3-line);border-radius:var(--r-m);background:var(--e3-surface);box-shadow:var(--e3-shadow)}
.e3-ctx[hidden]{display:none}
.e3-shell.is-dragging .e3-ctx{opacity:0;pointer-events:none}
.e3-ctx .e3-text{flex:1 1 100%;display:flex;gap:6px;align-items:center;padding:2px 4px 4px}
.e3-ctx .e3-text textarea,.e3-ctx .e3-text input{flex:1 1 auto;min-width:210px;min-height:44px;max-height:120px;padding:9px 11px;border:1px solid var(--e3-line);border-radius:var(--r-s);background:var(--e3-surface2);color:var(--e3-text);font:inherit;font-size:15px;resize:none}
.e3-ctx .e3-text textarea:focus,.e3-ctx .e3-text input:focus{outline:2px solid var(--e3-primary);outline-offset:0;background:var(--e3-surface)}
.e3-ctx .e3-sep{width:1px;height:28px;background:var(--e3-line);margin:0 4px;flex:0 0 auto}
.e3-ctx .e3-val{min-width:34px;text-align:center;font-weight:700;font-size:14px}
.e3-chip{display:inline-flex;align-items:center;gap:6px;min-height:44px;max-width:210px;padding:0 12px;border:1px dashed color-mix(in srgb,var(--e3-primary) 55%,var(--e3-line));border-radius:99px;background:var(--e3-soft);color:var(--e3-primary);font-weight:700;font-size:13px;cursor:pointer;box-shadow:none}
.e3-chip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.e3-chip:hover{background:color-mix(in srgb,var(--e3-primary) 18%,transparent);transform:none}
.e3-chip.is-bound{border-style:solid}
.e3-swatch{width:26px;height:26px;border-radius:50%;border:2px solid var(--e3-surface);box-shadow:0 0 0 1px var(--e3-text2);background:var(--c,#111)}
.e3-swatch.is-none{background:linear-gradient(135deg,transparent 45%,#d71912 45% 55%,transparent 55%),#fff}
/* ---- plovoucí lišta pohledu ---- */
.e3-view{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);z-index:13;display:flex;align-items:center;gap:2px;padding:4px;border:1px solid var(--e3-line);border-radius:var(--r-m);background:var(--e3-surface);box-shadow:var(--e3-shadow);max-width:calc(100% - 16px)}
.e3-view .e3-zoomval{min-width:60px;height:44px;padding:0 6px;border:0;border-radius:var(--r-s);background:transparent;color:var(--e3-text);font-weight:700;font-size:14px;cursor:pointer;box-shadow:none}
.e3-view .e3-zoomval:hover{background:var(--e3-soft);transform:none}
.e3-view .e3-sep{width:1px;height:26px;background:var(--e3-line);margin:0 3px}
.e3-viewbtn{min-width:44px;justify-content:center;display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 11px;border:0;border-radius:var(--r-s);background:transparent;color:var(--e3-text);font-weight:700;font-size:13px;cursor:pointer;box-shadow:none;white-space:nowrap}
.e3-viewbtn:hover{background:var(--e3-soft);transform:none}
.e3-viewbtn.is-active{background:var(--e3-soft);color:var(--e3-primary)}
/* ---- popover, přidávání ---- */
.e3-pop{position:fixed;z-index:50;min-width:240px;max-width:min(94vw,380px);max-height:min(70dvh,560px);overflow:auto;padding:10px;border:1px solid var(--e3-line);border-radius:var(--r-m);background:var(--e3-surface);box-shadow:var(--e3-shadow);display:grid;gap:8px}
.e3-pop h4{margin:0;font-size:13px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--e3-text2)}
.e3-swatches{display:flex;flex-wrap:wrap;gap:8px}
.e3-sw{position:relative;width:44px;height:44px;border-radius:50%;border:2px solid var(--e3-line);background:var(--c,#111);cursor:pointer;padding:0;box-shadow:none}
.e3-sw.is-none{background:linear-gradient(135deg,transparent 44%,#d71912 44% 56%,transparent 56%),#fff}
.e3-sw.is-on{border-color:var(--e3-sel);box-shadow:0 0 0 3px color-mix(in srgb,var(--e3-sel) 35%,transparent)}
.e3-sw:hover{transform:none;filter:brightness(1.08)}
.e3-sw[title]::after{content:none}
.e3-seg{display:inline-flex;gap:2px;padding:3px;border:1px solid var(--e3-line);border-radius:var(--r-s);background:var(--e3-surface2)}
.e3-seg button{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:40px;min-width:44px;padding:0 12px;border:0;border-radius:var(--r-s);background:transparent;color:var(--e3-text2);font-weight:700;font-size:13px;cursor:pointer;box-shadow:none;white-space:nowrap}
.e3-seg button.is-on{background:var(--e3-surface);color:var(--e3-primary);box-shadow:0 1px 3px rgba(15,35,40,.2)}
.e3-seg button:hover:not(.is-on){background:var(--e3-soft);transform:none}
.e3-add-pop{position:absolute;left:14px;top:74px;z-index:20;width:min(420px,calc(100% - 28px));max-height:calc(100% - 150px);display:flex;flex-direction:column;border:1px solid var(--e3-line);border-radius:var(--r-l);background:var(--e3-surface);box-shadow:var(--e3-shadow);overflow:hidden}
.e3-add-head{flex:0 0 auto;display:flex;align-items:center;gap:6px;padding:10px 10px 8px 14px}
.e3-add-head strong{flex:1 1 auto;font-size:17px}
.e3-search{flex:0 0 auto;display:flex;align-items:center;gap:8px;margin:0 12px 8px;padding:0 12px;min-height:46px;border:1px solid var(--e3-line);border-radius:var(--r-s);background:var(--e3-surface2)}
.e3-search input{flex:1 1 auto;min-width:0;border:0;background:transparent;color:var(--e3-text);font:inherit;font-size:15px;min-height:42px;outline:none}
.e3-search:focus-within{border-color:var(--e3-primary);background:var(--e3-surface)}
.e3-add-body{flex:1 1 auto;min-height:0;overflow-y:auto;padding:2px 12px 14px;overscroll-behavior:contain}
.e3-cats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.e3-cat{display:grid;justify-items:center;align-content:center;gap:6px;min-height:104px;padding:12px 8px;border:1px solid var(--e3-line);border-radius:14px;background:var(--e3-surface);color:var(--e3-text);font-weight:700;font-size:15px;text-align:center;cursor:pointer;box-shadow:none}
.e3-cat ha-icon{--mdc-icon-size:32px;color:var(--e3-primary)}
.e3-cat small{font-weight:600;font-size:13px;color:var(--e3-text2);line-height:1.25}
.e3-cat:hover{background:var(--e3-soft);border-color:color-mix(in srgb,var(--e3-primary) 45%,var(--e3-line));transform:none}
.e3-icons{display:grid;grid-template-columns:repeat(auto-fill,minmax(56px,1fr));gap:6px}
.e3-icons button{display:grid;place-items:center;min-height:52px;border:1px solid var(--e3-line);border-radius:var(--r-s);background:var(--e3-surface);color:var(--e3-text);cursor:pointer;padding:0;box-shadow:none}
.e3-icons button ha-icon{--mdc-icon-size:28px}
.e3-icons button:hover,.e3-icons button.is-on{background:var(--e3-soft);color:var(--e3-primary);transform:none}
.e3-empty-note{margin:8px 0;color:var(--e3-text2);font-size:14px}
/* ---- pravý panel ---- */
.e3-side{min-width:0;min-height:0;display:flex;flex-direction:column;background:var(--e3-surface);border-left:1px solid var(--e3-line);z-index:5}
.e3-handle{display:none}
.e3-panel{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;padding:12px 14px 20px;overscroll-behavior:contain;display:flex;flex-direction:column;gap:12px}
.e3-panel>*{flex:0 0 auto}
.e3-ph{display:flex;align-items:center;gap:10px}
.e3-ph>ha-icon{--mdc-icon-size:28px;color:var(--e3-primary)}
.e3-ph>span{min-width:0;flex:1 1 auto;display:grid}
.e3-ph strong{font-size:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.e3-ph small{font-size:13px;color:var(--e3-text2)}
.e3-sec{border:1px solid var(--e3-line);border-radius:var(--r-m);background:var(--e3-surface);overflow:hidden}
.e3-sec>summary{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:48px;padding:0 14px;cursor:pointer;list-style:none;font-size:14px;font-weight:700}
.e3-sec>summary::-webkit-details-marker{display:none}
.e3-sec>summary ha-icon{transition:transform .15s;color:var(--e3-text2)}
.e3-sec[open]>summary ha-icon{transform:rotate(180deg)}
.e3-sec>summary small{font-weight:600;color:var(--e3-text2);font-size:13px;margin-left:auto;margin-right:4px}
.e3-sec-body{display:grid;gap:12px;padding:2px 14px 14px}
.e3-field{display:grid;gap:5px}
.e3-field>span,.e3-lbl2{font-size:13px;font-weight:700;color:var(--e3-text2)}
.e3-field input[type=text],.e3-field input[type=number],.e3-field select,.e3-field textarea,.e3-pop input[type=text],.e3-pop select{width:100%;min-height:44px;padding:8px 11px;border:1px solid var(--e3-line);border-radius:var(--r-s);background:var(--e3-surface2);color:var(--e3-text);font:inherit;font-size:15px}
.e3-field textarea{resize:vertical;min-height:72px}
.e3-field input:focus,.e3-field select:focus,.e3-field textarea:focus,.e3-pop input:focus{outline:2px solid var(--e3-primary);outline-offset:0;background:var(--e3-surface)}
.e3-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.e3-num{display:flex;align-items:center;gap:6px}
.e3-num input{min-width:0}
.e3-num small{color:var(--e3-text2);font-weight:700;font-size:13px}
.e3-act-row{display:flex;flex-wrap:wrap;gap:8px}
.e3-act-row .e3-btn{flex:1 1 auto;min-width:0}
.e3-empty{display:grid;justify-items:center;gap:8px;padding:22px 14px;text-align:center;border:2px dashed var(--e3-line);border-radius:14px;background:var(--e3-surface2)}
.e3-empty ha-icon{--mdc-icon-size:32px;color:var(--e3-primary)}
.e3-empty strong{font-size:16px}.e3-empty p{margin:0;color:var(--e3-text2);font-size:14px}
.e3-toast{position:absolute;left:50%;bottom:84px;transform:translateX(-50%);z-index:60;max-width:calc(100% - 24px);padding:10px 16px;border-radius:var(--r-s);background:#14262a;color:#fff;font-weight:600;box-shadow:0 10px 30px rgba(0,0,0,.3)}
.e3-toast.is-bad{background:var(--e3-bad)}
.e3-savefail{position:absolute;left:50%;bottom:84px;transform:translateX(-50%);z-index:61;width:min(420px,calc(100% - 24px));display:grid;gap:8px;padding:14px 16px;border:1px solid var(--e3-bad);border-radius:var(--r-s);background:var(--e3-surface);color:var(--e3-text);box-shadow:0 10px 30px rgba(0,0,0,.3)}
.e3-savefail small{color:var(--e3-text2);overflow-wrap:anywhere}
.e3-savefail .e3-act-row{display:flex;flex-wrap:wrap;gap:8px}
.e3-help{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;font-size:14px}
.e3-help kbd{padding:2px 7px;border:1px solid var(--e3-line);border-radius:6px;background:var(--e3-surface2);font:inherit;font-size:13px;font-weight:700;white-space:nowrap}
/* ---- opakovaně použité součásti starého inspektoru (Všechny vlastnosti, Nastavení šablony, Části šablony) ---- */
.e3-legacy .template-element-inspector{display:grid;gap:10px;padding:0;border:0;background:transparent}
.e3-legacy .template-editor-panel-heading,.e3-legacy .template-inspector-actions,.e3-legacy .template-inspector-close{display:none}
.e3-legacy.is-part .template-editor-panel-heading,.e3-legacy.is-part .template-inspector-actions{display:none}
.e3-legacy details.template-property-section{border:1px solid var(--e3-line);border-radius:var(--r-m);background:var(--e3-surface);overflow:hidden}
.e3-legacy .template-property-section>summary{min-height:46px;font-size:13px;letter-spacing:.04em}
.e3-legacy .template-property-section[open]{box-shadow:inset 3px 0 0 var(--e3-primary)}
.e3-legacy .template-property-field span,.e3-legacy .template-property-wide>span{font-size:13px}
.e3-legacy input[type=text],.e3-legacy input[type=number],.e3-legacy select,.e3-legacy textarea{min-height:44px;font-size:15px;max-width:100%}
.e3-legacy .template-property-colors{gap:8px}.e3-legacy .template-property-colors button{min-width:44px;min-height:44px}
.e3-legacy .template-property-field>div{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:6px}
.e3-legacy .template-property-field small,.e3-legacy .template-property-wide small,.e3-legacy .template-entity-help,.e3-legacy .template-picker-help{font-size:13px;line-height:1.35;color:var(--e3-text2)}
.e3-legacy .template-property-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.e3-legacy .template-property-section-body{padding:12px;gap:12px}
.e3-legacy .template-component-toggles label span{font-size:14px}
.e3-legacy .template-align-buttons button,.e3-legacy .template-layer-order button{min-height:44px;min-width:44px;font-size:14px}
.e3-legacy .template-align-buttons button{color:var(--e3-text);background:var(--e3-surface)}
.e3-legacy .template-align-buttons button.is-selected{color:var(--e3-primary);background:var(--e3-soft)}
.e3-tset{display:grid;gap:10px}
.e3-tset input[type=text],.e3-tset input[type=number],.e3-tset select{min-height:44px;font-size:15px;max-width:100%}
.e3-tset button{min-height:44px}
/* ---- miniatury prvků ---- */
.e3-thumb{position:relative;display:block;flex:0 0 auto;width:100%;max-width:100%;overflow:hidden;border:1px solid var(--e3-line);border-radius:var(--r-s);background:#fff;color:#111;isolation:isolate}
.e3-thumb-box{position:absolute;left:0;top:0;display:block;transform-origin:0 0;overflow:hidden}
.e3-thumb-in{position:absolute;left:0;top:0;display:block;transform-origin:0 0;pointer-events:none}
.e3-thumb-in *{pointer-events:none!important}
.e3-thumb-in .template-editor-overlays{position:absolute;inset:0}
.e3-thumb img{position:absolute;inset:6px;width:calc(100% - 12px);height:calc(100% - 12px);object-fit:contain;image-rendering:pixelated}
.e3-thumb.is-icon{display:grid;place-items:center;background:var(--e3-surface2);color:var(--e3-primary)}
.e3-thumb.is-icon ha-icon{--mdc-icon-size:32px}
.e3-thumb.is-mini{flex:0 0 auto;border-radius:var(--r-s)}
.e3-thumb.is-mini.is-icon ha-icon{--mdc-icon-size:24px}
/* ---- dlaždice ---- */
.e3-tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-bottom:6px}
@media(min-width:560px){.e3-tiles:not(.is-wide){grid-template-columns:repeat(3,minmax(0,1fr))}}
.e3-tiles.is-wide{grid-template-columns:minmax(0,1fr)}
.e3-tile,.e3-tile-wrap{min-width:0}
.e3-tile-wrap{position:relative;display:grid}
.e3-tile{display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:7px;width:100%;padding:8px 8px 9px;border:1px solid var(--e3-line);border-radius:14px;background:var(--e3-surface);color:var(--e3-text);font-size:13px;font-weight:700;line-height:1.2;text-align:center;cursor:pointer;box-shadow:none;transition:border-color .15s,background .15s,box-shadow .15s}
.e3-tile .e3-thumb{width:100%}
.e3-tile-name{display:block;min-height:2.4em;display:flex;align-items:center;justify-content:center;overflow:hidden}
.e3-tile:hover{border-color:color-mix(in srgb,var(--e3-primary) 55%,var(--e3-line));background:var(--e3-soft);box-shadow:0 2px 8px rgba(15,35,40,.10);transform:none}
.e3-tile:active{transform:scale(.985)}
.e3-tile-x{position:absolute;right:4px;top:4px;display:grid;place-items:center;width:30px;height:30px;padding:0;border:0;border-radius:50%;background:rgba(255,255,255,.92);color:#444;cursor:pointer;opacity:0;box-shadow:0 1px 4px rgba(0,0,0,.25)}
.e3-tile-x ha-icon{--mdc-icon-size:18px}
.e3-tile-wrap:hover .e3-tile-x,.e3-tile-wrap:focus-within .e3-tile-x{opacity:1}
@media(hover:none){.e3-tile-x{opacity:1}}
.e3-add-body .e3-group-title{margin:14px 0 8px;font-size:12.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--e3-text2)}
.e3-add-body .e3-group-title:first-child{margin-top:4px}
.e3-add-body .e3-group-title.is-cat{font-size:14px;color:var(--e3-text);text-transform:none;letter-spacing:0;margin-top:16px}
.e3-add-pop{width:min(460px,calc(100% - 28px))}
.e3-add-body{scroll-behavior:smooth;scrollbar-width:thin}
/* ---- vrstvy ---- */
.e3-layers{list-style:none;margin:0;padding:0;display:grid;gap:5px}
.e3-layer{position:relative;display:flex;align-items:center;gap:10px;min-height:52px;padding:6px 8px 6px 6px;border:1px solid var(--e3-line);border-radius:var(--r-s);background:var(--e3-surface);cursor:pointer;transition:border-color .15s,background .15s}
.e3-layer:hover{background:var(--e3-surface2)}
.e3-layer.is-selected{border-color:var(--e3-primary);background:var(--e3-soft)}
.e3-layer.is-hidden{opacity:.5}
.e3-layer.is-dragging{opacity:.4}
.e3-layer.is-over{box-shadow:0 -3px 0 var(--e3-primary)}
.e3-layer-name{min-width:0;flex:1 1 auto;display:grid;gap:1px}
.e3-layer-name b{font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.e3-layer-name small{display:flex;align-items:center;gap:4px;color:var(--e3-text2);font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.e3-layer-name small ha-icon{--mdc-icon-size:16px}
.e3-lact{position:absolute;right:4px;top:50%;transform:translateY(-50%);display:flex;align-items:center;gap:0;padding-left:14px;border-radius:var(--r-s);background:linear-gradient(90deg,transparent,var(--e3-surface) 14px);opacity:0;pointer-events:none;transition:opacity .15s}
.e3-layer:hover .e3-lact,.e3-layer:focus-within .e3-lact,.e3-layer.is-selected .e3-lact{opacity:1;pointer-events:auto}
.e3-layer.is-selected .e3-lact{background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--e3-primary) 11%,var(--e3-surface)) 14px)}
.e3-lact .e3-ib{width:36px;min-width:36px;height:40px;min-height:40px}
@media(hover:none){.e3-layer.is-selected .e3-lact{opacity:1}}
.e3-muted{font-weight:600;color:var(--e3-text2);text-transform:none;letter-spacing:0}
/* ---- pravý panel: rytmus a ovládací prvky ---- */
.e3-panel{gap:10px}
.e3-ph{gap:10px;padding:2px 0 4px}
.e3-ph>span{min-width:0;flex:1 1 auto;display:grid}
.e3-tip{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-radius:var(--r-m);background:var(--e3-soft);color:var(--e3-text);font-size:14px}
.e3-tip ha-icon{color:var(--e3-primary);margin-top:1px}
.e3-sec{border-radius:14px}
.e3-sec>summary{min-height:46px;padding:0 14px;font-size:14px}
.e3-sec[open]>summary{border-bottom:1px solid var(--e3-line)}
.e3-sec-body{gap:14px;padding:14px}
.e3-field{display:grid;gap:6px;min-width:0}
.e3-flabel,.e3-lbl2{font-size:12.5px;font-weight:700;letter-spacing:.03em;color:var(--e3-text2)}
.e3-field input[type=text],.e3-field input[type=number],.e3-field select,.e3-field textarea{min-height:42px;padding:7px 11px;font-size:15px}
.e3-field textarea{min-height:64px}
.e3-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.e3-seg{display:flex;width:100%}
.e3-seg button{flex:1 1 0;min-width:0;padding:0 6px}
.e3-slider{display:grid;grid-template-columns:minmax(0,1fr) 92px;gap:12px;align-items:center}
.e3-slider input[type=range]{width:100%;min-height:44px;margin:0;accent-color:var(--e3-primary);cursor:pointer}
.e3-num{display:flex;align-items:center;gap:6px;min-width:0}
.e3-num input{min-width:0;width:100%}
.e3-geo{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.e3-geo-f{display:grid;gap:4px}
.e3-geo-f>span{font-size:12.5px;font-weight:700;color:var(--e3-text2);text-align:center}
.e3-geo-f .e3-num input{padding:7px 4px;text-align:center}
.e3-act-row.is-tight{gap:4px;flex-wrap:nowrap;align-items:center}
.e3-act-row.is-tight .e3-ib{flex:1 1 0;min-width:40px}
.e3-act-row.is-tight .e3-num{flex:1.3 1 0}
.e3-swatches{gap:8px}
.e3-sw{width:40px;height:40px}
.e3-iconpick{justify-content:flex-start;width:100%}
.e3-iconpick span{flex:1;text-align:left;overflow:hidden;text-overflow:ellipsis}
.e3-ib.e3-border{border-color:var(--e3-line);background:var(--e3-surface)}
.e3-legacy .template-element-inspector{gap:12px}
.e3-legacy details.template-property-section{border-radius:var(--r-m)}
/* ---- plátno: najetí, přechody ---- */
.e3-shell .template-overlay:not(.is-selected):hover{outline:calc(1.5px / var(--e3-s)) solid color-mix(in srgb,var(--e3-sel) 55%,transparent);outline-offset:calc(1px / var(--e3-s))}
.e3-precise{animation:e3fade .22s ease-out}
@keyframes e3fade{from{opacity:0}to{opacity:1}}
.e3-pop,.e3-add-pop,.e3-menu{animation:e3pop .14s ease-out}
@keyframes e3pop{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
.e3-view{transition:opacity .15s;opacity:.94}
.e3-view:hover,.e3-view:focus-within{opacity:1}
@media(prefers-reduced-motion:reduce){.e3-precise,.e3-pop,.e3-add-pop,.e3-menu{animation:none}}
/* ---- průvodce prázdným plátnem, výběr entity v liště ---- */
.e3-guide-card{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:6;width:min(440px,calc(100% - 28px));display:grid;justify-items:center;gap:8px;padding:20px 18px 18px;border:1px solid var(--e3-line);border-radius:var(--r-l);background:color-mix(in srgb,var(--e3-surface) 94%,transparent);box-shadow:var(--e3-shadow);text-align:center;backdrop-filter:blur(3px)}
.e3-guide-card>ha-icon{--mdc-icon-size:32px;color:var(--e3-primary)}
.e3-guide-card strong{font-size:18px}
.e3-guide-card p{margin:0;color:var(--e3-text2);font-size:14px}
.e3-guide-row{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;width:100%;margin-top:6px}
.e3-quick{min-height:78px;justify-content:center;padding:8px 4px}
.e3-quick ha-icon{--mdc-icon-size:28px;color:var(--e3-primary)}
@media(max-width:520px){.e3-guide-row{grid-template-columns:repeat(2,minmax(0,1fr))}.e3-guide-card{top:46%}}
.e3-ctx-pick{flex:1 1 100%;display:flex;align-items:center;gap:4px;padding:2px 4px 4px}
.e3-ctx-pick ha-selector{flex:1 1 auto;min-width:240px}
@media(max-width:900px){.e3-shell.is-picking .e3-side{display:none}.e3-shell.is-picking .e3-dock{align-items:stretch;flex-wrap:wrap}.e3-shell.is-picking .e3-ctx{flex-wrap:wrap;overflow:visible;flex-basis:100%}.e3-shell.is-picking .e3-main{bottom:0}.e3-ctx-pick ha-selector{min-width:0}}
/* ---- tablet (úzký boční panel) ---- */
@media(max-width:1100px){.e3-body{grid-template-columns:minmax(0,1fr) 300px}}
/* ---- mobil: plátno nahoře, dok dole, vlastnosti ve spodním listu ---- */
@media(max-width:900px){
 .e3-shell{--e3-dock:76px;--e3-sheet:min(58dvh,460px)}
 .e3-top{min-height:54px;padding:5px 6px;gap:2px}
 .e3-name{font-size:15px}
 .e3-hide-sm{display:none!important}
 .e3-body{display:block}
 .e3-main{position:absolute;inset:0 0 var(--e3-dock) 0}
 .e3-shell.is-sheet-open .e3-main{bottom:calc(var(--e3-dock) + var(--e3-sheet))}
 .e3-dock-only{display:inline-flex}
 .e3-dock{position:fixed;left:0;right:0;bottom:0;top:auto;z-index:16;pointer-events:auto;display:flex;align-items:center;gap:8px;padding:8px 10px calc(8px + env(safe-area-inset-bottom,0px));background:var(--e3-surface);border-top:1px solid var(--e3-line);box-shadow:0 -6px 20px rgba(15,35,40,.12);min-height:var(--e3-dock);inset:auto 0 0 0}
 .e3-add{position:static;flex:0 0 auto;min-height:52px;padding:0 18px 0 12px}
 .e3-shell.has-sel .e3-add{padding:0;width:52px;justify-content:center}
 .e3-shell.has-sel .e3-add span{display:none}
 .e3-multibtn{position:static;flex:0 0 auto;min-height:52px;padding:0 14px 0 10px;box-shadow:none}
 .e3-shell.has-sel .e3-multibtn{padding:0;width:52px;justify-content:center}
 .e3-shell.has-sel .e3-multibtn .e3-lbl{display:none}
 .e3-ctx{position:static;flex:1 1 auto;width:auto;max-width:none;min-width:0;flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;padding:2px;border:0;border-radius:0;background:transparent;box-shadow:none;-webkit-overflow-scrolling:touch;scrollbar-width:none}
 .e3-ctx::-webkit-scrollbar{display:none}
 .e3-ctx>*{flex:0 0 auto}
 .e3-ctx .e3-text{flex:0 0 min(62vw,260px);padding:0 4px 0 0}
 .e3-ctx .e3-text textarea,.e3-ctx .e3-text input{min-width:0;width:100%;min-height:44px;max-height:44px}
 .e3-shell.is-text-edit .e3-dock{align-items:stretch;flex-wrap:wrap}
 .e3-shell.is-text-edit .e3-side{display:none}
 .e3-shell.is-text-edit .e3-main{bottom:0}
 .e3-shell.is-text-edit .e3-ctx{flex-wrap:wrap;overflow:visible;flex-basis:100%}
 .e3-view{bottom:auto;top:10px}
 .e3-note{bottom:16px}
 .e3-side{position:fixed;left:0;right:0;bottom:var(--e3-dock);z-index:15;height:var(--e3-sheet);border-left:0;border-top:1px solid var(--e3-line);border-radius:18px 18px 0 0;box-shadow:0 -10px 30px rgba(15,35,40,.2);transform:translateY(calc(100% + var(--e3-dock)));visibility:hidden;transition:transform .15s ease,visibility 0s .15s}
 .e3-shell.is-sheet-open .e3-side{transform:none;visibility:visible;transition:transform .15s ease}
 .e3-handle{display:grid;place-items:center;flex:0 0 auto;height:44px;min-height:44px;padding:0;border:0;background:transparent;cursor:pointer;box-shadow:none;width:100%}
 .e3-handle i{width:44px;height:5px;border-radius:99px;background:var(--e3-line)}
 .e3-add-pop{position:fixed;left:0;right:0;top:auto;bottom:var(--e3-dock);width:auto;max-height:min(72dvh,560px);border-radius:18px 18px 0 0;border-width:1px 0 0;z-index:17}
 .e3-pop{left:8px!important;right:8px;top:auto!important;bottom:calc(var(--e3-dock) + 8px);max-width:none;width:auto}
 .e3-toast,.e3-savefail{bottom:calc(var(--e3-dock) + 12px)}
 .e3-btn{padding:0 11px}
}
@media(max-width:480px){.e3-lbl2-sm{display:none}.e3-btn .e3-lbl{display:none}.e3-top .e3-btn.e3-keep-lbl .e3-lbl{display:inline;font-size:13px}.e3-top{flex-wrap:wrap;row-gap:0}.e3-top .e3-title{flex:1 1 0}.e3-top-actions{flex:1 1 100%;justify-content:space-between;gap:4px;padding-bottom:4px}.e3-top-actions .e3-btn{padding:0 10px;gap:5px}.e3-top-actions .e3-btn.is-primary{flex:1 1 auto}.e3-view{gap:0;padding:3px}.e3-viewbtn{padding:0 8px}.e3-view .e3-zoomval{min-width:52px}}
@media(prefers-reduced-motion:reduce){.e3-side{transition:none}.e3-title small.is-saving::before{animation:none}}
`;
