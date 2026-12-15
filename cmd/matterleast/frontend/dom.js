const paths = {
  phone: "M5 3h4l2 5-2.5 2a13 13 0 0 0 5.5 5.5l2-2.5 5 2v4a2 2 0 0 1-2 2C10 21 3 14 3 5a2 2 0 0 1 2-2Z",
  bell: "M5 10a7 7 0 1 1 14 0c0 5 2 5 2 7H3c0-2 2-2 2-7Zm5 10q2 3 4 0",
  muted: "M3 3l18 18M9 4a7 7 0 0 1 10 6q0 3 1 4M5 7q1 7-2 10h14m-7 3q2 3 4 0",
  chevron: "m6 9 6 6 6-6",
  chat: "M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.5-3A7.5 7.5 0 1 1 20 11.5ZM9 11.5h7m-7 3h4",
  search: "M21 21l-4.3-4.3M18.5 11a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z",
  compose: "M12 5H5v14h14v-7m-9 2 3.5-.8L21 5.7 18.3 3l-7.5 7.5L10 14Z",
  settings: "M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM10 3h4l.6 2.4 1.8 1 2.4-.7 2 3.5-1.8 1.7v2.2l1.8 1.7-2 3.5-2.4-.7-1.8 1L14 21h-4l-.6-2.4-1.8-1-2.4.7-2-3.5L5 13.1v-2.2L3.2 9.2l2-3.5 2.4.7 1.8-1L10 3Z",
  back: "m14 5-7 7 7 7M7 12h13",
  down: "m6 9 6 6 6-6",
  pin: "m16 3 5 5-3 1-3 4v3h-2l-5-5V9h3l4-3 1-3Zm-5.5 10.5L4 20",
  attach: "m20 11-8.8 8.8a4.5 4.5 0 0 1-6.4-6.4l9.4-9.4a3 3 0 1 1 4.2 4.2l-9.4 9.4a1.5 1.5 0 0 1-2.1-2.1L15 7.4",
  addReaction: "M20.8 10a9 9 0 1 1-7-6.8M8 14a4.5 4.5 0 0 0 8 0m-7-5v1m6-1v1m4-8v6m-3-3h6",
  smile: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 14a4.5 4.5 0 0 0 8 0m-7-5v1m6-1v1",
  send: "m3 4 18 8-18 8 4-8-4-8Zm4 8h14",
  close: "m6 6 12 12M18 6 6 18",
  hash: "M10 3 7 21m10-18-3 18M4 9h16M3 15h16",
  group: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.9M9 4a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Zm8 0a3.5 3.5 0 0 1 0 7",
  lock: "M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5z",
  check: "m5 12 4 4 10-10",
  doubleCheck: "m2.5 12 4 4 10-10m-5 10 10-10",
  format: "m3 18 5-12 5 12M5 14h6m4-3h6m-3 0v7m-3 0h6",
  code: "m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18",
  codeBlock: "M5 4H3v16h2m14-16h2v16h-2M9 10l-2 2 2 2m6-4 2 2-2 2",
  quote: "M9 7H4v6h6v-2m0 2c0 3-2 4-5 4M19 7h-5v6h6v-2m0 2c0 3-2 4-5 4",
  copy: "M8 8h12v12H8zM16 8V4H4v12h4",
  file: "M13 3H5v18h14V9l-6-6Zm0 0v6h6M8 13h8m-8 4h6",
  reply: "m10 5-6 6 6 6m-6-6h10a6 6 0 0 1 6 6v2",
  edit: "m16 4 4 4M4 20l5-1L21 7l-4-4L5 15l-1 5Z",
  crop: "M7 3v14h14M3 7h14v14",
  rotate: "M20 6v5h-5m5 0a8 8 0 1 0-2 7",
  flip: "M12 3v18M9 6l-6 10h6V6Zm6 0 6 10h-6V6Z",
  arrow: "M5 19 19 5m-8 0h8v8",
  square: "M5 5h14v14H5Z",
  circle: "M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z",
  line: "M5 19 19 5",
  undo: "M10 5 4 11l6 6m-6-6h10a6 6 0 0 1 6 6",
  trash: "M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6m4 4v7m4-7v7",
};

export const $ = id => document.getElementById(id);

export function mediaURL(resource, key, id) {
  return "/" + resource + "/" + encodeURIComponent(key) + "/" + encodeURIComponent(id);
}

export function element(tag, cls, value) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (value) node.textContent = value;
  return node;
}

export function fillIcons(root = document) {
  for (const mark of root.querySelectorAll("i[data-icon]:empty")) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const path = document.createElementNS(svg.namespaceURI, "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.65");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    path.setAttribute("d", paths[mark.dataset.icon] || "");
    svg.append(path);
    mark.append(svg);
  }
}

export function icon(name) {
  const mark = element("i");
  mark.dataset.icon = name;
  return mark;
}

export function button(text, cls, action, glyph, iconOnly = false) {
  const control = element("button", cls, iconOnly ? "" : text);
  control.type = "button";
  if (iconOnly) {
    control.setAttribute("aria-label", text);
    control.title = text;
  }
  if (glyph) control.prepend(icon(glyph));
  control.addEventListener("click", action);
  return control;
}

export function avatar(key, name, id, type, seed = "") {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => [...part][0]).join("").toUpperCase();
  const item = element("span", "avatar");
  item.setAttribute("aria-hidden", "true");
  let hash = 0;
  for (const char of (id || seed || name)) hash = (hash * 33 + char.codePointAt(0)) % 360;
  item.style.setProperty("--hue", hash);
  const glyph = {O: "hash", P: "lock", G: "group"}[type];
  if (glyph) item.append(icon(glyph));
  else item.textContent = initials;
  if (key && id) {
    item.dataset.statusUser = id;
    const img = element("img");
    img.alt = "";
    img.loading = "lazy";
    img.addEventListener("error", () => img.remove(), {once: true});
    img.src = mediaURL("avatar", key, id);
    item.append(img);
  }
  return item;
}

const clock = new Intl.DateTimeFormat("ru", {hour: "2-digit", minute: "2-digit"});
const shortDate = new Intl.DateTimeFormat("ru", {day: "numeric", month: "short"});
const dateLabel = new Intl.DateTimeFormat("ru", {day: "numeric", month: "long", year: "numeric"});

export function time(at, compact = false) {
  const date = new Date(at);
  const sameDay = date.toDateString() === new Date().toDateString();
  const node = element("time", "stamp", !compact || sameDay ? clock.format(date) : shortDate.format(date));
  node.dateTime = date.toISOString();
  node.title = dateLabel.format(date) + ", " + clock.format(date);
  return node;
}

export function day(at) {
  const date = new Date(at);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return "Сегодня";
  today.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Вчера";
  return dateLabel.format(date);
}

export function empty(title, detail, glyph = "chat") {
  const box = element("div", "empty");
  box.append(icon(glyph), element("h2", "", title));
  if (detail) box.append(element("p", "", detail));
  fillIcons(box);
  return box;
}

export function errorText(error) {
  return typeof error === "string" ? error : error?.message || "Не удалось выполнить действие";
}

export function personName(user) {
  return [user.first_name, user.last_name].filter(Boolean).join(" ").trim() || user.nickname || user.username;
}
