import {$, avatar, button, element, errorText, fillIcons, icon, time} from "./dom.js";

const previewConcurrency = 4;
const direct = chat => chat.kind === "D" || chat.kind === "G";
const sections = {direct: "Чаты", channels: "Каналы", unread: "Непрочитанные"};
const priority = chat => chat.unread > 0 ? 0 : chat.favorite ? 1 : 2;
const countText = count => count > 99 ? "99+" : String(count);

export function unreadTotals(chats) {
  const totals = {direct: 0, channels: 0, unread: 0};
  for (const chat of chats) {
    if (!Number.isSafeInteger(chat.unread) || chat.unread <= 0) continue;
    totals[direct(chat) ? "direct" : "channels"] += chat.unread;
  }
  totals.unread = totals.direct + totals.channels;
  return totals;
}

export class Sidebar {
  constructor(api, opened, selected, presence, activePeer) {
    this.api = api;
    this.opened = opened;
    this.selected = selected;
    this.presence = presence;
    this.activePeer = activePeer;
    this.filter = "direct";
    this.list = $("chat-list");
    this.lookup = new Map();
    this.readMarks = new Map();
    this.previews = new Map();
    this.inflight = new Set();
    this.rows = new Map();
    this.observer = new IntersectionObserver(items => {
      for (const item of items) {
        if (this.rows.get(item.target.dataset.id) !== item.target) continue;
        if (item.isIntersecting) this.visible.add(item.target.dataset.id);
        else this.visible.delete(item.target.dataset.id);
      }
      this.loadPreviews();
      this.watchPresence();
    }, {root: this.list});
    this.visible = new Set();
    $("filter").addEventListener("input", () => this.applyFilter());
    this.tabs = document.querySelectorAll("[data-filter]");
    for (const control of this.tabs) control.onclick = () => this.section(control.dataset.filter);
  }

  section(section) {
    this.filter = section;
    $("sidebar-title").textContent = sections[section];
    for (const tab of this.tabs) tab.setAttribute("aria-pressed", String(tab.dataset.filter === section));
    this.applyFilter();
  }

  reset(key) {
    this.key = key;
    this.lookup.clear();
    this.readMarks.clear();
    this.previews.clear();
    this.rows.clear();
    this.inflight = new Set();
    $("filter").value = "";
    this.list.scrollTop = 0;
    this.list.setAttribute("aria-busy", "true");
    this.render("Загружаем переписки…");
  }

  applyFilter() {
    this.list.scrollTop = 0;
    this.render();
  }

  async sync() {
    const key = this.key;
    if (!key) return;
    if (this.syncing === key) {
      this.syncAgain = key;
      return;
    }
    this.syncing = key;
    try {
      const chats = await this.api.Conversations(key);
      if (key !== this.key) return;
      this.lookup = new Map(chats.map(chat => {
        const previous = this.lookup.get(chat.id);
        if (chat.unreadKnown === false) {
          chat.unread = previous?.unread || 0;
        }
        return [chat.id, chat];
      }));
      for (const id of this.readMarks.keys()) {
        if (!this.lookup.has(id)) this.readMarks.delete(id);
      }
      this.render();
    } catch (error) {
      if (key === this.key && !this.lookup.size) this.render(errorText(error), () => this.sync());
    } finally {
      if (this.syncing === key) this.syncing = null;
      if (key === this.key) this.list.setAttribute("aria-busy", "false");
      if (this.syncAgain === key) {
        this.syncAgain = null;
        if (this.key === key) this.sync();
      }
    }
  }

  select(chat) {
    if (!this.lookup.has(chat.id)) this.lookup.set(chat.id, chat);
    const section = direct(chat) ? "direct" : "channels";
    if (section !== this.filter && this.filter !== "unread") this.section(section);
    else this.render();
  }

  beginRead(id, post) {
    const chat = this.lookup.get(id);
    const previous = this.readMarks.get(id);
    if (previous?.pending || previous?.postID === post.id ||
        (chat && (chat.readAt ?? chat.at) > post.at)) return;
    const mark = {at: post.at, postID: post.id, pending: true};
    this.readMarks.set(id, mark);
    if (chat?.unread) this.render();
    return {mark, previous};
  }

  finishRead(id, {mark, previous}, success) {
    if (this.readMarks.get(id) !== mark) return;
    if (success) {
      mark.pending = false;
      return;
    }
    if (previous) this.readMarks.set(id, previous);
    else this.readMarks.delete(id);
    this.render();
  }

  markUnread(id) {
    if (this.readMarks.delete(id)) this.render();
  }

  displayUnread(chat) {
    const through = this.readMarks.get(chat.id)?.at;
    return (chat.readAt ?? chat.at) <= through ? 0 : chat.unread;
  }

  invalidate(id) {
    this.previews.delete(id);
    this.loadPreviews();
  }

  render(status, retry) {
    const rows = Array.from(this.lookup.values(), chat => {
      const unread = this.displayUnread(chat);
      return unread === chat.unread ? chat : {...chat, unread};
    });
    const totals = unreadTotals(rows);
    for (const tab of this.tabs) {
      const section = tab.dataset.filter;
      const total = totals[section];
      const badge = tab.querySelector(".count");
      badge.hidden = !total;
      badge.textContent = total ? countText(total) : "";
      tab.title = total ? sections[section] + " · Непрочитанных сообщений: " + total : sections[section];
      tab.setAttribute("aria-label", tab.title);
    }
    const anchor = this.scrollAnchor();
    this.observer.disconnect();
    this.visible.clear();
    const currentFocus = this.list.contains(document.activeElement) ? document.activeElement.dataset.id : null;
    const query = $("filter").value.trim().toLocaleLowerCase("ru");
    const chats = rows.filter(chat => {
      if (this.filter === "direct" && !direct(chat)) return false;
      if (this.filter === "channels" && direct(chat)) return false;
      if (this.filter === "unread" && chat.unread <= 0) return false;
      return !query || (chat.title + " " + chat.subtitle).toLocaleLowerCase("ru").includes(query);
    }).sort((a, b) => priority(a) - priority(b) || b.at - a.at || a.title.localeCompare(b.title, "ru"));
    const fragment = document.createDocumentFragment();
    this.rows.clear();
    let group;
    for (const chat of chats) {
      if (group !== priority(chat) && this.filter !== "unread") {
        group = priority(chat);
        fragment.append(element("p", "group-label", ["Непрочитанные", "Избранное", sections[this.filter]][group]));
      }
      fragment.append(this.row(chat));
    }
    if (!chats.length) {
      const state = element("div", "list-status", status || (query ? "Совпадений нет" :
        this.filter === "unread" ? "Всё прочитано" : this.filter === "channels" ? "У вас пока нет каналов" : "У вас пока нет чатов"));
      if (retry) state.append(button("Повторить", "secondary", retry));
      fragment.append(state);
    }
    fillIcons(fragment);
    this.list.replaceChildren(fragment);
    const anchorRow = anchor && this.rows.get(anchor.id);
    if (anchorRow) this.list.scrollTop += anchorRow.getBoundingClientRect().top - anchor.top;
    for (const row of this.rows.values()) this.observer.observe(row);
    this.watchPresence();
    if (currentFocus) this.rows.get(currentFocus)?.focus({preventScroll: true});
  }

  scrollAnchor() {
    if (!this.list.scrollTop) return null;
    const top = this.list.getBoundingClientRect().top;
    for (const [id, row] of this.rows) {
      const rect = row.getBoundingClientRect();
      if (rect.bottom > top) return {id, top: rect.top};
    }
    return null;
  }

  row(chat) {
    const row = button("", "chat-row", () => this.opened(chat));
    row.dataset.id = chat.id;
    if (this.selected() === chat.id) row.setAttribute("aria-current", "true");
    const copy = element("span", "chat-copy");
    const name = element("span", "chat-name", chat.title);
    if (!chat.peer) name.title = chat.title;
    const status = element("span", "sr-only chat-presence-label");
    const heading = element("span", "chat-label");
    heading.append(name);
    this.presence.tips.attach(heading, chat.peer, chat.statusNote);
    if (this.isMuted(chat.id) || chat.notify === "none") {
      row.classList.add("is-muted");
      heading.append(icon("muted"), element("span", "sr-only", "Уведомления отключены"));
    }
    copy.append(heading, status, element("span", "chat-preview", this.previewText(chat)));
    const meta = element("span", "chat-meta");
    meta.append(chat.at > 0 ? time(chat.at, true) : element("span"));
    if (chat.unread > 0) {
      const count = element("span", "count", countText(chat.unread));
      count.setAttribute("aria-label", "Непрочитанных: " + chat.unread);
      meta.append(count);
    } else if (chat.favorite) {
      meta.append(icon("pin"));
    }
    const picture = avatar(this.key, chat.title, chat.avatar, chat.kind, chat.id);
    this.presence.paint(chat.peer, picture, status);
    row.append(picture, copy, meta);
    this.rows.set(chat.id, row);
    return row;
  }

  watchPresence() {
    this.presence.watch([this.activePeer(), ...Array.from(this.visible, id => this.lookup.get(id)?.peer)]);
  }

  updatePresence(peer) {
    for (const [id, row] of this.rows) {
      if (this.lookup.get(id)?.peer === peer) {
        this.presence.paint(peer, row.querySelector(".avatar"), row.querySelector(".chat-presence-label"));
      }
    }
  }

  previewText(chat) {
    const preview = this.previews.get(chat.id)?.preview;
    if (!preview?.text) return chat.subtitle;
    return preview.author === "Вы" ? "Вы: " + preview.text : preview.text;
  }

  loadPreviews() {
    if (!this.key) return;
    const inflight = this.inflight;
    for (const id of this.visible) {
      if (inflight.size >= previewConcurrency) break;
      const chat = this.lookup.get(id);
      if (!chat?.at || inflight.has(id) || this.previews.get(id)?.at === chat.at) continue;
      const {at} = chat;
      const key = this.key;
      inflight.add(id);
      this.api.Preview(key, id).then(preview => {
        if (this.key !== key) return;
        this.previews.set(id, {at, preview});
        const label = this.rows.get(id)?.querySelector(".chat-preview");
        if (label) label.textContent = this.previewText(chat);
      }).catch(() => {
        if (this.key === key) this.previews.set(id, {at});
      }).finally(() => {
        inflight.delete(id);
        if (this.key === key) this.loadPreviews();
      });
    }
  }
}
