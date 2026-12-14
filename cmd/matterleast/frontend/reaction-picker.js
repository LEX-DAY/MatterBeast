import {$, button, element, errorText, mediaURL} from "./dom.js";
import {emojiPage, emojiIndex, pageSize} from "./emoji-catalog.js";

const maxQuick = 8;
const defaults = [
  {name:"+1", glyph:"👍"}, {name:"heart", glyph:"❤️"}, {name:"joy", glyph:"😂"},
  {name:"tada", glyph:"🎉"}, {name:"eyes", glyph:"👀"}, {name:"pray", glyph:"🙏"},
];

export function quickList(data) {
  if (!Array.isArray(data)) return [...defaults];
  const result = [];
  for (const item of data) {
    const {name, glyph, id} = item || {};
    if (typeof name !== "string" || !/^[a-zA-Z0-9_+-]{1,64}$/.test(name) ||
        result.some(entry => entry.name === name)) continue;
    if (typeof id === "string" && /^[a-z0-9]{26}$/.test(id)) result.push({name, id});
    else if (typeof glyph === "string" && glyph && glyph.length <= 32) result.push({name, glyph});
    if (result.length === maxQuick) break;
  }
  return result;
}

export function reactionSymbol(key, item) {
  const {name, glyph, id} = item;
  if (glyph) return glyph;
  if (id) {
    const img = element("img", "inline-emoji");
    img.alt = ":" + name + ":";
    img.loading = "lazy";
    img.src = mediaURL("emoji", key, id);
    img.onerror = () => img.replaceWith(element("small", "", img.alt));
    return img;
  }
  const fallback = element("span", "", ":" + name + ":");
  emojiIndex().then(index => {
    if (index.has(name)) fallback.textContent = index.get(name);
  }).catch(() => { fallback.title = "Не удалось открыть каталог эмодзи"; });
  return fallback;
}

export class ReactionPicker {
  constructor(api, notify) {
    this.api = api;
    this.notify = notify;
    this.dialog = $("reaction-picker");
    this.grid = $("reaction-results");
    this.query = $("reaction-query");
    this.status = $("reaction-state");
    this.scroll = $("reaction-scroll");
    this.tabs = this.dialog.querySelectorAll("[data-emoji-kind]");
    for (const tab of this.tabs) tab.onclick = () => this.load(tab.dataset.emojiKind);
    this.dialog.onclose = () => {
      if (!this.dialog.open) {
        this.request = this.choose = null;
        clearTimeout(this.timer);
        this.grid.replaceChildren();
        $("reaction-order").replaceChildren();
      }
    };
    this.query.oninput = () => {
      clearTimeout(this.timer);
      this.request = null;
      this.grid.inert = true;
      this.timer = setTimeout(() => this.load(this.kind), 200);
    };
    this.scroll.onscroll = () => {
      if (this.scroll.scrollHeight - this.scroll.scrollTop - this.scroll.clientHeight < 90) this.next();
    };
    $("quick-settings").onclick = () => this.open();
    $("edit-reactions").onclick = () => this.editing ? this.save() : this.edit();
    $("reset-quick").onclick = () => {
      this.draft = [...defaults];
      this.select(-1);
    };
    $("move-left").onclick = () => this.move(-1);
    $("move-right").onclick = () => this.move(1);
    $("remove-quick").onclick = () => {
      this.draft.splice(this.selected, 1);
      this.select(-1);
    };
  }

  reset(key, user, server) {
    this.close();
    this.key = key;
    this.storage = "matterbeast.quick-reactions.v1." + server + "." + user;
    this.quick = [...defaults];
    if (!key) return;
    try {
      this.quick = quickList(JSON.parse(localStorage.getItem(this.storage)));
    } catch {
      this.notify("Не удалось прочитать быстрые реакции. Восстановлены стандартные.");
    }
  }

  close() {
    this.request = null;
    clearTimeout(this.timer);
    this.dialog.close();
  }

  open(choose, active = []) {
    this.choose = choose;
    this.active = new Set(active);
    this.query.value = "";
    this.editing = false;
    $("reaction-edit").hidden = true;
    $("reaction-title").textContent = "Добавить реакцию";
    $("edit-reactions").textContent = "Изменить";
    if (!choose) this.edit();
    this.dialog.showModal();
    this.load("emoji");
    this.query.focus();
  }

  edit() {
    this.editing = true;
    this.draft = [...this.quick];
    $("reaction-title").textContent = "Быстрые реакции";
    $("edit-reactions").textContent = "Готово";
    $("reaction-edit").hidden = false;
    this.select(-1);
  }

  save() {
    const quick = quickList(this.draft);
    try {
      localStorage.setItem(this.storage, JSON.stringify(quick));
    } catch {
      this.status.textContent = "Не удалось сохранить список реакций";
      return;
    }
    this.quick = quick;
    this.close();
  }

  move(delta) {
    const to = this.selected + delta;
    if (this.selected < 0 || to < 0 || to >= this.draft.length) return;
    this.draft.splice(to, 0, ...this.draft.splice(this.selected, 1));
    this.select(to);
  }

  select(index) {
    this.selected = index;
    const row = $("reaction-order");
    row.replaceChildren();
    this.draft.forEach((item, i) => {
      const tile = button(item.name, "media-tile", () => this.select(i === this.selected ? -1 : i), "", true);
      tile.setAttribute("aria-pressed", String(i === index));
      tile.append(reactionSymbol(this.key, item));
      row.append(tile);
    });
    if (this.draft.length < maxQuick) row.append(button("Добавить", "media-tile empty-slot", () => this.select(-1), "", true));
    $("move-left").disabled = index <= 0;
    $("move-right").disabled = index < 0 || index === this.draft.length - 1;
    $("remove-quick").disabled = index < 0;
    for (const tile of this.grid.children) this.mark(tile);
    this.status.textContent = this.hint();
  }

  hint() {
    if (!this.editing) return "";
    if (this.selected >= 0) return "Выберите эмодзи для замены";
    return this.draft.length < maxQuick ? "Выберите эмодзи для добавления" : "Выберите реакцию в верхнем ряду для замены";
  }

  mark(tile) {
    const name = tile.dataset.name;
    const active = this.editing ? this.draft.some(item => item.name === name) : this.active.has(name);
    tile.setAttribute("aria-pressed", String(active));
    tile.title = !this.editing && active ? "Снять реакцию :" + name + ":" : ":" + name + ":";
  }

  pick(item) {
    if (!this.editing) {
      this.choose(item.name, !this.active.has(item.name));
      this.close();
      return;
    }
    const existing = this.draft.findIndex(entry => entry.name === item.name);
    if (existing >= 0) return this.select(existing);
    if (this.selected >= 0) this.draft[this.selected] = item;
    else if (this.draft.length < maxQuick) this.draft.push(item);
    this.select(-1);
  }

  load(kind) {
    clearTimeout(this.timer);
    this.kind = kind;
    for (const tab of this.tabs) tab.setAttribute("aria-pressed", String(tab.dataset.emojiKind === kind));
    this.request = {kind, term:this.query.value.trim().replace(/^:+|:+$/g, ""), page:0, seen:new Set()};
    this.grid.dataset.kind = kind;
    this.grid.inert = false;
    this.grid.replaceChildren();
    this.scroll.scrollTop = 0;
    this.next();
  }

  async next() {
    const request = this.request;
    if (!request || request.loading || request.done) return;
    request.loading = true;
    this.status.textContent = "Загружаем…";
    try {
      const items = await emojiPage(this.api, this.key, request) || [];
      if (request !== this.request) return;
      const before = request.seen.size;
      for (const item of items) {
        if (request.seen.has(item.name)) continue;
        request.seen.add(item.name);
        const tile = button(item.name, "media-tile", () => this.pick(item), "", true);
        tile.dataset.name = item.name;
        tile.append(reactionSymbol(this.key, item));
        this.mark(tile);
        this.grid.append(tile);
      }
      request.page++;
      request.done = items.length < pageSize || before === request.seen.size;
      this.status.textContent = request.seen.size ? this.hint() : "Эмодзи не найдены";
      if (!request.done && this.scroll.scrollHeight <= this.scroll.clientHeight) requestAnimationFrame(() => this.next());
    } catch (error) {
      if (request !== this.request) return;
      this.status.textContent = errorText(error);
      this.status.append(button("Повторить", "link-button", () => this.next()));
    } finally { request.loading = false; }
  }
}
