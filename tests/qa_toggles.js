// Appends a showcase of every toggle / slider variant to the panel (for visual checks only).
export function show(zoom = 2) {
  const root = document.querySelector("dratek-eink-panel").shadowRoot;
  root.querySelector("#qa-toggles")?.remove();
  const box = document.createElement("section");
  box.id = "qa-toggles";
  box.className = "card";
  box.style.cssText = `padding:16px;display:grid;gap:12px;zoom:${zoom};max-width:520px;margin:16px`;
  const row = (label, html) => `<div style="display:flex;align-items:center;gap:16px"><span style="width:150px;font-size:13px">${label}</span>${html}</div>`;
  box.innerHTML = [
    row("button vypnuto", `<button type="button" class="au-switch" role="switch" aria-checked="false"></button>`),
    row("button zapnuto", `<button type="button" class="au-switch is-on" role="switch" aria-checked="true"></button>`),
    row("button disabled", `<button type="button" class="au-switch is-on" role="switch" aria-checked="true" disabled></button>`),
    row("checkbox vypnuto", `<input type="checkbox">`),
    row("checkbox zapnuto", `<input type="checkbox" checked>`),
    row("checkbox disabled", `<input type="checkbox" checked disabled>`),
    row("řádek s look", `<label class="au-toggle-row" style="border:0;padding:0"><input type="checkbox" checked><span class="au-switch-look"></span><span><strong>Popisek</strong></span></label>`),
    row("range", `<input type="range" min="0" max="100" value="40" style="width:200px">`),
    row("range disabled", `<input type="range" min="0" max="100" value="70" disabled style="width:200px">`),
  ].join("");
  root.querySelector(".page").appendChild(box);
  return "ok";
}
