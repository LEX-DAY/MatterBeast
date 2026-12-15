import {avatar, button, day, element, empty, fillIcons, icon, mediaURL, time} from "./dom.js";
import {isImage, isGIF, postImage} from "./image-viewer.js";
import {deliveryState} from "./read-state.js";
import {linkBareAddresses} from "./links.js";
import {reactionList, setupPostActions} from "./post-actions.js";

const maxMessages = 1200;

function renderEmojis(fragment, key, emojis) {
  if (!emojis?.length) return;
  const index = new Map(emojis.map(emoji => [":" + emoji.name + ":", emoji.id]));
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    if (node.parentElement?.closest("code, pre, a")) continue;
    const parts = node.textContent.split(/(:[A-Za-z0-9_+\-]{1,64}:)/);
    if (parts.length === 1) continue;
    node.replaceWith(...parts.map(part => {
      const id = index.get(part);
      if (!id) return part;
      const img = element("img", "inline-emoji");
      img.alt = part;
      img.title = part;
      img.src = mediaURL("emoji", key, id);
      img.loading = "lazy";
      img.onerror = () => img.replaceWith(part);
      return img;
    }));
  }
}

function renderCode(fragment, copy) {
  for (const code of fragment.querySelectorAll("pre > code")) {
    const block = element("div", "code-block");
    const tools = element("div", "code-tools");
    const language = [...code.classList].find(name => name.startsWith("language-"));
    tools.append(element("span", "", language?.slice(9) || "Код"),
      button("Скопировать код", "format-action", () => copy(code.textContent), "copy", true));
    const pre = code.parentElement;
    pre.replaceWith(block);
    block.append(tools, pre);
    pre.tabIndex = 0;
    pre.setAttribute("aria-label", "Блок кода");
  }
}

export class Timeline {
  constructor(node, actions, thread = false) {
    this.node = node;
    this.actions = actions;
    this.thread = thread;
    this.closeMenu = setupPostActions(this);
    this.paging = actions.older && new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting && entry.target.isConnected)) this.actions.older();
    }, {root: node, rootMargin: "100px 0px 0px"});
    this.reset("");
  }

  reset(key) {
    this.closeMenu();
    this.paging?.disconnect();
    this.key = key;
    this.posts = new Map();
    this.rendered = new Map();
    this.order = [];
    this.root = "";
    this.more = false;
    this.highlighted = "";
    this.progress = undefined;
    this.node.replaceChildren();
  }

  bottom() {
    return this.node.scrollHeight - this.node.scrollTop - this.node.clientHeight < 48;
  }

  add(messages, options = {}) {
    for (const post of messages || []) this.posts.set(post.id, post);
    this.order = [...this.posts.values()].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
    if (!this.thread && this.order.length > maxMessages) {
      const count = this.order.length - maxMessages;
      const remove = options.older ? this.order.splice(-count) : this.order.splice(0, count);
      for (const post of remove) this.posts.delete(post.id);
      if (!options.older) this.more = true;
      this.actions.trim?.(Boolean(options.older));
    }
    this.render(options.jump ? "bottom" : "anchor");
  }

  remove(id) {
    if (!this.posts.delete(id)) return;
    this.order = this.order.filter(post => post.id !== id);
    this.render("anchor");
  }

  peerView(state) {
    if (this.progress === state) return;
    this.progress = state;
    for (const post of this.order) {
      if (!post.own || post.system) continue;
      const stamp = this.rendered.get(post.id)?.node.querySelector(".delivery-status");
      if (stamp) {
        this.delivery(stamp, post);
        fillIcons(stamp);
      }
    }
  }

  delivery(stamp, post) {
    const [state, label] = deliveryState(post, this.progress);
    if (stamp.dataset.delivery === state && stamp.title === label) return;
    stamp.title = label;
    stamp.setAttribute("role", "img");
    stamp.setAttribute("aria-label", label);
    stamp.dataset.delivery = state;
    stamp.replaceChildren(icon(state === "sent" ? "check" : "doubleCheck"));
  }

  focus(id) {
    this.node.querySelector(".highlight")?.classList.remove("highlight");
    const node = this.rendered.get(id)?.node;
    if (!node) return;
    this.highlighted = id;
    node.classList.add("highlight");
    node.scrollIntoView({block: "center"});
    node.focus({preventScroll: true});
  }

  render(position) {
    this.paging?.disconnect();
    this.closeMenu();
    const pane = this.node;
    const rect = pane.getBoundingClientRect();
    const anchor = position === "anchor" && [...pane.querySelectorAll("[data-post]")].find(node => {
      const box = node.getBoundingClientRect();
      return box.bottom >= rect.top && box.top < rect.bottom;
    });
    const offset = anchor ? anchor.getBoundingClientRect().top : 0;
    const oldFocus = pane.contains(document.activeElement) ? document.activeElement : null;
    if (!this.order.length) {
      pane.replaceChildren(empty(this.thread ? "Здесь пока пусто" : "Сообщений пока нет",
        this.thread ? "" : "Напишите первое сообщение"));
      this.rendered.clear();
      return;
    }
    const container = element("div", "messages");
    const historyStart = this.more && this.paging ? element("div", "history-start") : null;
    if (historyStart) {
      historyStart.setAttribute("aria-hidden", "true");
      container.append(historyStart);
    }
    let previousDay = "";
    const rendered = new Map();
    for (const post of this.order) {
      const label = day(post.at);
      if (label !== previousDay) {
        container.append(element("time", "day", label));
        previousDay = label;
      }
      const fingerprint = JSON.stringify(post);
      const cached = this.rendered.get(post.id);
      const node = cached?.fingerprint === fingerprint ? cached.node : this.message(post);
      container.append(node);
      rendered.set(post.id, {fingerprint, node});
    }
    this.rendered = rendered;
    fillIcons(container);
    pane.replaceChildren(container);
    if (oldFocus?.isConnected) oldFocus.focus({preventScroll: true});
    if (position === "bottom") pane.scrollTop = pane.scrollHeight;
    else if (anchor) {
      const restored = rendered.get(anchor.dataset.post)?.node;
      if (restored) pane.scrollTop += restored.getBoundingClientRect().top - offset;
    }
    if (historyStart) this.paging.observe(historyStart);
  }

  content(html, emojis) {
    const content = element("div", "content");
    const parsed = document.createElement("template");
    parsed.innerHTML = html || "";
    for (const img of parsed.content.querySelectorAll("img")) img.replaceWith(document.createTextNode(img.alt));
    renderEmojis(parsed.content, this.key, emojis);
    linkBareAddresses(parsed.content);
    renderCode(parsed.content, this.actions.copy);
    for (const anchor of parsed.content.querySelectorAll("a[href]")) {
      const link = anchor.getAttribute("href");
      if (!/^(https?:\/\/|mattermost:\/\/)/i.test(link)) anchor.removeAttribute("href");
      else {
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        anchor.addEventListener("click", event => {
          event.preventDefault();
          this.actions.url(link);
        });
        anchor.addEventListener("auxclick", event => {
          event.preventDefault();
          if (event.button === 1) this.actions.url(link);
        });
      }
    }
    content.append(parsed.content);
    return content;
  }

  card(card, emojis) {
    const box = element("blockquote", "message-card");
    if (card.author) box.append(element("div", "muted", card.author));
    if (card.title) {
      const link = /^(https?:\/\/|mattermost:\/\/)/i.test(card.link || "");
      box.append(link ? button(card.title, "card-link", () => this.actions.url(card.link)) :
        element("strong", "", card.title));
    }
    if (card.html) box.append(this.content(card.html, emojis));
    return box;
  }

  message(post) {
    const row = element("article", post.system ? "system-message" : "post");
    row.dataset.post = post.id;
    row.tabIndex = -1;
    if (post.id === this.highlighted) row.classList.add("highlight");
    const content = this.content(post.html, post.emojis);
    if (post.system) {
      row.append(content);
      return row;
    }
    if (post.own) row.classList.add("own");
    else {
      const profile = button(post.author, "avatar-button", () => this.actions.profile(post.avatar), "", true);
      profile.append(avatar(this.key, post.author, post.avatar));
      row.append(profile);
    }
    const bubble = element("div", "bubble");
    const pictureOnly = post.files?.length === 1 && isImage(post.files[0]) && !isGIF(post.files[0]) &&
      !content.hasChildNodes() && !post.cards?.length && !post.reactions?.length && !post.requestedAck;
    if (pictureOnly) bubble.classList.add("picture-only");
    if (!post.own && !pictureOnly) {
      const author = button(post.author, "author", () => this.actions.profile(post.avatar));
      this.actions.tips.attach(author, post.avatar, post.statusNote);
      bubble.append(author);
    }
    if (content.hasChildNodes()) bubble.append(content);
    for (const card of post.cards || []) bubble.append(this.card(card, post.emojis));
    if (post.callInProgress) bubble.append(button("Открыть звонок", "file-chip", this.actions.call, "phone"));
    if (post.files?.length) {
      const files = element("div", "post-files");
      for (const [index, file] of post.files.entries()) {
        const item = this.attachment(file);
        item.dataset.index = index;
        files.append(item);
      }
      bubble.append(files);
    }
    if (post.reactions?.length) bubble.append(reactionList(this.key, post, this.actions));
    const meta = element("div", "post-meta");
    if (this.actions.thread || post.own) {
      const operations = element("div", "post-actions");
      if (this.actions.thread) operations.append(button(post.replies ? "Ответы · " + post.replies : "Ответить в ветке",
        "", () => this.actions.thread(post.rootID || post.id), "reply", !post.replies));
      if (post.own) {
        operations.append(button("Изменить сообщение", "", () => this.actions.edit(post), "edit", true));
        operations.append(button("Удалить сообщение", "", () => this.actions.remove(post), "trash", true));
      }
      meta.append(operations);
    }
    if (post.edited) meta.append(element("span", "", "изм."));
    meta.append(time(post.at));
    if (post.own) {
      const status = element("span", "delivery-status");
      this.delivery(status, post);
      meta.append(status);
    } else if (post.requestedAck && post.acknowledgements?.includes(this.actions.self())) {
      bubble.append(element("span", "confirmed-receipt", "Прочтение подтверждено"));
    } else if (post.requestedAck) {
      const action = button("Подтвердить прочтение", "file-chip", async () => {
        action.disabled = true;
        try {
          await this.actions.acknowledge(post);
        } finally {
          action.disabled = false;
        }
      }, "check");
      bubble.append(action);
    }
    bubble.append(meta);
    row.append(bubble);
    return row;
  }

  attachment(file) {
    const item = element("div", "post-file");
    const download = () => button(file.name, "file-chip", () => this.actions.download(file), "file");
    if (isImage(file)) {
      const open = button("Открыть " + file.name, "file-open", () => this.actions.view(file), "", true);
      const {image, toggle} = postImage(this.key, file, false, () => {
        item.closest(".bubble")?.classList.remove("picture-only");
        item.replaceChildren(download());
        fillIcons(item);
      });
      open.append(image);
      item.append(open);
      if (toggle) item.append(toggle);
    } else item.append(download());
    return item;
  }
}
