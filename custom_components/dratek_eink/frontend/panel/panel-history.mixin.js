export const historyMixin = {


  _nextObjectId() {
    const ids = this._objects
      .map((object) => String(object.id || "").match(/^obj-(\d+)$/))
      .filter(Boolean)
      .map((match) => Number(match[1]));
    return ids.length ? Math.max(...ids) + 1 : this._objects.length + 1;
  },

  _historySnapshot() {
    return {
      objects: this._objects.map(({ _img, ...object }) => structuredClone(object)),
      selectedIds: [...this._selectedIds],
      variables: structuredClone(this._variables),
      orientation: this._orientation,
      displayTransform: this._displayTransform,
      invertColors: this._invertColors,
      backgroundColor: this._backgroundColor,
      projectName: this._projectName,
      selectedProjectId: this._selectedProjectId,
      nextId: this._nextId,
    };
  },

  _pushHistory() {
    const snapshot = this._historySnapshot();
    const last = this._undoStack[this._undoStack.length - 1];
    if (last && JSON.stringify(last) === JSON.stringify(snapshot)) return;
    this._undoStack.push(snapshot);
    if (this._undoStack.length > this._historyLimit) this._undoStack.shift();
  },

  _isTypingEvent(event) {
    const path = typeof event.composedPath === "function" ? event.composedPath() : [event.target];
    return path.some((node) => {
      const tag = String(node.tagName || "").toLowerCase();
      return tag === "input" || tag === "textarea" || tag === "select" || node.isContentEditable;
    });
  },

  _onKeyDown(event) {
    // Editor šablon v3 má vlastní klávesy (panel-editor-v3.mixin.js).
    if (this._e3Open) return;
    if (event.key === "Escape" && this._confirmDeleteTemplateId) {
      event.preventDefault();
      this._cancelTemplateDeleteConfirm(true);
      return;
    }
    if (event.key === "Escape" && this._templateEditMenuId) {
      event.preventDefault();
      this._setTemplateEditMenu("");
      return;
    }
    if (event.key === "Escape" && this._displayTemplateLayoutMenuOpen) {
      event.preventDefault();
      this._displayTemplateLayoutMenuOpen = false;
      this._render();
      this._paint();
      this.shadowRoot?.querySelector("[data-display-grid-layout-menu]")?.focus?.({ preventScroll: true });
      return;
    }
    if (this._isTypingEvent(event)) return;
    if (this._activeTab === "display-settings" && this._displaySettingsView === "designer") {
      if ((event.key === "Delete" || event.key === "Backspace") && this._selectedTemplateEditorElementId) {
        event.preventDefault();
        this._deleteSelectedTemplateElement?.();
        return;
      }
      if ((event.key === "Delete" || event.key === "Backspace") && this._selectedTemplatePart) {
        event.preventDefault();
        const adjustment = this._templateElementAdjustments?.[this._selectedTemplatePart];
        if (adjustment) {
          this._pushTemplateHistory?.();
          adjustment.hidden = true;
          this._selectedTemplatePart = "";
          this._render();
          this._paint();
        }
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !event.shiftKey) {
        event.preventDefault();
        this._undoTemplateHistory?.();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && (event.key.toLowerCase() === "y" || (event.shiftKey && event.key.toLowerCase() === "z"))) {
        event.preventDefault();
        this._redoTemplateHistory?.();
      }
      return;
    }
  },
};
