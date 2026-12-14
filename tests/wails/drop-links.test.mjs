import assert from "node:assert/strict";
import test from "node:test";
import {droppedFiles} from "../../cmd/matterleast/frontend/drop.js";
import {bareLinks} from "../../cmd/matterleast/frontend/links.js";
import {selectAttachments} from "../../cmd/matterleast/frontend/attachments.js";

test("drop preserves original files, ignores directories and obeys the attachment limit", () => {
  const file = {name: "file.txt", size: 12};
  const image = {name: "image.png", size: 100};
  const items = [
    {kind: "string"},
    {kind: "file", getAsFile: () => file},
    {kind: "file", webkitGetAsEntry: () => ({isDirectory: true})},
    {kind: "file", getAsFile: () => image},
  ];
  assert.deepEqual(droppedFiles({items}), [file, image]);
  assert.deepEqual(droppedFiles({files: [image]}), [image]);
  const selected = selectAttachments(droppedFiles({items}), 9);
  assert.equal(selected.files.length, 1);
  assert.equal(selected.files[0].blob, file);
  assert.ok(selected.notice);
});

test("bare links preserve paths and ignore filenames, mail and links with schemes", () => {
  const value = "См. chat.example.org/team/messages/@alex, (example.org:8443/path) и file.txt";
  assert.deepEqual(bareLinks(value).map(link => link.href),
    ["https://chat.example.org/team/messages/@alex", "https://example.org:8443/path"]);
  assert.deepEqual(bareLinks("user@example.org/path https://example.org/test javascript:example.org/test"), []);
});
