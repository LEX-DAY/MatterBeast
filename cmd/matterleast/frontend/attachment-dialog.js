import {$, errorText} from "./dom.js";
import {AttachmentTiles, editAttachment, selectAttachments} from "./attachments.js";
import {clipboardPayload, maxDraftFiles} from "./clipboard.js";
import {bindFormat} from "./format.js";

export class AttachmentDialog {
  constructor(editor) {
    this.editor = editor;
    this.dialog = $("attachment-dialog");
    this.text = $("attachment-text");
    this.tools = bindFormat(this.text);
    this.add = $("attachment-add");
    this.submit = $("attachment-submit");
    this.cancel = $("attachment-cancel");
    this.dismiss = $("attachment-close");
    this.notice = $("attachment-note");
    this.tiles = new AttachmentTiles($("attachment-gallery"));
    const picker = $("attachment-add-files");
    this.add.onclick = () => picker.click();
    picker.onchange = () => {
      this.addFiles(Array.from(picker.files));
      picker.value = "";
    };
    this.text.oninput = () => this.update();
    this.text.addEventListener("paste", event => {
      const {files} = clipboardPayload(event.clipboardData);
      if (!files.length) return;
      event.preventDefault();
      this.addFiles(files, true);
    });
    $("attachment-form").onsubmit = event => {
      event.preventDefault();
      this.save();
    };
    this.cancel.onclick = this.dismiss.onclick = () => this.close();
    this.dialog.addEventListener("cancel", event => {
      event.preventDefault();
      this.close();
    });
  }

  open({key, text, files, title, editing = false, commit, notice = ""}) {
    if (this.dialog.open) return;
    this.state = {key, files: [...files], editing, commit, changed: false, busy: false};
    $("attachment-title").textContent = title;
    $("attachment-label").textContent = editing ? "Сообщение" : "Подпись";
    this.submit.textContent = editing ? "Сохранить" : "Отправить";
    this.text.value = text;
    this.status(notice, Boolean(notice));
    this.update();
    this.dialog.showModal();
    this.text.focus({preventScroll: true});
  }

  close(force = false) {
    if (!this.state || (this.state.busy && !force)) return;
    this.state = null;
    this.dialog.close();
    this.tiles.render("", [], false);
  }

  status(message, error = false) {
    this.notice.textContent = message;
    this.notice.classList.toggle("error", error);
    this.notice.hidden = !message;
  }

  addFiles(selected, clipboard = false) {
    const state = this.state;
    if (!state || state.busy) return;
    const {files, notice} = selectAttachments(selected, state.files.length, clipboard);
    if (files.length) {
      state.files = [...state.files, ...files];
      state.changed = true;
      this.update();
    }
    this.status(notice, Boolean(notice));
    this.text.focus({preventScroll: true});
  }

  update() {
    const state = this.state;
    this.add.disabled = state.busy || state.files.length >= maxDraftFiles;
    this.submit.disabled = state.busy || (!this.text.value.trim() && !state.files.length);
    this.cancel.disabled = this.dismiss.disabled = this.text.readOnly = state.busy;
    this.tools.inert = state.busy;
    this.tiles.render(state.key, state.files, state.busy, file => {
      editAttachment(this.editor, state.key, file, edited => {
        if (state !== this.state) return;
        this.replace(state, file, edited);
        this.editor.dialog.addEventListener("close", () => {
          if (state === this.state) this.text.focus({preventScroll: true});
        }, {once: true});
      });
    }, file => {
      this.replace(state, file);
      this.text.focus({preventScroll: true});
    });
  }

  replace(state, file, replacement) {
    state.files = state.files.flatMap(item => item === file ? (replacement ? [replacement] : []) : [item]);
    state.changed = true;
    this.status("");
    this.update();
  }

  async save() {
    const state = this.state;
    if (!state || this.submit.disabled) return;
    state.busy = true;
    this.update();
    this.status(state.editing ? "Сохраняем сообщение…" : "Отправляем сообщение…");
    try {
      await state.commit(this.text.value, state.files, state.changed);
      if (state === this.state) this.close(true);
    } catch (error) {
      if (state !== this.state) return;
      state.busy = false;
      this.update();
      this.status(errorText(error), true);
    }
  }
}
