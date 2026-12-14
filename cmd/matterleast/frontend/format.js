import {$, button, element, fillIcons} from "./dom.js";

const formats = [
  ["bold", "Жирный", "B"],
  ["italic", "Курсив", "I"],
  ["strike", "Зачёркнутый", "S"],
  ["inline", "Код в строке", "", "code"],
  ["block", "Блок кода", "", "codeBlock"],
  ["quote", "Цитата", "", "quote"],
];

export function formattedSelection(type, value, start, end) {
  const selected = value.slice(start, end);
  const prefix = start && value[start - 1] !== "\n" ? "\n\n" : "";
  const suffix = end < value.length && value[end] !== "\n" ? "\n\n" : "";
  const ticks = Math.max(0, ...(selected.match(/`+/g) || []).map(run => run.length));
  if (type === "block" || (type === "inline" && selected.includes("\n"))) {
    const fence = "`".repeat(Math.max(3, ticks + 1));
    return {before: prefix + fence + "\n", selected, after: (selected.endsWith("\n") ? "" : "\n") + fence + suffix};
  }
  if (type === "quote") return {before: prefix + "> ", selected: selected.replace(/\n(?!$)/g, "\n> "), after: suffix};
  if (type === "inline") {
    const fence = "`".repeat(ticks + 1);
    const space = /^(?:[ `])|(?:[ `])$/.test(selected) && /\S/.test(selected) ? " " : "";
    return {before: fence + space, selected, after: space + fence};
  }
  const marker = {bold: "**", italic: "*", strike: "~~"}[type];
  return {before: marker, selected, after: marker};
}

export function insideCodeFence(value, cursor) {
  const lines = value.slice(0, cursor).split("\n");
  let fence = "";
  for (const [index, line] of lines.entries()) {
    const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (!match) continue;
    const [, marker, tail] = match;
    if (!fence) {
      if (marker[0] !== "`" || !tail.includes("`")) fence = marker;
    } else if (marker[0] === fence[0] && marker.length >= fence.length && !tail.trim()) {
      if (index === lines.length - 1) return true;
      fence = "";
    }
  }
  return Boolean(fence);
}

export function bindFormat(input, toggle) {
  const tools = $(input.id + "-format");
  tools.setAttribute("role", "group");
  tools.setAttribute("aria-label", "Форматирование сообщения");
  for (const [type, name, text, glyph] of formats) {
    const control = button(name, "format-action " + type, () => {
      if (input.readOnly) return;
      const {value, selectionStart: start, selectionEnd: end} = input;
      const {before, selected, after} = formattedSelection(type, value, start, end);
      const replacement = before + selected + after;
      input.focus();
      if (value.length - (end - start) + replacement.length > input.maxLength) return;
      input.setRangeText(replacement, start, end);
      const selection = start + before.length;
      input.setSelectionRange(selection, selection + selected.length);
      input.dispatchEvent(new Event("input", {bubbles: true}));
    }, glyph, true);
    if (text) control.append(element("span", "", text));
    control.addEventListener("pointerdown", event => event.preventDefault());
    tools.append(control);
  }
  if (toggle) toggle.onclick = () => {
    tools.hidden = !tools.hidden;
    toggle.setAttribute("aria-expanded", String(!tools.hidden));
  };
  fillIcons(tools);
  return tools;
}
