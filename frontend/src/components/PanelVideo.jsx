import React, { useEffect, useRef, useState } from 'react';
import { api } from './NotebookMediaSheet.jsx';

// 🎬 Play a notebook video or 🎧 audio in the room (panel or any live show).
// PanelVideoSheet: the host / a co-host picks one of their finished notebook
// videos or audio files; the server checks it's one of our short-lived links and tells the
// room. PanelVideoPlayer: everyone's player, in step (joins at the same point).

var FONT = "Inter,'DM Sans',system-ui,sans-serif";
var btn = { minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.35)', background: 'transparent', color: 'var(--text)', fontFamily: FONT, fontSize: 14, cursor: 'pointer' };

export function PanelVideoSheet(props) {
  var toast = props.addToast || function () {};
  var [videos, setVideos] = useState(null);
  var [busy, setBusy] = useState('');
  useEffect(function () { api('/media/videos').then(function (j) { setVideos(j.videos || []); }).catch(function (e) { toast(e.message, 'error'); setVideos([]); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  var play = function (v) {
    if (!props.socket) return;
    setBusy(v.id);
    api('/media/' + v.id + '/share', { method: 'POST' }).then(function (j) {
      props.socket.emit('panel-video', { action: 'play', url: j.url, title: v.title }, function (r) {
        setBusy('');
        if (r && r.ok) { toast('Playing for everyone', 'success'); props.onClose(); } else toast((r && r.error) || 'Could not play it.', 'error');
      });
    }).catch(function (e) { setBusy(''); toast(e.message, 'error'); });
  };
  return (
    <div role="dialog" aria-modal="true" aria-label="Play a notebook video or audio" data-testid="panel-video-sheet" onClick={function (e) { if (e.target === e.currentTarget) props.onClose(); }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', zIndex: 9000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div style={{ background: 'var(--bg)', color: 'var(--text)', width: '100%', maxWidth: 520, maxHeight: '80vh', overflow: 'auto', borderRadius: '18px 18px 0 0', padding: 16, boxSizing: 'border-box', fontFamily: FONT, display: 'flex', flexDirection: 'column', gap: 10, paddingBottom: 'calc(16px + env(safe-area-inset-bottom))' }}>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <strong style={{ flex: 1, fontSize: 18 }}>🎬 Play a notebook video or audio</strong>
          <button type="button" aria-label="Close" onClick={props.onClose} style={Object.assign({}, btn, { minWidth: 44, padding: 0 })}>✕</button>
        </div>
        <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.45 }}>Everyone in the room watches it together. Make videos in Remix Studio → 📚 Notebooks → a Podcast overview or Panel discussion → 🎙 Voices & video.</div>
        {videos && videos.length === 0 && <div data-testid="panel-video-empty" style={{ fontSize: 14 }}>No finished notebook videos or audio yet.</div>}
        {(videos || []).map(function (v) {
          return (
            <button key={v.id} type="button" data-testid="panel-video-pick" disabled={!!busy} onClick={function () { play(v); }}
              style={Object.assign({}, btn, { textAlign: 'left', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center', minHeight: 56, background: 'var(--card)' })}>
              <strong>{busy === v.id ? 'Starting…' : (v.what === 'video' ? '🎬 ' : '🎧 ') + v.title}</strong>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>{v.what !== 'video' ? 'Audio' : v.video === 'heygen' ? 'HeyGen avatars' : 'Speaker cards'} · {new Date(v.createdAt).toLocaleDateString()}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function PanelVideoPlayer(props) {
  var socket = props.socket;
  var [pv, setPv] = useState(null);
  var [muted, setMuted] = useState(false);
  var ref = useRef(null);
  useEffect(function () {
    if (!socket) return undefined;
    var on = function (d) { setPv(d && d.action === 'play' ? d : null); };
    socket.on('panel-video', on);
    socket.emit('panel-video-get', {}, on);
    return function () { socket.off('panel-video', on); };
  }, [socket]);
  // Start where everyone else is; browsers that block sound start muted with a "Tap for sound" button.
  useEffect(function () {
    var v = ref.current;
    if (!v || !pv) return;
    var go = function () {
      var at = Math.max(0, (Date.now() - pv.startedAt) / 1000);
      if (v.duration && at >= v.duration - 0.5) { setPv(null); return; }
      try { v.currentTime = at; } catch (e) { /* not seekable yet */ }
      var p = v.play();
      if (p && p.catch) p.catch(function () { v.muted = true; setMuted(true); v.play().catch(function () {}); });
    };
    if (v.readyState >= 1) go(); else v.onloadedmetadata = go;
  }, [pv]);
  if (!pv) return null;
  var stop = function () { socket.emit('panel-video', { action: 'stop' }, function () {}); };
  return (
    <div data-testid="panel-video-player" style={{ position: 'fixed', left: 12, right: 12, bottom: 'calc(86px + env(safe-area-inset-bottom))', zIndex: 8500, maxWidth: 560, margin: '0 auto', background: '#000', borderRadius: 14, overflow: 'hidden', boxShadow: '0 10px 30px rgba(0,0,0,.45)', fontFamily: FONT }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', background: 'rgba(20,20,28,.95)', color: '#fff' }}>
        <span style={{ flex: 1, fontSize: 13, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pv.audio ? '🎧 ' : '🎬 '}{pv.title}</span>
        {muted && <button type="button" data-testid="panel-video-sound" onClick={function () { if (ref.current) { ref.current.muted = false; setMuted(false); } }} style={Object.assign({}, btn, { minHeight: 32, color: '#fff', fontSize: 12 })}>🔊 Tap for sound</button>}
        {props.canControl
          ? <button type="button" data-testid="panel-video-stop" onClick={stop} style={Object.assign({}, btn, { minHeight: 32, color: '#fff', fontSize: 12 })}>■ Stop for everyone</button>
          : <button type="button" aria-label={pv.audio ? 'Stop listening' : 'Hide video'} onClick={function () { setPv(null); }} style={Object.assign({}, btn, { minHeight: 32, minWidth: 32, padding: 0, color: '#fff' })}>✕</button>}
      </div>
      {pv.audio
        ? <audio ref={ref} src={pv.url} data-testid="panel-audio" onEnded={function () { setPv(null); }} />
        : <video ref={ref} src={pv.url} playsInline controls={false} onEnded={function () { setPv(null); }} style={{ width: '100%', display: 'block', maxHeight: '40vh' }} />}
    </div>
  );
}
