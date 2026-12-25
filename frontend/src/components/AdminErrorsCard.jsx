import React, { useEffect, useState } from 'react';

// Admin: errors grouped by the server (server/lib/errorTracker.js) and the
// public status page's incidents (server/lib/statusMonitor.js, /status).

function auth(extra) {
  var t = '';
  try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  return Object.assign(t ? { Authorization: 'Bearer ' + t } : {}, extra || {});
}
function api(url, opts) {
  return fetch(url, Object.assign({ headers: auth({ 'Content-Type': 'application/json' }) }, opts || {}))
    .then(function(r) { return r.json().catch(function() { return {}; }).then(function(j) { if (!r.ok) throw new Error(j.error || 'Something went wrong.'); return j; }); });
}
var card = { background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 };
var btn = function(primary) {
  return { minHeight: 40, padding: '0 12px', borderRadius: 10, cursor: 'pointer', fontSize: 13, fontWeight: 600,
    background: primary ? 'var(--gold)' : 'transparent', color: primary ? 'var(--on-gold)' : 'var(--text)', border: '1px solid ' + (primary ? 'var(--gold)' : 'rgba(var(--gold-rgb),.3)') };
};
var field = { width: '100%', boxSizing: 'border-box', minHeight: 40, background: 'var(--bg)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 8, color: 'var(--text)', padding: '8px 10px', fontSize: 14, fontFamily: 'inherit' };
var ago = function(t) { var s = Math.max(0, (Date.now() - t) / 1000); return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : Math.round(s / 86400) + ' d ago'; };

function Errors() {
  var [data, setData] = useState(null);
  var [fixed, setFixed] = useState(false);
  var [open, setOpen] = useState(null);
  var [error, setError] = useState('');
  var load = function() { api('/api/admin/errors' + (fixed ? '?fixed=1' : '')).then(function(j) { setData(j); setError(''); }).catch(function(e) { setError(e.message); }); };
  useEffect(load, [fixed]); // eslint-disable-line react-hooks/exhaustive-deps
  var mark = function(e, v) { api('/api/admin/errors/' + e.id + '/fixed', { method: 'POST', body: JSON.stringify({ fixed: v }) }).then(load).catch(function(x) { setError(x.message); }); };
  var list = (data && data.errors) || [];
  return (
    <div data-testid="admin-errors" style={card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ fontWeight: 700, fontSize: 16 }}>🐞 Errors</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button style={btn(!fixed)} onClick={function() { setFixed(false); }}>Open</button>
          <button style={btn(fixed)} onClick={function() { setFixed(true); }}>Fixed</button>
          <button style={btn(false)} onClick={load} aria-label="Refresh">⟳</button>
        </div>
      </div>
      {data && data.summary && !fixed && <div style={{ fontSize: 13, color: 'var(--muted)' }}>Last 24 h: {data.summary.openGroups24h} open error{data.summary.openGroups24h === 1 ? '' : 's'}, {data.summary.hits24h} time{data.summary.hits24h === 1 ? '' : 's'}. Keys, emails and links are removed before anything is saved.</div>}
      {error && <div role="alert" style={{ color: '#FF1A3C', fontSize: 13 }}>{error}</div>}
      {data && !list.length && <div style={{ fontSize: 13, color: 'var(--muted)' }}>{fixed ? 'Nothing marked fixed.' : 'No open errors. 🎉'}</div>}
      {list.map(function(e) {
        var isOpen = open === e.id;
        return (
          <div key={e.id} data-testid="admin-error-row" style={{ borderTop: '1px solid rgba(var(--gold-rgb),.15)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <button onClick={function() { setOpen(isOpen ? null : e.id); }} style={{ all: 'unset', cursor: 'pointer', display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <span style={{ fontSize: 11, fontFamily: "'DM Mono',monospace", padding: '2px 6px', borderRadius: 6, border: '1px solid rgba(var(--gold-rgb),.3)', flexShrink: 0 }}>{e.source === 'client' ? 'BROWSER' : 'SERVER'}</span>
              <span style={{ flex: 1, minWidth: 0, fontSize: 14, wordBreak: 'break-word' }}>{e.message}</span>
              <span style={{ fontSize: 12, color: 'var(--muted)', flexShrink: 0, textAlign: 'right' }}>×{e.count}<br />{ago(e.lastSeen)}</span>
            </button>
            {isOpen && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>{e.kind}{e.where ? ' · ' + e.where : ''}{e.release ? ' · release ' + e.release : ''} · first {ago(e.firstSeen)}{e.signedInHits ? ' · ' + e.signedInHits + ' signed-in' : ''}{e.browser ? ' · ' + e.browser.slice(0, 60) : ''}</div>
                {e.stack && <pre style={{ margin: 0, fontSize: 11, whiteSpace: 'pre-wrap', wordBreak: 'break-word', background: 'var(--bg)', padding: 8, borderRadius: 8, maxHeight: 200, overflow: 'auto' }}>{e.stack}</pre>}
                <div><button data-testid="admin-error-fix" style={btn(true)} onClick={function() { mark(e, !e.fixed); }}>{e.fixed ? 'Reopen' : 'Mark fixed'}</button></div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Incidents() {
  var [data, setData] = useState(null);
  var [title, setTitle] = useState('');
  var [body, setBody] = useState('');
  var [impact, setImpact] = useState('minor');
  var [comps, setComps] = useState([]);
  var [upd, setUpd] = useState({});
  var [error, setError] = useState('');
  var load = function() { api('/api/admin/status/incidents').then(function(j) { setData(j); }).catch(function(e) { setError(e.message); }); };
  useEffect(load, []);
  var post = function() {
    setError('');
    api('/api/admin/status/incidents', { method: 'POST', body: JSON.stringify({ title: title, body: body, impact: impact, components: comps }) })
      .then(function() { setTitle(''); setBody(''); setComps([]); load(); }).catch(function(e) { setError(e.message); });
  };
  var update = function(i, status) {
    var u = upd[i.id] || '';
    api('/api/admin/status/incidents/' + i.id, { method: 'POST', body: JSON.stringify({ status: status, body: u || (status === 'resolved' ? 'This is fixed.' : '') }) })
      .then(function() { setUpd(Object.assign({}, upd, { [i.id]: '' })); load(); }).catch(function(e) { setError(e.message); });
  };
  var open = ((data && data.incidents) || []).filter(function(i) { return !i.resolvedAt; });
  return (
    <div data-testid="admin-incidents" style={card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontWeight: 700, fontSize: 16 }}>📶 Status page</div>
        <a href="/status" target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, color: 'var(--gold-ink)' }}>Open /status ↗</a>
      </div>
      <div style={{ fontSize: 13, color: 'var(--muted)' }}>Checks run every minute. Post an incident here when people are affected; it shows on the public page until resolved.</div>
      {error && <div role="alert" style={{ color: '#FF1A3C', fontSize: 13 }}>{error}</div>}
      {open.map(function(i) {
        return (
          <div key={i.id} data-testid="admin-incident" style={{ borderTop: '1px solid rgba(var(--gold-rgb),.15)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontWeight: 600 }}>{i.impact === 'major' ? '✕' : '▲'} {i.title} <span style={{ fontSize: 12, color: 'var(--muted)' }}>· {i.status}</span></div>
            <textarea style={Object.assign({}, field, { minHeight: 56 })} placeholder="Update for the public page" value={upd[i.id] || ''} onChange={function(e) { setUpd(Object.assign({}, upd, { [i.id]: e.target.value })); }} />
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {['identified', 'monitoring'].map(function(s) { return <button key={s} style={btn(false)} onClick={function() { update(i, s); }}>{s === 'identified' ? 'Cause found' : 'Fix out, watching'}</button>; })}
              <button data-testid="admin-incident-resolve" style={btn(true)} onClick={function() { update(i, 'resolved'); }}>Resolved</button>
            </div>
          </div>
        );
      })}
      <div style={{ borderTop: '1px solid rgba(var(--gold-rgb),.15)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <input data-testid="admin-incident-title" style={field} placeholder="New incident: what's wrong, in plain words" value={title} onChange={function(e) { setTitle(e.target.value); }} />
        <textarea style={Object.assign({}, field, { minHeight: 56 })} placeholder="First update (optional)" value={body} onChange={function(e) { setBody(e.target.value); }} />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {((data && data.components) || []).map(function(c) {
            var on = comps.indexOf(c.id) !== -1;
            return <button key={c.id} aria-pressed={on} style={btn(on)} onClick={function() { setComps(on ? comps.filter(function(x) { return x !== c.id; }) : comps.concat(c.id)); }}>{c.name}</button>;
          })}
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button aria-pressed={impact === 'minor'} style={btn(impact === 'minor')} onClick={function() { setImpact('minor'); }}>Some trouble</button>
          <button aria-pressed={impact === 'major'} style={btn(impact === 'major')} onClick={function() { setImpact('major'); }}>Down</button>
          <button data-testid="admin-incident-post" style={Object.assign(btn(true), { marginLeft: 'auto' })} onClick={post}>Post</button>
        </div>
      </div>
    </div>
  );
}

export default function AdminErrorsCard() {
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}><Incidents /><Errors /></div>;
}
