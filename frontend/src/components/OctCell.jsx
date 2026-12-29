import VoiceViz, { VIZ_STYLES, myViz, saveViz } from './VoiceViz';
import React, { useEffect, useRef, useState } from 'react';
import * as audioPro from '../audioPro.js';
import { openMedia, explain, partialNote } from '../media.js';

// Audio Pro comes from the applied media config, else this device's saved choice.
function _audioProOf(mediaConfig) { return mediaConfig && mediaConfig.audioPro ? mediaConfig.audioPro : audioPro.load(); }

var OCT = 'polygon(29% 0%,71% 0%,100% 29%,100% 71%,71% 100%,29% 100%,0% 71%,0% 29%)';

var _PP_ANIM =
  '@keyframes ppSplat{0%{transform:scale(0) rotate(-20deg);opacity:1}60%{transform:scale(1.3) rotate(5deg);opacity:1}100%{transform:scale(1.1) rotate(0deg);opacity:.9}}' +
  '@keyframes ppJailBar{0%{transform:scaleY(0)}100%{transform:scaleY(1)}}' +
  '@keyframes ppFreeze{0%{opacity:0}100%{opacity:.7}}' +
  '@keyframes ppHotSeat{0%,100%{box-shadow:0 0 24px #ff6a00}50%{box-shadow:0 0 48px #ff6a00,0 0 80px #ee0979}}' +
  '@keyframes ppCrown{0%{transform:translateY(-8px) scale(.8);opacity:0}60%{transform:translateY(2px) scale(1.1);opacity:1}100%{transform:translateY(0) scale(1);opacity:1}}' +
  '@keyframes ppEject{0%{transform:translateY(0) scale(1);opacity:1}100%{transform:translateY(-120%) scale(.4);opacity:0}}';

export function stageRoleLabel(isHost, role) {
  if (isHost || role === 'host') return 'Host';
  if (role === 'cohost' || role === 'co-host') return 'Co-host';
  if (role === 'mod' || role === 'moderator') return 'Mod';
  return 'Guest';
}

function OctCell({ guest, sz, fill, handRaised, isHost, fadesMode, branding, onTap, socket, roomId, userId, rtcManager, mediaConfig, isMuted, isCamOff, onMuteToggle, onCamToggle, onCameraTrack, giftTotal, activeEffect, onPowerPlay, isScreenSharing, remoteQuality, mirrorOverride, remoteVolume, crew, radio, onRadio, tileLabel }) {
  var videoRef       = useRef(null);
  var analyserRef    = useRef(null);
  var animRef        = useRef(null);
  var audioCtxRef    = useRef(null);
  var streamRef      = useRef(null);
  var flyTimersRef   = useRef(new Set());
  var isMutedRef     = useRef(isMuted);
  var onlineRef      = useRef(false);
  var remoteCamOffRef = useRef(false);
  var speakHoldRef    = useRef(null);
  var speakingLiveRef = useRef(false);
  var [speaking,     setSpeaking]     = useState(false);
  var [online,       setOnline]       = useState(false);
  var [loading,      setLoading]      = useState(false);
  var [connQuality,  setConnQuality]  = useState('green');
  var [eqBars,       setEqBars]       = useState([0,0,0,0,0,0,0,0]);
  var [camError,     setCamError]     = useState('');
  var [camNote,      setCamNote]      = useState(''); // e.g. "Mic only — no camera found"
  var [hasVideo,     setHasVideo]     = useState(true);
  var [streamReady,  setStreamReady]  = useState(false);
  var [retryCount,   setRetryCount]   = useState(0);
  var [flyReactions, setFlyReactions] = useState([]);
  var [sendTransportKey, setSendTransportKey] = useState(0);
  var [subscribeKey, setSubscribeKey] = useState(0);
  var [facingFront,  setFacingFront]  = useState(true);
  var [reconnecting,   setReconnecting]   = useState(false);
  var [sendStats,      setSendStats]      = useState(null); // { bitratekbps, rttMs } for HUD
  var [autoQuality,    setAutoQuality]    = useState('high'); // 'high' | 'medium' | 'low'
  var redSamplesRef    = useRef(0);
  var greenSamplesRef  = useRef(0);
  // Viewer-side "silence this speaker" — only affects this device's playback.
  var [localSilenced, setLocalSilenced] = useState(false);
  var localSilencedRef = useRef(false);
  var remoteVolumeRef  = useRef(remoteVolume !== undefined && remoteVolume !== null ? remoteVolume : 1);

  var size      = fill ? null : (sz || 200);
  var guestId   = guest && guest.guestId ? guest.guestId : (guest && guest.userId ? guest.userId : 'unknown');
  var guestName = guest && guest.username ? guest.username : guestId;
  var isOwnCell = guestId === userId;
  // Your visualizer style (camera off): kept on this device and told to the room.
  var [ownViz, setOwnViz] = useState(myViz);
  useEffect(function() {
    if (isOwnCell && socket && roomId) socket.emit('set-visualizer', { style: ownViz });
  }, [isOwnCell, socket, roomId, ownViz]);
  var nextViz = function(e) {
    e.stopPropagation();
    var i = VIZ_STYLES.findIndex(function(x) { return x[0] === ownViz; });
    var v = VIZ_STYLES[(i + 1) % VIZ_STYLES.length][0];
    saveViz(v); setOwnViz(v);
  };
  var vizStyle = isOwnCell ? ownViz : ((guest && guest.viz) || 'ring');
  var color     = fadesMode && guest && guest.teamColor ? guest.teamColor : (branding && branding.gold ? branding.gold : 'var(--gold)');

  // Own cell: acquire camera immediately (no rtcManager dependency)
  useEffect(function() {
    if (!isOwnCell) return;
    var cancelled = false;
    setLoading(true);
    setCamError('');
    setCamNote('');
    setStreamReady(false);

    // Stop any existing stream when mediaConfig changes
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(function(t) { t.stop(); });
      streamRef.current = null;
    }

    var initCamera = async function() {
      try {
        var preset = mediaConfig && mediaConfig.preset ? mediaConfig.preset : { width: 1280, height: 720, frameRate: 30 };
        var videoConstraints = {
          width:     { ideal: preset.width },
          height:    { ideal: preset.height },
          frameRate: { ideal: preset.frameRate },
        };
        if (mediaConfig && mediaConfig.camId) {
          videoConstraints.deviceId = { exact: mediaConfig.camId };
        } else {
          videoConstraints.facingMode = !facingFront ? 'environment' : 'user';
        }
        var audioConstraints = audioPro.audioConstraints(mediaConfig, _audioProOf(mediaConfig), mediaConfig && mediaConfig.micId);

        var stream;
        if (mediaConfig && mediaConfig.stream && mediaConfig.stream.active) {
          stream = mediaConfig.stream;
        } else {
          // Keeps whatever the person allows: mic only, camera only, or both.
          var got = await openMedia({ video: videoConstraints, audio: audioConstraints });
          stream = got.stream;
          if (!cancelled) setCamNote(partialNote(got));
        }
        if (!cancelled) setHasVideo(stream.getVideoTracks().length > 0);

        if (cancelled) { stream.getTracks().forEach(function(t) { t.stop(); }); return; }
        streamRef.current = stream;

        // onCameraTrack only records the track. Don't swap it into the live
        // producer there: the publish effect below republishes this stream,
        // and closing the old producer would stop a track swapped into it.
        if (onCameraTrack) {
          var vt = stream.getVideoTracks()[0];
          if (vt) {
            if ('contentHint' in vt) vt.contentHint = 'motion';
            onCameraTrack(vt);
            // Detect unexpected camera loss (e.g. USB disconnect, permission revoke)
            vt.addEventListener('ended', function() {
              if (!cancelled) {
                setCamError('Camera disconnected');
                setOnline(false);
                setStreamReady(false);
              }
            });
          }
        }

        if (videoRef.current) {
          videoRef.current.muted = true;
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(function() {});
        }

        setLoading(false);
        setOnline(true);
        initAnalyser(stream);
        setStreamReady(true);

        if (isMuted) {
          stream.getAudioTracks().forEach(function(t) { t.enabled = false; });
        }
        if (isCamOff) {
          stream.getVideoTracks().forEach(function(t) { t.enabled = false; });
        }

      } catch(e) {
        if (!cancelled) {
          setLoading(false);
          setCamError(explain(e.reason || 'other', 'camera and mic'));
          console.error('[OctCell] getUserMedia error:', e);
        }
      }
    }

    initCamera();
    return function() { cancelled = true; };
  }, [isOwnCell, mediaConfig, retryCount, facingFront]);

  // Own cell: publish stream once both stream and rtcManager are ready
  useEffect(function() {
    if (!isOwnCell || !streamReady || !rtcManager || !rtcManager.sendTransport) return;
    var publishOptions = { audioPro: _audioProOf(mediaConfig) };
    if (mediaConfig && mediaConfig.preset && mediaConfig.preset.bitrate) publishOptions.maxBitrate = mediaConfig.preset.bitrate;
    rtcManager.publishStream(streamRef.current, publishOptions).catch(function(e) {
      console.error('[OctCell] publishStream error:', e);
    });
  }, [isOwnCell, streamReady, rtcManager, sendTransportKey]);

  // Apply mute state to local audio tracks
  useEffect(function() {
    if (!isOwnCell || !streamRef.current) return;
    streamRef.current.getAudioTracks().forEach(function(t) {
      t.enabled = !isMuted;
    });
    if (rtcManager) {
      if (isMuted) {
        rtcManager.pauseProducer('audio');
      } else {
        rtcManager.resumeProducer('audio');
      }
    }
  }, [isMuted, isOwnCell]);

  // Apply cam off state to local video tracks
  useEffect(function() {
    if (!isOwnCell || !streamRef.current) return;
    streamRef.current.getVideoTracks().forEach(function(t) {
      t.enabled = !isCamOff;
    });
    if (rtcManager) {
      if (isCamOff) {
        rtcManager.pauseProducer('video');
      } else {
        rtcManager.resumeProducer('video');
      }
    }
  }, [isCamOff, isOwnCell]);

  // Listen for reactions targeted at this seat
  useEffect(function() {
    if (!socket || !guestId) return;
    var onReaction = function(payload) {
      if (payload.guestId !== guestId) return;
      var id = Date.now() + Math.random();
      var offset = Math.round(Math.random() * 40 - 20);
      setFlyReactions(function(prev) { return prev.concat([{ id: id, emoji: payload.emoji, offset: offset }]); });
      flyTimersRef.current.add(setTimeout(function() {
        setFlyReactions(function(prev) { return prev.filter(function(r) { return r.id !== id; }); });
      }, 1500));
    }
    socket.on('panel:reaction', onReaction);
    return function() {
      socket.off('panel:reaction', onReaction);
      flyTimersRef.current.forEach(function(tid) { clearTimeout(tid); });
      flyTimersRef.current.clear();
    };
  }, [socket, guestId]);

  useEffect(function() {
    if (!isOwnCell || !rtcManager) return;
    var onReady = function() { setSendTransportKey(function(k) { return k + 1; }); };
    rtcManager.on('sendTransportReady', onReady);
    return function() { rtcManager.off('sendTransportReady', onReady); };
  }, [isOwnCell, rtcManager]);

  // Track auto-reconnect state for own cell status indicator
  useEffect(function() {
    if (!isOwnCell || !rtcManager) return;
    var onReconnecting = function() { setReconnecting(true); };
    var onReset = function() { setReconnecting(false); };
    rtcManager.on('reconnecting', onReconnecting);
    rtcManager.on('rtcReset', onReset);
    return function() {
      rtcManager.off('reconnecting', onReconnecting);
      rtcManager.off('rtcReset', onReset);
    };
  }, [isOwnCell, rtcManager]);

  // Force remote cells to re-subscribe when mediasoup reconnects (consumers cleared by connect())
  useEffect(function() {
    if (isOwnCell || !rtcManager) return;
    var onReset = function() { setSubscribeKey(function(k) { return k + 1; }); };
    rtcManager.on('rtcReset', onReset);
    return function() { rtcManager.off('rtcReset', onReset); };
  }, [isOwnCell, rtcManager]);

  // Re-subscribe when a consumer closes unexpectedly (e.g. server-side producer pause/restart)
  useEffect(function() {
    if (isOwnCell || !rtcManager || !guest) return;
    var videoId = guest && guest.producerId;
    var audioId = guest && guest.audioProducerId;
    var onClosed = function(data) {
      if (!data) return;
      if (data.producerId === videoId || data.producerId === audioId) {
        setSubscribeKey(function(k) { return k + 1; });
      }
    };
    rtcManager.on('consumerClosed', onClosed);
    return function() { rtcManager.off('consumerClosed', onClosed); };
  }, [isOwnCell, rtcManager, guest && guest.producerId, guest && guest.audioProducerId]);

  // Keep muted ref in sync for use inside rAF loop
  useEffect(function() { isMutedRef.current = isMuted; }, [isMuted]);
  useEffect(function() { onlineRef.current = online; }, [online]);
  useEffect(function() { remoteCamOffRef.current = !!(guest && guest.remoteCamOff); }, [guest && guest.remoteCamOff]);

  // Freeze detection: re-subscribe remote tile if video currentTime stops advancing for ~10s
  useEffect(function() {
    if (isOwnCell) return;
    var prevTime = -1;
    var stuckCount = 0;
    var timer = setInterval(function() {
      var v = videoRef.current;
      if (!v || !v.srcObject || !onlineRef.current || remoteCamOffRef.current) { stuckCount = 0; prevTime = -1; return; }
      var ct = v.currentTime;
      if (ct > 0 && ct === prevTime) {
        stuckCount++;
        if (stuckCount >= 2) {
          stuckCount = 0;
          prevTime = -1;
          setSubscribeKey(function(k) { return k + 1; });
        }
      } else {
        stuckCount = 0;
        prevTime = ct;
      }
    }, 5000);
    return function() { clearInterval(timer); };
  }, [isOwnCell]);

  // Update connection quality and stats HUD from outbound stats (own cell only)
  useEffect(function() {
    if (!isOwnCell || !rtcManager) return;
    var onStats = function(stats) {
      var quality;
      if (stats.lossPct > 15 || (stats.rttMs !== null && stats.rttMs > 300)) {
        quality = 'red';
      } else if (stats.lossPct > 5 || (stats.rttMs !== null && stats.rttMs > 150)) {
        quality = 'yellow';
      } else {
        quality = 'green';
      }
      setConnQuality(quality);
      setSendStats({ bitratekbps: stats.bitratekbps, rttMs: stats.rttMs, lossPct: stats.lossPct });

      // Auto quality degradation — apply capture constraints on sustained red; restore on green
      var applyVC = function(w, h, fps) {
        if (!streamRef.current) return;
        var vt = streamRef.current.getVideoTracks()[0];
        if (!vt || !vt.applyConstraints) return;
        // Don't apply camera constraints to a screen capture track — they don't apply and
        // some browsers throw on the mismatch.
        if (vt.contentHint === 'detail') return;
        vt.applyConstraints({ width: { ideal: w }, height: { ideal: h }, frameRate: { ideal: fps } }).catch(function() {});
      };
      if (quality === 'red') {
        greenSamplesRef.current = 0;
        redSamplesRef.current = redSamplesRef.current + 1;
        if (redSamplesRef.current === 3) {
          applyVC(640, 360, 15);
          setAutoQuality('medium');
        } else if (redSamplesRef.current === 6) {
          applyVC(320, 240, 10);
          setAutoQuality('low');
        }
      } else if (quality === 'green') {
        redSamplesRef.current = 0;
        greenSamplesRef.current = greenSamplesRef.current + 1;
        if (greenSamplesRef.current >= 3) {
          greenSamplesRef.current = 0;
          setAutoQuality(function(prev) {
            if (prev !== 'high') {
              var preset = mediaConfig && mediaConfig.preset ? mediaConfig.preset : { width: 1280, height: 720, frameRate: 30 };
              applyVC(preset.width, preset.height, preset.frameRate);
            }
            return 'high';
          });
        }
      } else {
        redSamplesRef.current = 0;
        greenSamplesRef.current = 0;
      }
    };
    rtcManager.on('stats', onStats);
    return function() { rtcManager.off('stats', onStats); };
  }, [isOwnCell, rtcManager, mediaConfig]);

  // React to transport state changes (own and remote cells share same rtcManager)
  useEffect(function() {
    if (!rtcManager) return;
    var onTransportState = function(info) {
      if (info.state === 'failed' || info.state === 'closed') {
        setConnQuality('red');
        if (isOwnCell) setOnline(false);
      } else if (info.state === 'disconnected') {
        setConnQuality('yellow');
      } else if (info.state === 'connected') {
        setConnQuality('green');
      }
    };
    rtcManager.on('transportState', onTransportState);
    return function() { rtcManager.off('transportState', onTransportState); };
  }, [rtcManager, isOwnCell]);

  // Apply remote volume changes (no-op on own cell, iOS silently ignores this)
  useEffect(function() {
    remoteVolumeRef.current = (remoteVolume !== undefined && remoteVolume !== null) ? remoteVolume : 1;
    if (!isOwnCell && videoRef.current) {
      try { videoRef.current.volume = remoteVolumeRef.current; } catch(e) {}
    }
  }, [remoteVolume, isOwnCell]);

  useEffect(function() {
    localSilencedRef.current = localSilenced;
    if (!isOwnCell && videoRef.current) {
      try { videoRef.current.muted = localSilenced; } catch(e) {}
    }
  }, [localSilenced, isOwnCell]);

  // Per-consumer recv quality for remote tiles
  useEffect(function() {
    if (isOwnCell || !rtcManager || !guest) return;
    var vidId = guest.producerId;
    if (!vidId) return;
    var onConsumerStats = function(data) {
      if (!data || data.producerId !== vidId) return;
      if (!data.bitratekbps) return;
      var q;
      if (data.bitratekbps < 80) q = 'red';
      else if (data.bitratekbps < 250) q = 'yellow';
      else q = 'green';
      setConnQuality(q);
    };
    rtcManager.on('consumerStats', onConsumerStats);
    return function() { rtcManager.off('consumerStats', onConsumerStats); };
  }, [isOwnCell, rtcManager, guest && guest.producerId]);

  // Remote cell: subscribe to video + audio producers
  useEffect(function() {
    if (isOwnCell || !rtcManager || !guest) return;
    if (!guest.producerId) return;
    var cancelled = false;
    var localStream = null;
    var retryAttempt = 0;
    var retryTimer = null;

    var subscribeRemote = async function() {
      try {
        setLoading(true);
        var videoStream = await rtcManager.subscribeToProducer(guest.producerId);
        if (cancelled) return;

        var combined = new MediaStream(videoStream.getTracks());

        if (guest.audioProducerId) {
          try {
            var audioStream = await rtcManager.subscribeToProducer(guest.audioProducerId);
            audioStream.getAudioTracks().forEach(function(t) { combined.addTrack(t); });
          } catch(ae) {
            console.warn('[OctCell] audio subscribe failed:', ae.message);
          }
        }

        if (cancelled) return;
        retryAttempt = 0;
        localStream = combined;
        streamRef.current = combined;
        if (videoRef.current) {
          videoRef.current.srcObject = combined;
          try { videoRef.current.volume = remoteVolumeRef.current; } catch(e) {}
          try { videoRef.current.muted = localSilencedRef.current; } catch(e) {}
          videoRef.current.play().catch(function() {});
          // Re-attempt play if browser pauses the element (e.g. autoplay policy, tab hidden)
          videoRef.current.onpause = function() {
            if (!cancelled && videoRef.current && videoRef.current.srcObject) {
              videoRef.current.play().catch(function() {});
            }
          };
        }
        setOnline(true);
        setLoading(false);
        setConnQuality('green');
        initAnalyser(combined);
      } catch(e) {
        if (!cancelled) {
          console.error('[OctCell] subscribe error:', e);
          retryAttempt++;
          if (retryAttempt <= 3) {
            setConnQuality(retryAttempt >= 2 ? 'red' : 'yellow');
            retryTimer = setTimeout(subscribeRemote, retryAttempt * 2000);
          } else {
            setLoading(false);
            setConnQuality('red');
          }
        }
      }
    }

    subscribeRemote();
    return function() {
      cancelled = true;
      clearTimeout(retryTimer);
      if (videoRef.current) videoRef.current.srcObject = null;
      setOnline(false);
      setLoading(false);
      if (localStream) {
        localStream.getTracks().forEach(function(t) { t.stop(); });
        if (streamRef.current === localStream) streamRef.current = null;
        localStream = null;
      }
    };
  }, [isOwnCell, rtcManager, guest && guest.producerId, guest && guest.audioProducerId, subscribeKey]);

  var initAnalyser = function(stream) {
    if (animRef.current) { cancelAnimationFrame(animRef.current); animRef.current = null; }
    if (audioCtxRef.current) { audioCtxRef.current.close().catch(function(){}); audioCtxRef.current = null; }
    clearTimeout(speakHoldRef.current); speakHoldRef.current = null;
    speakingLiveRef.current = false;
    analyserRef.current = null;
    try {
      var AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      var audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      var source = audioCtx.createMediaStreamSource(stream);
      var analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.8;
      source.connect(analyser);
      analyserRef.current = analyser;
      drawEQ();
    } catch(e) {
      console.error('[OctCell] AudioContext error:', e);
    }
  }

  var drawEQ = function() {
    if (!analyserRef.current) return;
    var freqData = new Uint8Array(analyserRef.current.frequencyBinCount);
    var timeData = new Uint8Array(analyserRef.current.fftSize);
    var tick = function() {
      animRef.current = requestAnimationFrame(tick);
      if (isMutedRef.current) {
        setEqBars([0,0,0,0,0,0,0,0]);
        setSpeaking(false);
        return;
      }
      analyserRef.current.getByteFrequencyData(freqData);
      var bars = [];
      var step = Math.floor(freqData.length / 8);
      for (var i = 0; i < 8; i++) {
        bars.push(Math.round((freqData[i * step] / 255) * 100));
      }
      setEqBars(bars);
      // Use RMS of time-domain signal for voice detection — less sensitive
      // to steady-state background noise than frequency-domain average.
      // 400ms hold timer matches PanelTile, debouncing rapid threshold crossings.
      analyserRef.current.getByteTimeDomainData(timeData);
      var sum = 0;
      for (var j = 0; j < timeData.length; j++) {
        var v = (timeData[j] - 128) / 128;
        sum += v * v;
      }
      var rms = Math.sqrt(sum / timeData.length);
      if (rms > 0.01 && !isMutedRef.current) {
        clearTimeout(speakHoldRef.current); speakHoldRef.current = null;
        if (!speakingLiveRef.current) { speakingLiveRef.current = true; setSpeaking(true); }
      } else if (speakingLiveRef.current && !speakHoldRef.current) {
        speakHoldRef.current = setTimeout(function() {
          speakHoldRef.current = null; speakingLiveRef.current = false; setSpeaking(false);
        }, 400);
      }
    };
    tick();
  };

  useEffect(function() {
    return function() {
      clearTimeout(speakHoldRef.current);
      if (animRef.current) cancelAnimationFrame(animRef.current);
      if (audioCtxRef.current) audioCtxRef.current.close().catch(function(){});
      if (streamRef.current) streamRef.current.getTracks().forEach(function(t) { t.stop(); });
      if (isOwnCell && rtcManager) {
        rtcManager.closeProducer('video');
        rtcManager.closeProducer('audio');
      }
    };
  }, []);

  useEffect(function() {
    if (!isOwnCell || !socket || !roomId) return;
    socket.emit('speaking', { roomId: roomId, guestId: userId, speaking: speaking });
  }, [speaking, socket, roomId, userId, isOwnCell]);

  var ringGlow = fill ? 'none'
    : fadesMode
      ? '0 0 0 3px #FF1A3C, 0 0 14px rgba(255,26,60,.6)'
      : (speaking && !isMuted ? '0 0 0 3px ' + color + ', 0 0 12px ' + 'color-mix(in srgb,' + color + ' 53%,transparent)' : (online ? '0 0 0 2px rgba(var(--gold-rgb),.5)' : 'none'));

  var connDotColor = connQuality === 'green' ? '#6DBF7E' : (connQuality === 'yellow' ? '#F0A500' : '#FF1A3C');
  var connDotTitle = connQuality === 'green' ? 'Good connection' : (connQuality === 'yellow' ? 'Fair connection' : 'Poor connection');
  var remoteDotColor = remoteQuality === 'red' ? '#FF1A3C' : remoteQuality === 'yellow' ? '#F0A500' : remoteQuality === 'green' ? '#6DBF7E' : null;
  var remoteDotTitle = remoteQuality === 'red' ? 'Poor incoming quality' : remoteQuality === 'yellow' ? 'Fair incoming quality' : 'Good incoming quality';
  var activeDotColor = isOwnCell ? connDotColor : remoteDotColor;
  var activeDotTitle = isOwnCell ? connDotTitle : remoteDotTitle;
  var avatarSz = fill ? '38%' : (Math.round(size * 0.38) + 'px');
  var avatarFs = fill ? '18px' : (Math.round(size * 0.18) + 'px');
  var nameFs   = fill ? '10px' : (Math.max(8, Math.round(size * 0.07)) + 'px');

  return (
    <div
      className="sw-stage"
      data-name={guest ? (guest.username || '') : ''}
      data-guest-id={guestId}
      style={{ width: fill ? '100%' : size, height: fill ? '100%' : size, cursor: onTap ? 'pointer' : 'default', position: 'relative', flexShrink: 0 }}
      onClick={onTap ? function() { onTap(guest); } : undefined}
    >
      {/* Video container — octagonal clip or full rect depending on fill mode */}
      <div style={{ clipPath: (fill || (!isOwnCell && isScreenSharing)) ? 'none' : OCT, width: '100%', height: fill ? '100%' : '100%', position: 'relative', background: 'var(--bg)', boxShadow: ringGlow }}>
        {loading && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(var(--bg-rgb),.8)', zIndex: 2 }}>
            <div style={{ width: 20, height: 20, borderRadius: '50%', border: '2px solid ' + color, borderTopColor: 'transparent' }} />
          </div>
        )}

        <video
          ref={videoRef}
          autoPlay
          playsInline
          data-tile-name={guestName || ''}
          data-own={isOwnCell ? '1' : '0'}
          data-camoff={(isCamOff || (guest && guest.remoteCamOff)) ? '1' : '0'}
          muted={isOwnCell || localSilenced}
          style={{ width: '100%', height: '100%', objectFit: (!isOwnCell && isScreenSharing) ? 'contain' : 'cover', display: (online && !isCamOff && !(isOwnCell && !hasVideo) && !(guest && guest.remoteCamOff)) ? 'block' : 'none', transform: (isOwnCell && (mirrorOverride !== undefined ? mirrorOverride : (facingFront && !isScreenSharing))) ? 'scaleX(-1)' : 'none' }}
        />

        {/* The crew's label for this person ("Economist, LSE"): everyone sees it */}
        {tileLabel ? (
          <div data-testid="tile-label" style={{ position: 'absolute', left: 6, bottom: 6, maxWidth: 'calc(100% - 12px)', zIndex: 3, pointerEvents: 'none',
            background: 'rgba(0,0,0,.62)', color: '#fff', borderRadius: 6, padding: '3px 8px', fontSize: 12, fontWeight: 600, lineHeight: 1.3,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tileLabel}</div>
        ) : null}

        {/* Cam off overlay — own cell */}
        {online && isCamOff && isOwnCell && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)', gap: 4 }}>
            <VoiceViz analyserRef={analyserRef} style={vizStyle} color={color} muted={isMuted} />
            <div style={{ fontSize: 28, position: 'relative' }}>🚫</div>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', position: 'relative' }}>CAM OFF</div>
            <button type="button" data-testid="viz-style" onClick={nextViz} title="Change how your tile moves with your voice"
              style={{ position: 'absolute', bottom: 8, left: '50%', transform: 'translateX(-50%)', zIndex: 4, minHeight: 32, whiteSpace: 'nowrap', fontSize: 11, fontWeight: 700, borderRadius: 999, border: '1px solid var(--dim)', background: 'var(--card)', color: 'var(--text)', padding: '2px 8px', cursor: 'pointer' }}>
              {(VIZ_STYLES.find(function(x) { return x[0] === ownViz; }) || VIZ_STYLES[0])[1]}
            </button>
          </div>
        )}
        {/* Mic only — own cell has no camera (none found, blocked or busy) */}
        {online && isOwnCell && !hasVideo && !isCamOff && (
          <div data-testid="mic-only" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)', gap: 4, padding: 6, textAlign: 'center' }}>
            <div aria-hidden="true" style={{ fontSize: 26 }}>🎙️</div>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)' }}>{camNote || 'Mic only'}</div>
            <button onClick={function(e) { e.stopPropagation(); setRetryCount(function(n) { return n + 1; }); }}
              style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, background: 'rgba(var(--gold-rgb),.15)', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 4, padding: '3px 8px', color: 'var(--gold)', cursor: 'pointer' }}>
              Try camera again
            </button>
          </div>
        )}
        {online && isOwnCell && hasVideo && camNote && (
          <div data-testid="cam-only" style={{ position: 'absolute', top: 4, left: 4, right: 4, fontFamily: "'DM Mono',monospace", fontSize: 8, color: '#fff', background: 'rgba(0,0,0,.55)', borderRadius: 4, padding: '2px 6px', textAlign: 'center', pointerEvents: 'none' }}>{camNote}</div>
        )}
        {/* Cam off overlay — remote cell whose producer was paused */}
        {online && !isOwnCell && guest && guest.remoteCamOff && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)', gap: 4 }}>
            <VoiceViz analyserRef={analyserRef} style={vizStyle} color={color} muted={!!(guest.remoteMuted || guest.remoteMicOff)} />
            <div style={{ width: avatarSz, height: avatarSz, borderRadius: '50%', background: 'linear-gradient(135deg,' + 'color-mix(in srgb,' + color + ' 13%,transparent),' + 'color-mix(in srgb,' + color + ' 7%,transparent))', border: '2px solid ' + 'color-mix(in srgb,' + color + ' 20%,transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {guest && guest.avatar ? <span data-testid="tile-avatar" aria-hidden="true" style={{ fontSize: avatarFs, lineHeight: 1 }}>{guest.avatar}</span> : <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: avatarFs, color: 'color-mix(in srgb,' + color + ' 53%,transparent)', lineHeight: 1 }}>{guestName ? guestName.charAt(0).toUpperCase() : '?'}</span>}
            </div>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)' }}>CAM OFF</div>
          </div>
        )}

        {/* Offline — avatar + name */}
        {!online && !loading && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)', gap: 6 }}>
            <div style={{ width: avatarSz, height: avatarSz, borderRadius: '50%', background: 'linear-gradient(135deg,' + 'color-mix(in srgb,' + color + ' 20%,transparent),' + 'color-mix(in srgb,' + color + ' 7%,transparent))', border: '2px solid ' + 'color-mix(in srgb,' + color + ' 27%,transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              {guest && guest.avatar ? <span data-testid="tile-avatar" aria-hidden="true" style={{ fontSize: avatarFs, lineHeight: 1 }}>{guest.avatar}</span> : (
              <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: avatarFs, color: 'color-mix(in srgb,' + color + ' 73%,transparent)', lineHeight: 1 }}>
                {guestName ? guestName.charAt(0).toUpperCase() : '?'}
              </span>)}
            </div>
            {camError && isOwnCell ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: '#FF6B81', textAlign: 'center', padding: '0 6px', lineHeight: 1.3 }}>{camError}</span>
                <button onClick={function(e) { e.stopPropagation(); setCamError(''); setOnline(false); setStreamReady(false); setRetryCount(function(n) { return n + 1; }); }}
                  style={{ fontFamily: "'DM Mono',monospace", fontSize: 6, background: 'rgba(var(--gold-rgb),.15)', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 4, padding: '2px 6px', color: 'var(--gold)', cursor: 'pointer' }}>
                  RETRY
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: nameFs, color: 'var(--muted)', textAlign: 'center', maxWidth: '80%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{guestName}</span>
                {!isOwnCell && guest && guest.producerId && (
                  <button onClick={function(e) { e.stopPropagation(); setSubscribeKey(function(k) { return k + 1; }); }}
                    style={{ fontFamily: "'DM Mono',monospace", fontSize: 6, background: 'rgba(var(--gold-rgb),.15)', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 4, padding: '2px 6px', color: 'var(--gold)', cursor: 'pointer', letterSpacing: .3 }}>
                    ⟳ RETRY
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Send stats HUD — own cell, shown when poor quality or bitrate available */}
        {isOwnCell && sendStats && sendStats.bitratekbps > 0 && (connQuality !== 'green' || fill) && (
          <div style={{ position: 'absolute', top: 6, left: '50%', transform: 'translateX(-50%)', background: 'rgba(0,0,0,.72)', borderRadius: 999, padding: '2px 7px', fontFamily: "'DM Mono',monospace", fontSize: 6, color: connQuality === 'red' ? '#FF1A3C' : connQuality === 'yellow' ? '#F0A500' : '#6DBF7E', whiteSpace: 'nowrap', zIndex: 8, display: 'flex', gap: 5 }}>
            <span>{'↑ ' + sendStats.bitratekbps + ' kbps'}</span>
            {sendStats.rttMs !== null && <span>{'RTT ' + sendStats.rttMs + 'ms'}</span>}
            {sendStats.lossPct > 0 && <span>{'loss ' + sendStats.lossPct + '%'}</span>}
          </div>
        )}

        {/* Reconnecting overlay — own cell only */}
        {isOwnCell && reconnecting && (
          <div style={{ position: 'absolute', bottom: 22, left: '50%', transform: 'translateX(-50%)', background: 'rgba(240,165,0,.9)', borderRadius: 999, padding: '2px 8px', fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--bg)', whiteSpace: 'nowrap', zIndex: 8 }}>
            ⟳ RECONNECTING
          </div>
        )}

        {/* Someone else's connection dropped: the server holds their seat
            while their app reconnects (roster flag 'reconnecting'). */}
        {!isOwnCell && guest && guest.reconnecting && (
          <div data-testid="reconnecting-tile" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, background: 'rgba(var(--bg-rgb),.72)', zIndex: 9, pointerEvents: 'none' }}>
            <div style={{ fontSize: 18, animation: 'spin 1.2s linear infinite' }}>⟳</div>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: '#F0A500', letterSpacing: 1 }}>RECONNECTING…</div>
          </div>
        )}

        {/* Auto quality degradation indicator — own cell only */}
        {isOwnCell && autoQuality !== 'high' && (
          <div style={{ position: 'absolute', bottom: 38, left: '50%', transform: 'translateX(-50%)', background: 'rgba(240,165,0,.85)', borderRadius: 999, padding: '2px 8px', fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--bg)', whiteSpace: 'nowrap', zIndex: 8 }}>
            {'⚠ AUTO-' + autoQuality.toUpperCase()}
          </div>
        )}

        {/* Status overlays */}
        {isMuted && isOwnCell && (
          <div style={{ position: 'absolute', bottom: 6, left: '50%', transform: 'translateX(-50%)', background: 'rgba(255,26,60,.85)', borderRadius: 999, padding: '2px 7px', fontFamily: "'DM Mono',monospace", fontSize: 7, color: '#fff' }}>
            🔇 MUTED
          </div>
        )}
        {!isOwnCell && guest && guest.remoteMuted && (
          <div style={{ position: 'absolute', bottom: 6, left: '50%', transform: 'translateX(-50%)', background: 'rgba(255,26,60,.75)', borderRadius: 999, padding: '2px 7px', fontFamily: "'DM Mono',monospace", fontSize: 7, color: '#fff' }}>
            🔇 MUTED
          </div>
        )}

        {/* Screen share indicator (remote viewer sees this on the sharer's tile) */}
        {isScreenSharing && !isOwnCell && (
          <div style={{ position: 'absolute', top: 6, right: 6, background: 'rgba(var(--gold-rgb),.9)', borderRadius: 999, padding: '2px 7px', fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--bg)', zIndex: 5 }}>
            🖥 SCREEN
          </div>
        )}

        {/* Hand raised badge (shown inside video) */}
        {handRaised && (
          <div style={{ position: 'absolute', top: 6, left: 6, background: 'rgba(255,140,0,.9)', borderRadius: 999, padding: '2px 7px', fontFamily: "'DM Mono',monospace", fontSize: 7, color: '#fff', zIndex: 5 }}>
            ✋
          </div>
        )}

        {/* Gift total badge */}
        {giftTotal > 0 && (
          <div style={{ position: 'absolute', bottom: 6, left: 6, background: 'rgba(var(--gold-rgb),.85)', borderRadius: 999, padding: '2px 7px', fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--bg)', zIndex: 5 }}>
            {'🎁 $' + (giftTotal / 100).toFixed(2)}
          </div>
        )}

        {/* Power play effect overlay */}
        {activeEffect && (function() {
          var pt = activeEffect.playType;
          if (pt === 'tomato' || pt === 'egg') {
            return (
              <div key={activeEffect.id} style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 20, pointerEvents: 'none' }}>
                <style dangerouslySetInnerHTML={{ __html: _PP_ANIM }} />
                <span style={{ fontSize: 64, animation: 'ppSplat .4s cubic-bezier(.36,.07,.19,.97) forwards', filter: 'drop-shadow(0 2px 8px rgba(0,0,0,.7))' }}>{pt === 'tomato' ? '🍅' : '🥚'}</span>
              </div>
            );
          }
          if (pt === 'freeze') {
            return (
              <div key={activeEffect.id} style={{ position: 'absolute', inset: 0, background: 'rgba(150,220,255,.18)', animation: 'ppFreeze .3s ease forwards', borderRadius: 'inherit', zIndex: 20, pointerEvents: 'none', backdropFilter: 'blur(2px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <style dangerouslySetInnerHTML={{ __html: _PP_ANIM }} />
                <span style={{ fontSize: 36, opacity: .7 }}>🥶</span>
              </div>
            );
          }
          if (pt === 'jail') {
            return (
              <div key={activeEffect.id} style={{ position: 'absolute', inset: 0, zIndex: 20, pointerEvents: 'none', overflow: 'hidden' }}>
                <style dangerouslySetInnerHTML={{ __html: _PP_ANIM }} />
                {[0,1,2,3,4,5].map(function(i) {
                  return <div key={i} style={{ position: 'absolute', top: 0, bottom: 0, left: (i * 16.6) + '%', width: 6, background: 'rgba(80,80,80,.85)', animation: 'ppJailBar .3s ease forwards', borderRadius: 2 }} />;
                })}
                <div style={{ position: 'absolute', bottom: 6, left: '50%', transform: 'translateX(-50%)', background: 'rgba(0,0,0,.8)', borderRadius: 999, padding: '2px 8px', fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--gold)', whiteSpace: 'nowrap' }}>⛓ JAILED</div>
              </div>
            );
          }
          if (pt === 'crown') {
            return (
              <div key={activeEffect.id} style={{ position: 'absolute', top: 4, left: '50%', transform: 'translateX(-50%)', zIndex: 22, pointerEvents: 'none', animation: 'ppCrown .5s ease forwards' }}>
                <style dangerouslySetInnerHTML={{ __html: _PP_ANIM }} />
                <span style={{ fontSize: 30, filter: 'drop-shadow(0 0 8px var(--gold))' }}>🌟</span>
              </div>
            );
          }
          if (pt === 'hot_seat') {
            return (
              <div key={activeEffect.id} style={{ position: 'absolute', inset: 0, borderRadius: 'inherit', border: '3px solid #ff6a00', animation: 'ppHotSeat 1.5s ease infinite', zIndex: 20, pointerEvents: 'none', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', paddingBottom: 6 }}>
                <style dangerouslySetInnerHTML={{ __html: _PP_ANIM }} />
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: '#ff6a00', background: 'rgba(0,0,0,.7)', borderRadius: 999, padding: '2px 8px' }}>🔥 HOT SEAT</div>
              </div>
            );
          }
          if (pt === 'shield') {
            return (
              <div key={activeEffect.id} style={{ position: 'absolute', inset: 0, borderRadius: 'inherit', border: '3px solid rgba(100,200,255,.7)', zIndex: 20, pointerEvents: 'none', display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-end', padding: 4 }}>
                <span style={{ fontSize: 16, filter: 'drop-shadow(0 0 4px cyan)' }}>🛡</span>
              </div>
            );
          }
          if (pt === 'airhorn') {
            return (
              <div key={activeEffect.id} style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 20, pointerEvents: 'none' }}>
                <span style={{ fontSize: 48, animation: 'ppSplat .3s ease forwards', filter: 'drop-shadow(0 0 8px rgba(255,200,0,.8))' }}>📣</span>
              </div>
            );
          }
          if (pt === 'helium') {
            return (
              <div key={activeEffect.id} style={{ position: 'absolute', top: 4, left: '50%', transform: 'translateX(-50%)', zIndex: 22, pointerEvents: 'none' }}>
                <span style={{ fontSize: 22, filter: 'drop-shadow(0 0 4px var(--gold))' }}>🎈</span>
              </div>
            );
          }
          if (pt === 'eject') {
            return (
              <div key={activeEffect.id} style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 20, pointerEvents: 'none', background: 'rgba(var(--bg-rgb),.5)', animation: 'ppEject .8s ease forwards' }}>
                <style dangerouslySetInnerHTML={{ __html: _PP_ANIM }} />
                <span style={{ fontSize: 56 }}>🚀</span>
              </div>
            );
          }
          return null;
        })()}

        {/* Power play button (non-host viewers only, on tap) */}
        {onPowerPlay && !isHost && (
          <button
            onClick={function(e) { e.stopPropagation(); onPowerPlay(guest); }}
            style={{ position: 'absolute', top: 4, right: fill ? 28 : 4, zIndex: 15, background: 'rgba(128,0,32,.75)', border: '1px solid rgba(var(--gold-rgb),.5)', borderRadius: 999, width: 24, height: 24, fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}
            title="Power Play"
          >⚡</button>
        )}

        {/* Connection quality dot */}
        {activeDotColor && (
          <div title={activeDotTitle} style={{ position: 'absolute', top: 6, right: 6, width: 7, height: 7, borderRadius: '50%', background: activeDotColor, boxShadow: '0 0 4px ' + activeDotColor, border: '1px solid rgba(0,0,0,.5)' }} />
        )}
        {isHost && (
          <div style={{ position: 'absolute', top: 6, left: 6, fontSize: 11, filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.8))', zIndex: 5 }}>
            👑
          </div>
        )}
        {guest && guest.role === 'cohost' && (
          <div style={{ position: 'absolute', top: 6, left: 6, background: 'rgba(var(--gold-rgb),.9)', borderRadius: 4, padding: '2px 6px', fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--bg)', fontWeight: 700, letterSpacing: 1, zIndex: 5 }}>
            CO-HOST
          </div>
        )}
        {guest && guest.role === 'mod' && !isHost && (
          <div style={{ position: 'absolute', top: 6, left: 6, background: 'rgba(59,130,246,.85)', borderRadius: 999, padding: '2px 6px', fontFamily: "'DM Mono',monospace", fontSize: 7, color: '#fff', zIndex: 5 }}>
            MOD
          </div>
        )}
        {/* Mic-off badge — own cell uses local state, remote cells the paused/host-muted flags */}
        {(isOwnCell ? isMuted : !!(guest && (guest.remoteMicOff || guest.remoteMuted))) && (
          <div data-testid="mic-off-badge" title="Mic off" aria-label="Mic off"
            style={{ position: 'absolute', bottom: fill ? 8 : 6, right: fill ? 8 : 6, zIndex: 6, width: 22, height: 22, borderRadius: '50%', background: 'rgba(var(--bg-rgb),.85)', border: '1px solid rgba(255,107,129,.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, lineHeight: 1 }}>
            🔇
          </div>
        )}
        <div style={{ position: 'absolute', bottom: 0, left: '50%', pointerEvents: 'none', width: 0, height: 0 }}>
          {flyReactions.map(function(r) {
            return (
              <div key={r.id} style={{ position: 'absolute', left: r.offset, bottom: 0, fontSize: 22, animation: 'panelReactFloat 1.5s ease forwards', userSelect: 'none', lineHeight: 1, pointerEvents: 'none' }}>
                {r.emoji}
              </div>
            );
          })}
        </div>
      </div>

      {/* Name bar + EQ bars — hidden in fill/rect mode (host renders footer externally) */}
      {!fill && (
        <>
          <div style={{ textAlign: 'center', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, color: speaking && !isMuted ? color : 'var(--text)', marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {guestName}
            {isOwnCell && <span style={{ color: 'var(--muted)', fontStyle: 'italic' }}> (YOU)</span>}
          </div>
          <div data-testid="stage-role" style={{ textAlign: 'center', fontFamily: "'DM Mono',monospace", fontSize: 8, letterSpacing: .5, color: 'var(--muted)', marginTop: 1 }}>
            {stageRoleLabel(isHost, guest && guest.role)}
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 1, height: 12, marginTop: 2 }}>
            {eqBars.map(function(h, i) {
              return <div key={i} style={{ width: 3, height: Math.max(3, h * 0.2) + 'px', backgroundColor: isMuted ? 'var(--dim)' : color, borderRadius: 1 }} />;
            })}
          </div>
        </>
      )}

      {/* In fill mode, show EQ bars as an overlay bar at bottom */}
      {fill && online && !isCamOff && (
        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 18, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 1, padding: '0 0 3px', background: 'linear-gradient(transparent, rgba(var(--bg-rgb),.5))', pointerEvents: 'none', zIndex: 4 }}>
          {eqBars.map(function(h, i) {
            return <div key={i} style={{ width: 3, height: Math.max(2, h * 0.14) + 'px', backgroundColor: isMuted ? 'color-mix(in srgb,var(--dim) 53%,transparent)' : 'color-mix(in srgb,' + color + ' 80%,transparent)', borderRadius: 1 }} />;
          })}
        </div>
      )}

      {/* Guest radio: this panelist's own channels (Guest Destinations). Tap opens the co-stream sheet. */}
      {radio && onRadio && (
        <button type="button" data-testid="tile-radio" data-live={radio.count || 0}
          aria-label={radio.mine ? (radio.count ? 'Your channels: ' + radio.count + ' live' : 'Broadcast to my channels') : (radio.count + ' channel' + (radio.count === 1 ? '' : 's') + ' live')}
          title={radio.mine ? 'Broadcast my stream to my own channels' : 'This guest is live on their own channels'}
          onClick={function(e) { e.stopPropagation(); onRadio(); }}
          style={{ position: 'absolute', top: isScreenSharing ? 22 : 16, left: 4, zIndex: 10, minWidth: 28, height: 24, padding: '0 6px', borderRadius: 999, cursor: 'pointer',
            display: 'inline-flex', alignItems: 'center', gap: 3, fontFamily: "'DM Mono',monospace", fontSize: 9, fontWeight: 700,
            background: radio.count ? 'rgba(255,26,60,.92)' : 'rgba(var(--bg-rgb),.78)', color: radio.count ? '#fff' : 'var(--gold-ink)', border: '1px solid ' + (radio.count ? 'rgba(255,26,60,1)' : 'rgba(var(--gold-rgb),.5)') }}>
          📡{radio.count ? ' ' + radio.count : ''}
        </button>
      )}

      {/* Remote tile controls: crew mutes the guest for everyone, anyone can silence on this device */}
      {!isOwnCell && guest && guestId && (
        <div data-testid="tile-remote-controls" style={{ position: 'absolute', top: isScreenSharing ? 22 : 16, right: 4, display: 'flex', flexDirection: 'column', gap: 3, zIndex: 10 }}>
          {crew && socket && guest.role !== 'host' && (
            <button
              data-testid="tile-crew-mute"
              aria-pressed={!!guest.hostMuted}
              onClick={function(e) {
                e.stopPropagation();
                socket.emit(guest.hostMuted ? 'unmute-guest' : 'mute-guest', { roomId: roomId, guestId: guestId });
              }}
              style={{ width: 22, height: 22, borderRadius: '50%', background: guest.hostMuted ? 'rgba(255,26,60,.85)' : 'rgba(var(--bg-rgb),.7)', border: '1px solid rgba(var(--ink-rgb),.2)', cursor: 'pointer', fontSize: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              title={guest.hostMuted ? 'Let ' + guestName + ' talk again (everyone hears them)' : 'Mute ' + guestName + ' for everyone'}
              aria-label={guest.hostMuted ? 'Unmute ' + guestName + ' for everyone' : 'Mute ' + guestName + ' for everyone'}>
              {guest.hostMuted ? '🔇' : '🎙'}
            </button>
          )}
          <button
            data-testid="tile-local-mute"
            aria-pressed={localSilenced}
            onClick={function(e) { e.stopPropagation(); setLocalSilenced(function(v) { return !v; }); }}
            style={{ width: 22, height: 22, borderRadius: '50%', background: localSilenced ? 'rgba(var(--gold-rgb),.85)' : 'rgba(var(--bg-rgb),.7)', border: '1px solid rgba(var(--ink-rgb),.2)', cursor: 'pointer', fontSize: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            title={localSilenced ? 'Hear ' + guestName + ' again' : 'Silence ' + guestName + ' on this device only'}
            aria-label={localSilenced ? 'Hear ' + guestName + ' again' : 'Silence ' + guestName + ' on this device'}>
            {localSilenced ? '🔕' : '🔈'}
          </button>
        </div>
      )}

      {/* Own cell controls: mic + cam toggles */}
      {isOwnCell && (onMuteToggle || onCamToggle) && (
        <div style={{ position: 'absolute', top: 4, right: fill ? 28 : 4, display: 'flex', flexDirection: 'column', gap: 3, zIndex: 10 }}>
          {onMuteToggle && (
            <button
              onClick={function(e) { e.stopPropagation(); onMuteToggle(); }}
              style={{ width: 26, height: 26, borderRadius: '50%', background: isMuted ? 'rgba(255,26,60,.8)' : 'rgba(var(--gold-rgb),.5)', border: 'none', cursor: 'pointer', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              title={isMuted ? 'Unmute' : 'Mute'}>
              {isMuted ? '🔇' : '🎙'}
            </button>
          )}
          {onCamToggle && !isScreenSharing && (
            <button
              onClick={function(e) { e.stopPropagation(); onCamToggle(); }}
              style={{ width: 26, height: 26, borderRadius: '50%', background: isCamOff ? 'rgba(255,26,60,.8)' : 'rgba(var(--gold-rgb),.5)', border: 'none', cursor: 'pointer', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              title={isCamOff ? 'Turn camera on' : 'Turn camera off'}>
              {isCamOff ? '📵' : '📷'}
            </button>
          )}
          {!isScreenSharing && (
            <button
              onClick={function(e) { e.stopPropagation(); setFacingFront(function(f) { return !f; }); }}
              style={{ width: 26, height: 26, borderRadius: '50%', background: 'rgba(var(--ink-rgb),.12)', border: 'none', cursor: 'pointer', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              title="Flip camera">
              🔄
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// Re-render only when the props that affect visual output actually change.
// Sibling cells' prop changes and unrelated parent re-renders are suppressed.
function areOctCellPropsEqual(prev, next) {
  var pg = prev.guest || {};
  var ng = next.guest || {};
  return (
    pg.producerId      === ng.producerId      &&
    pg.audioProducerId === ng.audioProducerId &&
    pg.role             === ng.role            &&
    pg.teamColor        === ng.teamColor       &&
    pg.remoteMuted     === ng.remoteMuted     &&
    pg.remoteCamOff    === ng.remoteCamOff    &&
    pg.viz             === ng.viz             &&
    pg.remoteMicOff    === ng.remoteMicOff    &&
    pg.hostMuted       === ng.hostMuted       &&
    prev.crew           === next.crew          &&
    prev.socket         === next.socket        &&
    prev.roomId         === next.roomId        &&
    pg.username        === ng.username        &&
    pg.guestId         === ng.guestId         &&
    pg.userId          === ng.userId          &&
    prev.userId         === next.userId        &&
    prev.rtcManager     === next.rtcManager    &&
    prev.isMuted        === next.isMuted       &&
    prev.isCamOff       === next.isCamOff      &&
    prev.giftTotal      === next.giftTotal     &&
    prev.tileLabel      === next.tileLabel     &&
    prev.handRaised     === next.handRaised    &&
    (prev.radio ? prev.radio.count + ':' + prev.radio.mine : '') === (next.radio ? next.radio.count + ':' + next.radio.mine : '') &&
    !!prev.onRadio      === !!next.onRadio     &&
    prev.isHost         === next.isHost        &&
    prev.fadesMode      === next.fadesMode     &&
    prev.branding       === next.branding      &&
    prev.mediaConfig    === next.mediaConfig   &&
    prev.onCameraTrack  === next.onCameraTrack &&
    prev.activeEffect   === next.activeEffect  &&
    prev.isScreenSharing === next.isScreenSharing &&
    prev.remoteQuality   === next.remoteQuality   &&
    prev.socket         === next.socket
  );
}

export default React.memo(OctCell, areOctCellPropsEqual);
