import React, { useState, useEffect, useRef } from 'react';
import { openMedia, warmUp, explain, partialNote } from '../media.js';
import SelectSheet from './SelectSheet.jsx';
import * as audioPro from '../audioPro.js';

var QUALITY_PRESETS = [
  { id: '4k',    label: '4K',    width: 3840, height: 2160, frameRate: 30,  bitrate: 20000000 },
  { id: '1080p', label: '1080p', width: 1920, height: 1080, frameRate: 60,  bitrate:  8000000 },
  { id: '720p',  label: '720p',  width: 1280, height:  720, frameRate: 30,  bitrate:  4500000 },
  { id: '480p',  label: '480p',  width:  854, height:  480, frameRate: 30,  bitrate:  2000000 },
  { id: '360p',  label: '360p',  width:  640, height:  360, frameRate: 24,  bitrate:  1000000 },
];

export default function MediaConfigPanel({ onClose, onApply, addToast }) {
  var [cameras,       setCameras]       = useState([]);
  var [microphones,   setMicrophones]   = useState([]);
  var [speakers,      setSpeakers]      = useState([]);
  var [speakerId,      setSpeakerId]     = useState('');
  var [camId,         setCamId]         = useState('');
  var [micId,         setMicId]         = useState('');
  var [quality,       setQuality]       = useState('720p');
  var [noiseSup,      setNoiseSup]      = useState(true);
  var [echoCan,       setEchoCan]       = useState(true);
  var [autoGain,      setAutoGain]      = useState(true);
  var [pro,           setPro]           = useState(function() { return audioPro.load(); });
  var [facingFront,   setFacingFront]   = useState(true);
  var [previewStream, setPreviewStream] = useState(null);
  var [micLevel,      setMicLevel]      = useState(0);
  var [previewError,  setPreviewError]  = useState('');
  var [loading,       setLoading]       = useState(false);
  var [tab,           setTab]           = useState('camera');
  var [bgMode,      setBgMode]      = useState('none');
  var [bgImageUrl,  setBgImageUrl]  = useState('');

  var videoRef         = useRef(null);
  var analyserRef      = useRef(null);
  var animRef          = useRef(null);
  var audioCtxRef      = useRef(null);
  var levelInterval    = useRef(null);
  var previewStreamRef = useRef(null);
  var cancelPreviewRef = useRef(null);

  // Enumerate devices
  useEffect(function() {
    var loadDevices = async function() {
      try {
        // Request permission first so labels are populated
        await warmUp({ video: true, audio: true });
      } catch(e) {
        // permission may already be granted
      }
      try {
        var devices = await navigator.mediaDevices.enumerateDevices();
        var cams = devices.filter(function(d) { return d.kind === 'videoinput'; });
        var mics = devices.filter(function(d) { return d.kind === 'audioinput'; });
        var spks = devices.filter(function(d) { return d.kind === 'audiooutput'; });
        setCameras(cams);
        setMicrophones(mics);
        setSpeakers(spks);
        if (cams.length > 0 && !camId) setCamId(cams[0].deviceId);
        if (mics.length > 0 && !micId) setMicId(mics[0].deviceId);
      } catch(e) {
        setPreviewError('Could not enumerate devices: ' + e.message);
      }
    }
    loadDevices();
    return function() {
      stopPreview();
    };
  }, []);

  // Start preview when camId or quality changes
  useEffect(function() {
    if (tab === 'camera') startPreview();
    return stopPreview;
  }, [camId, micId, quality, noiseSup, echoCan, autoGain, pro.on, facingFront, tab]);

  var stopPreview = function() {
    if (cancelPreviewRef.current) { cancelPreviewRef.current(); cancelPreviewRef.current = null; }
    if (animRef.current) cancelAnimationFrame(animRef.current);
    if (levelInterval.current) clearInterval(levelInterval.current);
    if (audioCtxRef.current) { audioCtxRef.current.close().catch(function(){}); audioCtxRef.current = null; }
    if (previewStreamRef.current) {
      previewStreamRef.current.getTracks().forEach(function(t) { t.stop(); });
      previewStreamRef.current = null;
      setPreviewStream(null);
    }
  }

  var startPreview = async function() {
    stopPreview();
    setPreviewError('');
    setLoading(true);
    var cancelled = false;
    cancelPreviewRef.current = function() { cancelled = true; };
    var preset = QUALITY_PRESETS.find(function(p) { return p.id === quality; }) || QUALITY_PRESETS[2];
    var videoConstraints = {
      width:     { ideal: preset.width },
      height:    { ideal: preset.height },
      frameRate: { ideal: preset.frameRate },
    };
    if (camId) {
      videoConstraints.deviceId = { exact: camId };
    } else {
      videoConstraints.facingMode = facingFront ? 'user' : 'environment';
    }
    var audioConstraints = audioPro.audioConstraints({ noiseSup: noiseSup, echoCan: echoCan, autoGain: autoGain }, pro, micId);

    try {
      var got = await openMedia({ video: videoConstraints, audio: audioConstraints });
      var stream = got.stream;
      setPreviewError(partialNote(got));
      if (cancelled) { stream.getTracks().forEach(function(t) { t.stop(); }); setLoading(false); return; }
      previewStreamRef.current = stream;
      setPreviewStream(stream);
      setLoading(false);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.muted = true;
      }
      startMicMeter(stream);
    } catch(e) {
      setLoading(false);
      setPreviewError(explain(e.reason || 'other', 'camera and mic'));
      if (addToast) addToast(explain(e.reason || 'other', 'camera and mic'), 'error');
    }
  }

  var startMicMeter = function(stream) {
    try {
      var AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      var ctx = new AudioContext();
      audioCtxRef.current = ctx;
      var source = ctx.createMediaStreamSource(stream);
      var analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;
      var buf = new Uint8Array(analyser.frequencyBinCount);
      levelInterval.current = setInterval(function() {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(buf);
        var sum = 0;
        for (var i = 0; i < buf.length; i++) sum += buf[i];
        var avg = Math.floor((sum / buf.length) / 255 * 100);
        setMicLevel(avg);
      }, 60);
    } catch(e) {
      // audio meter not critical
    }
  }

  var handleApply = function() {
    var preset = QUALITY_PRESETS.find(function(p) { return p.id === quality; }) || QUALITY_PRESETS[2];
    // Stop the preview stream before closing — OctCell will acquire its own stream
    // using the config settings (passing the stream here causes it to be killed on unmount)
    stopPreview();
    var config = {
      camId:       camId,
      micId:       micId,
      quality:     quality,
      preset:      preset,
      noiseSup:    noiseSup,
      echoCan:     echoCan,
      autoGain:    autoGain,
      audioPro:    audioPro.save(pro),
      facingFront: facingFront,
      bgMode:       bgMode,
      bgImageUrl:   bgImageUrl,
    };
    if (onApply) onApply(config);
    if (addToast) addToast('Media config applied ✓', 'success');
    if (onClose) onClose();
  }

  var levelColor = micLevel > 70 ? '#FF1A3C' : micLevel > 40 ? '#12897C' : 'var(--gold)';

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(var(--bg-rgb),.92)', zIndex: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ width: '100%', maxWidth: 420, background: 'var(--bg)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 14, overflow: 'hidden', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}>

        {/* Header */}
        <div style={{ background: 'linear-gradient(135deg,rgba(var(--gold-rgb),.12),rgba(128,0,32,.15))', padding: '14px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
          <div>
            <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 16, color: 'var(--gold-ink)', letterSpacing: 1.5 }}>⚙ MEDIA CONFIG</div>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)' }}>Camera · Microphone · Quality</div>
          </div>
          <button onClick={onClose} style={{ background: 'rgba(255,26,60,.15)', border: '1px solid rgba(255,26,60,.35)', borderRadius: 8, width: 32, height: 32, color: '#FF6B81', fontFamily: "'DM Mono',monospace", fontSize: 14, cursor: 'pointer' }}>✕</button>
        </div>

        {/* Sub-tabs */}
        <div style={{ display: 'flex', borderBottom: '1px solid var(--dim)', flexShrink: 0 }}>
          {[['camera','📷 CAMERA'],['audio','🎙 AUDIO'],['quality','📶 QUALITY'],['background','🖼️ BACKGROUND']].map(function(t) {
            var active = tab === t[0];
            return (
              <button key={t[0]} onClick={function() { setTab(t[0]); }}
                style={{ flex: 1, padding: '10px 0', background: active ? 'rgba(var(--gold-rgb),.1)' : 'transparent', border: 'none', borderBottom: active ? '2px solid var(--gold)' : '2px solid transparent', color: active ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer' }}>
                {t[1]}
              </button>
            );
          })}
        </div>

        <div style={{ overflowY: 'auto', padding: '14px', display: 'flex', flexDirection: 'column', gap: 12, flex: 1 }}>

          {/* CAMERA TAB */}
          {tab === 'camera' && (
            <>
              {/* Preview */}
              <div style={{ position: 'relative', borderRadius: 10, overflow: 'hidden', background: 'var(--bg)', aspectRatio: '16/9', border: '1px solid var(--dim)' }}>
                {loading && (
                  <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <div style={{ width: 32, height: 32, border: '3px solid color-mix(in srgb,var(--gold) 20%,transparent)', borderTopColor: 'var(--gold)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                  </div>
                )}
                {previewError && previewStream && previewStream.getVideoTracks().length > 0 && (
                  <div style={{ position: 'absolute', top: 6, left: 6, right: 6, zIndex: 1, fontFamily: "'DM Mono',monospace", fontSize: 9, color: '#fff', background: 'rgba(0,0,0,.55)', borderRadius: 4, padding: '3px 8px', textAlign: 'center' }}>{previewError}</div>
                )}
                {previewError && !(previewStream && previewStream.getVideoTracks().length > 0) && (
                  <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                    <div style={{ fontSize: 28 }}>🚫</div>
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: '#FF6B81', textAlign: 'center', padding: '0 16px' }}>{previewError}</div>
                  </div>
                )}
                <video ref={videoRef} autoPlay playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover', display: previewStream && previewStream.getVideoTracks().length ? 'block' : 'none' }} />
                {/* Resolution badge */}
                {previewStream && (
                  <div style={{ position: 'absolute', top: 8, left: 8, background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 4, padding: '2px 6px', fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--gold)' }}>
                    {quality.toUpperCase()}
                  </div>
                )}
                {/* Flip button */}
                <button onClick={function() { setFacingFront(function(f) { return !f; }); }}
                  style={{ position: 'absolute', top: 8, right: 8, background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 6, padding: '4px 8px', color: 'var(--text)', fontFamily: "'DM Mono',monospace", fontSize: 9, cursor: 'pointer' }}>
                  🔄 FLIP
                </button>
              </div>

              {/* Camera selector */}
              <div>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 4 }}>CAMERA</div>
                {cameras.length === 0 ? (
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: '#FF6B81' }}>No cameras detected</div>
                ) : (
                  <SelectSheet
                value={camId}
                options={cameras.map(function(c, i) { return { value: c.deviceId, label: c.label || 'Camera ' + (i + 1) }; })}
                onChange={function(v) { setCamId(v); }}
                style={{ width: '100%' }}
              />
                )}
              </div>

              {/* Facing mode (mobile) */}
              <div style={{ display: 'flex', gap: 6 }}>
                {[['user','Front 🤳'],['environment','Rear 📷']].map(function(fm) {
                  var active = (fm[0] === 'user') === facingFront;
                  return (
                    <button key={fm[0]} onClick={function() { setFacingFront(fm[0] === 'user'); setCamId(''); }}
                      style={{ flex: 1, padding: '7px', background: active ? 'rgba(var(--gold-rgb),.15)' : 'rgba(var(--surf-rgb),.7)', border: '1px solid ' + (active ? 'rgba(var(--gold-rgb),.5)' : 'var(--dim)'), borderRadius: 7, color: active ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer' }}>
                      {fm[1]}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {/* AUDIO TAB */}
          {tab === 'audio' && (
            <>
              {/* Mic selector */}
              <div>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 4 }}>MICROPHONE</div>
                {microphones.length === 0 ? (
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: '#FF6B81' }}>No microphones detected</div>
                ) : (
                  <SelectSheet
                value={micId}
                options={microphones.map(function(m, i) { return { value: m.deviceId, label: m.label || 'Microphone ' + (i + 1) }; })}
                onChange={function(v) { setMicId(v); }}
                style={{ width: '100%' }}
              />
                )}
              </div>

              {/* Mic level meter */}
              <div>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 6 }}>MIC LEVEL</div>
                <div style={{ background: 'var(--bg)', border: '1px solid var(--dim)', borderRadius: 6, height: 20, overflow: 'hidden', position: 'relative' }}>
                  <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: micLevel + '%', background: 'linear-gradient(90deg,' + 'color-mix(in srgb,' + levelColor + ' 53%,transparent),' + levelColor + ')', borderRadius: 6, transition: 'width 60ms' }} />
                  <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--text)' }}>{micLevel}%</div>
                </div>
                {micLevel > 70 && <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: '#FF1A3C', marginTop: 3 }}>⚠ Clipping — lower your mic gain</div>}
              </div>

              {/* Speaker selector */}
              {speakers.length > 0 && (
                <div>
                  <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 4 }}>SPEAKER OUTPUT</div>
                  <SelectSheet
                value={speakerId}
                options={speakers.map(function(s, i) { return { value: s.deviceId, label: s.label || 'Speaker ' + (i + 1) }; })}
                onChange={function(v) { setSpeakerId(v); }}
                style={{ width: '100%' }}
              />
                </div>
              )}

              {/* Audio Pro: music-grade mic (audioPro.js) */}
              <div data-testid="audio-pro" style={{ background: pro.on ? 'rgba(var(--gold-rgb),.10)' : 'rgba(var(--surf-rgb),.7)', border: '1px solid ' + (pro.on ? 'rgba(var(--gold-rgb),.55)' : 'var(--dim)'), borderRadius: 10, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div>
                    <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, color: 'var(--text)' }}>🎚 AUDIO PRO</div>
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', marginTop: 2 }}>Stereo, high bitrate, no processing. For music, DJ sets, instruments and good mics.</div>
                  </div>
                  <button data-testid="audio-pro-toggle" onClick={function() { setPro(function(p) { return { on: !p.on, kbps: p.kbps }; }); }}
                    style={{ background: pro.on ? 'var(--gold)' : 'rgba(var(--surf-rgb),.5)', border: '1px solid ' + (pro.on ? 'var(--gold)' : 'var(--dim)'), borderRadius: 20, padding: '5px 14px', color: pro.on ? 'var(--bg)' : 'var(--muted)', fontFamily: "'DM Mono',monospace", fontSize: 9, fontWeight: 700, cursor: 'pointer', minWidth: 52 }}>
                    {pro.on ? 'ON' : 'OFF'}
                  </button>
                </div>
                {pro.on && (
                  <>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {audioPro.BITRATES.map(function(k) {
                        var active = pro.kbps === k;
                        return (
                          <button key={k} data-testid={'audio-pro-kbps-' + k} onClick={function() { setPro({ on: true, kbps: k }); }}
                            style={{ flex: 1, padding: '6px 0', background: active ? 'rgba(var(--gold-rgb),.2)' : 'rgba(var(--surf-rgb),.6)', border: '1px solid ' + (active ? 'rgba(var(--gold-rgb),.6)' : 'var(--dim)'), borderRadius: 6, color: active ? 'var(--gold)' : 'var(--muted)', fontFamily: "'DM Mono',monospace", fontSize: 9, cursor: 'pointer' }}>
                            {k} kbps
                          </button>
                        );
                      })}
                    </div>
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--gold-hi)', lineHeight: 1.5 }}>
                      🎧 Wear headphones: echo cancellation is off, so speakers will feed back into your mic. Uses about {pro.kbps} kbps of upload for audio.
                    </div>
                  </>
                )}
              </div>

              {/* Audio processing toggles */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, opacity: pro.on ? 0.45 : 1, pointerEvents: pro.on ? 'none' : 'auto' }}>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)' }}>AUDIO PROCESSING{pro.on ? ' (OFF IN AUDIO PRO)' : ''}</div>
                {[
                  ['Noise Suppression', noiseSup, setNoiseSup, 'var(--gold)'],
                  ['Echo Cancellation', echoCan, setEchoCan, 'var(--gold)'],
                  ['Auto Gain Control', autoGain, setAutoGain, 'var(--gold)'],
                ].map(function(item) {
                  return (
                    <div key={item[0]} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(var(--surf-rgb),.7)', border: '1px solid var(--dim)', borderRadius: 8, padding: '8px 12px' }}>
                      <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, color: 'var(--text)' }}>{item[0]}</span>
                      <button onClick={function() { item[2](function(v) { return !v; }); }}
                        style={{ background: item[1] ? 'color-mix(in srgb,' + item[3] + ' 13%,transparent)' : 'rgba(var(--surf-rgb),.5)', border: '1px solid ' + (item[1] ? 'color-mix(in srgb,' + item[3] + ' 40%,transparent)' : 'var(--dim)'), borderRadius: 20, padding: '4px 12px', color: item[1] ? item[3] : 'var(--muted)', fontFamily: "'DM Mono',monospace", fontSize: 8, cursor: 'pointer', minWidth: 48 }}>
                        {item[1] ? 'ON' : 'OFF'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* QUALITY TAB */}
          {tab === 'quality' && (
            <>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)' }}>VIDEO QUALITY PRESET</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {QUALITY_PRESETS.map(function(p) {
                  var active = quality === p.id;
                  var mbps   = Math.floor(p.bitrate / 1000000 * 10) / 10;
                  return (
                    <button key={p.id} onClick={function() { setQuality(p.id); }}
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: active ? 'rgba(var(--gold-rgb),.1)' : 'rgba(var(--surf-rgb),.7)', border: '1px solid ' + (active ? 'rgba(var(--gold-rgb),.45)' : 'var(--dim)'), borderRadius: 9, padding: '10px 14px', cursor: 'pointer', textAlign: 'left' }}>
                      <div>
                        <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 14, color: active ? 'var(--gold)' : 'var(--text)' }}>{p.label}</div>
                        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)' }}>{p.width}×{p.height} · {p.frameRate}fps</div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: active ? 'var(--gold)' : 'var(--muted)' }}>{mbps} Mbps</div>
                        {active && <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--gold-ink)' }}>✓ SELECTED</div>}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Bandwidth advisory */}
              <div style={{ background: 'rgba(var(--gold-rgb),.06)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 8, padding: '8px 12px' }}>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--gold-ink)', marginBottom: 4 }}>BANDWIDTH GUIDE</div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', lineHeight: 1.6 }}>
                  360p → 1 Mbps upload<br />
                  480p → 2 Mbps upload<br />
                  720p → 5 Mbps upload<br />
                  1080p → 10 Mbps upload<br />
                  4K → 25 Mbps upload
                </div>
              </div>
            </>
          )}

          {/* BACKGROUND TAB */}
          {tab === 'background' && (
            <>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)' }}>VIRTUAL BACKGROUND</div>
              <div style={{ display: 'flex', gap: 8 }}>
                {[['none','None'],['blur','Blur']].map(function(o) {
                  var active = bgMode === o[0];
                  return (
                    <button key={o[0]} onClick={function() { setBgMode(o[0]); }}
                      style={{ flex: 1, padding: '10px 14px', background: active ? 'rgba(var(--gold-rgb),.15)' : 'rgba(var(--surf-rgb),.7)', border: '1px solid ' + (active ? 'rgba(var(--gold-rgb),.5)' : 'var(--dim)'), borderRadius: 8, color: active ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                      {o[1]}
                    </button>
                  );
                })}
              </div>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginTop: 4 }}>CUSTOM IMAGE URL</div>
              <input
                type="text"
                value={bgImageUrl}
                onChange={function(e) { setBgImageUrl(e.target.value); }}
                placeholder="https://..."
                style={{ width: '100%', background: 'var(--bg)', border: '1px solid var(--dim)', borderRadius: 7, padding: '8px 10px', color: 'var(--text)', fontFamily: "'DM Mono',monospace", fontSize: 9 }}
              />
              <button
                onClick={function() { if (bgImageUrl) setBgMode('image'); }}
                style={{ padding: '8px 12px', background: bgMode === 'image' ? 'rgba(var(--gold-rgb),.15)' : 'rgba(var(--surf-rgb),.7)', border: '1px solid ' + (bgMode === 'image' ? 'rgba(var(--gold-rgb),.5)' : 'var(--dim)'), borderRadius: 8, color: bgMode === 'image' ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer' }}>
                Use Image
              </button>
            </>
          )}
        </div>

        {/* Footer buttons */}
        <div style={{ padding: '12px 14px', borderTop: '1px solid var(--dim)', display: 'flex', gap: 8, flexShrink: 0 }}>
          <button onClick={startPreview}
            style={{ flex: 1, padding: '9px', background: 'rgba(var(--gold-rgb),.1)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 8, color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer' }}>
            🔄 TEST
          </button>
          <button onClick={handleApply}
            style={{ flex: 2, padding: '9px', background: 'linear-gradient(135deg,rgba(var(--gold-rgb),.25),rgba(128,0,32,.25))', border: '1px solid rgba(var(--gold-rgb),.5)', borderRadius: 8, color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
            ✓ APPLY &amp; CLOSE
          </button>
        </div>

      </div>
    </div>
  );
}
