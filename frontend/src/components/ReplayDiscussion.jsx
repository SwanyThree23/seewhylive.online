import React, { useEffect, useRef, useState } from 'react';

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

// Every comment and reply id in a thread payload.
export function threadIds(comments) {
  var out = [];
  (comments || []).forEach(function(c) {
    out.push(c.id);
    (c.replies || []).forEach(function(r) { out.push(r.id); });
  });
  return out;
}

// "> name: excerpt" quote line put in front of a reply.
export function quoteLine(c) {
  var t = String((c && c.body) || '').split('\n').filter(function(l) { return l.indexOf('> ') !== 0; }).join(' ').replace(/\s+/g, ' ').trim();
  if (t.length > 120) t = t.slice(0, 119).replace(/\s+\S*$/, '') + '…';
  return '> ' + ((c && c.username) || 'someone') + ': ' + t + '\n';
}

// Body text with leading "> " lines drawn as a quote.
function Body(props) {
  var lines = String(props.text || '').split('\n');
  var quote = [], rest = [];
  var i = 0;
  while (i < lines.length && lines[i].indexOf('> ') === 0) { quote.push(lines[i].slice(2)); i++; }
  rest = lines.slice(i);
  return (
    <div style={{ marginTop: 2 }}>
      {quote.length > 0 && (
        <div data-testid="thread-quote" style={{ borderLeft: '2px solid rgba(var(--gold-rgb),.5)', padding: '1px 0 1px 8px', margin: '2px 0 4px', fontFamily: FONT, fontSize: 14, color: MUTED, lineHeight: 1.3, overflowWrap: 'anywhere' }}>
          {quote.join(' ')}
        </div>
      )}
      <div style={{ fontFamily: FONT, fontSize: 16, color: INK, lineHeight: 1.35, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{rest.join('\n')}</div>
    </div>
  );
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
  // "New replies" pill: ids seen so far; new ones from others while the
  // discussion is off screen raise the pill instead of shifting the page.
  var seenRef = useRef(null);
  var sectionRef = useRef(null);
  var [fresh, setFresh] = useState([]);
  var [flash, setFlash] = useState({});
  var mineRef = useRef(false); // my own post: don't announce it back to me

  var offScreen = function() {
    var el = sectionRef.current;
    if (!el || typeof window === 'undefined') return false;
    var r = el.getBoundingClientRect();
    return r.top > window.innerHeight - 80 || r.bottom < 80;
  };

  var load = function() {
    return call('GET', vodId + '/thread?sort=' + sort).then(function(d) {
      var ids = threadIds(d && d.comments);
      var seen = seenRef.current;
      if (seen && !mineRef.current) {
        var added = ids.filter(function(id) { return !seen[id]; });
        if (added.length) {
          if (offScreen()) setFresh(function(f) { return f.concat(added.filter(function(id) { return f.indexOf(id) < 0; })); });
          else markFlash(added);
        }
      }
      mineRef.current = false;
      var next = {};
      ids.forEach(function(id) { next[id] = 1; });
      seenRef.current = next;
      setData(d);
    }).catch(function(e) { setErr(e.message); });
  };

  function markFlash(ids) {
    var m = {};
    ids.forEach(function(id) { m[id] = 1; });
    setFlash(m);
    setTimeout(function() { setFlash({}); }, 4000);
  }

  var showFresh = function() {
    var ids = fresh;
    setFresh([]);
    markFlash(ids);
    setTimeout(function() {
      var el = document.querySelector('[data-cid="' + ids[0] + '"]') || sectionRef.current;
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 30);
  };

  // Scrolling the discussion into view clears the pill.
  useEffect(function() {
    if (!fresh.length) return undefined;
    var onScroll = function() { if (!offScreen()) showFreshQuiet(); };
    var showFreshQuiet = function() { markFlash(fresh); setFresh([]); };
    window.addEventListener('scroll', onScroll, { passive: true });
    return function() { window.removeEventListener('scroll', onScroll); };
  }, [fresh]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(function() {
    if (!vodId) return;
    seenRef.current = null; // a new sort/replay starts fresh
    load();
    var t = setInterval(load, 20000);
    return function() { clearInterval(t); };
  }, [vodId, sort]);

  var post = function(body, parentId, atSec) {
    setBusy(true); setErr('');
    mineRef.current = true;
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
    // A quote line alone isn't a reply.
    if (!replyText.split('\n').filter(function(l) { return l.indexOf('> ') !== 0; }).join('').trim()) return;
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

  var renderComment = function(c, isReply, parentId) {
    var mine = me && c.userId === me;
    return (
      <li key={c.id} data-cid={c.id} data-testid={isReply ? 'thread-reply' : 'thread-comment'} style={{ listStyle: 'none', transition: 'background .6s', background: flash[c.id] ? 'rgba(var(--gold-rgb),.14)' : 'transparent', borderRadius: flash[c.id] ? 8 : 0, padding: isReply ? '8px 0 0 14px' : '10px 0', borderTop: isReply ? 'none' : LINE, borderLeft: isReply ? '2px solid rgba(var(--gold-rgb),.3)' : 'none', marginLeft: isReply ? 4 : 0 }}>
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
        <Body text={c.body} />
        <div style={{ display: 'flex', gap: 4 }}>
          {!isReply && signedIn && <button style={small} onClick={function() { setReplyTo(replyTo === c.id ? null : c.id); setReplyText(''); }}>REPLY</button>}
          {signedIn && (
            <button style={small} data-testid="thread-quote-btn" aria-label={'Quote ' + c.username}
              onClick={function() { setReplyTo(isReply ? parentId : c.id); setReplyText(quoteLine(c)); }}>QUOTE</button>
          )}
          {!isReply && isCreator && <button style={small} data-testid="thread-pin" onClick={function() { act('POST', c.id + '/pin', { pinned: !c.pinned }); }}>{c.pinned ? 'UNPIN' : 'PIN'}</button>}
          {(mine || isCreator) && <button style={small} onClick={function() { if (window.confirm('Delete this comment' + (isReply ? '?' : ' and its replies?'))) act('DELETE', c.id); }}>DELETE</button>}
        </div>
        {!isReply && replyTo === c.id && (
          <form onSubmit={submitReply} style={{ display: 'flex', gap: 6, margin: '4px 0 2px 18px' }}>
            <textarea data-testid="thread-reply-input" aria-label={'Reply to ' + c.username} value={replyText} maxLength={500} autoFocus rows={replyText.indexOf('> ') === 0 ? 2 : 1}
              onChange={function(e) { setReplyText(e.target.value); }} placeholder={'Reply to ' + c.username}
              onFocus={function(e) { var v = e.target.value; e.target.setSelectionRange(v.length, v.length); }}
              onKeyDown={function(e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitReply(e); } }}
              style={{ flex: 1, minWidth: 0, minHeight: 38, borderRadius: 10, border: LINE, background: 'rgba(var(--ink-rgb),.04)', color: INK, fontFamily: FONT, fontSize: 15, padding: '8px 10px', resize: 'vertical' }} />
            <button type="submit" disabled={busy} style={{ minHeight: 38, padding: '0 14px', borderRadius: 10, border: 'none', background: 'var(--gold)', color: 'var(--on-gold)', fontFamily: FONT, fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>Reply</button>
          </form>
        )}
        {!isReply && c.replies && c.replies.length > 0 && (
          <ul style={{ margin: 0, padding: 0 }}>{c.replies.map(function(r) { return renderComment(r, true, c.id); })}</ul>
        )}
      </li>
    );
  };

  return (
    <section ref={sectionRef} data-testid="replay-discussion" aria-labelledby="replay-discussion-h" style={{ marginTop: 18 }}>
      {fresh.length > 0 && (
        <button type="button" data-testid="thread-new-pill" onClick={showFresh} aria-live="polite"
          style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 84px)', zIndex: 900, minHeight: 40, padding: '0 16px', borderRadius: 20, border: 'none', background: 'var(--gold)', color: 'var(--on-gold)', fontFamily: FONT, fontWeight: 700, fontSize: 15, boxShadow: '0 6px 18px rgba(0,0,0,.25)', cursor: 'pointer' }}>
          💬 {fresh.length} new {fresh.length === 1 ? 'reply' : 'replies'} {sectionRef.current && sectionRef.current.getBoundingClientRect().top > 0 ? '↓' : '↑'}
        </button>
      )}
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
