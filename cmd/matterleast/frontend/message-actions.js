import {errorText} from "./dom.js";
import {quotePost} from "./forward.js";

export function messageActions(ws, remove) {
  const {api, notify} = ws;
  const pending = new Set();
  const download = async file => {
    try {
      if (await api.Save(ws.key, file.id)) notify("Вложение сохранено");
    } catch (error) {
      notify(errorText(error));
    }
  };
  return {
    edit: post => ws.editPost(post), remove,
    quote: (post, text) => quotePost(ws, post, text),
    forward: post => ws.forward.open(post),
    canForward: () => ws.chat?.kind === "O",
    url: raw => api.OpenURL(raw).catch(error => notify(errorText(error))),
    download,
    view: file => ws.viewer.open(ws.key, file, () => download(file)),
    call: () => ws.calls.open(),
    self: () => ws.userID,
    tips: ws.presence.tips,
    reactions: ws.reactions,
    profile: id => ws.profiles.person(id),
    copy: text => window.runtime.ClipboardSetText(text)
      .then(ok => notify(ok ? "Скопировано" : "Не удалось скопировать текст"))
      .catch(error => notify(errorText(error))),
    acknowledge: post => ws.updatePost(post.id, "Acknowledge"),
    react: async (post, name, add) => {
      const {key, visit} = ws;
      const action = key + ":" + post.id + ":" + name;
      if (pending.has(action)) return;
      pending.add(action);
      try {
        await api.React(key, post.id, name, add);
        if (visit === ws.visit) await ws.updatePost(post.id);
      } catch (error) {
        if (visit === ws.visit) notify(errorText(error));
      } finally {
        pending.delete(action);
      }
    },
  };
}
