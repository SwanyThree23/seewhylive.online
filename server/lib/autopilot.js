'use strict';
// 🤖 Autopilot (premium): the host's own "when this happens, do that" rules,
// run by the server in every room they host, so routine jobs happen on time
// without anyone tapping anything. The host's AI can also write the rules
// from a plain description, and write short chat lines for them.
//
// When (trigger)                 Do (action)
//   live_start   I go live          chat       post a message (as 🤖 Autopilot)
//   every        every N minutes    ai_chat    the AI writes a short message
//   viewer_join  someone joins      spotlight  show one of my products
//   keyword      chat says a word   offer      start a live-only offer
//   gift         a gift arrives     pin_link   pin a link above the chat
//   viewers_reach N people watching telegram   post to my Telegram channels
//   live_end     I end the show                whisper    privately message the person
//                                                          who said the word / just joined
//
// Limits: 20 rules per host; each rule waits between firings (see GAP_MS);
// at most 40 actions per room per hour; at most 3 Telegram posts per show.
// Messages always say they come from Autopilot, and the AI never sees chat
// (only the show title, the host's own prompt and a viewer's display name).
// The host's plan is checked every time a rule fires.
//
// deps: { db, now(), canUse(creatorId), run(roomId, creatorId, action, ctx) → Promise, ai: { write(creatorId, roomId, prompt, ctx) → Promise<text>, draft(text) → Promise<json> } | null, logger }

var crypto = require('crypto');

var MAX_RULES = 20;
var HOURLY_CAP = 40;
var TELEGRAM_PER_SHOW = 3;
var GAP_MS = { keyword: 30000, gift: 10000, viewer_join: 15000 };
var GREET_MAX = 5;
var WHISPER_HOURLY = 300;   // private replies per room per hour (each person once per rule per show)

var TRIGGERS = {
  live_start: { label: 'I go live' },
  after: { label: 'Some minutes into the show' },
  every: { label: 'Every few minutes while live' },
  viewer_join: { label: 'Someone joins' },
  keyword: { label: 'Chat says a word' },
  gift: { label: 'A gift arrives' },
  viewers_reach: { label: 'Viewers reach a number' },
  live_end: { label: 'I end the show' },
  before_show: { label: 'Before a scheduled show' },
  replay_ready: { label: 'My replay is up' },
};
var PLATFORM_DAILY_CAP = 6; // posts a day per host from rules that run outside live rooms
var ACTIONS = {
  chat: { label: 'Post a chat message' },
  ai_chat: { label: 'AI writes a chat message' },
  spotlight: { label: 'Show a product' },
  offer: { label: 'Start a live-only offer' },
  pin_link: { label: 'Pin a link' },
  telegram: { label: 'Post to my Telegram' },
  open_page: { label: 'Open a web page for everyone' },
  shuffle_tables: { label: 'Mix the lounge tables' },
  speak: { label: 'Say it out loud' },
  send_to_room: { label: 'Send everyone to another live room' },
  whisper: { label: 'Send them a private message' },
};
// Languages a chat message can also be posted in (the AI translates).
var LANGS = { en: 'English', es: 'Spanish', fr: 'French', pt: 'Portuguese', de: 'German', ar: 'Arabic', ru: 'Russian', hi: 'Hindi', zh: 'Chinese', ja: 'Japanese', ko: 'Korean', it: 'Italian' };

function text(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max); }
function int(v, lo, hi) { var n = Math.round(Number(v)); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; }

// → { trigger, action } cleaned, or { error }
function cleanRule(r) {
  r = r || {};
  var t = r.trigger || {}, a = r.action || {};
  var trig = { type: String(t.type || '') };
  if (!TRIGGERS[trig.type]) return { error: 'Pick when it should happen' };
  if (trig.type === 'before_show') { trig.minutes = int(t.minutes, 5, 1440); if (trig.minutes == null) return { error: '"Before a scheduled show" is 5 minutes to 24 hours' }; }
  if (trig.type === 'after') { trig.minutes = int(t.minutes, 1, 240); if (trig.minutes == null) return { error: '"Into the show" is 1 to 240 minutes' }; }
  if (trig.type === 'every') { trig.minutes = int(t.minutes, 5, 120); if (trig.minutes == null) return { error: '"Every" is 5 to 120 minutes' }; }
  if (trig.type === 'keyword') { trig.word = text(t.word, 30).toLowerCase().replace(/^#/, ''); if (!/^[\p{L}\p{N}][\p{L}\p{N} '-]{0,29}$/u.test(trig.word)) return { error: 'The chat word is 1-30 letters or numbers' }; }
  if (trig.type === 'gift') trig.minCents = int(t.minCents == null ? 0 : t.minCents, 0, 10000000) || 0;
  if (trig.type === 'viewers_reach') { trig.count = int(t.count, 2, 1000000); if (trig.count == null) return { error: 'Pick a number of viewers (2 or more)' }; }
  var act = { type: String(a.type || '') };
  if (!ACTIONS[act.type]) return { error: 'Pick what it should do' };
  if (act.type === 'chat') {
    act.text = text(a.text, 280); if (!act.text) return { error: 'Write the message' };
    var langs = Array.isArray(a.langs) ? a.langs.map(String).filter(function(l, i, all) { return LANGS[l] && all.indexOf(l) === i; }) : [];
    if (langs.length > 4) return { error: 'Up to 4 extra languages' };
    if (langs.length) act.langs = langs;
  }
  if (act.type === 'ai_chat') { act.prompt = text(a.prompt, 200); if (!act.prompt) return { error: 'Tell the AI what to write' }; }
  if (act.type === 'spotlight') { act.linkId = text(a.linkId, 64); act.keyword = text(a.keyword, 20).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'LINK'; if (!act.linkId) return { error: 'Pick a product' }; }
  if (act.type === 'offer') {
    act.text = text(a.text, 80); act.code = text(a.code, 24).toUpperCase(); act.minutes = int(a.minutes, 1, 240);
    if (!act.text) return { error: 'Say what the offer is' };
    if (act.code && !/^[A-Z0-9-]{2,24}$/.test(act.code)) return { error: 'The code is 2-24 letters, numbers or dashes' };
    if (act.minutes == null) return { error: 'Pick how long the offer lasts (1-240 minutes)' };
  }
  if (act.type === 'pin_link') {
    act.title = text(a.title, 60); act.url = text(a.url, 500);
    if (!/^https:\/\/[^\s/@]+\.[^\s/@]+/i.test(act.url)) return { error: 'The link must start with https://' };
  }
  if (act.type === 'telegram') {
    act.text = text(a.text, 500); if (!act.text) return { error: 'Write the Telegram post' };
    if (a.photoId) { act.photoId = text(a.photoId, 16); if (!/^[a-f0-9]{16}$/.test(act.photoId)) return { error: 'Pick the photo again' }; }
  }
  if (act.type === 'speak') {
    act.text = text(a.text, 200); if (!act.text) return { error: 'Write what Autopilot should say' };
    act.lang = LANGS[a.lang] ? String(a.lang) : 'en';
    var sl = Array.isArray(a.langs) ? a.langs.map(String).filter(function(l, i, all) { return LANGS[l] && l !== act.lang && all.indexOf(l) === i; }) : [];
    if (sl.length > 4) return { error: 'Up to 4 extra languages' };
    if (sl.length) act.langs = sl;
  }
  if (act.type === 'send_to_room') {
    act.to = text(a.to, 300);
    if (!require('./roomSend').parseTarget(act.to)) return { error: 'Paste the other room\u2019s link or code' };
  }
  if (act.type === 'whisper') {
    act.text = text(a.text, 280); if (!act.text) return { error: 'Write the private message' };
    if (a.url) { act.url = text(a.url, 500); if (!/^https:\/\/[^\s/@]+\.[^\s/@]+/i.test(act.url)) return { error: 'The link must start with https://' }; }
    if (trig.type !== 'keyword' && trig.type !== 'viewer_join') return { error: 'A private message goes to one person: use it with "Chat says a word" or "Someone joins"' };
  }
  if (act.type === 'open_page') {
    act.url = text(a.url, 500); act.title = text(a.title, 60);
    if (!/^https:\/\/[^\s/@]+\.[^\s/@]+/i.test(act.url)) return { error: 'The page must start with https://' };
  }
  if (trig.type === 'before_show' && act.type !== 'telegram') return { error: 'Before a scheduled show, Autopilot can post to your Telegram' };
  if (trig.type === 'replay_ready' && act.type !== 'telegram') return { error: 'When a replay is up, Autopilot can post it to your Telegram' };
  if (trig.type === 'live_end' && ['spotlight', 'offer', 'pin_link', 'ai_chat', 'open_page', 'shuffle_tables', 'speak'].indexOf(act.type) >= 0) return { error: 'After the show ends, only a chat message or a Telegram post makes sense' };
  return { trigger: trig, action: act, name: text(r.name, 60) };
}

// "Welcome {name}!" → filled in. Only these names, nothing else.
function fill(tpl, ctx) {
  return String(tpl || '').replace(/\{(name|title|viewers|host|when)\}/g, function(_, k) { return ctx && ctx[k] != null && ctx[k] !== '' ? String(ctx[k]) : ({ name: 'everyone', title: 'the show', host: 'your host', when: 'soon' }[k] || ''); }).replace(/\s+/g, ' ').trim();
}
function names(list) {
  var l = list.slice(0, GREET_MAX);
  var more = list.length - l.length;
  if (more > 0) return l.join(', ') + ' and ' + more + ' more';
  return l.length <= 1 ? (l[0] || '') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
}

function create(deps) {
  var db = deps.db, now = deps.now || Date.now, log = deps.logger || console;
  db.exec('CREATE TABLE IF NOT EXISTS autopilot_rules (id TEXT PRIMARY KEY, creator_id TEXT NOT NULL, name TEXT, trig TEXT NOT NULL, act TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, fired INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);' +
    'CREATE INDEX IF NOT EXISTS idx_autopilot_creator ON autopilot_rules(creator_id);' +
    // Rules that run outside live rooms remember what they already did, across restarts.
    'CREATE TABLE IF NOT EXISTS autopilot_done (rule_id TEXT NOT NULL, ref TEXT NOT NULL, creator_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (rule_id, ref));');
  var shows = new Map();      // roomId → runtime state
  var logs = new Map();       // creatorId → recent actions (newest first)

  function view(r) { return { id: r.id, name: r.name || '', trigger: JSON.parse(r.trig), action: JSON.parse(r.act), enabled: !!r.enabled, fired: r.fired, createdAt: r.created_at }; }
  function rules(creatorId) { return db.prepare('SELECT * FROM autopilot_rules WHERE creator_id = ? ORDER BY created_at ASC').all(String(creatorId)).map(view); }
  function add(creatorId, body) {
    if (rules(creatorId).length >= MAX_RULES) return { ok: false, error: 'Up to ' + MAX_RULES + ' rules. Delete one first.' };
    var c = cleanRule(body); if (c.error) return { ok: false, error: c.error };
    var id = crypto.randomBytes(8).toString('hex');
    db.prepare('INSERT INTO autopilot_rules (id, creator_id, name, trig, act, enabled, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)').run(id, String(creatorId), c.name, JSON.stringify(c.trigger), JSON.stringify(c.action), now());
    return { ok: true, rule: view(db.prepare('SELECT * FROM autopilot_rules WHERE id = ?').get(id)) };
  }
  function update(creatorId, id, body) {
    var r = db.prepare('SELECT * FROM autopilot_rules WHERE id = ? AND creator_id = ?').get(String(id), String(creatorId));
    if (!r) return { ok: false, status: 404, error: 'Not found' };
    if (body && Object.keys(body).length === 1 && 'enabled' in body) {
      db.prepare('UPDATE autopilot_rules SET enabled = ? WHERE id = ?').run(body.enabled ? 1 : 0, r.id);
    } else {
      var cur = view(r);
      var c = cleanRule({ name: body.name != null ? body.name : cur.name, trigger: body.trigger || cur.trigger, action: body.action || cur.action });
      if (c.error) return { ok: false, error: c.error };
      db.prepare('UPDATE autopilot_rules SET name = ?, trig = ?, act = ? WHERE id = ?').run(c.name, JSON.stringify(c.trigger), JSON.stringify(c.action), r.id);
    }
    return { ok: true, rule: view(db.prepare('SELECT * FROM autopilot_rules WHERE id = ?').get(r.id)) };
  }
  function remove(creatorId, id) { return db.prepare('DELETE FROM autopilot_rules WHERE id = ? AND creator_id = ?').run(String(id), String(creatorId)).changes > 0; }
  function recent(creatorId) { return (logs.get(String(creatorId)) || []).slice(0, 30); }
  function note(creatorId, entry) {
    var k = String(creatorId), l = logs.get(k) || [];
    l.unshift(entry); if (l.length > 50) l.length = 50; logs.set(k, l);
  }

  // ── firing ──
  function fire(roomId, rule, ctx) {
    var s = shows.get(roomId);
    if (!s || s.paused) return Promise.resolve(false);
    var t = now();
    if (!deps.canUse(s.creatorId)) return Promise.resolve(false);
    s.hour = s.hour.filter(function(x) { return t - x < 3600000; });
    var priv = rule.action.type === 'whisper';
    if (priv) {
      s.whisperHour = s.whisperHour.filter(function(x) { return t - x < 3600000; });
      if (s.whisperHour.length >= WHISPER_HOURLY) return Promise.resolve(false);
    } else if (s.hour.length >= HOURLY_CAP) { note(s.creatorId, { at: t, rule: rule.id, name: rule.name, ok: false, said: 'Skipped: 40 actions this hour already' }); return Promise.resolve(false); }
    if (rule.action.type === 'telegram') { if (s.telegram >= TELEGRAM_PER_SHOW) return Promise.resolve(false); s.telegram++; }
    if (priv) s.whisperHour.push(t); else s.hour.push(t);
    s.last.set(rule.id, t);
    var c = Object.assign({ title: s.title, host: s.hostName, viewers: s.viewers }, ctx || {});
    return Promise.resolve().then(function() { return deps.run(roomId, s.creatorId, rule.action, c); }).then(function(out) {
      db.prepare('UPDATE autopilot_rules SET fired = fired + 1 WHERE id = ?').run(rule.id);
      note(s.creatorId, { at: t, rule: rule.id, name: rule.name || ACTIONS[rule.action.type].label, ok: true, said: out && out.said ? String(out.said).slice(0, 200) : ACTIONS[rule.action.type].label });
      return true;
    }, function(e) {
      note(s.creatorId, { at: t, rule: rule.id, name: rule.name || ACTIONS[rule.action.type].label, ok: false, said: 'Didn\u2019t work: ' + String(e && e.message || e).slice(0, 120) });
      log.warn('[autopilot] ' + rule.action.type + ' failed: ' + (e && e.message));
      return false;
    });
  }
  function live(roomId) { var s = shows.get(roomId); return s ? rules(s.creatorId).filter(function(r) { return r.enabled; }) : []; }
  function gapOk(s, rule, ms) { var l = s.last.get(rule.id); return !l || now() - l >= ms; }

  function onLive(roomId, info) {
    if (!info || !info.creatorId || !deps.canUse(info.creatorId)) return;
    shows.set(roomId, { creatorId: String(info.creatorId), hostName: text(info.hostName, 40), title: text(info.title, 120), started: now(), last: new Map(), hour: [],
      reached: new Set(), greeted: new Set(), pending: [], viewers: 0, telegram: 0, paused: false, whispered: new Set(), whisperHour: [] });
    live(roomId).filter(function(r) { return r.trigger.type === 'live_start'; }).forEach(function(r) { fire(roomId, r, {}); });
  }
  function onJoin(roomId, who, viewers) {
    var s = shows.get(roomId); if (!s) return;
    s.viewers = viewers || s.viewers;
    live(roomId).forEach(function(r) {
      if (r.trigger.type === 'viewers_reach' && s.viewers >= r.trigger.count && !s.reached.has(r.id)) { s.reached.add(r.id); fire(roomId, r, {}); }
    });
    if (!who || !who.userId || who.userId === s.creatorId || s.greeted.has(who.userId)) return;
    s.greeted.add(who.userId);
    live(roomId).filter(function(r) { return r.trigger.type === 'viewer_join' && r.action.type === 'whisper'; }).forEach(function(r) {
      fire(roomId, r, { name: text(who.name, 30) || 'friend', toUserId: String(who.userId) });
    });
    s.pending.push(text(who.name, 30) || 'friend');
    flushGreets(roomId);
  }
  function flushGreets(roomId) {
    var s = shows.get(roomId); if (!s || !s.pending.length) return;
    var greet = live(roomId).filter(function(r) { return r.trigger.type === 'viewer_join' && r.action.type !== 'whisper'; });
    if (!greet.length) { s.pending = []; return; }
    var ready = greet.filter(function(r) { return gapOk(s, r, GAP_MS.viewer_join); });
    if (!ready.length) return;                    // tick() tries again
    var who = names(s.pending); s.pending = [];
    ready.forEach(function(r) { fire(roomId, r, { name: who }); });
  }
  function onChat(roomId, msg) {
    var s = shows.get(roomId); if (!s || !msg || msg.userId === s.creatorId) return;
    var m = ' ' + String(msg.text || '').toLowerCase().replace(/[^\p{L}\p{N}' -]+/gu, ' ') + ' ';
    live(roomId).filter(function(r) { return r.trigger.type === 'keyword'; }).forEach(function(r) {
      if (m.indexOf(' ' + r.trigger.word + ' ') < 0) return;
      if (r.action.type === 'whisper') {
        // A private reply: everyone who says the word gets it, once per show.
        if (!msg.userId) return;
        var k = r.id + '|' + msg.userId;
        if (s.whispered.has(k)) return;
        s.whispered.add(k);
        fire(roomId, r, { name: text(msg.name, 30), toUserId: String(msg.userId) });
      } else if (gapOk(s, r, GAP_MS.keyword)) fire(roomId, r, { name: text(msg.name, 30) });
    });
  }
  function onGift(roomId, g) {
    var s = shows.get(roomId); if (!s || !g) return;
    live(roomId).filter(function(r) { return r.trigger.type === 'gift' && (g.valueCents || 0) >= (r.trigger.minCents || 0); }).forEach(function(r) {
      if (gapOk(s, r, GAP_MS.gift)) fire(roomId, r, { name: text(g.name, 30) });
    });
  }
  function onEnd(roomId) {
    var s = shows.get(roomId); if (!s) return Promise.resolve();
    var ends = live(roomId).filter(function(r) { return r.trigger.type === 'live_end'; });
    return Promise.all(ends.map(function(r) { return fire(roomId, r, {}); })).then(function() { shows.delete(roomId); });
  }
  // Every ~15 s: "every N minutes" rules and waiting greetings.
  function tick() {
    var t = now();
    shows.forEach(function(s, roomId) {
      live(roomId).filter(function(r) { return r.trigger.type === 'after' && !s.reached.has(r.id) && t - s.started >= r.trigger.minutes * 60000; }).forEach(function(r) {
        s.reached.add(r.id); fire(roomId, r, {});
      });
      live(roomId).filter(function(r) { return r.trigger.type === 'every'; }).forEach(function(r) {
        var since = s.last.get(r.id) || s.started;
        if (t - since >= r.trigger.minutes * 60000) fire(roomId, r, {});
      });
      flushGreets(roomId);
    });
  }
  // ── outside live rooms (every minute) ──
  // "Before a scheduled show": deps.upcoming(fromSec, toSec) → [{ id, title, at (sec), creatorId }].
  function platformTick() {
    if (!deps.upcoming) return Promise.resolve(0);
    var t = now(), nowSec = Math.floor(t / 1000);
    var all = db.prepare("SELECT * FROM autopilot_rules WHERE enabled = 1 AND (trig LIKE '%\"before_show\"%' OR trig LIKE '%\"replay_ready\"%')").all().map(function(r) { var v = view(r); v.creatorId = r.creator_id; return v; });
    if (!all.length) return Promise.resolve(0);
    var list = all.filter(function(r) { return r.trigger.type === 'before_show'; });
    var shows2 = list.length ? deps.upcoming(nowSec, nowSec + 86400) : [];
    var jobs = [];
    // "My replay is up": replays that went public in the last 2 days, once each.
    var rr = all.filter(function(r) { return r.trigger.type === 'replay_ready'; });
    var reps = rr.length && deps.newReplays ? deps.newReplays(t - 2 * 86400000) : [];
    rr.forEach(function(rule) {
      reps.filter(function(x) { return String(x.creatorId) === String(rule.creatorId); }).forEach(function(x) {
        var ref = 'replay:' + x.id;
        if (db.prepare('SELECT 1 FROM autopilot_done WHERE rule_id = ? AND ref = ?').get(rule.id, ref)) return;
        jobs.push({ rule: rule, ref: ref, ctx: { title: text(x.title, 120), url: x.url } });
      });
    });
    list.forEach(function(rule) {
      shows2.filter(function(sh) { return String(sh.creatorId) === String(rule.creatorId || '') ; }).forEach(function(sh) {
        if (nowSec < sh.at - rule.trigger.minutes * 60 || nowSec >= sh.at) return;
        var ref = 'show:' + sh.id + ':' + sh.at;
        if (db.prepare('SELECT 1 FROM autopilot_done WHERE rule_id = ? AND ref = ?').get(rule.id, ref)) return;
        // Too late for this one (e.g. "Tomorrow: …" for a show 10 minutes away): skip it quietly for this show.
        if (sh.at - nowSec < rule.trigger.minutes * 30) { db.prepare('INSERT OR IGNORE INTO autopilot_done (rule_id, ref, creator_id, at) VALUES (?, ?, ?, ?)').run(rule.id, ref, String(rule.creatorId), 0); return; }
        jobs.push({ rule: rule, show: sh, ref: ref });
      });
    });
    return jobs.reduce(function(p, j) {
      return p.then(function(n) {
        var cid = j.rule.creatorId;
        if (!deps.canUse(cid)) return n;
        var today = db.prepare('SELECT COUNT(*) AS c FROM autopilot_done WHERE creator_id = ? AND at > ?').get(cid, t - 86400000).c;
        db.prepare('INSERT OR IGNORE INTO autopilot_done (rule_id, ref, creator_id, at) VALUES (?, ?, ?, ?)').run(j.rule.id, j.ref, cid, t);
        if (today >= PLATFORM_DAILY_CAP) { note(cid, { at: t, rule: j.rule.id, name: j.rule.name, ok: false, said: 'Skipped: ' + PLATFORM_DAILY_CAP + ' posts today already' }); return n; }
        var ctx = j.ctx ? Object.assign({ host: deps.hostName ? text(deps.hostName(cid), 40) : '' }, j.ctx) : null;
        if (!ctx) {
        var mins = Math.max(1, Math.round((j.show.at - nowSec) / 60));
        ctx = { title: text(j.show.title, 120), host: deps.hostName ? text(deps.hostName(cid), 40) : '', minutes: mins, when: mins >= 60 ? 'in ' + Math.round(mins / 60) + ' h' : 'in ' + mins + ' min' };
        }
        return Promise.resolve().then(function() { return deps.run(null, cid, j.rule.action, ctx); }).then(function(out) {
          db.prepare('UPDATE autopilot_rules SET fired = fired + 1 WHERE id = ?').run(j.rule.id);
          note(cid, { at: t, rule: j.rule.id, name: j.rule.name, ok: true, said: out && out.said ? String(out.said).slice(0, 200) : 'Posted' });
          return n + 1;
        }, function(e) {
          note(cid, { at: t, rule: j.rule.id, name: j.rule.name, ok: false, said: 'Didn\u2019t work: ' + String(e && e.message || e).slice(0, 120) });
          return n;
        });
      });
    }, Promise.resolve(0));
  }
  function pause(roomId, on) { var s = shows.get(roomId); if (!s) return false; s.paused = !!on; return true; }
  function showState(roomId) { var s = shows.get(roomId); return s ? { on: true, paused: s.paused, rules: live(roomId).length, recent: recent(s.creatorId).slice(0, 8) } : { on: false }; }
  function forget(roomId) { shows.delete(roomId); }

  return { rules: rules, add: add, update: update, remove: remove, recent: recent,
    platformTick: platformTick, onLive: onLive, onJoin: onJoin, onChat: onChat, onGift: onGift, onEnd: onEnd, tick: tick, pause: pause, showState: showState, forget: forget, _shows: shows };
}

// Ready-made rule packs the host can add in one tap.
var TEMPLATES = [
  { id: 'welcome', label: '👋 Welcome & follow reminder', rules: [
    { name: 'Welcome new viewers', trigger: { type: 'viewer_join' }, action: { type: 'chat', text: 'Welcome {name}! 👋 Glad you\u2019re here.' } },
    { name: 'Follow reminder', trigger: { type: 'every', minutes: 20 }, action: { type: 'chat', text: 'Enjoying {title}? Tap Follow so you know when I\u2019m live next.' } } ] },
  { id: 'supporters', label: '🙏 Thank supporters', rules: [
    { name: 'Thank gifts', trigger: { type: 'gift' }, action: { type: 'chat', text: 'Thank you {name}! 🙏 That means a lot.' } },
    { name: 'Crowd milestone', trigger: { type: 'viewers_reach', count: 50 }, action: { type: 'chat', text: '50 of you here right now! 🎉 Thank you for watching.' } } ] },
  { id: 'merch', label: '🛍 Merch show', rules: [
    { name: 'Live-only discount', trigger: { type: 'live_start' }, action: { type: 'offer', text: '10% off while we\u2019re live', code: 'LIVE10', minutes: 30 } },
    { name: 'Link reminder', trigger: { type: 'every', minutes: 15 }, action: { type: 'chat', text: 'Type LINK in chat and I\u2019ll send you the link to what I\u2019m showing.' } } ] },
  { id: 'telegram', label: '✈️ Tell my Telegram', rules: [
    { name: 'Live post', trigger: { type: 'live_start' }, action: { type: 'telegram', text: '🔴 I\u2019m live now: {title}' } },
    { name: 'Thank-you post', trigger: { type: 'live_end' }, action: { type: 'telegram', text: 'Thanks for watching {title}! The replay is up soon.' } } ] },
  { id: 'languages', label: '🌍 Welcome in more languages', rules: [
    { name: 'Welcome in 4 languages', trigger: { type: 'viewer_join' }, action: { type: 'chat', text: 'Welcome {name}! 👋 Glad you\u2019re here.', langs: ['es', 'fr', 'ar', 'ru'] } } ] },
  { id: 'networking', label: '🔀 Networking rounds', rules: [
    { name: 'Mix the tables', trigger: { type: 'every', minutes: 10 }, action: { type: 'shuffle_tables' } },
    { name: 'Round heads-up', trigger: { type: 'every', minutes: 10 }, action: { type: 'chat', text: 'New round! You\u2019ve been moved to a new table. Say hi 👋' } } ] },
  { id: 'voice', label: '🔊 Spoken welcome', rules: [
    { name: 'Say hello out loud', trigger: { type: 'live_start' }, action: { type: 'speak', text: 'Welcome to {title}! Grab a seat, we are live.', lang: 'en', langs: ['es', 'fr'] } },
    { name: 'Spoken thank-you', trigger: { type: 'gift', minCents: 500 }, action: { type: 'speak', text: 'Thank you {name}!', lang: 'en' } } ] },
  { id: 'reminders', label: '⏰ Remind fans before a show', rules: [
    { name: 'Day-before heads-up', trigger: { type: 'before_show', minutes: 1440 }, action: { type: 'telegram', text: '📅 Tomorrow: {title}. Set a reminder and come say hi!' } },
    { name: 'Starting soon', trigger: { type: 'before_show', minutes: 15 }, action: { type: 'telegram', text: '⏰ {title} starts {when}. See you there!' } } ] },
  { id: 'replay', label: '🎬 Share my replay', rules: [
    { name: 'Replay post', trigger: { type: 'replay_ready' }, action: { type: 'telegram', text: '🎬 Missed {title}? The replay is up now.' } } ] },
  { id: 'ai_hype', label: '✨ AI keeps the chat going', rules: [
    { name: 'AI conversation starter', trigger: { type: 'every', minutes: 25 }, action: { type: 'ai_chat', prompt: 'Ask the viewers one fun, short question about the show.' } },
    { name: 'AI hello on "hi"', trigger: { type: 'keyword', word: 'hi' }, action: { type: 'ai_chat', prompt: 'Say a short, warm hello back to {name}.' } } ] },
];

module.exports = { create: create, cleanRule: cleanRule, fill: fill, names: names, TRIGGERS: TRIGGERS, ACTIONS: ACTIONS, TEMPLATES: TEMPLATES, LANGS: LANGS, MAX_RULES: MAX_RULES, HOURLY_CAP: HOURLY_CAP };
