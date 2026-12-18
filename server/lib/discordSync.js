'use strict';
// Discord role sync: a creator's active fan subscribers get a role in the
// creator's Discord server, and lose it when the subscription ends.
//
//   Fans link their Discord account once (OAuth2, scope "identify").
//   A creator links theirs too, then names a server and a role. The server
//   must be one the creator owns (checked through the bot), so nobody can
//   hand out roles in someone else's server.
//   Grants happen right after a new subscription; a sync every 30 minutes
//   (and "Sync now") adds missing roles and removes ended ones.
//
// Needs DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET (the app's OAuth2) and
// DISCORD_BOT_TOKEN (a bot in the creator's server with Manage Roles, its
// role above the one it hands out). Without them everything reports
// "not configured" and nothing is sent. Tokens are never logged or returned.

var crypto = require('crypto');

var API = 'https://discord.com/api/v10';
var SNOWFLAKE = /^\d{17,20}$/;
var STATE_TTL_MS = 10 * 60 * 1000;

function ensureSchema(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS discord_links (user_id TEXT PRIMARY KEY, discord_id TEXT NOT NULL, discord_name TEXT, linked_at INTEGER NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS discord_guilds (creator_id TEXT PRIMARY KEY, guild_id TEXT NOT NULL, role_id TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1,' +
    '  updated_at INTEGER NOT NULL, last_sync_at INTEGER, last_result TEXT);' +
    'CREATE TABLE IF NOT EXISTS discord_grants (creator_id TEXT NOT NULL, user_id TEXT NOT NULL, discord_id TEXT NOT NULL, granted_at INTEGER NOT NULL,' +
    '  PRIMARY KEY (creator_id, user_id));'
  );
}

function configured(env) {
  return { oauth: !!(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET), bot: !!env.DISCORD_BOT_TOKEN };
}

// deps: { db, env, fetch, now, appUrl, secret, logger }
function create(deps) {
  var db = deps.db;
  var env = deps.env || process.env;
  var doFetch = deps.fetch || fetch;
  var now = deps.now || Date.now;
  var log = deps.logger || { warn: function() {}, info: function() {} };
  var api = deps.apiBase || API;
  ensureSchema(db);

  function redirectUri() { return deps.appUrl + '/api/discord/callback'; }

  // ── OAuth state: user id + expiry, signed with the server secret ──
  function sign(payload) { return crypto.createHmac('sha256', String(deps.secret)).update('discord:' + payload).digest('hex').slice(0, 32); }
  function makeState(userId) {
    var p = Buffer.from(JSON.stringify({ u: String(userId), e: now() + STATE_TTL_MS, n: crypto.randomBytes(6).toString('hex') })).toString('base64url');
    return p + '.' + sign(p);
  }
  function readState(state) {
    var parts = String(state || '').split('.');
    if (parts.length !== 2) return null;
    var want = sign(parts[0]);
    if (want.length !== parts[1].length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(parts[1]))) return null;
    try {
      var o = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
      return o && o.u && o.e > now() ? String(o.u) : null;
    } catch (e) { return null; }
  }

  function authorizeUrl(userId) {
    if (!configured(env).oauth) return null;
    return 'https://discord.com/oauth2/authorize?' + new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID, response_type: 'code', scope: 'identify',
      redirect_uri: redirectUri(), state: makeState(userId), prompt: 'none',
    }).toString();
  }

  // The OAuth callback: code -> the Discord user -> linked to this account.
  async function finishLink(code, state) {
    var userId = readState(state);
    if (!userId) return { ok: false, error: 'expired' };
    if (!configured(env).oauth || !code) return { ok: false, error: 'not_configured' };
    var tr = await doFetch(api + '/oauth2/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: env.DISCORD_CLIENT_ID, client_secret: env.DISCORD_CLIENT_SECRET, grant_type: 'authorization_code', code: String(code), redirect_uri: redirectUri() }).toString(),
    });
    if (!tr.ok) return { ok: false, error: 'discord_refused' };
    var tok = await tr.json();
    var me = await doFetch(api + '/users/@me', { headers: { Authorization: 'Bearer ' + tok.access_token } });
    if (!me.ok) return { ok: false, error: 'discord_refused' };
    var du = await me.json();
    if (!du || !SNOWFLAKE.test(String(du.id))) return { ok: false, error: 'discord_refused' };
    var name = String(du.global_name || du.username || '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 40);
    db.prepare('INSERT INTO discord_links (user_id, discord_id, discord_name, linked_at) VALUES (?, ?, ?, ?) ' +
      'ON CONFLICT(user_id) DO UPDATE SET discord_id = excluded.discord_id, discord_name = excluded.discord_name, linked_at = excluded.linked_at')
      .run(userId, String(du.id), name, now());
    return { ok: true, userId: userId, name: name };
  }

  function link(userId) {
    var r = db.prepare('SELECT discord_id, discord_name FROM discord_links WHERE user_id = ?').get(String(userId));
    return r ? { id: r.discord_id, name: r.discord_name } : null;
  }

  // ── Bot calls ──
  function bot(method, path) {
    return doFetch(api + path, { method: method, headers: { Authorization: 'Bot ' + env.DISCORD_BOT_TOKEN, 'X-Audit-Log-Reason': 'SeeWhy LIVE subscriber sync' } });
  }
  async function setRole(guildId, discordId, roleId, on) {
    var r = await bot(on ? 'PUT' : 'DELETE', '/guilds/' + guildId + '/members/' + discordId + '/roles/' + roleId);
    if (r.status === 204 || r.ok) return 'ok';
    if (r.status === 404) return 'not_in_server';
    if (r.status === 403) return 'no_permission';
    if (r.status === 429) return 'rate_limited';
    return 'error';
  }

  // Creator settings. The creator must have linked Discord and own the server.
  async function saveGuild(creatorId, body) {
    var guildId = String(body && body.guildId || '').trim();
    var roleId = String(body && body.roleId || '').trim();
    var enabled = body && body.enabled === false ? 0 : 1;
    if (!SNOWFLAKE.test(guildId) || !SNOWFLAKE.test(roleId)) return { ok: false, error: 'bad_ids' };
    if (!configured(env).bot) return { ok: false, error: 'not_configured' };
    var me = link(creatorId);
    if (!me) return { ok: false, error: 'link_first' };
    var g = await bot('GET', '/guilds/' + guildId);
    if (g.status === 404 || g.status === 403) return { ok: false, error: 'bot_not_in_server' };
    if (!g.ok) return { ok: false, error: 'discord_refused' };
    var guild = await g.json();
    if (String(guild.owner_id) !== me.id) return { ok: false, error: 'not_owner' };
    var role = (guild.roles || []).filter(function(x) { return String(x.id) === roleId; })[0];
    if (!role) return { ok: false, error: 'no_such_role' };
    if (roleId === guildId || role.managed) return { ok: false, error: 'role_not_assignable' };
    db.prepare('INSERT INTO discord_guilds (creator_id, guild_id, role_id, enabled, updated_at) VALUES (?, ?, ?, ?, ?) ' +
      'ON CONFLICT(creator_id) DO UPDATE SET guild_id = excluded.guild_id, role_id = excluded.role_id, enabled = excluded.enabled, updated_at = excluded.updated_at')
      .run(String(creatorId), guildId, roleId, enabled, now());
    return { ok: true, guildName: String(guild.name || '').slice(0, 80), roleName: String(role.name || '').slice(0, 80) };
  }

  function guildOf(creatorId) {
    return db.prepare('SELECT guild_id, role_id, enabled, last_sync_at, last_result FROM discord_guilds WHERE creator_id = ?').get(String(creatorId)) || null;
  }

  // Fans who should hold the role now: active, or cancelled but paid up.
  function entitled(creatorId) {
    return db.prepare(
      "SELECT DISTINCT s.subscriber_id AS user_id, l.discord_id FROM subscriptions s JOIN discord_links l ON l.user_id = s.subscriber_id " +
      "WHERE s.creator_id = ? AND (s.status = 'active' OR (s.current_period_end IS NOT NULL AND s.current_period_end > ? AND s.status != 'ended'))"
    ).all(String(creatorId), now());
  }

  // Add missing roles and remove ended ones for one creator.
  async function syncCreator(creatorId) {
    var g = guildOf(creatorId);
    if (!g || !g.enabled) return { ok: false, error: 'not_set_up' };
    if (!configured(env).bot) return { ok: false, error: 'not_configured' };
    var want = entitled(creatorId);
    var wantBy = {};
    want.forEach(function(w) { wantBy[w.user_id] = w.discord_id; });
    var have = db.prepare('SELECT user_id, discord_id FROM discord_grants WHERE creator_id = ?').all(String(creatorId));
    var haveBy = {};
    have.forEach(function(h) { haveBy[h.user_id] = h.discord_id; });
    var out = { added: 0, removed: 0, notInServer: 0, failed: 0 };
    var stop = null;
    async function step(fn) { if (stop) return; await fn(); }
    for (var i = 0; i < want.length; i++) {
      var w = want[i];
      if (haveBy[w.user_id] === w.discord_id) continue;
      await step(async function() {
        if (haveBy[w.user_id] && haveBy[w.user_id] !== w.discord_id) {
          await setRole(g.guild_id, haveBy[w.user_id], g.role_id, false); // relinked to another Discord account
        }
        var r = await setRole(g.guild_id, w.discord_id, g.role_id, true);
        if (r === 'ok') {
          db.prepare('INSERT OR REPLACE INTO discord_grants (creator_id, user_id, discord_id, granted_at) VALUES (?, ?, ?, ?)').run(String(creatorId), w.user_id, w.discord_id, now());
          out.added++;
        } else if (r === 'not_in_server') out.notInServer++;
        else { out.failed++; if (r === 'no_permission' || r === 'rate_limited') stop = r; }
      });
    }
    for (var j = 0; j < have.length; j++) {
      var h = have[j];
      if (wantBy[h.user_id]) continue;
      await step(async function() {
        var r = await setRole(g.guild_id, h.discord_id, g.role_id, false);
        if (r === 'ok' || r === 'not_in_server') {
          db.prepare('DELETE FROM discord_grants WHERE creator_id = ? AND user_id = ?').run(String(creatorId), h.user_id);
          out.removed++;
        } else { out.failed++; if (r === 'no_permission' || r === 'rate_limited') stop = r; }
      });
    }
    if (stop) out.stopped = stop;
    out.entitled = want.length;
    db.prepare('UPDATE discord_guilds SET last_sync_at = ?, last_result = ? WHERE creator_id = ?').run(now(), JSON.stringify(out), String(creatorId));
    return Object.assign({ ok: true }, out);
  }

  async function syncAll() {
    if (!configured(env).bot) return 0;
    var list = db.prepare('SELECT creator_id FROM discord_guilds WHERE enabled = 1').all();
    for (var i = 0; i < list.length; i++) {
      try { await syncCreator(list[i].creator_id); } catch (e) { log.warn('[discord] sync failed: ' + e.message); }
    }
    return list.length;
  }

  // Unlinking takes away every role this sync gave that account.
  async function unlink(userId) {
    var grants = db.prepare('SELECT g.creator_id, g.discord_id, d.guild_id, d.role_id FROM discord_grants g JOIN discord_guilds d ON d.creator_id = g.creator_id WHERE g.user_id = ?').all(String(userId));
    if (configured(env).bot) {
      for (var i = 0; i < grants.length; i++) {
        try { await setRole(grants[i].guild_id, grants[i].discord_id, grants[i].role_id, false); } catch (e) {}
      }
    }
    db.prepare('DELETE FROM discord_grants WHERE user_id = ?').run(String(userId));
    db.prepare('DELETE FROM discord_links WHERE user_id = ?').run(String(userId));
  }

  return {
    configured: function() { return configured(env); }, authorizeUrl: authorizeUrl, finishLink: finishLink, readState: readState,
    link: link, unlink: unlink, saveGuild: saveGuild, guildOf: guildOf, syncCreator: syncCreator, syncAll: syncAll, entitled: entitled,
  };
}

module.exports = { create: create, ensureSchema: ensureSchema, SNOWFLAKE: SNOWFLAKE };
