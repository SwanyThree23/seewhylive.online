import React, { useEffect, useRef, useState } from 'react';

// Moments feed: vertical, one clip per screen. Each moment is a clip marker
// ("!clip" / host markers) inside a public replay, played straight from the
// replay video. "Full replay" opens the replay at that moment.

var GOLD = 'var(--gold)';
var INK = 'var(--text)';
var MUTED = 'var(--muted)';
var FONT = "'Barlow Condensed',sans-serif";
var MONO = "'DM Mono',monospace";
var LEAD_IN = 15;   // seconds before the marker
var CLIP_LEN = 30;  // seconds per moment

function toUnix(ts) {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts > 1e12 ? Math.floor(ts / 1000) : ts;
  var t = Date.parse(ts);
  return isFinite(t) ? Math.floor(t / 1000) : 0;
}

export function clipWindow(offset, duration) {
  var start = Math.max(0, (offset || 0) - LEAD_IN);
  var end = start + CLIP_LEN;
  if (duration && end > duration) { end = duration; start = Math.max(0, end - CLIP_LEN); }
  return { start: start, end: end };
}

function Moment(props) {
  var m = props.item;
  var videoRef = useRef(null);
  var boxRef = useRef(null);
  var [progress, setProgress] = useState(0);
  var [muted, setMuted] = useState(true);
  var win = clipWindow(m.offset, m.vod.duration_seconds);

  useEffect(function() {
    var el = boxRef.current, v = videoRef.current;
    if (!el || !v || typeof IntersectionObserver === 'undefined') return;
    var io = new IntersectionObserver(function(entries) {
      entries.forEach(function(e) {
        if (e.isIntersecting && e.intersectionRatio > 0.6) {
          if (v.currentTime < win.start || v.currentTime > win.end) v.currentTime = win.start;
          v.play().catch(function() {});
        } else {
          v.pause();
        }
      });
    }, { threshold: [0, 0.6, 1] });
    io.observe(el);
    return function() { io.disconnect(); };
  }, []);

  var onTime = function(e) {
    var v = e.currentTarget;
    if (v.currentTime >= win.end) { v.currentTime = win.start; }
    setProgress(Math.max(0, Math.min(1, (v.currentTime - win.start) / (win.end - win.start))));
  };

  var share = function() {
    var url = window.location.origin + '/?vod=' + encodeURIComponent(m.vod.id) + '&t=' + Math.floor(win.start);
    if (navigator.share) navigator.share({ title: m.vod.title || 'SeeWhy LIVE moment', url: url }).catch(function() {});
    else try { navigator.clipboard.writeText(url); if (props.addToast) props.addToast('Link copied', 'success'); } catch (e) {}
  };

  return (
    <div ref={boxRef} data-testid="moment" style={{ position: 'relative', height: '100%', scrollSnapAlign: 'start', background: '#000', overflow: 'hidden' }}>
      <video
        ref={videoRef}
        src={m.vod.playback_url ? m.vod.playback_url + '#t=' + Math.floor(win.start) : undefined}
        muted={muted}
        playsInline={true}
        preload="metadata"
        onLoadedMetadata={function(e) { e.currentTarget.currentTime = win.start; }}
        onTimeUpdate={onTime}
        onClick={function() { setMuted(!muted); }}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', background: '#000' }}
      />
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: 'linear-gradient(180deg, rgba(0,0,0,.35) 0%, transparent 22%, transparent 60%, rgba(0,0,0,.8) 100%)' }} />

      <button onClick={function() { setMuted(!muted); }} aria-label={muted ? 'Unmute' : 'Mute'}
        style={{ position: 'absolute', top: 14, right: 14, width: 42, height: 42, borderRadius: 999, border: '1px solid rgba(var(--gold-rgb),.5)', background: 'rgba(var(--bg-rgb),.6)', color: 'var(--gold-ink)', fontSize: 17, cursor: 'pointer' }}>
        {muted ? '🔇' : '🔊'}
      </button>

      <div style={{ position: 'absolute', right: 12, bottom: 120, display: 'flex', flexDirection: 'column', gap: 18, alignItems: 'center' }}>
        <button onClick={share} aria-label="Share moment"
          style={{ background: 'none', border: 'none', color: INK, cursor: 'pointer', fontFamily: FONT, fontSize: 13, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
          <span style={{ fontSize: 28 }}>⤴</span>Share
        </button>
      </div>

      <div style={{ position: 'absolute', left: 16, right: 80, bottom: 26 }}>
        <div style={{ fontFamily: FONT, fontSize: 19, fontWeight: 700, color: INK, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {m.vod.title || 'Live replay'}
          <span style={{ fontWeight: 400, opacity: .8 }}>{m.by ? ' · clipped by ' + m.by : ''}</span>
        </div>
        {m.label && <div style={{ fontFamily: FONT, fontSize: 15, color: INK, opacity: .85, marginTop: 2 }}>{m.label}</div>}
        <button onClick={function() { props.onOpenReplay(m.vod, win.start); }}
          style={{ marginTop: 10, display: 'inline-flex', alignItems: 'center', gap: 8, padding: '9px 16px', borderRadius: 999, border: '1px solid rgba(var(--ink-rgb),.3)', background: 'rgba(var(--bg-rgb),.55)', color: INK, cursor: 'pointer', fontFamily: FONT, fontSize: 16, fontWeight: 700 }}>
          ▶ Full replay
        </button>
      </div>

      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, background: 'rgba(var(--ink-rgb),.15)' }}>
        <div style={{ width: (progress * 100) + '%', height: '100%', background: GOLD }} />
      </div>
    </div>
  );
}

export default function ClipFeed(props) {
  var vods = props.vods || [];
  var [items, setItems] = useState(null);

  useEffect(function() {
    var cancelled = false;
    var list = vods.filter(function(v) { return v.playback_url && v.stream_id && v.duration_seconds > 0; }).slice(0, 10);
    if (!list.length) { setItems([]); return; }
    Promise.all(list.map(function(v) {
      var from = toUnix(v.created_at);
      if (!from) return Promise.resolve([]);
      return fetch('/api/replay/moments?roomId=' + encodeURIComponent(v.stream_id) + '&from=' + from + '&to=' + (from + v.duration_seconds))
        .then(function(r) { return r.ok ? r.json() : { moments: [] }; })
        .then(function(d) { return (d.moments || []).map(function(mo) { return Object.assign({ vod: v }, mo); }); })
        .catch(function() { return []; });
    })).then(function(groups) {
      if (cancelled) return;
      var flat = [].concat.apply([], groups);
      flat.sort(function(a, b) { return toUnix(b.vod.created_at) + b.offset - (toUnix(a.vod.created_at) + a.offset); });
      setItems(flat);
    });
    return function() { cancelled = true; };
  }, [vods.map(function(v) { return v.id; }).join(',')]);

  if (items === null) {
    return <div style={{ textAlign: 'center', padding: 40, color: MUTED, fontFamily: MONO, fontSize: 10, letterSpacing: 1 }}>LOADING MOMENTS…</div>;
  }
  if (!items.length) {
    return (
      <div style={{ textAlign: 'center', padding: '50px 24px' }}>
        <div style={{ fontSize: 44, marginBottom: 14 }}>✂️</div>
        <div style={{ fontFamily: FONT, fontSize: 22, fontWeight: 700, color: INK }}>No moments yet</div>
        <div style={{ fontFamily: FONT, fontSize: 15, color: MUTED, marginTop: 6, lineHeight: 1.4 }}>
          Type <b style={{ color: 'var(--gold-ink)' }}>!clip</b> in chat during a live stream to mark a moment. It shows up here once the replay is published.
        </div>
      </div>
    );
  }
  return (
    <div data-testid="clip-feed" style={{ height: props.height || 'calc(100vh - 140px)', overflowY: 'auto', scrollSnapType: 'y mandatory', borderRadius: 16 }}>
      {items.map(function(m) {
        return <Moment key={m.vod.id + ':' + m.id} item={m} onOpenReplay={props.onOpenReplay} addToast={props.addToast} />;
      })}
    </div>
  );
}
