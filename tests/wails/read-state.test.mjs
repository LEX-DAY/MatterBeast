import assert from "node:assert/strict";
import test from "node:test";
import {PeerReads, deliveryState} from "../../cmd/matterleast/frontend/read-state.js";
import {Sidebar, unreadTotals} from "../../cmd/matterleast/frontend/sidebar.js";

test("tab totals count messages across all conversations before filtering", () => {
  const rows = [
    {kind: "D", unread: 2}, {kind: "G", unread: 3}, {kind: "P", unread: 100},
    {kind: "O", unread: 4}, {kind: "D", unread: -1}, {kind: "P"},
  ];
  assert.deepEqual(unreadTotals(rows), {direct: 5, channels: 104, unread: 109});
  assert.deepEqual(unreadTotals([]), {direct: 0, channels: 0, unread: 0});
});

test("a sidebar request in flight cannot undo a read or hide a later message", async () => {
  const sidebar = Object.create(Sidebar.prototype);
  const chat = {id: "chat", kind: "D", at: 5, unread: 2};
  const next = {id: "next", kind: "D", at: 5, unread: 1};
  sidebar.key = "session";
  sidebar.lookup = new Map([[chat.id, chat], [next.id, next]]);
  sidebar.list = {setAttribute() {}};
  sidebar.render = () => {};
  const snapshot = [{...chat}, {...next, at: 8, unread: 1}];
  sidebar.api = {Conversations: async () => snapshot};
  const sync = sidebar.sync();
  sidebar.read("chat", 5);
  sidebar.read("next", 5);
  await sync;
  sidebar.read("next", 5);
  assert.equal(sidebar.lookup.get("chat").unread, 0);
  assert.equal(sidebar.lookup.get("next").unread, 1);
});

test("a read marker covers only earlier root posts and never replaces an explicit acknowledgement", () => {
  const state = {viewedAt: 10, readThrough: 15};
  assert.equal(deliveryState({at: 10}, state)[0], "opened");
  assert.equal(deliveryState({at: 15}, state)[0], "read");
  assert.equal(deliveryState({at: 16}, state)[0], "sent");
  assert.equal(deliveryState({at: 10, rootID: "parent"}, state)[0], "sent");
  assert.equal(deliveryState({at: 10, acknowledgements: ["peer"]}, state)[0], "confirmed");
  assert.equal(deliveryState({at: 10}, undefined)[0], "sent");
});

test("read progress survives a transient error and late responses cannot leak between chats", async t => {
  globalThis.document = {hidden: false};
  t.after(() => { delete globalThis.document; });
  let state;
  const timeline = {order: [{at: 15, own: true}], peerView(value) { state = value; }};
  const api = {async PeerReadState() { return {viewedAt: 0, readThrough: 15}; }};
  const reads = new PeerReads(api, timeline, {peerView() {}});
  reads.reset("key", "me");
  const chat = {id: "chat", peer: "peer"};
  reads.open(chat);
  await reads.refresh();
  assert.equal(state.readThrough, 15);
  assert.equal(reads.pending(), false);
  timeline.order.push({own: true, at: 20});
  api.PeerReadState = async () => { throw new Error("offline"); };
  await reads.refresh();
  assert.equal(state.readThrough, 15);
  api.PeerReadState = async () => ({viewedAt: 20, readThrough: 0});
  const pending = reads.refresh();
  reads.open({id: "another", peer: "other"});
  await pending;
  assert.equal(state, undefined);
  reads.open(chat);
  assert.equal(state.readThrough, 15);
  assert.equal(state.viewedAt, 0);
  reads.reset("second", "me");
  reads.open(chat);
  assert.equal(state, undefined);
});
