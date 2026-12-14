import assert from "node:assert/strict";
import test from "node:test";
import {MediaPicker, reusableGrid} from "../../cmd/matterleast/frontend/media-picker.js";

test("Unicode is shared, server results stay with the original composer", () => {
  const draft = {key: "key", channel: "channel"};
  const request = {draft, started: 100, kind: "gif", seen: new Set(["id"])};
  assert.equal(reusableGrid(request, draft, 101), true);
  assert.equal(reusableGrid(request, {...draft, root: "thread"}, 101), false);
  assert.equal(reusableGrid(request, draft, 45100), false);
  const local = {...request, kind: "emoji", draft: null};
  assert.equal(reusableGrid(local, draft, 50000), true);
  assert.equal(reusableGrid({...local, term: "sun"}, draft, 101), false);
  assert.equal(reusableGrid({...local, failed: true}, draft, 101), false);
});

test("reopening joins an in-flight load but retries one discarded on a chat switch", () => {
  const draft = {};
  const request = {draft, started: 100, kind: "custom", seen: new Set(), loading: true};
  assert.equal(reusableGrid(request, draft, 120), true);
  assert.equal(reusableGrid({...request, loading: false}, draft, 150), false);
});

test("the first Unicode page only materializes the visible batch", async t => {
  const catalog = Array.from({length: 61}, (_, index) => ["1F600", "face" + index]);
  const picker = Object.create(MediaPicker.prototype);
  const requestCatalog = t.mock.method(globalThis, "fetch", async () => ({ok:true, json:async () => catalog}));
  const request = {kind: "emoji", term: "", page: 0};
  assert.equal((await picker.page(request)).length, 60);
  request.page++;
  assert.equal(requestCatalog.mock.callCount(), 1);
  assert.deepEqual(await picker.page(request), [{name: "face60", glyph: "😀"}]);
});
