import {$, errorText} from "./dom.js";
import {maxUploadBytes} from "./clipboard.js";
import {adjustCrop, cropHandle, rotateCrop, rotatePoint} from "./image-geometry.js";
import {annotationEnd, drawAnnotation} from "./image-annotations.js";

const maxPreviewEdge = 1800;
const maxPixels = 32_000_000;
const historyLimit = 32;

const directions = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
const cursors = {n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize",
  nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize", move: "move", new: "crosshair"};

export class ImageEditor {
  constructor() {
    this.dialog = $("image-editor");
    this.stage = $("editor-stage");
    this.canvas = $("editor-canvas");
    this.apply = $("editor-apply");
    this.controls = $("editor-controls");
    this.status = $("editor-status");
    this.undoButton = $("editor-undo");
    this.color = $("editor-color");
    this.palette = $("editor-palette");
    this.tools = this.controls.querySelectorAll("[data-editor-tool]");
    this.swatches = this.palette.querySelectorAll("[data-editor-color]");
    this.dialog.addEventListener("close", () => { if (!this.dialog.open) this.clear(); });
    for (const control of this.tools) {
      control.onclick = () => this.setTool(control.dataset.editorTool);
    }
    for (const swatch of this.swatches) {
      swatch.style.setProperty("--swatch", swatch.dataset.editorColor);
      swatch.onclick = () => {
        this.color.value = swatch.dataset.editorColor;
        this.updateColor();
      };
    }
    this.color.oninput = () => this.updateColor();
    $("editor-rotate").onclick = () => this.rotate();
    $("editor-flip").onclick = () => this.flip();
    this.undoButton.onclick = () => this.undo();
    this.apply.onclick = () => this.export();
    this.canvas.onpointerdown = event => this.startGesture(event);
    this.canvas.onpointermove = event => this.moveGesture(event);
    this.canvas.onpointerup = event => this.endGesture(event);
    this.canvas.onpointercancel = event => this.cancelGesture(event);
    this.canvas.onlostpointercapture = event => this.cancelGesture(event);
    this.canvas.onkeydown = event => this.keydown(event);
    new ResizeObserver(() => this.render()).observe(this.stage);
  }

  close() {
    if (this.dialog.open) this.dialog.close();
    this.clear();
  }

  clear() {
    this.request = null;
    this.image = null;
    this.onApply = null;
    this.gesture = null;
    this.history = [];
    this.annotations = [];
    this.canvas.hidden = true;
    this.canvas.width = 0;
    this.canvas.height = 0;
  }

  async open(source, apply) {
    this.clear();
    const request = this.request = Symbol();
    this.onApply = apply;
    this.apply.disabled = true;
    this.controls.hidden = true;
    this.palette.hidden = true;
    this.status.textContent = "Открываем изображение…";
    if (!this.dialog.open) this.dialog.showModal();
    try {
      const blob = await source();
      if (!this.dialog.open || this.request !== request) return;
      const url = URL.createObjectURL(blob);
      const image = new Image();
      try {
        image.src = url;
        await image.decode();
      } finally {
        URL.revokeObjectURL(url);
      }
      if (!this.dialog.open || this.request !== request) return;
      if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > maxPixels) {
        throw new Error("Редактор поддерживает изображения до 32 мегапикселей");
      }
      this.image = image;
      this.turns = 0;
      this.mirrored = false;
      this.crop = {x: 0, y: 0, ...this.bounds()};
      this.canvas.hidden = false;
      this.controls.hidden = false;
      this.apply.disabled = false;
      this.status.textContent = "";
      this.setTool("crop");
      this.updateUndo();
    } catch (error) {
      if (this.dialog.open && this.request === request) this.status.textContent = errorText(error);
    }
  }

  bounds() {
    const {naturalWidth, naturalHeight} = this.image;
    return this.turns % 2 ? {width: naturalHeight, height: naturalWidth} :
      {width: naturalWidth, height: naturalHeight};
  }

  setTool(tool) {
    this.tool = tool;
    for (const control of this.tools) {
      control.setAttribute("aria-pressed", String(control.dataset.editorTool === tool));
    }
    this.palette.hidden = tool === "crop";
    if (tool === "crop") {
      this.canvas.setAttribute("aria-label", "Область обрезки");
      this.canvas.setAttribute("aria-describedby", "editor-help");
    } else {
      this.canvas.setAttribute("aria-label", "Изображение для рисования");
      this.canvas.removeAttribute("aria-describedby");
      this.updateColor();
    }
    this.canvas.style.cursor = "crosshair";
    this.render();
  }

  updateColor() {
    this.color.parentElement.style.setProperty("--color", this.color.value);
    for (const swatch of this.swatches) {
      swatch.setAttribute("aria-pressed", String(swatch.dataset.editorColor === this.color.value));
    }
  }

  snapshot() {
    return {crop: this.crop, turns: this.turns, mirrored: this.mirrored, annotations: this.annotations};
  }

  remember(state = this.snapshot()) {
    this.history.push(state);
    if (this.history.length > historyLimit) this.history.shift();
    this.updateUndo();
  }

  updateUndo() {
    this.undoButton.disabled = !this.history.length;
  }

  undo() {
    if (!this.history.length || this.apply.disabled || this.gesture) return;
    Object.assign(this, this.history.pop());
    this.updateUndo();
    this.render();
  }

  transformAnnotations(transform) {
    this.annotations = this.annotations.map(item => ({...item, points: item.points.map(transform)}));
  }

  rotate() {
    if (!this.image || this.apply.disabled || this.gesture) return;
    this.remember();
    const bounds = this.bounds();
    this.crop = rotateCrop(this.crop, bounds);
    this.transformAnnotations(point => rotatePoint(point, bounds));
    this.turns = (this.turns + (this.mirrored ? 3 : 1)) % 4;
    this.render();
  }

  flip() {
    if (!this.image || this.apply.disabled || this.gesture) return;
    this.remember();
    const {width} = this.bounds();
    this.crop = {...this.crop, x: width - this.crop.x - this.crop.width};
    this.transformAnnotations(point => ({x: width - point.x, y: point.y}));
    this.mirrored = !this.mirrored;
    this.render();
  }

  point(event, bounds, box) {
    const pixel = (offset, viewport, length) => Math.round(Math.min(length, Math.max(0, offset * length / viewport)));
    return {x: pixel(event.clientX - box.left, box.width, bounds.width),
      y: pixel(event.clientY - box.top, box.height, bounds.height)};
  }

  startGesture(event) {
    if (event.button !== 0 || !this.image || this.apply.disabled || this.gesture) return;
    const bounds = this.bounds();
    const box = this.canvas.getBoundingClientRect();
    const point = this.point(event, bounds, box);
    this.canvas.focus({preventScroll: true});
    this.canvas.setPointerCapture(event.pointerId);
    const gesture = {id: event.pointerId, point, previous: this.snapshot()};
    if (this.tool === "crop") {
      gesture.handle = cropHandle(point, this.crop, bounds, 10 * bounds.width / box.width);
    } else {
      gesture.annotation = {
        tool: this.tool, color: this.color.value, width: Math.max(1, Math.min(bounds.width, bounds.height) / 130),
        points: [point],
      };
    }
    this.gesture = gesture;
    this.render();
  }

  moveGesture(event) {
    if (!this.image) return;
    const bounds = this.bounds();
    const box = this.canvas.getBoundingClientRect();
    const point = this.point(event, bounds, box);
    const gesture = this.gesture;
    if (!gesture) {
      if (this.tool === "crop") {
        const handle = cropHandle(point, this.crop, bounds, 10 * bounds.width / box.width);
        this.canvas.style.cursor = cursors[handle];
      }
      return;
    }
    if (gesture.id !== event.pointerId) return;
    const annotation = gesture.annotation;
    if (annotation?.tool === "pencil") {
      const last = annotation.points.at(-1);
      if (last.x === point.x && last.y === point.y) return;
      annotation.points.push(point);
    } else if (annotation) {
      const end = annotationEnd(annotation.tool, gesture.point, point);
      annotation.points.length = 1;
      if (end.x !== gesture.point.x || end.y !== gesture.point.y) annotation.points.push(end);
    } else {
      if (!gesture.moved && point.x === gesture.point.x && point.y === gesture.point.y) return;
      gesture.moved = true;
      this.crop = adjustCrop(gesture.previous.crop, bounds, gesture.handle, gesture.point, point);
    }
    this.render();
  }

  endGesture(event) {
    if (this.gesture?.id !== event.pointerId) return;
    this.moveGesture(event);
    const {annotation, previous, moved} = this.gesture;
    this.gesture = null;
    if (moved) this.remember(previous);
    if (annotation && (annotation.tool === "pencil" || annotation.points.length > 1)) {
      this.remember(previous);
      this.annotations = [...this.annotations, annotation];
    }
    this.render();
  }

  cancelGesture(event) {
    if (this.gesture?.id !== event.pointerId) return;
    Object.assign(this, this.gesture.previous);
    this.gesture = null;
    this.render();
  }

  keydown(event) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      this.undo();
      return;
    }
    if (!this.image || this.apply.disabled || this.gesture || this.tool !== "crop" || !directions[event.key]) return;
    event.preventDefault();
    const bounds = this.bounds();
    const step = Math.max(1, Math.round(Math.min(bounds.width, bounds.height) / 80));
    const [dx, dy] = directions[event.key];
    this.remember();
    this.crop = adjustCrop(this.crop, bounds, event.shiftKey ? (dx ? "e" : "s") : "move",
      {x: 0, y: 0}, {x: dx * step, y: dy * step});
    this.render();
  }

  draw(canvas, scale, x = 0, y = 0, activeAnnotation) {
    const context = canvas.getContext("2d");
    const {width, height} = this.bounds();
    const {naturalWidth, naturalHeight} = this.image;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.save();
    context.setTransform(scale, 0, 0, scale, -x * scale, -y * scale);
    context.save();
    context.translate(width / 2, height / 2);
    if (this.mirrored) context.scale(-1, 1);
    context.rotate(this.turns * Math.PI / 2);
    context.drawImage(this.image, -naturalWidth / 2, -naturalHeight / 2);
    context.restore();
    for (const item of this.annotations) drawAnnotation(context, item);
    if (activeAnnotation) drawAnnotation(context, activeAnnotation);
    context.restore();
    return context;
  }

  render() {
    if (!this.image || !this.stage.clientWidth || !this.stage.clientHeight) return;
    const {width, height} = this.bounds();
    const scale = Math.min(this.stage.clientWidth / width, this.stage.clientHeight / height,
      maxPreviewEdge / Math.max(width, height), 3);
    const previewWidth = Math.max(1, Math.floor(width * scale));
    const previewHeight = Math.max(1, Math.floor(height * scale));
    if (this.canvas.width !== previewWidth) this.canvas.width = previewWidth;
    if (this.canvas.height !== previewHeight) this.canvas.height = previewHeight;
    const context = this.draw(this.canvas, scale, 0, 0, this.gesture?.annotation);
    this.drawCrop(context, scale);
  }

  drawCrop(context, scale) {
    const crop = this.crop;
    const x = crop.x * scale;
    const y = crop.y * scale;
    const w = Math.min(crop.width * scale, this.canvas.width - x);
    const h = Math.min(crop.height * scale, this.canvas.height - y);
    context.beginPath();
    context.rect(0, 0, this.canvas.width, this.canvas.height);
    context.rect(x, y, w, h);
    context.fillStyle = "rgb(0 0 0 / 65%)";
    context.fill("evenodd");
    if (this.tool !== "crop") return;
    const length = Math.min(20, w / 3, h / 3);
    context.strokeStyle = "#ececec";
    context.lineWidth = 1;
    context.strokeRect(x + .5, y + .5, Math.max(0, w - 1), Math.max(0, h - 1));
    context.lineWidth = 3;
    context.beginPath();
    for (const [a, b, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
      context.moveTo(a + sx * length, b + sy * 1.5);
      context.lineTo(a + sx * 1.5, b + sy * 1.5);
      context.lineTo(a + sx * 1.5, b + sy * length);
    }
    context.stroke();
  }

  export() {
    if (!this.image || this.apply.disabled) return;
    this.apply.disabled = true;
    const request = this.request;
    const output = document.createElement("canvas");
    const {x, y, width, height} = this.crop;
    output.width = width;
    output.height = height;
    try {
      this.draw(output, 1, x, y);
      output.toBlob(blob => {
        if (!this.dialog.open || this.request !== request) return;
        if (!blob || blob.size > maxUploadBytes) {
          this.status.textContent = "Уменьшите область обрезки, чтобы получить PNG до 50 МБ";
          this.apply.disabled = false;
          return;
        }
        this.onApply(blob);
        this.close();
      }, "image/png");
    } catch (error) {
      this.status.textContent = errorText(error);
      this.apply.disabled = false;
    }
  }
}
