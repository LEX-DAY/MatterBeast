import {$, button, element, errorText, time} from "./dom.js";

export class ChatSearch {
  constructor(api, openPost) {
    this.api = api;
    this.openPost = openPost;
    this.input = $("chat-search-query");
    this.results = $("chat-search-results");
    this.status = $("chat-search-status");
    $("chat-search-form").onsubmit = event => {
      event.preventDefault();
      this.submit();
    };
  }

  open(key, chat) {
    if (key !== this.key || chat !== this.chat) {
      this.input.value = "";
      this.results.replaceChildren();
      this.status.textContent = "";
      this.key = key;
      this.chat = chat;
    }
    $("chat-search").hidden = false;
    this.input.focus({preventScroll: true});
  }

  close() {
    this.request = null;
    this.results.removeAttribute("aria-busy");
    if (this.status.textContent === "Ищем сообщения…") this.status.textContent = "";
    $("chat-search").hidden = true;
  }

  async submit() {
    const query = this.input.value.trim();
    if (!query || !this.key || !this.chat || $("chat-search").hidden) return;
    const request = this.request = Symbol();
    this.results.replaceChildren();
    this.results.setAttribute("aria-busy", "true");
    this.status.textContent = "Ищем сообщения…";
    try {
      const posts = await this.api.SearchChat(this.key, this.chat, query) || [];
      if (request !== this.request) return;
      this.status.textContent = posts.length ? "" : "Совпадений в чате нет";
      for (const post of posts) {
        const row = button("", "search-hit", () => this.openPost(post));
        row.append(element("strong", "", post.author), time(post.at, true), element("span", "", post.text));
        this.results.append(row);
      }
    } catch (error) {
      if (request === this.request) this.status.textContent = errorText(error);
    } finally {
      if (request === this.request) this.results.removeAttribute("aria-busy");
    }
  }
}
