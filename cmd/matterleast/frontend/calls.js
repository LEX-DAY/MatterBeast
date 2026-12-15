import {$, errorText} from "./dom.js";

export function callFeatures(chat, state) {
  const screen = state?.screen;
  const video = chat.kind === "D" ? state?.video : false;
  return {
    screen: screen === true ? "Демонстрация экрана доступна" : screen === false ?
      "Демонстрация экрана отключена на сервере" : "Доступность демонстрации экрана проверьте в браузере",
    video: video === true ? "Камера доступна" : chat.kind !== "D" ?
      "Камера доступна только в личных чатах" : video === false ?
        "Камера отключена или не поддерживается сервером" : "Доступность камеры проверьте в браузере",
  };
}

export class Calls {
  constructor(workspace) {
    this.ws = workspace;
    this.control = $("call-button");
    this.dialog = $("call-dialog");
    this.launch = $("open-call");
    this.control.onclick = () => this.open();
    this.launch.onclick = () => this.openBrowser();
  }

  select(chat) {
    this.dialog.close();
    clearTimeout(this.timer);
    this.context = chat ? {chat, key: this.ws.key} : null;
    this.control.hidden = !chat;
    this.render();
    if (chat) this.refresh();
  }

  changed(change) {
    if (change.channel === this.context?.chat.id) this.refresh(this.dialog.open);
  }

  async refresh(details = false) {
    const context = this.context;
    if (!context) return;
    clearTimeout(this.timer);
    const request = context.request = Symbol();
    try {
      const state = await this.ws.api.CallStatus(context.key, context.chat.id, details);
      if (context !== this.context || request !== context.request) return;
      context.status = state;
      context.error = "";
    } catch (error) {
      if (context !== this.context || request !== context.request) return;
      context.status = null;
      context.error = errorText(error);
    }
    this.render();
    this.timer = setTimeout(() => this.refresh(this.dialog.open), 45000);
  }

  render() {
    const {chat, status, error, opening} = this.context || {};
    const active = Boolean(status?.active);
    const label = active ? "Идёт звонок" : "Звонки";
    this.control.classList.toggle("call-active", active);
    this.control.title = label;
    this.control.setAttribute("aria-label", label);
    if (!this.dialog.open || !chat) return;
    $("call-title").textContent = chat.title;
    $("call-status").textContent = error || (active ? "Идёт звонок" : status?.enabled === false ?
      "Звонки отключены для этой переписки" : status ? "Активного звонка нет" : "Проверяем состояние звонка…");
    const features = callFeatures(chat, status);
    $("call-video").textContent = features.video;
    $("call-screen").textContent = features.screen;
    this.launch.disabled = Boolean(opening);
  }

  open() {
    if (!this.context || this.dialog.open) return;
    $("call-error").textContent = "";
    this.dialog.showModal();
    this.render();
    this.refresh(true);
  }

  async openBrowser() {
    const context = this.context;
    if (!context || context.opening) return;
    context.opening = true;
    $("call-error").textContent = "";
    this.render();
    try {
      await this.ws.api.OpenCall(context.key, context.chat.id);
      if (context === this.context) this.dialog.close();
    } catch (error) {
      if (context === this.context) $("call-error").textContent = errorText(error);
    } finally {
      context.opening = false;
      if (context === this.context) this.render();
    }
  }
}
