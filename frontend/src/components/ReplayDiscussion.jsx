import React, { useEffect, useState } from 'react';

// The discussion under a replay: comments that can point at a moment
// (tap the time to jump there), one level of replies, creator pins.
// API: /api/replays/:vodId/thread (server/routes/replayThread.js).

var FONT = "'Barlow Condensed',sans-serif";
var MONO = "'DM Mono',monospace";
var INK = 'var(--text)';
var MUTED = 'var(--muted)';
var LINE = '1px solid rgba(var(--ink-rgb),.1)';

var ERRORS = {
  slow_down: 'Give it a few seconds before posting again.',
  hourly_limit: 'You have posted a lot this hour. Try again later.',
  empty: 'Write something first.',
  pin_limit: 'Up to 3 comments can be pinned. Unpin one first.',
  'sign in to join the discussion': 'Sign in to join the discussion.',
};

export function clock(sec) {
  var s = Math.max(0, Math.floor(sec || 0));
  var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  var mm = h ? (m < 10 ? '0' : '') + m : String(m);
  return (h ? h + ':' : '') + mm + ':' + (r < 10 ? '0' : '') + r;
}

function ago(ms) {
  var d = Math.max(0, Date.now() - ms) / 1000;
  if (d < 60) return 'just now';
  if (d < 3600) return Math.floor(d / 60) + 'm';
  if (d < 86400) return Math.floor(d / 3600) + 'h';
  return Math.floor(d / 86400) + 'd';
}

function token() { try { return localStorage.getItem('sw_token') || ''; } catch (e) { return ''; } }

function call(method, path, body) {
  var t = token();
  var h = { 'Content-Type': 'application/json' };
  if (t) h.Authorization = 'Bearer ' + t;
  return fetch('/api/replays/' + path, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined }).then(function(r) {
    return r.json().catch(function() { return {}; }).then(function(j) {
      if (!r.ok) throw new Error(ERRORS[j.error] || (r.status === 404 ? 'This replay has no discussion.' : 'Something went wrong. Try again.'));
      return j;
    });
  });
}

export default function ReplayDiscussion(props) {
  var vodId = props.vodId;
  var [data, setData] = useState(null);
  var [sort, setSort] = useState('moment');
  var [text, setText] = useState('');
  var [atOn, setAtOn] = useState(true);
  var [replyTo, setReplyTo] = useState(null);
  var [replyText, setReplyText] = useState('');
  var [busy, setBusy] = useState(false);
  var [err, setErr] = useState('');
  var signedIn = !!token();

  var load = function() {
    return call('GET', vodId + '/thread?sort=' + sort).then(setData).catch(function(e) { setErr(e.message); });
  };

  useEffect(function() {
    if (!vodId) return;
    load();
    var t = setInterval(load, 20000);
    return function() { clearInterval(t); };
  }, [vodId, sort]);

  var post = function(body, parentId, atSec) {
    setBusy(true); setErr('');
    return call('POST', vodId + '/thread', { body: body, parentId: parentId || undefined, atSec: atSec })
      .then(function() { return load(); })
      .then(function() { return true; })
      .catch(function(e) { setErr(e.message); return false; })
      .finally(function() { setBusy(false); });
  };

  var submit = function(e) {
    e.preventDefault();
    if (!text.trim()) return;
    post(text, null, atOn ? Math.floor(props.cur || 0) : null).then(function(ok) { if (ok) setText(''); });
  };

  var submitReply = function(e) {
    e.preventDefault();
    if (!replyText.trim()) return;
    post(replyText, replyTo).then(function(ok) { if (ok) { setReplyText(''); setReplyTo(null); } });
  };

  var act = function(method, path, body) {
    setErr('');
    call(method, vodId + '/thread/' + path, body).then(load).catch(function(e) { setErr(e.message); });
  };

  var comments = (data && data.comments) || [];
  var me = data && data.me;
  var isCreator = !!(data && data.isCreator);

  var small = { background: 'none', border: 'none', padding: '6px 4px', minHeight: 32, cursor: 'pointer', fontFamily: MONO, fontSize: 11, color: MUTED, letterSpacing: .5 };

  var renderComment = function(c, isReply) {
    var mine = me && c.userId === me;
    return (
      <li key={c.id} data-testid={isReply ? 'thread-reply' : 'thread-comment'} style={{ listStyle: 'none', padding: isReply ? '8px 0 0 14px' : '10px 0', borderTop: isReply ? 'none' : LINE, borderLeft: isReply ? '2px solid rgba(var(--gold-rgb),.3)' : 'none', marginLeft: isReply ? 4 : 0 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontFamily: FONT, fontSize: 15, fontWeight: 700, color: INK }}>{c.username}</span>
          {c.pinned && <span style={{ fontFamily: MONO, fontSize: 10, color: 'var(--gold-ink)', letterSpacing: 1 }}>📌 PINNED</span>}
          {c.atSec != null && (
            <button data-testid="thread-moment" onClick={function() { if (props.onSeek) props.onSeek(c.atSec); }} aria-label={'Jump to ' + clock(c.atSec)}
              style={{ fontFamily: MONO, fontSize: 12, fontWeight: 700, color: 'var(--gold-ink)', background: 'rgba(var(--gold-rgb),.12)', border: 'none', borderRadius: 999, padding: '2px 9px', cursor: 'pointer' }}>
              ▶ {clock(c.atSec)}
            </button>
          )}
          <span style={{ fontFamily: MONO, fontSize: 10, color: MUTED }}>{ago(c.createdAt)}</span>
        </div>
        <div style={{ fontFamily: FONT, fontSize: 16, color: INK, lineHeight: 1.35, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', marginTop: 2 }}>{c.body}</div>
        <div style={{ display: 'flex', gap: 4 }}>
          {!isReply && signedIn && <button style={small} onClick={function() { setReplyTo(replyTo === c.id ? null : c.id); setReplyText(''); }}>REPLY</button>}
          {!isReply && isCreator && <button style={small} data-testid="thread-pin" onClick={function() { act('POST', c.id + '/pin', { pinned: !c.pinned }); }}>{c.pinned ? 'UNPIN' : 'PIN'}</button>}
          {(mine || isCreator) && <button style={small} onClick={function() { if (window.confirm('Delete this comment' + (isReply ? '?' : ' and its replies?'))) act('DELETE', c.id); }}>DELETE</button>}
        </div>
        {!isReply && replyTo === c.id && (
          <form onSubmit={submitReply} style={{ display: 'flex', gap: 6, margin: '4px 0 2px 18px' }}>
            <input aria-label={'Reply to ' + c.username} value={replyText} maxLength={500} autoFocus onChange={function(e) { setReplyText(e.target.value); }} placeholder={'Reply to ' + c.username}
              style={{ flex: 1, minWidth: 0, minHeight: 38, borderRadius: 10, border: LINE, background: 'rgba(var(--ink-rgb),.04)', color: INK, fontFamily: FONT, fontSize: 15, padding: '0 10px' }} />
            <button type="submit" disabled={busy} style={{ minHeight: 38, padding: '0 14px', borderRadius: 10, border: 'none', background: 'var(--gold)', color: 'var(--on-gold)', fontFamily: FONT, fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>Reply</button>
          </form>
        )}
        {!isReply && c.replies && c.replies.length > 0 && (
          <ul style={{ margin: 0, padding: 0 }}>{c.replies.map(function(r) { return renderComment(r, true); })}</ul>
        )}
      </li>
    );
  };

  return (
    <section data-testid="replay-discussion" aria-labelledby="replay-discussion-h" style={{ marginTop: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <h3 id="replay-discussion-h" style={{ margin: 0, fontFamily: FONT, fontSize: 20, color: INK }}>
          Discussion{data ? ' · ' + data.count : ''}
        </h3>
        <div role="group" aria-label="Sort comments" style={{ display: 'inline-flex', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 999, overflow: 'hidden' }}>
          {[['moment', 'By moment'], ['new', 'Newest']].map(function(o) {
            var on = sort === o[0];
            return <button key={o[0]} aria-pressed={on} onClick={function() { setSort(o[0]); }}
              style={{ border: 'none', background: on ? 'var(--gold)' : 'transparent', color: on ? 'var(--on-gold)' : INK, fontFamily: MONO, fontSize: 11, fontWeight: 700, padding: '0 12px', minHeight: 32, cursor: 'pointer' }}>{o[1]}</button>;
          })}
        </div>
      </div>

      {signedIn ? (
        <form onSubmit={submit} style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <textarea data-testid="thread-input" aria-label="Add to the discussion" value={text} maxLength={500} rows={2}
            onChange={function(e) { setText(e.target.value); }} placeholder="What did you think of this moment?"
            style={{ width: '100%', boxSizing: 'border-box', borderRadius: 12, border: LINE, background: 'rgba(var(--ink-rgb),.04)', color: INK, fontFamily: FONT, fontSize: 16, padding: 10, resize: 'vertical' }} />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: MONO, fontSize: 12, color: MUTED, minHeight: 32 }}>
              <input type="checkbox" checked={atOn} onChange={function(e) { setAtOn(e.target.checked); }} />
              at {clock(props.cur || 0)}
            </label>
            <button type="submit" data-testid="thread-post" disabled={busy || !text.trim()}
              style={{ minHeight: 40, padding: '0 18px', borderRadius: 12, border: 'none', background: 'var(--gold)', color: 'var(--on-gold)', fontFamily: FONT, fontWeight: 700, fontSize: 15, cursor: busy || !text.trim() ? 'default' : 'pointer', opacity: busy || !text.trim() ? .6 : 1 }}>Post</button>
          </div>
        </form>
      ) : (
        <div style={{ marginTop: 8, fontFamily: FONT, fontSize: 15, color: MUTED }}>Sign in to join the discussion.</div>
      )}

      {err && <div role="alert" style={{ marginTop: 6, fontFamily: FONT, fontSize: 14, color: 'var(--red, #c0392b)' }}>{err}</div>}

      {data && !comments.length && (
        <div style={{ marginTop: 10, fontFamily: FONT, fontSize: 15, color: MUTED }}>No comments yet. Start the conversation about this stream.</div>
      )}
      <ul style={{ margin: '8px 0 0', padding: 0 }}>{comments.map(function(c) { return renderComment(c, false); })}</ul>
    </section>
  );
}
