import assert from "node:assert/strict";
import test from "node:test";
import {PeerReads, deliveryState} from "../../cmd/matterleast/frontend/read-state.js";
import {Sidebar, unreadTotals} from "../../cmd/matterleast/frontend/sidebar.js";
import {Workspace} from "../../cmd/matterleast/frontend/workspace.js";

test("tab totals count messages across all conversations before filtering", () => {
  const rows = [
    {kind: "D", unread: 2}, {kind: "G", unread: 3}, {kind: "P", unread: 100},
    {kind: "O", unread: 4}, {kind: "D", unread: -1}, {kind: "P"},
  ];
  assert.deepEqual(unreadTotals(rows), {direct: 5, channels: 104, unread: 109});
  assert.deepEqual(unreadTotals([]), {direct: 0, channels: 0, unread: 0});
});

function sidebarFixture(...chats) {
  const sidebar = Object.create(Sidebar.prototype);
  sidebar.key = "session";
  sidebar.lookup = new Map(chats.map(chat => [chat.id, chat]));
  sidebar.readMarks = new Map();
  sidebar.list = {setAttribute() {}};
  sidebar.render = () => {};
  return sidebar;
}

test("pending and confirmed reads suppress stale counts while newer roots remain unread", async () => {
  const chat = {id:"chat", kind:"D", at:8, readAt:5, unread:2};
  const sidebar = sidebarFixture(chat);
  sidebar.api = {Conversations: async () => [{...chat}]};
  const sync = sidebar.sync();
  const ticket = sidebar.beginRead("chat", {id:"root", at:5});
  assert.ok(ticket, "thread activity does not prevent reading the latest root");
  assert.equal(sidebar.displayUnread(chat), 0);
  assert.equal(sidebar.beginRead("chat", {id:"root", at:5}), undefined);
  await sync;
  assert.equal(sidebar.displayUnread(sidebar.lookup.get("chat")), 0);
  sidebar.finishRead("chat", ticket, true);
  await sidebar.sync();
  assert.equal(sidebar.displayUnread(sidebar.lookup.get("chat")), 0);
  sidebar.api.Conversations = async () => [{...chat, at:10, readAt:10, unread:1}];
  await sidebar.sync();
  assert.equal(sidebar.displayUnread(sidebar.lookup.get("chat")), 1);
  assert.equal(sidebar.beginRead("chat", {id:"root", at:5}), undefined);
});

test("a failed request and explicit mark-unread restore the server count", () => {
  const chat = {id:"chat", readAt:5, unread:2};
  const sidebar = sidebarFixture(chat);
  const root = {id:"root", at:5};
  sidebar.finishRead(chat.id, sidebar.beginRead(chat.id, root), false);
  assert.equal(sidebar.displayUnread(chat), 2);
  const pending = sidebar.beginRead(chat.id, root);
  sidebar.markUnread(chat.id);
  sidebar.finishRead(chat.id, pending, true);
  assert.equal(sidebar.displayUnread(chat), 2);
});

test("opening the latest posts clears the count before the server replies", async t => {
  const document = globalThis.document;
  globalThis.document = {hidden:false, hasFocus:() => true, getElementById:() => ({
    getBoundingClientRect:() => ({width:500}),
  })};
  t.after(() => { globalThis.document = document; });
  const chat = {id:"chat", readAt:5, unread:2};
  const sidebar = sidebarFixture(chat);
  const workspace = Object.assign(Object.create(Workspace.prototype), {
    sidebar, key:sidebar.key, chat, visit:Symbol(), around:true,
    timeline:{bottom:() => true, order:[{id:"root", at:5}]},
  });
  let resolveRead;
  workspace.api = {MarkRead: () => new Promise(resolve => { resolveRead = resolve; })};
  await workspace.markRead();
  assert.equal(sidebar.displayUnread(chat), 2, "opening older history does not clear a count");
  workspace.around = false;
  const pending = workspace.markRead();
  assert.equal(sidebar.displayUnread(chat), 0);
  workspace.visit = Symbol();
  const next = {...chat, readAt:7, unread:1};
  sidebar.lookup.set(chat.id, next);
  workspace.timeline.order.push({id:"next", at:7});
  let nextReads = 0;
  workspace.api.MarkRead = async () => { nextReads++; };
  assert.equal(sidebar.displayUnread(next), 1);
  resolveRead();
  await pending;
  assert.equal(nextReads, 1, "the newer visible message is acknowledged even after reopening the chat");
  assert.equal(sidebar.displayUnread(next), 0);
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
