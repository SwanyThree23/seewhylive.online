import React, { useEffect, useRef, useState } from 'react';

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

// One-tap starts for a reply; edit before sending. The owner can save their own (this device).
var QUICK = [
  'Thanks for writing in. We’re looking into this now and will reply here soon.',
  'This should be fixed now. Please refresh the page (or close and reopen the app) and try again.',
  'Could you tell us a bit more: which phone or browser you use, and what you tapped just before it happened?',
  'Payouts arrive 2–7 business days after they’re sent, depending on your bank.',
];
var MINE_KEY = 'sw_quick_replies';
function savedReplies() { try { var a = JSON.parse(localStorage.getItem(MINE_KEY) || '[]'); return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string'; }).slice(0, 10) : []; } catch (e) { return []; } }
var ping = function () { window.dispatchEvent(new Event('sw-admin-inbox')); };

function QuickReplies(props) {
  var [mine, setMine] = useState(savedReplies);
  var all = mine.concat(QUICK);
  var save = function () {
    var t = (props.text || '').trim();
    if (t.length < 2 || all.indexOf(t) !== -1) return;
    var next = [t].concat(mine).slice(0, 10);
    setMine(next); try { localStorage.setItem(MINE_KEY, JSON.stringify(next)); } catch (e) {}
    props.toast('Saved as a quick reply', 'success');
  };
  var drop = function (t) { var next = mine.filter(function (x) { return x !== t; }); setMine(next); try { localStorage.setItem(MINE_KEY, JSON.stringify(next)); } catch (e) {} };
  return (
    <div data-testid="quick-replies" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {all.map(function (t, i) {
        var own = i < mine.length;
        return (
          <span key={i} style={{ display: 'inline-flex', alignItems: 'center', maxWidth: '100%' }}>
            <button type="button" data-testid="quick-reply" title={t} onClick={function () { props.onPick(t); }}
              style={Object.assign({}, btn, { minHeight: 32, fontSize: 12, fontWeight: 500, maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', borderRadius: 999 }, own ? { borderStyle: 'dashed' } : {})}>{t}</button>
            {own && <button type="button" aria-label="Remove this quick reply" onClick={function () { drop(t); }} style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', minWidth: 28, minHeight: 32 }}>✕</button>}
          </span>
        );
      })}
      {(props.text || '').trim().length >= 2 && all.indexOf((props.text || '').trim()) === -1 && (
        <button type="button" data-testid="quick-reply-save" onClick={save} style={Object.assign({}, btn, { minHeight: 32, fontSize: 12, borderRadius: 999 })}>＋ Save mine as a quick reply</button>
      )}
    </div>
  );
}

export default function AdminSupportCard(props) {
  var toast = props.addToast || function () {};
  var [status, setStatus] = useState('open');
  var [data, setData] = useState({ tickets: [], counts: {} });
  var [open, setOpen] = useState(null);
  var threadRef = useRef(null);
  var openId = open ? open.id : null;
  var nMsgs = open ? open.messages.length : 0;
  // Newest at the bottom; scroll there when the thread grows.
  useEffect(function () { var el = threadRef.current; if (el) el.scrollTop = el.scrollHeight; }, [openId, nMsgs]);
  // While a conversation is open, pick up their new replies every 20 s.
  useEffect(function () {
    if (!openId) return;
    var i = setInterval(function () {
      if (document.hidden) return;
      api('/api/admin/support/' + openId).then(function (t) { setOpen(function (o) { return o && o.id === t.id && t.messages.length !== o.messages.length ? t : o; }); }).catch(function () {});
    }, 20000);
    return function () { clearInterval(i); };
  }, [openId]);
  var [text, setText] = useState('');
  var [err, setErr] = useState('');
  var [inline, setInline] = useState(null); // ticket id being answered from the list
  var [inlineText, setInlineText] = useState('');
  var rootRef = useRef(null);
  // Opened from the footer's "📮 Inbox": scroll here.
  useEffect(function () {
    var go = function () {
      var f = null; try { f = sessionStorage.getItem('sw_admin_focus'); sessionStorage.removeItem('sw_admin_focus'); } catch (e) {}
      if (f === 'support' && rootRef.current) setTimeout(function () { rootRef.current && rootRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 150);
    };
    go(); window.addEventListener('sw-admin-focus', go);
    return function () { window.removeEventListener('sw-admin-focus', go); };
  }, []);
  var load = function (st) { api('/api/admin/support?status=' + (st || status)).then(function (j) { setData(j); setErr(''); }).catch(function (e) { setErr(e.message); }); };
  useEffect(function () { load(status); }, [status]);
  var view = function (id) { api('/api/admin/support/' + id).then(function (t) { setOpen(t); setText(''); setInline(null); ping(); }).catch(function (e) { toast(e.message, 'error'); }); };
  var answer = function (close) {
    api('/api/admin/support/' + open.id + '/reply', { method: 'POST', body: JSON.stringify({ body: text, close: close }) })
      // Stay in the conversation: the reply shows at the bottom (closing goes back to the list).
      .then(function (j) { toast(close ? 'Closed' : 'Reply sent', 'success'); setText(''); if (close || !j.ticket) setOpen(null); else setOpen(j.ticket); load(); ping(); })
      .catch(function (e) { toast(e.message, 'error'); });
  };
  // Reply straight from the list, without opening the whole conversation.
  var answerInline = function (id, close) {
    api('/api/admin/support/' + id + '/reply', { method: 'POST', body: JSON.stringify({ body: inlineText, close: close }) })
      .then(function () { toast(close ? 'Sent and closed' : 'Reply sent', 'success'); setInline(null); setInlineText(''); load(); ping(); })
      .catch(function (e) { toast(e.message, 'error'); });
  };
  var c = data.counts || {};
  return (
    <div ref={rootRef} style={card} data-testid="admin-support">
      <div style={{ fontWeight: 800, fontSize: 16 }}>📮 Support inbox {c.open ? '(' + c.open + ' waiting)' : ''}{(data.tickets || []).some(function (t) { return t.unread; }) ? <span style={{ marginLeft: 6, fontSize: 12, color: '#FF1A3C' }}>● new</span> : null}</div>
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
            var on = inline === t.id;
            return (
              <div key={t.id} data-testid="admin-support-row" style={{ border: '1px solid rgba(var(--gold-rgb),' + (t.unread ? '.6' : '.25') + ')', borderRadius: 10, padding: 10, display: 'flex', flexDirection: 'column', gap: 6, background: t.unread ? 'rgba(var(--gold-rgb),.06)' : 'transparent' }}>
                <button type="button" data-testid="admin-support-ticket" onClick={function () { view(t.id); }} style={{ textAlign: 'left', background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--text)', fontFamily: 'inherit' }}>
                  <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>{t.unread && <span data-testid="admin-support-new" aria-label="New" style={{ width: 8, height: 8, borderRadius: 99, background: '#FF1A3C', flexShrink: 0 }} />}{t.subject}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>{t.user_name || 'Someone'} · {t.topicLabel} · {when(t.updated_at)}</div>
                  {t.last && <div data-testid="admin-support-last" style={{ fontSize: 13, marginTop: 4, color: t.last.author === 'team' ? 'var(--muted)' : 'var(--text)' }}>{t.last.author === 'team' ? 'You: ' : ''}{t.last.body}</div>}
                </button>
                {!on && <button type="button" data-testid="admin-support-quick" onClick={function () { setInline(t.id); setInlineText(''); }} style={Object.assign({}, btn, { alignSelf: 'flex-start', minHeight: 36 })}>↩ Reply</button>}
                {on && (
                  <>
                    <QuickReplies text={inlineText} toast={toast} onPick={function (q) { setInlineText(q); }} />
                    <textarea data-testid="admin-support-inline" autoFocus value={inlineText} onChange={function (e) { setInlineText(e.target.value); }} rows={3} maxLength={2000} placeholder="Your reply (they see it on their Support page)"
                      style={{ width: '100%', boxSizing: 'border-box', padding: 10, borderRadius: 10, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'var(--bg)', color: 'var(--text)', fontSize: 16, fontFamily: 'inherit' }} />
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button type="button" data-testid="admin-support-inline-send" onClick={function () { answerInline(t.id, false); }} disabled={inlineText.trim().length < 2} style={btn}>Send reply</button>
                      <button type="button" data-testid="admin-support-inline-close" onClick={function () { answerInline(t.id, true); }} disabled={inlineText.trim().length < 2} style={btn}>Send and close</button>
                      <button type="button" onClick={function () { setInline(null); }} style={Object.assign({}, btn, { border: 'none' })}>Cancel</button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </>
      )}
      {open && (
        <>
          <button type="button" onClick={function () { setOpen(null); }} style={Object.assign({}, btn, { alignSelf: 'flex-start' })}>← Back</button>
          <div style={{ fontWeight: 700 }}>{open.subject}</div>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>{open.userName || 'Someone'} · {open.topicLabel}</div>
          <div ref={threadRef} data-testid="admin-thread" style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 420, overflowY: 'auto', padding: '2px 0' }}>
          {open.messages.map(function (m, i) {
var team = m.author === 'team';
            return <div key={i} data-testid="admin-thread-msg" data-author={m.author} style={{ alignSelf: team ? 'flex-end' : 'flex-start', maxWidth: '88%', background: team ? 'rgba(var(--gold-rgb),.14)' : 'rgba(var(--ink-rgb),.06)', borderRadius: team ? '14px 14px 4px 14px' : '14px 14px 14px 4px', padding: '8px 10px', whiteSpace: 'pre-wrap', fontSize: 14, lineHeight: 1.45, overflowWrap: 'anywhere' }}>
              <div style={{ fontSize: 11, color: 'var(--muted)' }}>{team ? 'Team' + (m.by ? ' · @' + m.by : '') : (open.userName || 'Them')} · {when(m.created_at)}</div>{m.body}</div>;
          })}
          </div>
          <QuickReplies text={text} toast={toast} onPick={function (q) { setText(q); }} />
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
