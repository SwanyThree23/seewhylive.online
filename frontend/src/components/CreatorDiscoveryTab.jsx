import React, { useEffect, useRef, useState } from 'react';
import { copyText } from '../clipboard.js';

// Creators directory: everyone who has gone live here. Search by name, @handle,
// show title or topic. Tap a creator for their room preview card: live now
// (title, how many are watching, how many on stage), Watch, Copy room link, Follow.
// Data: GET /api/directory (+ /:id). Private rooms are never listed with a link.

var FONT = "Inter,'DM Sans',system-ui,sans-serif";
var btn = { minHeight: 44, padding: '0 14px', borderRadius: 12, border: '1px solid rgba(var(--gold-rgb),.35)', background: 'transparent', color: 'var(--text)', fontFamily: FONT, fontSize: 14, cursor: 'pointer' };
var primary = Object.assign({}, btn, { border: 'none', background: 'var(--gold)', color: '#1a1206', fontWeight: 800 });

function token() { try { return localStorage.getItem('sw_token') || ''; } catch (e) { return ''; } }
function myId() { try { return localStorage.getItem('sw_userId') || ''; } catch (e) { return ''; } }
function ago(ms) {
  if (!ms) return '';
  var m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (m < 60) return m <= 1 ? 'just now' : m + ' min ago';
  var h = Math.round(m / 60); if (h < 24) return h + ' h ago';
  var d = Math.round(h / 24); return d < 30 ? d + ' day' + (d === 1 ? '' : 's') + ' ago' : new Date(ms).toLocaleDateString();
}
function roomUrl(c) { return c && c.path ? window.location.origin + c.path : ''; }

function Avatar(props) {
  var c = props.c, size = props.size || 48;
  var ring = c.live ? '0 0 0 3px #FF1A3C' : '0 0 0 1px rgba(var(--gold-rgb),.35)';
  if (c.avatarUrl) return <img src={c.avatarUrl} alt="" width={size} height={size} style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', boxShadow: ring, flexShrink: 0 }} />;
  return <span aria-hidden="true" style={{ width: size, height: size, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.5, background: 'rgba(var(--gold-rgb),.12)', boxShadow: ring, flexShrink: 0 }}>{c.avatarEmoji || '🎙️'}</span>;
}

function LiveBadge() {
  return <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1, color: '#fff', background: '#FF1A3C', borderRadius: 6, padding: '2px 6px' }}>LIVE</span>;
}

function PreviewCard(props) {
  var [full, setFull] = useState(props.c);
  var close = props.onClose;
  useEffect(function () {
    var k = function (e) { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', k);
    fetch('/api/directory/' + encodeURIComponent(props.c.id)).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (j) setFull(j); }).catch(function () {});
    return function () { document.removeEventListener('keydown', k); };
  }, [props.c.id]); // eslint-disable-line react-hooks/exhaustive-deps
  var x = full;
  var mine = x.id === myId();
  return (
    <div data-testid="room-preview" role="dialog" aria-modal="true" aria-label={x.name + ' room preview'} onClick={close}
      style={{ position: 'fixed', inset: 0, zIndex: 3100, background: 'rgba(0,0,0,.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div onClick={function (e) { e.stopPropagation(); }} style={{ width: '100%', maxWidth: 520, maxHeight: '88dvh', overflowY: 'auto', background: 'var(--surf)', color: 'var(--text)', borderRadius: '18px 18px 0 0', padding: '14px 16px calc(16px + env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box', fontFamily: FONT, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <Avatar c={x} size={60} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}><strong style={{ fontSize: 19 }}>{x.name}</strong>{x.live && <LiveBadge />}</div>
            {x.handle && <div style={{ fontSize: 13, color: 'var(--muted)' }}>@{x.handle}</div>}
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>{x.followers.toLocaleString()} follower{x.followers === 1 ? '' : 's'} · {x.shows} show{x.shows === 1 ? '' : 's'}</div>
          </div>
          <button type="button" aria-label="Close" onClick={close} style={{ alignSelf: 'flex-start', background: 'none', border: 'none', fontSize: 20, color: 'var(--muted)', minWidth: 44, minHeight: 44, cursor: 'pointer' }}>✕</button>
        </div>
        {x.bio && <div style={{ fontSize: 14, lineHeight: 1.5 }}>{x.bio}</div>}
        {x.live ? (
          <div data-testid="preview-live" style={{ background: 'rgba(255,26,60,.07)', border: '1px solid rgba(255,26,60,.25)', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <strong style={{ fontSize: 15 }}>{x.live.title || 'Live now'}</strong>
            <span style={{ fontSize: 13, color: 'var(--muted)' }}>
              👀 {x.live.hereNow} watching{x.live.stageCount > 1 ? ' · 🎤 ' + x.live.stageCount + ' on stage' : ''}{x.live.startedAt ? ' · started ' + ago(x.live.startedAt) : ''}{x.live.category ? ' · ' + x.live.category : ''}
            </span>
            {x.live.priceCents > 0 && <span style={{ fontSize: 13 }}>🎟 ${(x.live.priceCents / 100).toFixed(2)} to watch</span>}
          </div>
        ) : (
          <div data-testid="preview-offline" style={{ fontSize: 13, color: 'var(--muted)' }}>Not live right now{x.lastLiveAt ? ' · last live ' + ago(x.lastLiveAt) : ''}. Follow to hear when they go live.</div>
        )}
        {x.path && (
          <div data-testid="preview-link" style={{ fontSize: 12, fontFamily: "'DM Mono',monospace", background: 'var(--bg)', borderRadius: 10, padding: '8px 10px', wordBreak: 'break-all', userSelect: 'all' }}>{roomUrl(x)}</div>
        )}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {x.path && <a data-testid="preview-watch" href={x.path} style={Object.assign({}, primary, { flex: '1 1 140px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' })}>{x.live ? '▶ Watch now' : 'Open their room'}</a>}
          {x.path && <button type="button" data-testid="preview-copy" onClick={function () { props.onCopy(x); }} style={Object.assign({}, btn, { flex: '1 1 140px' })}>🔗 Copy room link</button>}
          {!mine && <button type="button" data-testid="preview-follow" onClick={function () { props.onFollow(x); }} aria-pressed={!!props.following} style={Object.assign({}, btn, { flex: '1 1 140px' }, props.following ? { background: 'rgba(var(--gold-rgb),.15)', fontWeight: 700 } : {})}>{props.following ? '✓ Following' : '+ Follow'}</button>}
        </div>
      </div>
    </div>
  );
}

export default function CreatorDiscoveryTab(props) {
  var addToast = props.addToast || function () {};
  var [q, setQ] = useState('');
  var [liveOnly, setLiveOnly] = useState(false);
  var [tick, setTick] = useState(0); // refresh live counts every 30 s
  var [data, setData] = useState(null); // { creators, total }
  var [err, setErr] = useState('');
  var [open, setOpen] = useState(null);
  var [following, setFollowing] = useState({});
  var seq = useRef(0);

  useEffect(function () {
    var n = ++seq.current;
    var t = setTimeout(function () {
      fetch('/api/directory?limit=60&q=' + encodeURIComponent(q.trim()) + (liveOnly ? '&live=1' : ''))
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Could not load creators'); return j; }); })
        .then(function (j) { if (n === seq.current) { setData(j); setErr(''); } })
        .catch(function (e) { if (n === seq.current) setErr(e.message); });
    }, q ? 250 : 0);
    return function () { clearTimeout(t); };
  }, [q, liveOnly, tick]);
  useEffect(function () {
    var i = setInterval(function () { if (!document.hidden) setTick(function (v) { return v + 1; }); }, 30000);
    return function () { clearInterval(i); };
  }, []);
  useEffect(function () {
    if (!token()) return;
    fetch('/api/follows/my', { headers: { Authorization: 'Bearer ' + token() } }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { var rows = Array.isArray(j) ? j : (j && (j.follows || j.following)) || []; var m = {}; rows.forEach(function (f) { m[f.following_id || f.id] = true; }); setFollowing(m); }).catch(function () {});
  }, []);

  var copy = function (c) {
    var url = roomUrl(c);
    if (!url) { addToast('This room is private, so it has no link to share.', 'info'); return; }
    copyText(url).then(function (ok) { addToast(ok ? 'Room link copied' : 'Could not copy. Long-press the link to copy it.', ok ? 'success' : 'error'); });
  };
  var follow = function (c) {
    if (!token()) { addToast('Sign in to follow creators', 'info'); return; }
    var on = !following[c.id];
    var set = function (v) { setFollowing(function (f) { var n = Object.assign({}, f); n[c.id] = v; return n; }); };
    set(on);
    fetch('/api/follows/' + encodeURIComponent(c.id), { method: on ? 'POST' : 'DELETE', headers: { Authorization: 'Bearer ' + token() } })
      .then(function (r) { if (!r.ok) throw new Error(); addToast(on ? 'Following ' + c.name : 'Unfollowed ' + c.name, 'success'); })
      .catch(function () { set(!on); addToast('Could not update. Try again.', 'error'); });
  };

  var list = (data && data.creators) || [];
  var liveCount = list.filter(function (c) { return c.live; }).length;
  return (
    <div data-testid="directory" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 640, fontFamily: FONT, color: 'var(--text)' }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 20 }}>🔭 Creators</h2>
        <div style={{ fontSize: 13, color: 'var(--muted)' }}>{data ? data.total + ' creator' + (data.total === 1 ? '' : 's') + (liveCount ? ' · ' + liveCount + ' live now' : '') : 'Loading…'}</div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input data-testid="directory-search" type="search" value={q} maxLength={60} onChange={function (e) { setQ(e.target.value); }} placeholder="Search by name, @handle or show"
          aria-label="Search creators" style={{ flex: '1 1 220px', minHeight: 44, borderRadius: 12, border: '1px solid rgba(var(--gold-rgb),.35)', background: 'var(--bg)', color: 'var(--text)', padding: '0 12px', fontSize: 16, fontFamily: FONT }} />
        <button type="button" data-testid="directory-live" aria-pressed={liveOnly} onClick={function () { setLiveOnly(!liveOnly); }}
          style={Object.assign({}, btn, liveOnly ? { background: 'rgba(255,26,60,.1)', borderColor: 'rgba(255,26,60,.5)', fontWeight: 700 } : {})}>🔴 Live now</button>
      </div>
      {err && <div role="alert" style={{ fontSize: 14, color: '#FF1A3C' }}>{err}</div>}
      {data && list.length === 0 && (
        <div data-testid="directory-empty" style={{ fontSize: 14, color: 'var(--muted)', padding: '16px 0' }}>
          {q ? 'No creators match “' + q + '”.' : liveOnly ? 'Nobody is live right now. Check back soon, or turn off “Live now”.' : 'No creators yet. Go live once and you will be listed here.'}
        </div>
      )}
      <div role="list" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {list.map(function (c) {
          return (
            <div key={c.id} role="listitem" data-testid="directory-row" style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.18)', borderRadius: 14, padding: 10 }}>
              <button type="button" data-testid="directory-open" onClick={function () { setOpen(c); }} aria-label={'Preview ' + c.name}
                style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, background: 'none', border: 'none', padding: 0, textAlign: 'left', color: 'inherit', cursor: 'pointer', fontFamily: FONT, minHeight: 48 }}>
                <Avatar c={c} />
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><strong style={{ fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</strong>{c.live && <LiveBadge />}</span>
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {c.live ? (c.live.title || 'Live now') + ' · 👀 ' + c.live.hereNow : (c.handle ? '@' + c.handle + ' · ' : '') + (c.lastLiveAt ? 'last live ' + ago(c.lastLiveAt) : '')}
                  </span>
                </span>
              </button>
              {c.path && <button type="button" data-testid="directory-copy" onClick={function () { copy(c); }} aria-label={'Copy ' + c.name + ' room link'} title="Copy room link"
                style={Object.assign({}, btn, { minWidth: 44, padding: 0, width: 44 })}>🔗</button>}
            </div>
          );
        })}
      </div>
      {open && <PreviewCard c={open} onClose={function () { setOpen(null); }} onCopy={copy} onFollow={follow} following={!!following[open.id]} />}
    </div>
  );
}
