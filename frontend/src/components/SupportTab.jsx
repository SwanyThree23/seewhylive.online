import React, { useEffect, useState } from 'react';

// Support: write to the team and read replies here (server/lib/supportInbox.js),
// plus your policy acceptance record (server/lib/legalRecord.js). No email
// address is asked for: replies come back to this page.

function auth(extra) {
  var t = '';
  try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  return Object.assign(t ? { Authorization: 'Bearer ' + t } : {}, extra || {});
}
function api(url, opts) {
  return fetch(url, Object.assign({ headers: auth({ 'Content-Type': 'application/json' }) }, opts || {}))
    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; }); });
}
var card = { background: 'var(--card)', border: '1px solid rgba(var(--ink-rgb),.12)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 10, color: 'var(--text)' };
var input = { width: '100%', boxSizing: 'border-box', minHeight: 44, padding: '10px 12px', borderRadius: 10, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'var(--bg)', color: 'var(--text)', fontSize: 16, fontFamily: 'inherit' };
var primary = { minHeight: 44, padding: '0 16px', borderRadius: 10, border: 'none', background: 'var(--gold)', color: '#1a1206', fontWeight: 700, fontSize: 15, cursor: 'pointer' };
var ghost = { minHeight: 40, padding: '0 12px', borderRadius: 10, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'transparent', color: 'var(--text)', fontSize: 14, cursor: 'pointer' };
var STATUS = { open: 'Waiting for the team', answered: 'Answered', closed: 'Closed' };
var when = function (ms) { return new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
var LEGAL = [['Terms', 'terms'], ['Privacy', 'privacy'], ['Refunds', 'refunds'], ['Community rules', 'guidelines'], ['Copyright', 'copyright']];

export default function SupportTab(props) {
  var toast = props.addToast || function () {};
  var signedIn = !!auth().Authorization;
  var [topics, setTopics] = useState([]);
  var [tickets, setTickets] = useState([]);
  var [legal, setLegal] = useState(null);
  var [open, setOpen] = useState(null);
  var [form, setForm] = useState({ topic: 'other', subject: '', body: '' });
  var [reply, setReply] = useState('');
  var [busy, setBusy] = useState(false);

  var load = function () {
    if (!signedIn) return;
    api('/api/support/tickets').then(function (j) { setTickets(j.tickets || []); }).catch(function () {});
    api('/api/legal/status').then(setLegal).catch(function () {});
  };
  useEffect(function () {
    fetch('/api/support/topics').then(function (r) { return r.json(); }).then(function (t) { if (Array.isArray(t)) setTopics(t); }).catch(function () {});
    load();
  }, []);

  var send = function () {
    setBusy(true);
    api('/api/support/tickets', { method: 'POST', body: JSON.stringify(Object.assign({ name: (function () { try { return localStorage.getItem('sw_username') || ''; } catch (e) { return ''; } })() }, form)) })
      .then(function () { toast('Sent. We reply here, usually within 2 business days.', 'success'); setForm({ topic: 'other', subject: '', body: '' }); load(); })
      .catch(function (e) { toast(e.message, 'error'); })
      .finally(function () { setBusy(false); });
  };
  // While a conversation is open, show the team's new replies without a reload (every 20 s).
  var openId = open ? open.id : null;
  useEffect(function () {
    if (!openId) return;
    var i = setInterval(function () {
      if (document.hidden) return;
      api('/api/support/tickets/' + openId).then(function (t) { setOpen(function (o) { return o && o.id === t.id && t.messages.length !== o.messages.length ? t : o; }); }).catch(function () {});
    }, 20000);
    return function () { clearInterval(i); };
  }, [openId]); // eslint-disable-line react-hooks/exhaustive-deps
  var openTicket = function (id) {
    api('/api/support/tickets/' + id).then(function (t) { setOpen(t); setReply(''); load(); }).catch(function (e) { toast(e.message, 'error'); });
  };
  var sendReply = function () {
    setBusy(true);
    api('/api/support/tickets/' + open.id + '/reply', { method: 'POST', body: JSON.stringify({ body: reply }) })
      .then(function () { openTicket(open.id); })
      .catch(function (e) { toast(e.message, 'error'); })
      .finally(function () { setBusy(false); });
  };
  var agree = function () {
    api('/api/legal/accept', { method: 'POST', body: JSON.stringify({ from: 'support' }) }).then(function (j) { setLegal(j); toast('Saved: you agreed to the current policies', 'success'); }).catch(function (e) { toast(e.message, 'error'); });
  };

  if (open) {
    return (
      <div data-testid="support-thread" style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 640 }}>
        <button type="button" onClick={function () { setOpen(null); }} style={Object.assign({}, ghost, { alignSelf: 'flex-start' })}>← All messages</button>
        <div style={card}>
          <div style={{ fontWeight: 800, fontSize: 17 }}>{open.subject}</div>
          <div style={{ fontSize: 13, color: 'var(--muted)' }}>{open.topicLabel} · {STATUS[open.status] || open.status}</div>
          {open.messages.map(function (m, i) {
            var team = m.author === 'team';
            return (
              <div key={i} data-testid={team ? 'support-msg-team' : 'support-msg-me'} style={{ alignSelf: team ? 'flex-start' : 'flex-end', maxWidth: '88%', background: team ? 'rgba(var(--gold-rgb),.12)' : 'rgba(var(--ink-rgb),.06)', borderRadius: 12, padding: '8px 12px' }}>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 2 }}>{team ? 'SeeWhy LIVE team' : 'You'} · {when(m.created_at)}</div>
                <div style={{ whiteSpace: 'pre-wrap', fontSize: 15 }}>{m.body}</div>
              </div>
            );
          })}
          <textarea data-testid="support-reply" value={reply} onChange={function (e) { setReply(e.target.value); }} maxLength={2000} rows={3} placeholder="Write a reply" style={Object.assign({}, input, { resize: 'vertical' })} />
          <button type="button" onClick={sendReply} disabled={busy || reply.trim().length < 2} style={Object.assign({}, primary, { opacity: busy || reply.trim().length < 2 ? 0.5 : 1 })}>Send reply</button>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="support" style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 640 }}>
      <div style={card}>
        <div style={{ fontWeight: 800, fontSize: 18 }}>Contact support</div>
        <div style={{ fontSize: 14, color: 'var(--muted)' }}>We answer on this page, usually within 2 business days. To report someone in a room, use Report on their name instead: it reaches us faster.</div>
        {!signedIn ? (
          <div style={{ fontSize: 14 }}>Sign in to send a message. Can't sign in? Email <a href="mailto:support@seewhylive.online">support@seewhylive.online</a>.</div>
        ) : (
          <>
            <label style={{ fontSize: 13, fontWeight: 600 }}>What is it about?
              <select data-testid="support-topic" value={form.topic} onChange={function (e) { setForm(Object.assign({}, form, { topic: e.target.value })); }} style={Object.assign({}, input, { marginTop: 4 })}>
                {topics.map(function (t) { return <option key={t.id} value={t.id}>{t.label}</option>; })}
              </select>
            </label>
            <label style={{ fontSize: 13, fontWeight: 600 }}>Subject
              <input data-testid="support-subject" value={form.subject} maxLength={120} onChange={function (e) { setForm(Object.assign({}, form, { subject: e.target.value })); }} placeholder="e.g. My tip didn't show" style={Object.assign({}, input, { marginTop: 4 })} />
            </label>
            <label style={{ fontSize: 13, fontWeight: 600 }}>Message
              <textarea data-testid="support-body" value={form.body} maxLength={2000} rows={5} onChange={function (e) { setForm(Object.assign({}, form, { body: e.target.value })); }} placeholder="What happened, and when? Please don't include passwords or card numbers." style={Object.assign({}, input, { marginTop: 4, resize: 'vertical' })} />
            </label>
            <button type="button" data-testid="support-send" onClick={send} disabled={busy} style={Object.assign({}, primary, { opacity: busy ? 0.5 : 1 })}>Send message</button>
          </>
        )}
      </div>

      {signedIn && tickets.length > 0 && (
        <div style={card}>
          <div style={{ fontWeight: 800, fontSize: 16 }}>Your messages</div>
          {tickets.map(function (t) {
            return (
              <button key={t.id} type="button" data-testid="support-ticket" onClick={function () { openTicket(t.id); }}
                style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 52, padding: '8px 10px', borderRadius: 10, border: '1px solid rgba(var(--ink-rgb),.12)', background: 'transparent', color: 'var(--text)', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit' }}>
                {t.unread && <span data-testid="support-unread" aria-label="New reply" style={{ width: 10, height: 10, borderRadius: 5, background: 'var(--gold)', flexShrink: 0 }} />}
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontWeight: 700, fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.subject}</span>
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>{t.unread ? 'New reply · ' : ''}{STATUS[t.status] || t.status} · {when(t.updated_at)}</span>
                </span>
                <span aria-hidden="true">›</span>
              </button>
            );
          })}
        </div>
      )}

      <div style={card} data-testid="legal-record">
        <div style={{ fontWeight: 800, fontSize: 16 }}>Policies</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {LEGAL.map(function (l) { return <a key={l[1]} href={'/legal.html#' + l[1]} target="_blank" rel="noopener" style={{ fontSize: 14 }}>{l[0]}</a>; })}
        </div>
        {signedIn && legal && (legal.acceptedCurrent ? (
          <div data-testid="legal-accepted" style={{ fontSize: 14 }}>✓ You agreed to the current policies (version {legal.current}) on {when(legal.history.filter(function (h) { return h.version === legal.current; })[0].acceptedAt)}.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 14 }}>The policies were updated on {legal.current}. {legal.history.length ? 'You last agreed to version ' + legal.history[0].version + '.' : "We don't have a record of you agreeing yet."}</div>
            <button type="button" data-testid="legal-agree" onClick={agree} style={Object.assign({}, ghost, { alignSelf: 'flex-start' })}>I have read and agree to the current policies</button>
          </div>
        ))}
      </div>
    </div>
  );
}
