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
  if (!full && file.width > 0 && file.height > 0) {
    image.width = file.width;
    image.height = file.height;
    image.style.setProperty("--image-ratio", file.width / file.height);
  }
  if (!isGIF(file)) {
    image.src = full ? original : mediaURL("preview", key, file.id);
    image.onerror = () => {
      if (!full && !image.src.endsWith(still)) image.src = still;
      else onError?.();
    };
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

export function fitScale(width, height, availableWidth, availableHeight) {
  return Math.min(1, availableWidth / width, availableHeight / height);
}

export class ImageViewer {
  constructor() {
    this.dialog = $("image-viewer");
    const pane = $("viewer-preview");
    pane.onwheel = event => {
      if (!this.zoom || !event.deltaY) return;
      event.preventDefault();
      this.zoom(event.deltaY < 0 ? 1.2 : 1 / 1.2, event);
    };
    pane.onpointerdown = event => {
      if (event.button !== 0 || !pane.classList.contains("zoomed")) return;
      pane.setPointerCapture(event.pointerId);
      const left = event.clientX + pane.scrollLeft, top = event.clientY + pane.scrollTop;
      pane.onpointermove = move => pane.scrollTo(left - move.clientX, top - move.clientY);
    };
    pane.onlostpointercapture = () => { pane.onpointermove = null; };
    window.addEventListener("resize", () => this.zoom?.(0));
    this.dialog.addEventListener("close", () => {
      if (this.dialog.open) return;
      this.zoom = null;
      $("viewer-preview").replaceChildren();
      $("viewer-actions").replaceChildren();
    });
  }

  open(key, file, download) {
    const preview = $("viewer-preview");
    const actions = $("viewer-actions");
    const status = $("viewer-status");
    this.zoom = null;
    preview.classList.remove("zoomed");
    $("viewer-title").textContent = "Изображение";
    status.textContent = "Загружаем изображение…";
    const {image, toggle} = postImage(key, file, true, () => {
      image.hidden = true;
      if (toggle) toggle.hidden = true;
      status.textContent = "Не удалось показать изображение";
    });
    image.draggable = false;
    const reset = button("100%", "link-button", () => this.zoom?.(0));
    reset.title = "По размеру окна";
    image.addEventListener("load", () => {
      if (!image.isConnected) return;
      status.textContent = "";
      let scale = 1;
      this.zoom = (factor, point) => {
        const bounds = image.getBoundingClientRect();
        const x = point?.clientX ?? bounds.left + bounds.width / 2;
        const y = point?.clientY ?? bounds.top + bounds.height / 2;
        const unit = parseFloat(getComputedStyle(document.documentElement).fontSize);
        const fit = fitScale(image.naturalWidth, image.naturalHeight, innerWidth - 3 * unit, innerHeight - 11 * unit);
        scale = factor ? Math.min(8, Math.max(fit, scale * factor)) : fit;
        image.style.width = Math.round(image.naturalWidth * scale) + "px";
        image.style.height = Math.round(image.naturalHeight * scale) + "px";
        preview.classList.toggle("zoomed", scale > fit);
        reset.textContent = Math.round(scale * 100) + "%";
        const next = image.getBoundingClientRect();
        if (factor && bounds.width && bounds.height) {
          preview.scrollBy(next.left + (x - bounds.left) * next.width / bounds.width - x,
            next.top + (y - bounds.top) * next.height / bounds.height - y);
        } else preview.scrollTo(0, 0);
      };
      this.zoom(0);
    });
    preview.replaceChildren(image);
    actions.replaceChildren();
    if (toggle) actions.append(toggle);
    actions.append(button("−", "secondary", () => this.zoom?.(1 / 1.2)), reset,
      button("+", "secondary", () => this.zoom?.(1.2)), button("Сохранить", "secondary", download));
    if (!this.dialog.open) this.dialog.showModal();
  }

  close() {
    if (this.dialog.open) this.dialog.close();
  }
}
