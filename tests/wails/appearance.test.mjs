import assert from "node:assert/strict";
import test from "node:test";
import {appearanceSettings} from "../../cmd/matterleast/frontend/appearance.js";

test("saved appearance keeps only supported preferences", () => {
  for (const size of [13, 17, 21]) {
    const saved = {theme: "system", accent: "teal", size, compact: true};
    assert.deepEqual(appearanceSettings({...saved, unrelated: "old"}), saved);
  }
});

test("missing and damaged values fall back independently", () => {
  const defaults = {theme: "dark", accent: "blue", size: 15, compact: false};
  assert.deepEqual(appearanceSettings(null), defaults);
  for (const size of [12, 22, 16.5, "17", NaN]) {
    assert.deepEqual(appearanceSettings({theme: "other", accent: [], size, compact: "false"}), defaults);
  }
  assert.deepEqual(appearanceSettings({theme: "light", size: -1}), {...defaults, theme: "light"});
});
