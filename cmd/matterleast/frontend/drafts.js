import {$, element, errorText} from "./dom.js";
import {clipboardPayload, maxDraftFiles, maxImageBytes, readClipboard} from "./clipboard.js";
import {ImageEditor} from "./image-editor.js";
import {isImage} from "./image-viewer.js";
import {MediaPicker} from "./media-picker.js";
import {AttachmentTiles, editAttachment, selectAttachments, uploadAttachments} from "./attachments.js";
import {AttachmentDialog} from "./attachment-dialog.js";
import {bindFormat, insideCodeFence} from "./format.js";
import {bindFileDrop} from "./drop.js";

export class Drafts {
  constructor(api, target, notify, sent) {
    this.api = api;
    this.target = target;
    this.notify = notify;
    this.sent = sent;
    this.drafts = new Map();
    this.accounts = new Map();
    this.picker = new MediaPicker(api, this);
    this.editor = new ImageEditor();
    this.attachments = new AttachmentDialog(this.editor);
    this.tiles = ["composer", "reply"].map(id => new AttachmentTiles($(id).querySelector(".attachments")));
    this.bind($("composer"), $("draft"), false);
    this.bind($("reply"), $("reply-draft"), true);
    bindFileDrop(this);
    this.receipt = element("label", "receipt-option");
    this.receipt.title = "Запрос подтверждения отправляет сообщение с отметкой «Важное»";
    this.receiptInput = element("input");
    this.receiptInput.type = "checkbox";
    this.receiptInput.onchange = () => {
      const draft = this.draft(false);
      if (draft) draft.receipt = this.receiptInput.checked;
    };
    this.receipt.append(this.receiptInput, "Запросить подтверждение");
    $("draft-format").append(this.receipt);
    const files = $("attachment-picker");
    $("attach").onclick = () => {
      this.choosing = this.draft(false);
      files.click();
    };
    files.onchange = () => {
      const selected = Array.from(files.files);
      files.value = "";
      if (this.choosing && this.choosing === this.draft(false)) {
        this.addLocalFiles(false, selected);
      }
      this.choosing = null;
    };
  }

  forget(server) {
    this.accounts.delete(server);
  }

  reset(key, server, userID) {
    this.picker.reset();
    this.closeAttachments();
    const saved = this.accounts.get(server);
    this.drafts = saved && saved.userID === userID ? saved.drafts : new Map();
    if (key) this.accounts.set(server, {userID, drafts: this.drafts});
    for (const [id, draft] of this.drafts) {
      this.drafts.set(id, {...draft, key, sending: false});
    }
    this.receipt.hidden = true;
    if (key) {
      this.picker.prepare();
      this.api.SupportsAcknowledgements(key).then(allowed => {
        if (key !== this.target().key) return;
        this.receipt.hidden = !allowed;
      }).catch(() => {
        if (key === this.target().key) this.receipt.hidden = true;
      });
    }
    this.show(false);
    this.show(true);
  }

  closeAttachments() {
    this.editor.close();
    this.attachments.close(true);
  }

  draft(reply) {
    const {key, channel, root} = this.target();
    if (!key || !channel || (reply && !root)) return null;
    const id = reply ? root : channel;
    if (!this.drafts.has(id)) this.drafts.set(id, {key, channel, root: reply ? root : "", text: "", files: []});
    return this.drafts.get(id);
  }

  bind(form, input, reply) {
    bindFormat(input, form.querySelector(".format-toggle"));
    let pasteFallback;
    input.addEventListener("paste", event => {
      clearTimeout(pasteFallback);
      const draft = this.draft(reply);
      if (!draft || draft.sending) return;
      const {files, text} = clipboardPayload(event.clipboardData);
      if (files.length) {
        event.preventDefault();
        this.addImages(reply, files);
      } else if (!text && !event.defaultPrevented) {
        this.paste(reply, draft);
      }
    });
    input.addEventListener("input", () => {
      const draft = this.draft(reply);
      if (draft) draft.text = input.value;
      this.update(reply);
    });
    input.addEventListener("keydown", event => {
      const pasteKey = ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v") ||
        (event.shiftKey && event.key === "Insert");
      if (pasteKey && !event.repeat) {
        const draft = this.draft(reply);
        clearTimeout(pasteFallback);
        pasteFallback = setTimeout(() => {
          if (document.activeElement === input) this.paste(reply, draft);
        }, 150);
      }
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
        if (!(event.ctrlKey || event.metaKey) && insideCodeFence(input.value, input.selectionStart)) return;
        event.preventDefault();
        if (!form.querySelector(".send").disabled) form.requestSubmit();
      }
    });
    form.addEventListener("submit", event => {
      event.preventDefault();
      this.send(reply);
    });
    form.querySelector(".media").onclick = event => this.picker.toggle(reply, event.currentTarget);
  }

  insert(reply, text, block = false) {
    const input = $(reply ? "reply-draft" : "draft");
    const draft = this.draft(reply);
    if (!draft || draft.sending) return;
    if (block) {
      input.setSelectionRange(input.value.length, input.value.length);
      if (input.value.trim()) text = "\n\n" + text;
    }
    const {selectionStart, selectionEnd, maxLength} = input;
    const remaining = maxLength - input.value.length + selectionEnd - selectionStart;
    const value = text.replace(/\r\n?/g, "\n").slice(0, remaining).replace(/[\uD800-\uDBFF]$/, "");
    if (!value) return;
    input.focus();
    input.setRangeText(value, selectionStart, selectionEnd, "end");
    draft.text = input.value;
    this.update(reply);
  }

  async paste(reply, draft) {
    if (!draft || draft.sending || this.pasting === draft) return;
    this.pasting = draft;
    try {
      const {files, text} = await readClipboard();
      if (this.draft(reply) !== draft || draft.sending || this.attachments.dialog.open) return;
      if (files.length) this.addImages(reply, files);
      else if (text) this.insert(reply, text);
      else this.notify("В буфере обмена нет текста или поддерживаемого изображения");
    } catch (error) {
      if (this.draft(reply) === draft) this.notify(errorText(error));
    } finally {
      if (this.pasting === draft) this.pasting = null;
    }
  }

  addImages(reply, images) {
    this.addLocalFiles(reply, images, true);
  }

  addLocalFiles(reply, selected, clipboard = false) {
    const draft = this.draft(reply);
    if (!draft || draft.sending) return;
    const {files, notice} = selectAttachments(selected, draft.files.length, clipboard);
    if (files.some(isImage)) {
      this.attachments.open({key: draft.key, text: draft.text, files: [...draft.files, ...files], notice,
        title: files.length === 1 && !draft.files.length ? "Отправить изображение" : "Отправить вложения",
        commit: (text, attachments) => this.deliver(reply, draft, text, attachments)});
      return;
    }
    if (notice) this.notify(notice);
    draft.files = [...draft.files, ...files];
    $(reply ? "reply-draft" : "draft").focus();
    this.update(reply);
  }

  addMedia(reply, file) {
    const draft = this.draft(reply);
    if (!draft || draft.sending) return;
    if (draft.files.length >= maxDraftFiles || file.size > maxImageBytes) {
      this.notify("В сообщении может быть до 10 вложений. Размер GIF или стикера — до 10 МБ");
      return;
    }
    draft.files = [...draft.files, {name: file.name, mime_type: file.mime_type, sourceID: file.id}];
    $(reply ? "reply-draft" : "draft").focus();
    this.update(reply);
  }

  show(reply) {
    const input = $(reply ? "reply-draft" : "draft");
    const draft = this.draft(reply);
    input.value = draft?.text || "";
    this.update(reply);
  }

  update(reply) {
    const draft = this.draft(reply);
    const form = $(reply ? "reply" : "composer");
    const input = $(reply ? "reply-draft" : "draft");
    input.readOnly = Boolean(draft?.sending);
    form.querySelector(".send").disabled = !draft || draft.sending ||
      (!draft.text.trim() && !draft.files.length);
    form.querySelector(".media").disabled = !draft || draft.sending;
    form.querySelector(".format-toggle").disabled = !draft || draft.sending;
    $(input.id + "-format").inert = !draft || draft.sending;
    if (!reply) {
      $("attach").disabled = !draft || draft.sending || draft.files.length >= maxDraftFiles;
      this.receiptInput.checked = Boolean(draft?.receipt);
    }
    this.tiles[Number(reply)].render(draft?.key, draft?.files || [], Boolean(draft?.sending), file => {
      editAttachment(this.editor, draft.key, file, edited => {
        if (this.draft(reply) !== draft || draft.sending) return;
        draft.files = draft.files.map(item => item === file ? edited : item);
        this.update(reply);
        this.editor.dialog.addEventListener("close", () => {
          if (this.draft(reply) === draft) input.focus({preventScroll: true});
        }, {once: true});
      });
    }, file => {
      draft.files = draft.files.filter(item => item !== file);
      this.update(reply);
      input.focus();
    });
  }

  async send(reply) {
    const draft = this.draft(reply);
    if (!draft || draft.sending || (!draft.text.trim() && !draft.files.length)) return;
    try {
      await this.deliver(reply, draft, draft.text, draft.files);
    } catch (error) {
      if (draft.key === this.target().key) this.notify(errorText(error));
    } finally {
      if (this.draft(reply) === draft && document.hasFocus()) $(reply ? "reply-draft" : "draft").focus();
    }
  }

  async deliver(reply, draft, text, files) {
    draft.sending = true;
    this.update(reply);
    try {
      const ids = await uploadAttachments(this.api, draft.key, draft.channel, files);
      const message = draft.receipt ?
        await this.api.SendWithReceipt(draft.key, draft.channel, text, ids) :
        await this.api.Send(draft.key, draft.channel, draft.root, text, ids);
      draft.text = "";
      draft.files = [];
      draft.receipt = false;
      if (draft.key === this.target().key) this.sent(draft, message);
    } finally {
      draft.sending = false;
      if (this.draft(reply) === draft) this.show(reply);
    }
  }

  async editPost(key, channel, post, current, patched) {
    const request = this.editRequest = Symbol();
    try {
      const {text, files} = await this.api.Original(key, channel, post.id);
      if (request !== this.editRequest || !current()) return;
      this.attachments.open({key, text, files: files || [], editing: true, title: "Редактировать сообщение",
        commit: async (value, attachments, changed) => {
          const ids = changed ? await uploadAttachments(this.api, key, channel, attachments) : null;
          patched(await this.api.Edit(key, post.id, value, ids));
        }});
    } catch (error) {
      if (request === this.editRequest && current()) this.notify(errorText(error));
    }
  }
}
