import {$, element, errorText} from "./dom.js";

export class ForwardDialog {
  constructor(workspace) {
    this.ws = workspace;
    this.dialog = $("forward-dialog");
    this.note = $("forward-note");
    this.filter = $("forward-filter");
    this.destination = $("forward-destination");
    this.submit = $("forward-submit");
    this.filter.oninput = () => this.render();
    $("forward-form").onsubmit = event => {
      event.preventDefault();
      this.send();
    };
  }

  close() {
    this.dialog.close();
    this.source = null;
  }

  open(post) {
    if (!this.ws.key || this.dialog.open || this.source?.sending) return;
    this.source = {id: post.id, key: this.ws.key};
    this.filter.value = "";
    $("forward-comment").value = "";
    this.note.textContent = "";
    this.render();
    this.dialog.showModal();
  }

  render() {
    const query = this.filter.value.trim().toLocaleLowerCase();
    const selected = this.destination.value;
    const chats = [...this.ws.sidebar.lookup.values()].filter(chat =>
      chat.kind === "O" && (chat.title + " " + chat.subtitle).toLocaleLowerCase().includes(query));
    const placeholder = element("option", "", "Выберите канал");
    placeholder.value = "";
    placeholder.disabled = true;
    this.destination.replaceChildren(placeholder, ...chats.map(chat => {
      const option = element("option", "", chat.title);
      option.value = chat.id;
      return option;
    }));
    this.destination.value = chats.some(chat => chat.id === selected) ? selected : "";
    this.submit.disabled = !chats.length || this.source?.sending;
    this.note.textContent = chats.length ? "" : "Открытые каналы не найдены";
  }

  async send() {
    const source = this.source;
    if (!source || source.sending || source.key !== this.ws.key || !this.destination.value) return;
    const channel = this.destination.value;
    source.sending = true;
    this.submit.disabled = true;
    this.note.textContent = "";
    try {
      const post = await this.ws.api.Forward(source.key, source.id, channel, $("forward-comment").value);
      if (source.key !== this.ws.key) return;
      if (this.source === source) this.close();
      this.ws.sent({channel}, post);
      this.ws.notify("Сообщение переслано");
    } catch (error) {
      if (this.source === source) this.note.textContent = errorText(error);
      if (source.key === this.ws.key && this.source !== source) this.ws.notify(errorText(error));
    } finally {
      source.sending = false;
      if (this.source === source) this.submit.disabled = !this.destination.value;
    }
  }
}

export function quotedText(text) {
  return text.replace(/\r\n?/g, "\n").trim().slice(0, 1000).replace(/[\uD800-\uDBFF]$/, "")
    .split("\n").map(line => "> " + line).join("\n") + "\n\n";
}

export async function quotePost(ws, post, text) {
  if (!text?.trim() || !ws.chat) return;
  const root = post.rootID || post.id;
  if (ws.root !== root) {
    const loading = ws.panel("thread", root);
    const visit = ws.panelVisit;
    await loading;
    if (visit !== ws.panelVisit || !ws.drawer.posts.has(root)) return;
  }
  ws.drafts.insert(true, quotedText(text), true);
}
