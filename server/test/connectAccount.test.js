'use strict';
// Stripe Connect accounts are created and saved by the server, reused on the
// next onboarding, and reported from Stripe's own account state.
const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');
const connect = require('../lib/connectAccount');

function setup() {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE user_profiles (user_id TEXT PRIMARY KEY, username TEXT, stripe_account_id TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)');
  const calls = { create: 0, links: [], login: 0 };
  const accounts = {};
  const stripe = {
    accounts: {
      create: async (o) => { calls.create++; const id = 'acct_1Test' + String(calls.create).padStart(6, '0'); accounts[id] = { charges_enabled: false, payouts_enabled: false, details_submitted: false, email: o.email }; return { id }; },
      retrieve: async (id) => accounts[id],
      createLoginLink: async (id) => { calls.login++; return { url: 'https://connect.stripe.com/express/' + id }; },
    },
    accountLinks: { create: async (o) => { calls.links.push(o); return { url: 'https://connect.stripe.com/setup/' + o.account }; } },
  };
  const c = connect.create({ db, getStripe: () => stripe, origin: 'https://example.test/', logger: { warn() {} } });
  return { db, c, calls, accounts };
}

test('onboarding creates one account, saves it, and reuses it', async () => {
  const { db, c, calls } = setup();
  const a = await c.onboard('u1', 'u1@example.test');
  assert.match(a.accountId, connect.ACCT_RE);
  assert.strictEqual(a.created, true);
  assert.strictEqual(db.prepare('SELECT stripe_account_id AS a FROM user_profiles WHERE user_id = ?').get('u1').a, a.accountId);
  const b = await c.onboard('u1', '');
  assert.strictEqual(b.accountId, a.accountId);
  assert.strictEqual(b.created, false);
  assert.strictEqual(calls.create, 1);
  assert.strictEqual(calls.links[0].return_url, 'https://example.test/?stripe=return');
});

test('an existing profile row keeps its other fields', async () => {
  const { db, c } = setup();
  db.prepare("INSERT INTO user_profiles (user_id, username, created_at, updated_at) VALUES ('u2', 'gus', 1, 1)").run();
  await c.onboard('u2', 'g@example.test');
  assert.strictEqual(db.prepare("SELECT username FROM user_profiles WHERE user_id = 'u2'").get().username, 'gus');
});

test('no email, no account: refused with a reason', async () => {
  const { c } = setup();
  await assert.rejects(c.onboard('u3', ''), (e) => e.status === 400);
});

test('status comes from Stripe, not from the platform having a key', async () => {
  const { c, accounts } = setup();
  assert.deepStrictEqual(await c.status('nobody'), { connected: false, chargesEnabled: false, payoutsEnabled: false, detailsSubmitted: false });
  const { accountId } = await c.onboard('u4', 'x@example.test');
  assert.strictEqual((await c.status('u4')).chargesEnabled, false);
  accounts[accountId].charges_enabled = true; accounts[accountId].details_submitted = true;
  await c.onboard('u4', ''); // onboarding again clears the cached status
  const st = await c.status('u4');
  assert.strictEqual(st.connected, true);
  assert.strictEqual(st.chargesEnabled, true);
});

test('dashboard: onboarding link until details are in, then a login link', async () => {
  const { c, accounts, calls } = setup();
  await assert.rejects(c.dashboardLink('u5'), (e) => e.status === 409);
  const { accountId } = await c.onboard('u5', 'y@example.test');
  assert.strictEqual((await c.dashboardLink('u5')).onboarding, true);
  accounts[accountId].details_submitted = true;
  await c.onboard('u5', '');
  const d = await c.dashboardLink('u5');
  assert.strictEqual(d.onboarding, false);
  assert.strictEqual(calls.login, 1);
});

test('the server wires it in and the fake payout route is gone', () => {
  const idx = fs.readFileSync(path.join(__dirname, '../index.js'), 'utf8');
  const routes = fs.readFileSync(path.join(__dirname, '../routes.js'), 'utf8');
  assert.match(idx, /app\.get\('\/api\/creator\/onboard\/status'/);
  assert.match(idx, /app\.get\('\/api\/connect\/dashboard'/);
  assert.match(idx, /automatic: true/);
  assert.doesNotMatch(routes, /connected: !!\(process\.env\.STRIPE_SECRET_KEY\)/);
  assert.doesNotMatch(routes, /router\.post\('\/payments\/payout'/);
});
