import React, { useEffect, useState } from 'react';

// Admin: messages people sent from Account > Support (server/lib/supportInbox.js).
// Oldest waiting first. Replies show up on their Support page.

function auth(extra) {
  var t = '';
  try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  return Object.assign(t ? { Authorization: 'Bearer ' + t } : {}, extra || {});
}
function api(url, opts) {
  return fetch(url, Object.assign({ headers: auth({ 'Content-Type': 'application/json' }) }, opts || {}))
    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; }); });
}
var card = { background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 10, color: 'var(--text)', marginBottom: 12 };
var btn = { minHeight: 40, padding: '0 12px', borderRadius: 10, cursor: 'pointer', fontSize: 13, fontWeight: 600, background: 'transparent', color: 'var(--text)', border: '1px solid rgba(var(--gold-rgb),.4)' };
var when = function (ms) { return new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };

export default function AdminSupportCard(props) {
  var toast = props.addToast || function () {};
  var [status, setStatus] = useState('open');
  var [data, setData] = useState({ tickets: [], counts: {} });
  var [open, setOpen] = useState(null);
  var [text, setText] = useState('');
  var [err, setErr] = useState('');
  var load = function (st) { api('/api/admin/support?status=' + (st || status)).then(function (j) { setData(j); setErr(''); }).catch(function (e) { setErr(e.message); }); };
  useEffect(function () { load(status); }, [status]);
  var view = function (id) { api('/api/admin/support/' + id).then(function (t) { setOpen(t); setText(''); }).catch(function (e) { toast(e.message, 'error'); }); };
  var answer = function (close) {
    api('/api/admin/support/' + open.id + '/reply', { method: 'POST', body: JSON.stringify({ body: text, close: close }) })
      .then(function () { toast(close ? 'Closed' : 'Reply sent', 'success'); setOpen(null); load(); })
      .catch(function (e) { toast(e.message, 'error'); });
  };
  var c = data.counts || {};
  return (
    <div style={card} data-testid="admin-support">
      <div style={{ fontWeight: 800, fontSize: 16 }}>📮 Support inbox {c.open ? '(' + c.open + ' waiting)' : ''}</div>
      {err && <div style={{ color: '#E74C3C', fontSize: 13 }}>{err}</div>}
      {!open && (
        <>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[['open', 'Waiting'], ['answered', 'Answered'], ['closed', 'Closed']].map(function (s) {
              return <button key={s[0]} type="button" onClick={function () { setStatus(s[0]); }} style={Object.assign({}, btn, status === s[0] ? { background: 'rgba(var(--gold-rgb),.15)' } : {})}>{s[1]} {c[s[0]] ? c[s[0]] : 0}</button>;
            })}
          </div>
          {data.tickets.length === 0 && <div style={{ fontSize: 13, color: 'var(--muted)' }}>Nothing here.</div>}
          {data.tickets.map(function (t) {
            return (
              <button key={t.id} type="button" data-testid="admin-support-ticket" onClick={function () { view(t.id); }} style={Object.assign({}, btn, { textAlign: 'left', minHeight: 52, display: 'block', fontWeight: 400 })}>
                <div style={{ fontWeight: 700 }}>{t.subject}</div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>{t.user_name || 'Someone'} · {t.topicLabel} · {when(t.updated_at)}</div>
              </button>
            );
          })}
        </>
      )}
      {open && (
        <>
          <button type="button" onClick={function () { setOpen(null); }} style={Object.assign({}, btn, { alignSelf: 'flex-start' })}>← Back</button>
          <div style={{ fontWeight: 700 }}>{open.subject}</div>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>{open.userName || 'Someone'} · {open.topicLabel}</div>
          {open.messages.map(function (m, i) {
            return <div key={i} style={{ background: m.author === 'team' ? 'rgba(var(--gold-rgb),.12)' : 'rgba(var(--ink-rgb),.06)', borderRadius: 10, padding: '8px 10px', whiteSpace: 'pre-wrap', fontSize: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--muted)' }}>{m.author === 'team' ? 'Team' : 'Them'} · {when(m.created_at)}</div>{m.body}</div>;
          })}
          <textarea data-testid="admin-support-reply" value={text} onChange={function (e) { setText(e.target.value); }} rows={4} maxLength={2000} placeholder="Your reply (they see it on their Support page)"
            style={{ width: '100%', boxSizing: 'border-box', padding: 10, borderRadius: 10, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'var(--bg)', color: 'var(--text)', fontSize: 16, fontFamily: 'inherit' }} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" data-testid="admin-support-send" onClick={function () { answer(false); }} disabled={text.trim().length < 2} style={btn}>Send reply</button>
            <button type="button" onClick={function () { answer(true); }} style={btn}>{text.trim().length >= 2 ? 'Send and close' : 'Close'}</button>
          </div>
        </>
      )}
    </div>
  );
}
