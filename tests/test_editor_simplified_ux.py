"""Simplified template designer (editor v3, phase B): one header, one element panel, send from the editor.

Static checks read the frontend sources; behavioural checks run the real editor mixin under node with a
stubbed panel (no browser, no network, no gateway).
"""

from __future__ import annotations

import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
PANEL = ROOT / "custom_components" / "dratek_eink" / "frontend" / "panel"


def _read(name: str) -> str:
    return (PANEL / name).read_text(encoding="utf-8")


_HARNESS = """
import { editorV3Mixin } from %(editor)s;

globalThis.window = { setTimeout: () => 1, clearTimeout() {}, addEventListener() {}, removeEventListener() {} };
globalThis.document = { visibilityState: "visible", addEventListener() {}, removeEventListener() {} };

function make(over = {}) {
  const calls = { order: [], toasts: [], draft: 0, store: 0, sendPreview: 0, done: 0, exit: 0, left: 0 };
  const panel = {
    ...editorV3Mixin,
    _templateUndoStack: [], _templateRedoStack: [],
    shadowRoot: { querySelector: () => null, querySelectorAll: () => [] },
    _templateEditorElements: [], _selectedDeviceAddress: "AA", _hass: {},
    _selectedDisplayTemplateId: "weather", _userDisplayTemplates: [],
    _displayTemplateBindings: {}, _displayTemplateOptions: {}, _displayTemplateConfig: {},
    _displayTemplateAssignments: { AA: ["other"] },
    _displayTemplateCards() { return [this._tpl]; },
    _tpl: { id: "weather", title: "Pocasi" },
    _variantState() { return { elements: this._templateEditorElements, adjustments: {}, variants: {} }; },
    _draftIsLoadedForSelectedDevice() { return true; },
    _device() { return { address: "AA" }; },
    _assignedDisplayTemplates() { return this._displayTemplateAssignments.AA; },
    _rememberActiveTemplateEditorState() {},
    _render() {}, _paint() {}, _e3ClosePop() {}, _e3CloseMenu() {}, _templateEditorElement() { return null; },
    _message(err) { return String(err?.message || err); },
    _e3Leave() { calls.left += 1; this._e3Open = false; },
    async _saveDisplayTemplateDraft() { calls.draft += 1; calls.order.push("draft"); return true; },
    _storeCurrentUserDisplayTemplate() {
      calls.store += 1; calls.order.push("store");
      const title = this._e3PendingTitle || "Moje"; this._e3PendingTitle = "";
      return { id: "user-template-1", title, user_created: true };
    },
    async _e3RenderImageForCurrent() { return "data:image/png;base64,AAAA"; },
    async _saveUserDisplayTemplate() { calls.order.push("list"); },
    _devicePreviewSize() { return { width: 296, height: 128 }; },
    async _sendDisplayTemplatePreview() { calls.sendPreview += 1; calls.order.push("send"); this._templateSendResult = calls.sendResult; },
    _e3Toast(ok, message) { calls.toasts.push([ok, message]); },
    ...over,
  };
  panel._e3Open = true; panel._e3SavedSig = panel._e3Sig(); panel._e3ListSig = panel._e3SavedSig; panel._e3PendingTitle = "";
  panel._e3Address = "AA";
  calls.sendResult = { ok: true, message: "Odeslano" };
  return { panel, calls };
}
const dirty = (p) => { p._templateEditorElements = [...p._templateEditorElements, { id: String(Math.random()), type: "text" }]; };
const out = {};

// 1. rename: pending title, same name = nothing pending, empty = back to the current title
{
  const { panel } = make();
  const sig0 = panel._e3Sig();
  panel._e3SetTitle("  Nové   jméno ");
  const a = { pending: panel._e3PendingTitle, sigChanged: panel._e3Sig() !== sig0, needs: panel._e3NeedsListSave(), status: panel._e3StatusInfo()[1] };
  panel._e3SetTitle("Pocasi");
  const b = { pending: panel._e3PendingTitle };
  panel._e3SetTitle("Zase jiné"); panel._e3SetTitle("   ");
  out.rename = { a, same: b, empty: panel._e3PendingTitle };
  panel._e3SetTitle("x".repeat(200));
  out.renameLimit = panel._e3PendingTitle.length;
}
// 2. a built-in template with a new name is saved as an own copy (Save and Done)
{
  const { panel, calls } = make();
  panel._e3SetTitle("Moje pocasi");
  await panel._e3Save();
  out.builtinTitle = { store: calls.store, list: calls.order.includes("list"), pending: panel._e3PendingTitle, listClean: panel._e3ListSig === panel._e3SavedSig, unsavedAfter: panel._e3HasUnsaved() };
}
// 3. Zavrit: unsaved list state goes through Done (saves and closes), clean state just leaves
{
  const { panel, calls } = make({ _tpl: { id: "user-template-1", title: "Moje", user_created: true } });
  panel._selectedDisplayTemplateId = "user-template-1";
  panel._e3ListSig = "stale";
  panel._e3Done = async () => { calls.done += 1; };
  panel._e3Exit = async () => { calls.exit += 1; };
  panel._e3Act("exit", { closest: () => null }, {});
  panel._e3ListSig = panel._e3Sig();
  panel._e3Act("exit", { closest: () => null }, {});
  out.close = { done: calls.done, exit: calls.exit };
}
// 4. send: save first, then the existing sender; built-in template is assigned to the display for the send
{
  const { panel, calls } = make();
  dirty(panel);
  await panel._e3Send();
  out.send = { order: calls.order, assigned: panel._displayTemplateAssignments.AA, toasts: calls.toasts, sending: !!panel._e3Sending };
}
// 5. send aborts when saving fails (no send to the display)
{
  const { panel, calls } = make({ async _saveDisplayTemplateDraft() { calls.order.push("draft"); return false; } });
  dirty(panel);
  await panel._e3Send();
  out.sendSaveFail = { sendPreview: calls.sendPreview, sending: panel._e3Sending, error: !!panel._e3SaveError };
}
// 6. send failure is reported, editor stays open
{
  const { panel, calls } = make();
  calls.sendResult = { ok: false, message: "Odeslání selhalo: gateway" };
  await panel._e3Send();
  const a = { toasts: calls.toasts, left: calls.left, sending: !!panel._e3Sending };
  const b = make({ async _sendDisplayTemplatePreview() { throw new Error("boom"); } });
  await b.panel._e3Send();
  out.sendFail = { a, thrown: b.calls.toasts[0] };
}
// 7. no display / no HA: friendly message, nothing sent, no busy state
{
  const { panel, calls } = make({ _hass: null });
  await panel._e3Send();
  out.sendNoHa = { toasts: calls.toasts, sendPreview: calls.sendPreview, sending: !!panel._e3Sending };
}
// 8. status line says it is sending
{
  const { panel } = make();
  panel._e3Sending = true;
  out.sendingStatus = panel._e3StatusInfo();
}
console.log(JSON.stringify(out));
process.exit(0);
"""


@unittest.skipUnless(shutil.which("node"), "node is required")
class EditorSimplifiedBehaviourTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        script = _HARNESS % {"editor": json.dumps((PANEL / "panel-editor-v3.mixin.js").as_uri())}
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "harness.mjs"
            path.write_text(script, encoding="utf-8")
            proc = subprocess.run(["node", str(path)], capture_output=True, text=True, timeout=60)
        if proc.returncode != 0:
            raise AssertionError(proc.stderr[-2000:])
        cls.out = json.loads(proc.stdout.strip().splitlines()[-1])

    def test_rename_is_pending_until_saved(self) -> None:
        r = self.out["rename"]
        self.assertEqual(r["a"]["pending"], "Nové jméno")
        self.assertTrue(r["a"]["sigChanged"], "a new name counts as an unsaved change")
        self.assertTrue(r["a"]["needs"])
        self.assertEqual(r["same"]["pending"], "")
        self.assertEqual(r["empty"], "")
        self.assertEqual(self.out["renameLimit"], 80)

    def test_builtin_with_new_name_becomes_own_template(self) -> None:
        r = self.out["builtinTitle"]
        self.assertEqual(r["store"], 1)
        self.assertTrue(r["list"])
        self.assertEqual(r["pending"], "")
        self.assertTrue(r["listClean"])
        self.assertFalse(r["unsavedAfter"])

    def test_close_saves_when_template_is_unsaved(self) -> None:
        self.assertEqual(self.out["close"], {"done": 1, "exit": 1})

    def test_send_saves_first_then_sends(self) -> None:
        r = self.out["send"]
        self.assertEqual(r["order"][-1], "send")
        self.assertIn("draft", r["order"][:-1])
        self.assertEqual(r["order"].count("send"), 1)
        self.assertEqual(r["assigned"], ["weather"], "a template that was not on the display is assigned for the send")
        self.assertEqual(r["toasts"], [[True, "Odeslano"]])
        self.assertFalse(r["sending"])

    def test_send_does_not_happen_when_save_fails(self) -> None:
        r = self.out["sendSaveFail"]
        self.assertEqual(r["sendPreview"], 0)
        self.assertFalse(r["sending"])
        self.assertTrue(r["error"])

    def test_send_errors_are_visible(self) -> None:
        r = self.out["sendFail"]
        self.assertEqual(r["a"]["toasts"], [[False, "Odeslání selhalo: gateway"]])
        self.assertEqual(r["a"]["left"], 0)
        self.assertFalse(r["a"]["sending"])
        self.assertFalse(r["thrown"][0])
        self.assertIn("boom", r["thrown"][1])

    def test_send_without_home_assistant_is_explained(self) -> None:
        r = self.out["sendNoHa"]
        self.assertEqual(r["sendPreview"], 0)
        self.assertFalse(r["toasts"][0][0])
        self.assertFalse(r["sending"])

    def test_status_line_shows_sending(self) -> None:
        self.assertEqual(self.out["sendingStatus"][0], "is-saving")
        self.assertIn("Odesílám", self.out["sendingStatus"][1])


class EditorSimplifiedStaticTests(unittest.TestCase):
    def test_header_has_name_save_send_close(self) -> None:
        editor = _read("panel-editor-v3.mixin.js")
        header = editor[editor.index('<header class="e3-top">'):editor.index("</header>")]
        self.assertIn("data-e3-title", header)
        self.assertIn('data-e3-act="send"', header)
        self.assertIn('data-e3-act="save"', header)
        save = re.search(r'<button[^>]*data-e3-act="save"[^>]*>', header).group(0)
        self.assertNotIn("e3-hide-sm", save, "Save must stay visible on phones")
        exit_button = re.search(r'<button[^>]*data-e3-act="exit".*?</button>', header, re.S).group(0)
        self.assertIn("Zavřít", exit_button)
        self.assertNotIn(">Zpět<", exit_button, "exit must not be named like undo")
        for act in ("undo", "redo"):
            button = re.search(rf'<button[^>]*data-e3-act="{act}"[^>]*>', header).group(0)
            self.assertRegex(button, r'aria-label=.*?(Vrátit|Znovu)')
        # the menu no longer repeats Save
        menu = header[header.index("data-e3-menu"):]
        self.assertNotIn('data-e3-act="save"', menu)

    def test_mobile_keeps_save_and_send_labels(self) -> None:
        css = _read("panel-editor-v3-style.js")
        mobile = css[css.index("@media(max-width:480px)"):]
        self.assertIn(".e3-keep-lbl .e3-lbl{display:inline", mobile)

    def test_panel_is_one_panel_with_collapsed_advanced(self) -> None:
        views = _read("panel-editor-v3-views.mixin.js")
        self.assertIn('this._e3Sec("content"', views)
        self.assertIn('this._e3Sec("look"', views)
        self.assertIn('this._e3Sec("geo"', views)
        advanced = re.search(r'this\._e3Sec\("all",.*?\{ open: ([^}]*) \}\)', views, re.S).group(1)
        self.assertEqual(advanced.strip(), 'type === "block"', "legacy inspector is collapsed except for ready-made blocks")
        # a single place for the data source of a plain element
        self.assertEqual(views.count('data-e3-entity="${e3esc(item.id)}"'), 1)

    def test_template_panel_is_short(self) -> None:
        views = _read("panel-editor-v3-views.mixin.js")
        body = views[views.index("_e3TemplatePanel(template) {"):views.index("_e3PartPanel(template, adj)")]
        for needle in ("data-e3-title", "_e3DisplayControls()", "Zdroje dat šablony"):
            self.assertIn(needle, body)
        self.assertIn('"viewport"', views[views.index("_e3DisplayControls() {"):views.index("_e3TemplatePanel(template) {")])

    def test_add_window_hides_legacy_under_more(self) -> None:
        picker = _read("panel-editor-widgets-picker.mixin.js")
        nav = picker[picker.index("_e3pNavHtml(view, active) {"):picker.index("_e3pHtml() {")]
        self.assertIn("data-e3p-more", nav)
        self.assertRegex(nav, r'data-e3p-view="legacy" \$\{moreOpen \? "" : "hidden"\}')
        # most common first: featured, then basic elements, then the other categories
        self.assertLess(nav.index("featured +"), nav.index("basic +"))
        self.assertLess(nav.index("basic +"), nav.index("rest +"))

    def test_entity_is_asked_right_after_adding(self) -> None:
        editor = _read("panel-editor-v3.mixin.js")
        self.assertIn('["chart", "gauge", "signal", "slider"].includes(tool) ? "entity"', editor)
        props = _read("panel-editor-v3-props.mixin.js")
        self.assertIn("_e3AskEntity()", props)
        self.assertIn('after === "entity") this._e3AskEntity()', props)
        self.assertIn("_e3OpenEntityField", _read("panel-editor-widgets.mixin.js"))

    def test_variant_bar_is_one_compact_control(self) -> None:
        variants = _read("panel-editor-variants.mixin.js")
        bar = variants[variants.index("_variantBarHtml() {"):variants.index("_variantBind(shell) {")]
        self.assertIn('data-variant-act="list"', bar)
        self.assertIn('class="e3-vars-tabs"', bar)
        self.assertRegex(bar, r'e3-vars-tabs[^`]*\$\{listOpen \? "" : "hidden"\}')

    def test_every_editor_action_has_a_handler(self) -> None:
        sources = "\n".join(_read(p.name) for p in PANEL.glob("panel-editor*.js"))
        used = set(re.findall(r'data-e3-act="([a-z0-9-]+)"', sources))
        used |= set(re.findall(r'_e3Ib\(\s*"([a-z0-9-]+)"', sources))
        used |= set(re.findall(r'\bib\(\s*"([a-z0-9-]+)"', sources))
        used |= set(re.findall(r'_e3Seg\(\s*"([a-z0-9-]+)"', sources))
        cases = set(re.findall(r'case "([a-z0-9-]+)"', sources))
        self.assertEqual(sorted(used - cases), [], "buttons without a handler")

    def test_new_messages_have_english(self) -> None:
        i18n = _read("panel-i18n-editor-v3.js")
        for text in (
            "Zavřít editor", "Název šablony", "Vrátit poslední úpravu (Ctrl+Z)", "Znovu provést úpravu (Ctrl+Y)",
            "Poslat na displej", "Uložit a poslat šablonu na displej", "Odesílám na displej…",
            "Zdroj dat (entita z Home Assistantu)", "Obsah a zdroj dat", "Pokročilé (původní nastavení)",
            "Šablona a displej", "Zdroje dat šablony", "Starší ukazatele a bloky",
            "Nový název se zapíše po uložení (vznikne vlastní šablona)",
            "Displej není vybraný nebo chybí spojení s Home Assistantem.",
        ):
            self.assertRegex(i18n, r'"%s":\s*"' % re.escape(text), text)
        self.assertIn("Odeslání selhalo", i18n)


if __name__ == "__main__":
    unittest.main()
