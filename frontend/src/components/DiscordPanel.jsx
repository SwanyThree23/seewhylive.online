import React, { useEffect, useState } from 'react';

// Discord: fans link their account; creators give their paying subscribers a
// role in their own Discord server (server/lib/discordSync.js).

var FONT = "'Barlow Condensed',sans-serif";
var MONO = "'DM Mono',monospace";
var CARD = { background: 'rgba(var(--surf-rgb),.8)', border: '1px solid rgba(var(--gold-rgb),.12)', borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 };
var LABEL = { fontFamily: MONO, fontSize: 8, color: 'var(--gold-ink)', letterSpacing: 1.2 };
var TEXT = { fontFamily: FONT, fontSize: 15, color: 'var(--text)', margin: 0, lineHeight: 1.4 };
var NOTE = { fontFamily: FONT, fontSize: 13, color: 'var(--muted)', margin: 0, lineHeight: 1.4 };
var BTN = { minHeight: 40, padding: '8px 14px', borderRadius: 10, border: 'none', background: 'var(--gold)', color: '#fff', fontFamily: FONT, fontSize: 15, fontWeight: 700, cursor: 'pointer' };
var GHOST = Object.assign({}, BTN, { background: 'transparent', color: 'var(--text)', border: '1px solid rgba(var(--ink-rgb),.2)' });
var INPUT = { width: '100%', boxSizing: 'border-box', padding: '9px 10px', borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.18)', background: 'var(--bg)', color: 'var(--text)', fontFamily: MONO, fontSize: 13 };

var LINK_RESULT = {
  linked: ['Discord linked.', 'success'], cancelled: ['Discord linking was cancelled.', 'info'],
  expired: ['That Discord link expired. Try again.', 'error'], not_configured: ['Discord isn’t set up on this server yet.', 'error'],
  discord_refused: ['Discord didn’t answer. Try again in a minute.', 'error'],
};

function headers(json) {
  var t = ''; try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  var h = t ? { Authorization: 'Bearer ' + t } : {};
  if (json) h['Content-Type'] = 'application/json';
  return h;
}
function call(method, path, body) {
  return fetch(path, { method: method, headers: headers(!!body), body: body ? JSON.stringify(body) : undefined })
    .then(function(r) { return r.json().catch(function() { return {}; }).then(function(d) { if (!r.ok) throw new Error(d.error || 'Something went wrong'); return d; }); });
}
function ago(ms) {
  if (!ms) return '';
  var s = Math.round((Date.now() - ms) / 1000);
  return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + ' min ago' : Math.floor(s / 3600) + ' h ago';
}
function resultText(r) {
  if (!r) return '';
  var parts = [r.entitled + (r.entitled === 1 ? ' subscriber has' : ' subscribers have') + ' Discord linked'];
  if (r.added) parts.push(r.added + ' given the role');
  if (r.removed) parts.push(r.removed + ' removed');
  if (r.notInServer) parts.push(r.notInServer + ' not in your server yet');
  if (r.stopped === 'no_permission') parts.push('stopped: the bot needs Manage Roles, above this role');
  else if (r.stopped === 'rate_limited') parts.push('stopped: Discord asked us to slow down');
  else if (r.failed) parts.push(r.failed + ' failed');
  return parts.join(' · ');
}

export default function DiscordPanel(props) {
  var toast = props.addToast || function() {};
  var [d, setD] = useState(null);
  var [err, setErr] = useState('');
  var [busy, setBusy] = useState('');
  var [guildId, setGuildId] = useState('');
  var [roleId, setRoleId] = useState('');
  var [saved, setSaved] = useState(null);

  function load() {
    return call('GET', '/api/creator/discord').then(function(v) {
      setD(v);
      if (v.guild) { setGuildId(v.guild.guildId); setRoleId(v.guild.roleId); }
    }).catch(function(e) { setErr(e.message); });
  }
  useEffect(function() {
    load();
    try {
      var q = new URLSearchParams(window.location.search);
      var res = q.get('discord');
      if (res) {
        var m = LINK_RESULT[res] || ['Discord linking didn’t finish.', 'error'];
        toast(m[0], m[1]);
        q.delete('discord');
        window.history.replaceState(null, '', window.location.pathname + (q.toString() ? '?' + q.toString() : '') + window.location.hash);
      }
    } catch (e) {}
  }, []);

  var linkDiscord = function() {
    setBusy('link');
    call('POST', '/api/discord/link').then(function(v) { window.location.assign(v.url); }, function(e) { setBusy(''); toast(e.message, 'error'); });
  };
  var unlink = function() {
    if (!window.confirm('Unlink Discord? Roles this gave you are taken away.')) return;
    setBusy('unlink');
    call('DELETE', '/api/discord/link').then(function() { setBusy(''); toast('Discord unlinked', 'info'); load(); }, function(e) { setBusy(''); toast(e.message, 'error'); });
  };
  var save = function() {
    setBusy('save');
    call('PUT', '/api/creator/discord', { guildId: guildId.trim(), roleId: roleId.trim(), enabled: true }).then(function(v) {
      setBusy(''); setD(v); setSaved({ guild: v.guildName, role: v.roleName });
      toast('Saved: “' + v.roleName + '” in ' + v.guildName, 'success');
    }, function(e) { setBusy(''); toast(e.message, 'error'); });
  };
  var syncNow = function() {
    setBusy('sync');
    call('POST', '/api/creator/discord/sync').then(function(v) { setBusy(''); setD(v); toast('Synced: ' + resultText(v.result), 'success'); }, function(e) { setBusy(''); toast(e.message, 'error'); });
  };

  if (err) return <div style={CARD}><p role="alert" style={NOTE}>{err}</p></div>;
  if (!d) return <div style={CARD}><span style={LABEL}>LOADING…</span></div>;
  var on = d.configured && d.configured.oauth;

  return (
    <div data-testid="discord-panel" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <section style={CARD} aria-labelledby="dc-you">
        <div id="dc-you" style={LABEL}>YOUR DISCORD</div>
        {d.linked ? (
          <>
            <p data-testid="discord-linked" style={TEXT}>Linked as <b>{d.linked.name || 'your account'}</b>. When you subscribe to a creator who uses Discord, you get their subscriber role.</p>
            <div><button style={GHOST} disabled={!!busy} onClick={unlink}>{busy === 'unlink' ? 'Unlinking…' : 'Unlink Discord'}</button></div>
          </>
        ) : on ? (
          <>
            <p style={TEXT}>Link Discord to get your subscriber roles in creators’ Discord servers. We only see your Discord name.</p>
            <div><button style={BTN} disabled={!!busy} onClick={linkDiscord}>{busy === 'link' ? 'Opening Discord…' : 'Link Discord'}</button></div>
          </>
        ) : (
          <p data-testid="discord-off" style={NOTE}>Discord linking isn’t switched on for this site yet.</p>
        )}
      </section>

      <section style={CARD} aria-labelledby="dc-creator">
        <div id="dc-creator" style={LABEL}>SUBSCRIBER ROLE IN YOUR DISCORD</div>
        <p style={NOTE}>Your active fan subscribers who linked Discord get this role, and lose it when their subscription ends. Use a server you own, and add the SeeWhy LIVE bot with “Manage Roles”, placed above the role.</p>
        {!d.configured.bot ? (
          <p data-testid="discord-bot-off" style={NOTE}>The Discord bot isn’t set up on this site yet.</p>
        ) : !d.linked ? (
          <p style={NOTE}>Link your own Discord above first; it’s how we check the server is yours.</p>
        ) : (
          <>
            <label style={NOTE}>Server ID
              <input style={INPUT} inputMode="numeric" value={guildId} onChange={function(e) { setGuildId(e.target.value.replace(/\D/g, '')); }} placeholder="e.g. 1234567890123456789" />
            </label>
            <label style={NOTE}>Role ID
              <input style={INPUT} inputMode="numeric" value={roleId} onChange={function(e) { setRoleId(e.target.value.replace(/\D/g, '')); }} placeholder="e.g. 9876543210987654321" />
            </label>
            <p style={Object.assign({}, NOTE, { fontSize: 12 })}>In Discord, turn on Developer Mode (Settings → Advanced), then right-click the server or the role → Copy ID.</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button style={BTN} disabled={!!busy || !guildId || !roleId} onClick={save}>{busy === 'save' ? 'Checking…' : 'Save'}</button>
              {d.guild && <button style={GHOST} disabled={!!busy} onClick={syncNow}>{busy === 'sync' ? 'Syncing…' : 'Sync now'}</button>}
            </div>
            {saved && <p style={TEXT}>Giving “{saved.role}” in {saved.guild}.</p>}
            {d.guild && d.guild.lastSyncAt && (
              <p data-testid="discord-last-sync" style={NOTE}>Last sync {ago(d.guild.lastSyncAt)}: {resultText(d.guild.lastResult)}. It also runs every 30 minutes and right after a new subscription.</p>
            )}
          </>
        )}
      </section>
    </div>
  );
}
