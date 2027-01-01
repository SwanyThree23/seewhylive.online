'use strict';
// Automations (outbound webhooks): any creator account can use them (account
// roles are viewer/standard); each delivery's result is saved; Test sends to
// one link only and says how it went.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.DB_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'owh-')), 't.db');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-automations';
const wh = require('../services/webhookService');
const TEN = '00000000-0000-0000-0000-000000000001';

function server() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.tenantId = TEN; next(); });
  app.use('/api/outbound-webhooks', require('../routes/outboundWebhooks'));
  return new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
}
function call(s, method, p, tok, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request({ host: '127.0.0.1', port: s.address().port, path: '/api/outbound-webhooks' + p, method, headers: Object.assign({ Authorization: 'Bearer ' + tok }, data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}) }, (res) => {
      let b = ''; res.on('data', (c) => { b += c; }); res.on('end', () => resolve({ status: res.statusCode, body: b ? JSON.parse(b) : null }));
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}
const tok = (role, id) => jwt.sign({ userId: id || 'aaaaaaaa-0000-4000-8000-00000000000a', id: id || 'aaaaaaaa-0000-4000-8000-00000000000a', role, tenantId: TEN }, process.env.JWT_SECRET);

test('a standard creator account can add, list, test and delete; guests can\'t', async () => {
  const s = await server();
  try {
    assert.strictEqual((await call(s, 'GET', '/', tok('guest', 'guest-1'))).status, 403);
    const std = tok('standard');
    const add = await call(s, 'POST', '/', std, { url: 'https://nonexistent-host.invalid/hook', events: ['room.started', 'nope'] });
    assert.strictEqual(add.status, 201, JSON.stringify(add.body));
    assert.deepStrictEqual(add.body.events, ['room.started']);
    assert.match(add.body.secret, /^[0-9a-f]{64}$/);
    let list = await call(s, 'GET', '/', std);
    assert.strictEqual(list.body.webhooks.length, 1);
    assert.strictEqual(list.body.webhooks[0].last_status, null);
    assert.ok(!('secret' in list.body.webhooks[0]), 'the secret is shown only once');
    const t = await call(s, 'POST', '/' + add.body.id + '/test', std);
    assert.deepStrictEqual(t.body, { ok: false, status: 'unreachable' });
    list = await call(s, 'GET', '/', std);
    assert.strictEqual(list.body.webhooks[0].last_status, 'unreachable');
    assert.ok(list.body.webhooks[0].last_at > 0);
    // another account can't test or delete it
    const other = tok('viewer', 'bbbbbbbb-0000-4000-8000-00000000000b');
    assert.strictEqual((await call(s, 'POST', '/' + add.body.id + '/test', other)).status, 404);
    assert.strictEqual((await call(s, 'DELETE', '/' + add.body.id, other)).status, 404);
    assert.strictEqual((await call(s, 'DELETE', '/' + add.body.id, std)).status, 200);
  } finally { s.close(); }
});

test('deliveries to private addresses are refused and recorded; names resolving there too', async () => {
  const row = { id: null, url: 'https://localhost/hook', secret: 'x'.repeat(64), events: '["*"]' };
  const st = await new Promise((r) => wh.fireOne(row, 'test', {}, r));
  assert.strictEqual(st, 'blocked');
  const src = fs.readFileSync(path.join(__dirname, '..', 'services', 'webhookService.js'), 'utf8');
  const re = new RegExp(/_DELIVER_SSRF_RE = \/(.+)\/i;/.exec(src)[1], 'i');
  ['169.254.169.254', '100.64.0.1', '0.1.2.3', '10.1.1.1', '::ffff:127.0.0.1', 'fd12:3456::1', 'fe80::1'].forEach((ip) => assert.ok(re.test(ip), ip + ' is blocked'));
  ['93.184.216.34', '2606:4700::1111'].forEach((ip) => assert.ok(!re.test(ip), ip + ' is allowed'));
});

test('the old mock automations page is gone; the tab shows the real one', () => {
  const fe = path.join(__dirname, '..', '..', 'frontend', 'src');
  assert.ok(!fs.existsSync(path.join(fe, 'components', 'N8nTab.jsx')));
  const app = fs.readFileSync(path.join(fe, 'App.jsx'), 'utf8');
  assert.match(app, /<AutomationsTab addToast=\{addToast\} \/>/);
  const tab = fs.readFileSync(path.join(fe, 'components', 'AutomationsTab.jsx'), 'utf8');
  assert.match(tab, /\/api\/outbound-webhooks/);
  ['runs24h', 'successRate', 'srv1581658'].forEach((s) => assert.ok(!tab.includes(s)));
});
