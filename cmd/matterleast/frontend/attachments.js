import {fileBytes, maxDraftFiles, maxImageBytes, maxUploadBytes} from "./clipboard.js";
import {button, element, fillIcons, mediaURL} from "./dom.js";
import {isGIF, isImage} from "./image-viewer.js";

export function selectAttachments(selected, count, clipboard = false) {
  const limit = clipboard ? maxImageBytes : maxUploadBytes;
  const files = [];
  for (const blob of selected) {
    if (!blob.size || blob.size > limit || count + files.length >= maxDraftFiles) continue;
    files.push({name: blob.name || "Изображение из буфера", blob, clipboard});
  }
  return {
    files,
    notice: files.length === selected.length ? "" : clipboard ?
      "Можно добавить до 10 вложений. Изображение из буфера должно быть размером до 10 МБ." :
      "Можно добавить до 10 вложений. Размер каждого файла должен быть от 1 байта до 50 МБ.",
  };
}

export async function uploadAttachments(api, key, channel, files) {
  for (const file of files) {
    if (file.id) continue;
    let uploaded;
    if (file.blob) {
      const encoded = await fileBytes(file.blob);
      uploaded = file.clipboard ? await api.UploadClipboardImage(key, channel, encoded) :
        await api.UploadDraftFile(key, channel, file.name, encoded);
    } else {
      uploaded = await api.ReuseMedia(key, channel, file.sourceID);
    }
    file.id = uploaded.id;
  }
  return files.map(file => file.id);
}

export function editAttachment(editor, key, file, apply) {
  editor.open(async () => {
    if (file.blob) return file.blob;
    const response = await fetch(mediaURL("image", key, file.sourceID || file.id));
    if (!response.ok) throw new Error("Не удалось открыть изображение");
    return response.blob();
  }, blob => apply({name: file.name.replace(/\.[^.]+$/, "") + ".png", mime_type: blob.type, blob}));
}

export class AttachmentTiles {
  constructor(container) {
    this.container = container;
    this.urls = [];
  }

  render(key, files, busy, edit, remove) {
    if (this.files === files && this.busy === busy) return;
    this.files = files;
    this.busy = busy;
    const previous = this.urls;
    this.urls = [];
    this.container.replaceChildren(...files.map(file => this.tile(key, file, busy, edit, remove)));
    this.container.hidden = !files.length;
    for (const url of previous) URL.revokeObjectURL(url);
    fillIcons(this.container);
  }

  tile(key, file, busy, edit, remove) {
    const image = isImage(file);
    const tile = element("div", image ? "preview-tile" : "draft-attachment");
    const name = element("span", "attachment-name", file.name);
    name.title = file.name;
    if (image) {
      const preview = element("img");
      preview.alt = file.name;
      preview.loading = "lazy";
      preview.onerror = () => preview.replaceWith(name);
      if (file.blob) {
        preview.src = URL.createObjectURL(file.blob);
        this.urls.push(preview.src);
      } else {
        const id = file.sourceID || file.id;
        const animated = isGIF(file);
        const fallback = preview.onerror;
        preview.onerror = () => {
          preview.onerror = fallback;
          preview.src = mediaURL(animated ? "thumbnail" : "image", key, id);
        };
        preview.src = mediaURL(animated ? "image" : "thumbnail", key, id);
      }
      tile.append(preview);
      if (!isGIF(file)) {
        const action = button("Редактировать", "preview-edit", () => edit(file), "edit");
        action.setAttribute("aria-label", "Редактировать " + file.name);
        action.disabled = busy;
        tile.append(action);
      }
    } else {
      tile.append(name);
    }
    const clear = button("Убрать вложение " + file.name, "attachment-action", () => remove(file), "close", true);
    clear.disabled = busy;
    tile.append(clear);
    return tile;
  }
}
