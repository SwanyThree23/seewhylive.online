import React, { useState, useEffect, useRef } from 'react';
import { createStageAudio, meterLevel } from '../stageAudio.js';
import SwSelect from './SwSelect.jsx';

var BG     = 'var(--bg)';
var SURF   = 'var(--surf)';
var CARD   = 'var(--card)';
var CARD2  = 'var(--card2)';
var GOLD   = 'var(--gold)';
var BURG   = '#800020';
var AMBER  = '#D97706';
var RED    = '#FF1A3C';
var TEXT   = 'var(--text)';
var MUTED  = 'var(--muted)';
var DIM    = 'var(--dim)';
var BORDER = 'rgba(var(--gold-rgb),.12)';

var OCT_CLIP = 'polygon(29% 0%,71% 0%,100% 29%,100% 71%,71% 100%,29% 100%,0% 71%,0% 29%)';

var AVATAR_COLORS = [BURG, GOLD, AMBER, '#C04040', '#8A6020', '#A07040', '#6A3010', '#D4A060'];

function getInitials(name) {
  if (!name) return '??';
  var parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function avatarColor(name) {
  if (!name) return AVATAR_COLORS[0];
  var h = 0;
  for (var i = 0; i < name.length; i++) { h = (h * 31 + name.charCodeAt(i)) & 0xffff; }
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

var STYLE_TAG = '' +
  '@keyframes stagePulse {' +
  '  0%,100% { box-shadow: 0 0 0 0 rgba(var(--gold-rgb),0); }' +
  '  50%     { box-shadow: 0 0 0 4px rgba(var(--gold-rgb),.45); }' +
  '}' +
  '@keyframes handWave {' +
  '  0%,100% { transform: rotate(0deg); }' +
  '  25%     { transform: rotate(20deg); }' +
  '  75%     { transform: rotate(-10deg); }' +
  '}' +
  '@keyframes micPulse {' +
  '  0%,100% { opacity: 1; }' +
  '  50%     { opacity: 0.5; }' +
  '}';

export default function AudioStageTab(props) {
  var socket      = props.socket;
  var roomId      = props.roomId;
  var userId      = props.userId;
  var username    = props.username;
  var role        = props.role;
  var addToast    = props.addToast;
  var onSwitchTab = props.onSwitchTab;

  var [speakers,     setSpeakers]     = useState([]);
  var [listeners,    setListeners]    = useState([]);
  var [myMicOn,      setMyMicOn]      = useState(false);
  var [myHandRaised, setMyHandRaised] = useState(false);
  var [stageLocked,  setStageLocked]  = useState(false);
  var [loveCount,    setLoveCount]    = useState(0);
  var [joined,       setJoined]       = useState(false);
  var [memberCount,  setMemberCount]  = useState(0);
  var [onlineCount,  setOnlineCount]  = useState(0);
  var [activeSpeaker,setActiveSpeaker]= useState('');
  var [pinInput,     setPinInput]     = useState('');
  var [pinnedYtId,   setPinnedYtId]   = useState('');
  var [speakerVols,  setSpeakerVols]  = useState({});
  var [stageElapsed, setStageElapsed] = useState(0);
  var [stageStats,   setStageStats]   = useState({ peakSpeakers: 0, totalHands: 0 });
  var [showQueue,    setShowQueue]    = useState(false);
  var [showSettings, setShowSettings] = useState(false);
  var [noiseSuppression,  setNoiseSuppression]  = useState(true);
  var [echoCancellation,  setEchoCancellation]  = useState(true);
  var [micDevices,        setMicDevices]        = useState([]);
  var [selectedMicId,     setSelectedMicId]     = useState('');
  var [myStageId,         setMyStageId]         = useState('');
  var [tapToHear,         setTapToHear]         = useState(false);

  var micStreamRef  = useRef(null);
  var audioCtxRef   = useRef(null);
  var analyserRef   = useRef(null);
  var micTimerRef   = useRef(null);
  var speakTimerRef = useRef(null);
  var hiddenAudioRef= useRef(null);
  var speakersRef   = useRef([]);
  var listenersRef  = useRef([]);
  var micCancelledRef  = useRef(false);
  var stageStartRef    = useRef(null);
  var myVolRef         = useRef(0);
  var stageAudioRef    = useRef(null);   // the SFU voice link (stageAudio.js)
  var myStageIdRef     = useRef('');
  var onStageRef       = useRef(false);

  var isHost = role === 'host' || role === 'cohost';
  var addToastRef     = useRef(addToast);
  addToastRef.current = addToast;

  var handRaisedCount = listeners.filter(function(l) { return l.handRaised; }).length;

  // ── Socket events ─────────────────────────────────────────
  useEffect(function() {
    if (!socket) return;

    var onStageState = function(data) {
      if (!data) return;
      var sp = data.speakers || [];
      var li = data.listeners || [];
      speakersRef.current = sp;
      listenersRef.current = li;
      setSpeakers(sp);
      setListeners(li);
      if (stageAudioRef.current) stageAudioRef.current.sync(sp, myStageIdRef.current);
      var total = sp.length + li.length;
      setMemberCount(total);
      setOnlineCount(data.onlineCount || total);
      var speaking = sp.find(function(s) { return s.speaking; });
      setActiveSpeaker(speaking ? (speaking.username || '') : '');
    }

    var onStageUpdate = function(data) {
      if (!data) return;
      if (data.speakers) {
        speakersRef.current = data.speakers;
        setSpeakers(data.speakers);
        if (stageAudioRef.current) stageAudioRef.current.sync(data.speakers, myStageIdRef.current);
      }
      if (data.listeners) { listenersRef.current = data.listeners; setListeners(data.listeners); }
      var s = data.speakers || speakersRef.current;
      var l = data.listeners || listenersRef.current;
      setMemberCount(s.length + l.length);
      var speaking = s.find(function(sp) { return sp.speaking; });
      setActiveSpeaker(speaking ? (speaking.username || '') : '');
    }

    var onLoveUpdate = function(data) {
      if (!data || !data.roomId || String(data.roomId) !== String(roomId)) return;
      setLoveCount(data.total || 0);
    }

    var onStagePin = function(data) {
      if (!data || !data.ytId) return;
      var safeId = String(data.ytId).match(/^[A-Za-z0-9_-]{11}$/) ? data.ytId : '';
      if (safeId) setPinnedYtId(safeId);
    }

    var onStageLock = function(data) {
      if (data && typeof data.locked === 'boolean') setStageLocked(data.locked);
    }

    var onStageRemove = function(data) {
      if (!data || !data.guestId || data.guestId !== userId) return;
      if (addToastRef.current) addToastRef.current('You have been removed from the stage', 'error');
      stopMic();
      setMyMicOn(false);
      setMyHandRaised(false);
    }

    var onStageInvite = function(data) {
      if (!data || data.guestId !== userId) return;
      if (addToastRef.current) addToastRef.current('🎙 You\'ve been invited to speak on stage!', 'success');
    }

    var onReconnect = function() { setJoined(false); };

    var onStageMe = function(data) {
      if (!data || !data.stageId) return;
      myStageIdRef.current = data.stageId;
      setMyStageId(data.stageId);
      if (stageAudioRef.current) stageAudioRef.current.sync(speakersRef.current, data.stageId);
    };

    socket.on('audio-stage-state',    onStageState);
    socket.on('audio-stage-update',   onStageUpdate);
    socket.on('love-update',          onLoveUpdate);
    socket.on('watch-stage-pin',      onStagePin);
    socket.on('stage-lock-update',    onStageLock);
    socket.on('stage-remove',         onStageRemove);
    socket.on('stage-invite',         onStageInvite);
    socket.on('connect',              onReconnect);
    socket.on('audio-stage-me',       onStageMe);

    return function() {
      socket.off('audio-stage-me',       onStageMe);
      socket.off('audio-stage-state',    onStageState);
      socket.off('audio-stage-update',   onStageUpdate);
      socket.off('love-update',          onLoveUpdate);
      socket.off('watch-stage-pin',      onStagePin);
      socket.off('stage-lock-update',    onStageLock);
      socket.off('stage-remove',         onStageRemove);
      socket.off('stage-invite',         onStageInvite);
      socket.off('connect',              onReconnect);
    };
  }, [socket, roomId, userId]);

  // ── Voice link: hear every speaker, send my mic when I'm one ──
  useEffect(function() {
    if (!socket) return;
    var link = createStageAudio(socket, {
      onBlocked: function() { setTapToHear(true); },
      onError: function(e) { console.warn('[audio-stage] ' + (e && e.message)); },
    });
    stageAudioRef.current = link;
    link.sync(speakersRef.current, myStageIdRef.current);
    return function() {
      stageAudioRef.current = null;
      link.close();
    };
  }, [socket]);

  // ── Voice meters: every speaker's live loudness, keyed by stageId (0..1) ──
  useEffect(function() {
    var t = setInterval(function() {
      var next = {};
      var link = stageAudioRef.current;
      var byPid = link ? link.levels() : {};
      speakersRef.current.forEach(function(s) {
        if (s.stageId === myStageIdRef.current) next[s.stageId] = micStreamRef.current ? myVolRef.current : 0;
        else if (s.producerId && byPid[s.producerId] != null) next[s.stageId] = byPid[s.producerId];
      });
      setSpeakerVols(function(prev) {
        var keys = Object.keys(next);
        if (keys.length === Object.keys(prev).length && keys.every(function(k) { return Math.abs((prev[k] || 0) - next[k]) < 0.03; })) return prev;
        return next;
      });
    }, 120);
    return function() { clearInterval(t); };
  }, []);

  // ── Join on mount ──────────────────────────────────────────
  useEffect(function() {
    if (!socket || joined) return;
    socket.emit('audio-stage-join', { roomId: roomId, userId: userId, username: username, role: role });
    setJoined(true);
    return function() {
      // Release mic resources when switching tabs, but do NOT emit audio-stage-leave
      // — the user stays in the stage roster until they explicitly leave or disconnect.
      stopMic();
    };
  }, [socket]);

  // ── Stage elapsed timer ────────────────────────────────────
  useEffect(function() {
    if (!joined) return;
    if (!stageStartRef.current) stageStartRef.current = Date.now();
    var t = setInterval(function() {
      setStageElapsed(Math.floor((Date.now() - stageStartRef.current) / 1000));
    }, 1000);
    return function() { clearInterval(t); };
  }, [joined]);

  // ── Track peak speaker count ───────────────────────────────
  useEffect(function() {
    setStageStats(function(prev) {
      return { peakSpeakers: Math.max(prev.peakSpeakers, speakers.length), totalHands: prev.totalHands };
    });
  }, [speakers.length]);

  // ── Mic / WebAudio ─────────────────────────────────────────
  var stopMic = function() {
    micCancelledRef.current = true;
    if (micTimerRef.current)   { clearInterval(micTimerRef.current);  micTimerRef.current = null; }
    if (speakTimerRef.current) { clearInterval(speakTimerRef.current); speakTimerRef.current = null; }
    if (analyserRef.current)   { try { analyserRef.current.disconnect(); } catch(e) {} analyserRef.current = null; }
    if (audioCtxRef.current)   { try { audioCtxRef.current.close(); } catch(e) {} audioCtxRef.current = null; }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach(function(t) { t.stop(); });
      micStreamRef.current = null;
    }
    if (hiddenAudioRef.current) { hiddenAudioRef.current.srcObject = null; }
    if (stageAudioRef.current) stageAudioRef.current.unpublish();
  }

  // Sends the open mic to the room. Only speakers can; the server checks too.
  var sendMic = function() {
    var link = stageAudioRef.current;
    var stream = micStreamRef.current;
    if (!link || !stream || !onStageRef.current) return;
    var track = stream.getAudioTracks()[0];
    if (!track) return;
    link.publish(track).catch(function(err) {
      var msg = err && err.message ? err.message : 'unknown error';
      if (addToastRef.current) addToastRef.current('Your mic could not reach the room: ' + msg, 'error');
    });
  }

  var startMic = function() {
    micCancelledRef.current = false;
    var audioConstraints = {
      noiseSuppression: noiseSuppression,
      echoCancellation: echoCancellation,
      autoGainControl: true,
    };
    if (selectedMicId) audioConstraints.deviceId = { exact: selectedMicId };
    navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false }).then(function(stream) {
      if (micCancelledRef.current) { stream.getTracks().forEach(function(t) { t.stop(); }); return; }
      micStreamRef.current = stream;
      sendMic();
      if (hiddenAudioRef.current) {
        hiddenAudioRef.current.srcObject = stream;
        hiddenAudioRef.current.muted = true;
      }
      var AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      var ctx = new AudioContext();
      audioCtxRef.current = ctx;
      var source   = ctx.createMediaStreamSource(stream);
      var analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;

      var buf = new Uint8Array(analyser.frequencyBinCount);
      var wave = new Float32Array(analyser.fftSize);
      var prevSpeaking = false;

      // VAD: check audio level every 150ms
      micTimerRef.current = setInterval(function() {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(buf);
        var sum = 0;
        for (var i = 0; i < buf.length; i++) { sum += buf[i]; }
        var avg = sum / buf.length;
        analyserRef.current.getFloatTimeDomainData(wave);
        myVolRef.current = meterLevel(wave);   // same scale as the other speakers' rings
        var isSpeaking = avg > 12;
        if (isSpeaking !== prevSpeaking) {
          prevSpeaking = isSpeaking;
          if (socket) {
            socket.emit('audio-stage-speaking', { roomId: roomId, userId: userId, speaking: isSpeaking });
          }
        }
      }, 150);

      // Heartbeat every 2s when active
      speakTimerRef.current = setInterval(function() {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(buf);
        var sum2 = 0;
        for (var i = 0; i < buf.length; i++) { sum2 += buf[i]; }
        var avg2 = sum2 / buf.length;
        if (avg2 > 12 && socket) {
          socket.emit('audio-stage-speaking', { roomId: roomId, userId: userId, speaking: true });
        }
      }, 2000);
    }).catch(function(err) {
      if (addToast) addToast('Mic access denied: ' + err.message, 'error');
    });
  }

  var toggleMic = function() {
    if (!myMicOn && !onStageRef.current) {
      if (addToast) addToast('Raise your hand. The host brings you on stage to speak.', 'info');
      return;
    }
    if (myMicOn) {
      stopMic();
      setMyMicOn(false);
      if (socket) socket.emit('audio-stage-speaking', { roomId: roomId, userId: userId, speaking: false });
    } else {
      startMic();
      setMyMicOn(true);
    }
  }

  var toggleHand = function() {
    var next = !myHandRaised;
    setMyHandRaised(next);
    if (socket) socket.emit('audio-stage-hand-raise', { roomId: roomId, userId: userId, raised: next });
  }

  var sendLove = function() {
    if (socket) {
      socket.emit('love-send', { roomId: roomId, userId: userId, username: username, amount: 1 });
    }
  }

  var promoteUser = function(targetStageId) {
    if (socket) socket.emit('audio-stage-promote', { roomId: roomId, targetStageId: targetStageId });
  }

  var demoteUser = function(targetStageId) {
    if (socket) socket.emit('audio-stage-demote', { roomId: roomId, targetStageId: targetStageId });
  }

  var extractYtId = function(url) {
    if (!url) return '';
    var m = url.match(/(?:v=|youtu\.be\/|embed\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : '';
  }

  var pinYoutube = function() {
    var id = extractYtId(pinInput.trim());
    if (!id) {
      if (addToast) addToast('Enter a valid YouTube URL', 'error');
      return;
    }
    setPinnedYtId(id);
    if (socket) socket.emit('watch-stage-pin', { roomId: roomId, ytId: id });
  }

  var unpinYoutube = function() {
    setPinnedYtId('');
    if (socket) socket.emit('watch-stage-pin', { roomId: roomId, ytId: '' });
    setPinInput('');
  }

  // ── Render helpers ─────────────────────────────────────────
  var renderSpeakerTile = function(spk, idx) {
    var isSpeaking = spk.speaking && !spk.muted;
    var initials = getInitials(spk.username);
    var color = avatarColor(spk.username);
    var isMe = !!myStageId && spk.stageId === myStageId;
    var level = spk.muted ? 0 : (speakerVols[spk.stageId] || 0);
    var ringAlpha = Math.max(isSpeaking ? 0.35 : 0.12, Math.min(1, level * 1.4));
    return (
      <div key={spk.stageId || idx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, position: 'relative' }}>
        {/* Avatar, inside a voice-meter ring that glows with the speaker's live loudness */}
        <div data-testid="stage-voice-ring" data-level={level.toFixed(2)} style={{
          width: 64,
          height: 64,
          clipPath: OCT_CLIP,
          background: 'rgba(var(--gold-rgb),' + ringAlpha.toFixed(2) + ')',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transform: 'scale(' + (1 + Math.min(1, level) * 0.08).toFixed(3) + ')',
          transition: 'transform .1s linear, background .1s linear'
        }}>
        <div style={{
          width: 56,
          height: 56,
          clipPath: OCT_CLIP,
          background: color,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: "'Barlow Condensed',sans-serif",
          fontWeight: 700,
          fontSize: 18,
          color: TEXT,
          boxShadow: isSpeaking ? ('0 0 0 3px ' + GOLD + ', 0 0 12px rgba(var(--gold-rgb),.5)') : ('0 0 0 1px ' + BORDER),
          animation: isSpeaking ? 'stagePulse 1.2s ease infinite' : 'none',
          position: 'relative',
          cursor: isHost && !isMe ? 'pointer' : 'default',
          transition: 'box-shadow .2s'
        }}
          onClick={isHost && !isMe ? function() { demoteUser(spk.stageId); } : undefined}
          title={isHost && !isMe ? 'Click to remove from stage' : spk.username}
        >
          {initials}
        </div>
        </div>
        {/* Mic indicator */}
        <div style={{ position: 'absolute', bottom: 22, right: -2, fontSize: 10, lineHeight: 1 }}>
          {spk.muted ? (
            <span title="Muted" style={{ color: RED }}>🔇</span>
          ) : isSpeaking ? (
            <span style={{ animation: 'micPulse .8s ease infinite' }}>🎙</span>
          ) : null}
        </div>
        {/* Name */}
        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: isMe ? GOLD : MUTED, textAlign: 'center', maxWidth: 64, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {isMe ? 'YOU' : (spk.username || 'Guest')}
        </div>
        {/* Role badge */}
        {(function() {
          var r = spk.role || '';
          var badgeColor = r === 'host' ? GOLD : (r === 'cohost' ? AMBER : MUTED);
          var badgeLabel = r === 'host' ? 'Host' : (r === 'cohost' ? 'Co-host' : (r === 'speaker' ? 'Speaker' : null));
          if (!badgeLabel) return null;
          return (
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6.5, color: badgeColor, background: 'rgba(0,0,0,.35)', borderRadius: 3, padding: '1px 5px', letterSpacing: 0.5, lineHeight: 1.5 }}>
              {badgeLabel}
            </div>
          );
        })()}
        {/* Mini VU bars */}
        {(function() {
          var pct = level;
          if (!isSpeaking && pct < 0.05) return null;
          return (
            <div style={{ display: 'flex', gap: 2, alignItems: 'flex-end', height: 10, marginTop: 1 }}>
              {[0, 1, 2].map(function(b) {
                var lit = pct > (b + 1) / 3;
                return (
                  <div key={b} style={{
                    width: 5,
                    height: (b + 1) * 3 + 1,
                    background: lit ? (b === 2 ? RED : b === 1 ? AMBER : GOLD) : DIM,
                    borderRadius: 1,
                    transition: 'background .08s'
                  }} />
                );
              })}
            </div>
          );
        })()}
        {/* Host remove button */}
        {isHost && !isMe && (
          <button
            onClick={function() { demoteUser(spk.stageId); }}
            style={{ background: 'rgba(255,26,60,.15)', border: '1px solid rgba(255,26,60,.3)', borderRadius: 4, padding: '1px 5px', color: RED, fontSize: 7, fontFamily: "'DM Mono',monospace", cursor: 'pointer', lineHeight: 1.5 }}>
            RM
          </button>
        )}
      </div>
    );
  }

  var renderEmptySlot = function(idx) {
    return (
      <div key={'empty-' + idx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
        <div style={{ width: 56, height: 56, clipPath: OCT_CLIP, background: DIM, border: '1px solid ' + BORDER, opacity: 0.4 }} />
        <div style={{ height: 12 }} />
      </div>
    );
  }

  var renderListenerCard = function(lst, idx) {
    var initials = getInitials(lst.username);
    var color    = avatarColor(lst.username);
    var isMe     = String(lst.userId) === String(userId);
    return (
      <div key={lst.userId || idx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, position: 'relative' }}>
        {/* Hand raise wave */}
        <div style={{ position: 'relative' }}>
          <div style={{
            width: 38,
            height: 38,
            borderRadius: '50%',
            background: color,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontFamily: "'Barlow Condensed',sans-serif",
            fontWeight: 700,
            fontSize: 13,
            color: TEXT,
            border: '2px solid ' + (lst.handRaised ? GOLD : CARD2),
            boxShadow: lst.handRaised ? ('0 0 0 2px rgba(var(--gold-rgb),.4)') : 'none',
            cursor: isHost ? 'pointer' : 'default'
          }}
            onClick={isHost ? function() { promoteUser(lst.stageId); } : undefined}
            title={isHost ? 'Promote to stage' : lst.username}
          >
            {initials}
          </div>
          {lst.handRaised && (
            <div style={{ position: 'absolute', top: -4, right: -4, fontSize: 12, animation: 'handWave 1s ease infinite' }}>🤚</div>
          )}
        </div>
        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: isMe ? GOLD : MUTED, textAlign: 'center', maxWidth: 42, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {isMe ? 'YOU' : (lst.username || 'Guest')}
        </div>
        {isHost && (
          <button
            onClick={function() { promoteUser(lst.stageId); }}
            style={{ background: 'rgba(var(--gold-rgb),.15)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 4, padding: '1px 6px', color: 'var(--gold-ink)', fontSize: 7, fontFamily: "'DM Mono',monospace", cursor: 'pointer', lineHeight: 1.5 }}>
            UP
          </button>
        )}
      </div>
    );
  }

  // ── Build stage slots ──────────────────────────────────────
  var stageSlots = [];
  for (var si = 0; si < 20; si++) {
    if (si < speakers.length) {
      stageSlots.push(renderSpeakerTile(speakers[si], si));
    } else {
      stageSlots.push(renderEmptySlot(si));
    }
  }

  var isMeOnStage = !!myStageId && speakers.some(function(s) { return s.stageId === myStageId; });
  onStageRef.current = isMeOnStage;

  // Brought on stage with the mic already open: start sending. Taken off: mic off.
  useEffect(function() {
    if (isMeOnStage) { if (myMicOn && stageAudioRef.current && !stageAudioRef.current.producerId()) sendMic(); return; }
    if (myMicOn) { stopMic(); setMyMicOn(false); }
  }, [isMeOnStage]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: BG, fontFamily: "'Barlow Condensed',sans-serif", overflow: 'hidden' }}>
      <style dangerouslySetInnerHTML={{ __html: STYLE_TAG }} />
      <audio ref={hiddenAudioRef} autoPlay muted style={{ display: 'none' }} />
      {tapToHear && (
        <button
          data-testid="stage-tap-to-hear"
          onClick={function() { if (stageAudioRef.current) stageAudioRef.current.resumePlayback(); setTapToHear(false); }}
          style={{ background: GOLD, color: BG, border: 'none', padding: '10px 14px', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 14, letterSpacing: 1, cursor: 'pointer', flexShrink: 0 }}>
          🔊 TAP TO HEAR THE SPEAKERS
        </button>
      )}

      {/* ── Header ── */}
      <div style={{ background: SURF, borderBottom: '1px solid ' + BORDER, padding: '10px 14px', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, color: TEXT, letterSpacing: 1.2 }}>
            🎙 AUDIO STAGE
            {isHost && handRaisedCount > 0 && (
              <span style={{ marginLeft: 8, background: AMBER, color: BG, borderRadius: 999, padding: '1px 7px', fontSize: 11, fontFamily: "'DM Mono',monospace", verticalAlign: 'middle' }}>
                {handRaisedCount} ✋
              </span>
            )}
          </div>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: MUTED, letterSpacing: 1 }}>
            {memberCount} members · {onlineCount} here now
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          {activeSpeaker && (
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--gold-ink)', letterSpacing: 1, animation: 'micPulse 1.5s ease infinite' }}>
              🎙 {activeSpeaker} is speaking
            </div>
          )}
        </div>
      </div>

      {/* ── Scrollable content ── */}
      <div style={{ flex: 1, overflowY: 'auto', paddingBottom: 110 }}>

        {/* ── PINNED YOUTUBE EMBED ── */}
        {isHost && (
          <div style={{ margin: '8px 10px 0', padding: '8px 10px', background: CARD, borderRadius: 10, border: '1px solid ' + BORDER }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: MUTED, letterSpacing: 1, marginBottom: 6 }}>PIN YOUTUBE TO STAGE</div>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                value={pinInput}
                onChange={function(e) { setPinInput(e.target.value); }}
                onKeyDown={function(e) { if (e.key === 'Enter') pinYoutube(); }}
                placeholder="Paste YouTube URL..."
                style={{ flex: 1, background: 'rgba(0,0,0,.4)', border: '1px solid ' + BORDER, borderRadius: 6, padding: '6px 8px', color: TEXT, fontFamily: "'DM Mono',monospace", fontSize: 9, outline: 'none' }}
              />
              <button onClick={pinYoutube} style={{ background: 'rgba(var(--gold-rgb),.2)', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 6, padding: '6px 12px', color: 'var(--gold-ink)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer', letterSpacing: 1, flexShrink: 0 }}>PIN</button>
              {pinnedYtId && (
                <button onClick={unpinYoutube} style={{ background: 'rgba(255,26,60,.12)', border: '1px solid rgba(255,26,60,.3)', borderRadius: 6, padding: '6px 10px', color: RED, fontFamily: "'DM Mono',monospace", fontSize: 10, cursor: 'pointer', flexShrink: 0 }}>✕</button>
              )}
            </div>
          </div>
        )}
        {pinnedYtId && (
          <div style={{ margin: '8px 10px 0', borderRadius: 10, overflow: 'hidden', border: '1px solid ' + BORDER, background: '#000', aspectRatio: '16/9' }}>
            <iframe
              src={'https://www.youtube.com/embed/' + pinnedYtId + '?rel=0&modestbranding=1'}
              style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
              allowFullScreen
              title="Pinned YouTube"
            />
          </div>
        )}

        {/* ── STATS STRIP ── */}
        <div style={{ display: 'flex', gap: 6, margin: '8px 10px 0', flexWrap: 'wrap' }}>
          {[
            { label: 'ON STAGE', value: speakers.length + '/20' },
            { label: 'ONLINE', value: onlineCount },
            { label: '✋ QUEUE', value: handRaisedCount },
            { label: 'PEAK', value: stageStats.peakSpeakers },
            { label: 'TIME', value: (function() {
              var h = Math.floor(stageElapsed / 3600);
              var m = Math.floor((stageElapsed % 3600) / 60);
              var s = stageElapsed % 60;
              return (h ? h + ':' : '') + (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
            })() }
          ].map(function(stat) {
            return (
              <div key={stat.label} style={{ flex: 1, background: CARD, borderRadius: 8, border: '1px solid ' + BORDER, padding: '5px 6px', textAlign: 'center', minWidth: 48 }}>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6.5, color: MUTED, letterSpacing: 0.8 }}>{stat.label}</div>
                <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 15, color: 'var(--gold-ink)', letterSpacing: 0.5, lineHeight: 1.1 }}>{stat.value}</div>
              </div>
            );
          })}
        </div>

        {/* ── STAGE SECTION ── */}
        <div style={{ background: CARD, margin: '10px 10px 0', borderRadius: 10, border: '1px solid ' + BORDER, padding: '12px' }}>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: MUTED, letterSpacing: 1, marginBottom: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>STAGE {speakers.length}/20</span>
            <span style={{ color: speakers.length > 0 ? GOLD : DIM, fontSize: 8 }}>
              {speakers.length > 0 ? speakers.length + ' SPEAKING' : 'EMPTY'}
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: 10, justifyItems: 'center' }}>
            {stageSlots}
          </div>
        </div>

        {/* ── LISTENERS SECTION ── */}
        <div style={{ background: CARD2, margin: '8px 10px 0', borderRadius: 10, border: '1px solid ' + BORDER, padding: '12px' }}>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: MUTED, letterSpacing: 1, marginBottom: 10 }}>
            OTHERS IN THE ROOM ({listeners.length})
          </div>
          {listeners.length === 0 ? (
            <div style={{ textAlign: 'center', color: DIM, fontFamily: "'DM Mono',monospace", fontSize: 9, padding: '12px 0' }}>
              No listeners yet
            </div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {listeners.map(function(lst, idx) { return renderListenerCard(lst, idx); })}
            </div>
          )}
        </div>
      </div>

      {/* ── FEATURE ICONS ROW ── */}
      <div style={{ position: 'absolute', bottom: 62, left: 0, right: 0, background: CARD, borderTop: '1px solid ' + BORDER, padding: '6px 12px', display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'center', zIndex: 48 }}>
        {(function() {
          var shareAction = function() {
            var url = window.location.origin + '/room/' + roomId;
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(url).then(function() {
                if (addToast) addToast('Room link copied!', 'success');
              }).catch(function() {
                if (addToast) addToast('Copy not available', 'error');
              });
            } else {
              if (addToast) addToast('Room link: ' + url, 'info');
            }
          };
          var lockAction = function() {
            var newLocked = !stageLocked;
            setStageLocked(newLocked);
            if (socket) socket.emit('lock-stage', { roomId: roomId, locked: newLocked });
            if (addToast) addToast(newLocked ? '🔒 Stage locked — no new speakers' : '🔓 Stage unlocked', 'success');
          };
          var items = [
            { icon: '🔗', label: 'Share', active: false, action: shareAction },
            { icon: '📋', label: 'Queue', active: showQueue, action: function() { setShowQueue(function(v) { return !v; }); } },
            { icon: '🎵', label: 'Music', active: false, action: function() { if (onSwitchTab) { onSwitchTab('music'); } else if (addToast) { addToast('Open the Music tab from the menu', 'info'); } } },
            isHost
              ? { icon: stageLocked ? '🔒' : '🔓', label: stageLocked ? 'Unlock' : 'Lock', active: stageLocked, action: lockAction }
              : { icon: '⚙', label: 'Settings', active: showSettings, action: function() {
                  setShowSettings(function(v) { return !v; });
                  if (!showSettings) {
                    navigator.mediaDevices.enumerateDevices().then(function(devs) {
                      var audioin = devs.filter(function(d) { return d.kind === 'audioinput'; });
                      setMicDevices(audioin);
                    }).catch(function() {});
                  }
                } }
          ];
          return items.map(function(item) {
            return (
              <button key={item.label} onClick={item.action}
                title={item.label}
                style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
                  background: item.active ? 'rgba(255,26,60,.12)' : 'rgba(var(--ink-rgb),.04)',
                  border: '1px solid ' + (item.active ? 'rgba(255,26,60,.4)' : BORDER),
                  borderRadius: 8, padding: '5px 10px', cursor: 'pointer', flex: 1
                }}>
                <span style={{ fontSize: 14, lineHeight: 1 }}>{item.icon}</span>
                <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: item.active ? RED : MUTED, letterSpacing: 0.5 }}>{item.label}</span>
              </button>
            );
          });
        })()}
      </div>

      {/* ── SPEAKER QUEUE PANEL ── */}
      {showQueue && (function() {
        var queued = listeners.filter(function(l) { return l.handRaised; });
        return (
          <div style={{
            position: 'absolute', bottom: 62, left: 0, right: 0,
            background: CARD, borderTop: '2px solid ' + GOLD,
            maxHeight: 220, overflowY: 'auto',
            zIndex: 49, padding: '10px 12px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 14, color: 'var(--gold-ink)', letterSpacing: 1.2 }}>
                SPEAKER QUEUE ({queued.length})
              </span>
              <button onClick={function() { setShowQueue(false); }}
                style={{ background: 'transparent', border: 'none', color: MUTED, fontSize: 14, cursor: 'pointer', padding: '0 4px' }}>
                ✕
              </button>
            </div>
            {queued.length === 0 && (
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: MUTED, textAlign: 'center', padding: '8px 0' }}>
                No raised hands
              </div>
            )}
            {queued.map(function(lst, idx) {
              return (
                <div key={lst.userId || idx} style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '7px 0',
                  borderBottom: idx < queued.length - 1 ? '1px solid rgba(var(--ink-rgb),.04)' : 'none',
                }}>
                  <div style={{
                    width: 30, height: 30, borderRadius: '50%', background: avatarColor(lst.username),
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, color: TEXT, flexShrink: 0,
                  }}>{getInitials(lst.username)}</div>
                  <div style={{ flex: 1, fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {lst.username || 'Guest'}
                  </div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: AMBER }}>✋ WAITING</div>
                  {isHost && (
                    <button
                      onClick={function() {
                        promoteUser(lst.stageId);
                        setShowQueue(false);
                      }}
                      style={{
                        background: 'rgba(var(--gold-rgb),.2)', border: '1px solid rgba(var(--gold-rgb),.4)',
                        borderRadius: 6, padding: '4px 10px',
                        color: 'var(--gold-ink)', fontFamily: "'DM Mono',monospace", fontSize: 9, fontWeight: 700,
                        cursor: 'pointer', flexShrink: 0, letterSpacing: 0.5,
                      }}
                    >
                      INVITE
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        );
      })()}

      {/* ── VIEWER SETTINGS PANEL ── */}
      {showSettings && !isHost && (
        <div style={{
          position: 'absolute', bottom: 62, left: 0, right: 0,
          background: CARD, borderTop: '2px solid ' + GOLD,
          zIndex: 49, padding: '12px 14px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 14, color: 'var(--gold-ink)', letterSpacing: 1.2 }}>AUDIO SETTINGS</span>
            <button onClick={function() { setShowSettings(false); }}
              style={{ background: 'transparent', border: 'none', color: MUTED, fontSize: 14, cursor: 'pointer', padding: '0 4px' }}>
              ✕
            </button>
          </div>

          {/* Toggles */}
          {[
            { label: 'Noise suppression', value: noiseSuppression, set: setNoiseSuppression },
            { label: 'Echo cancellation', value: echoCancellation, set: setEchoCancellation },
          ].map(function(item) {
            return (
              <div key={item.label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 13, color: TEXT, letterSpacing: 0.5 }}>{item.label}</span>
                <button
                  onClick={function() { item.set(function(v) { return !v; }); }}
                  style={{
                    width: 40, height: 22, borderRadius: 11,
                    background: item.value ? 'rgba(var(--gold-rgb),.4)' : 'rgba(var(--ink-rgb),.08)',
                    border: '1px solid ' + (item.value ? 'rgba(var(--gold-rgb),.7)' : BORDER),
                    cursor: 'pointer', position: 'relative', flexShrink: 0,
                  }}
                >
                  <div style={{
                    position: 'absolute', top: 2, left: item.value ? 20 : 2,
                    width: 16, height: 16, borderRadius: '50%',
                    background: item.value ? GOLD : MUTED,
                    transition: 'left .15s',
                  }} />
                </button>
              </div>
            );
          })}

          {/* Mic device selector */}
          {micDevices.length > 1 && (
            <div style={{ marginTop: 6 }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: MUTED, letterSpacing: 1, marginBottom: 4 }}>MICROPHONE</div>
              <SwSelect
                value={selectedMicId}
                onChange={function(e) { setSelectedMicId(e.target.value); }}
                style={{
                  width: '100%', background: 'rgba(var(--bg-rgb),.9)', border: '1px solid ' + BORDER,
                  borderRadius: 6, padding: '5px 8px', color: TEXT,
                  fontFamily: "'Barlow Condensed',sans-serif", fontSize: 12,
                }}
              >
                <option value="">Default microphone</option>
                {micDevices.map(function(d) {
                  return React.createElement('option', { key: d.deviceId, value: d.deviceId }, d.label || ('Mic ' + d.deviceId.slice(0, 8)));
                })}
              </SwSelect>
            </div>
          )}

          {myMicOn && (
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: AMBER, marginTop: 8, letterSpacing: 1 }}>
              Changes apply next time you toggle your mic
            </div>
          )}
        </div>
      )}

      {/* ── BOTTOM ACTION BAR ── */}
      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: SURF, borderTop: '1px solid ' + BORDER, padding: '10px 12px', display: 'flex', gap: 8, alignItems: 'center', zIndex: 50 }}>
        {/* Mic toggle */}
        <button
          onClick={toggleMic}
          style={{
            flex: 1,
            background: myMicOn ? 'rgba(var(--gold-rgb),.2)' : 'rgba(var(--ink-rgb),.05)',
            border: '1px solid ' + (myMicOn ? GOLD : MUTED),
            borderRadius: 8,
            padding: '9px 0',
            color: myMicOn ? GOLD : MUTED,
            fontFamily: "'Barlow Condensed',sans-serif",
            fontWeight: 700,
            fontSize: 13,
            cursor: 'pointer',
            letterSpacing: 1,
            animation: myMicOn ? 'micPulse 1.5s ease infinite' : 'none'
          }}>
          {myMicOn ? '🎙 MIC ON' : '🎙 MIC OFF'}
        </button>

        {/* Hand raise — disabled when stage is locked */}
        {!isMeOnStage && (
          <button
            onClick={stageLocked ? undefined : toggleHand}
            disabled={stageLocked}
            style={{
              flex: 1,
              background: stageLocked ? 'rgba(var(--ink-rgb),.03)' : myHandRaised ? 'rgba(217,119,6,.2)' : 'rgba(var(--ink-rgb),.05)',
              border: '1px solid ' + (stageLocked ? 'rgba(93,99,112,.25)' : myHandRaised ? AMBER : MUTED),
              borderRadius: 8,
              padding: '9px 0',
              color: stageLocked ? 'rgba(93,99,112,.4)' : myHandRaised ? AMBER : MUTED,
              fontFamily: "'Barlow Condensed',sans-serif",
              fontWeight: 700,
              fontSize: 13,
              cursor: stageLocked ? 'not-allowed' : 'pointer',
              letterSpacing: 1,
              opacity: stageLocked ? 0.6 : 1,
            }}>
            {stageLocked ? '🔒 LOCKED' : myHandRaised ? '🤚 LOWER' : '🤚 RAISE'}
          </button>
        )}

        {/* Love button */}
        <button
          onClick={sendLove}
          style={{
            background: 'rgba(128,0,32,.25)',
            border: '1px solid rgba(128,0,32,.6)',
            borderRadius: 8,
            padding: '9px 12px',
            color: TEXT,
            fontFamily: "'Barlow Condensed',sans-serif",
            fontWeight: 700,
            fontSize: 13,
            cursor: 'pointer',
            letterSpacing: 1,
            flexShrink: 0
          }}>
          ♥ {loveCount > 999 ? (Math.floor(loveCount / 100) / 10).toFixed(1) + 'K' : loveCount}
        </button>

        {/* Leave stage */}
        {isMeOnStage && (
          <button
            onClick={function() {
              if (socket) {
                socket.emit('audio-stage-leave', { roomId: roomId, userId: userId });
              }
              stopMic();
              setMyMicOn(false);
              setMyHandRaised(false);
              setJoined(false);
            }}
            style={{
              background: 'none',
              border: 'none',
              color: RED,
              fontFamily: "'Barlow Condensed',sans-serif",
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
              flexShrink: 0,
              letterSpacing: 1,
              padding: '9px 8px'
            }}>
            LEAVE STAGE
          </button>
        )}
      </div>
    </div>
  );
}
