'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const fn = require('../lib/fanNudge');

test('fanNudge: limiter allows one ping per 10 minutes per host', () => {
  const l = fn.createLimiter();
  assert.strictEqual(l.waitMs('h1', 1000), 0);
  l.mark('h1', 1000);
  assert.strictEqual(l.waitMs('h1', 1000 + 60000), fn.COOLDOWN_MS - 60000);
  assert.strictEqual(l.waitMs('h2', 2000), 0, 'other hosts unaffected');
  assert.strictEqual(l.waitMs('h1', 1000 + fn.COOLDOWN_MS), 0);
  assert.strictEqual(fn.waitText(30000), 'in about a minute');
  assert.strictEqual(fn.waitText(9 * 60000 + 1), 'in 10 minutes');
});

test('fanNudge: text is built from title and name, cleaned and capped', () => {
  const n = fn.buildNudge({ kind: 'reminder', title: 'Late‮ night\n\nset', hostName: 'DJ\u0007 Kay', roomId: 'r 1' });
  assert.strictEqual(n.inApp.message, '🔴 DJ Kay is still live: Late night set. Tap to join.');
  assert.strictEqual(n.inApp.type, 'creator_live');
  assert.strictEqual(n.push.url, '/?room=r%201');
  const s = fn.buildNudge({ kind: 'start', title: '', hostName: '', roomId: 'x' });
  assert.match(s.inApp.message, /^🔴 A creator you follow just went live\. Tap to join\.$/);
  assert.ok(fn.buildNudge({ title: 'x'.repeat(500) }).inApp.message.length < 200);
});

test('fanNudge: sends in-app to followers, pushes to their devices, prunes dead subscriptions', async () => {
  const emitted = [];
  const io = {
    sockets: { adapter: { rooms: new Map([['user:f1', new Set(['s1'])]]) } },
    to(rooms) { return { emit(ev, p) { emitted.push({ rooms, ev, p }); } }; }
  };
  const deleted = [];
  const db = { prepare(sql) {
    return {
      all(ids) { return ids.flatMap(id => id === 'f2' ? [{ endpoint: 'https://push/ok', p256dh: 'a', auth: 'b' }, { endpoint: 'https://push/gone', p256dh: 'a', auth: 'b' }] : []); },
      run(list) { assert.match(sql, /^DELETE FROM push_subscriptions/); deleted.push(...list); }
    };
  } };
  const pg = { async query(sql, params) { assert.deepStrictEqual(params, ['host']); return { rows: [{ follower_id: 'f1' }, { follower_id: 'f2' }, { follower_id: 'host' }] }; } };
  const sent = [];
  const webpush = { sendNotification(sub, body) {
    sent.push(JSON.parse(body));
    return sub.endpoint.endsWith('gone') ? Promise.reject({ statusCode: 410 }) : Promise.resolve();
  } };
  const r = await fn.sendToFollowers({ pg, db, io, webpush }, 'host', fn.buildNudge({ kind: 'reminder', title: 'Hi', hostName: 'Kay', roomId: 'r' }));
  assert.deepStrictEqual(r, { followers: 2, online: 1, pushed: 1 });
  assert.deepStrictEqual(emitted[0].rooms, ['user:f1', 'user:f2'], 'host never notifies themselves');
  assert.strictEqual(emitted[0].ev, 'notification');
  assert.strictEqual(sent[0].title, 'Kay is live right now');
  assert.deepStrictEqual(deleted, ['https://push/gone']);
  const none = await fn.sendToFollowers({ pg: { async query() { return { rows: [] }; } }, io, db, webpush }, 'host', fn.buildNudge({}));
  assert.deepStrictEqual(none, { followers: 0, online: 0, pushed: 0 });
});

test('fanNudge: wired into go-live and the host-only nudge-fans event', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  const h = src.slice(src.indexOf("socket.on('nudge-fans'"), src.indexOf("// ── Audio Stage handlers"));
  assert.match(h, /nRoom\.hostSocketId !== socket\.id/);
  assert.match(h, /!nRoom\.isLive/);
  assert.match(h, /fanNudgeLimiter\.waitMs/);
  assert.doesNotMatch(h, /_data\.(message|text|title)/, 'client text is never sent to fans');
  assert.match(src, /fanNudgeLimiter\.mark\(String\(_nudgeHostId\)\)/);
  const ui = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'LiveRoomPage.jsx'), 'utf8');
  assert.match(ui, /data-testid="nudge-fans"/);
  assert.match(ui, /socket\.emit\('nudge-fans', \{\}/);
});
