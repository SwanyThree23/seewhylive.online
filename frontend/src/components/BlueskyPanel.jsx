import React, { useEffect, useRef, useState } from 'react';
import { shrinkToJpeg } from '../socialImage.js';
import { ensureMotion, shake } from '../motion.js';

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
  var [image, setImage] = useState(null);      // { dataUrl, bytes }
  var [alt, setAlt] = useState('');
  var [later, setLater] = useState(false);
  var [when, setWhen] = useState('');
  var [queue, setQueue] = useState([]);
  var [posts, setPosts] = useState(null);
  var fileRef = useRef(null);
  var textRef = useRef(null);
  var postBtnRef = useRef(null);
  var [done, setDone] = useState('');          // short "posted / scheduled" confirmation
  useEffect(ensureMotion, []);
  function confirmDone(msg) { setDone(msg); setTimeout(function() { setDone(''); }, 2600); }

  function loadLists() {
    api('/scheduled').then(function(d) { setQueue(d.scheduled || []); }, function() {});
    api('/posts').then(function(d) { setPosts(d.posts || []); }, function() { setPosts([]); });
  }
  useEffect(function() { if (st && st.linked) loadLists(); }, [st && st.linked]); // eslint-disable-line react-hooks/exhaustive-deps

  function pickImage(e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setErr('');
    shrinkToJpeg(f).then(function(r) { setImage(r); }, function(x) { setErr(x.message); });
  }

  useEffect(function() {
    api('').then(setSt).catch(function(e) { setSt({ linked: false }); if (!/Sign in/.test(e.message)) setErr(e.message); });
  }, []);

  var link = roomId ? window.location.origin + '/?room=' + encodeURIComponent(roomId) : '';
  var room = MAX - (link ? count('\n' + link) : 0);
  var used = count(text);
  // Shake once when the post goes past what fits.
  var wasOver = useRef(false);
  useEffect(function() {
    var over = used > room;
    if (over && !wasOver.current) shake(textRef.current);
    wasOver.current = over;
  }, [used, room]);

  function run(p) {
    setBusy(true); setErr('');
    return p.then(function(d) { setBusy(false); return d; }, function(e) { setBusy(false); setErr(e.message); throw e; });
  }

  function doLink(e) {
    e.preventDefault();
    run(api('/link', { method: 'POST', body: JSON.stringify({ handle: handle, appPassword: pw }) }))
      .then(function(d) { setSt(d); setPw(''); toast('Bluesky linked as @' + d.handle, 'success'); }, function() {});
  }

  function body() {
    return { text: text, url: link, title: props.title || '', image: image ? image.dataUrl : null, alt: alt };
  }
  function clearDraft() { setText(''); setImage(null); setAlt(''); }

  function doPost() {
    if (later) {
      var at = Date.parse(when);
      run(api('/schedule', { method: 'POST', body: JSON.stringify(Object.assign(body(), { runAt: at })) }))
        .then(function() { clearDraft(); setLater(false); setWhen(''); confirmDone('Scheduled'); toast('Scheduled for ' + new Date(at).toLocaleString(), 'success'); loadLists(); },
          function(e) { if (/waiting|minute|30 days/.test(e.message)) shake(postBtnRef.current); });
      return;
    }
    run(api('/post', { method: 'POST', body: JSON.stringify(body()) }))
      .then(function(d) { clearDraft(); setLastUrl(d.url || ''); confirmDone('Posted'); toast('Posted to Bluesky', 'success'); loadLists(); }, function() {});
  }

  function cancelScheduled(id) {
    run(api('/scheduled/' + id, { method: 'DELETE' })).then(function() { loadLists(); }, function() {});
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
            <textarea id="bsky-text" ref={textRef} rows={3} value={text} onChange={function(e) { setText(e.target.value); }}
              placeholder={isLive ? 'I’m live now, come hang out!' : 'What’s coming up?'} style={Object.assign({}, input, { resize: 'vertical', lineHeight: 1.45 })} />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: used > room ? '#D97706' : 'var(--muted)', marginTop: 4 }}>
              <span>{link ? 'A link card to your room is added.' : 'Open a room to add a link to it.'}</span>
              <span aria-live="polite">{used > room ? 'Trimmed to fit: ' : ''}{Math.min(used, room)}/{room}</span>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input ref={fileRef} type="file" accept="image/*" onChange={pickImage} style={{ display: 'none' }} data-testid="bsky-image-input" />
            {image ? (
              <div data-testid="bsky-image" style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                <img src={image.dataUrl} alt="" style={{ width: 88, height: 88, objectFit: 'cover', borderRadius: 10, border: '1px solid rgba(var(--ink-rgb),.15)' }} />
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label htmlFor="bsky-alt" style={label}>Describe the picture (alt text)</label>
                  <input id="bsky-alt" value={alt} maxLength={1000} onChange={function(e) { setAlt(e.target.value); }} placeholder="For people using screen readers" style={input} />
                  <button type="button" onClick={function() { setImage(null); setAlt(''); }} style={Object.assign({}, quiet, { minHeight: 34, alignSelf: 'flex-start' })}>Remove picture</button>
                </div>
              </div>
            ) : (
              <div><button type="button" data-testid="bsky-add-image" onClick={function() { fileRef.current && fileRef.current.click(); }} style={quiet}>🖼 Add a picture</button>
                <span style={{ fontSize: 12, color: 'var(--muted)', marginLeft: 8 }}>Location data is removed before it&rsquo;s sent.</span></div>
            )}
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, minHeight: 36, cursor: 'pointer' }}>
              <input type="checkbox" data-testid="bsky-later" checked={later} onChange={function(e) { setLater(e.target.checked); }} style={{ width: 20, height: 20 }} />
              Schedule for later
            </label>
            {later && (
              <input type="datetime-local" data-testid="bsky-when" aria-label="When to post" value={when} onChange={function(e) { setWhen(e.target.value); }} style={Object.assign({}, input, { maxWidth: 260 })} />
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" ref={postBtnRef} data-testid="bsky-post" onClick={doPost} disabled={busy || (!text.trim() && !link && !image) || (later && !when)} style={Object.assign({}, primary, { opacity: busy || (!text.trim() && !link && !image) || (later && !when) ? 0.6 : 1 })}>{busy ? (later ? 'Scheduling…' : 'Posting…') : later ? 'Schedule post' : 'Post to Bluesky'}</button>
            {done && <span data-testid="bsky-done" role="status" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 600 }}><span className="sw-okmark sm">✓</span>{done}</span>}
            {lastUrl && <a href={lastUrl} target="_blank" rel="noopener noreferrer" style={Object.assign({}, quiet, { display: 'inline-flex', alignItems: 'center', textDecoration: 'none' })}>View post</a>}
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, minHeight: 44, cursor: 'pointer' }}>
            <input type="checkbox" checked={!!st.autoPost} onChange={toggleAuto} disabled={busy} style={{ width: 20, height: 20 }} />
            Post automatically when I go live
          </label>
          {queue.filter(function(q) { return q.status === 'pending' || q.status === 'failed'; }).length > 0 && (
            <div data-testid="bsky-queue" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <strong style={{ fontSize: 14 }}>Scheduled</strong>
              {queue.filter(function(q) { return q.status === 'pending' || q.status === 'failed'; }).map(function(q) {
                return (
                  <div key={q.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, borderTop: '1px solid rgba(var(--ink-rgb),.08)', paddingTop: 6 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{(q.hasImage ? '🖼 ' : '') + (q.text || q.link || 'Picture')}</div>
                      <div style={{ color: q.status === 'failed' ? '#D97706' : 'var(--muted)', fontSize: 12 }}>
                        {q.status === 'failed' ? 'Didn’t go out: ' + (q.error || 'error') : new Date(q.runAt).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                      </div>
                    </div>
                    {q.status === 'pending' && <button type="button" onClick={function() { cancelScheduled(q.id); }} disabled={busy} style={Object.assign({}, quiet, { minHeight: 34 })}>Cancel</button>}
                  </div>
                );
              })}
            </div>
          )}
          {posts && posts.length > 0 && (
            <div data-testid="bsky-posts" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <strong style={{ fontSize: 14 }}>Your posts</strong>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>Reach = likes, reposts, replies, quotes and clicks back to your page.</div>
              {posts.map(function(p) {
                return (
                  <div key={p.id} data-testid="bsky-post-row" style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, borderTop: '1px solid rgba(var(--ink-rgb),.08)', paddingTop: 6 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{(p.source === 'scheduled' ? '⏰ ' : '') + (p.hasImage ? '🖼 ' : '') + (p.text || '')}</div>
                      <div style={{ color: 'var(--muted)', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                        {'♥ ' + (p.likes == null ? '–' : p.likes) + ' · ↻ ' + (p.reposts == null ? '–' : p.reposts) + ' · 💬 ' + (p.replies == null ? '–' : p.replies) + ' · ' + p.clicks + (p.clicks === 1 ? ' click' : ' clicks')}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 16, fontVariantNumeric: 'tabular-nums' }} data-testid="bsky-reach">{p.reach == null ? p.clicks : p.reach}</div>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>reach</div>
                    </div>
                    {p.url && <a href={p.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--gold-ink)', fontSize: 12 }}>Open</a>}
                  </div>
                );
              })}
            </div>
          )}
          <div><button type="button" onClick={unlink} disabled={busy} style={quiet}>Unlink Bluesky</button></div>
        </>
      )}

      {err && <div role="alert" style={{ fontSize: 13, color: '#D97706' }}>{err}</div>}
    </section>
  );
}
