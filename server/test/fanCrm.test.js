'use strict';
var test = require('node:test');
var assert = require('node:assert');
var Database = require('better-sqlite3');
var crm = require('../lib/fanCrm');

var NOW = 1800000000, DAY = 86400;
function setup() {
  var db = new Database(':memory:');
  db.exec('CREATE TABLE rooms (room_id TEXT PRIMARY KEY, host_id TEXT, created_at INTEGER);' +
    'CREATE TABLE gifts (id TEXT PRIMARY KEY, room_id TEXT, from_user TEXT, emoji TEXT, name TEXT, value_cents INTEGER, creator_cents INTEGER, platform_cents INTEGER, ts INTEGER, to_guest_id TEXT);' +
    'CREATE TABLE super_chats (id TEXT PRIMARY KEY, room_id TEXT, user_id TEXT, username TEXT, message TEXT, amount_cents INTEGER, creator_cents INTEGER, platform_cents INTEGER, tier_color TEXT, ts INTEGER);');
  db.exec("INSERT INTO rooms VALUES ('r1','host',0),('r2','host',0),('other','someone',0)");
  var c = crm.create({ db: db, nowSec: function () { return NOW; } });
  var n = 0;
  var gift = function (room, name, uid, cents, daysAgo) { db.prepare('INSERT INTO gifts (id, room_id, from_user, value_cents, creator_cents, platform_cents, ts, from_user_id) VALUES (?,?,?,?,0,0,?,?)').run('g' + (n++), room, name, cents, NOW - daysAgo * DAY, uid); };
  var sc = function (room, name, uid, cents, daysAgo) { db.prepare("INSERT INTO super_chats VALUES (?,?,?,?,'hi',?,0,0,'#fff',?)").run('s' + (n++), room, uid, name, cents, NOW - daysAgo * DAY); };
  return { db: db, c: c, gift: gift, sc: sc };
}

test('supporters fall into groups by spend and recency', function () {
  var t = setup();
  t.gift('r1', 'Ann', 'u-ann', 1500, 5); t.sc('r2', 'Ann', 'u-ann', 1000, 10);   // $25 in 90 d → superfan, new? first 10 d ago → new
  t.gift('r1', 'Bo', 'u-bo', 300, 60);                                               // supporter, lapsed, not new
  t.gift('r1', 'Old', null, 500, 200);                                               // before ids: grouped by name, lapsed
  t.gift('other', 'Ann', 'u-ann', 9999, 1);                                          // someone else's room: ignored
  t.gift('r1', 'Host', 'host', 500, 1);                                              // the creator themself: ignored
  t.gift('r1', 'Ann', 'u-ann', 0, 1);                                                // free gift: ignored
  t.gift('r1', 'Ancient', 'u-x', 500, 400);                                          // older than a year: ignored
  var r = t.c.supporters('host');
  assert.deepStrictEqual(r.fans.map(function (f) { return f.name; }), ['Ann', 'Bo', 'Old']);
  assert.deepStrictEqual(r.fans[0].tags, ['superfan', 'supporter', 'new']);
  assert.strictEqual(r.fans[0].totalCents, 2500); assert.strictEqual(r.fans[0].count, 2);
  assert.deepStrictEqual(r.fans[1].tags, ['supporter', 'lapsed']);
  assert.deepStrictEqual(r.fans[2].tags, ['lapsed']);
  assert.strictEqual(r.fans[2].key, null);
  assert.deepStrictEqual(r.segments, { superfans: 1, supporters: 2, new: 1, lapsed: 2 });
  assert.strictEqual(r.fans[0].lastAt, (NOW - 5 * DAY) * 1000);
});

test('email alerts: opt in, out, unsubscribe by token', function () {
  var t = setup();
  assert.throws(function () { t.c.optIn('host', 'host'); }, /own_channel/);
  t.c.optIn('host', 'u1'); t.c.optIn('host', 'u1'); t.c.optIn('host', 'u2');
  assert.strictEqual(t.c.optinCount('host'), 2);
  assert.strictEqual(t.c.isOptedIn('host', 'u1'), true);
  var tok = t.c.optins('host')[0].token;
  assert.match(tok, /^[0-9a-f]{40}$/);
  assert.strictEqual(t.c.unsubscribe('nope'), null);
  assert.strictEqual(t.c.unsubscribe(tok), 'host');
  assert.strictEqual(t.c.unsubscribe(tok), null);          // a used link does nothing
  assert.strictEqual(t.c.optOut('host', 'u2'), true);
  assert.strictEqual(t.c.optinCount('host'), 0);
});

test('live email: escaped, with an unsubscribe link and header', async function () {
  var t = setup();
  t.c.optIn('host', 'u1'); t.c.optIn('host', 'u2'); t.c.optIn('host', 'u3');
  var sent = [];
  var pg = { query: function (sql, args) {
    assert.deepStrictEqual(args[0].sort(), ['u1', 'u2', 'u3']);
    return Promise.resolve({ rows: [{ id: 'u1', email: 'a@example.com' }, { id: 'u2', email: 'b@example.com' }] });   // u3 has no email
  } };
  var out = await crm.sendLiveEmails({ crm: t.c, pg: pg, appUrl: 'https://app.test/', sendEmail: function (to, subj, html, h) {
    sent.push({ to: to, subj: subj, html: html, h: h });
    return to === 'b@example.com' ? Promise.reject(new Error('bounce')) : Promise.resolve({ id: 'x' });
  } }, 'host', { hostName: 'Hana <b>', title: 'Q&A "night"', roomId: 'room 1' });
  assert.deepStrictEqual(out, { sent: 1, failed: 1, skipped: 1 });
  var a = sent.filter(function (s) { return s.to === 'a@example.com'; })[0];
  assert.strictEqual(a.subj, 'Hana <b> is live now');
  assert.ok(a.html.indexOf('Hana &lt;b&gt;') > 0 && a.html.indexOf('Q&amp;A &quot;night&quot;') > 0);
  assert.ok(a.html.indexOf('https://app.test/?room=room%201') > 0);
  var tok = t.c.optins('host').filter(function (r) { return r.user_id === 'u1'; })[0].token;
  assert.strictEqual(a.h['List-Unsubscribe'], '<https://app.test/api/fans/unsubscribe?t=' + tok + '>');
  assert.ok(a.html.indexOf('/api/fans/unsubscribe?t=' + tok) > 0);
});

test('no opted-in fans: nothing is looked up or sent', async function () {
  var t = setup();
  var out = await crm.sendLiveEmails({ crm: t.c, pg: { query: function () { throw new Error('should not query'); } }, sendEmail: function () { throw new Error('no'); } }, 'host', {});
  assert.deepStrictEqual(out, { sent: 0, failed: 0, skipped: 0 });
});
