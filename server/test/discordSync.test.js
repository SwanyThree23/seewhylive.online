'use strict';
var test = require('node:test');
var assert = require('node:assert');
var Database = require('better-sqlite3');
var ds = require('../lib/discordSync');

var ENV = { DISCORD_CLIENT_ID: 'cid', DISCORD_CLIENT_SECRET: 'csecret', DISCORD_BOT_TOKEN: 'bottoken' };
var GUILD = '111111111111111111', ROLE = '222222222222222222', OWNER = '333333333333333333';
var FAN_D = { a: '444444444444444444', b: '555555555555555555', c: '666666666666666666' };

function fakeDiscord(opts) {
  opts = opts || {};
  var calls = [];
  var members = new Set(opts.members || [FAN_D.a, FAN_D.b]);
  var roles = new Set();
  function res(status, body) { return Promise.resolve({ status: status, ok: status >= 200 && status < 300, json: function() { return Promise.resolve(body); } }); }
  var f = function(url, init) {
    var m = (init && init.method) || 'GET';
    var path = url.replace('https://fake', '');
    calls.push(m + ' ' + path + ' ' + ((init && init.headers && init.headers.Authorization) || ''));
    if (path === '/oauth2/token') return opts.badToken ? res(400, {}) : res(200, { access_token: 'user-token-' + (/code=(\w+)/.exec(init.body) || [])[1] });
    if (path === '/users/@me') {
      var who = init.headers.Authorization.replace('Bearer user-token-', '');
      return res(200, { id: { owner: OWNER, a: FAN_D.a, b: FAN_D.b, c: FAN_D.c }[who], username: 'user_' + who, global_name: 'User ' + who.toUpperCase() });
    }
    if (path === '/guilds/' + GUILD) return opts.noBot ? res(403, {}) : res(200, { id: GUILD, name: 'Hana Fans', owner_id: OWNER, roles: [{ id: GUILD, name: '@everyone' }, { id: ROLE, name: 'Supporter' }, { id: '777777777777777777', name: 'Bot', managed: true }] });
    var rm = /^\/guilds\/(\d+)\/members\/(\d+)\/roles\/(\d+)$/.exec(path);
    if (rm) {
      if (opts.forbidden) return res(403, {});
      if (!members.has(rm[2])) return res(404, {});
      if (m === 'PUT') roles.add(rm[2]); else roles.delete(rm[2]);
      return res(204, null);
    }
    return res(404, {});
  };
  f.calls = calls; f.roles = roles; f.members = members;
  return f;
}

function setup(opts) {
  var db = new Database(':memory:');
  db.exec("CREATE TABLE subscriptions (id TEXT PRIMARY KEY, subscriber_id TEXT, creator_id TEXT, status TEXT, current_period_end INTEGER, created_at INTEGER, updated_at INTEGER)");
  var t = { now: 1e12 };
  var fd = fakeDiscord(opts);
  var svc = ds.create({ db: db, env: Object.assign({}, ENV, (opts && opts.env) || {}), fetch: fd, now: function() { return t.now; }, appUrl: 'https://app.test', secret: 's3cret', apiBase: 'https://fake' });
  async function linkAs(userId, who) {
    var url = new URL(svc.authorizeUrl(userId));
    return svc.finishLink(who, url.searchParams.get('state'));
  }
  return { db: db, t: t, fd: fd, svc: svc, linkAs: linkAs };
}

test('linking: signed state, identify scope, name stored, no tokens kept', async function() {
  var x = setup();
  var url = new URL(x.svc.authorizeUrl('fan-a'));
  assert.strictEqual(url.searchParams.get('scope'), 'identify');
  assert.strictEqual(url.searchParams.get('redirect_uri'), 'https://app.test/api/discord/callback');
  assert.strictEqual((await x.svc.finishLink('a', url.searchParams.get('state'))).name, 'User A');
  assert.deepStrictEqual(x.svc.link('fan-a'), { id: FAN_D.a, name: 'User A' });
  assert.strictEqual((await x.svc.finishLink('a', url.searchParams.get('state').replace(/.$/, function(c) { return c === '0' ? '1' : '0'; }))).error, 'expired', 'tampered state');
  x.t.now += 11 * 60 * 1000;
  assert.strictEqual((await x.svc.finishLink('a', url.searchParams.get('state'))).error, 'expired', 'old state');
  var cols = x.db.prepare('PRAGMA table_info(discord_links)').all().map(function(c) { return c.name; });
  assert.deepStrictEqual(cols, ['user_id', 'discord_id', 'discord_name', 'linked_at']);
});

test('not configured: nothing is sent', async function() {
  var db = new Database(':memory:');
  var called = false;
  var svc = ds.create({ db: db, env: {}, fetch: function() { called = true; }, appUrl: 'https://app.test', secret: 's' });
  assert.strictEqual(svc.authorizeUrl('u'), null);
  assert.strictEqual((await svc.saveGuild('u', { guildId: GUILD, roleId: ROLE })).error, 'not_configured');
  assert.strictEqual(await svc.syncAll(), 0);
  assert.strictEqual(called, false);
});

test('a creator can only use a server they own, and a normal role', async function() {
  var x = setup();
  assert.strictEqual((await x.svc.saveGuild('creator', { guildId: GUILD, roleId: ROLE })).error, 'link_first');
  await x.linkAs('creator', 'a'); // linked, but not the owner
  assert.strictEqual((await x.svc.saveGuild('creator', { guildId: GUILD, roleId: ROLE })).error, 'not_owner');
  await x.linkAs('creator', 'owner');
  assert.strictEqual((await x.svc.saveGuild('creator', { guildId: 'abc', roleId: ROLE })).error, 'bad_ids');
  assert.strictEqual((await x.svc.saveGuild('creator', { guildId: GUILD, roleId: GUILD })).error, 'role_not_assignable');
  assert.strictEqual((await x.svc.saveGuild('creator', { guildId: GUILD, roleId: '777777777777777777' })).error, 'role_not_assignable');
  assert.strictEqual((await x.svc.saveGuild('creator', { guildId: GUILD, roleId: '888888888888888888' })).error, 'no_such_role');
  var ok = await x.svc.saveGuild('creator', { guildId: GUILD, roleId: ROLE });
  assert.deepStrictEqual([ok.ok, ok.guildName, ok.roleName], [true, 'Hana Fans', 'Supporter']);
  var y = setup({ noBot: true });
  await y.linkAs('creator', 'owner');
  assert.strictEqual((await y.svc.saveGuild('creator', { guildId: GUILD, roleId: ROLE })).error, 'bot_not_in_server');
});

test('sync gives the role to paying fans and takes it away when they stop', async function() {
  var x = setup();
  await x.linkAs('creator', 'owner');
  await x.svc.saveGuild('creator', { guildId: GUILD, roleId: ROLE });
  await x.linkAs('fan-a', 'a'); await x.linkAs('fan-b', 'b'); await x.linkAs('fan-c', 'c');
  var ins = x.db.prepare('INSERT INTO subscriptions VALUES (?, ?, ?, ?, ?, 0, 0)');
  ins.run('s1', 'fan-a', 'creator', 'active', x.t.now + 1e6);
  ins.run('s2', 'fan-b', 'creator', 'cancelled', x.t.now + 1e6); // cancelled, still paid up
  ins.run('s3', 'fan-c', 'creator', 'active', x.t.now + 1e6);    // not in the server
  ins.run('s4', 'fan-x', 'creator', 'active', x.t.now + 1e6);    // never linked Discord
  var r = await x.svc.syncCreator('creator');
  assert.deepStrictEqual([r.added, r.removed, r.notInServer, r.entitled], [2, 0, 1, 3]);
  assert.deepStrictEqual(Array.from(x.fd.roles).sort(), [FAN_D.a, FAN_D.b].sort());
  assert.ok(x.fd.calls.every(function(c) { return !/^(PUT|DELETE)/.test(c) || /Bot bottoken$/.test(c); }), 'role calls use the bot');

  // again: nothing to do
  var again = await x.svc.syncCreator('creator');
  assert.deepStrictEqual([again.added, again.removed], [0, 0]);

  // fan-b's paid period runs out; fan-a's subscription ends
  x.t.now += 2e6;
  x.db.prepare("UPDATE subscriptions SET current_period_end = ? WHERE id IN ('s1','s3')").run(x.t.now + 1e6);
  x.db.prepare("UPDATE subscriptions SET status = 'ended' WHERE id = 's1'").run();
  var r2 = await x.svc.syncCreator('creator');
  assert.deepStrictEqual([r2.added, r2.removed], [0, 2]);
  assert.deepStrictEqual(Array.from(x.fd.roles), []);

  // fan-c joins the server: next sync adds them
  x.fd.members.add(FAN_D.c);
  assert.strictEqual((await x.svc.syncCreator('creator')).added, 1);
  // unlinking takes the role away
  await x.svc.unlink('fan-c');
  assert.deepStrictEqual(Array.from(x.fd.roles), []);
  assert.strictEqual(x.svc.link('fan-c'), null);
  var g = x.svc.guildOf('creator');
  assert.ok(g.last_sync_at && JSON.parse(g.last_result).entitled >= 0);
});

test('stops on a permissions error instead of hammering Discord', async function() {
  var x = setup({ forbidden: true });
  await x.linkAs('creator', 'owner');
  await x.svc.saveGuild('creator', { guildId: GUILD, roleId: ROLE });
  await x.linkAs('fan-a', 'a'); await x.linkAs('fan-b', 'b');
  var ins = x.db.prepare('INSERT INTO subscriptions VALUES (?, ?, ?, ?, ?, 0, 0)');
  ins.run('s1', 'fan-a', 'creator', 'active', null); ins.run('s2', 'fan-b', 'creator', 'active', null);
  var r = await x.svc.syncCreator('creator');
  assert.deepStrictEqual([r.added, r.failed, r.stopped], [0, 1, 'no_permission']);
  assert.strictEqual(x.fd.calls.filter(function(c) { return /^PUT/.test(c); }).length, 1);
});
