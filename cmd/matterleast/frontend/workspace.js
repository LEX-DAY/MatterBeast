import {$, avatar, button, empty, errorText, fillIcons} from "./dom.js";
import {Drafts} from "./drafts.js";
import {Sidebar} from "./sidebar.js";
import {Timeline} from "./timeline.js";
import {ImageViewer} from "./image-viewer.js";
import {ChatSearch} from "./chat-search.js";
import {Presence} from "./presence.js";
import {PeerReads} from "./read-state.js";
import {Notifications} from "./notifications.js";
import {Profiles} from "./profiles.js";
import {ReactionPicker} from "./reaction-picker.js";
import {messageActions} from "./message-actions.js";
import {ForwardDialog} from "./forward.js";
import {Calls} from "./calls.js";

export class Workspace {
  constructor(api, notify, remove) {
    this.api = api;
    this.notify = notify;
    this.viewer = new ImageViewer();
    this.search = new ChatSearch(api, post => this.open(this.chat, post.id, post.rootID));
    this.presence = new Presence(api, peer => {
      this.sidebar.updatePresence(peer);
      if (this.chat?.peer === peer) this.presence.header(this.chat);
    });
    this.sidebar = new Sidebar(api, chat => this.open(chat), () => this.chat?.id, this.presence, () => this.chat?.peer);
    this.profiles = new Profiles(this);
    this.reactions = new ReactionPicker(api, notify);
    this.notifications = new Notifications(this);
    this.forward = new ForwardDialog(this);
    this.calls = new Calls(this);
    this.sidebar.isMuted = id => Boolean(this.notifications.settings?.muted[id] || this.sidebar.lookup.get(id)?.serverMuted);
    const actions = this.messageActions = messageActions(this, remove);
    this.timeline = new Timeline($("timeline"), {
      ...actions, older: () => this.older(), thread: id => this.panel("thread", id),
      trim: older => { if (older) this.around = true; },
    });
    this.drawer = new Timeline($("drawer-posts"), actions, true);
    this.reads = new PeerReads(api, this.timeline, this.drawer);
    this.drafts = new Drafts(api, () => ({key: this.key, channel: this.chat?.id, root: this.root}),
      notify, (draft, post) => this.sent(draft, post));
    $("back").onclick = () => {
      this.drafts.picker.close();
      this.closePanel();
      $("workspace").classList.remove("chat-open");
      ($("chat-list").querySelector("[aria-current]") || $("filter")).focus();
    };
    $("close-drawer").onclick = () => this.closePanel(true);
    $("pins-button").onclick = () => this.panel("pinned");
    $("search-chat-button").onclick = () => this.showSearch();
    $("latest").onclick = () => this.latest();
    $("timeline").addEventListener("scroll", () => {
      this.setLatest();
      if (this.timeline.bottom()) this.markRead();
    });
    window.addEventListener("focus", () => {
      this.markRead();
      this.reads.refresh();
    });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) this.markRead();
    });
  }

  reset(key, userID, server) {
    this.calls.select(null);
    this.forward.close();
    this.viewer.close();
    this.key = key;
    this.userID = userID;
    this.chat = null;
    this.around = false;
    this.visit = Symbol();
    this.notifications.reset(key, userID, server);
    this.reactions.reset(key, userID, server);
    this.presence.reset(key, userID);
    $("chat-info").disabled = true;
    this.sidebar.reset(key);
    this.timeline.reset(key);
    this.reads.reset(key, userID);
    this.closePanel();
    this.drafts.reset(key, server, userID);
    $("workspace").classList.remove("chat-open");
    $("chat-avatar").replaceChildren();
    $("chat-title").textContent = "Переписка";
    $("chat-subtitle").textContent = "";
    $("chat-presence").hidden = true;
    $("pins-button").hidden = true;
    $("search-chat-button").hidden = true;
    $("composer").hidden = true;
    $("latest").hidden = true;
    $("timeline").replaceChildren(empty("Выберите чат", "Откройте переписку из списка слева"));
  }

  async open(chat, focus = "", root = "") {
    if (!chat?.id) return;
    this.drafts.picker.close();
    this.drafts.closeAttachments();
    this.viewer.close();
    const visit = this.visit = Symbol();
    this.reactions.close();
    this.chat = chat;
    this.calls.select(chat);
    $("chat-info").disabled = false;
    this.notifications.select();
    this.around = Boolean(focus);
    this.closePanel();
    this.sidebar.select(chat);
    $("workspace").classList.add("chat-open");
    const picture = $("chat-avatar");
    picture.replaceChildren(avatar(this.key, chat.title, chat.avatar, chat.kind, chat.id));
    fillIcons(picture);
    $("chat-title").textContent = chat.title;
    $("chat-title").focus({preventScroll: true});
    $("chat-subtitle").textContent = chat.subtitle;
    this.presence.header(chat);
    $("pins-button").hidden = false;
    $("search-chat-button").hidden = false;
    $("composer").hidden = false;
    this.timeline.reset(this.key);
    this.reads.open(chat);
    this.drafts.show(false);
    const pane = $("timeline");
    pane.replaceChildren(empty("Загружаем переписку"));
    pane.setAttribute("aria-busy", "true");
    try {
      const data = await this.api.History(this.key, chat.id, "", root || focus);
      if (visit !== this.visit) return;
      this.timeline.more = data.more;
      this.timeline.add(data.messages, {jump: !focus});
      this.reads.refresh();
      if (root) {
        this.timeline.focus(root);
        this.panel("thread", root, focus);
      } else if (focus) this.timeline.focus(focus);
      else this.markRead();
    } catch (error) {
      if (visit === this.visit) {
        const status = empty("Переписка недоступна", errorText(error));
        status.append(button("Повторить", "secondary", () => this.open(chat, focus, root)));
        pane.replaceChildren(status);
      }
    } finally {
      if (visit === this.visit) {
        pane.removeAttribute("aria-busy");
        this.setLatest();
      }
    }
  }

  async older() {
    const visit = this.visit;
    const first = this.timeline.order[0];
    const pane = $("timeline");
    if (this.loadingOlder === visit || this.loadingNew === visit || pane.hasAttribute("aria-busy") ||
        !this.timeline.more || !first) return;
    this.loadingOlder = visit;
    pane.setAttribute("aria-busy", "true");
    try {
      const data = await this.api.History(this.key, this.chat.id, first.id, "");
      if (visit !== this.visit) return;
      const older = (data.messages || []).filter(post => !this.timeline.posts.has(post.id));
      this.timeline.more = data.more && older.length > 0;
      this.timeline.add(older, {older: true});
      this.reads.refresh();
    } catch (error) {
      if (visit === this.visit) this.notify(errorText(error));
    } finally {
      if (visit === this.visit) pane.removeAttribute("aria-busy");
      if (this.loadingOlder === visit) this.loadingOlder = null;
      this.setLatest();
    }
  }

  latest() {
    if (this.around) return this.open(this.chat);
    const pane = $("timeline");
    pane.scrollTop = pane.scrollHeight;
    this.markRead();
  }

  setLatest() {
    $("latest").hidden = !this.chat || (!this.around && this.timeline.bottom());
  }

  async markRead() {
    if (!this.chat || this.around || !this.timeline.bottom() || !this.timeline.order.length ||
        document.hidden || !document.hasFocus() ||
        !$("timeline").getBoundingClientRect().width) return;
    const chat = this.chat.id;
    const last = this.timeline.order.at(-1);
    const ticket = this.sidebar.beginRead(chat, last);
    if (!ticket) return;
    const key = this.key;
    const visit = this.visit;
    try {
      await this.api.MarkRead(key, chat);
      if (key !== this.key) return;
      this.sidebar.finishRead(chat, ticket, true);
      if (this.chat?.id === chat && this.timeline.order.at(-1)?.id !== last.id) this.markRead();
    } catch (error) {
      if (key === this.key) this.sidebar.finishRead(chat, ticket, false);
      if (visit === this.visit) this.notify(errorText(error));
    }
  }

  async refresh() {
    const visit = this.visit;
    if (!this.chat || this.around || this.loadingNew === visit || $("timeline").hasAttribute("aria-busy")) return;
    this.loadingNew = visit;
    try {
      const data = await this.api.History(this.key, this.chat.id, "", "");
      if (visit !== this.visit) return;
      const newest = data.messages || [];
      const old = this.timeline;
      if (newest.length && old.order.length && newest[0].at > old.order.at(-1).at) {
        if (!old.bottom()) {
          this.around = true;
          this.setLatest();
          return;
        }
        old.reset(this.key);
        this.reads.paint();
        old.more = data.more;
      }
      const jump = old.bottom();
      const ids = new Set(newest.map(post => post.id));
      for (const post of old.order) {
        if ((!data.more || (newest.length && post.at > newest[0].at)) && !ids.has(post.id)) old.posts.delete(post.id);
      }
      old.more = old.more || data.more;
      this.timeline.add(newest, {jump});
      this.reads.refresh();
      this.markRead();
      this.setLatest();
    } catch (error) {
      if (visit === this.visit) this.notify(errorText(error));
    } finally {
      if (this.loadingNew === visit) this.loadingNew = null;
    }
  }

  async panel(kind, root = "", focus = "") {
    if (!this.chat) return;
    this.search.close();
    $("search-chat-button").setAttribute("aria-expanded", "false");
    $("drawer-posts").hidden = false;
    const visit = this.panelVisit = Symbol();
    this.panelKind = kind;
    this.root = root;
    this.drawer.reset(this.key);
    this.reads.paint();
    $("drawer-title").textContent = kind === "thread" ? "Ветка" : "Закреплённые сообщения";
    $("reply").hidden = kind !== "thread";
    $("pins-button").setAttribute("aria-expanded", String(kind === "pinned"));
    this.drafts.show(true);
    $("drawer").hidden = false;
    $("close-drawer").focus();
    $("drawer-posts").replaceChildren(empty("Загружаем сообщения"));
    try {
      const messages = await this.panelMessages();
      if (visit !== this.panelVisit) return;
      this.drawer.add(messages, {jump: kind === "thread" && !focus});
      if (focus) this.drawer.focus(focus);
      if (kind === "pinned" && !messages?.length) {
        $("drawer-posts").replaceChildren(empty("В чате нет закреплённых сообщений", "", "pin"));
      }
    } catch (error) {
      if (visit === this.panelVisit) $("drawer-posts").replaceChildren(empty("Сообщения недоступны", errorText(error)));
    }
  }

  panelMessages() {
    return this.root ? this.api.Thread(this.key, this.root) : this.api.Pinned(this.key, this.chat.id);
  }

  closePanel(focus = false) {
    if (this.drafts.picker.reply) this.drafts.picker.close();
    this.search.close();
    $("search-chat-button").setAttribute("aria-expanded", "false");
    $("drawer").hidden = true;
    $("pins-button").setAttribute("aria-expanded", "false");
    if (focus) $("chat-title").focus();
    this.panelVisit = Symbol();
    this.panelKind = "";
    this.root = "";
    this.drawer.reset(this.key);
  }

  async refreshPanel() {
    if ($("drawer").hidden || this.panelKind === "search") return;
    const visit = this.panelVisit;
    try {
      const messages = await this.panelMessages();
      if (visit === this.panelVisit) {
        const ids = new Set(messages.map(post => post.id));
        for (const id of this.drawer.posts.keys()) {
          if (!ids.has(id)) this.drawer.posts.delete(id);
        }
        this.drawer.add(messages, {jump: this.root && this.drawer.bottom()});
      }
    } catch (error) {
      if (visit === this.panelVisit) this.notify(errorText(error));
    }
  }

  showSearch() {
    if (!this.chat) return;
    this.closePanel();
    this.panelKind = "search";
    $("drawer-title").textContent = "Поиск в чате";
    $("drawer-posts").hidden = true;
    $("reply").hidden = true;
    $("drawer").hidden = false;
    $("search-chat-button").setAttribute("aria-expanded", "true");
    this.search.open(this.key, this.chat.id);
  }

  sent(draft, message) {
    if (draft.root && draft.root === this.root) this.drawer.add([message], {jump: true});
    if (!draft.root && draft.channel === this.chat?.id && !this.around) {
      this.timeline.add([message], {jump: true});
      this.reads.afterSend();
      this.markRead();
    }
    this.sidebar.invalidate(draft.channel);
    this.sidebar.sync();
  }

  patched(message) {
    if (this.timeline.posts.has(message.id)) this.timeline.add([message], {jump: this.timeline.bottom()});
    if (this.drawer.posts.has(message.id)) this.drawer.add([message], {jump: this.drawer.bottom()});
  }

  editPost(post) {
    const {key, visit, panelVisit, chat} = this;
    if (!chat) return;
    this.drafts.editPost(key, chat.id, post, () => visit === this.visit && panelVisit === this.panelVisit, updated => {
      if (key !== this.key) return;
      this.patched(updated);
      this.sidebar.invalidate(chat.id);
      this.sidebar.sync();
    });
  }

  async updatePost(id, method = "Message") {
    const visit = this.visit;
    try {
      const post = await this.api[method](this.key, id);
      if (visit === this.visit) this.patched(post);
    } catch (error) {
      if (visit === this.visit) this.notify(errorText(error));
    }
  }

  remove(id) {
    this.timeline.remove(id);
    this.drawer.remove(id);
  }

  changed(change) {
    const {channel, id, root, kind, user, status} = change;
    if (kind.startsWith("custom_com.mattermost.calls_")) return this.calls.changed(change);
    if (kind === "user_updated" || kind === "notification_profile_updated") {
      if (kind === "user_updated") this.presence.tips.receive(user, status);
      if (user === this.userID) this.sidebar.sync();
      return;
    }
    if (kind === "status_change") return this.presence.receive(user, status);
    if (kind === "posted") this.notifications.receive(change);
    if (kind === "post_unread") this.sidebar.markUnread(channel);
    if (kind.startsWith("post_acknowledgement_") || kind.startsWith("reaction_")) {
      const post = this.timeline.posts.get(id) || this.drawer.posts.get(id);
      if (post) this.updatePost(id);
      return;
    }
    if (kind.startsWith("post")) this.sidebar.invalidate(channel);
    clearTimeout(this.sidebarTimer);
    this.sidebarTimer = setTimeout(() => this.sidebar.sync(), 650);
    if (!channel || this.chat?.id !== channel) return;
    if (kind === "channel_member_updated" || kind === "channel_viewed") this.reads.refresh();
    if (kind === "post_deleted") this.remove(id);
    if (kind === "post_edited" && id && (this.timeline.posts.has(id) || this.drawer.posts.has(id))) {
      this.updatePost(id);
    }
    if (["posted", "post_deleted"].includes(kind)) {
      clearTimeout(this.historyTimer);
      this.historyTimer = setTimeout(() => this.refresh(), 250);
    }
    if ((this.root && (root === this.root || id === this.root)) || this.panelKind === "pinned") {
      clearTimeout(this.panelTimer);
      this.panelTimer = setTimeout(() => this.refreshPanel(), 250);
    }
  }

}
