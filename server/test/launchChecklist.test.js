'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const lib = require('../lib/launchChecklist');

const find = (r, id) => r.groups.flatMap((g) => g.items).find((i) => i.id === id);

test('live payments are a warning until an admin says they are on purpose', () => {
  const L = lib.create({ db: new Database(':memory:'), exists: () => false });
  let r = L.report({}, { stripeMode: 'live' });
  assert.strictEqual(find(r, 'stripe-mode').state, 'warn');
  assert.ok(r.warnings >= 1);
  assert.match(find(r, 'stripe-mode').how, /Server keys \u2192 Payments|Server keys → Payments/);
  L.setCheck('live-payments-ok', true, 'Admin');
  r = L.report({}, { stripeMode: 'live' });
  assert.strictEqual(find(r, 'stripe-mode').state, 'ok');
  assert.strictEqual(find(lib.create({ db: new Database(':memory:') }).report({}, { stripeMode: 'test' }), 'stripe-mode').state, 'ok');
});

test('proof is recorded the first time something real happens, counts only', () => {
  let t = 1e12;
  const L = lib.create({ db: new Database(':memory:'), now: () => t, exists: () => false });
  assert.strictEqual(find(L.report({}, {}), 'multi-camera').state, 'todo');
  L.note('multi-camera', 2);
  L.note('multi-camera', 2); // within a minute and not more cameras: no write
  L.note('multi-camera', 3); // more cameras: written
  L.note('nonsense');
  const p = find(L.report({}, {}), 'multi-camera');
  assert.deepStrictEqual([p.state, p.count, p.best, p.firstAt], ['ok', 2, 3, 1e12]);
  assert.strictEqual(find(L.report({}, {}), 'obs-in').state, 'todo');
});

test('ticks only for steps a person confirms; settings are yes/no, never values', () => {
  const L = lib.create({ db: new Database(':memory:'), exists: (p) => p === '/var/run/reboot-required' });
  assert.strictEqual(L.setCheck('postgres', true, 'x'), false, 'auto items can’t be ticked');
  assert.strictEqual(L.setCheck('two-phone-test', true, 'Sam'), true);
  const env = { RESEND_API_KEY: 're' + '_' + 'abc', ERROR_ALERT_WEBHOOK: 'https://hooks.example/x', HLS_CDN_BASE: 'https://cdn.example' };
  const r = L.report(env, { pgUp: true, s3: false, resendDomain: 'verified', diskFreePct: 10, backup: { ok: true, at: new Date(1e12).toISOString() } });
  const two = find(r, 'two-phone-test');
  assert.deepStrictEqual([two.state, two.by], ['ok', 'Sam']);
  assert.strictEqual(find(r, 'resend-domain').state, 'ok', 'verified domain ticks itself');
  assert.strictEqual(find(r, 'reboot').state, 'warn');
  assert.strictEqual(find(r, 'disk').state, 'warn');
  assert.strictEqual(find(r, 's3').state, 'todo');
  const json = JSON.stringify(r);
  assert.ok(!json.includes('hooks.example') && !json.includes('cdn.example') && !json.includes('re_abc'), 'no setting values');
  assert.ok(r.total > 15 && r.done < r.total);
});

test('wired: admin-only endpoints, encoder connects, 2+ cameras, sending out', () => {
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /app\.get\('\/api\/admin\/launch', requireAuth, function\(req, res\) \{\n  if \(req\.user\.role !== 'admin'\)/);
  assert.match(idx, /app\.post\('\/api\/admin\/launch\/:id', requireAuth, function\(req, res\) \{\n  if \(req\.user\.role !== 'admin'\)/);
  assert.match(idx, /onConnect\(function\(roomId, source\) \{ if \(source === 'encoder'\) launchChecklist\.note\('obs-in'\)/);
  assert.match(idx, /if \(_liveCams >= 2\) launchChecklist\.note\('multi-camera', _liveCams\)/);
  assert.match(idx, /launchChecklist\.note\('costream-out'\)/);
});

test('ingestStatus tells listeners once per connect, not on every refresh', () => {
  const ing = require('../lib/ingestStatus');
  ing._reset();
  const seen = [];
  ing.onConnect((room, src) => seen.push(room + ':' + src));
  ing.mark('room-a', true, 'encoder');
  ing.mark('room-a', true, 'encoder');
  ing.mark('room-a', false);
  ing.mark('room-a', true, 'encoder');
  assert.deepStrictEqual(seen, ['room-a:encoder', 'room-a:encoder']);
  ing._reset();
});

test('OBS over WHIP also counts as "OBS connected"', () => {
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /require\('\.\/lib\/whip'\)\.create\(\{\n  onPublish: function\(\) \{ launchChecklist\.note\('obs-in'\); \}/);
  const whip = fs.readFileSync(path.join(__dirname, '..', 'lib', 'whip.js'), 'utf8');
  assert.match(whip, /opts\.onPublish\(roomId\)/);
});

test('nginx: out of date, current, or not judged when unreadable', () => {
  const Database2 = require('better-sqlite3');
  const lib2 = require('../lib/launchChecklist');
  const find2 = (r, id) => [].concat(...r.groups.map((g) => g.items)).find((i) => i.id === id);
  const mk = (txt) => lib2.create({ db: new Database2(':memory:'), exists: () => false, readText: () => txt }).report({}, {});
  assert.strictEqual(find2(mk('http { server { location / {} } }'), 'nginx').state, 'todo');
  assert.strictEqual(find2(mk('proxy_cache_path /x keys_zone=hls_auth:2m; location /l/ { }'), 'nginx').state, 'ok');
  assert.strictEqual(find2(mk(null), 'nginx'), undefined);
});
