'use strict';
// Unified chat: bring the chat from the other places a show is streamed to
// (Twitch, YouTube, and anything Social Stream Ninja / Streamer.bot can relay)
// into the room's own chat, tagged with where it came from.
//
// Sources, per room, configured by the host:
//   twitch   — read-only, anonymous IRC over WebSocket. No key needed.
//   youtube  — Data API v3 live chat polling. Needs YOUTUBE_API_KEY.
//   webhook  — POST /api/chat-bridge/:roomId/ingest with a per-room token;
//              any relay (Social Stream Ninja, Streamer.bot, Kick, TikTok …).
//
// Every source becomes the same event:
//   { source, type: chat|tip|sub|raid|follow, username, message, amount?,
//     currency?, color?, extId, ts }
// The caller (index.js) moderates, translates, stores and emits it.

var TWITCH_WS = 'wss://irc-ws.chat.twitch.tv:443';
var YT_API = 'https://www.googleapis.com/youtube/v3';
var CHANNEL_RE = /^[a-z0-9_]{3,25}$/;
var YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
var SOURCE_RE = /^[a-z0-9_-]{2,20}$/;
var MAX_MSG = 500;
var BURST_WINDOW_MS = 5000;
var BURST_MAX = 40;          // events per room per window; the rest are dropped
var SEEN_MAX = 500;

function clean(s, max) {
  // Relays often send HTML (Social Stream Ninja does). Keep plain text only.
  return String(s == null ? '' : s)
    .replace(/<img[^>]*alt="([^"]*)"[^>]*>/gi, '$1')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, max || MAX_MSG);
}

// "twitch.tv/Foo", "#foo", "Foo" → "foo", or null.
function normTwitch(v) {
  var s = String(v || '').trim().toLowerCase();
  s = s.replace(/^(https?:\/\/)?(www\.|m\.)?twitch\.tv\//, '').replace(/^#/, '').replace(/\/.*$/, '');
  return CHANNEL_RE.test(s) ? s : null;
}

// A watch URL, youtu.be link, /live/ link or bare id → 11-char video id, or null.
function normYouTube(v) {
  var s = String(v || '').trim();
  if (YT_ID_RE.test(s)) return s;
  try {
    var u = new URL(s);
    if (!/(^|\.)youtube\.com$|(^|\.)youtu\.be$/.test(u.hostname)) return null;
    var id = u.searchParams.get('v');
    if (!id) {
      var m = /^\/(?:live\/|shorts\/|embed\/)?([A-Za-z0-9_-]{11})/.exec(u.pathname);
      id = m && m[1];
    }
    return id && YT_ID_RE.test(id) ? id : null;
  } catch (e) { return null; }
}

// ── Twitch IRC ──────────────────────────────────────────────────────────────
function parseIrcLine(line) {
  var out = { tags: {}, prefix: '', command: '', params: [] };
  var i = 0;
  line = String(line || '');
  if (line[0] === '@') {
    var sp = line.indexOf(' ');
    line.slice(1, sp).split(';').forEach(function(kv) {
      var eq = kv.indexOf('=');
      var k = eq < 0 ? kv : kv.slice(0, eq);
      var v = eq < 0 ? '' : kv.slice(eq + 1).replace(/\\s/g, ' ').replace(/\\:/g, ';').replace(/\\\\/g, '\\').replace(/\\r|\\n/g, '');
      out.tags[k] = v;
    });
    line = line.slice(sp + 1);
  }
  if (line[0] === ':') {
    var sp2 = line.indexOf(' ');
    out.prefix = line.slice(1, sp2);
    line = line.slice(sp2 + 1);
  }
  var trail = line.indexOf(' :');
  var head = trail >= 0 ? line.slice(0, trail) : line;
  var parts = head.split(' ').filter(Boolean);
  out.command = parts.shift() || '';
  out.params = parts;
  if (trail >= 0) out.params.push(line.slice(trail + 2));
  return out;
}

function twitchEvent(msg, now) {
  var t = msg.tags || {};
  var nick = (msg.prefix.split('!')[0]) || '';
  var name = clean(t['display-name'] || nick || 'twitch', 60);
  var text = clean(msg.params[1] || '');
  var base = { source: 'twitch', username: name, extId: 'tw:' + (t.id || (nick + ':' + (t['tmi-sent-ts'] || now))), ts: parseInt(t['tmi-sent-ts'], 10) || now };
  if (t.color && /^#[0-9A-Fa-f]{6}$/.test(t.color)) base.color = t.color;
  if (msg.command === 'PRIVMSG') {
    if (!text) return null;
    var bits = parseInt(t.bits, 10) || 0;
    if (bits > 0) return Object.assign(base, { type: 'tip', message: text, amount: bits, currency: 'BITS' });
    return Object.assign(base, { type: 'chat', message: text });
  }
  if (msg.command === 'USERNOTICE') {
    var kind = t['msg-id'] || '';
    var sys = clean(t['system-msg'] || '');
    if (kind === 'sub' || kind === 'resub' || kind === 'subgift' || kind === 'submysterygift' || kind === 'giftpaidupgrade')
      return Object.assign(base, { type: 'sub', message: text ? sys + ' — ' + text : sys });
    if (kind === 'raid')
      return Object.assign(base, { type: 'raid', message: sys, amount: parseInt(t['msg-param-viewerCount'], 10) || 0, currency: 'VIEWERS' });
    return null;
  }
  return null;
}

// ── YouTube ─────────────────────────────────────────────────────────────────
function youtubeEvent(item, now) {
  if (!item || !item.snippet) return null;
  var sn = item.snippet, a = item.authorDetails || {};
  var name = clean(a.displayName || 'YouTube viewer', 60);
  var base = { source: 'youtube', username: name, extId: 'yt:' + item.id, ts: Date.parse(sn.publishedAt) || now };
  var text = clean(sn.displayMessage || (sn.textMessageDetails && sn.textMessageDetails.messageText) || '');
  if (sn.type === 'textMessageEvent') return text ? Object.assign(base, { type: 'chat', message: text }) : null;
  if (sn.type === 'superChatEvent' || sn.type === 'superStickerEvent') {
    var d = sn.superChatDetails || sn.superStickerDetails || {};
    return Object.assign(base, {
      type: 'tip', message: clean(d.userComment || text || ''),
      amount: Math.round((parseInt(d.amountMicros, 10) || 0) / 10000) / 100, currency: String(d.currency || '').slice(0, 8)
    });
  }
  if (sn.type === 'newSponsorEvent' || sn.type === 'memberMilestoneChatEvent' || sn.type === 'membershipGiftingEvent')
    return Object.assign(base, { type: 'sub', message: text || (name + ' became a member') });
  return null;
}

// ── Webhook relays ──────────────────────────────────────────────────────────
// Accepts our own shape { source, type, username, message, amount, currency }
// and Social Stream Ninja's { type, chatname, chatmessage, hasDonation, … }.
function ingestEvent(body, now) {
  body = body || {};
  var source = String(body.source || body.platform || body.type || 'relay').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 20);
  if (!SOURCE_RE.test(source)) source = 'relay';
  var name = clean(body.username || body.chatname || body.name || '', 60);
  var text = clean(body.message || body.chatmessage || body.text || '');
  var kind = String(body.event || body.kind || '').toLowerCase();
  var type = ({ chat: 'chat', message: 'chat', tip: 'tip', donation: 'tip', superchat: 'tip', sub: 'sub', subscription: 'sub', member: 'sub', raid: 'raid', follow: 'follow' })[kind] || 'chat';
  var amount = 0, currency;
  if (body.amount != null) amount = parseFloat(body.amount) || 0;
  else if (body.hasDonation) {
    var m = /([\d.,]+)/.exec(String(body.hasDonation));
    amount = m ? parseFloat(m[1].replace(/,/g, '')) || 0 : 0;
    var cur = /([A-Z]{3})|([$€£¥])/.exec(String(body.hasDonation));
    currency = cur ? (cur[1] || ({ '$': 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY' })[cur[2]]) : undefined;
    if (amount > 0 && type === 'chat') type = 'tip';
  }
  if (body.currency) currency = String(body.currency).replace(/[^A-Za-z]/g, '').slice(0, 8).toUpperCase();
  if (!name) return null;
  if (type === 'chat' && !text) return null;
  var ev = { source: source, type: type, username: name, message: text, ts: now };
  if (amount > 0 && isFinite(amount)) { ev.amount = Math.min(amount, 1e7); if (currency) ev.currency = currency; }
  var id = body.id != null ? String(body.id).slice(0, 80) : '';
  ev.extId = source + ':' + (id || (name + ':' + text + ':' + Math.floor(now / 2000)));
  return ev;
}

// ── Bridge manager ──────────────────────────────────────────────────────────
// opts: { WebSocket, fetch, youtubeKey, ytPollMs, onEvent(roomId, ev),
//         onStatus(roomId, status), log, setTimeout, clearTimeout, now }
function create(opts) {
  opts = opts || {};
  var st = opts.setTimeout || setTimeout;
  var ct = opts.clearTimeout || clearTimeout;
  var now = opts.now || Date.now;
  var log = opts.log || function() {};
  var ytPollMs = Math.max(3000, opts.ytPollMs || 8000);
  var rooms = new Map();   // roomId → { cfg, twitch, youtube, seen:Set, seenQ:[], burst:{start,n,dropped}, counts }

  function _room(roomId) {
    var r = rooms.get(roomId);
    if (!r) {
      r = { cfg: {}, twitch: null, youtube: null, seen: new Set(), seenQ: [], burst: { start: 0, n: 0, dropped: 0 }, counts: {} };
      rooms.set(roomId, r);
    }
    return r;
  }

  function _status(roomId) {
    var r = rooms.get(roomId);
    if (!r) return { twitch: null, youtube: null, counts: {}, dropped: 0 };
    return {
      twitch: r.twitch ? { channel: r.twitch.channel, state: r.twitch.state, error: r.twitch.error || null } : null,
      youtube: r.youtube ? { videoId: r.youtube.videoId, state: r.youtube.state, error: r.youtube.error || null } : null,
      counts: Object.assign({}, r.counts),
      dropped: r.burst.dropped
    };
  }
  function _changed(roomId) { if (opts.onStatus) { try { opts.onStatus(roomId, _status(roomId)); } catch (e) {} } }

  // Dedupe, rate-limit, count, hand on.
  function _deliver(roomId, ev) {
    var r = rooms.get(roomId);
    if (!r || !ev) return false;
    if (ev.extId) {
      if (r.seen.has(ev.extId)) return false;
      r.seen.add(ev.extId); r.seenQ.push(ev.extId);
      if (r.seenQ.length > SEEN_MAX) r.seen.delete(r.seenQ.shift());
    }
    var t = now();
    if (t - r.burst.start > BURST_WINDOW_MS) { r.burst.start = t; r.burst.n = 0; }
    if (++r.burst.n > BURST_MAX) { r.burst.dropped++; return false; }
    r.counts[ev.source] = (r.counts[ev.source] || 0) + 1;
    try { opts.onEvent && opts.onEvent(roomId, ev); } catch (e) { log('warn', '[chat-bridge] onEvent: ' + e.message); }
    return true;
  }

  // ── Twitch connection with backoff ──
  function _startTwitch(roomId, channel) {
    var r = _room(roomId);
    var c = { channel: channel, state: 'connecting', ws: null, timer: null, tries: 0, stopped: false };
    r.twitch = c;
    function connect() {
      if (c.stopped || !opts.WebSocket) { if (!opts.WebSocket) { c.state = 'error'; c.error = 'websocket unavailable'; } return; }
      var ws;
      try { ws = new opts.WebSocket(TWITCH_WS); } catch (e) { return retry(e.message); }
      c.ws = ws;
      ws.on('open', function() {
        ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
        ws.send('PASS SCHMOOPIIE');
        ws.send('NICK justinfan' + (10000 + Math.floor(Math.random() * 80000)));
        ws.send('JOIN #' + channel);
      });
      ws.on('message', function(data) {
        String(data).split('\r\n').forEach(function(line) {
          if (!line) return;
          if (line.indexOf('PING') === 0) { try { ws.send('PONG' + line.slice(4)); } catch (e) {} return; }
          var msg = parseIrcLine(line);
          if (msg.command === 'JOIN' || msg.command === 'ROOMSTATE') {
            if (c.state !== 'live') { c.state = 'live'; c.error = null; c.tries = 0; _changed(roomId); }
            return;
          }
          if (msg.command === 'NOTICE' && /not exist|suspended|banned/i.test(msg.params[1] || '')) {
            c.state = 'error'; c.error = clean(msg.params[1], 120); _changed(roomId);
            return;
          }
          _deliver(roomId, twitchEvent(msg, now()));
        });
      });
      ws.on('close', function() { if (!c.stopped) retry('closed'); });
      ws.on('error', function(e) { c.error = String(e && e.message || e).slice(0, 120); });
    }
    function retry(why) {
      if (c.stopped) return;
      c.state = 'reconnecting'; c.error = c.error || why; _changed(roomId);
      var wait = Math.min(60000, 1000 * Math.pow(2, Math.min(6, c.tries++)));
      c.timer = st(connect, wait);
      if (c.timer && c.timer.unref) c.timer.unref();
    }
    c.stop = function() {
      c.stopped = true; c.state = 'stopped';
      if (c.timer) ct(c.timer);
      try { c.ws && c.ws.close(); } catch (e) {}
    };
    connect();
  }

  // ── YouTube polling ──
  function _startYouTube(roomId, videoId) {
    var r = _room(roomId);
    var c = { videoId: videoId, state: 'connecting', timer: null, stopped: false, chatId: null, page: null, primed: false, fails: 0 };
    r.youtube = c;
    function schedule(ms) {
      if (c.stopped) return;
      c.timer = st(tick, ms);
      if (c.timer && c.timer.unref) c.timer.unref();
    }
    function fail(msg, retryMs) {
      c.error = String(msg).slice(0, 160); c.fails++;
      c.state = retryMs ? 'reconnecting' : 'error';
      _changed(roomId);
      if (retryMs) schedule(Math.min(300000, retryMs * Math.pow(2, Math.min(4, c.fails - 1))));
    }
    function get(url) {
      return opts.fetch(url).then(function(res) {
        return res.json().then(function(j) {
          if (!res.ok) { var e = new Error((j && j.error && j.error.message) || ('HTTP ' + res.status)); e.status = res.status; throw e; }
          return j;
        });
      });
    }
    function tick() {
      if (c.stopped) return;
      var key = encodeURIComponent(opts.youtubeKey);
      if (!c.chatId) {
        get(YT_API + '/videos?part=liveStreamingDetails&id=' + encodeURIComponent(videoId) + '&key=' + key).then(function(j) {
          var it = j.items && j.items[0];
          var id = it && it.liveStreamingDetails && it.liveStreamingDetails.activeLiveChatId;
          if (!it) return fail('video not found', 0);
          if (!id) return fail('no live chat yet (is the stream live?)', 30000);
          c.chatId = id; c.fails = 0;
          tick();
        }).catch(function(e) { fail(e.message, e.status === 403 ? 0 : 15000); });
        return;
      }
      var url = YT_API + '/liveChat/messages?part=snippet,authorDetails&maxResults=200&liveChatId=' + encodeURIComponent(c.chatId) + '&key=' + key + (c.page ? '&pageToken=' + encodeURIComponent(c.page) : '');
      get(url).then(function(j) {
        if (c.stopped) return;
        if (c.state !== 'live') { c.state = 'live'; c.error = null; _changed(roomId); }
        c.fails = 0;
        c.page = j.nextPageToken || c.page;
        // The first page is the backlog: don't flood the room with it.
        if (c.primed) (j.items || []).forEach(function(it) { _deliver(roomId, youtubeEvent(it, now())); });
        c.primed = true;
        if (j.offlineAt) return fail('stream ended', 0);
        schedule(Math.max(ytPollMs, parseInt(j.pollingIntervalMillis, 10) || 0));
      }).catch(function(e) {
        if (e.status === 403 || e.status === 404) { c.chatId = null; return fail(e.message, e.status === 404 ? 30000 : 0); }
        fail(e.message, 15000);
      });
    }
    c.stop = function() { c.stopped = true; c.state = 'stopped'; if (c.timer) ct(c.timer); };
    if (!opts.youtubeKey) { c.state = 'error'; c.error = 'YOUTUBE_API_KEY is not set on the server'; return; }
    if (!opts.fetch) { c.state = 'error'; c.error = 'fetch unavailable'; return; }
    tick();
  }

  // cfg: { twitch?: channel|'' , youtube?: url|id|'' }. Unchanged sources keep running.
  // → { ok, cfg, status } or { ok:false, error }
  function configure(roomId, cfg) {
    cfg = cfg || {};
    var r = _room(roomId);
    var next = {};
    if (cfg.twitch) { next.twitch = normTwitch(cfg.twitch); if (!next.twitch) return { ok: false, error: 'Twitch channel should look like twitch.tv/name' }; }
    if (cfg.youtube) { next.youtube = normYouTube(cfg.youtube); if (!next.youtube) return { ok: false, error: 'YouTube should be a watch/live link or an 11-character video id' }; }
    if (r.twitch && r.twitch.channel !== next.twitch) { r.twitch.stop(); r.twitch = null; }
    if (r.youtube && r.youtube.videoId !== next.youtube) { r.youtube.stop(); r.youtube = null; }
    if (next.twitch && !r.twitch) _startTwitch(roomId, next.twitch);
    if (next.youtube && !r.youtube) _startYouTube(roomId, next.youtube);
    r.cfg = next;
    _changed(roomId);
    return { ok: true, cfg: next, status: _status(roomId) };
  }

  function ingest(roomId, body) {
    var ev = ingestEvent(body, now());
    if (!ev) return { ok: false, error: 'username and message are required' };
    _room(roomId);
    return { ok: true, delivered: _deliver(roomId, ev) };
  }

  function stop(roomId) {
    var r = rooms.get(roomId);
    if (!r) return;
    if (r.twitch) r.twitch.stop();
    if (r.youtube) r.youtube.stop();
    rooms.delete(roomId);
  }

  function config(roomId) { var r = rooms.get(roomId); return r ? Object.assign({}, r.cfg) : {}; }
  function isRunning(roomId) { var r = rooms.get(roomId); return !!(r && (r.twitch || r.youtube)); }
  function stopAll() { Array.from(rooms.keys()).forEach(stop); }

  return { configure: configure, ingest: ingest, stop: stop, stopAll: stopAll, status: _status, config: config, isRunning: isRunning };
}

module.exports = {
  create: create, parseIrcLine: parseIrcLine, twitchEvent: twitchEvent, youtubeEvent: youtubeEvent,
  ingestEvent: ingestEvent, normTwitch: normTwitch, normYouTube: normYouTube, clean: clean,
  BURST_MAX: BURST_MAX
};
