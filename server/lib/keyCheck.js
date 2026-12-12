'use strict';
// "Test my key": answers "would the ingest server accept this key from me?"
// without starting a stream. Two honest checks:
//   1. the key is the caller's current personal key, on a channel they host
//      (the same rule ingestAuth.decide applies to a real publish);
//   2. the RTMP port answers a TCP connect (the server is up).
// The key is never echoed back or logged.

var crypto = require('crypto');
var net = require('net');

var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var KEY_RE = /^[A-Za-z0-9_-]{8,128}$/;

function safeEqual(a, b) {
  var ba = Buffer.from(String(a || ''));
  var bb = Buffer.from(String(b || ''));
  if (ba.length === 0 || ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

// Accepts what a creator pastes into OBS: "<channel>?key=<secret>", a full
// rtmp://…/live/<channel>?key=<secret> URL, or the bare secret.
function parseKeyInput(input) {
  var s = String(input || '').trim();
  if (!s) return { channel: null, key: '' };
  var q = s.indexOf('?');
  if (q < 0) return { channel: null, key: s };
  var head = s.slice(0, q);
  var key = '';
  try { key = new URLSearchParams(s.slice(q + 1)).get('key') || ''; } catch (e) { key = ''; }
  var channel = head.split('/').filter(Boolean).pop() || null;
  return { channel: channel, key: key };
}

// creds: the caller's { stream_key, channel_id }; hostOf(roomId) → userId|null.
// Resolves { key_ok, reason }:
//   ok          the server would accept it
//   empty       nothing to test
//   bad-format  not a key shape
//   old-key     not the current key (rotated, or a typo)
//   not-yours   the channel in the key belongs to someone else
//   unknown-channel  no room with that id
function checkKey(input, userId, creds, hostOf) {
  var p = parseKeyInput(input);
  if (!p.key) return { key_ok: false, reason: 'empty' };
  if (!KEY_RE.test(p.key) || (p.channel && !UUID_RE.test(p.channel))) return { key_ok: false, reason: 'bad-format' };
  if (!creds || !safeEqual(p.key, creds.stream_key)) return { key_ok: false, reason: 'old-key' };
  // A real publish needs the channel to be one this creator hosts
  // (personalIngest.publishOwner), so the test does too.
  var channel = (p.channel || creds.channel_id || '').toLowerCase();
  var host = hostOf ? hostOf(channel) : String(userId);
  if (host === null || host === undefined) return { key_ok: false, reason: 'unknown-channel' };
  if (String(host) !== String(userId)) return { key_ok: false, reason: 'not-yours' };
  return { key_ok: true, reason: 'ok' };
}

// Full check. deps: { creds, hostOf(roomId), streamRow(id) → Promise<{creator_id, stream_key}|null> }.
// A room with its own stream record has its own key; otherwise the
// creator's personal key is the one that works.
async function verifyKey(input, userId, deps) {
  var d = deps || {};
  var personal = checkKey(input, userId, d.creds, d.hostOf);
  if (personal.key_ok || personal.reason === 'empty' || personal.reason === 'bad-format') return Object.assign({ kind: personal.key_ok ? 'personal' : null }, personal);
  var p = parseKeyInput(input);
  if (p.channel && d.streamRow) {
    var row = null;
    try { row = await d.streamRow(p.channel.toLowerCase()); } catch (e) { row = null; }
    if (row) {
      if (String(row.creator_id) !== String(userId)) return { key_ok: false, reason: 'not-yours', kind: null };
      return safeEqual(p.key, row.stream_key) ? { key_ok: true, reason: 'ok', kind: 'room' } : { key_ok: false, reason: 'old-key', kind: null };
    }
  }
  return Object.assign({ kind: null }, personal);
}

// TCP connect to the RTMP listener. Resolves { reachable, ms }.
function probeTcp(host, port, timeoutMs) {
  return new Promise(function(resolve) {
    var started = Date.now();
    var done = false;
    var sock = net.connect({ host: host, port: Number(port) || 1935 });
    function finish(ok) {
      if (done) return;
      done = true;
      try { sock.destroy(); } catch (e) { /* ignore */ }
      resolve({ reachable: ok, ms: ok ? Date.now() - started : null });
    }
    sock.setTimeout(timeoutMs || 1500, function() { finish(false); });
    sock.once('connect', function() { finish(true); });
    sock.once('error', function() { finish(false); });
  });
}

// One test per user every few seconds: it is a button, not an oracle.
function createLimiter(gapMs) {
  var last = new Map();
  return function allow(userId, now) {
    var t = now || Date.now();
    if (last.has(userId) && t - last.get(userId) < (gapMs || 3000)) return false;
    last.delete(userId); // re-insert so the oldest entry is the one dropped
    last.set(userId, t);
    if (last.size > 5000) last.delete(last.keys().next().value);
    return true;
  };
}

var MESSAGES = {
  ok: 'Key accepted. Your encoder can go live.',
  empty: 'Paste a stream key to test.',
  'bad-format': "That doesn't look like a SeeWhy stream key.",
  'old-key': "That key won't work. It may be an old one: copy the current key.",
  'not-yours': 'That key is for a different channel.',
  'unknown-channel': "That key points at a room that doesn't exist. Copy the key again."
};

module.exports = { parseKeyInput: parseKeyInput, checkKey: checkKey, verifyKey: verifyKey, probeTcp: probeTcp, createLimiter: createLimiter, MESSAGES: MESSAGES };
