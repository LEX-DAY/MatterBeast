import {$} from "./dom.js";

const labels = new Map([
  ["online", "В сети"], ["away", "Отошёл"], ["dnd", "Не беспокоить"], ["offline", "Не в сети"],
]);
const ttl = 30000;

export class Presence {
  constructor(api, changed) {
    this.api = api;
    this.changed = changed;
    this.reset("");
  }

  reset(key, userID) {
    this.userID = userID;
    clearTimeout(this.timer);
    this.key = key;
    this.entries = new Map();
    this.watched = [];
    this.loading = false;
  }

  watch(ids) {
    this.watched = [...new Set([this.userID, ...ids].filter(Boolean))];
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.refresh(), 180);
  }

  update(id, state) {
    const previous = this.entries.get(id)?.state;
    this.entries.set(id, {state, at: Date.now()});
    if (previous !== state) this.changed(id);
  }

  receive(id, state) {
    if (this.entries.has(id) || this.watched.includes(id)) this.update(id, state);
  }

  async refresh(force = false) {
    const {key, entries} = this;
    if (!key || this.loading) return;
    const now = Date.now();
    const ids = this.watched.filter(id => force || now - (entries.get(id)?.at || 0) >= ttl);
    if (!ids.length) return;
    this.loading = true;
    try {
      for (let offset = 0; offset < ids.length && entries === this.entries; offset += 100) {
        const batch = ids.slice(offset, offset + 100);
        const before = batch.map(id => entries.get(id));
        const result = await this.api.UserStatuses(key, batch).catch(() => null);
        if (entries !== this.entries) return;
        batch.forEach((id, index) => {
          if (before[index] === entries.get(id)) this.update(id, result?.[id] || "");
        });
      }
    } finally {
      if (entries === this.entries) {
        this.loading = false;
        if (this.watched.some(id => !entries.has(id))) this.refresh();
      }
    }
  }

  paint(id, avatar, label) {
    if (!avatar || !label) return;
    const state = this.entries.get(id)?.state || "";
    avatar.dataset.presence = state;
    label.textContent = labels.get(state) || "";
    label.hidden = !state;
    avatar.title = label.textContent;
  }

  header(chat) {
    this.paint(chat?.peer, $("chat-avatar").firstElementChild, $("chat-presence"));
  }
}
