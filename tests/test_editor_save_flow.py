"""Save flow of the template designer (editor v3): errors must never be swallowed.

Static checks read the frontend sources; the behavioural checks run the real
mixins under node with a stubbed panel (fake timers, fake websocket), so they
cover _e3Autosave / _e3FlushDraft / _e3Exit / _e3Done / _e3Save, the page-leave
flush, user-template delete and the undo of the data sources.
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
import { projectsMixin } from %(projects)s;
import { devicesMixin } from %(devices)s;

const timers = new Map(); let nextTimer = 1;
const listeners = {};
globalThis.window = {
  setTimeout: (fn, ms) => { const id = nextTimer++; timers.set(id, { fn, ms }); return id; },
  clearTimeout: (id) => { timers.delete(id); },
  addEventListener: (n, f) => { (listeners[n] ||= []).push(f); },
  removeEventListener: (n, f) => { listeners[n] = (listeners[n] || []).filter((x) => x !== f); },
};
globalThis.document = { visibilityState: "visible", addEventListener: window.addEventListener, removeEventListener: window.removeEventListener };
const fire = (n, ev = {}) => (listeners[n] || []).forEach((f) => f(ev));

function make(over = {}) {
  const calls = { draft: 0, store: 0, saveTemplate: 0, left: 0 };
  const panel = {
    ...editorV3Mixin, ...projectsMixin,
    _templateUndoStack: [], _templateRedoStack: [],
    shadowRoot: { querySelector: () => null },
    _templateEditorElements: [], _selectedDeviceAddress: "AA", _loadedDraftAddress: "AA",
    _selectedDisplayTemplateId: "weather", _userDisplayTemplates: [],
    _displayTemplateBindings: {}, _displayTemplateOptions: {}, _displayTemplateConfig: {},
    _displayTemplateCards() { return [this._tpl]; },
    _tpl: { id: "weather", title: "Pocasi" },
    _variantState() { return { elements: this._templateEditorElements, adjustments: {}, variants: {} }; },
    _draftIsLoadedForSelectedDevice() { return true; },
    _device() { return { address: "AA" }; },
    _assignedDisplayTemplates() { return ["weather"]; },
    _rememberActiveTemplateEditorState() {},
    _render() {}, _paint() {}, _e3ClosePop() {}, _templateEditorElement() { return null; },
    _message(err) { return String(err?.message || err); },
    _e3Leave() { calls.left += 1; this._e3Open = false; },
    async _saveDisplayTemplateDraft() { calls.draft += 1; return panel.draftResult(); },
    draftResult: () => true,
    _storeCurrentUserDisplayTemplate() { calls.store += 1; return { id: "user-template-1", title: "Moje", user_created: true }; },
    async _e3RenderImageForCurrent() { return "data:image/png;base64,AAAA"; },
    async _saveUserDisplayTemplate() { calls.saveTemplate += 1; },
    _devicePreviewSize() { return { width: 296, height: 128 }; },
    ...over,
  };
  panel._e3Open = true; panel._e3SavedSig = panel._e3Sig(); panel._e3ListSig = panel._e3SavedSig;
  panel._e3Address = "AA";
  return { panel, calls };
}
const dirty = (p) => { p._templateEditorElements = [...p._templateEditorElements, { id: String(Math.random()), type: "text" }]; };
const pendingTimers = () => [...timers.values()].length;
const out = {};

// 1. autosave: false from the draft save is an error, not "saved"
{
  const { panel } = make();
  dirty(panel); const sig = panel._e3Sig();
  panel.draftResult = () => false;
  await panel._e3Autosave();
  out.autosaveFalse = { error: !!panel._e3SaveError, savedUnchanged: panel._e3SavedSig !== sig, retry: pendingTimers() > 0, status: panel._e3StatusInfo()[0] };
  panel.draftResult = () => true;
  await panel._e3Autosave();
  out.autosaveRecovers = { error: !!panel._e3SaveError, saved: panel._e3SavedSig === sig, status: panel._e3StatusInfo() };
}
// 2. autosave: rejection
{
  const { panel } = make();
  dirty(panel);
  panel.draftResult = () => { throw new Error("ws down"); };
  await panel._e3Autosave();
  out.autosaveThrow = { error: panel._e3SaveError, status: panel._e3StatusInfo()[0] };
}
timers.clear();
// 3. exit: failure keeps the editor open and offers retry / discard
{
  const { panel, calls } = make();
  dirty(panel);
  panel.draftResult = () => false;
  await panel._e3Exit();
  const stayed = calls.left === 0 && panel._e3SaveFail?.kind === "exit";
  const html = panel._e3SaveFailHtml();
  panel.draftResult = () => true;
  panel._e3Act("fail-retry", { closest: () => null }, {});
  await new Promise((r) => setTimeout(r, 5));
  out.exitFail = { stayed, offersBoth: html.includes("fail-retry") && html.includes("fail-discard"), leftAfterRetry: calls.left === 1, bannerGone: panel._e3SaveFail === null };
  const b = make(); dirty(b.panel); b.panel.draftResult = () => false;
  await b.panel._e3Exit();
  b.panel._e3Act("fail-discard", { closest: () => null }, {});
  out.exitDiscard = { left: b.calls.left === 1 };
}
timers.clear();
// 4. Save and Done are the same for a built-in template: draft only, no copy, no assignment change
{
  const res = [];
  for (const mode of ["save", "done"]) {
    const { panel, calls } = make();
    dirty(panel);
    const before = JSON.stringify(panel._assignedDisplayTemplates());
    if (mode === "save") await panel._e3Save(); else await panel._e3Done();
    res.push({ mode, store: calls.store, draft: calls.draft, left: calls.left, same: before === JSON.stringify(panel._assignedDisplayTemplates()), msg: panel._templateSaveResult?.message || "" });
  }
  out.builtin = res;
}
// 5. explicit copy of a built-in announces itself
{
  const { panel, calls } = make();
  dirty(panel);
  await panel._e3Save({ asCopy: true });
  out.copy = { store: calls.store, saveTemplate: calls.saveTemplate, msg: panel._templateSaveResult?.message, listClean: panel._e3ListSig === panel._e3SavedSig };
}
// 6. own template: Done writes list + draft, failure keeps editor open
{
  const { panel, calls } = make({ _tpl: { id: "user-template-1", title: "Moje", user_created: true } });
  panel._selectedDisplayTemplateId = "user-template-1";
  dirty(panel);
  panel._saveUserDisplayTemplate = async () => { throw new Error("quota"); };
  await panel._e3Done();
  out.ownFail = { left: calls.left, fail: panel._e3SaveFail?.kind, msg: panel._templateSaveResult?.message };
  panel._saveUserDisplayTemplate = async () => { calls.saveTemplate += 1; };
  panel._e3SaveFail = null;
  await panel._e3Done();
  out.ownOk = { left: calls.left, saveTemplate: calls.saveTemplate };
}
timers.clear();
// 7. page leave: flush only with unsaved changes; beforeunload warns only then
{
  const { panel, calls } = make();
  panel._e3BindLifecycle();
  fire("pagehide");
  const cleanDrafts = calls.draft;
  const evClean = { preventDefault() { this.p = true; } };
  fire("beforeunload", evClean);
  dirty(panel);
  document.visibilityState = "hidden"; fire("visibilitychange");
  await new Promise((r) => setTimeout(r, 5));
  const evDirty = { preventDefault() { this.p = true; } };
  panel._e3SavedSig = "x"; fire("beforeunload", evDirty);
  panel._e3UnbindLifecycle();
  out.leave = { cleanDrafts, warnClean: !!evClean.p, flushedOnHidden: calls.draft >= 1, warnDirty: !!evDirty.p, unbound: (listeners.pagehide || []).length === 0 };
  document.visibilityState = "visible";
}
// 8. closing the editor another way flushes (via teardown while still open)
{
  const { panel, calls } = make();
  dirty(panel);
  panel._e3Teardown();
  await new Promise((r) => setTimeout(r, 5));
  out.teardownFlush = calls.draft;
}
// 9. delete: server first
{
  const mk = (ws) => ({ ...projectsMixin, _hass: { callWS: ws }, _userDisplayTemplates: [{ id: "user-template-a" }], _selectedDisplayTemplateId: "", _render() {}, _paint() {}, _message: (e) => e.message });
  const bad = mk(async () => { throw Object.assign(new Error("offline"), { code: "x" }); });
  const r1 = await bad._deleteUserDisplayTemplate("user-template-a");
  const good = mk(async () => ({ ok: true }));
  const r2 = await good._deleteUserDisplayTemplate("user-template-a");
  const old = mk(async () => { throw Object.assign(new Error("n"), { code: "unknown_command" }); });
  const r3 = await old._deleteUserDisplayTemplate("user-template-a");
  out.del = { failKept: r1 === false && bad._userDisplayTemplates.length === 1 && /nepodařilo smazat/.test(bad._error), okRemoved: r2 === true && good._userDisplayTemplates.length === 0, oldRemoved: r3 === true && old._userDisplayTemplates.length === 0 };
}
// 10. template size limit
{
  const sent = [];
  const p = { ...projectsMixin, _hass: { callWS: async (m) => { sent.push(m); return { template: m.template }; } }, _userDisplayTemplates: [] };
  const big = "x".repeat(3 * 1024 * 1024);
  let msg = "";
  try { await p._saveUserDisplayTemplate({ id: "user-template-b", title: "t", editor_elements: [{ text: big }] }); } catch (e) { msg = e.message; }
  await p._saveUserDisplayTemplate({ id: "user-template-c", title: "t", preview_image: big, editor_elements: [] });
  out.limit = { msg, sentCount: sent.length, previewDropped: !("preview_image" in sent[0].template) };
}
// 11. undo covers data sources
{
  const p = { ...devicesMixin, _templateEditorElements: [], _templateElementAdjustments: {}, _templateVariants: {}, _e3Multi: [], _templateUndoStack: [], _templateRedoStack: [], _displayTemplateBindings: { "w:a": "sensor.one" }, _displayTemplateOptions: { o: 1 }, _displayTemplateConfig: { c: 1 }, _render() {}, _paint() {} };
  p._pushTemplateHistory();
  p._displayTemplateBindings["w:a"] = "sensor.two"; p._displayTemplateOptions = { o: 2 }; p._displayTemplateConfig.c = 2;
  p._undoTemplateHistory();
  const undone = [p._displayTemplateBindings["w:a"], p._displayTemplateOptions.o, p._displayTemplateConfig.c];
  p._redoTemplateHistory();
  out.undo = { undone, redone: [p._displayTemplateBindings["w:a"], p._displayTemplateOptions.o, p._displayTemplateConfig.c] };
}
console.log(JSON.stringify(out));
process.exit(0);
"""


@unittest.skipUnless(shutil.which("node"), "node is required")
class EditorSaveFlowBehaviourTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        script = _HARNESS % {
            "editor": json.dumps((PANEL / "panel-editor-v3.mixin.js").as_uri()),
            "projects": json.dumps((PANEL / "panel-projects.mixin.js").as_uri()),
            "devices": json.dumps((PANEL / "panel-devices.mixin.js").as_uri()),
        }
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "harness.mjs"
            path.write_text(script, encoding="utf-8")
            proc = subprocess.run(["node", str(path)], capture_output=True, text=True, timeout=60)
        if proc.returncode != 0:
            raise AssertionError(proc.stderr[-2000:])
        cls.out = json.loads(proc.stdout.strip().splitlines()[-1])

    def test_autosave_false_is_an_error(self) -> None:
        r = self.out["autosaveFalse"]
        self.assertTrue(r["error"])
        self.assertTrue(r["savedUnchanged"])
        self.assertTrue(r["retry"])
        self.assertEqual(r["status"], "is-bad")

    def test_autosave_recovers_and_reports_saved_only_on_success(self) -> None:
        r = self.out["autosaveRecovers"]
        self.assertFalse(r["error"])
        self.assertTrue(r["saved"])
        self.assertEqual(r["status"][1], "Koncept uložen")

    def test_autosave_rejection_is_visible(self) -> None:
        self.assertIn("ws down", self.out["autosaveThrow"]["error"])
        self.assertEqual(self.out["autosaveThrow"]["status"], "is-bad")

    def test_exit_failure_keeps_editor_open_and_offers_choice(self) -> None:
        r = self.out["exitFail"]
        self.assertTrue(r["stayed"])
        self.assertTrue(r["offersBoth"])
        self.assertTrue(r["leftAfterRetry"])
        self.assertTrue(r["bannerGone"])
        self.assertTrue(self.out["exitDiscard"]["left"])

    def test_save_and_done_behave_the_same_for_builtin_template(self) -> None:
        save, done = self.out["builtin"]
        for r in (save, done):
            self.assertEqual(r["store"], 0, "no silent copy of a built-in template")
            self.assertEqual(r["draft"], 1)
            self.assertTrue(r["same"], "display assignment must stay untouched")
        self.assertEqual(done["left"], 1)
        self.assertEqual(save["left"], 0)

    def test_explicit_copy_announces_itself(self) -> None:
        r = self.out["copy"]
        self.assertEqual((r["store"], r["saveTemplate"]), (1, 1))
        self.assertIn("Uloženo jako Moje šablona", r["msg"])
        self.assertTrue(r["listClean"])

    def test_done_on_own_template_fails_loudly_then_succeeds(self) -> None:
        self.assertEqual(self.out["ownFail"]["left"], 0)
        self.assertEqual(self.out["ownFail"]["fail"], "done")
        self.assertIn("quota", self.out["ownFail"]["msg"])
        self.assertEqual(self.out["ownOk"]["left"], 1)

    def test_page_leave_flush_and_warning_only_when_unsaved(self) -> None:
        r = self.out["leave"]
        self.assertEqual(r["cleanDrafts"], 0)
        self.assertFalse(r["warnClean"])
        self.assertTrue(r["flushedOnHidden"])
        self.assertTrue(r["warnDirty"])
        self.assertTrue(r["unbound"])

    def test_closing_editor_another_way_flushes_draft(self) -> None:
        self.assertEqual(self.out["teardownFlush"], 1)

    def test_delete_goes_to_server_first(self) -> None:
        r = self.out["del"]
        self.assertTrue(r["failKept"])
        self.assertTrue(r["okRemoved"])
        self.assertTrue(r["oldRemoved"])

    def test_template_size_limit(self) -> None:
        r = self.out["limit"]
        self.assertIn("příliš velká", r["msg"])
        self.assertEqual(r["sentCount"], 1)
        self.assertTrue(r["previewDropped"])

    def test_undo_restores_data_sources(self) -> None:
        r = self.out["undo"]
        self.assertEqual(r["undone"], ["sensor.one", 1, 1])
        self.assertEqual(r["redone"], ["sensor.two", 2, 2])


class EditorSaveFlowStaticTests(unittest.TestCase):
    def test_no_silent_draft_save_catch_left(self) -> None:
        for path in PANEL.glob("*.js"):
            text = path.read_text(encoding="utf-8")
            self.assertNotRegex(text, r"_saveDisplayTemplateDraft\??\.?\(\)\.catch\(\(\) => \{\}\)", path.name)
        editor = _read("panel-editor-v3.mixin.js")
        self.assertNotIn("koncept se uloží při další změně", editor)

    def test_lifecycle_hooks_present(self) -> None:
        editor = _read("panel-editor-v3.mixin.js")
        for needle in ('"pagehide"', '"beforeunload"', '"visibilitychange"', "_e3FlushOnLeave"):
            self.assertIn(needle, editor)

    def test_delete_waits_for_server(self) -> None:
        text = _read("panel-projects.mixin.js")
        body = text[text.index("async _deleteUserDisplayTemplate"):]
        self.assertLess(body.index("user_templates/delete"), body.index("this._userDisplayTemplates = "))

    def test_every_new_message_has_english(self) -> None:
        i18n = _read("panel-i18n-editor-v3.js") + _read("panel-i18n-editor.js")
        for text in (
            "Koncept uložen", "Uloženo do Moje šablony", "Zkusit znovu", "Zavřít bez uložení",
            "Uložit jako Moje šablonu", "Uložení se nepodařilo – zkusím to znovu",
            "Šablonu se nepodařilo smazat", "Šablona je příliš velká",
        ):
            self.assertIn(text, i18n)


if __name__ == "__main__":
    unittest.main()
