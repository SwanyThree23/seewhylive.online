'use strict';
var test = require('node:test');
var assert = require('node:assert');
var Database = require('better-sqlite3');
var support = require('../lib/supportInbox');
var legal = require('../lib/legalRecord');

function mk() { var t = 1767225600000; var clock = { now: function () { return t; }, tick: function (ms) { t += ms; } }; return { db: new Database(':memory:'), clock: clock }; }

test('a person writes, the team answers, the person sees the reply and can answer back', function () {
  var m = mk(), s = support.init(m.db, { now: m.clock.now });
  var r = s.create({ id: 'u1', name: 'Ana' }, { topic: 'payments', subject: 'Tip not showing', body: 'I sent a tip and it does not show.' });
  assert.ok(r.ok);
  assert.strictEqual(s.list('open')[0].user_name, 'Ana');
  m.clock.tick(1000);
  assert.ok(s.replyAsTeam(r.id, 'Thanks, checking now.').ok);
  var mine = s.mine('u1');
  assert.strictEqual(mine[0].status, 'answered');
  assert.strictEqual(mine[0].unread, true);
  var t = s.readMine('u1', r.id);
  assert.deepStrictEqual(t.messages.map(function (x) { return x.author; }), ['user', 'team']);
  assert.strictEqual(s.mine('u1')[0].unread, false, 'reading clears unread');
  assert.ok(s.replyAsUser('u1', r.id, 'Got it, thanks').ok);
  assert.strictEqual(s.list('open').length, 1, 'their reply puts it back in the open queue');
  assert.ok(s.replyAsTeam(r.id, '', true).ok, 'close without a message');
  assert.strictEqual(s.counts().closed, 1);
});

test("people can't read or answer someone else's message", function () {
  var m = mk(), s = support.init(m.db, { now: m.clock.now });
  var r = s.create({ id: 'u1', name: 'Ana' }, { topic: 'bug', subject: 'Broken', body: 'The button does nothing.' });
  assert.strictEqual(s.readMine('u2', r.id), null);
  assert.strictEqual(s.replyAsUser('u2', r.id, 'hello there').reason, 'not_found');
  assert.strictEqual(s.mine('u2').length, 0);
});

test('checks length, unknown topics, open-message cap and daily limit; no email is stored', function () {
  var m = mk(), s = support.init(m.db, { now: m.clock.now });
  assert.strictEqual(s.create({ id: 'u1' }, { subject: 'Hi', body: 'long enough body' }).reason, 'subject');
  assert.strictEqual(s.create({ id: 'u1' }, { subject: 'Hello', body: 'short' }).reason, 'body');
  assert.strictEqual(s.create(null, { subject: 'Hello', body: 'long enough body' }).reason, 'sign_in');
  var r = s.create({ id: 'u1', name: 'A' }, { topic: 'nope', subject: 'Hello', body: 'long enough body' });
  assert.strictEqual(s.readMine('u1', r.id).topic, 'other');
  for (var i = 0; i < 4; i++) assert.ok(s.create({ id: 'u1' }, { subject: 'Hello ' + i, body: 'long enough body' }).ok);
  assert.strictEqual(s.create({ id: 'u1' }, { subject: 'Six', body: 'long enough body' }).reason, 'too_many_open');
  var cols = m.db.prepare("SELECT name FROM pragma_table_info('support_tickets')").all().map(function (c) { return c.name; });
  assert.ok(!cols.some(function (c) { return /mail/i.test(c); }));
});

test('acceptance record: once per version, no future versions, status shows history', function () {
  var m = mk(), l = legal.init(m.db, { now: m.clock.now });
  assert.strictEqual(l.status('u1').acceptedCurrent, false);
  assert.deepStrictEqual(l.accept('u1', undefined, 'age_gate'), { ok: true, recorded: true });
  assert.deepStrictEqual(l.accept('u1', legal.CURRENT, 'support'), { ok: true, recorded: false });
  assert.strictEqual(l.accept('u1', '2099-01-01').reason, 'version');
  assert.strictEqual(l.accept('u1', 'bad').reason, 'version');
  var st = l.status('u1');
  assert.strictEqual(st.acceptedCurrent, true);
  assert.strictEqual(st.history[0].from, 'age_gate');
  assert.strictEqual(st.history[0].acceptedAt, 1767225600000);
  var cols = m.db.prepare("SELECT name FROM pragma_table_info('legal_acceptances')").all().map(function (c) { return c.name; });
  assert.deepStrictEqual(cols.sort(), ['accepted_at', 'user_id', 'version', 'where_from']);
});

test('the version on public/legal.html matches the version the server records', function () {
  var html = require('fs').readFileSync(require('path').join(__dirname, '../../frontend/public/legal.html'), 'utf8');
  assert.ok(html.includes('Version ' + legal.CURRENT), 'update lib/legalRecord.js CURRENT when the policies change');
});

test('new-message alert: topic only, one per 10 minutes, the next one counts the held ones', function () {
  var st = { at: 0, held: 0 }, t = 1767225600000;
  var a1 = support.alertFor(st, 'Payments or refunds', t);
  assert.strictEqual(a1, '📮 New support message (Payments or refunds). Open Admin → Support inbox on SeeWhy LIVE.');
  assert.strictEqual(support.alertFor(st, 'Something else', t + 60000), null);
  assert.strictEqual(support.alertFor(st, 'Something else', t + 120000), null);
  var a2 = support.alertFor(st, 'Something is broken', t + 600001);
  assert.match(a2, /\(Something is broken\), plus 2 more since the last alert/);
});

test('created messages report their topic label (for the alert)', function () {
  var m = mk(), s = support.init(m.db, { now: m.clock.now });
  assert.strictEqual(s.create({ id: 'u9' }, { topic: 'privacy', subject: 'My data', body: 'Please send me a copy.' }).topicLabel, 'Privacy or my data');
});

test('account deletion removes their support messages and replies, not other people\'s', function () {
  var m = mk(), s = support.init(m.db, { now: m.clock.now });
  var a = s.create({ id: 'u1' }, { subject: 'Hello', body: 'long enough body' }); s.replyAsTeam(a.id, 'Hi there');
  s.create({ id: 'u2' }, { subject: 'Other', body: 'long enough body' });
  assert.strictEqual(s.purgeUser('u1'), 1);
  assert.strictEqual(s.mine('u1').length, 0);
  assert.strictEqual(m.db.prepare('SELECT COUNT(*) AS n FROM support_messages').get().n, 1);
  assert.strictEqual(s.mine('u2').length, 1);
});

test('team inbox badge: new messages count until the team opens or answers them; list shows the latest message', function () {
  var m = mk(), s = support.init(m.db, { now: m.clock.now });
  var a = s.create({ id: 'u1', name: 'Ana' }, { topic: 'bug', subject: 'Camera black', body: 'My camera shows black on the stage.' });
  s.create({ id: 'u2', name: 'Ben' }, { topic: 'payments', subject: 'Payout', body: 'When does my payout arrive please?' });
  assert.strictEqual(s.unreadForTeam(), 2);
  var row = s.list('open').filter(function (t) { return t.id === a.id; })[0];
  assert.strictEqual(row.unread, true);
  assert.deepStrictEqual([row.last.author, row.last.body], ['user', 'My camera shows black on the stage.']);
  assert.strictEqual(row.unread_team, undefined);
  s.readAny(a.id);
  assert.strictEqual(s.unreadForTeam(), 1, 'opening it clears it');
  assert.ok(s.replyAsUser('u1', a.id, 'Still black after a refresh').ok);
  assert.strictEqual(s.unreadForTeam(), 2, 'their reply makes it new again');
  assert.ok(s.replyAsTeam(a.id, 'Try allowing the camera in Settings.').ok);
  assert.strictEqual(s.unreadForTeam(), 1, 'answering clears it');
  assert.strictEqual(s.list('answered')[0].last.author, 'team');
});

test('an older inbox table gets the new column without losing tickets', function () {
  var db = new Database(':memory:');
  db.exec("CREATE TABLE support_tickets (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, user_name TEXT, topic TEXT NOT NULL, subject TEXT NOT NULL, status TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, unread_user INTEGER NOT NULL DEFAULT 0)");
  db.exec("CREATE TABLE support_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, ticket_id INTEGER NOT NULL, author TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL)");
  db.exec("INSERT INTO support_tickets (user_id, topic, subject, status, created_at, updated_at) VALUES ('u1','bug','Old one','open',1,1), ('u2','bug','Answered one','answered',1,1), ('u3','bug','Closed one','closed',1,1)");
  db.exec("INSERT INTO support_messages (ticket_id, author, body, created_at) VALUES (1,'user','help please',1), (2,'user','help please',1), (2,'team','done',2), (3,'user','help please',1)");
  var s = support.init(db, { now: function () { return 3; } });
  assert.strictEqual(s.list('open')[0].subject, 'Old one');
  assert.strictEqual(s.unreadForTeam(), 1, 'only the one waiting on the team counts as new');
  assert.strictEqual(s.list('answered')[0].unread, false);
});

test('wiring: the admin unread route is declared before the :id route and is operator-only', function () {
  var src = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.js'), 'utf8');
  var u = src.indexOf("app.get('/api/admin/support/unread', requireAuth, requireAuth.requireSiteOperator");
  assert.ok(u > 0 && u < src.indexOf("app.get('/api/admin/support/:id'"));
});

test('reply threads: admins see which team member answered; the person only sees "team"', function () {
  var m = mk(), s = support.init(m.db, { now: m.clock.now });
  var r = s.create({ id: 'u1', name: 'Ana' }, { topic: 'payments', subject: 'Payout question', body: 'When do payouts arrive?' });
  m.clock.tick(1000); s.replyAsTeam(r.id, 'Within 2 days.', false, 'kim');
  m.clock.tick(1000); s.replyAsUser('u1', r.id, 'Thanks, and for tips?');
  m.clock.tick(1000); s.replyAsTeam(r.id, 'Same for tips.', false, null);
  var team = s.readAny(r.id);
  assert.deepStrictEqual(team.messages.map(function (x) { return [x.author, x.by]; }), [['user', null], ['team', 'kim'], ['user', null], ['team', null]]);
  var mine = s.readMine('u1', r.id);
  assert.deepStrictEqual(mine.messages.map(function (x) { return x.author; }), ['user', 'team', 'user', 'team']);
  assert.ok(mine.messages.every(function (x) { return !('by' in x) && !('team_name' in x); }), 'the person never sees team member names');
});

test('an old inbox gets the team_name column without losing messages', function () {
  var db = new Database(':memory:');
  db.exec("CREATE TABLE support_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, ticket_id INTEGER NOT NULL, author TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL)");
  db.prepare("INSERT INTO support_messages (ticket_id, author, body, created_at) VALUES (1,'user','old',1)").run();
  support.init(db, {});
  assert.ok(db.prepare('PRAGMA table_info(support_messages)').all().some(function (c) { return c.name === 'team_name'; }));
  assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM support_messages').get().n, 1);
});
