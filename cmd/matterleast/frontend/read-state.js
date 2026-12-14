const retryDelays = [2500, 8000];

export function deliveryState(post, progress) {
  if (post.acknowledgements?.length) return ["confirmed", "Прочтение подтверждено получателем"];
  if (!post.rootID && post.at > 0) {
    if (progress?.viewedAt >= post.at) return ["opened", "Собеседник открыл чат после отправки"];
    if (progress?.readThrough >= post.at) return ["read", "У собеседника чат отмечен прочитанным"];
    if (progress?.unavailable) return ["sent", "Отправлено. Статус прочтения временно недоступен"];
  }
  return ["sent", post.requestedAck ? "Отправлено. Ожидается подтверждение" : "Отправлено"];
}

export class PeerReads {
  constructor(api, timeline, drawer) {
    this.api = api;
    this.timeline = timeline;
    this.drawer = drawer;
    this.reset();
  }

  reset(key, userID) {
    this.key = key;
    this.userID = userID;
    this.progress = new Map();
    this.open(null);
  }

  open(chat) {
    clearTimeout(this.timer);
    this.active = chat?.peer && chat.peer !== this.userID ? {id: chat.id} : null;
    this.paint();
  }

  paint() {
    const state = this.progress.get(this.active?.id);
    this.timeline.peerView(state);
    this.drawer.peerView(state);
  }

  pending() {
    if (!this.active) return false;
    const state = this.progress.get(this.active.id);
    return this.timeline.order.some(post => post.own && !post.system && !post.rootID &&
      deliveryState(post, state)[0] === "sent");
  }

  afterSend(attempt = 0) {
    clearTimeout(this.timer);
    if (!this.active || attempt >= retryDelays.length) return;
    const active = this.active;
    this.timer = setTimeout(async () => {
      await this.refresh();
      if (active === this.active && this.pending()) this.afterSend(attempt + 1);
    }, retryDelays[attempt]);
  }

  async refresh() {
    const active = this.active;
    if (!active || active.loading || document.hidden || !this.pending()) return;
    active.loading = true;
    try {
      const state = await this.api.PeerReadState(this.key, active.id);
      if (active !== this.active) return;
      const previous = this.progress.get(active.id);
      const viewedAt = Math.max(previous?.viewedAt || 0, state.viewedAt);
      const readThrough = Math.max(previous?.readThrough || 0, state.readThrough);
      if (!previous?.unavailable && viewedAt === previous?.viewedAt && readThrough === previous?.readThrough) return;
      this.progress.set(active.id, {viewedAt, readThrough});
      this.paint();
    } catch {
      if (active !== this.active) return;
      const previous = this.progress.get(active.id);
      this.progress.set(active.id, {...previous, unavailable: true});
      this.paint();
    } finally {
      active.loading = false;
    }
  }
}
