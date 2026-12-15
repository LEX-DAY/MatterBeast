import {$, errorText, fillIcons, icon} from "./dom.js";

const hour = 3600000;
const modes = ["sound", "important", "silent", "off"];

export function alertSettings(data, now = Date.now()) {
  const muted = Object.fromEntries(Object.entries(data?.muted || {}).filter(([id, until]) =>
    /^[a-z0-9]{26}$/.test(id) && (until === -1 || (Number.isSafeInteger(until) && until > now))));
  return {
    mode: modes.includes(data?.mode) ? data.mode : "sound",
    preview: data?.preview === true, muted,
  };
}

export function alertFor(change, chat, settings, visible, dnd, now = Date.now()) {
  const {alert, kind, channel, root} = change;
  const {mode, muted, preview} = settings;
  if (!alert || kind !== "posted" || visible || dnd || mode === "off" || chat?.serverMuted ||
      !["all", "mention"].includes(chat?.notify) ||
      muted[channel] === -1 || muted[channel] > now) return null;
  const important = Boolean(alert.mention || (!root && (alert.direct || ["D", "G"].includes(chat.kind))));
  if (root && !alert.mention && !alert.followed) return null;
  if (chat.notify === "mention" && !important && !alert.followed) return null;
  const title = chat?.title || alert.sender || "MatterBeast";
  const prefix = chat?.kind !== "D" && alert.sender && alert.sender !== title ? alert.sender + " · " : "";
  return {title, body: preview ? prefix + (alert.text || "Новое сообщение") : "Новое сообщение",
    audible: !chat?.silent && (mode === "sound" || (mode === "important" && important))};
}

export class Notifications {
  constructor(workspace) {
    this.ws = workspace;
    this.form = $("notifications");
    this.form.onchange = () => {
      this.settings.mode = $("sound-mode").value;
      this.settings.preview = $("show-preview").checked;
      this.save();
    };
    $("test-alert").onclick = async () => {
      const key = this.ws.key;
      const note = $("alert-note");
      note.textContent = "";
      try {
        await this.ws.api.Notify(key, "MatterBeast", "Проверка уведомлений", this.settings.mode !== "silent");
        if (key === this.ws.key) note.textContent = "Проверочное уведомление передано системе";
      } catch (error) {
        if (key === this.ws.key) note.textContent = errorText(error);
      }
    };
    $("mute-chat").onclick = () => {
      this.select();
      $("mute-dialog").showModal();
    };
    for (const control of document.querySelectorAll("[data-mute]")) control.onclick = () => {
      const id = this.ws.chat.id;
      const hours = Number(control.dataset.mute);
      if (!hours) delete this.settings.muted[id];
      else this.settings.muted[id] = hours < 0 ? -1 : Date.now() + hours * hour;
      $("mute-dialog").close();
      this.save();
      this.refresh();
    };
    window.runtime.EventsOn("desktop:notification", id => this.activate(id));
  }

  reset(key, user, server) {
    clearTimeout(this.timer);
    this.seen = new Set();
    this.targets = new Map();
    this.storage = "matterbeast.notifications.v1." + server + "." + user;
    $("mute-chat").hidden = true;
    $("mute-dialog").close();
    $("alert-note").textContent = "";
    this.settings = alertSettings(null);
    if (!key) return;
    try {
      this.settings = alertSettings(JSON.parse(localStorage.getItem(this.storage)));
    } catch {
      $("alert-note").textContent = "Не удалось прочитать настройки уведомлений";
    }
    $("sound-mode").value = this.settings.mode;
    $("show-preview").checked = this.settings.preview;
    $("test-alert").disabled = this.settings.mode === "off";
    this.schedule();
  }

  save() {
    $("test-alert").disabled = this.settings.mode === "off";
    try {
      localStorage.setItem(this.storage, JSON.stringify(this.settings));
      $("alert-note").textContent = "";
    } catch {
      const text = "Настройки уведомлений действуют до перезапуска";
      $("alert-note").textContent = text;
      this.ws.notify(text);
    }
  }

  schedule() {
    clearTimeout(this.timer);
    const times = Object.values(this.settings.muted).filter(value => value > 0);
    if (!times.length) return;
    this.timer = setTimeout(() => {
      this.settings = alertSettings(this.settings);
      this.save();
      this.refresh();
    }, Math.min(24 * hour, Math.max(0, Math.min(...times) - Date.now())));
  }

  refresh() {
    this.select();
    this.ws.sidebar.render();
    this.schedule();
  }

  select() {
    const chat = this.ws.chat;
    if (!chat) return;
    const until = this.settings.muted[chat.id];
    const title = chat.serverMuted ? "Отключено в Mattermost" : until === -1 ? "Уведомления отключены" :
      until ? "Без уведомлений до " + new Date(until).toLocaleString("ru", {dateStyle:"short", timeStyle:"short"}) :
      "Уведомления чата";
    const control = $("mute-chat");
    control.hidden = false;
    control.title = title;
    control.setAttribute("aria-label", title);
    control.replaceChildren(icon(until || chat.serverMuted ? "muted" : "bell"));
    fillIcons(control);
    $("mute-title").textContent = title;
    $("mute-name").textContent = chat.title;
    $("unmute").hidden = !until;
  }

  async receive(change) {
    const {id, channel, root} = change;
    if (!change.alert || this.seen.has(id)) return;
    this.seen.add(id);
    if (this.seen.size > 512) this.seen.delete(this.seen.values().next().value);
    const {key, userID, presence, sidebar, chat, timeline, drawer, api} = this.ws;
    const reading = chat?.id === channel && !document.hidden && document.hasFocus() &&
      !document.querySelector("dialog[open]") && (root ?
        this.ws.root === root && drawer.bottom() && drawer.node.clientWidth :
        !this.ws.around && timeline.bottom() && timeline.node.clientWidth);
    const alert = alertFor(change, sidebar.lookup.get(channel), this.settings, reading,
      presence.entries.get(userID)?.state === "dnd");
    if (!alert) return;
    try {
      const token = await api.Notify(key, alert.title, alert.body, alert.audible);
      if (key !== this.ws.key) return;
      this.targets.set(token, {channel, root, id});
      if (this.targets.size > 100) this.targets.delete(this.targets.keys().next().value);
    } catch (error) {
      if (key === this.ws.key) {
        this.ws.notify(alert.title + " · " + alert.body);
        $("alert-note").textContent = errorText(error);
      }
    }
  }

  async activate(token) {
    const target = this.targets?.get(token);
    if (!target) return;
    this.targets.delete(token);
    const {key, sidebar, api} = this.ws;
    try {
      await api.Activate(key);
      if (!sidebar.lookup.has(target.channel)) await sidebar.sync();
      if (this.ws.key !== key) return;
      const chat = sidebar.lookup.get(target.channel);
      if (!chat) return this.ws.notify("Чат недоступен");
      if ($("settings").open) $("settings").close();
      this.ws.open(chat, target.root ? target.id : "", target.root);
    } catch (error) {
      if (key === this.ws.key) this.ws.notify(errorText(error));
    }
  }
}
