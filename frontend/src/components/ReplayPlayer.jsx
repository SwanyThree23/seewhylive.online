import React, { useEffect, useRef, useState } from 'react';
import { buildDescription } from '../replayDescription.js';
import ReplayDiscussion from './ReplayDiscussion.jsx';
import { ProductCard } from './LiveShop.jsx';

// Replay player: the recording plus an activity timeline (where chat and
// gifts spiked), jump-to chapters, playback speed, bookmarks and sharing.

var GOLD = 'var(--gold)';
var CHAT = '#5FB8A8';
var INK = 'var(--text)';
var MUTED = 'var(--muted)';
var FONT = "'Barlow Condensed',sans-serif";
var MONO = "'DM Mono',monospace";
var SPEEDS = [1, 1.25, 1.5, 2];

export function fmtClock(secs) {
  secs = Math.max(0, Math.floor(secs || 0));
  var h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), s = secs % 60;
  var mm = h ? String(m).padStart(2, '0') : String(m);
  return (h ? h + ':' : '') + mm + ':' + String(s).padStart(2, '0');
}

function toUnix(ts) {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts > 1e12 ? Math.floor(ts / 1000) : ts;
  var t = Date.parse(ts);
  return isFinite(t) ? Math.floor(t / 1000) : 0;
}

function loadBookmarks(id) {
  try { var v = JSON.parse(localStorage.getItem('sw_replay_bm_' + id) || '[]'); return Array.isArray(v) ? v : []; }
  catch (e) { return []; }
}
function saveBookmarks(id, list) {
  try { localStorage.setItem('sw_replay_bm_' + id, JSON.stringify(list.slice(0, 50))); } catch (e) {}
}

function Pill(props) {
  return (
    <span style={Object.assign({
      display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 11px', borderRadius: 999,
      border: '1px solid rgba(var(--ink-rgb),.1)', background: 'rgba(var(--ink-rgb),.04)',
      color: INK, fontFamily: FONT, fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap'
    }, props.style || {})}>{props.children}</span>
  );
}

export default function ReplayPlayer(props) {
  var vod = props.vod || {};
  var videoRef = useRef(null);
  var [cur, setCur] = useState(0);
  var [dur, setDur] = useState(vod.duration_seconds || 0);
  var [speedIdx, setSpeedIdx] = useState(0);
  var [activity, setActivity] = useState(null);
  var [bookmarks, setBookmarks] = useState(function() { return loadBookmarks(vod.id); });
  var [copied, setCopied] = useState(false);
  var [descOpen, setDescOpen] = useState(false);
  var [moments, setMoments] = useState(null);
  var [desc, setDesc] = useState('');
  var [descCopied, setDescCopied] = useState(false);
  var [chapterTitles, setChapterTitles] = useState({});
  var [shopItems, setShopItems] = useState([]);   // 🛍 products shown during the show: { offset, end, product }
  var titledPeaks = (activity ? activity.peaks : []).map(function(p) { return chapterTitles[p.offset] ? Object.assign({}, p, { title: chapterTitles[p.offset] }) : p; });

  useEffect(function() {
    setBookmarks(loadBookmarks(vod.id));
    setActivity(null);
    setChapterTitles({});
    setShopItems([]);
    var from = toUnix(vod.created_at);
    var len = vod.duration_seconds || 0;
    if (!vod.stream_id || !from || len < 10) return;
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    fetch('/api/replay/activity?roomId=' + encodeURIComponent(vod.stream_id) + '&from=' + from + '&to=' + (from + len) + '&buckets=60',
      ctrl ? { signal: ctrl.signal } : undefined)
      .then(function(r) { return r.ok ? r.json() : null; })
      .then(function(d) { if (d && Array.isArray(d.buckets)) setActivity(d); })
      .catch(function() {});
    // Chapter titles (AI-written from that moment's chat, or chat's own phrase).
    fetch('/api/replay/chapters?roomId=' + encodeURIComponent(vod.stream_id) + '&from=' + from + '&to=' + (from + len) + '&buckets=60',
      ctrl ? { signal: ctrl.signal } : undefined)
      .then(function(r) { return r.ok ? r.json() : null; })
      .then(function(d) {
        if (!d || !Array.isArray(d.chapters)) return;
        var m = {};
        d.chapters.forEach(function(c) { if (c && typeof c.title === 'string') m[c.offset] = c.title; });
        setChapterTitles(m);
      })
      .catch(function() {});
    // Products the host showed, at the moment they showed them.
    fetch('/api/replay/shop?roomId=' + encodeURIComponent(vod.stream_id) + '&from=' + from + '&to=' + (from + len),
      ctrl ? { signal: ctrl.signal } : undefined)
      .then(function(r) { return r.ok ? r.json() : null; })
      .then(function(d) { if (d && Array.isArray(d.items)) setShopItems(d.items); })
      .catch(function() {});
    return function() { if (ctrl) ctrl.abort(); };
  }, [vod.id]);

  var seek = function(secs) {
    var v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.max(0, Math.min(secs, (v.duration || dur || secs)));
    if (v.paused) v.play().catch(function() {});
  };

  var cycleSpeed = function() {
    var next = (speedIdx + 1) % SPEEDS.length;
    setSpeedIdx(next);
    if (videoRef.current) videoRef.current.playbackRate = SPEEDS[next];
  };

  var addBookmark = function() {
    var t = Math.floor(cur);
    if (bookmarks.some(function(b) { return Math.abs(b - t) < 3; })) return;
    var next = bookmarks.concat([t]).sort(function(a, b) { return a - b; });
    setBookmarks(next);
    saveBookmarks(vod.id, next);
  };

  var shareUrl = (typeof window !== 'undefined' ? window.location.origin : '') + '/?vod=' + encodeURIComponent(vod.id || '');
  var shareText = (vod.title || 'Live replay') + ' — watch the replay on SeeWhy LIVE';
  var copyLink = function() {
    try {
      navigator.clipboard.writeText(shareUrl).then(function() { setCopied(true); setTimeout(function() { setCopied(false); }, 2000); });
    } catch (e) {}
  };
  var nativeShare = function() {
    if (navigator.share) navigator.share({ title: vod.title || 'Replay', text: shareText, url: shareUrl }).catch(function() {});
    else copyLink();
  };

  // Description builder: chapters from peaks, clip moments and bookmarks.
  var openDescription = function() {
    if (descOpen) { setDescOpen(false); return; }
    buildDesc();
  };
  var buildDesc = function() {
    var from = toUnix(vod.created_at);
    var len = vod.duration_seconds || Math.floor(dur) || 0;
    var make = function(ms) {
      setDesc(buildDescription({
        title: vod.title, host: vod.host_name || vod.display_name || '', duration: len, url: shareUrl,
        peaks: titledPeaks, moments: ms || [], bookmarks: bookmarks,
      }));
      setDescOpen(true);
    };
    if (moments || !vod.stream_id || !from || len < 10) { make(moments); return; }
    fetch('/api/replay/moments?roomId=' + encodeURIComponent(vod.stream_id) + '&from=' + from + '&to=' + (from + len))
      .then(function(r) { return r.ok ? r.json() : null; })
      .then(function(d) { var ms = (d && Array.isArray(d.moments)) ? d.moments : []; setMoments(ms); make(ms); }, function() { setMoments([]); make([]); });
  };
  var copyDesc = function() {
    var done = function() { setDescCopied(true); setTimeout(function() { setDescCopied(false); }, 2000); };
    var fallback = function() {
      var el = document.getElementById('replay-desc-text');
      if (!el) return;
      el.focus(); el.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      if (ok) done();
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(desc).then(done, fallback);
      else fallback();
    } catch (e) { fallback(); }
  };

  var buckets = activity ? activity.buckets : [];
  var maxScore = buckets.reduce(function(m, b) { return Math.max(m, b.chat + b.gifts * 3); }, 0) || 1;
  var total = dur || vod.duration_seconds || 1;
  var pct = Math.min(100, (cur / total) * 100);

  var onTimelineClick = function(e) {
    var rect = e.currentTarget.getBoundingClientRect();
    var frac = (e.clientX - rect.left) / rect.width;
    seek(frac * total);
  };

  return (
    <div data-testid="replay-player" style={{ background: 'linear-gradient(180deg,var(--surf),var(--bg))', border: '1px solid rgba(var(--gold-rgb),.18)', borderRadius: 20, overflow: 'hidden', marginBottom: 14 }}>
      <div style={{ position: 'relative', paddingTop: '56.25%', background: '#000' }}>
        <video
          ref={videoRef}
          src={vod.playback_url}
          controls={true}
          autoPlay={true}
          playsInline={true}
          onTimeUpdate={function(e) { setCur(e.currentTarget.currentTime); }}
          onLoadedMetadata={function(e) {
            var v = e.currentTarget;
            if (isFinite(v.duration)) setDur(v.duration);
            v.playbackRate = SPEEDS[speedIdx];
            if (props.startAt > 0 && v.currentTime < 1) v.currentTime = Math.min(props.startAt, v.duration || props.startAt);
          }}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', background: '#000' }}
        />
      </div>

      <div style={{ padding: '14px 16px 16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ fontFamily: FONT, fontSize: 22, fontWeight: 700, color: INK, lineHeight: 1.15 }}>{vod.title || 'Live Recording'}</div>
          {props.onClose && (
            <button onClick={props.onClose} aria-label="Close replay" style={{ background: 'none', border: 'none', color: MUTED, fontSize: 20, cursor: 'pointer', lineHeight: 1 }}>✕</button>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
          <Pill style={{ color: 'var(--gold-ink)', borderColor: 'rgba(var(--gold-rgb),.45)', background: 'rgba(var(--gold-rgb),.1)' }}>▶ REPLAY</Pill>
          {vod.view_count > 0 && <Pill>👥 {vod.view_count} replayed</Pill>}
          {vod.created_at && <Pill>{new Date(toUnix(vod.created_at) * 1000).toLocaleDateString([], { day: 'numeric', month: 'short' })}</Pill>}
        </div>

        {/* 🛍 Shoppable replay: the product on screen right now, and all of them */}
        {shopItems.length > 0 && (function() {
          var nowItem = shopItems.filter(function(i) { return cur >= i.offset && cur < i.end; })[0];
          var seen = {}, list = shopItems.filter(function(i) { if (seen[i.product.id]) return false; seen[i.product.id] = true; return true; });
          return (
            <div data-testid="replay-shop" style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {nowItem && <ProductCard product={nowItem.product} live={false} testid="replay-shop-now" hint={'Shown at ' + fmtClock(nowItem.offset) + ' in the show'} />}
              <details data-testid="replay-shop-list">
                <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 700, color: MUTED }}>🛍 Products in this show ({list.length})</summary>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                  {list.map(function(i) {
                    return (
                      <div key={i.product.id} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <button type="button" data-testid="replay-shop-jump" onClick={function() { seek(i.offset); }} aria-label={'Watch from ' + fmtClock(i.offset)}
                          style={{ flexShrink: 0, background: 'rgba(var(--ink-rgb),.05)', border: '1px solid rgba(var(--ink-rgb),.12)', borderRadius: 999, color: INK, padding: '6px 10px', fontFamily: MONO, fontSize: 12, cursor: 'pointer', minHeight: 36 }}>▶ {fmtClock(i.offset)}</button>
                        <div style={{ flex: 1, minWidth: 0 }}><ProductCard product={i.product} testid="replay-shop-card" /></div>
                      </div>
                    );
                  })}
                </div>
              </details>
            </div>
          );
        })()}

        {/* time / bookmark / speed / total */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, fontFamily: MONO, fontSize: 12, color: INK }}>
          <span>{fmtClock(cur)}</span>
          <span style={{ display: 'flex', gap: 8 }}>
            <button onClick={addBookmark} aria-label="Bookmark this moment" title="Bookmark this moment"
              style={{ background: 'rgba(var(--ink-rgb),.05)', border: '1px solid rgba(var(--ink-rgb),.12)', borderRadius: 999, color: 'var(--gold-ink)', padding: '4px 12px', cursor: 'pointer', fontFamily: MONO, fontSize: 12 }}>🔖</button>
            <button onClick={cycleSpeed} aria-label="Playback speed"
              style={{ background: 'rgba(var(--ink-rgb),.05)', border: '1px solid rgba(var(--ink-rgb),.12)', borderRadius: 999, color: INK, padding: '4px 12px', cursor: 'pointer', fontFamily: MONO, fontSize: 12 }}>{SPEEDS[speedIdx]}×</button>
          </span>
          <span>{fmtClock(total)}</span>
        </div>

        {/* activity timeline */}
        <div
          data-testid="replay-timeline"
          role="slider" aria-label="Replay timeline" aria-valuemin={0} aria-valuemax={Math.floor(total)} aria-valuenow={Math.floor(cur)} tabIndex={0}
          onClick={onTimelineClick}
          onKeyDown={function(e) {
            if (e.key === 'ArrowRight') seek(cur + 10);
            else if (e.key === 'ArrowLeft') seek(cur - 10);
          }}
          style={{ position: 'relative', marginTop: 10, height: 56, borderRadius: 16, background: 'rgba(var(--ink-rgb),.035)', border: '1px solid rgba(var(--ink-rgb),.07)', padding: '8px 10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 2 }}
        >
          {buckets.length > 0 ? buckets.map(function(b, i) {
            var score = b.chat + b.gifts * 3;
            var h = score ? 18 + Math.round((score / maxScore) * 82) : 14;
            var played = ((i + 0.5) / buckets.length) * 100 <= pct;
            return (
              <span key={i} style={{
                flex: 1, height: h + '%', borderRadius: 2,
                background: b.gifts * 3 >= b.chat && b.gifts > 0 ? GOLD : (b.chat ? CHAT : 'rgba(var(--ink-rgb),.18)'),
                opacity: played ? 1 : 0.55
              }} />
            );
          }) : (
            <span style={{ flex: 1, height: 4, borderRadius: 2, background: 'linear-gradient(90deg,' + GOLD + ' ' + pct + '%, rgba(var(--ink-rgb),.18) ' + pct + '%)' }} />
          )}
          <span aria-hidden="true" style={{ position: 'absolute', top: 4, bottom: 4, left: 'calc(10px + (100% - 20px) * ' + (pct / 100) + ')', width: 3, borderRadius: 2, background: '#fff', boxShadow: '0 0 8px rgba(var(--ink-rgb),.8)' }} />
          {bookmarks.map(function(t) {
            return <span key={'bm' + t} aria-hidden="true" style={{ position: 'absolute', top: -4, left: 'calc(10px + (100% - 20px) * ' + Math.min(1, t / total) + ')', width: 6, height: 6, marginLeft: -3, borderRadius: 999, background: GOLD }} />;
          })}
        </div>

        {/* chapters: peaks + bookmarks */}
        {((activity && activity.peaks.length) || bookmarks.length) ? (
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', marginTop: 12, paddingBottom: 2 }}>
            {titledPeaks.map(function(p) {
              return (
                <button key={'pk' + p.offset} onClick={function() { seek(p.offset); }} data-testid="replay-chapter"
                  title={p.title || undefined}
                  style={{ flexShrink: 0, background: 'rgba(var(--ink-rgb),.04)', border: '1px solid ' + (p.kind === 'gifts' ? 'rgba(var(--gold-rgb),.4)' : 'rgba(95,184,168,.4)'), borderRadius: 12, padding: '6px 10px', color: INK, cursor: 'pointer', fontFamily: FONT, fontSize: 13 }}>
                  {p.kind === 'gifts' ? '🎁 ' : '💬 '}{p.title || (p.kind === 'gifts' ? 'Gift rush' : 'Chat spike')} · {fmtClock(p.offset)}
                </button>
              );
            })}
            {bookmarks.map(function(t) {
              return (
                <button key={'bmc' + t} onClick={function() { seek(t); }}
                  style={{ flexShrink: 0, background: 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 12, padding: '6px 10px', color: 'var(--gold-ink)', cursor: 'pointer', fontFamily: FONT, fontSize: 13 }}>
                  🔖 {fmtClock(t)}
                </button>
              );
            })}
          </div>
        ) : null}

        {/* share row */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 10, marginTop: 14 }}>
          <a href={'https://twitter.com/intent/tweet?text=' + encodeURIComponent(shareText) + '&url=' + encodeURIComponent(shareUrl)}
            target="_blank" rel="noopener noreferrer" aria-label="Share on X"
            style={{ textAlign: 'center', padding: '12px 0', borderRadius: 16, background: 'rgba(var(--ink-rgb),.05)', border: '1px solid rgba(var(--ink-rgb),.1)', color: INK, textDecoration: 'none', fontFamily: FONT, fontSize: 16, fontWeight: 700 }}>𝕏</a>
          <button onClick={copyLink} aria-label="Copy link"
            style={{ padding: '12px 0', borderRadius: 16, background: copied ? 'rgba(34,197,94,.15)' : 'rgba(var(--ink-rgb),.05)', border: '1px solid rgba(var(--ink-rgb),.1)', color: copied ? '#22c55e' : INK, cursor: 'pointer', fontFamily: FONT, fontSize: 15, fontWeight: 700 }}>{copied ? 'Copied' : '🔗 Link'}</button>
          <button onClick={nativeShare} aria-label="Share"
            style={{ padding: '12px 0', borderRadius: 16, background: 'rgba(var(--ink-rgb),.05)', border: '1px solid rgba(var(--ink-rgb),.1)', color: INK, cursor: 'pointer', fontFamily: FONT, fontSize: 15, fontWeight: 700 }}>⤴ Share</button>
          <button onClick={openDescription} aria-expanded={descOpen} aria-controls="replay-desc" data-testid="replay-desc-btn"
            style={{ padding: '12px 0', borderRadius: 16, background: descOpen ? 'rgba(var(--gold-rgb),.14)' : 'rgba(var(--ink-rgb),.05)', border: '1px solid ' + (descOpen ? 'rgba(var(--gold-rgb),.4)' : 'rgba(var(--ink-rgb),.1)'), color: descOpen ? 'var(--gold-ink)' : INK, cursor: 'pointer', fontFamily: FONT, fontSize: 15, fontWeight: 700 }}>📝 Description</button>
        </div>
        {descOpen && (
          <div id="replay-desc" style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label htmlFor="replay-desc-text" style={{ fontFamily: FONT, fontSize: 14, fontWeight: 700, color: INK }}>Post description with chapters</label>
            <div style={{ fontSize: 13, color: MUTED, lineHeight: 1.4 }}>Made from this replay’s chat spikes, gift rushes, clip moments and your bookmarks. Edit it, then paste it where you post the video.</div>
            <textarea id="replay-desc-text" data-testid="replay-desc-text" value={desc} onChange={function(e) { setDesc(e.target.value); }} rows={10}
              style={{ width: '100%', boxSizing: 'border-box', borderRadius: 12, border: '1px solid rgba(var(--ink-rgb),.15)', background: 'rgba(var(--ink-rgb),.04)', color: INK, fontFamily: MONO, fontSize: 13, lineHeight: 1.5, padding: 10, resize: 'vertical' }} />
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={copyDesc} data-testid="replay-desc-copy"
                style={{ minHeight: 44, padding: '0 18px', borderRadius: 12, border: 'none', background: GOLD, color: 'var(--on-gold)', cursor: 'pointer', fontFamily: FONT, fontSize: 15, fontWeight: 700 }}>{descCopied ? '✓ Copied' : 'Copy description'}</button>
              <button onClick={buildDesc}
                style={{ minHeight: 44, padding: '0 14px', borderRadius: 12, border: '1px solid rgba(var(--ink-rgb),.15)', background: 'transparent', color: INK, cursor: 'pointer', fontFamily: FONT, fontSize: 14 }}>Rebuild</button>
            </div>
          </div>
        )}
        {vod.id && <ReplayDiscussion vodId={vod.id} cur={cur} onSeek={seek} />}
      </div>
    </div>
  );
}
