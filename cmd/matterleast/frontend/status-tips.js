import {element, mediaURL} from "./dom.js";
import {emojiCatalog, unicodeEmoji} from "./emoji-catalog.js";

export const statusLabels = {online:"В сети", away:"Отошёл", offline:"Не в сети", dnd:"Не беспокоить"};
const validUser = id => /^[a-z0-9]{26}$/.test(id);
const maxTimer = 24 * 60 * 60 * 1000;

export function parseStatus(raw, now = Date.now()) {
  if (!raw || typeof raw !== "string" || raw.length > 4096) return null;
  let parsed;
  try { parsed = JSON.parse(raw); }
  catch { return null; }
  const text = typeof parsed?.text === "string" ? parsed.text.trim().slice(0, 256) : "";
  const emoji = typeof parsed?.emoji === "string" ? parsed.emoji.replace(/^:|:$/g, "") : "";
  if ((!text && !emoji) || !/^[a-zA-Z0-9_+-]{0,64}$/.test(emoji)) return null;
  const rawTime = parsed.expires_at;
  const expires = !rawTime || String(rawTime).startsWith("0001-") ? 0 : Date.parse(rawTime);
  if (!Number.isFinite(expires) || (expires && expires <= now)) return null;
  return {text, emoji, expires};
}

function deadline(note) {
  if (!note?.expires) return "";
  return "До " + new Date(note.expires).toLocaleString("ru", {
    weekday:"short", day:"numeric", month:"long", hour:"2-digit", minute:"2-digit",
  });
}

async function resolveEmoji(api, key, name) {
  const values = await emojiCatalog();
  const entry = values.find(([, aliases]) => aliases.split(" ").includes(name));
  if (entry) return {glyph:unicodeEmoji(entry[0])};
  const items = await api.ServerEmojis(key, name, 0);
  const match = items?.find(item => item.name === name);
  return match ? {url:mediaURL("emoji", key, match.id)} : null;
}

export class StatusTips {
  constructor(presence) {
    this.presence = presence;
    this.card = element("div", "status-tip");
    this.card.id = "status-tip";
    this.card.setAttribute("role", "tooltip");
    const find = node => node?.closest?.("[data-status-user]");
    const enter = event => {
      const target = find(event.target);
      if (!target || target === this.target) return;
      this.close();
      this.target = target;
      this.timer = setTimeout(() => this.show(target), 250);
    };
    document.addEventListener("pointerover", enter);
    document.addEventListener("pointerout", event => {
      if (this.target && !this.target.contains(event.relatedTarget)) this.close();
    });
    document.addEventListener("focusin", event => {
      const target = find(event.target) || event.target.querySelector("[data-status-user]");
      if (target && event.target.matches(":focus-visible")) enter({target});
    });
    document.addEventListener("focusout", () => this.close());
    document.addEventListener("pointerdown", () => this.close());
    document.addEventListener("keydown", event => { if (event.key === "Escape") this.close(); });
    document.addEventListener("scroll", () => this.close(), true);
    window.addEventListener("blur", () => this.close());
    window.addEventListener("resize", () => this.close());
  }

  reset() {
    this.close();
    clearTimeout(this.expiry);
    this.notes = new Map();
    this.images = new Map();
    this.states = new Map();
    this.next = Infinity;
  }

  close() {
    clearTimeout(this.timer);
    this.target?.removeAttribute("aria-describedby");
    this.target = null;
    this.card.remove();
  }

  attach(container, id, raw, state) {
    container.querySelector(".status-emoji")?.remove();
    delete container.dataset.statusUser;
    if (!validUser(id)) return;
    if (state) this.states.set(id, state);
    if (id === this.presence.userID) {
      const avatar = document.querySelector("#identity-avatar .avatar");
      if (avatar) avatar.dataset.presence = this.presence.entries.get(id)?.state || "";
    }
    if (!this.notes.has(id) && raw) {
      this.notes.set(id, parseStatus(raw));
      this.schedule(this.notes.get(id));
    }
    container.dataset.statusUser = id;
    const mark = element("span", "status-emoji");
    container.append(mark);
    this.paint(id, mark);
  }

  schedule(note) {
    if (!note?.expires || note.expires >= this.next) return;
    this.next = note.expires;
    clearTimeout(this.expiry);
    this.expiry = setTimeout(() => {
      this.next = Infinity;
      for (const [id, value] of this.notes) {
        if (value?.expires && value.expires <= Date.now()) this.receive(id, "");
        else this.schedule(value);
      }
    }, Math.min(maxTimer, Math.max(0, this.next - Date.now())));
  }

  receive(id, raw) {
    if (!validUser(id)) return;
    const note = parseStatus(raw);
    this.notes.set(id, note);
    this.schedule(note);
    this.update(id);
  }

  update(id) {
    if (!validUser(id)) return;
    const state = this.presence.entries.get(id)?.state || this.states.get(id) || "";
    for (const root of document.querySelectorAll('[data-status-user="' + id + '"]')) {
      if (root.classList.contains("avatar")) root.dataset.presence = state;
      const mark = root.querySelector(".status-emoji");
      if (mark) this.paint(id, mark);
    }
    if (this.target?.dataset.statusUser === id && this.card.isConnected) this.show(this.target);
  }

  paint(id, mark) {
    const note = this.notes.get(id);
    mark.hidden = !note;
    if (!note) {
      mark.replaceChildren();
      mark.removeAttribute("aria-label");
      return;
    }
    mark.setAttribute("role", "img");
    mark.setAttribute("aria-label", [note.text || note.emoji, deadline(note)].filter(Boolean).join(" · "));
    mark.textContent = "💬";
    if (!note.emoji) return;
    if (!this.images.has(note.emoji)) {
      this.images.set(note.emoji, resolveEmoji(this.presence.api, this.presence.key, note.emoji).catch(() => null));
    }
    const notes = this.notes;
    this.images.get(note.emoji).then(image => {
      if (this.notes !== notes || notes.get(id) !== note || !image) return;
      if (image.url) {
        const img = element("img", "inline-emoji");
        img.alt = ":" + note.emoji + ":";
        img.src = image.url;
        img.onerror = () => { mark.textContent = "💬"; };
        mark.replaceChildren(img);
      } else mark.textContent = image.glyph;
    });
  }

  show(target) {
    if (!target.isConnected) return this.close();
    const id = target.dataset.statusUser;
    const note = this.notes.get(id);
    const state = statusLabels[this.presence.entries.get(id)?.state || this.states.get(id)];
    if (!note && !state) return this.close();
    const card = this.card;
    card.replaceChildren();
    if (note) {
      const mark = element("span", "status-symbol");
      this.paint(id, mark);
      card.append(mark, element("strong", "", note.text || ":" + note.emoji + ":"));
      if (note.expires) card.append(element("small", "", deadline(note)));
    }
    if (state) card.append(element("small", "", state));
    (target.closest("dialog") || document.body).append(card);
    target.setAttribute("aria-describedby", card.id);
    const anchor = target.querySelector(".status-emoji:not([hidden])") || target;
    const box = anchor.getBoundingClientRect();
    const center = box.left + box.width / 2;
    const x = Math.max(6, Math.min(innerWidth - card.offsetWidth - 6, center - card.offsetWidth / 2));
    const above = box.top > card.offsetHeight + 14;
    card.classList.toggle("below", !above);
    card.style.setProperty("--pointer", Math.max(10, Math.min(card.offsetWidth - 10, center - x)) + "px");
    card.style.left = x + "px";
    card.style.top = (above ? box.top - card.offsetHeight - 9 : box.bottom + 9) + "px";
  }
}
