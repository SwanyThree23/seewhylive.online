import React, { useEffect, useState } from 'react';

// Admin role setup: who can use the admin pages. The owner adds an admin by
// their @handle, or removes one. A removed admin loses access at once; a new
// admin signs out and back in to get it. GET/POST /api/admin/team.

var FONT = "Inter,'DM Sans',system-ui,sans-serif";
var btn = { minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.35)', background: 'transparent', color: 'var(--text)', fontFamily: FONT, fontSize: 14, cursor: 'pointer' };

function api(method, body) {
  var tok = ''; try { tok = localStorage.getItem('sw_token') || ''; } catch (e) {}
  var h = { Authorization: 'Bearer ' + tok }; if (body) h['Content-Type'] = 'application/json';
  return fetch('/api/admin/team', { method: method, headers: h, body: body ? JSON.stringify(body) : undefined })
    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong.'); return j; }); });
}

export default function AdminTeamCard(props) {
  var toast = props.addToast || function () {};
  var [data, setData] = useState(null);
  var [err, setErr] = useState('');
  var [handle, setHandle] = useState('');
  var [busy, setBusy] = useState(false);
  var [confirm, setConfirm] = useState(null); // admin being removed
  var load = function () { api('GET').then(function (j) { setData(j); setErr(''); }).catch(function (e) { setErr(e.message); }); };
  useEffect(load, []);
  var change = function (body, done) {
    setBusy(true);
    api('POST', body).then(function (j) { if (done) done(j); load(); })
      .catch(function (e) { toast(e.message, 'error'); }).then(function () { setBusy(false); });
  };
  var add = function () {
    var h = handle.trim().replace(/^@/, '');
    if (!h) return;
    change({ handle: h, role: 'admin' }, function (j) {
      setHandle('');
      toast(j.changed ? '@' + j.handle + ' is now an admin. They sign out and back in to get access.' : '@' + j.handle + ' is already an admin.', 'success');
    });
  };
  if (err && !data) return null; // not a site operator
  return (
    <div data-testid="admin-team" style={{ background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 14, padding: 14, display: 'flex', flexDirection: 'column', gap: 10, fontFamily: FONT, color: 'var(--text)' }}>
      <div>
        <strong style={{ fontSize: 16 }}>👥 Team: who can use the admin pages</strong>
        <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.45 }}>Admins can answer the support inbox, handle safety reports and see this dashboard. Only the owner can add or remove admins.</div>
      </div>
      {!data && <div style={{ fontSize: 13, color: 'var(--muted)' }}>Loading…</div>}
      {data && (
        <div role="list" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {data.team.map(function (u) {
            return (
              <div key={u.id} role="listitem" data-testid="admin-team-row" style={{ display: 'flex', alignItems: 'center', gap: 8, borderTop: '1px solid rgba(var(--ink-rgb),.08)', paddingTop: 6 }}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <strong style={{ fontSize: 14 }}>{u.name}</strong> {u.handle && <span style={{ fontSize: 13, color: 'var(--muted)' }}>@{u.handle}</span>}
                </span>
                <span style={{ fontSize: 12, fontWeight: 700, padding: '3px 8px', borderRadius: 8, background: u.role === 'owner' ? 'rgba(var(--gold-rgb),.2)' : 'rgba(var(--ink-rgb),.07)' }}>{u.role === 'owner' ? 'Owner' : 'Admin'}</span>
                {data.canEdit && u.role === 'admin' && (
                  <button type="button" data-testid="admin-team-remove" disabled={busy} onClick={function () { setConfirm(u); }} aria-label={'Remove admin ' + (u.handle || u.name)}
                    style={Object.assign({}, btn, { minHeight: 36, borderColor: 'rgba(255,26,60,.4)', color: '#FF1A3C' })}>Remove</button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {confirm && (
        <div data-testid="admin-team-confirm" role="alertdialog" aria-label="Remove admin" style={{ background: 'rgba(255,26,60,.06)', border: '1px solid rgba(255,26,60,.3)', borderRadius: 10, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 14 }}>Remove admin access from <strong>{confirm.handle ? '@' + confirm.handle : confirm.name}</strong>? It stops on every device right away. Their account and shows stay.</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" data-testid="admin-team-confirm-yes" disabled={busy} onClick={function () { var u = confirm; change({ userId: u.id, role: 'standard' }, function () { setConfirm(null); toast('Admin access removed', 'success'); }); }}
              style={Object.assign({}, btn, { background: '#FF1A3C', color: '#fff', border: 'none', fontWeight: 700 })}>Remove access</button>
            <button type="button" onClick={function () { setConfirm(null); }} style={btn}>Cancel</button>
          </div>
        </div>
      )}
      {data && data.canEdit && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input data-testid="admin-team-handle" value={handle} maxLength={41} onChange={function (e) { setHandle(e.target.value); }} onKeyDown={function (e) { if (e.key === 'Enter') add(); }}
            placeholder="@handle of the person" aria-label="Their @handle" autoCapitalize="none" autoCorrect="off"
            style={{ flex: '1 1 180px', minHeight: 44, borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.35)', background: 'var(--bg)', color: 'var(--text)', padding: '0 12px', fontSize: 16, fontFamily: FONT }} />
          <button type="button" data-testid="admin-team-add" disabled={busy || !handle.trim()} onClick={add} style={Object.assign({}, btn, { background: 'var(--gold)', color: '#1a1206', border: 'none', fontWeight: 800 })}>+ Make admin</button>
        </div>
      )}
      {data && !data.canEdit && <div style={{ fontSize: 13, color: 'var(--muted)' }}>Ask the owner to add or remove admins.</div>}
      {data && data.log.length > 0 && (
        <details data-testid="admin-team-log">
          <summary style={{ fontSize: 13, cursor: 'pointer', minHeight: 32 }}>Recent changes</summary>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 13, color: 'var(--muted)' }}>
            {data.log.map(function (l, i) { return <li key={i}>@{l.handle || '?'} → {l.role === 'admin' ? 'Admin' : 'Normal account'} · {new Date(l.at).toLocaleString()}</li>; })}
          </ul>
        </details>
      )}
    </div>
  );
}
