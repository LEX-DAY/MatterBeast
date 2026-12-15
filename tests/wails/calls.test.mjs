import assert from "node:assert/strict";
import test from "node:test";
import {Calls, callFeatures} from "../../cmd/matterleast/frontend/calls.js";

test("screen and video indicators follow server settings and the conversation type", () => {
  const enabled = {video:true, screen:true};
  assert.deepEqual(callFeatures({kind:"D"}, enabled), {
    video: "Камера доступна", screen: "Демонстрация экрана доступна",
  });
  assert.equal(callFeatures({kind:"G"}, enabled).video, "Камера доступна только в личных чатах");
  assert.equal(callFeatures({kind:"D"}, {video:false, screen:false}).screen, "Демонстрация экрана отключена на сервере");
  assert.match(callFeatures({kind:"D"}, undefined).video, /проверьте в браузере/);
});

test("a delayed call status from the previous chat does not repaint the new one", async () => {
  const calls = Object.create(Calls.prototype);
  const previous = {key:"old", chat:{id:"first"}};
  const next = {key:"new", chat:{id:"second"}};
  let resolveStatus;
  calls.ws = {api:{CallStatus:() => new Promise(resolve => { resolveStatus = resolve; })}};
  calls.context = previous;
  calls.render = () => assert.fail("stale response rendered");
  const pending = calls.refresh();
  calls.context = next;
  resolveStatus({active:true});
  await pending;
  assert.equal(next.status, undefined);
  assert.equal(calls.timer, undefined);
});
