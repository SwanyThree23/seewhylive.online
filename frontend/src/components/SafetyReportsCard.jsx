import React, { useEffect, useState } from 'react';

// Admin: safety reports people sent from rooms and profiles (server/lib/safety.js).
// Urgent ones (possible minor, child exploitation, self-harm) come first.
// One decision covers every open report about the same person.

function auth(extra) {
  var t = '';
  try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  return Object.assign(t ? { Authorization: 'Bearer ' + t } : {}, extra || {});
}
function api(url, opts) {
  return fetch(url, Object.assign({ headers: auth({ 'Content-Type': 'application/json' }) }, opts || {}))
    .then(function(r) { return r.json().catch(function() { return {}; }).then(function(j) { if (!r.ok) throw new Error(j.error === 'site operators only' ? 'Only site admins can see reports.' : (j.error || 'Something went wrong.')); return j; }); });
}
var card = { background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 10, color: 'var(--text)', marginBottom: 12, fontFamily: "Inter,'DM Sans',system-ui,sans-serif" };
var btn = function(kind) {
  var red = kind === 'red';
  return { minHeight: 40, padding: '0 12px', borderRadius: 10, cursor: 'pointer', fontSize: 13, fontWeight: 600,
    background: red ? 'rgba(192,57,43,.15)' : 'transparent', color: red ? '#E74C3C' : 'var(--text)', border: '1px solid ' + (red ? 'rgba(192,57,43,.5)' : 'rgba(var(--gold-rgb),.4)') };
};
var ago = function(sec) {
  var s = Math.max(0, Math.floor(Date.now() / 1000) - sec);
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (s < 86400) return Math.floor(s / 3600) + ' h ago';
  return Math.floor(s / 86400) + ' d ago';
};
var ACTIONS = [
  { id: 'dismissed', label: 'Nothing wrong' },
  { id: 'warned', label: 'Warned them' },
  { id: 'removed', label: 'Remove from room', red: true, ask: 'Remove this person from the room they were reported in?' },
  { id: 'banned', label: 'Ban', red: true, ask: 'Ban this person? They leave the room now, and from then on their messages are hidden from everyone else.' },
  { id: 'flag_minor', label: 'May be under 18', red: true, ask: 'Remove this person until they pass an ID check?' }
];
var DONE = { dismissed: 'No action', warned: 'Warned', removed: 'Removed from room', banned: 'Banned', flag_minor: 'Held for ID check' };

export default function SafetyReportsCard(props) {
  var addToast = props.addToast || function() {};
  var [status, setStatus] = useState('open');
  var [data, setData] = useState(null);
  var [err, setErr] = useState('');
  var [busy, setBusy] = useState(0);

  var load = function() {
    api('/api/safety/reports?status=' + status + '&limit=50').then(function(j) { setErr(''); setData(j); }, function(e) { setErr(e.message); });
  };
  useEffect(function() {
    setData(null); load();
    var t = setInterval(load, 30000);
    return function() { clearInterval(t); };
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps

  var decide = function(r, a) {
    if (a.ask && !window.confirm(a.ask)) return;
    setBusy(r.id);
    api('/api/safety/reports/' + r.id + '/resolve', { method: 'POST', body: JSON.stringify({ action: a.id }) }).then(function() {
      setBusy(0); addToast('Done: ' + DONE[a.id], 'success'); load();
    }, function(e) { setBusy(0); addToast(e.message, 'error'); });
  };

  var tab = function(id, label) {
    var on = status === id;
    return <button data-testid={'reports-tab-' + id} onClick={function() { setStatus(id); }} style={{ minHeight: 36, padding: '0 12px', borderRadius: 999, cursor: 'pointer', fontSize: 13, fontWeight: 600, background: on ? 'var(--gold)' : 'transparent', color: on ? 'var(--on-gold)' : 'var(--text)', border: '1px solid ' + (on ? 'var(--gold)' : 'rgba(var(--gold-rgb),.4)') }}>{label}</button>;
  };

  return (
    <div data-testid="safety-reports" style={card}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <strong style={{ fontSize: 17 }}>🚩 Reports</strong>
        {data && status === 'open' && (
          <span data-testid="reports-count" style={{ fontSize: 13, fontWeight: 700, color: data.urgent ? '#E74C3C' : 'var(--muted)' }}>
            {data.open ? data.open + ' open' + (data.urgent ? ' · ' + data.urgent + ' urgent' : '') : 'Nothing to review'}
          </span>
        )}
      </div>
      <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.45 }}>
        What people reported from rooms and profiles. Urgent ones come first and are also sent to your alert channel (Server keys → Alerts). One decision covers every open report about the same person.
      </div>
      <div style={{ display: 'flex', gap: 8 }}>{tab('open', 'To review')}{tab('resolved', 'Done')}</div>
      {err && <div role="alert" style={{ fontSize: 13, color: '#E74C3C' }}>{err}</div>}
      {!data && !err && <div style={{ fontSize: 13, color: 'var(--muted)' }}>Loading…</div>}
      {data && data.reports.length === 0 && <div style={{ fontSize: 13, color: 'var(--muted)' }}>{status === 'open' ? 'No reports to review.' : 'Nothing decided yet.'}</div>}
      {data && data.reports.map(function(r) {
        return (
          <div key={r.id} data-testid="report-row" style={{ borderTop: '1px solid rgba(var(--gold-rgb),.15)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
              {r.urgent ? <span data-testid="report-urgent" style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1, padding: '2px 8px', borderRadius: 999, color: '#fff', background: '#C0392B' }}>URGENT</span> : null}
              <strong style={{ fontSize: 15 }}>{r.label}</strong>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>{ago(r.created_at)}</span>
            </div>
            <div style={{ fontSize: 13 }}>Reported: <b>{r.target_name || 'someone'}</b>{r.roomPath ? <span> · <a href={r.roomPath} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--gold-ink)' }}>open the room</a></span> : ' · on a profile'}</div>
            {r.message_excerpt ? <div style={{ fontSize: 13, color: 'var(--muted)', borderLeft: '3px solid rgba(var(--gold-rgb),.4)', paddingLeft: 8, wordBreak: 'break-word' }}>“{r.message_excerpt}”</div> : null}
            {r.details ? <div style={{ fontSize: 13, wordBreak: 'break-word' }}>{r.details}</div> : null}
            {status === 'open' ? (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {ACTIONS.filter(function(a) { return a.id !== 'removed' || !!r.roomPath; }).map(function(a) {
                  return <button key={a.id} data-testid={'report-' + a.id} disabled={busy === r.id} style={btn(a.red ? 'red' : '')} onClick={function() { decide(r, a); }}>{a.label}</button>;
                })}
              </div>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>{DONE[r.action] || r.action}{r.resolved_at ? ' · ' + ago(r.resolved_at) : ''}</div>
            )}
          </div>
        );
      })}
    </div>
  );
}
