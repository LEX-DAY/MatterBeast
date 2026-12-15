import assert from "node:assert/strict";
import test from "node:test";
import {setupUpdates} from "../../cmd/matterleast/frontend/updates.js";

async function updatePage(t, autoInstall, fail = false) {
  const document = globalThis.document;
  const setInterval = globalThis.setInterval;
  const nodes = new Map();
  globalThis.document = {getElementById(id) {
    if (!nodes.has(id)) nodes.set(id, {});
    return nodes.get(id);
  }};
  globalThis.setInterval = () => {};
  t.after(() => {
    globalThis.document = document;
    globalThis.setInterval = setInterval;
  });
  const calls = [];
  setupUpdates({
    CheckUpdate: async () => "0.3.4",
    CanInstallUpdate: async () => autoInstall,
    InstallUpdate: async version => {
      calls.push(["install", version]);
      if (fail) throw new Error("Не удалось запустить установщик");
    },
    DownloadUpdate: async version => { calls.push(["save", version]); return true; },
  });
  await new Promise(resolve => setImmediate(resolve));
  return {nodes, calls, button: nodes.get("get-update")};
}

test("Update uses a single click to install on Windows and prevents repeated activation", async t => {
  const {nodes, calls, button} = await updatePage(t, true);
  assert.match(button.textContent, /^Обновить/);
  assert.equal(nodes.get("update-restart").hidden, false);
  await button.onclick();
  await button.onclick();
  assert.deepEqual(calls, [["install", "0.3.4"]]);
  assert.equal(button.disabled, true);
});

test("installer failure allows a retry and shows the reason", async t => {
  const {nodes, calls, button} = await updatePage(t, true, true);
  await button.onclick();
  assert.deepEqual(calls, [["install", "0.3.4"]]);
  assert.equal(button.disabled, false);
  assert.match(nodes.get("update-status").textContent, /Не удалось запустить/);
});

test("unsupported installs still save the verified package", async t => {
  const {nodes, calls, button} = await updatePage(t, false);
  assert.match(button.textContent, /^Скачать/);
  assert.equal(nodes.get("update-restart").hidden, true);
  await button.onclick();
  assert.deepEqual(calls, [["save", "0.3.4"]]);
  assert.equal(button.disabled, false);
});
