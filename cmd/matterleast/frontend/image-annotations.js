export function annotationEnd(tool, start, point) {
  if (tool !== "square" && tool !== "circle") return point;
  const dx = point.x - start.x;
  const dy = point.y - start.y;
  const side = Math.min(Math.abs(dx), Math.abs(dy));
  return {x: start.x + Math.sign(dx) * side, y: start.y + Math.sign(dy) * side};
}

export function drawAnnotation(context, annotation) {
  const {tool, points, width, color} = annotation;
  const start = points[0];
  context.strokeStyle = context.fillStyle = color;
  context.lineWidth = width;
  context.lineCap = context.lineJoin = "round";
  context.beginPath();

  if (tool === "pencil") {
    if (points.length === 1) {
      context.arc(start.x, start.y, width / 2, 0, Math.PI * 2);
      context.fill();
      return;
    }
    context.moveTo(start.x, start.y);
    for (let index = 1; index < points.length; index++) {
      const {x, y} = points[index];
      context.lineTo(x, y);
    }
  } else {
    if (points.length < 2) return;
    const end = points[1];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    if (tool === "square") {
      context.rect(Math.min(start.x, end.x), Math.min(start.y, end.y), Math.abs(dx), Math.abs(dy));
    } else if (tool === "circle") {
      context.arc(start.x + dx / 2, start.y + dy / 2, Math.abs(dx) / 2, 0, Math.PI * 2);
    } else {
      context.moveTo(start.x, start.y);
      context.lineTo(end.x, end.y);
      if (tool === "arrow") {
        const angle = Math.atan2(dy, dx);
        const head = Math.min(Math.hypot(dx, dy) * .35, width * 5);
        const spread = Math.PI / 6;
        context.moveTo(end.x - head * Math.cos(angle - spread), end.y - head * Math.sin(angle - spread));
        context.lineTo(end.x, end.y);
        context.lineTo(end.x - head * Math.cos(angle + spread), end.y - head * Math.sin(angle + spread));
      }
    }
  }
  context.stroke();
}
