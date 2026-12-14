import {$} from "./dom.js";

export function droppedFiles(data) {
  const items = Array.from(data.items || []).filter(item => item.kind === "file");
  if (!items.length) return Array.from(data.files || []);
  return items.filter(item => !item.webkitGetAsEntry?.()?.isDirectory)
    .map(item => item.getAsFile()).filter(Boolean);
}

export function bindFileDrop(drafts) {
  const overlay = $("drop-zone");
  const chat = overlay.closest(".chat");
  let active;
  const clear = () => {
    active = null;
    overlay.hidden = true;
  };
  const files = event => Array.from(event.dataTransfer?.types || []).includes("Files");
  function destination(target) {
    if ($("workspace").hidden) return null;
    const dialog = target.closest("dialog");
    if (dialog) return dialog === drafts.attachments.dialog && !drafts.attachments.state?.busy ? dialog : null;
    if (document.querySelector("dialog[open]") || !chat.contains(target) || $("composer").hidden) return null;
    const reply = Boolean(target.closest("#drawer"));
    if (reply && $("reply").hidden) return null;
    const draft = drafts.draft(reply);
    return draft && !draft.sending ? draft : null;
  }
  function hover(event) {
    if (!files(event)) return;
    event.preventDefault();
    const draft = destination(event.target);
    event.dataTransfer.dropEffect = draft ? "copy" : "none";
    if (draft === active) return;
    active = draft;
    overlay.hidden = !draft || draft === drafts.attachments.dialog;
    $("drop-detail").textContent = draft?.root ? "для ответа в ветке без сжатия" : "для отправки без сжатия";
  }
  document.addEventListener("dragenter", hover);
  document.addEventListener("dragover", hover);
  document.addEventListener("dragleave", event => {
    if (!event.relatedTarget) clear();
  });
  document.addEventListener("dragend", clear);
  window.addEventListener("blur", clear);
  document.addEventListener("drop", event => {
    if (!files(event)) return;
    event.preventDefault();
    const draft = destination(event.target);
    const accept = draft && draft === active;
    clear();
    if (!accept) return;
    const selected = droppedFiles(event.dataTransfer);
    if (!selected.length) return drafts.notify("Перетащите отдельные файлы или изображения");
    if (draft === drafts.attachments.dialog) drafts.attachments.addFiles(selected);
    else drafts.addLocalFiles(Boolean(draft.root), selected);
  });
}
