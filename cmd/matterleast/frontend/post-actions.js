import {button, element, fillIcons} from "./dom.js";
import {reactionSymbol} from "./reaction-picker.js";

export function groupedReactions(post, user) {
  const groups = new Map();
  for (const reaction of post.reactions || []) {
    const name = reaction.emoji_name;
    if (!name || !reaction.user_id) continue;
    if (!groups.has(name)) groups.set(name, new Set());
    groups.get(name).add(reaction.user_id);
  }
  return [...groups].map(([name, users]) => ({name, count: users.size, active: users.has(user)}));
}

function reactionButton(actions, post, name, active, symbol, count = 0) {
  const control = button("", "reaction", async () => {
    control.disabled = true;
    try { await actions.react(post, name, !active); }
    finally { control.disabled = false; }
  });
  control.setAttribute("aria-pressed", String(active));
  control.title = (active ? "Снять реакцию " : "Добавить реакцию ") + ":" + name + ":";
  control.setAttribute("aria-label", control.title + (count ? " · " + count : ""));
  control.append(symbol);
  if (count) control.append(element("small", "", String(count)));
  return control;
}

export function reactionList(key, post, actions) {
  const list = element("div", "reactions");
  for (const {name, count, active} of groupedReactions(post, actions.self())) {
    const emoji = post.emojis?.find(entry => entry.name === name) ||
      actions.reactions.quick.find(item => item.name === name) || {name};
    list.append(reactionButton(actions, post, name, active, reactionSymbol(key, emoji), count));
  }
  return list;
}

// One floating toolbar per timeline. No extra per-message hover controls.
export function setupPostActions(timeline) {
  const {node, actions} = timeline;
  const popup = element("div", "post-popup");
  popup.hidden = true;
  popup.setAttribute("role", "group");
  popup.setAttribute("aria-label", "Действия с сообщением");
  document.body.append(popup);
  let current, locked, timer;
  function close() {
    clearTimeout(timer);
    current = null;
    locked = false;
    popup.hidden = true;
    popup.replaceChildren();
  }
  function show(row, context) {
    const post = timeline.posts.get(row.dataset.post);
    if (!post || !row.isConnected || post.system || (locked && !context)) return;
    close();
    current = row;
    locked = Boolean(context);
    const reactions = element("div", "quick-reactions");
    const active = groupedReactions(post, actions.self()).filter(group => group.active).map(group => group.name);
    for (const item of actions.reactions.quick) {
      reactions.append(reactionButton(actions, post, item.name, active.includes(item.name), reactionSymbol(timeline.key, item)));
    }
    const addReaction = button("Добавить реакцию", "reaction add-reaction", () => {
      actions.reactions.open((name, add) => {
        if (timeline.posts.has(post.id)) actions.react(post, name, add);
      }, active);
    }, "addReaction", true);
    addReaction.setAttribute("aria-haspopup", "dialog");
    reactions.append(addReaction);
    popup.append(reactions);
    const add = (label, glyph, action, cls = "") => popup.append(button(label, "menu-action " + cls, action, glyph));
    if (context) {
      if (actions.thread) add("Ответить в ветке", "reply", () => actions.thread(post.rootID || post.id));
      if (post.text || post.cards?.length) {
        const selection = document.getSelection();
        const text = row.contains(selection?.anchorNode) && row.contains(selection?.focusNode) && selection.toString();
        const quote = text || post.text || [...row.querySelectorAll(".message-card")].map(card => card.innerText).join("\n");
        if (quote) {
          add("Ответить с цитатой", "quote", () => actions.quote(post, quote));
          add(text ? "Копировать выделенное" : "Копировать текст", "copy", () => actions.copy(quote));
        }
      }
      if (actions.canForward()) add("Переслать", "arrow", () => actions.forward(post));
      const file = post.files?.[Number(context.target?.closest(".post-file")?.dataset.index || 0)];
      if (file) add("Сохранить файл", "file", () => actions.download(file));
      if (post.avatar) add("Профиль автора", "group", () => actions.profile(post.avatar));
      if (post.own) {
        add("Изменить", "edit", () => actions.edit(post));
        add("Удалить", "trash", () => actions.remove(post), "danger");
      }
    }
    fillIcons(popup);
    popup.hidden = false;
    const box = row.querySelector(".bubble").getBoundingClientRect();
    const x = context?.clientX || (post.own ? box.right - popup.offsetWidth : box.left);
    const edge = box.top > popup.offsetHeight + 8 ? box.top - popup.offsetHeight + 4 : box.bottom - 4;
    const y = context?.clientY || edge;
    popup.style.left = Math.max(6, Math.min(innerWidth - popup.offsetWidth - 6, x)) + "px";
    popup.style.top = Math.max(6, Math.min(innerHeight - popup.offsetHeight - 6, y)) + "px";
    if (context) popup.querySelector("button").focus({preventScroll:true});
  }
  function leave() {
    clearTimeout(timer);
    if (!locked) timer = setTimeout(close, 190);
  }
  node.addEventListener("pointerover", event => {
    if (event.pointerType === "touch" || locked) return;
    const row = event.target.closest(".bubble")?.closest(".post");
    if (!row) return;
    clearTimeout(timer);
    if (row !== current) timer = setTimeout(() => show(row), 240);
  });
  node.addEventListener("pointerout", event => {
    if (!event.target.closest(".bubble")?.contains(event.relatedTarget)) leave();
  });
  node.addEventListener("contextmenu", event => {
    const row = event.target.closest(".post");
    if (row) {event.preventDefault(); show(row, event);}
  });
  popup.onpointerenter = () => clearTimeout(timer);
  popup.onpointerleave = leave;
  popup.onclick = close;
  document.addEventListener("pointerdown", event => { if (!popup.contains(event.target)) close(); });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && current) {
      if (locked) { event.stopImmediatePropagation(); current.focus({preventScroll:true}); }
      close();
    }
  }, true);
  node.addEventListener("scroll", close);
  window.addEventListener("resize", close);
  window.addEventListener("blur", close);
  return close;
}
