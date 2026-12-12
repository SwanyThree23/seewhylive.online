'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const url = require('url');
const Database = require('better-sqlite3');
const bs = require('../lib/broadcastStats');

function setup() {
  let t = 1_000_000;
  const db = new Database(':memory:');
  const s = bs.create({ db, now: () => t });
  return { db, s, at: (ms) => { t = ms; }, add: (ms) => { t += ms; } };
}

test('a broadcast: peak, unique viewers, watch time, chat, follows, samples', () => {
  const { s, add } = setup();
  s.join('r', 'early', { userKey: 'u:a', src: 'twitter.com', device: 'mobile' }); // waiting before go-live
  add(30_000);
  const id = s.start('r', { hostId: 'host1', title: 'Show' });
  assert.match(id, /^b_[0-9a-f]{16}$/);
  assert.strictEqual(s.start('r', {}), id, 'second go-live keeps the same broadcast');
  s.join('r', 's2', { userKey: 'u:b', src: 'direct', device: 'desktop' });
  s.join('r', 's3', { userKey: 'u:b', device: 'desktop' }); // same person, second tab
  s.join('r', 's4', { device: 'desktop' });                   // signed-out viewer
  s.chat('r', 'u:a'); s.chat('r', 'u:a'); s.chat('r', 'u:b');
  s.reaction('r');
  s.follow('r', 'u:a'); s.follow('r', 'u:a'); s.follow('r', 'u:b');
  add(60_000);
  s.tick((roomId) => ({ kbps: 2500, score: 9 }));
  s.leave('r', 's3');                     // one tab closed: still watching
  add(60_000);
  s.leave('r', 's2');                     // u:b gone after 2 minutes
  s.tick(() => ({ kbps: 900, score: 4 }));
  add(240_000);
  s.end('r');
  const d = s.detail(id);
  assert.strictEqual(d.live, false);
  assert.strictEqual(d.durationSec, 360);
  assert.strictEqual(d.peakViewers, 3);
  assert.strictEqual(d.uniqueViewers, 3);
  assert.strictEqual(d.visits, 3);
  assert.strictEqual(d.watchSeconds, 360 + 120 + 360, 'watch time counts from go-live, not from arrival');
  assert.strictEqual(d.chatMessages, 3);
  assert.strictEqual(d.chatters, 2);
  assert.strictEqual(d.reactions, 1);
  assert.strictEqual(d.follows, 2, 'unique followers');
  assert.strictEqual(d.avgKbps, 1700);
  assert.strictEqual(d.healthPct, 50);
  assert.deepStrictEqual(d.samples.map((x) => x.viewers), [3, 2]);
  assert.strictEqual(d.samples[0].chat, 3);
  assert.strictEqual(d.samples[0].joins, 2);
  assert.strictEqual(d.samples[1].leaves, 1);
  assert.deepStrictEqual(d.stillWatching.slice(0, 2), [{ minutes: 1, pct: 100 }, { minutes: 5, pct: 67 }]);
  assert.deepStrictEqual(d.watchTime.find((b) => b.label === '1-5m'), { label: '1-5m', visits: 1 });
  assert.deepStrictEqual(d.sources.map((x) => x.name).sort(), ['direct', 'twitter.com']);
  assert.deepStrictEqual(d.devices[0], { name: 'desktop', visits: 2 });
  assert.strictEqual(s.list('host1').length, 1);
  assert.strictEqual(s.list('someone-else').length, 0);
});

test('no live broadcast: nothing recorded; running totals survive a crash', () => {
  const { db, s, add } = setup();
  s.join('r', 'x', {}); s.chat('r', 'u'); s.reaction('r'); s.tick(); s.leave('r', 'x');
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM broadcasts').get().c, 0);
  const id = s.start('r', { hostId: 'h' });
  s.join('r', 'y', {}); s.chat('r', 'u:y');
  add(60_000); s.tick(() => null);
  const row = db.prepare('SELECT * FROM broadcasts WHERE id = ?').get(id);
  assert.strictEqual(row.ended_at, null);
  assert.strictEqual(row.chat_messages, 1);
  assert.strictEqual(row.peak_viewers, 1);
  assert.strictEqual(s.detail(id).live, true);
  s.drop('r');
  assert.ok(s.detail(id).endedAt, 'room closed without End still ends the broadcast');
  assert.strictEqual(s.isLive('r'), false);
});

test('sources, devices and health parsing', () => {
  assert.strictEqual(bs.cleanSrc('WWW.YouTube.com'), 'youtube.com');
  assert.strictEqual(bs.cleanSrc('<script>'), 'direct');
  assert.strictEqual(bs.cleanSrc(''), 'direct');
  assert.strictEqual(bs.deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile'), 'mobile');
  assert.strictEqual(bs.deviceOf('Mozilla/5.0 (iPad; CPU OS 17_0)'), 'tablet');
  assert.strictEqual(bs.deviceOf('Mozilla/5.0 (Linux; Android 13; SM-X700)'), 'tablet');
  assert.strictEqual(bs.deviceOf('Mozilla/5.0 (Web0S; Linux/SmartTV)'), 'tv');
  assert.strictEqual(bs.deviceOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)'), 'desktop');
  assert.deepStrictEqual(bs.healthFromStats([[{ type: 'inbound-rtp', bitrate: 1_200_000, score: 10 }, { type: 'inbound-rtp', bitrate: 300_000, score: 6 }]]), { kbps: 1500, score: 6 });
  assert.strictEqual(bs.healthFromStats([[]]), null);
});

test('frontend tags where a viewer came from', async () => {
  const v = await import(url.pathToFileURL(path.join(__dirname, '..', '..', 'frontend', 'src', 'viewerSource.js')).href);
  assert.strictEqual(v.viewerSource('https://seewhylive.online/live/x?src=Newsletter', '', false), 'newsletter');
  assert.strictEqual(v.viewerSource('https://seewhylive.online/live/x?utm_source=ig', 'https://t.co/', false), 'ig');
  assert.strictEqual(v.viewerSource('https://seewhylive.online/live/x', '', true), 'embed');
  assert.strictEqual(v.viewerSource('https://seewhylive.online/live/x', 'https://www.reddit.com/r/a', false), 'reddit.com');
  assert.strictEqual(v.viewerSource('https://seewhylive.online/live/x', 'https://seewhylive.online/', false), 'direct');
  assert.strictEqual(v.viewerSource('https://seewhylive.online/live/x?src=<b>', '', false), 'direct');
});

test('API: only the host reads a broadcast; basic plans see 7 days when limits are on', async () => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
  const jwt = require('jsonwebtoken');
  const express = require('express');
  const { s } = setup();
  const realNow = Date.now();
  const db2 = new Database(':memory:');
  const live = bs.create({ db: db2 });
  const id = live.start('r', { hostId: 'host1' }); live.end('r');
  const old = bs.create({ db: db2, now: () => realNow - 30 * 86400000 });
  const oldId = old.start('r2', { hostId: 'host1' }); old.end('r2');
  let enforced = false;
  const billing = { entitlements: () => ({ enforced, features: { analytics: 'basic' } }) };
  const app = express();
  app.use('/bs', require('../broadcastStatsRoutes')(live, () => billing));
  const server = await new Promise((r) => { const sv = app.listen(0, '127.0.0.1', () => r(sv)); });
  const base = 'http://127.0.0.1:' + server.address().port + '/bs';
  const tok = (uid) => ({ authorization: 'Bearer ' + jwt.sign({ userId: uid }, process.env.JWT_SECRET, { algorithm: 'HS256' }) });
  try {
    assert.strictEqual((await fetch(base + '/mine')).status, 401);
    const mine = await (await fetch(base + '/mine?days=60', { headers: tok('host1') })).json();
    assert.strictEqual(mine.broadcasts.length, 2);
    assert.strictEqual((await fetch(base + '/' + id, { headers: tok('intruder') })).status, 404);
    const d = await (await fetch(base + '/' + id, { headers: tok('host1') })).json();
    assert.strictEqual(d.id, id);
    assert.strictEqual(d.hostId, undefined);
    assert.strictEqual((await fetch(base + '/' + oldId, { headers: tok('host1') })).status, 200);
    enforced = true;
    const m2 = await (await fetch(base + '/mine?days=60', { headers: tok('host1') })).json();
    assert.strictEqual(m2.historyDays, 7);
    assert.strictEqual(m2.broadcasts.length, 1);
    assert.strictEqual((await fetch(base + '/' + oldId, { headers: tok('host1') })).status, 402);
    assert.strictEqual((await fetch(base + '/not-an-id', { headers: tok('host1') })).status, 404);
  } finally { server.close(); }
  void s;
});

test('wiring', () => {
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  for (const re of [/broadcastStats\.join\(roomId, socket\.id/, /broadcastStats\.leave\(roomId, socket\.id\)/, /broadcastStats\.start\(roomId/,
    /broadcastStats\.end\(roomId\)/, /broadcastStats\.drop\(roomId\)/, /broadcastStats\.chat\(roomId/, /broadcastStats\.reaction\(roomId\)/,
    /broadcastStats\.follow\(roomId/, /broadcastStats\.tick\(/, /app\.use\('\/api\/broadcast-stats'/]) assert.match(idx, re);
  assert.strictEqual((idx.match(/broadcastStats\.leave\(roomId, socket\.id\)/g) || []).length, 2, 'promoted to stage, and disconnect');
  const appSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'App.jsx'), 'utf8');
  assert.match(appSrc, /src: currentSource\(\)/);
});
