import {$, avatar, button, element, errorText, fillIcons, personName} from "./dom.js";
import {isImage, postImage} from "./image-viewer.js";
import {statusLabels as labels} from "./status-tips.js";

function field(name, value) {
  const block = element("div", "profile-field");
  block.append(element("small", "muted", name), element("span", "", value));
  return block;
}

export class Profiles {
  constructor(workspace) {
    this.ws = workspace;
    this.dialog = $("profile");
    this.body = $("profile-body");
    this.dialog.onclose = () => {
      if (this.dialog.open) return;
      this.visit = null;
      this.body.replaceChildren();
    };
    $("chat-info").onclick = () => this.chat();
    $("identity-avatar").onclick = () => this.person(this.ws.userID);
  }

  show(title) {
    this.visit = Symbol();
    $("profile-title").textContent = title;
    this.body.replaceChildren();
    if (!this.dialog.open) this.dialog.showModal();
    this.dialog.scrollTop = 0;
    return this.visit;
  }

  async person(id, back = false) {
    if (!id) return;
    const {api, key, userID} = this.ws;
    const visit = this.show("Профиль");
    this.body.textContent = "Загружаем профиль…";
    try {
      const [user, states] = await Promise.all([api.Profile(key, id), api.UserStatuses(key, [id]).catch(() => null)]);
      if (visit !== this.visit) return;
      const name = personName(user);
      this.body.replaceChildren(avatar(key, name, id), element("h3", "", name),
        element("span", "muted", labels[states?.[id]] || "Статус недоступен"));
      this.ws.presence.tips.attach(this.body.querySelector("h3"), id, user.props?.customStatus, states?.[id]);
      for (const [label, value] of [["Логин", "@" + user.username], ["Должность", user.position],
        ["Почта", user.email], ["Псевдоним", user.nickname]]) {
        if (value) this.body.append(field(label, value));
      }
      if (id !== userID) {
        const open = button("Написать сообщение", "primary", async () => {
          open.disabled = true;
          try {
            const chat = await api.Direct(key, id);
            if (visit !== this.visit) return;
            this.dialog.close();
            this.ws.open(chat);
          } catch (error) {
            if (visit === this.visit) {
              open.disabled = false;
              note.textContent = errorText(error);
            }
          }
        });
        const note = element("p", "notice error");
        this.body.append(open, note);
      }
    } catch (error) {
      if (visit !== this.visit) return;
      this.body.replaceChildren(element("p","notice error",errorText(error)),
        button("Повторить","secondary",() => this.person(id, back)));
    }
    if (back) this.body.append(button("Назад к чату", "link-button", () => this.chat()));
  }

  chat() {
    const {chat, key} = this.ws;
    if (!chat) return;
    this.show(chat.kind === "D" || chat.kind === "G" ? "О чате" : "О канале");
    const picture = avatar(key, chat.title, chat.avatar, chat.kind, chat.id);
    this.body.append(picture, element("h3", "", chat.title), element("span", "muted", chat.subtitle));
    this.ws.presence.tips.attach(this.body.querySelector("h3"), chat.peer, chat.statusNote);
    const action = (label, glyph, click) => this.body.append(button(label, "menu-action", click, glyph));
    if (chat.peer) action("Профиль собеседника", "group", () => this.person(chat.peer, true));
    action($("mute-chat").title, "bell", () => $("mute-chat").click());
    action("Закреплённые сообщения", "pin", () => {this.dialog.close(); this.ws.panel("pinned");});
    const tabs = element("div", "profile-tabs");
    const members = button("Участники", "", () => this.list(true));
    const files = button("Вложения", "", () => this.list(false));
    tabs.append(members, files);
    this.items = element("div", "profile-items");
    this.body.append(tabs, this.items);
    this.tabs = [members, files];
    fillIcons(this.body);
    this.list(chat.kind !== "D");
  }

  async list(members, cursor = null) {
    const {api, key, chat} = this.ws;
    if (cursor === null) {
      this.items.replaceChildren();
      this.tabs.forEach((tab, i) => tab.setAttribute("aria-pressed", String(members === (i === 0))));
      this.seen = new Set();
    }
    const visit = this.visit = Symbol();
    const status = element("div", "muted", "Загружаем…");
    this.items.append(status);
    try {
      let next;
      if (members) {
        const page = await api.Participants(key, chat.id, cursor || 0);
        if (visit !== this.visit) return;
        const users = (page.users || []).filter(user => user.id && !this.seen.has(user.id));
        const states = users.length ? await api.UserStatuses(key, users.map(user => user.id)).catch(() => null) : {};
        if (visit !== this.visit) return;
        for (const user of users) {
          this.seen.add(user.id);
          const name = personName(user);
          const row = button("", "chat-row", () => this.person(user.id, true));
          const text = element("span", "chat-copy");
          text.append(element("span","chat-name",name),element("span","chat-preview",labels[states?.[user.id]] || "@" + user.username));
          this.ws.presence.tips.attach(text.firstElementChild, user.id, user.props?.customStatus, states?.[user.id]);
          const picture = avatar(key,name,user.id);
          picture.dataset.presence = states?.[user.id] || "";
          row.append(picture,text);
          this.items.append(row);
        }
        if (page.more && users.length) next = (cursor || 0) + 1;
      } else {
        const page = await api.ChatFiles(key, chat.id, cursor || "");
        if (visit !== this.visit) return;
        for (const file of page.files || []) {
          if (this.seen.has(file.id)) continue;
          this.seen.add(file.id);
          const download = () => this.ws.messageActions.download(file);
          if (isImage(file)) {
            const tile = button(file.name, "profile-image", () => this.ws.viewer.open(key, file, download), "", true);
            const {image} = postImage(key, file, false, () => tile.replaceWith(button(file.name, "file-chip", download)));
            tile.append(image);
            this.items.append(tile);
          } else this.items.append(button(file.name, "file-chip", download, "file"));
        }
        next = page.before;
      }
      status.remove();
      if (next) {
        const more = button(members ? "Ещё участники" : "Искать в более ранних сообщениях", "link-button", () => {
          more.remove();
          this.list(members, next);
        });
        this.items.append(more);
      } else if (!this.seen.size) this.items.textContent = members ? "Участники недоступны" : "Нет вложений";
      fillIcons(this.items);
    } catch (error) {
      if (visit !== this.visit) return;
      status.textContent = errorText(error);
      status.append(button("Повторить", "link-button", () => {status.remove(); this.list(members,cursor);}));
    }
  }
}
