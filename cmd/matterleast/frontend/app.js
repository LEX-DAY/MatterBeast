import {$, avatar, button, element, errorText, fillIcons, personName} from "./dom.js";
import {setupUpdates} from "./updates.js";
import {Workspace} from "./workspace.js";
import {setupAppearance} from "./appearance.js";
import {setupServers} from "./servers.js";

setupAppearance();
fillIcons();
const api = window.go?.main?.Desktop;
const runtime = window.runtime;
let workspace;
let session;
let updateServers;
let toastTimer;
let socketReady = false;
let resolving = false;
let resolveAgain = false;
let postAction;

function note(node, text, error = false) {
  node.textContent = text;
  node.classList.toggle("error", error);
}

function notify(text) {
  const toast = $("notice");
  clearTimeout(toastTimer);
  toast.hidden = false;
  toast.textContent = text;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 6500);
}

async function resolveLink() {
  if (resolving) {
    resolveAgain = true;
    return;
  }
  resolving = true;
  do {
    resolveAgain = false;
    let active = session;
    try {
      const server = await api.PendingServer();
      if (active !== session) continue;
      if (server && server !== active?.server) {
        const info = await api.SwitchServer(server);
        showSession(info);
        active = info;
      }
      const target = await api.ResolveLink(active?.key || "");
      if (target && active === session) await workspace.open(target.channel, target.postID, target.rootID);
    } catch (error) {
      if (active && active === session) notify(errorText(error));
      else if (!session) note($("login-note"), errorText(error), true);
    }
  } while (resolveAgain);
  resolving = false;
}

function connected(value) {
  socketReady = value;
  const status = $("identity-state");
  if (!session) {
    status.textContent = "";
    return;
  }
  status.classList.toggle("connected", value);
  status.textContent = (value ? "В сети · " : "Подключение · ") + new URL(session.server).host;
}

function showSession(info) {
  for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
  $("person").value = "";
  $("people-result").replaceChildren();
  $("notice").hidden = true;
  $("login").reset();
  session = info;
  updateServers(info);
  $("welcome").hidden = Boolean(info);
  $("workspace").hidden = !info;
  workspace.reset(info?.key || "", info?.user.id, info?.server);
  connected(false);
  if (!info) {
    $("login-submit").disabled = false;
    $("server").focus();
    return;
  }
  const name = personName(info.user);
  $("identity-name").textContent = name;
  $("identity-avatar").replaceChildren(avatar(info.key, name, info.user.id));
  workspace.presence.tips.attach($("identity-name"), info.user.id, info.user.props?.customStatus);
  $("settings-server").textContent = info.server;
  if (info.notice) notify(info.notice);
  workspace.sidebar.sync();
  api.Connection(info.key).then(value => {
    if (session === info) connected(value);
  }).catch(() => {
    if (session === info) connected(false);
  });
}

function setupLogin() {
  $("login-mode").onclick = () => {
    const token = $("token-fields").hidden;
    $("password-fields").hidden = token;
    $("token-fields").hidden = !token;
    for (const id of ["login-id", "password", "code"]) $(id).disabled = token;
    $("token").disabled = !token;
    $("login-mode").textContent = token ? "Войти с паролем" : "Войти с токеном";
    $(token ? "token" : "login-id").focus();
  };
  $("login").onsubmit = async event => {
    event.preventDefault();
    const submit = $("login-submit");
    if (submit.disabled) return;
    const data = new FormData(event.currentTarget);
    note($("login-note"), "Выполняем вход…");
    submit.disabled = true;
    try {
      const info = await api.Login(...["server", "login", "password", "code", "token"].map(key => data.get(key) || ""));
      showSession(info);
      note($("login-note"), "");
      resolveLink();
    } catch (error) {
      note($("login-note"), errorText(error), true);
    } finally {
      submit.disabled = false;
    }
  };
}

function setupDialogs() {
  for (const control of document.querySelectorAll("[data-close]")) {
    control.onclick = () => control.closest("dialog").close();
  }
  $("new-chat").onclick = () => $("people").showModal();
  $("settings-button").onclick = () => $("settings").showModal();
  if (navigator.platform.toLowerCase().includes("mac")) $("register").hidden = true;
  $("register").onclick = async () => {
    try {
      await api.RegisterProtocol();
      $("settings").close();
      notify("MatterBeast зарегистрирован для ссылок mattermost://");
    } catch (error) {
      $("settings").close();
      notify(errorText(error));
    }
  };
  $("logout").onclick = async () => {
    const active = session;
    try {
      await api.Logout(active.key);
      workspace.drafts.forget(active.server);
      showSession(null);
      $("server").value = active.server;
    } catch (error) {
      $("settings").close();
      notify(errorText(error));
    }
  };
  $("person-search").onsubmit = async event => {
    event.preventDefault();
    const active = session;
    const submit = event.currentTarget.querySelector(".primary");
    const results = $("people-result");
    results.textContent = "Ищем пользователей…";
    submit.disabled = true;
    try {
      const query = $("person").value;
      const users = (await api.SearchPeople(active.key, query) || []).filter(user => user.id !== active.user.id);
      if (session !== active) return;
      results.replaceChildren();
      if (!users.length) results.textContent = "Пользователи не найдены";
      for (const user of users) {
        const name = personName(user);
        const row = button("", "chat-row", async () => {
          row.disabled = true;
          try {
            const chat = await api.Direct(active.key, user.id);
            if (session !== active) return;
            $("people").close();
            workspace.open(chat);
          } catch (error) {
            results.prepend(element("p", "notice error", errorText(error)));
          } finally {
            row.disabled = false;
          }
        });
        const text = element("span", "chat-copy");
        const label = element("span", "chat-name", name);
        workspace.presence.tips.attach(label, user.id, user.props?.customStatus);
        text.append(label, element("span", "chat-preview", "@" + user.username));
        row.append(avatar(active.key, name, user.id), text);
        results.append(row);
      }
    } catch (error) {
      results.textContent = errorText(error);
    } finally {
      submit.disabled = false;
    }
  };
}

function openDeleteDialog(post) {
  postAction = {id: post.id, key: session.key};
  note($("post-dialog-note"), "Сообщение исчезнет из переписки");
  $("post-dialog").showModal();
}

function setupPostDialog() {
  $("post-form").onsubmit = async event => {
    event.preventDefault();
    const {id, key} = postAction;
    const submit = $("post-submit");
    submit.disabled = true;
    try {
      await api.Delete(key, id);
      if (key === session?.key) workspace.remove(id);
      $("post-dialog").close();
    } catch (error) {
      note($("post-dialog-note"), errorText(error), true);
    } finally {
      submit.disabled = false;
    }
  };
}

async function start() {
  if (!api || !runtime) {
    note($("login-note"), "Откройте MatterBeast из установленного приложения", true);
    return;
  }
  workspace = new Workspace(api, notify, openDeleteDialog);
  updateServers = setupServers(api, () => session, async server => {
    showSession(await api.SwitchServer(server));
    await resolveLink();
  }, server => workspace.drafts.forget(server));
  api.Version().then(version => { $("app-version").textContent = "MatterBeast · v" + version; })
    .catch(() => { $("app-version").textContent = "MatterBeast"; });
  setupUpdates(api);
  setupLogin();
  setupDialogs();
  setupPostDialog();
  runtime.EventsOn("desktop:link", resolveLink);
  runtime.EventsOn("desktop:logout-warning", () => notify("Локальный сеанс закрыт. Сервер не подтвердил выход"));
  runtime.EventsOn("desktop:change", (key, change) => {
    if (session?.key === key) workspace.changed(change);
  });
  runtime.EventsOn("desktop:connection", (key, ready) => {
    if (session?.key !== key) return;
    connected(ready);
    if (ready) {
      workspace.sidebar.sync();
      workspace.presence.refresh(true);
      workspace.reads.refresh();
      workspace.calls.refresh(workspace.calls.dialog.open);
      workspace.refresh();
      workspace.refreshPanel();
    }
  });
  document.addEventListener("keydown", event => {
    if (!session || $("workspace").hidden || document.querySelector("dialog[open]")) return;
    if ((event.ctrlKey || event.metaKey) && event.code === "KeyF" && workspace.chat) {
      event.preventDefault();
      workspace.showSearch();
    }
    if ((event.ctrlKey || event.metaKey) && event.code === "KeyK") {
      event.preventDefault();
      workspace.drafts.picker.close();
      $("workspace").classList.remove("chat-open");
      $("filter").focus();
    }
    if (event.key === "Escape") {
      if (workspace.drafts.picker.opened) workspace.drafts.picker.close(true);
      else if (!$("drawer").hidden) workspace.closePanel(true);
    }
  });
  setInterval(() => {
    if (!session) return;
    if (!socketReady) {
      workspace.refresh();
      workspace.refreshPanel();
    }
  }, 15000);
  setInterval(() => {
    if (!session || document.hidden) return;
    workspace.presence.refresh(true);
    workspace.reads.refresh();
  }, 30000);
  setInterval(() => { if (session) workspace.sidebar.sync(); }, 60000);
  note($("login-note"), "Восстанавливаем сеанс…");
  try {
    const info = await api.Restore();
    showSession(info);
    note($("login-note"), "");
  } catch (error) {
    showSession(null);
    note($("login-note"), errorText(error), true);
  }
  await resolveLink();
}

start();
