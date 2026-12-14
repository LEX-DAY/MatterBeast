import {$, button, element, errorText, fillIcons} from "./dom.js";

function serverLabel(server) {
  const url = new URL(server);
  return url.host + (url.pathname === "/" ? "" : url.pathname);
}

export function setupServers(api, current, switchTo, forget) {
  const dialog = $("servers");
  const list = $("server-list");
  const note = $("server-note");
  let busy = false;
  let visit = 0;

  function add(server = "") {
    if (busy) return;
    dialog.close();
    $("login").reset();
    $("login-note").textContent = "";
    $("login-intro").textContent = server ? "Войдите на сервер заново" : "Добавьте сервер Mattermost";
    $("server").value = server;
    $("cancel-login").hidden = !current();
    $("saved-servers").hidden = Boolean(current());
    $("workspace").hidden = true;
    $("welcome").hidden = false;
    $("login-submit").disabled = false;
    $(server ? ($("token").disabled ? "login-id" : "token") : "server").focus();
  }

  async function run(action, server) {
    if (busy) return;
    busy = true;
    list.inert = true;
    $("add-server").disabled = true;
    $("retry-server").hidden = true;
    note.classList.remove("error");
    note.textContent = "Подключение…";
    try {
      await action();
    } catch (error) {
      note.textContent = errorText(error);
      note.classList.add("error");
      if (server) {
        $("retry-server").hidden = false;
        $("retry-server").onclick = () => add(server);
      }
    } finally {
      busy = false;
      list.inert = false;
      $("add-server").disabled = false;
    }
  }

  function row(server) {
    const active = server === current()?.server;
    const container = element("div", "server-row");
    const choose = button("", "server-choice", () => run(() => switchTo(server), server));
    choose.append(element("strong", "", serverLabel(server)), element("small", "muted", active ? "Текущий сервер" : server));
    choose.disabled = active;
    container.append(choose);
    if (!active) {
      const remove = button("Забыть сервер", "icon-button", () => {
        note.classList.remove("error");
        note.textContent = "Удалить сохранённый вход на " + serverLabel(server) + "?";
        const cancel = button("Отмена", "link-button", () => { note.textContent = ""; });
        const confirm = button("Удалить", "link-button", () => run(async () => {
          await api.ForgetServer(server);
          forget(server);
          await load();
        }));
        note.append(confirm, cancel);
        cancel.focus();
      }, "trash", true);
      container.append(remove);
    }
    return container;
  }

  async function load() {
    const request = ++visit;
    list.replaceChildren();
    note.textContent = "Загружаем серверы…";
    note.classList.remove("error");
    $("retry-server").hidden = true;
    try {
      const servers = await api.Servers();
      if (request !== visit) return;
      list.replaceChildren(...servers.map(row));
      fillIcons(list);
      note.textContent = servers.length ? "" : "Нет сохранённых серверов";
      $("saved-servers").hidden = Boolean(current()) || !servers.length;
    } catch (error) {
      if (request !== visit) return;
      note.classList.add("error");
      note.textContent = errorText(error);
    }
  }

  function open() {
    if (busy) return;
    $("settings").close();
    dialog.showModal();
    load();
  }

  $("servers-button").onclick = $("manage-servers").onclick = $("saved-servers").onclick = open;
  $("add-server").onclick = () => add();
  $("cancel-login").onclick = () => {
    if ($("login-submit").disabled) return;
    $("login").reset();
    $("welcome").hidden = true;
    $("workspace").hidden = false;
    $("servers-button").focus();
  };
  return info => {
    visit++;
    dialog.close();
    $("server-list").replaceChildren();
    $("login-intro").textContent = "Войдите на свой сервер Mattermost";
    $("cancel-login").hidden = $("saved-servers").hidden = true;
    if (!info) return load();
    $("active-server").textContent = serverLabel(info.server);
    $("servers-button").title = "Серверы · " + info.server;
  };
}
