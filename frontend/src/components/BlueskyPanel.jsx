import React, { useEffect, useState } from 'react';

// Bluesky: link with an app password, post with a link back to the room, and
// optionally post automatically when going live. The app password is sent
// once to the server (stored encrypted there) and never shown again.

var FONT = "Inter,'DM Sans',system-ui,sans-serif";
var MAX = 300;

function api(path, opts) {
  var token = localStorage.getItem('sw_token') || '';
  var o = Object.assign({ headers: {} }, opts || {});
  o.headers = Object.assign({ 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, o.headers);
  return fetch('/api/bluesky' + path, o).then(function(r) {
    return r.json().catch(function() { return {}; }).then(function(d) {
      if (!r.ok) throw new Error(d.error || 'Something went wrong. Try again.');
      return d;
    });
  });
}

function count(s) {
  try { return Array.from(new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(s)).length; } catch (e) { return Array.from(s).length; }
}

var box = { background: 'var(--card)', border: '1px solid rgba(var(--ink-rgb),.1)', borderRadius: 14, padding: 14, display: 'flex', flexDirection: 'column', gap: 10, fontFamily: FONT, color: 'var(--text)' };
var input = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10, border: '1px solid rgba(var(--ink-rgb),.18)', background: 'var(--surf)', color: 'var(--text)', fontFamily: FONT, fontSize: 14 };
var label = { fontSize: 12, fontWeight: 600, color: 'var(--muted)', display: 'block', marginBottom: 4 };
var primary = { minHeight: 44, padding: '0 16px', borderRadius: 10, border: 'none', background: 'var(--gold)', color: 'var(--on-gold)', fontFamily: FONT, fontWeight: 700, fontSize: 14, cursor: 'pointer' };
var quiet = { minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid rgba(var(--ink-rgb),.18)', background: 'transparent', color: 'var(--text)', fontFamily: FONT, fontWeight: 600, fontSize: 13, cursor: 'pointer' };

export default function BlueskyPanel(props) {
  var roomId = props.roomId;
  var isLive = props.isLive;
  var toast = props.addToast || function() {};
  var [st, setSt] = useState(null);           // null = loading
  var [err, setErr] = useState('');
  var [busy, setBusy] = useState(false);
  var [handle, setHandle] = useState('');
  var [pw, setPw] = useState('');
  var [text, setText] = useState('');
  var [lastUrl, setLastUrl] = useState('');

  useEffect(function() {
    api('').then(setSt).catch(function(e) { setSt({ linked: false }); if (!/Sign in/.test(e.message)) setErr(e.message); });
  }, []);

  var link = roomId ? window.location.origin + '/?room=' + encodeURIComponent(roomId) : '';
  var room = MAX - (link ? count('\n' + link) : 0);
  var used = count(text);

  function run(p) {
    setBusy(true); setErr('');
    return p.then(function(d) { setBusy(false); return d; }, function(e) { setBusy(false); setErr(e.message); throw e; });
  }

  function doLink(e) {
    e.preventDefault();
    run(api('/link', { method: 'POST', body: JSON.stringify({ handle: handle, appPassword: pw }) }))
      .then(function(d) { setSt(d); setPw(''); toast('Bluesky linked as @' + d.handle, 'success'); }, function() {});
  }

  function doPost() {
    run(api('/post', { method: 'POST', body: JSON.stringify({ text: text, url: link, title: props.title || '' }) }))
      .then(function(d) { setText(''); setLastUrl(d.url || ''); toast('Posted to Bluesky', 'success'); }, function() {});
  }

  function toggleAuto() {
    run(api('/settings', { method: 'PATCH', body: JSON.stringify({ autoPost: !st.autoPost }) })).then(setSt, function() {});
  }

  function unlink() {
    run(api('/link', { method: 'DELETE' })).then(function(d) { setSt(d); setLastUrl(''); }, function() {});
  }

  if (st === null) return null;

  return (
    <section aria-labelledby="bsky-h" data-testid="bluesky-panel" style={box}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <h3 id="bsky-h" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Bluesky</h3>
        {st.linked && <span style={{ fontSize: 13, color: 'var(--muted)' }}>@{st.handle}</span>}
      </div>

      {!st.linked && (
        <form onSubmit={doLink} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)', lineHeight: 1.5 }}>
            Post to Bluesky from here, and let your followers know when you go live. Use an <strong>app password</strong>,
            not your account password: in Bluesky, open Settings → Privacy and security → App passwords → Add.
          </p>
          <div>
            <label htmlFor="bsky-handle" style={label}>Bluesky handle</label>
            <input id="bsky-handle" value={handle} onChange={function(e) { setHandle(e.target.value); }} placeholder="name.bsky.social"
              autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" style={input} />
          </div>
          <div>
            <label htmlFor="bsky-pw" style={label}>App password</label>
            <input id="bsky-pw" type="password" value={pw} onChange={function(e) { setPw(e.target.value); }} placeholder="xxxx-xxxx-xxxx-xxxx"
              autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" style={input} />
          </div>
          <div><button type="submit" disabled={busy || !handle || !pw} style={Object.assign({}, primary, { opacity: busy || !handle || !pw ? 0.6 : 1 })}>{busy ? 'Linking…' : 'Link Bluesky'}</button></div>
        </form>
      )}

      {st.linked && st.needsRelink && (
        <div role="alert" style={{ fontSize: 13, color: '#D97706' }}>Bluesky stopped accepting the app password. Unlink, then link again with a new one.</div>
      )}

      {st.linked && (
        <>
          <div>
            <label htmlFor="bsky-text" style={label}>Post</label>
            <textarea id="bsky-text" rows={3} value={text} onChange={function(e) { setText(e.target.value); }}
              placeholder={isLive ? 'I’m live now, come hang out!' : 'What’s coming up?'} style={Object.assign({}, input, { resize: 'vertical', lineHeight: 1.45 })} />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: used > room ? '#D97706' : 'var(--muted)', marginTop: 4 }}>
              <span>{link ? 'A link card to your room is added.' : 'Open a room to add a link to it.'}</span>
              <span aria-live="polite">{used > room ? 'Trimmed to fit: ' : ''}{Math.min(used, room)}/{room}</span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" onClick={doPost} disabled={busy || (!text.trim() && !link)} style={Object.assign({}, primary, { opacity: busy || (!text.trim() && !link) ? 0.6 : 1 })}>{busy ? 'Posting…' : 'Post to Bluesky'}</button>
            {lastUrl && <a href={lastUrl} target="_blank" rel="noopener noreferrer" style={Object.assign({}, quiet, { display: 'inline-flex', alignItems: 'center', textDecoration: 'none' })}>View post</a>}
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, minHeight: 44, cursor: 'pointer' }}>
            <input type="checkbox" checked={!!st.autoPost} onChange={toggleAuto} disabled={busy} style={{ width: 20, height: 20 }} />
            Post automatically when I go live
          </label>
          <div><button type="button" onClick={unlink} disabled={busy} style={quiet}>Unlink Bluesky</button></div>
        </>
      )}

      {err && <div role="alert" style={{ fontSize: 13, color: '#D97706' }}>{err}</div>}
    </section>
  );
}
