import assert from "node:assert/strict";
import test from "node:test";
import {formattedSelection, insideCodeFence} from "../../cmd/matterleast/frontend/format.js";

test("block formatting keeps indentation and handles existing fences", () => {
  const snippet = "    nested\n```";
  const value = "Before " + snippet + " after";
  assert.deepEqual(formattedSelection("block", value, 7, 7 + snippet.length), {
    before: "\n\n````\n", selected: snippet, after: "\n````\n\n",
  });
});

test("inline code can contain a backtick and multiline selections use a block", () => {
  assert.deepEqual(formattedSelection("inline", "`key`", 0, 5), {before: "`` ", selected: "`key`", after: " ``"});
  assert.equal(formattedSelection("inline", "one\ntwo", 0, 7).before, "```\n");
});

test("Enter is handled as a line break inside code and normal outside of it", () => {
  const draft = "````go\nline one\n```\nline two\n````\nDone";
  assert.equal(insideCodeFence(draft, draft.indexOf("line two") + 4), true);
  assert.equal(insideCodeFence(draft, draft.indexOf("\nDone")), true);
  assert.equal(insideCodeFence(draft, draft.length), false);
  assert.equal(insideCodeFence("~~~go\n  line", 12), true);
});
