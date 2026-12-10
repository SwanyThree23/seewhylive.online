'use strict';
// 18+ to watch, 21+ to host / co-host / go on stage / take a panel seat,
// plus the safety layer (reports, escalation, chat guard, audit).
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var Database = require('better-sqlite3');
var age = require('../lib/ageAssurance');
var safetyLib = require('../lib/safety');

var NOW = Date.UTC(2026, 11, 10, 12, 0, 0); // 2026-12-10
function clock() { return NOW; }

test('age is whole years, birthday counts from that day', function() {
  assert.strictEqual(age.ageOn('2005-12-10', NOW), 21);
  assert.strictEqual(age.ageOn('2005-12-11', NOW), 20);
  assert.strictEqual(age.ageOn('2008-12-10', NOW), 18);
  assert.strictEqual(age.ageOn('2008-12-11', NOW), 17);
  assert.strictEqual(age.ageOn('2004-02-29', NOW), 22);
  assert.strictEqual(age.ageOn('2023-02-30', NOW), null, 'not a real date');
  assert.ok(!age.validBirthDate('2030-01-01', NOW), 'future');
  assert.ok(!age.validBirthDate('1890-01-01', NOW), 'over 120');
  assert.ok(!age.validBirthDate('12/10/2000', NOW), 'ISO only');
});

function fresh(opts) { return age.create(Object.assign({ db: new Database(':memory:'), now: clock, secret: 's' }, opts || {})); }

test('18-20: can watch, cannot broadcast; 21+: both', function() {
  var a = fresh();
  assert.ok(a.declare('u18', '2008-01-01').ok);
  var s18 = a.status('u18');
  assert.strictEqual(s18.canView, true);
  assert.strictEqual(s18.canBroadcast, false);
  assert.ok(a.declare('u21', '2005-01-01').ok);
  assert.strictEqual(a.status('u21').canBroadcast, true);
  assert.strictEqual(a.status('nobody').canView, false, 'no date on file → no access');
});

test('date of birth is set once: no second try with another year', function() {
  var a = fresh();
  var r = a.declare('kid', '2012-05-05');
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, 'under_18');
  var again = a.declare('kid', '1990-05-05');
  assert.strictEqual(again.ok, false);
  assert.strictEqual(again.reason, 'already_on_file');
  assert.strictEqual(a.status('kid').canView, false);
  assert.ok(a.declare('kid', '2012-05-05').status, 'same date again is idempotent');
});

test('an ID check overrides the declared date and clears a flag', function() {
  var a = fresh();
  a.declare('p', '2006-01-01'); // 20
  a.flagMinor('p', 'host1', 'looks young');
  assert.strictEqual(a.status('p').canView, false);
  a.recordVerified('p', '2004-06-01'); // 22, verified
  var s = a.status('p');
  assert.ok(s.verified && s.canView && s.canBroadcast && !s.flaggedMinor);
  assert.strictEqual(a.flagMinor('p', 'troll', 'x').reason, 'id_verified_adult', 'verified adults cannot be flagged by reports');
});

test('flagging someone with no date on file still sticks', function() {
  var a = fresh();
  assert.ok(a.flagMinor('newbie', 'host', 'x').ok);
  assert.strictEqual(a.declare('newbie', '1990-01-01').reason, 'already_on_file');
  assert.strictEqual(a.status('newbie').canView, false);
});

test('AGE_VERIFY_BROADCASTERS=id: going on camera needs an ID check', function() {
  var a = fresh({ requireId: 'id' });
  a.declare('h', '1990-01-01');
  assert.strictEqual(a.status('h').canBroadcast, false);
  assert.strictEqual(a.status('h').canView, true);
  a.recordVerified('h', '1990-01-01');
  assert.strictEqual(a.status('h').canBroadcast, true);
});

test('viewers without an account: date required, under-18 locks the device for a day', function() {
  var t = NOW;
  var a = age.create({ db: new Database(':memory:'), now: function() { return t; }, secret: 's' });
  var dev = a.deviceHash('1.2.3.4', 'UA');
  assert.strictEqual(a.checkGuestViewer('', dev).reason, 'dob_required');
  assert.strictEqual(a.checkGuestViewer('2012-01-01', dev).reason, 'under_18');
  assert.strictEqual(a.checkGuestViewer('1990-01-01', dev).reason, 'under_18_device', 'changing the year does not help');
  assert.ok(a.checkGuestViewer('1990-01-01', a.deviceHash('5.6.7.8', 'UA')).ok);
  t += 25 * 60 * 60 * 1000;
  assert.ok(a.checkGuestViewer('1990-01-01', dev).ok, 'lock expires');
  assert.notStrictEqual(dev, a.deviceHash('1.2.3.4', 'UA2'));
  assert.ok(!/1\.2\.3\.4/.test(dev), 'IPs are hashed, never stored');
});

// ── safety ─────────────────────────────────────────────────────────────────
test('chat guard hides contact details and off-platform payment handles', function() {
  var g = safetyLib.guardChat('text me 555-123-4567 or mail me at kid@example.com, cashapp $DomKing or venmo @dom-k, I live at 1600 Pennsylvania Avenue');
  assert.ok(!/555|example\.com|DomKing|dom-k|1600/.test(g.text), g.text);
  assert.deepStrictEqual(g.redacted.sort(), ['address', 'email', 'payment', 'phone']);
  var ok = safetyLib.guardChat('gg that was 21 points, see you at 9pm');
  assert.deepStrictEqual(ok.redacted, []);
  assert.strictEqual(ok.text, 'gg that was 21 points, see you at 9pm');
});

test('reports: categories validated, no self-reports, duplicates count once', function() {
  var s = safetyLib.create({ db: new Database(':memory:'), now: clock });
  assert.strictEqual(s.report({ reporterKey: 'a', targetUserId: 'x', category: 'nope' }).reason, 'bad_category');
  assert.strictEqual(s.report({ reporterKey: 'a', targetUserId: 'a', category: 'spam' }).reason, 'self');
  assert.ok(s.report({ reporterKey: 'a', targetUserId: 'x', roomId: 'r', category: 'spam' }).ok);
  assert.ok(s.report({ reporterKey: 'a', targetUserId: 'x', roomId: 'r', category: 'spam' }).duplicate);
  assert.strictEqual(s.list('open').length, 1);
});

test('3 distinct reporters mute; 2 minor_safety reports flag for an ID check', function() {
  var s = safetyLib.create({ db: new Database(':memory:'), now: clock });
  assert.strictEqual(s.report({ reporterKey: 'a', targetUserId: 'x', roomId: 'r', category: 'harassment' }).escalate, null);
  assert.strictEqual(s.report({ reporterKey: 'b', targetUserId: 'x', roomId: 'r', category: 'spam' }).escalate, null);
  assert.strictEqual(s.report({ reporterKey: 'c', targetUserId: 'x', roomId: 'r', category: 'hate' }).escalate, 'mute');
  s.mute('r', 'x');
  assert.ok(s.isMuted('r', 'x'));
  assert.ok(!s.isMuted('other', 'x'), 'mutes are per room');
  var m1 = s.report({ reporterKey: 'a', targetUserId: 'y', roomId: 'r', category: 'minor_safety' });
  assert.ok(m1.urgent);
  assert.strictEqual(m1.escalate, null, 'one report is not enough');
  assert.strictEqual(s.report({ reporterKey: 'b', targetUserId: 'y', roomId: 'r', category: 'minor_safety' }).escalate, 'flag_minor');
  assert.strictEqual(s.list('open')[0].urgent, 1, 'urgent reports first');
});

test('a reporter can file at most 10 reports an hour', function() {
  var s = safetyLib.create({ db: new Database(':memory:'), now: clock });
  for (var i = 0; i < 10; i++) assert.ok(s.report({ reporterKey: 'spammer', targetUserId: 't' + i, category: 'spam' }).ok);
  assert.strictEqual(s.report({ reporterKey: 'spammer', targetUserId: 't99', category: 'spam' }).reason, 'rate_limited');
});

test('resolving closes every open report on that person and is audited', function() {
  var s = safetyLib.create({ db: new Database(':memory:'), now: clock });
  var r = s.report({ reporterKey: 'a', targetUserId: 'x', category: 'scam' });
  s.report({ reporterKey: 'b', targetUserId: 'x', category: 'spam' });
  assert.strictEqual(s.resolve(r.id, 'admin1', 'nope').reason, 'bad_action');
  assert.ok(s.resolve(r.id, 'admin1', 'warned').ok);
  assert.strictEqual(s.list('open').length, 0);
  var log = s.auditLog('x');
  assert.ok(log.some(function(e) { return e.action === 'resolve:warned' && e.actor_id === 'admin1'; }));
  assert.ok(log.some(function(e) { return e.action === 'report:scam'; }));
});

// ── wiring ─────────────────────────────────────────────────────────────────
var INDEX = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');

test('join-room enforces 21+ for host/co-host/guest and 18+ for viewers', function() {
  var i = INDEX.indexOf('// Age assurance: 18+ to watch, 21+ to go on camera');
  assert.ok(i > 0);
  var b = INDEX.slice(i, i + 2200);
  assert.match(b, /\['host', 'cohost', 'guest', 'owner', 'admin'\]\.indexOf\(role\) >= 0/);
  assert.match(b, /_broadcastBlock\(_ageUser\)/);
  assert.match(b, /ageRequired: 21/);
  assert.match(b, /ageRequired: 18/);
  assert.match(b, /ages\.checkGuestViewer\(/);
  assert.ok(i < INDEX.indexOf('socket.join(roomId);', INDEX.indexOf("socket.on('join-room'")), 'checked before joining');
});

test('every send transport, promotion, invite, panel seat, WHIP and RTMP publish is age-checked', function() {
  var ct = INDEX.slice(INDEX.indexOf("socket.on('create-transport'"), INDEX.indexOf("socket.on('create-transport'") + 1500);
  assert.match(ct, /_direction !== 'recv'[\s\S]*_broadcastBlock\(socket\.data\.userId\)/);
  var pg = INDEX.slice(INDEX.indexOf("socket.on('promote-guest'"), INDEX.indexOf("socket.on('promote-guest'") + 1200);
  assert.match(pg, /newRole !== 'viewer'[\s\S]*_broadcastBlock\(guestId\)/);
  var si = INDEX.slice(INDEX.indexOf("socket.on('stage-invite',"), INDEX.indexOf("socket.on('stage-invite',") + 800);
  assert.match(si, /_broadcastBlock\(guestId\)/);
  assert.match(INDEX, /canBroadcast: function\(u\) \{ return !_broadcastBlock\(u\); \}/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'lib', 'stageQueue.js'), 'utf8'), /ctx\.canBroadcast && !ctx\.canBroadcast\(userId\)/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'socket', 'panelHandlers.js'), 'utf8'), /broadcastBlock\(userId\)/);
  assert.match(INDEX, /if \(_broadcastBlock\(userId\)\) return \{ ok: false, status: 403/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'routes.js'), 'utf8'), /var _keyed = verdict\.reason === 'key-ok' \|\| verdict\.reason === 'personal-key';[\s\S]{0,40}if \(_keyed && _ages && !_ages\.status\(_creatorId\)\.canBroadcast/);
});

test('stage queue refuses to promote someone under 21', function() {
  var sq = require('../lib/stageQueue');
  var sock = { id: 's1', data: { roomId: 'r', userId: '11111111-1111-4111-8111-111111111111' } };
  var room = { guests: new Map(), viewers: new Map([['s1', {}]]) };
  var ctx = { io: { sockets: { sockets: new Map([['s1', sock]]) } }, canBroadcast: function() { return false; }, addUserSocket: function() {}, buildGuestList: function() { return []; } };
  assert.deepStrictEqual(sq.promote(ctx, 'r', room, sock.data.userId), { ok: false, reason: 'age_21' });
  assert.strictEqual(room.guests.size, 0);
});

test('chat runs the safety mute and the chat guard for non-hosts', function() {
  var c = INDEX.slice(INDEX.indexOf("socket.on('chat-message', function(data) {"), INDEX.indexOf("socket.on('chat-message', function(data) {") + 2500);
  assert.match(c, /safety\.isMuted\(roomId, userId\)/);
  assert.match(c, /safetyLib\.guardChat\(message\)/);
});

test('the date of birth is never sent back by the API', function() {
  var st = INDEX.slice(INDEX.indexOf("app.get('/api/age/status'"), INDEX.indexOf("app.get('/api/age/status'") + 700);
  assert.ok(!/birth_date|birthDate/.test(st));
});
