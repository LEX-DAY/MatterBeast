import {$, button, element, errorText, mediaURL} from "./dom.js";

const pageSize = 60;
const mediaCacheMs = 45000;

export function reusableGrid(request, draft, now) {
  if (!request || request.term || request.failed || !(request.loading || request.seen.size || request.done)) return false;
  return request.kind === "emoji" || (request.draft === draft && now - request.started < mediaCacheMs);
}

export class MediaPicker {
  constructor(api, drafts) {
    this.api = api;
    this.drafts = drafts;
    this.panel = $("media-picker");
    this.query = $("media-search");
    this.scroll = $("media-scroll");
    this.results = $("media-items");
    this.status = $("media-status");
    this.tabs = this.panel.querySelectorAll("[data-media]");
    this.scroll.addEventListener("scroll", () => {
      if (!this.opened) return;
      const {clientHeight, scrollHeight, scrollTop} = this.scroll;
      if (scrollHeight - scrollTop - clientHeight < 120) this.next(this.request);
    });
    new ResizeObserver(() => this.fillViewport()).observe(this.scroll);
    $("close-media").onclick = () => this.close(true);
    for (const control of this.tabs) control.onclick = () => this.select(control.dataset.media);
    this.query.oninput = () => {
      clearTimeout(this.timer);
      this.request = null;
      this.results.inert = true;
      this.timer = setTimeout(() => this.load(), 220);
    };
    $("media-search-form").onsubmit = event => {
      event.preventDefault();
      clearTimeout(this.timer);
      this.load();
    };
  }

  get opened() {
    return !this.panel.inert;
  }

  prepare() {
    if (this.request || this.preparing) return;
    this.preparing = true;
    const warmUp = () => {
      this.preparing = false;
      if (this.opened || this.request || !this.drafts.target().key) return;
      this.reply = false;
      this.query.value = "";
      this.select("emoji");
    };
    if (window.requestIdleCallback) window.requestIdleCallback(warmUp, {timeout: 800});
    else setTimeout(warmUp, 100);
  }

  reset() {
    this.close();
    this.request = null;
    this.results.replaceChildren();
    this.status.textContent = "";
    this.kind = "emoji";
  }

  setVisible(visible) {
    const pane = $("timeline");
    const pinned = pane.scrollHeight - pane.clientHeight - pane.scrollTop < 2;
    this.panel.inert = !visible;
    if (pinned) requestAnimationFrame(() => {
      if (this.opened === visible) pane.scrollTop = pane.scrollHeight;
    });
  }

  toggle(reply, trigger) {
    if (this.opened && this.reply === reply) {
      this.close(true);
      return;
    }
    const draft = this.drafts.draft(reply);
    if (!draft) return;
    this.trigger?.setAttribute("aria-expanded", "false");
    this.reply = reply;
    this.trigger = trigger;
    this.query.value = "";
    this.setVisible(true);
    trigger.setAttribute("aria-expanded", "true");
    if (reusableGrid(this.request, draft, Date.now())) {
      this.results.inert = false;
      this.fillViewport();
    } else {
      this.select(this.kind || "emoji");
    }
    this.query.focus({preventScroll: true});
  }

  close(restoreFocus = false) {
    if (!this.opened) return;
    clearTimeout(this.timer);
    this.setVisible(false);
    this.trigger?.setAttribute("aria-expanded", "false");
    if (restoreFocus) this.trigger?.focus({preventScroll: true});
    this.trigger = null;
  }

  select(kind) {
    clearTimeout(this.timer);
    this.kind = kind;
    for (const tab of this.tabs) tab.setAttribute("aria-pressed", String(tab.dataset.media === kind));
    this.load();
  }

  async local(term) {
    if (!this.catalog) {
      this.catalog = fetch("./emoji-catalog.json").then(response => {
        if (!response.ok) throw new Error("Не удалось открыть каталог эмодзи");
        return response.json();
      }).catch(error => {
        this.catalog = null;
        throw error;
      });
    }
    const catalog = await this.catalog;
    const query = term.toLowerCase().replace(/^:|:$/g, "");
    return query ? catalog.filter(([, names]) => names.includes(query)) : catalog;
  }

  load() {
    // Unicode comes from the embedded catalog. Only server results belong to a draft.
    const draft = this.kind === "emoji" ? null : this.drafts.draft(this.reply);
    if (this.kind !== "emoji" && !draft) return;
    const term = this.query.value.trim();
    this.request = {draft, kind: this.kind, term: this.kind === "custom" ? term.replace(/^:+|:+$/g, "").trim() : term,
      page: 0, seen: new Set(), started: Date.now()};
    this.results.dataset.kind = this.kind;
    this.results.replaceChildren();
    this.scroll.scrollTop = 0;
    this.results.inert = false;
    this.next(this.request);
  }

  fillViewport() {
    const request = this.request;
    if (!this.opened || !request || request.loading || request.done || request.failed) return;
    if (this.scroll.clientHeight > 0 && this.scroll.scrollHeight <= this.scroll.clientHeight + 1) {
      this.next(request);
    }
  }

  async page(request) {
    const {draft, kind, term, page} = request;
    const start = page * pageSize;
    if (kind === "emoji") {
      request.source ??= await this.local(term);
      return request.source.slice(start, start + pageSize).map(([code, names]) => ({
        name: names.split(" ")[0],
        glyph: String.fromCodePoint(...code.split("-").map(point => parseInt(point, 16))),
      }));
    }
    if (kind === "custom") {
      if (!term) return this.api.ServerEmojis(draft.key, term, page);
      request.source ??= await this.api.ServerEmojis(draft.key, term, 0) || [];
      return request.source.slice(start, start + pageSize);
    }
    return this.api.ServerMedia(draft.key, draft.channel, kind, term, page);
  }

  async next(request) {
    if (!request || request.loading || request.done) return;
    const {draft, kind, seen} = request;
    request.loading = true;
    request.failed = false;
    this.status.textContent = "Загружаем…";
    this.results.setAttribute("aria-busy", "true");
    try {
      const items = request.pending || await this.page(request) || [];
      if (this.request !== request || (draft && this.drafts.draft(this.reply) !== draft)) return;
      const tiles = document.createDocumentFragment();
      for (const item of items.slice(0, pageSize)) {
        const id = item.id || item.glyph;
        if (seen.has(id)) continue;
        seen.add(id);
        tiles.append(this.item(draft, kind, item));
      }
      // Some server versions repeat the first file search page.
      request.done = !tiles.childElementCount ||
        (request.pending ? items.length <= pageSize : items.length < pageSize) ||
        (request.source && (request.page + 1) * pageSize >= request.source.length);
      request.pending = items.length > pageSize ? items.slice(pageSize) : null;
      if (!request.pending) request.page++;
      this.results.append(tiles);
      this.status.textContent = seen.size ? "" : {
        emoji: "Эмодзи не найдены",
        custom: "Серверные эмодзи не найдены",
        gif: "GIF не найдены среди доступных файлов",
        sticker: "Стикеры WebP не найдены среди доступных файлов",
      }[kind];
      if (!request.done && this.opened) requestAnimationFrame(() => this.fillViewport());
    } catch (error) {
      request.failed = true;
      if (this.request === request) this.status.textContent = errorText(error);
    } finally {
      request.loading = false;
      if (this.request === request) this.results.removeAttribute("aria-busy");
    }
  }

  item(draft, kind, item) {
    const isEmoji = kind === "emoji" || kind === "custom";
    const label = item.name || (isEmoji ? "Эмодзи" : "Изображение");
    const tile = button(label, "media-tile", () => {
      if (draft && this.drafts.draft(this.reply) !== draft) return;
      if (kind === "emoji") this.drafts.insert(this.reply, item.glyph);
      else if (kind === "custom") this.drafts.insert(this.reply, ":" + item.name + ":");
      else this.drafts.addMedia(this.reply, item);
    }, "", true);
    if (kind === "emoji") tile.append(element("span", "", item.glyph));
    else {
      const img = element("img");
      img.alt = "";
      img.loading = "lazy";
      img.src = mediaURL(isEmoji ? "emoji" : "thumbnail", draft.key, item.id);
      img.onerror = () => img.replaceWith(element("small", "", label));
      tile.append(img);
    }
    return tile;
  }
}
