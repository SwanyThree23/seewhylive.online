'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const giftLib = require('../lib/giftCards');
const shopLib = require('../lib/songShop');

const HOST = 'host-1';
const OTHER = 'host-2';

function setup() {
  const db = new Database(':memory:');
  const sessions = {};
  const created = [];
  let n = 0;
  const stripe = {
    accounts: { retrieve: async () => ({ charges_enabled: true }) },
    checkout: { sessions: {
      create: async (p) => { created.push(p); const id = 'cs_test_gc' + String(++n).padStart(10, '0'); return { id, url: 'https://checkout.stripe.com/c/pay/' + id }; },
      retrieve: async (id) => { if (!sessions[id]) throw new Error('no such'); return sessions[id]; },
    } },
  };
  let t = 1e12;
  const lookupCreator = async (id) => (id === HOST ? { name: 'Sam', acct: 'acct_1234567890AB' } : id === OTHER ? { name: 'Kim', acct: 'acct_1234567890CD' } : null);
  const gifts = giftLib.create({ db, getStripe: () => stripe, lookupCreator, origin: 'https://seewhylive.online', secret: 'gift-test-secret', now: () => t });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gift-'));
  const full = path.join(dir, 'full.mp3');
  fs.writeFileSync(full, 'FULL-SONG');
  const remix = { songFile: (u, id) => ({ title: 'Night Drive', file: full, kind: 'song' }) };
  const shop = shopLib.create({ db, remix, getStripe: () => stripe, dataDir: dir, origin: 'https://seewhylive.online', now: () => t, lookupCreator,
    makePreview: async (src, dst) => fs.writeFileSync(dst, 'PREVIEW'), giftCards: gifts });
  // A bought gift card: checkout, then Stripe says it's paid, then claim.
  async function buyCard(creator, cents) {
    await gifts.buy(creator, cents, '/song.html?id=x');
    const p = created[created.length - 1];
    const id = 'cs_test_gc' + String(n).padStart(10, '0');
    sessions[id] = { id, payment_status: 'paid', amount_total: cents, metadata: p.metadata };
    return gifts.claim(id);
  }
  const tokenOf = (link) => new URL(link).searchParams.get('card');
  return { db, gifts, shop, sessions, created, buyCard, tokenOf, tick: (ms) => { t += ms; } };
}

test('buying a gift card is a 90/10 destination charge for that creator, fixed amounts only', async () => {
  const { gifts, created } = setup();
  await assert.rejects(gifts.buy(HOST, 777), /gift card amounts/);
  await gifts.buy(HOST, 2500, '/song.html?id=abc');
  const p = created[0];
  assert.strictEqual(p.line_items[0].price_data.unit_amount, 2500);
  assert.deepStrictEqual(p.payment_intent_data.transfer_data, { destination: 'acct_1234567890AB' });
  assert.strictEqual(p.payment_intent_data.application_fee_amount, 250);
  assert.strictEqual(p.metadata.type, 'giftcard');
  assert.strictEqual(p.metadata.creatorId, HOST);
  assert.strictEqual(p.cancel_url, 'https://seewhylive.online/song.html?id=abc');
  assert.match(p.success_url, /\/gift\.html\?gift_session=\{CHECKOUT_SESSION_ID\}$/);
  gifts.setEnabled(HOST, false);
  await assert.rejects(gifts.buy(HOST, 2500), /isn.t selling gift cards/);
  assert.strictEqual((await gifts.forCreator(HOST)).open, false);
  gifts.setEnabled(HOST, true);
  assert.strictEqual((await gifts.forCreator(HOST)).open, true);
});

test('a card is made once, only when paid, and only its hash is stored', async () => {
  const { db, gifts, sessions, created, buyCard, tokenOf } = setup();
  const c = await buyCard(HOST, 1000);
  assert.strictEqual(c.cents, 1000);
  assert.strictEqual(c.creatorName, 'Sam');
  const token = tokenOf(c.link);
  assert.match(token, giftLib.TOKEN_RE);
  const again = await gifts.claim(Object.keys(sessions)[0]);
  assert.strictEqual(again.link, c.link);
  assert.strictEqual(again.created, false);
  assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM gift_cards').get().n, 1);
  const raw = JSON.stringify(db.prepare('SELECT * FROM gift_cards').all());
  assert.ok(!raw.includes(token), 'the link secret is not stored');
  // Unpaid or tampered sessions make no card.
  await gifts.buy(HOST, 1000);
  const id2 = 'cs_test_gc0000000002';
  sessions[id2] = { id: id2, payment_status: 'unpaid', amount_total: 1000, metadata: created[1].metadata };
  await assert.rejects(gifts.claim(id2), /isn.t paid/);
  sessions[id2] = { id: id2, payment_status: 'paid', amount_total: 50, metadata: created[1].metadata };
  await assert.rejects(gifts.claim(id2), /isn.t paid/);
  await assert.rejects(gifts.claim('not-a-session'), /Bad gift card/);
  const info = await gifts.info(token);
  assert.deepStrictEqual(info, { creatorId: HOST, creatorName: 'Sam', cents: 1000, balanceCents: 1000 });
  await assert.rejects(gifts.info('A'.repeat(24)), /doesn.t work/);
});

test('a card that covers the price unlocks the song with no second payment', async () => {
  const { shop, gifts, created, buyCard, tokenOf } = setup();
  const l = await shop.list(HOST, 'remix-1', { price: '1.29', rights: true });
  const token = tokenOf((await buyCard(HOST, 500)).link);
  const before = created.length;
  assert.deepStrictEqual(shop.giftQuote(l.id, null, token), { balanceCents: 500, useCents: 129, payCents: 0, priceCents: 129 });
  const r = await shop.checkout(l.id, null, token);
  assert.strictEqual(created.length, before, 'no Stripe checkout');
  assert.strictEqual(r.gift, true);
  const ref = new URL('https://x' + r.url).searchParams.get('song_session');
  assert.match(ref, giftLib.GRANT_RE);
  const d = await shop.download(l.id, ref);
  assert.strictEqual(fs.readFileSync(d.file, 'utf8'), 'FULL-SONG');
  assert.strictEqual((await gifts.info(token)).balanceCents, 371);
  // A grant only opens the item it was for; made-up grants open nothing.
  await assert.rejects(shop.download(l.id, 'gc_' + 'A'.repeat(24)), /Bad download link|isn.t paid/);
});

test('part of the price: the rest goes to checkout, the part is held, confirmed when paid, released if not', async () => {
  const { shop, gifts, sessions, created, buyCard, tokenOf, tick } = setup();
  await shop.list(HOST, 'remix-1', { price: '20', rights: true });
  const l = (await shop.byHost(HOST))[0];
  const token = tokenOf((await buyCard(HOST, 1000)).link);
  await shop.checkout(l.id, null, token);
  const p = created[created.length - 1];
  assert.strictEqual(p.line_items[0].price_data.unit_amount, 1000, 'pays the $10 the card does not cover');
  assert.strictEqual(p.payment_intent_data.application_fee_amount, 100, '90/10 on what is actually paid');
  assert.strictEqual(p.metadata.giftCents, '1000');
  assert.ok(p.expires_at > 0);
  assert.strictEqual((await gifts.info(token)).balanceCents, 0, 'held while checkout is open');
  // Not paid in time: the hold lapses and the card is whole again.
  tick(giftLib.HOLD_MS + 1000);
  assert.strictEqual((await gifts.info(token)).balanceCents, 1000);
  // Paid: the download confirms it for good.
  await shop.checkout(l.id, null, token);
  const id = 'cs_test_gc' + String(created.length).padStart(10, '0');
  sessions[id] = { id, payment_status: 'paid', amount_total: 1000, metadata: created[created.length - 1].metadata };
  await shop.download(l.id, id);
  tick(giftLib.HOLD_MS + 1000);
  assert.strictEqual((await gifts.info(token)).balanceCents, 0);
});

test('never leaves a remainder under the smallest card charge', async () => {
  const { shop, buyCard, tokenOf } = setup();
  await shop.list(HOST, 'remix-1', { price: '5.20', rights: true });
  const l = (await shop.byHost(HOST))[0];
  const token = tokenOf((await buyCard(HOST, 500)).link);
  assert.deepStrictEqual(shop.giftQuote(l.id, null, token), { balanceCents: 500, useCents: 470, payCents: 50, priceCents: 520 });
});

test('a card only works in its own creator\u2019s shop, and the creator sees totals', async () => {
  const { gifts, buyCard, tokenOf } = setup();
  const token = tokenOf((await buyCard(OTHER, 500)).link);
  assert.throws(() => gifts.quote(token, HOST, 129), /different creator/);
  await buyCard(HOST, 2500);
  const m = gifts.mine(HOST);
  assert.strictEqual(m.enabled, true);
  assert.strictEqual(m.sold, 1);
  assert.strictEqual(m.soldCents, 2500);
  assert.strictEqual(m.leftCents, 2500);
  assert.ok(!JSON.stringify(m).includes('cs_test'), 'no session ids or links in the creator view');
  gifts.purgeUser(HOST);
  assert.strictEqual(gifts.mine(HOST).sold, 0);
});

test('the buyer\u2019s receipt carries the gift link, escaped', () => {
  const m = giftLib.receiptEmail({ cents: 2500, creatorName: 'Sam <b>', link: 'https://seewhylive.online/gift.html?card=' + 'Q'.repeat(24) });
  assert.strictEqual(m.subject, 'Your $25 gift card for Sam <b>\u2019s shop');
  assert.match(m.html, /gift\.html\?card=Q{24}/);
  assert.match(m.html, /Sam &lt;b&gt;/);
  assert.doesNotMatch(m.html, /Sam <b>/);
});
