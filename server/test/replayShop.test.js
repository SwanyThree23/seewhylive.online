'use strict';
var test = require('node:test');
var assert = require('node:assert');
var EventEmitter = require('events');
var fs = require('fs');
var os = require('os');
var path = require('path');
var Database = require('better-sqlite3');
var rs = require('../lib/replayShop');

var ROOM = 'room-1', HOST = 'host-1', G1 = 'guest-1', G2 = 'guest-2';

function fakeSpawn(calls) {
  return function(cmd, args) {
    var p = new EventEmitter();
    p.exitCode = null;
    var out = args[args.length - 1];
    calls.push(args);
    fs.writeFileSync(out, 'video');
    var close = function() { if (p.exitCode === null) { p.exitCode = 0; setImmediate(function() { p.emit('close', 0); }); } };
    p.stdin = { write: function() { close(); } };
    p.kill = close;
    // Remux/preview runs finish at once; the recorder waits for 'q'.
    if (args.indexOf('-rw_timeout') === -1) close();
    return p;
  };
}
function harness(o) {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-'));
  var calls = [], changes = [], sessions = {};
  var stripe = {
    accounts: { retrieve: function() { return Promise.resolve({ charges_enabled: true }); } },
    checkout: { sessions: {
      create: function(b) { var id = 'cs_test_' + 'a'.repeat(20) + Object.keys(sessions).length; sessions[id] = { id: id, metadata: b.metadata, payment_status: 'paid', body: b }; return Promise.resolve({ url: 'https://checkout.stripe.com/x', id: id }); },
      retrieve: function(id) { return sessions[id] ? Promise.resolve(sessions[id]) : Promise.reject(new Error('no')); },
    } },
  };
  var shop = rs.create(Object.assign({ db: new Database(':memory:'), dataDir: dir, spawn: fakeSpawn(calls), getStripe: function() { return stripe; },
    inputUrl: function(r) { return 'rtmp://127.0.0.1:1935/live/' + r; }, origin: 'https://x.test',
    lookupCreator: function() { return Promise.resolve({ name: 'Hostess', acct: 'acct_1234567890' }); },
    onChange: function(r, st) { changes.push(st.active); } }, o || {}));
  return { shop: shop, calls: calls, changes: changes, sessions: sessions, stripe: stripe };
}

async function recorded(h) {
  var st = h.shop.start(ROOM, HOST, 'Friday show');
  h.shop.onAir(ROOM, [{ userId: HOST, name: 'Hostess' }, { userId: G1, name: 'Dee' }, { userId: G2, name: 'Sam' }]);
  var id = await h.shop.stop(ROOM);
  assert.strictEqual(id, st.replayId);
  return id;
}

test('records the program feed copy-only, tells the room, and makes an MP4 and preview', async function() {
  var h = harness();
  var id = await recorded(h);
  var rec = h.calls[0];
  assert.deepStrictEqual(rec.slice(rec.indexOf('-i'), rec.indexOf('-i') + 2), ['-i', 'rtmp://127.0.0.1:1935/live/' + ROOM]);
  assert.ok(rec.indexOf('copy') > 0);
  assert.ok(h.calls.some(function(a) { return a.indexOf('+faststart') > 0 && a.indexOf('-t') === -1; }));
  assert.ok(h.calls.some(function(a) { return a.indexOf('-t') > 0 && a[a.indexOf('-t') + 1] === '60'; }));
  assert.deepStrictEqual(h.changes, [true, false]);
  var mine = h.shop.mine(HOST);
  assert.strictEqual(mine[0].id, id);
  assert.strictEqual(mine[0].status, 'ready');
  assert.deepStrictEqual(mine[0].people.map(function(p) { return [p.name, p.allow]; }), [['Dee', false], ['Sam', false]], 'host is not on the consent list; default is not allowed');
});

test('can\u2019t sell until everyone on air allows it; withdrawing stops sales; buyers keep downloads', async function() {
  var h = harness();
  var id = await recorded(h);
  assert.throws(function() { h.shop.list(HOST, id, { price: '4.99' }); }, /Confirm/);
  assert.throws(function() { h.shop.list(HOST, id, { price: '4.99', rights: true }); }, function(e) { return e.status === 409 && /Dee, Sam/.test(e.message); });
  h.shop.consent(G1, id, true);
  assert.throws(function() { h.shop.list(HOST, id, { price: '4.99', rights: true }); }, /Waiting on: Sam\./);
  assert.throws(function() { h.shop.consent('stranger', id, true); }, function(e) { return e.status === 404; });
  h.shop.consent(G2, id, true);
  assert.throws(function() { h.shop.list('someone-else', id, { price: '4.99', rights: true }); }, function(e) { return e.status === 404; });
  assert.throws(function() { h.shop.list(HOST, id, { price: '0.10', rights: true }); }, /price/);
  var v = h.shop.list(HOST, id, { price: '4.99', rights: true });
  assert.strictEqual(v.selling, true);
  var info = await h.shop.publicInfo(id);
  assert.strictEqual(info.priceCents, 499);
  assert.ok(JSON.stringify(info).indexOf(G1) === -1, 'no guest ids on the public page');
  var co = await h.shop.checkout(id);
  assert.match(co.url, /^https:\/\/checkout\.stripe\.com\//);
  var sid = Object.keys(h.sessions)[0], body = h.sessions[sid].body;
  assert.strictEqual(body.payment_intent_data.application_fee_amount, 50);
  assert.strictEqual(body.payment_intent_data.transfer_data.destination, 'acct_1234567890');
  assert.strictEqual(body.metadata.type, 'replay');
  var d = await h.shop.download(id, sid);
  assert.ok(fs.existsSync(d.file));
  // Sam changes their mind: not for sale any more, but the buyer keeps theirs.
  h.shop.consent(G2, id, false);
  await assert.rejects(h.shop.publicInfo(id), function(e) { return e.status === 404; });
  await assert.rejects(h.shop.checkout(id), function(e) { return e.status === 404; });
  assert.throws(function() { h.shop.previewPath(id); }, function(e) { return e.status === 404; });
  assert.ok((await h.shop.download(id, sid)).file);
  assert.strictEqual(h.shop.mine(HOST)[0].selling, false);
  assert.deepStrictEqual(h.shop.imIn(G2).map(function(r) { return [r.id, r.allow]; }), [[id, false]]);
});

test('paid-session checks and the 5-download limit', async function() {
  var h = harness();
  var id = await recorded(h);
  h.shop.consent(G1, id, true); h.shop.consent(G2, id, true);
  h.shop.list(HOST, id, { price: 3, rights: true });
  await assert.rejects(h.shop.download(id, 'nope'), function(e) { return e.status === 400; });
  await h.shop.checkout(id);
  var sid = Object.keys(h.sessions)[0];
  h.sessions[sid].payment_status = 'unpaid';
  await assert.rejects(h.shop.download(id, sid), function(e) { return e.status === 403; });
  h.sessions[sid].payment_status = 'paid';
  for (var i = 0; i < 5; i++) await h.shop.download(id, sid);
  await assert.rejects(h.shop.download(id, sid), function(e) { return e.status === 410; });
});

test('a choice made in the room applies to the recording; account deletion never unlocks a sale', async function() {
  var h = harness();
  h.shop.roomConsent(ROOM, G1, true);               // said before going on air
  h.shop.start(ROOM, HOST, 'Show');
  h.shop.onAir(ROOM, [{ userId: G1, name: 'Dee' }, { userId: G2, name: 'Sam' }]);
  h.shop.roomConsent(ROOM, G2, true);               // said while on air
  var id = await h.shop.stop(ROOM);
  assert.deepStrictEqual(h.shop.mine(HOST)[0].people.map(function(p) { return p.allow; }), [true, true]);
  h.shop.purgeUser(G2);
  assert.deepStrictEqual(h.shop.mine(HOST)[0].people.map(function(p) { return [p.name, p.allow]; }), [['Dee', true], ['Deleted account', false]]);
  assert.throws(function() { h.shop.list(HOST, id, { price: 5, rights: true }); }, /Deleted account/);
  h.shop.purgeUser(HOST);
  assert.deepStrictEqual(h.shop.mine(HOST), []);
});

test('a restart marks unfinished recordings failed; failed ones can\u2019t be listed', function() {
  var db = new Database(':memory:');
  var h1 = harness({ db: db });
  h1.shop.start(ROOM, HOST, 'Show');
  var h2 = harness({ db: db });
  var r = h2.shop.mine(HOST)[0];
  assert.strictEqual(r.status, 'failed');
  assert.throws(function() { h2.shop.list(HOST, r.id, { price: 5, rights: true }); }, /didn\u2019t finish/);
});

test('index.js wiring: host-only start, program feed required, consent socket, purge, stop on end', function() {
  var idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /socket\.on\('replay-record-start'[\s\S]{0,300}hostControls\.canControl\(socket\.data\.role\)[\s\S]{0,200}_programFeedOn\(roomId\)/);
  assert.match(idx, /socket\.on\('replay-consent'[\s\S]{0,400}data\.allow === true/);
  assert.match(idx, /replayShop\.purgeUser\(uid\)/);
  assert.match(idx, /guestFanout\.stopRoom\(roomId, 'broadcast ended'\);\n    replayShop\.stop\(roomId\);/);
  assert.match(idx, /app\.use\('\/api\/replay-sales'/);
  var st = fs.readFileSync(path.join(__dirname, '..', 'stripe.js'), 'utf8');
  assert.match(st, /sessionType === 'replay'/);
});

test('the profile shelf lists only replays that are selling, without guest details', async function() {
  var h = harness();
  var id = await recorded(h);
  assert.deepStrictEqual(h.shop.byHost(HOST), []);
  h.shop.consent(G1, id, true); h.shop.consent(G2, id, true);
  h.shop.list(HOST, id, { price: 5, rights: true });
  var shelf = h.shop.byHost(HOST);
  assert.deepStrictEqual(shelf.map(function(x) { return [x.id, x.priceCents]; }), [[id, 500]]);
  assert.ok(JSON.stringify(shelf).indexOf(G1) === -1 && JSON.stringify(shelf).indexOf('Dee') === -1);
  h.shop.consent(G1, id, false);
  assert.deepStrictEqual(h.shop.byHost(HOST), [], 'a withdrawn replay leaves the shelf');
  assert.deepStrictEqual(h.shop.byHost('../x'), []);
});

test('host downloads their own recording with a signed one-hour link; nobody else can', async function() {
  var t = 1000000;
  var h = harness({ secret: 's3cret', now: function() { return t; } });
  var id = await recorded(h);
  assert.throws(function() { h.shop.ownLink(G1, id); }, function(e) { return e.status === 404; }, 'a guest is not the owner');
  var l = h.shop.ownLink(HOST, id);
  var u = new URL(l.url, 'https://x.test');
  assert.strictEqual(u.pathname, '/api/replay-sales/mine/' + id + '/file');
  var f = h.shop.ownFile(id, u.searchParams.get('e'), u.searchParams.get('t'));
  assert.ok(fs.existsSync(f.file) && /\.mp4$/.test(f.file));
  assert.strictEqual(f.name, 'Friday show');
  assert.throws(function() { h.shop.ownFile(id, u.searchParams.get('e'), 'f'.repeat(64)); }, function(e) { return e.status === 403; });
  assert.throws(function() { h.shop.ownFile(id, String(+u.searchParams.get('e') + 1), u.searchParams.get('t')); }, function(e) { return e.status === 403; }, 'expiry is signed');
  t += 3600 * 1000 + 1;
  assert.throws(function() { h.shop.ownFile(id, u.searchParams.get('e'), u.searchParams.get('t')); }, function(e) { return e.status === 410; });
  assert.throws(function() { harness().shop.ownLink(HOST, id); }, function(e) { return e.status === 503; }, 'no secret, no links');
});
