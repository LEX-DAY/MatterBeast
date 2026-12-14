import {button, element, fillIcons, mediaURL} from "./dom.js";

const favorites = new Map([
  ["+1","👍"], ["heart","❤️"], ["joy","😂"], ["tada","🎉"], ["eyes","👀"], ["pray","🙏"],
]);
const symbols = new Map([...favorites, ["thumbsup","👍"], ["-1","👎"], ["smile","😄"], ["fire","🔥"],
  ["white_check_mark","✅"], ["rocket","🚀"], ["ok_hand","👌"], ["clap","👏"], ["thinking_face","🤔"]]);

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
    let symbol = symbols.get(name);
    const emoji = post.emojis?.find(entry => entry.name === name);
    if (emoji) {
      symbol = element("img", "inline-emoji");
      symbol.alt = ":" + name + ":";
      symbol.src = mediaURL("emoji", key, emoji.id);
    }
    list.append(reactionButton(actions, post, name, active, symbol || ":" + name + ":", count));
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
    const groups = groupedReactions(post, actions.self());
    for (const [name, symbol] of favorites) {
      const active = groups.some(item => item.name === name && item.active);
      reactions.append(reactionButton(actions, post, name, active, symbol));
    }
    popup.append(reactions);
    const add = (label, glyph, action, cls = "") => popup.append(button(label, "menu-action " + cls, action, glyph));
    if (context) {
      if (actions.thread) add("Ответить в ветке", "reply", () => actions.thread(post.rootID || post.id));
      if (post.text) {
        const selection = document.getSelection();
        const text = row.contains(selection?.anchorNode) && row.contains(selection?.focusNode) && selection.toString();
        add(text ? "Копировать выделенное" : "Копировать текст", "copy", () => actions.copy(text || post.text));
      }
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
