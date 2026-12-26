'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const fanCodesLib = require('../lib/fanCodes');
const shopLib = require('../lib/songShop');

const HOST = 'host-1';

test('making codes: format, percent range, unique per creator, signed in', () => {
  const C = fanCodesLib.create({ db: new Database(':memory:') });
  assert.strictEqual(C.add(HOST, { code: 'x', percentOff: 20 }).error, 'bad-code');
  assert.strictEqual(C.add(HOST, { code: 'FRIDAY20', percentOff: 95 }).error, 'bad-percent');
  assert.strictEqual(C.add('anon-1', { code: 'FRIDAY20', percentOff: 20 }).error, 'sign-in-required');
  const r = C.add(HOST, { code: 'friday-20', percentOff: 20, maxUses: 2, days: 7 });
  assert.ok(r.ok); assert.strictEqual(r.code.code, 'FRIDAY20'); assert.strictEqual(r.code.state, 'on');
  assert.strictEqual(C.add(HOST, { code: 'FRIDAY20', percentOff: 10 }).error, 'taken');
  assert.ok(C.add('host-2', { code: 'FRIDAY20', percentOff: 10 }).ok, 'another creator may use the same word');
});

test('quotes: lower price only, the creator’s own codes, limits, end dates, switch off', () => {
  let t = 1e12;
  const C = fanCodesLib.create({ db: new Database(':memory:'), now: () => t });
  const c = C.add(HOST, { code: 'HALF', percentOff: 50, maxUses: 1, days: 1 }).code;
  const q = C.quote(HOST, ' half ', 999);
  assert.deepStrictEqual([q.ok, q.priceCents, q.fullCents, q.percentOff], [true, 500, 999, 50]);
  assert.strictEqual(C.quote('host-2', 'HALF', 999).error, 'invalid', 'another creator’s code does nothing');
  assert.strictEqual(C.quote(HOST, 'HALF', 90).error, 'too-low', 'never under the smallest card charge');
  assert.strictEqual(C.redeem(c.id, 'cs_1'), true);
  assert.strictEqual(C.redeem(c.id, 'cs_1'), false, 'one use per checkout, however often it is checked');
  assert.strictEqual(C.quote(HOST, 'HALF', 999).error, 'used-up');
  const d = C.add(HOST, { code: 'SOON', percentOff: 10, days: 1 }).code;
  t += 2 * 86400000;
  assert.strictEqual(C.quote(HOST, 'SOON', 999).error, 'expired');
  const e = C.add(HOST, { code: 'OFFON', percentOff: 10 }).code;
  C.setActive(HOST, e.id, false);
  assert.strictEqual(C.quote(HOST, 'OFFON', 999).error, 'invalid');
  assert.strictEqual(C.setActive('host-2', e.id, true).ok, false, 'only the creator');
  C.purgeUser(HOST);
  assert.deepStrictEqual(C.list(HOST), []);
  void d;
});

test('checkout with a code: the lower price goes to checkout and the 90/10 split is on that price', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fancodes-'));
  const full = path.join(dir, 'full.mp3'); fs.writeFileSync(full, 'FULL');
  const remix = { songFile: () => ({ title: 'Night Drive', file: full }) };
  const created = [];
  const sessions = {};
  const stripe = { accounts: { retrieve: async () => ({ charges_enabled: true }) },
    checkout: { sessions: { create: async (p) => { created.push(p); return { url: 'https://checkout.stripe.com/c/pay/x' }; }, retrieve: async (id) => sessions[id] } } };
  const db = new Database(':memory:');
  const C = fanCodesLib.create({ db });
  const shop = shopLib.create({ db, remix, fanCodes: C, getStripe: () => stripe, dataDir: dir, origin: 'https://seewhylive.online', now: () => 1e12,
    lookupCreator: async () => ({ name: 'Sam', acct: 'acct_1234567890AB' }), makePreview: async (s, d) => fs.writeFileSync(d, 'P') });
  const l = await shop.list(HOST, 'remix-1', { price: '10', rights: true });
  const code = C.add(HOST, { code: 'FAN20', percentOff: 20 }).code;
  assert.deepStrictEqual(shop.quote(l.id, 'fan20'), { code: 'FAN20', percentOff: 20, fullCents: 1000, priceCents: 800 });
  assert.throws(() => shop.quote(l.id, 'NOPE'), /doesn.t work/);
  await shop.checkout(l.id, 'FAN20');
  const p = created[0];
  assert.strictEqual(p.line_items[0].price_data.unit_amount, 800);
  assert.strictEqual(p.payment_intent_data.application_fee_amount, 80, '10% of what the fan pays');
  assert.deepStrictEqual([p.metadata.creatorCents, p.metadata.platformCents, p.metadata.fanCode, p.metadata.fullCents], ['720', '80', 'FAN20', '1000']);
  await shop.checkout(l.id);
  assert.strictEqual(created[1].line_items[0].price_data.unit_amount, 1000, 'no code: full price');
  assert.strictEqual(created[1].metadata.fanCode, undefined);
  await assert.rejects(shop.checkout(l.id, 'NOPE'), /doesn.t work/, 'a bad code never reaches checkout');
  // A use counts once the payment is confirmed (the download check).
  sessions.cs_test_paid000000 = { id: 'cs_test_paid000000', payment_status: 'paid', metadata: Object.assign({}, p.metadata) };
  await shop.download(l.id, 'cs_test_paid000000');
  await shop.download(l.id, 'cs_test_paid000000');
  assert.strictEqual(C.list(HOST)[0].uses, 1);
  void code;
});

test('replays use codes the same way, and the routes and account deletion are wired', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'replayShop.js'), 'utf8');
  assert.match(src, /var s = songShop\.split\(price\);/);
  assert.match(src, /unit_amount: price,/);
  assert.match(src, /deps\.fanCodes\.redeem\(m\.fanCodeId, s\.id\)/);
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /app\.post\('\/api\/fan-codes', requireAuth/);
  assert.match(idx, /fanCodes\.purgeUser\(uid\)/);
  ['songShop', 'replayShop'].forEach((r) => assert.match(fs.readFileSync(path.join(__dirname, '..', 'routes', r + '.js'), 'utf8'), /router\.post\('\/:id\/quote'/));
});

test('after buying, the sale page lists up to 4 more from the same creator (not this item or its series)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'more-'));
  const songs = {};
  ['a', 'b', 'c', 'd', 'e', 'f'].forEach((k) => { const f = path.join(dir, k + '.mp3'); fs.writeFileSync(f, k); songs['r-' + k] = { title: 'Song ' + k.toUpperCase(), file: f }; });
  const remix = { songFile: (u, id) => songs[id] };
  const stripe = { accounts: { retrieve: async () => ({ charges_enabled: true }) }, checkout: { sessions: {} } };
  let t = 1e12;
  const shop = shopLib.create({ db: new Database(':memory:'), remix, getStripe: () => stripe, dataDir: dir, origin: 'https://seewhylive.online', now: () => (t += 1000),
    lookupCreator: async () => ({ name: 'Sam', acct: 'acct_1234567890AB' }), makePreview: async (s, d) => fs.writeFileSync(d, 'P') });
  const ls = [];
  for (const k of ['a', 'b', 'c', 'd', 'e', 'f']) ls.push(await shop.list(HOST, 'r-' + k, { price: '2', rights: true }));
  const info = await shop.publicInfo(ls[0].id);
  assert.strictEqual(info.more.length, 4);
  assert.ok(!info.more.some((x) => x.id === ls[0].id));
  assert.match(info.more[0].url, /^https:\/\/seewhylive\.online\/song\.html\?id=/);
  assert.deepStrictEqual(Object.keys(info.more[0]).sort(), ['id', 'priceCents', 'title', 'url']);
});
