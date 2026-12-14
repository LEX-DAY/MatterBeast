function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function rotatePoint(point, bounds) {
  return {x: bounds.height - point.y, y: point.x};
}

export function rotateCrop(crop, bounds) {
  return {x: bounds.height - crop.y - crop.height, y: crop.x, width: crop.height, height: crop.width};
}

export function cropHandle(point, crop, bounds, tolerance) {
  const {x, y, width, height} = crop;
  const right = x + width;
  const bottom = y + height;
  if (point.x < x - tolerance || point.x > right + tolerance ||
      point.y < y - tolerance || point.y > bottom + tolerance) return "new";
  const horizontal = Math.min(point.x - x, right - point.x) <= tolerance ?
    (point.x < x + width / 2 ? "w" : "e") : "";
  const vertical = Math.min(point.y - y, bottom - point.y) <= tolerance ?
    (point.y < y + height / 2 ? "n" : "s") : "";
  if (vertical || horizontal) return vertical + horizontal;
  return width === bounds.width && height === bounds.height ? "new" : "move";
}

export function adjustCrop(crop, bounds, handle, from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (handle === "move") {
    return {...crop, x: clamp(crop.x + dx, 0, bounds.width - crop.width),
      y: clamp(crop.y + dy, 0, bounds.height - crop.height)};
  }
  if (handle === "new") {
    const x = Math.min(from.x, to.x, bounds.width - 1);
    const y = Math.min(from.y, to.y, bounds.height - 1);
    return {x, y, width: Math.max(1, Math.abs(dx)), height: Math.max(1, Math.abs(dy))};
  }
  let {x, y} = crop;
  let right = x + crop.width;
  let bottom = y + crop.height;
  if (handle.includes("w")) x = clamp(x + dx, 0, right - 1);
  if (handle.includes("e")) right = clamp(right + dx, x + 1, bounds.width);
  if (handle.includes("n")) y = clamp(y + dy, 0, bottom - 1);
  if (handle.includes("s")) bottom = clamp(bottom + dy, y + 1, bounds.height);
  return {x, y, width: right - x, height: bottom - y};
}
