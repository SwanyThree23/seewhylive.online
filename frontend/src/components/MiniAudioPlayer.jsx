/* Persistent mini audio player for phones.
   When you leave a live room for another part of the app, the room's audio
   keeps playing here: a frosted bar above the bottom nav with the title,
   host, a live equalizer, play/pause and "Open" to go back in. Flick it
   down (or tap ✕) to close it. It plays the room's program feed
   (/hls/live/<roomId>/, the same feed embeds use) as audio only, with
   lock-screen controls through the Media Session API.

   The app decides when it shows (App.jsx); this component plays and draws. */
import React, { useEffect, useRef, useState } from 'react';
import { shouldDismiss, dragOffset } from '../design/gestures.js';

export var MINI_PREF_KEY = 'sw_mini_audio';

export function miniAudioEnabled() {
  try { return localStorage.getItem(MINI_PREF_KEY) !== 'off'; } catch (e) { return true; }
}
export function setMiniAudioEnabled(on) {
  try { localStorage.setItem(MINI_PREF_KEY, on ? 'on' : 'off'); } catch (e) {}
}

var CSS = '@keyframes swMiniIn{from{transform:translateY(120%);opacity:0}to{transform:none;opacity:1}}' +
  '@keyframes swEq{0%,100%{transform:scaleY(.35)}50%{transform:scaleY(1)}}' +
  '.sw-mini-eq span{display:block;width:3px;border-radius:2px;background:var(--gold);transform-origin:bottom;animation:swEq 1s ease-in-out infinite}' +
  '.sw-mini-eq span:nth-child(2){animation-delay:-.4s}.sw-mini-eq span:nth-child(3){animation-delay:-.7s}' +
  '.sw-mini-eq.paused span{animation:none;transform:scaleY(.35)}' +
  '.sw-mini{background:var(--card)}@supports (background:color-mix(in srgb,red 50%,transparent)){.sw-mini{background:color-mix(in srgb,var(--card) 74%,transparent)}}' +
  '@media (prefers-reduced-motion: reduce){.sw-mini-eq span{animation:none}.sw-mini{animation:none!important}}';

function token() {
  try { return localStorage.getItem('sw_token') || ''; } catch (e) { return ''; }
}

export default function MiniAudioPlayer(props) {
  var roomId = props.roomId;
  var audioRef = useRef(null);
  var hlsRef = useRef(null);
  var [state, setState] = useState('loading');   // loading | playing | paused | blocked | unavailable
  var [drag, setDrag] = useState(0);
  var [leaving, setLeaving] = useState(false);
  var start = useRef(null);
  var moved = useRef(false);   // a drag, so the tap that ends it doesn't open the room

  // Lift floating buttons (help, hearts) above the player while it's open.
  useEffect(function () {
    var root = document.documentElement;
    root.style.setProperty('--sw-mini-lift', '84px');
    return function () { root.style.removeProperty('--sw-mini-lift'); };
  }, []);

  // Load the feed and start playing.
  useEffect(function () {
    var a = audioRef.current;
    if (!a || !roomId) return undefined;
    var stop = false;
    var url = window.location.origin + '/hls/live/' + encodeURIComponent(roomId) + '/index.m3u8';
    function go() {
      var p = a.play();
      if (p && p.then) p.then(function () { if (!stop) setState('playing'); }, function () { if (!stop) setState('blocked'); });
    }
    if (a.canPlayType('application/vnd.apple.mpegurl')) {
      a.src = url;
      go();
    } else {
      import('hls.js').then(function (mod) {
        if (stop) return;
        var Hls = mod.default;
        if (!Hls.isSupported()) { setState('unavailable'); return; }
        var t = token();
        var hls = new Hls({ lowLatencyMode: true, xhrSetup: function (xhr) { if (t) xhr.setRequestHeader('Authorization', 'Bearer ' + t); } });
        hlsRef.current = hls;
        hls.on(Hls.Events.ERROR, function (_e, d) { if (d && d.fatal && !stop) setState('unavailable'); });
        hls.loadSource(url);
        hls.attachMedia(a);
        hls.on(Hls.Events.MANIFEST_PARSED, go);
      }, function () { if (!stop) setState('unavailable'); });
    }
    a.onerror = function () { if (!stop) setState('unavailable'); };
    return function () {
      stop = true;
      try { a.pause(); } catch (e) {}
      if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null; }
      a.removeAttribute('src');
      try { a.load(); } catch (e) {}
    };
  }, [roomId]);

  // Lock-screen / headphone controls.
  useEffect(function () {
    if (!('mediaSession' in navigator)) return undefined;
    var ms = navigator.mediaSession;
    try {
      if (typeof window.MediaMetadata === 'function') ms.metadata = new window.MediaMetadata({ title: props.title || 'Live room', artist: props.host || 'SeeWhy LIVE', album: 'SeeWhy LIVE' });
      ms.setActionHandler('play', function () { toggle(true); });
      ms.setActionHandler('pause', function () { toggle(false); });
      ms.setActionHandler('stop', function () { close(); });
    } catch (e) {}
    return function () {
      try { ['play', 'pause', 'stop'].forEach(function (k) { ms.setActionHandler(k, null); }); ms.metadata = null; } catch (e) {}
    };
  });

  function toggle(want) {
    var a = audioRef.current;
    if (!a) return;
    var play = want == null ? a.paused : want;
    if (play) {
      var p = a.play();
      if (p && p.then) p.then(function () { setState('playing'); }, function () { setState('blocked'); });
    } else { a.pause(); setState('paused'); }
  }

  function close() {
    setLeaving(true);
    setTimeout(function () { if (props.onDismiss) props.onDismiss(); }, 180);
  }

  // Flick down to dismiss. Taps on buttons are left alone.
  function onDown(e) {
    if (e.button != null && e.button !== 0) return;
    if (e.target.closest && e.target.closest('[data-nodrag]')) return;
    start.current = { y: e.clientY, t: Date.now(), id: e.pointerId };
    moved.current = false;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {}
  }
  function onMove(e) {
    if (!start.current || start.current.id !== e.pointerId) return;
    var dy = e.clientY - start.current.y;
    if (Math.abs(dy) > 8) moved.current = true;
    setDrag(dragOffset(dy));
  }
  function onUp(e) {
    if (!start.current || start.current.id !== e.pointerId) return;
    var dy = e.clientY - start.current.y, ms = Date.now() - start.current.t;
    start.current = null;
    if (shouldDismiss(dy, ms)) { setDrag(200); close(); } else setDrag(0);
  }

  var playing = state === 'playing';
  var sub = state === 'loading' ? 'Connecting…' : state === 'blocked' ? 'Tap ▶ to listen' : state === 'unavailable' ? 'Audio isn’t available for this room' : (props.host ? props.host + ' · ' : '') + (playing ? 'Listening live' : 'Paused');

  return (
    <div className="sw-mini" role="region" aria-label="Live audio player" data-testid="mini-audio"
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={function () { start.current = null; setDrag(0); }}
      style={{
        position: 'fixed', left: 10, right: 10, zIndex: 480,
        bottom: 'calc(76px + env(safe-area-inset-bottom, 0px))',
        transform: 'translateY(' + drag + 'px)', opacity: leaving ? 0 : Math.max(0.3, 1 - drag / 160),
        transition: start.current ? 'none' : 'transform .18s ease, opacity .18s ease',
        animation: 'swMiniIn .28s cubic-bezier(.2,.8,.2,1)', touchAction: 'none',
        display: 'flex', alignItems: 'center', gap: 10, padding: '8px 8px 8px 12px', borderRadius: 18,
        backdropFilter: 'blur(18px) saturate(1.4)', WebkitBackdropFilter: 'blur(18px) saturate(1.4)',
        border: '1px solid rgba(var(--ink-rgb), .1)', boxShadow: '0 10px 30px rgba(0,0,0,.18), inset 0 1px 0 rgba(255,255,255,.35)',
        color: 'var(--text)', fontFamily: "'Inter','DM Sans',system-ui,sans-serif",
      }}>
      <style>{CSS}</style>
      <audio ref={audioRef} preload="auto" playsInline onPause={function () { if (state === 'playing') setState('paused'); }} onPlaying={function () { setState('playing'); }} />
      <span aria-hidden="true" style={{ position: 'absolute', top: 4, left: '50%', width: 32, height: 4, marginLeft: -16, borderRadius: 4, background: 'rgba(var(--ink-rgb), .18)' }} />
      <span className={'sw-mini-eq' + (playing ? '' : ' paused')} aria-hidden="true" style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 18, width: 13, flexShrink: 0 }}>
        <span style={{ height: 18 }} /><span style={{ height: 18 }} /><span style={{ height: 18 }} />
      </span>
      <button type="button" onClick={function () { if (moved.current) { moved.current = false; return; } if (props.onOpen) props.onOpen(); }} aria-label={'Open the live room' + (props.title ? ': ' + props.title : '')}
        style={{ flex: 1, minWidth: 0, textAlign: 'left', background: 'none', border: 'none', padding: '4px 0', color: 'inherit', cursor: 'pointer', fontFamily: 'inherit' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.08em', color: '#fff', background: '#FF1A3C', borderRadius: 4, padding: '1px 5px', flexShrink: 0 }}>LIVE</span>
          <span style={{ fontSize: 14, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{props.title || 'Live room'}</span>
        </span>
        <span role="status" style={{ display: 'block', fontSize: 12, color: 'var(--muted)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sub}</span>
      </button>
      <button type="button" onClick={function () { toggle(); }} disabled={state === 'unavailable' || state === 'loading'} aria-label={playing ? 'Pause' : 'Play'} data-testid="mini-audio-toggle" data-nodrag
        style={{ width: 44, height: 44, borderRadius: 44, border: 'none', flexShrink: 0, cursor: 'pointer', background: 'var(--gold)', color: 'var(--on-gold)', fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: state === 'unavailable' ? .4 : 1 }}>
        {playing ? '❚❚' : '▶'}
      </button>
      <button type="button" onClick={close} aria-label="Close the audio player" data-testid="mini-audio-close" data-nodrag
        style={{ width: 36, height: 44, border: 'none', background: 'none', color: 'var(--muted)', fontSize: 16, cursor: 'pointer', flexShrink: 0 }}>✕</button>
    </div>
  );
}
