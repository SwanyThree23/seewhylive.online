import React, { useState, useEffect, useRef } from 'react';
import { useVODRecording } from '../hooks/useVODRecording.js';
import { saveClip as storePin, deleteClip as storeDelete, listClips as storeList } from '../clipStore.js';

var SEED_CLIPS = [];

var EXPORT_FORMATS = [
  { id: 'mp4-1080', label: '1080p MP4',  size: '~18 MB', icon: '📹' },
  { id: 'mp4-720',  label: '720p MP4',   size: '~9 MB',  icon: '📹' },
  { id: 'gif',      label: 'GIF',        size: '~4 MB',  icon: '🎞' },
  { id: 'short',    label: 'Short (9:16)',size: '~11 MB', icon: '📱' },
];

var SHARE_PLATFORMS = [
  { id: 'yt',  label: 'YouTube Shorts',  icon: '▶',  color: '#FF0000' },
  { id: 'tt',  label: 'TikTok',          icon: '♪',  color: '#69C9D0' },
  { id: 'tw',  label: 'Twitter / X',     icon: '✕',  color: '#1DA1F2' },
  { id: 'fb',  label: 'Facebook',        icon: 'f',  color: '#1877F2' },
  { id: 'dl',  label: 'Download',        icon: '⬇',  color: 'var(--muted)' },
];

function pad2(n) { return n < 10 ? '0' + n : String(n); }
function fmtDur(s) { return pad2(Math.floor(s / 60)) + ':' + pad2(s % 60); }
function fmtAgo(ts) {
  var d = Math.floor((Date.now() - ts) / 1000);
  if (d < 60) return d + 's ago';
  if (d < 3600) return Math.floor(d / 60) + 'm ago';
  return Math.floor(d / 3600) + 'h ago';
}

export default function ClipEngineTab({ isLive, addToast, streamId, creatorId, socket, roomId }) {
  var [tab, setTab]               = useState('clips');
  var [clips, setClips]           = useState(SEED_CLIPS);
  var [recording, setRecording]   = useState(false);
  var [recSecs, setRecSecs]       = useState(0);

  var vodRec = useVODRecording({ streamId: streamId, creatorId: creatorId, title: 'Live Clip' });
  var [selected, setSelected]     = useState(null);
  var [trimIn, setTrimIn]         = useState(0);
  var [trimOut, setTrimOut]       = useState(60);
  var [exporting, setExporting]   = useState(false);
  var [exported, setExported]     = useState(null);
  var [exportThumb, setExportThumb] = useState(null);
  var [exportedClipId, setExportedClipId] = useState(null);
  var [selectedFormat, setFormat] = useState('mp4-1080');
  var [sharing, setSharing]       = useState({});
  var [liveClipping, setLiveClipping] = useState(false);
  var [gallery, setGallery] = useState([]);
  var [previewClip, setPreviewClip]   = useState(null);
  var [previewTab, setPreviewTab]     = useState('audio');
  var [previewScrub, setPreviewScrub] = useState(0.15);
  var [previewPlaying, setPreviewPlaying] = useState(false);
  var [scrubDragging, setScrubDragging]   = useState(false);
  var waveCanvasRef    = useRef(null);
  var scrubTrackRef    = useRef(null);
  var recRef           = useRef(null);
  var liveClipRef      = useRef(null);
  var previewScrubRef  = useRef(0.15);
  var addToastRef      = useRef(addToast);
  addToastRef.current  = addToast;

  useEffect(function() {
    if (!recording) {
      if (recRef.current) clearInterval(recRef.current);
      return;
    }
    recRef.current = setInterval(function() {
      setRecSecs(function(n) { return n + 1; });
    }, 1000);
    return function() { clearInterval(recRef.current); };
  }, [recording]);

  useEffect(function() {
    setGallery(storeList());
  }, []);

  useEffect(function() {
    return function() { if (liveClipRef.current) clearTimeout(liveClipRef.current); };
  }, []);

  useEffect(function() {
    if (!socket) return;
    var onDone = function(data) {
      setExporting(false);
      setExported('mp4');
      setExportedClipId(data.clipId || null);
      var label = data.label || 'clip';
      if (addToastRef.current) addToastRef.current('Clip rendered: ' + label, 'success');
      setTab('share');
    };
    var onErr = function(data) {
      setExporting(false);
      if (addToastRef.current) addToastRef.current('Render failed: ' + (data.error || 'unknown error'), 'error');
    };
    socket.on('clip-render-done', onDone);
    socket.on('clip-render-error', onErr);
    return function() {
      socket.off('clip-render-done', onDone);
      socket.off('clip-render-error', onErr);
    };
  }, [socket]);

  useEffect(function() {
    if (!roomId) return;
    var tok = localStorage.getItem('sw_token') || '';
    fetch('/api/clips/' + encodeURIComponent(roomId), {
      headers: { 'Authorization': 'Bearer ' + tok }
    }).then(function(r) { return r.ok ? r.json() : null; })
      .then(function(data) {
        if (!data || !data.clips) return;
        setClips(data.clips.map(function(c) {
          // Markers are saved with a time in seconds; this page works in ms.
          var tsMs = c.ts && c.ts < 1e11 ? c.ts * 1000 : c.ts;
          return {
            id: c.id,
            title: c.label || ('Clip at ' + new Date(tsMs).toLocaleTimeString()),
            duration: 0,
            size: '—',
            ts: tsMs,
            thumbnail: '📍',
            isMarker: true,
            markedBy: c.marked_by || '',
          };
        }));
      }).catch(function() {});
  }, [roomId]);

  useEffect(function() {
    if (tab === 'gallery') {
      setGallery(storeList());
    }
  }, [tab]);

  useEffect(function() {
    if (!socket) return;
    var onClipMarked = function(data) {
      if (!data) return;
      var markerId = data.id || ('m-' + Date.now());
      var marker = {
        id: markerId,
        title: 'Clip Marker — ' + (data.label || 'Unmarked'),
        duration: 0,
        size: '—',
        ts: Date.now(),
        thumbnail: '📍',
        isMarker: true,
        pinned: true,
      };
      setClips(function(prev) { return [marker].concat(prev); });
      storePin(markerId, null, marker).then(function() {
        setGallery(storeList());
      }).catch(function() {});
      if (addToastRef.current) addToastRef.current('📍 Clip marker auto-saved to gallery: ' + (data.label || 'Unmarked'), 'success');
    }
    socket.on('clip-marked', onClipMarked);
    return function() { socket.off('clip-marked', onClipMarked); };
  }, [socket]);

  // Draw waveform on canvas whenever previewClip or previewScrub changes
  useEffect(function() {
    if (!previewClip || !waveCanvasRef.current) return;
    var canvas = waveCanvasRef.current;
    var ctx = canvas.getContext('2d');
    var W = canvas.width;
    var H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    // Seed bars from clip id for deterministic look
    var seed = 0;
    for (var ci = 0; ci < previewClip.id.length; ci++) { seed += previewClip.id.charCodeAt(ci); }
    var BAR_COUNT = 48;
    var barW = Math.floor(W / BAR_COUNT) - 1;
    var scrubX = Math.floor(previewScrub * W);
    for (var bi = 0; bi < BAR_COUNT; bi++) {
      var x = Math.floor(bi * (W / BAR_COUNT));
      // Pseudo-random height
      var h = 8 + ((seed * (bi + 7) * 31 + bi * 17) % 52);
      var past = x < scrubX;
      ctx.fillStyle = past ? '#C9A84C' : 'rgba(201,168,76,0.28)';
      ctx.fillRect(x, Math.floor((H - h) / 2), barW, h);
    }
    // Scrub handle
    ctx.fillStyle = '#fff';
    ctx.fillRect(scrubX - 1, 0, 3, H);
    ctx.beginPath();
    ctx.arc(scrubX, Math.floor(H / 2), 7, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
  }, [previewClip, previewScrub]);

  // Advance scrubber while playing
  useEffect(function() {
    if (!previewPlaying || !previewClip) return;
    var total = previewClip.duration || 60;
    var iv = setInterval(function() {
      previewScrubRef.current += 1 / total;
      setPreviewScrub(previewScrubRef.current);
      if (previewScrubRef.current >= 1) {
        clearInterval(iv);
        previewScrubRef.current = 0;
        setPreviewPlaying(false);
      }
    }, 1000);
    return function() { clearInterval(iv); };
  }, [previewPlaying, previewClip]);

  var openPreview = function(clip) {
    setPreviewClip(clip);
    previewScrubRef.current = 0.15;
    setPreviewScrub(0.15);
    setPreviewTab('audio');
    setPreviewPlaying(false);
  }

  var handleScrubClick = function(e) {
    if (!scrubTrackRef.current) return;
    var rect = scrubTrackRef.current.getBoundingClientRect();
    var ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    previewScrubRef.current = ratio;
    setPreviewScrub(ratio);
  }

  var fmtScrubTime = function(ratio, totalSecs) {
    var t = Math.floor(ratio * totalSecs);
    return fmtDur(t);
  }

  var startRec = function() {
    if (!isLive) { addToast('Start your stream before recording a clip', 'error'); return; }
    setRecording(true);
    setRecSecs(0);
    if (streamId && creatorId) vodRec.startRecording();
    addToast('🔴 Recording clip...', 'info');
  }

  var stopRec = function() {
    setRecording(false);
    var dur = recSecs;
    var sizeKB = Math.floor(dur * 260);
    var sizeMB = (sizeKB / 1024).toFixed(1);
    var id = vodRec.vodId || ('c' + Date.now());
    var clip = { id: id, title: 'Live Clip — ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), duration: dur, size: sizeMB + ' MB', ts: Date.now(), thumbnail: '🎬' };
    setClips(function(p) { return [clip].concat(p); });
    setRecSecs(0);
    if (streamId && creatorId) vodRec.stopRecording();
    addToast('Clip saved: ' + fmtDur(dur), 'success');
  }

  var startLiveClip = function() {
    if (!isLive || recording) return;
    setLiveClipping(true);
    setRecording(true);
    setRecSecs(0);
    addToast('⚡ LIVE CLIP — capturing 30s...', 'info');
    if (streamId && creatorId) vodRec.startRecording();
    liveClipRef.current = setTimeout(function() {
      if (streamId && creatorId) vodRec.stopRecording();
      setRecording(false);
      setLiveClipping(false);
      var clipId = vodRec.vodId || ('c' + Date.now());
      var clip = { id: clipId, title: 'Live Clip ' + new Date().toLocaleTimeString() + ' — 30s', duration: 30, ts: Date.now(), thumbnail: '🎬' };
      setClips(function(p) { return [clip].concat(p); });
      setRecSecs(0);
      addToast('Live Clip saved (30s)', 'success');
    }, 30000);
  }

  var openEdit = function(clip) {
    setSelected(clip);
    setTrimIn(0);
    setTrimOut(clip.duration);
    setExported(null);
    setExportThumb(null);
    setTab('edit');
  }

  var deleteClip = function(id) {
    setClips(function(p) { return p.filter(function(c) { return c.id !== id; }); });
    if (selected && selected.id === id) { setSelected(null); setTab('clips'); }
    addToast('Clip deleted', 'info');
  }

  var exportClip = function() {
    if (!socket || !selected || !selected.isMarker) {
      addToast('Select a clip marker to export', 'error');
      return;
    }
    setExporting(true);
    setExported(null);
    setExportedClipId(null);
    var thumbVal = selected ? selected.thumbnail : null;
    setExportThumb(thumbVal);
    socket.emit('clip-render', { markerId: selected.id });
  }

  var shareClip = function(pid) {
    if (pid === 'dl') {
      if (!exportedClipId) { addToast('No rendered clip to download', 'error'); return; }
      var tok = '';
      try { tok = localStorage.getItem('sw_token') || ''; } catch(_) {}
      var dlHeaders = tok ? { 'Authorization': 'Bearer ' + tok } : {};
      setSharing(function(prev) { return Object.assign({}, prev, { dl: true }); });
      fetch('/api/clips/download/' + exportedClipId, { headers: dlHeaders })
        .then(function(r) { return r.ok ? r.blob() : Promise.reject(r.status); })
        .then(function(blob) {
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = url;
          a.download = 'clip-' + exportedClipId.slice(0, 8) + '.mp4';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(function() { URL.revokeObjectURL(url); }, 60000);
          setSharing(function(prev) { return Object.assign({}, prev, { dl: false }); });
          addToast('Download started', 'success');
        })
        .catch(function() {
          setSharing(function(prev) { return Object.assign({}, prev, { dl: false }); });
          addToast('Download failed', 'error');
        });
      return;
    }
    setSharing(function(prev) { return Object.assign({}, prev, { [pid]: true }); });
    setTimeout(function() {
      setSharing(function(prev) { return Object.assign({}, prev, { [pid]: false }); });
      var plat = SHARE_PLATFORMS.find(function(p) { return p.id === pid; });
      addToast('Share to ' + (plat ? plat.label : pid) + ' — copy the download link to share', 'info');
    }, 300);
  }

  var editClip = selected;

  return (
    <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: 430 }}>

      {/* Tabs */}
      <div style={{ display: 'flex', background: 'rgba(var(--surf-rgb),.8)', borderRadius: 10, border: '1px solid var(--dim)', overflow: 'hidden' }}>
        {[['clips', '🎬 CLIPS'], ['gallery', '📌 GALLERY'], ['edit', '✂️ EDIT'], ['share', '📤 SHARE']].map(function(t) {
          var active = tab === t[0];
          return (
            <button
              key={t[0]}
              onClick={function() { setTab(t[0]); }}
              style={{ flex: 1, padding: '9px 0', background: active ? 'rgba(128,0,32,.35)' : 'transparent', border: 'none', borderBottom: active ? '2px solid var(--gold)' : '2px solid transparent', color: active ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer' }}>
              {t[1]}
            </button>
          );
        })}
      </div>

      {/* CLIPS TAB */}
      {tab === 'clips' && (
        <div>
          {/* Header with clips count badge */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, color: 'var(--muted)', letterSpacing: 1 }}>SAVED CLIPS</div>
            <div style={{ background: 'rgba(var(--gold-rgb),.15)', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 5, padding: '2px 8px', fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--gold)', letterSpacing: 1 }}>
              {clips.length} CLIPS
            </div>
          </div>

          {/* Record controls */}
          <div style={{ background: 'rgba(128,0,32,.12)', border: '1px solid ' + (recording ? '#FF1A3C66' : 'var(--dim)'), borderRadius: 10, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, color: recording ? '#FF1A3C' : 'var(--muted)' }}>
                {recording ? (liveClipping ? '⚡ LIVE CLIP' : '🔴 RECORDING') : 'RECORD CLIP'}
              </div>
              {recording && (
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--text)', marginTop: 2 }}>
                  {fmtDur(recSecs)}
                </div>
              )}
            </div>
            <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
              {isLive && !recording && (
                <button
                  onClick={startLiveClip}
                  style={{ background: 'linear-gradient(135deg,var(--gold),var(--gold-hi))', border: 'none', borderRadius: 8, padding: '8px 12px', color: 'var(--on-gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer', letterSpacing: 0.5 }}>
                  ⚡ LIVE CLIP
                </button>
              )}
              {!recording ? (
                <button
                  onClick={startRec}
                  style={{ background: 'linear-gradient(135deg,#800020,#C01838)', border: 'none', borderRadius: 8, padding: '8px 18px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                  ● REC
                </button>
              ) : (
                <button
                  onClick={stopRec}
                  style={{ background: 'rgba(230,57,70,.2)', border: '1px solid rgba(230,57,70,.5)', borderRadius: 8, padding: '8px 18px', color: '#FF6B81', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                  ■ STOP
                </button>
              )}
            </div>
          </div>

          {/* Clip list */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {clips.length === 0 && (
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--muted)', textAlign: 'center', padding: 16 }}>No clips yet — hit REC to capture a moment.</div>
            )}
            {clips.map(function(clip) {
              return (
                <div key={clip.id} style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 42, height: 42, borderRadius: 8, background: 'rgba(128,0,32,.25)', border: '1px solid color-mix(in srgb,var(--gold) 13%,transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, flexShrink: 0 }}>
                    {clip.thumbnail}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {clip.title}
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
                      <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--gold-ink)' }}>{fmtDur(clip.duration)}</span>
                      <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)' }}>{clip.size}</span>
                      <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)' }}>{fmtAgo(clip.ts)}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                    <button
                      onClick={function() {
                        var meta = { id: clip.id, title: clip.title, duration: clip.duration, size: clip.size, ts: clip.ts, thumbnail: clip.thumbnail, pinned: true };
                        storePin(clip.id, null, meta).then(function() {
                          setGallery(storeList());
                          if (addToast) addToast('📌 Pinned to gallery', 'success');
                        }).catch(function() {
                          if (addToast) addToast('Failed to pin clip', 'error');
                        });
                      }}
                      style={{ background: 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 6, padding: '5px 7px', color: 'var(--gold)', fontSize: 10, cursor: 'pointer' }}>
                      📌
                    </button>
                    <button
                      onClick={function() { openPreview(clip); }}
                      style={{ background: previewClip && previewClip.id === clip.id ? 'rgba(var(--gold-rgb),.25)' : 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 6, padding: '5px 8px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, cursor: 'pointer' }}>
                      ▶
                    </button>
                    <button
                      onClick={function() { openEdit(clip); }}
                      style={{ background: 'rgba(var(--gold-rgb),.1)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 6, padding: '5px 8px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, cursor: 'pointer' }}>
                      EDIT
                    </button>
                    <button
                      onClick={function() { deleteClip(clip.id); }}
                      style={{ background: 'rgba(230,57,70,.1)', border: '1px solid rgba(230,57,70,.3)', borderRadius: 6, padding: '5px 7px', color: '#FF6B81', fontSize: 10, cursor: 'pointer' }}>
                      🗑
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Waveform Preview Panel */}
          {previewClip && (
            <div style={{ background: 'var(--surf)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 12, padding: '14px 14px 16px', marginTop: 8 }}>

              {/* Header */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 18 }}>{previewClip.thumbnail}</span>
                  <div>
                    <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: 'var(--text)', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{previewClip.title}</div>
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--gold-ink)', letterSpacing: 1 }}>
                      {fmtScrubTime(previewScrub, previewClip.duration)} selected
                    </div>
                  </div>
                </div>
                <button
                  onClick={function() { setPreviewClip(null); setPreviewPlaying(false); }}
                  style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 16, cursor: 'pointer', lineHeight: 1, padding: '0 2px' }}>
                  ✕
                </button>
              </div>

              {/* Audio / Video / Timing tabs */}
              <div style={{ display: 'flex', gap: 2, marginBottom: 10, background: 'rgba(var(--bg-rgb),.7)', borderRadius: 7, padding: 3 }}>
                {['audio', 'video', 'timing'].map(function(t) {
                  var active = previewTab === t;
                  return (
                    <button
                      key={t}
                      onClick={function() { setPreviewTab(t); }}
                      style={{ flex: 1, padding: '5px 0', background: active ? 'rgba(var(--gold-rgb),.18)' : 'transparent', border: 'none', borderRadius: 5, color: active ? 'var(--gold)' : 'var(--muted)', fontFamily: "'DM Mono',monospace", fontSize: 8, cursor: 'pointer', letterSpacing: 1, textTransform: 'uppercase' }}>
                      {t}
                    </button>
                  );
                })}
              </div>

              {/* Waveform canvas (click to scrub) */}
              <div
                ref={scrubTrackRef}
                onClick={handleScrubClick}
                style={{ position: 'relative', cursor: 'crosshair', borderRadius: 6, overflow: 'hidden', marginBottom: 6, background: 'var(--bg)' }}>
                <canvas
                  ref={waveCanvasRef}
                  width={380}
                  height={68}
                  style={{ display: 'block', width: '100%', height: 68, borderRadius: 6 }}>
                </canvas>
              </div>

              {/* Timecode row */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)' }}>00:00</span>
                <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--gold-ink)', letterSpacing: 1 }}>
                  {fmtScrubTime(previewScrub, previewClip.duration)} / {fmtDur(previewClip.duration)}
                </span>
                <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)' }}>{fmtDur(previewClip.duration)}</span>
              </div>

              {/* Play / Edit buttons */}
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={function() { setPreviewPlaying(function(p) { return !p; }); }}
                  style={{ flex: 2, padding: '10px 0', background: previewPlaying ? 'rgba(var(--gold-rgb),.15)' : 'linear-gradient(135deg,var(--gold),var(--gold-hi))', border: previewPlaying ? '1px solid rgba(var(--gold-rgb),.4)' : 'none', borderRadius: 8, color: previewPlaying ? 'var(--gold)' : 'var(--bg)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 14, cursor: 'pointer', letterSpacing: 1 }}>
                  {previewPlaying ? '■ PAUSE' : '▶ PLAY'}
                </button>
                <button
                  onClick={function() { openEdit(previewClip); setPreviewClip(null); }}
                  style={{ flex: 1, padding: '10px 0', background: 'rgba(128,0,32,.2)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 8, color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, cursor: 'pointer', letterSpacing: 1 }}>
                  EDIT →
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* GALLERY TAB */}
      {tab === 'gallery' && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, color: 'var(--muted)', letterSpacing: 1 }}>PINNED GALLERY</div>
            <div style={{ background: 'rgba(var(--gold-rgb),.15)', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 5, padding: '2px 8px', fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--gold)', letterSpacing: 1 }}>
              {gallery.length} SAVED
            </div>
          </div>
          {gallery.length === 0 ? (
            <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px dashed rgba(var(--gold-rgb),.2)', borderRadius: 10, padding: '32px 20px', textAlign: 'center' }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>📌</div>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--muted)' }}>No pinned clips yet</div>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--dim)', marginTop: 4 }}>Hit 📌 on any clip in the Clips tab, or clip markers auto-save here</div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {gallery.map(function(clip) {
                return (
                  <div key={clip.id} style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 10, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 42, height: 42, borderRadius: 8, background: 'rgba(var(--gold-rgb),.15)', border: '1px solid rgba(var(--gold-rgb),.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, flexShrink: 0 }}>
                      {clip.thumbnail || '🎬'}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {clip.title}
                      </div>
                      <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
                        <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--gold-ink)' }}>{fmtDur(clip.duration || 0)}</span>
                        <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)' }}>{clip.size || '—'}</span>
                        <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)' }}>{fmtAgo(clip.ts || Date.now())}</span>
                      </div>
                    </div>
                    <button
                      onClick={function() {
                        storeDelete(clip.id).then(function() {
                          setGallery(storeList());
                          if (addToast) addToast('Removed from gallery', 'info');
                        }).catch(function() {});
                      }}
                      style={{ background: 'rgba(230,57,70,.1)', border: '1px solid rgba(230,57,70,.3)', borderRadius: 6, padding: '5px 7px', color: '#FF6B81', fontSize: 10, cursor: 'pointer', flexShrink: 0 }}>
                      🗑
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* EDIT TAB */}
      {tab === 'edit' && (
        <div>
          {!editClip ? (
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--muted)', textAlign: 'center', padding: 16 }}>
              Select a clip from the Clips tab to edit.
            </div>
          ) : (
            <div>
              {/* Preview area */}
              <div style={{ background: 'var(--bg)', border: '1px solid var(--dim)', borderRadius: 10, padding: 16, textAlign: 'center', minHeight: 100, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 12 }}>
                <div style={{ fontSize: 40 }}>{editClip.thumbnail}</div>
                <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, color: 'var(--text)' }}>{editClip.title}</div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--gold-ink)' }}>
                  {fmtDur(trimIn)} → {fmtDur(trimOut)}  ({fmtDur(trimOut - trimIn)} selected)
                </div>
              </div>

              {/* Trim sliders */}
              <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '12px 14px', marginBottom: 12 }}>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1, marginBottom: 10 }}>TRIM HANDLES</div>

                {/* Timeline bar */}
                <div style={{ position: 'relative', height: 28, marginBottom: 14 }}>
                  <div style={{ position: 'absolute', top: 10, left: 0, right: 0, height: 8, background: 'var(--dim)', borderRadius: 4 }} />
                  <div style={{ position: 'absolute', top: 10, left: (trimIn / editClip.duration * 100) + '%', right: (100 - trimOut / editClip.duration * 100) + '%', height: 8, background: 'linear-gradient(90deg,#800020,var(--gold))', borderRadius: 4 }} />
                  {/* In handle */}
                  <div
                    style={{ position: 'absolute', top: 5, left: 'calc(' + (trimIn / editClip.duration * 100) + '% - 9px)', width: 18, height: 18, background: 'var(--gold)', borderRadius: 4, cursor: 'ew-resize', border: '2px solid var(--text)', zIndex: 2 }}
                    onMouseDown={function(e) {
                      var bar = e.currentTarget.parentNode.getBoundingClientRect();
                      var move = function(ev) {
                        var pct = Math.max(0, Math.min(1, (ev.clientX - bar.left) / bar.width));
                        var newIn = Math.floor(pct * editClip.duration);
                        setTrimIn(Math.min(newIn, trimOut - 1));
                      }
                      var up = function() { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); }
                      window.addEventListener('mousemove', move);
                      window.addEventListener('mouseup', up);
                    }}
                  />
                  {/* Out handle */}
                  <div
                    style={{ position: 'absolute', top: 5, left: 'calc(' + (trimOut / editClip.duration * 100) + '% - 9px)', width: 18, height: 18, background: 'var(--gold)', borderRadius: 4, cursor: 'ew-resize', border: '2px solid var(--text)', zIndex: 2 }}
                    onMouseDown={function(e) {
                      var bar = e.currentTarget.parentNode.getBoundingClientRect();
                      var move = function(ev) {
                        var pct = Math.max(0, Math.min(1, (ev.clientX - bar.left) / bar.width));
                        var newOut = Math.ceil(pct * editClip.duration);
                        setTrimOut(Math.max(newOut, trimIn + 1));
                      }
                      var up = function() { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); }
                      window.addEventListener('mousemove', move);
                      window.addEventListener('mouseup', up);
                    }}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)' }}>IN</div>
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--text)' }}>{fmtDur(trimIn)}</div>
                  </div>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)' }}>DURATION</div>
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--gold-ink)' }}>{fmtDur(trimOut - trimIn)}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)' }}>OUT</div>
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--text)' }}>{fmtDur(trimOut)}</div>
                  </div>
                </div>
              </div>

              {/* Export format */}
              <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '12px 14px' }}>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1, marginBottom: 8 }}>EXPORT FORMAT</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 10 }}>
                  {EXPORT_FORMATS.map(function(fmt) {
                    var active = selectedFormat === fmt.id;
                    return (
                      <button
                        key={fmt.id}
                        onClick={function() { setFormat(fmt.id); }}
                        style={{ background: active ? 'rgba(128,0,32,.3)' : 'rgba(var(--bg-rgb),.6)', border: '1px solid ' + (active ? 'color-mix(in srgb,var(--gold) 33%,transparent)' : 'var(--dim)'), borderRadius: 6, padding: '7px 10px', color: active ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                        <span>{fmt.icon} {fmt.label}</span>
                        <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: active ? 'color-mix(in srgb,var(--gold) 60%,transparent)' : 'color-mix(in srgb,var(--muted) 40%,transparent)' }}>{fmt.size}</span>
                      </button>
                    );
                  })}
                </div>
                <button
                  onClick={exportClip}
                  disabled={exporting || (trimOut - trimIn) < 1}
                  style={{ width: '100%', padding: '10px', background: exporting ? 'rgba(128,0,32,.3)' : 'linear-gradient(135deg,#800020,#C01838)', border: 'none', borderRadius: 8, color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, cursor: exporting ? 'not-allowed' : 'pointer', opacity: exporting ? 0.7 : 1 }}>
                  {exporting ? '⚙️ EXPORTING...' : '📦 EXPORT CLIP'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SHARE TAB */}
      {tab === 'share' && (
        <div>
          {!exported ? (
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--muted)', textAlign: 'center', padding: 16 }}>
              Export a clip first — go to Edit tab, trim, and hit Export.
            </div>
          ) : (
            <div>
              <div style={{ background: 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 10, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <div style={{ fontSize: 18 }}>{exportThumb ? exportThumb : '✅'}</div>
                <div>
                  <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: 'var(--gold-ink)' }}>Clip ready to share</div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)' }}>
                    {(EXPORT_FORMATS.find(function(f) { return f.id === exported; }) || {}).label || exported} · {editClip ? fmtDur(trimOut - trimIn) : '—'}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {SHARE_PLATFORMS.map(function(plat) {
                  var isSh = Boolean(sharing[plat.id]);
                  return (
                    <button
                      key={plat.id}
                      onClick={function() { shareClip(plat.id); }}
                      disabled={isSh}
                      style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', background: isSh ? 'color-mix(in srgb,' + plat.color + ' 13%,transparent)' : 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (isSh ? 'color-mix(in srgb,' + plat.color + ' 40%,transparent)' : 'var(--dim)'), borderRadius: 10, cursor: isSh ? 'not-allowed' : 'pointer', opacity: isSh ? 0.8 : 1 }}>
                      <div style={{ width: 34, height: 34, borderRadius: 8, background: 'color-mix(in srgb,' + plat.color + ' 13%,transparent)', border: '1px solid ' + 'color-mix(in srgb,' + plat.color + ' 27%,transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, color: plat.color, fontWeight: 700, flexShrink: 0 }}>
                        {plat.icon}
                      </div>
                      <div style={{ flex: 1, textAlign: 'left' }}>
                        <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, color: isSh ? plat.color : 'var(--text)' }}>{plat.label}</div>
                      </div>
                      <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, color: isSh ? plat.color : 'var(--muted)' }}>
                        {isSh ? '...' : plat.id === 'dl' ? '⬇ SAVE' : '→ SHARE'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

    </div>
  );
}
