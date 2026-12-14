import {$, button, element, mediaURL} from "./dom.js";

export function isGIF(file) {
  return (file.mime_type || file.blob?.type) === "image/gif" || /\.gif$/i.test(file.name);
}

export function isImage(file) {
  return /^image\/(png|jpeg|gif|webp)$/.test(file.mime_type || file.blob?.type || "") ||
    /\.(png|jpe?g|gif|webp)$/i.test(file.name);
}

export function postImage(key, file, full = false, onError) {
  const image = element("img", full ? "viewer-image" : "file-preview");
  image.alt = file.name;
  image.loading = full ? "eager" : "lazy";
  const original = mediaURL("image", key, file.id);
  const still = mediaURL("thumbnail", key, file.id);
  if (!isGIF(file)) {
    image.src = full ? original : still;
    image.onerror = onError;
    return {image};
  }
  let playing = true;
  const toggle = button("", "file-chip", () => {
    playing = !playing;
    render();
  });
  function render() {
    image.src = playing ? original : still;
    toggle.textContent = playing ? "Остановить GIF" : "Воспроизвести GIF";
  }
  image.onerror = () => {
    if (playing) {
      playing = false;
      render();
    } else {
      onError?.();
    }
  };
  render();
  return {image, toggle};
}

export class ImageViewer {
  constructor() {
    this.dialog = $("image-viewer");
    this.dialog.addEventListener("close", () => {
      $("viewer-preview").replaceChildren();
      $("viewer-actions").replaceChildren();
    });
  }

  open(key, file, download) {
    const preview = $("viewer-preview");
    const actions = $("viewer-actions");
    const status = $("viewer-status");
    $("viewer-title").textContent = file.name || "Изображение";
    status.textContent = "Загружаем изображение…";
    const {image, toggle} = postImage(key, file, true, () => {
      image.hidden = true;
      if (toggle) toggle.hidden = true;
      status.textContent = "Не удалось показать изображение";
    });
    image.addEventListener("load", () => { status.textContent = ""; });
    preview.replaceChildren(image);
    actions.replaceChildren();
    if (toggle) actions.append(toggle);
    actions.append(button("Сохранить файл", "secondary", download));
    if (!this.dialog.open) this.dialog.showModal();
  }

  close() {
    if (this.dialog.open) this.dialog.close();
  }
}
