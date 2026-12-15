import test from "node:test";
import assert from "node:assert/strict";
import {alertFor, alertSettings, Notifications} from "../../cmd/matterleast/frontend/notifications.js";
import {quotedText} from "../../cmd/matterleast/frontend/forward.js";
import {groupedReactions} from "../../cmd/matterleast/frontend/post-actions.js";
import {fitScale} from "../../cmd/matterleast/frontend/image-viewer.js";

import {quickList} from "../../cmd/matterleast/frontend/reaction-picker.js";
import {emojiPage} from "../../cmd/matterleast/frontend/emoji-catalog.js";
import {parseStatus} from "../../cmd/matterleast/frontend/status-tips.js";

test("quick reactions preserve order and support an empty list without duplicate or unsafe entries", () => {
  const custom = {name:"custom",id:"a".repeat(26)};
  const heart = {name:"heart",glyph:"❤️"};
  assert.deepEqual(quickList([custom,heart,custom,{name:"../bad",id:custom.id},{name:"file",id:"../id"}]),[custom,heart]);
  assert.deepEqual(quickList([]),[]);
  assert.equal(quickList(null).length,6);
  assert.equal(quickList(Array.from({length:10},(_,i)=>({name:"x"+i,glyph:"🙂"}))).length,8);
});

test("searched server emoji are paged locally without repeating the server request", async () => {
  const values = Array.from({length:61},(_,i) => ({name:"custom"+i}));
  let calls = 0;
  const api = {ServerEmojis:async (key, term, page) => {
    assert.deepEqual([key,term,page], ["session","custom",0]);
    calls++;
    return values;
  }};
  const request = {term:"custom",page:0,kind:"custom"};
  assert.equal((await emojiPage(api,"session",request)).length,60);
  request.page++;
  assert.deepEqual(await emojiPage(api,"session",request),[values[60]]);
  assert.equal(calls,1);
});

test("status notes handle Mattermost expiry, permanent status and invalid data", () => {
  const expiry = "2026-12-19T13:00:00+03:00";
  const until = Date.parse(expiry);
  const status = JSON.stringify({text:" В отпуске ",emoji:":warning:",expires_at:expiry});
  assert.deepEqual(parseStatus(status, until - 1), {text:"В отпуске",emoji:"warning",expires:until});
  assert.equal(parseStatus(status, until),null);
  assert.equal(parseStatus('{"text":"На месте","expires_at":"0001-01-01T00:00:00Z"}').expires,0);
  assert.equal(parseStatus('{"text":"Ушёл","expires_at":"invalid"}'),null);
  assert.equal(parseStatus('{"emoji":"../path"}'),null);
  assert.equal(parseStatus("not json"),null);
});

const channel = "c".repeat(26);
const change = {kind:"posted", channel, id:"post", alert:{sender:"someone", text:"message"}};
const chat = {kind:"O", title:"Announcements", notify:"all"};

test("sound, mentions, private previews and channel preferences", () => {
  const standard = alertSettings(null);
  assert.deepEqual(alertFor(change, chat, standard), {title:chat.title, body:"Новое сообщение", audible:true});
  for (const setting of [{notify:"none"}, {notify:"mention"}]) assert.equal(alertFor(change, setting, standard), null);
  assert.equal(alertFor(change, {...chat, silent:true}, standard).audible, false);
  assert.equal(alertFor(change, undefined, standard), null);
  assert.equal(alertFor(change, chat, standard, true), null);
  assert.equal(alertFor(change, chat, standard, false, true), null);
  assert.equal(alertFor(change, chat, alertSettings({mode:"off"})), null);
  assert.equal(alertFor(change, chat, alertSettings({mode:"silent"})).audible, false);
  const important = alertSettings({mode:"important", preview:true});
  assert.equal(alertFor(change, chat, important).audible, false);
  assert.equal(alertFor(change, chat, important).body, "someone · message");
  assert.equal(alertFor(change, {kind:"D", notify:"mention"}, important).audible, true);
  assert.equal(alertFor({...change,alert:{mention:true}}, {notify:"mention"}, important).audible,true);
});

test("thread replies require a server mention or desktop follower notification", () => {
  const settings = alertSettings(null);
  const reply = {...change, root:"thread"};
  assert.equal(alertFor(reply, chat, settings), null);
  assert.equal(alertFor(reply, {...chat, kind:"D"}, settings), null);
  assert.ok(alertFor({...reply, alert:{followed:true}}, {...chat, notify:"mention"}, settings));
  assert.ok(alertFor({...reply, alert:{mention:true}}, {...chat, notify:"mention"}, settings));
  assert.equal(alertFor({...reply, alert:{mention:true, followed:true}}, {...chat, notify:"none"}, settings), null);
});

test("quoted selections keep their paragraph boundaries in a thread draft", () => {
  assert.equal(quotedText(" First\r\n\r\nSecond "), "> First\n> \n> Second\n\n");
  assert.equal(quotedText("x".repeat(999) + "😀"), "> " + "x".repeat(999) + "\n\n");
});

test("per-channel mute expires, permanent mute survives reload", () => {
  const data = {mode:"other",muted:{[channel]:200,invalid:-1}};
  const settings = alertSettings(data, 100);
  assert.equal(settings.mode,"sound");
  assert.deepEqual(settings.muted,{[channel]:200});
  assert.equal(alertFor(change,chat,settings,false,false,199),null);
  assert.ok(alertFor(change,chat,settings,false,false,200));
  assert.deepEqual(alertSettings(data,201).muted,{});
  assert.equal(alertFor(change,chat,alertSettings({muted:{[channel]:-1}})),null);
});

test("repeated socket events and stale sessions do not create duplicate or actionable alerts", async () => {
  const alerts = Object.create(Notifications.prototype);
  let count = 0;
  alerts.settings = alertSettings(null);
  alerts.seen = new Set();
  alerts.targets = new Map();
  alerts.ws = {key:"old",sidebar:{lookup:new Map([[channel, chat]])},presence:{entries:new Map()},
    api:{Notify:async () => { count++; return "token"; }}};
  const first = alerts.receive(change);
  alerts.ws.key = "new";
  await Promise.all([first, alerts.receive(change), alerts.receive({...change,id:"edit",kind:"post_edited"})]);
  assert.equal(count,1);
  assert.equal(alerts.targets.size,0);
});

test("reactions are grouped per user, current user's choices are reversible", () => {
  const reactions = ["a","b","a"].map(user_id => ({user_id,emoji_name:"+1"}));
  assert.deepEqual(groupedReactions({reactions},"b"),[{name:"+1",count:2,active:true}]);
  assert.equal(groupedReactions({reactions},"c")[0].active,false);
});

test("viewer keeps native size unless constrained by the window", () => {
  assert.equal(fitScale(320,200,1200,900),1);
  assert.equal(fitScale(3200,200,800,400),.25);
  assert.equal(fitScale(300,1200,800,600),.5);
});
