'use strict';
// Panel tips: no tip without the creator's Stripe account (the platform
// would keep it all), the alert uses the account name, and a confirmed tip
// is recorded once, in panel_tips and the creator's earnings, even after a
// restart.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const express = require('express');
const Database = require('better-sqlite3');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ptip-'));
const dbPath = path.join(dir, 'seewhy.db');
const prevDb = process.env.DB_PATH;
if (!process.env.LOG_DIR) process.env.LOG_DIR = dir;
process.env.DB_PATH = dbPath;
const sq = new Database(dbPath);
sq.exec('CREATE TABLE user_profiles (user_id TEXT PRIMARY KEY, stripe_account_id TEXT)');

const STREAM = '6990f5f2-4823-453e-a1fc-dc9d0000aa01';
const CREATOR = '11111111-1111-4111-8111-111111111111';
const FAN = '44444444-4444-4444-8444-444444444444';
const pgInserts = [];
function stub(rel, exports) {
  const p = require.resolve(rel);
  require.cache[p] = { id: p, filename: p, loaded: true, exports };
}
stub('../db', {
  query: async (sql, args) => {
    if (/FROM streams/.test(sql)) return { rows: args[0] === STREAM ? [{ id: STREAM, creator_id: CREATOR, tenant_id: 't1' }] : [] };
    if (/FROM users/.test(sql)) return { rows: [{ username: 'finn_real' }] };
    if (/INSERT INTO panel_tips/.test(sql)) {
      if (!pgInserts.some((r) => r[9] === args[9])) pgInserts.push(args);
      return { rows: [] };
    }
    return { rows: [] };
  },
});
const hooks = [], callbacks = new Map(), intents = [];
stub('../stripe', {
  createPanelTipIntent: async (streamId, senderId, senderName, amt, acct, meta) => {
    intents.push({ senderName, acct, meta });
    return { clientSecret: 'cs', paymentIntentId: 'pi_tip_' + intents.length, amountCents: amt };
  },
  registerPaymentCallback: (id, cb) => callbacks.set(id, cb),
  onUnclaimedPayment: (fn) => hooks.push(fn),
});
stub('../middleware/auth', (req, res, next) => { req.tenantId = 't1'; req.user = { id: req.get('x-user') || 'anon' }; next(); });

delete require.cache[require.resolve('../analytics')];
const analytics = require('../analytics');
const router = require('../routes/panelTips');
test.after(() => { if (prevDb === undefined) delete process.env.DB_PATH; else process.env.DB_PATH = prevDb; });

const alerts = [];
const app = express();
app.use(express.json());
app.set('io', { to: () => ({ emit: (ev, d) => alerts.push(d) }) });
router.attach(app);
app.use('/api/panel-tips', router);

function post(user, body) {
  return new Promise((resolve) => {
    const srv = app.listen(0, () => {
      const data = JSON.stringify(body);
      const req = http.request({ port: srv.address().port, path: '/api/panel-tips/' + STREAM, method: 'POST', headers: { 'content-type': 'application/json', 'x-user': user } }, (res) => {
        let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => { srv.close(); resolve({ status: res.statusCode, body: JSON.parse(b || '{}') }); });
      });
      req.end(data);
    });
  });
}
const earned = () => analytics.getCreatorAnalytics(CREATOR, 'month').creatorCents;

test('no Stripe account: no tip', async () => {
  const r = await post(FAN, { amountCents: 500, senderName: 'TheHost' });
  assert.strictEqual(r.status, 409);
  assert.strictEqual(intents.length, 0);
});

test('own stream and anonymous are refused', async () => {
  sq.prepare('INSERT INTO user_profiles VALUES (?, ?)').run(CREATOR, 'acct_1234567890AB');
  assert.strictEqual((await post(CREATOR, { amountCents: 500 })).status, 400);
  assert.strictEqual((await post('anon', { amountCents: 500 })).status, 401);
});

test('live tip: account name, recorded once', async () => {
  const r = await post(FAN, { amountCents: 500, senderName: 'TheHost', message: 'hi' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(intents[0].senderName, 'finn_real');
  assert.strictEqual(intents[0].acct, 'acct_1234567890AB');
  assert.strictEqual(intents[0].meta.creatorId, CREATOR);
  callbacks.get('pi_tip_1')();
  callbacks.get('pi_tip_1')();
  assert.strictEqual(pgInserts.length, 1);
  assert.strictEqual(pgInserts[0][4], 'finn_real');
  assert.strictEqual(earned(), 450);
  assert.strictEqual(alerts.length, 1, 'one alert');
});

test('after a restart the webhook records it from the PaymentIntent', () => {
  const pi = { id: 'pi_tip_restart', amount: 1000, metadata: { service: 'seewhy-panel-tip', streamId: STREAM, senderId: FAN, senderName: 'finn_real', tenantId: 't1', creatorId: CREATOR, message: 'yo' } };
  hooks.forEach((h) => h(pi));
  hooks.forEach((h) => h(pi));
  assert.strictEqual(pgInserts.length, 2);
  assert.strictEqual(earned(), 1350);
  hooks.forEach((h) => h({ id: 'pi_gift', amount: 500, metadata: { service: 'seewhy-live' } }));
  assert.strictEqual(pgInserts.length, 2, 'other payments ignored');
  // and a refund finds it
  assert.strictEqual(analytics.reverseEarning(['pi_tip_restart'], 1000, 1000, 'refund'), 1000);
});
