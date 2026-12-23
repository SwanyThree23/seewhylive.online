'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const lib = require('../lib/newsletter');

function setup() {
  const db = new Database(':memory:');
  let t = 1_800_000_000_000;
  const sent = [], logs = [];
  const emails = { c1: 'creator@example.com', f1: 'fan1@example.com', f2: 'fan2@example.com', f3: '' };
  const nl = lib.create({
    db, now: () => t, appUrl: 'https://seewhylive.online/',
    logger: { info: (...a) => logs.push(JSON.stringify(a)), warn: (...a) => logs.push(JSON.stringify(a)) },
    emailsFor: async (ids) => ids.filter((i) => i in emails).map((i) => ({ id: i, email: emails[i] })),
    sendEmail: async (to, subject, html, headers) => { sent.push({ to, subject, html, headers }); return { id: 'x' }; },
  });
  return { nl, db, sent, logs, tick: (ms) => { t += ms; } };
}
const wait = () => new Promise((r) => setImmediate(r));
const flush = async () => { for (let i = 0; i < 10; i++) await wait(); };

test('sign up is separate per creator, own channel refused, bad ids refused', () => {
  const { nl } = setup();
  nl.subscribe('c1', 'f1');
  nl.subscribe('c1', 'f1');
  assert.strictEqual(nl.count('c1'), 1);
  assert.strictEqual(nl.isSubscribed('c1', 'f1'), true);
  assert.strictEqual(nl.isSubscribed('c2', 'f1'), false);
  assert.throws(() => nl.subscribe('c1', 'c1'), /own newsletter/);
  assert.throws(() => nl.subscribe("c1' --", 'f1'), /Bad id/);
  nl.unsubscribe('c1', 'f1');
  assert.strictEqual(nl.count('c1'), 0);
});

test('an issue goes to signed-up fans only, with unsubscribe, and addresses are never logged', async () => {
  const { nl, sent, logs, db } = setup();
  nl.subscribe('c1', 'f1'); nl.subscribe('c1', 'f2'); nl.subscribe('c1', 'f3'); nl.subscribe('c2', 'f1');
  let finished;
  const r = await nl.send('c1', { subject: 'Friday <set>', body: 'New beats tonight.\n\nTickets: https://seewhylive.online/x. See you!' }, 'Sam', (o) => { finished = o; });
  assert.strictEqual(r.recipients, 3);
  await flush();
  assert.deepStrictEqual(finished, { sent: 2, failed: 0 });
  assert.deepStrictEqual(sent.map((s) => s.to).sort(), ['fan1@example.com', 'fan2@example.com']);
  const m = sent[0];
  assert.strictEqual(m.subject, 'Friday <set>');
  assert.ok(m.html.includes('Friday &lt;set&gt;') && !m.html.includes('<set>'), 'subject escaped in the html');
  assert.ok(m.html.includes('<a href="https://seewhylive.online/x" style="color:#8a6a1f">https://seewhylive.online/x</a>.'), 'link made clickable, trailing dot kept outside');
  const tok = db.prepare("SELECT token FROM newsletter_subs WHERE creator_id='c1' AND user_id=?").get(m.to === 'fan1@example.com' ? 'f1' : 'f2').token;
  assert.strictEqual(m.headers['List-Unsubscribe'], '<https://seewhylive.online/api/newsletter/unsubscribe?t=' + tok + '>');
  assert.ok(m.html.includes('/api/newsletter/unsubscribe?t=' + tok));
  assert.ok(!logs.join(' ').includes('@example.com'), 'no address in logs');
  const mine = nl.mine('c1');
  assert.strictEqual(mine.subscribers, 3);
  assert.deepStrictEqual(Object.keys(mine).sort(), ['emailReady', 'issues', 'nextAllowedAt', 'subscribers']);
  assert.ok(!JSON.stringify(mine).includes('f1'), 'creator view has no fan ids');
  assert.strictEqual(mine.issues[0].sent, 2);
  assert.strictEqual(nl.archive('c1')[0].subject, 'Friday <set>');
  // one-click unsubscribe
  assert.strictEqual(nl.unsubscribeToken(tok), 'c1');
  assert.strictEqual(nl.unsubscribeToken(tok), null);
  assert.strictEqual(nl.unsubscribeToken('nope'), null);
});

test('one issue per 20 hours, needs fans and a real body', async () => {
  const { nl, tick } = setup();
  await assert.rejects(nl.send('c1', { subject: 'Hi', body: 'Hello there fans' }, 'Sam'), /No one has signed up/);
  nl.subscribe('c1', 'f1');
  await assert.rejects(nl.send('c1', { subject: '', body: 'Hello there fans' }, 'Sam'), /subject/);
  await assert.rejects(nl.send('c1', { subject: 'Hi', body: 'short' }, 'Sam'), /a little more/);
  await nl.send('c1', { subject: 'Hi', body: 'Hello there fans' }, 'Sam');
  await assert.rejects(nl.send('c1', { subject: 'Again', body: 'Hello there fans' }, 'Sam'), (e) => e.status === 429);
  tick(nl.GAP_MS);
  await nl.send('c1', { subject: 'Again', body: 'Hello there fans' }, 'Sam');
  await flush();
  assert.strictEqual(nl.mine('c1').issues.length, 2);
});

test('test copy goes only to the creator, 5 an hour', async () => {
  const { nl, sent } = setup();
  nl.subscribe('c1', 'f1');
  for (let i = 0; i < 5; i++) await nl.sendTest('c1', { subject: 'Draft', body: 'Hello there fans' }, 'Sam');
  assert.ok(sent.every((s) => s.to === 'creator@example.com' && s.subject === '[Test] Draft' && s.html.includes('test copy')));
  await assert.rejects(nl.sendTest('c1', { subject: 'Draft', body: 'Hello there fans' }, 'Sam'), (e) => e.status === 429);
  assert.strictEqual(nl.mine('c1').issues.length, 0, 'tests are not issues');
});

test('nothing is recorded or sent when email is not set up', async () => {
  const db = new Database(':memory:');
  const nl = lib.create({ db, emailReady: () => false, emailsFor: async () => [], sendEmail: async () => { throw new Error('no'); } });
  nl.subscribe('c1', 'f1');
  await assert.rejects(nl.send('c1', { subject: 'Hi', body: 'Hello there fans' }, 'Sam'), (e) => e.status === 503);
  await assert.rejects(nl.sendTest('c1', { subject: 'Hi', body: 'Hello there fans' }, 'Sam'), (e) => e.status === 503);
  assert.strictEqual(nl.mine('c1').issues.length, 0);
  assert.strictEqual(nl.mine('c1').emailReady, false);
});

test('account deletion removes sign-ups and issues', async () => {
  const { nl } = setup();
  nl.subscribe('c1', 'f1'); nl.subscribe('c2', 'c1');
  await nl.send('c1', { subject: 'Hi', body: 'Hello there fans' }, 'Sam');
  await flush();
  nl.purgeUser('c1');
  assert.strictEqual(nl.count('c1'), 0);
  assert.strictEqual(nl.count('c2'), 0);
  assert.deepStrictEqual(nl.archive('c1'), []);
});
