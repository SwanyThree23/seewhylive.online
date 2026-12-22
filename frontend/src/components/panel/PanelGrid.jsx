// frontend/src/components/panel/PanelGrid.jsx
import { useEffect, useState, useRef } from 'react';
import panelService from '../../services/panelService';

var _panelGridStyleInjected = false;
function injectPanelGridStyles() {
  if (_panelGridStyleInjected || typeof document === 'undefined') return;
  _panelGridStyleInjected = true;
  var el = document.createElement('style');
  el.textContent = [
    '@keyframes panelTileEnter{from{opacity:0;transform:scale(.78) translateY(10px)}to{opacity:1;transform:scale(1) translateY(0)}}',
    '@keyframes panelTileExit{from{opacity:1;transform:scale(1) translateY(0)}to{opacity:0;transform:scale(.78) translateY(10px)}}',
    '@keyframes panelSpeakPulse{0%,100%{box-shadow:0 0 6px rgba(212,175,55,.35)}50%{box-shadow:0 0 20px rgba(212,175,55,.85),0 0 40px rgba(212,175,55,.2)}}',
    '@keyframes pkScoreBump{0%{transform:scale(1.18)}100%{transform:scale(1)}}',
    '@keyframes speakRing{0%,100%{box-shadow:0 0 0 3px rgba(var(--gold-rgb),.55)}50%{box-shadow:0 0 0 5px rgba(var(--gold-rgb),.95),0 0 18px rgba(var(--gold-rgb),.4)}}',
    '@keyframes livePulse{0%,100%{opacity:1}50%{opacity:.35}}',
    '@keyframes bgShift{0%,100%{background-position:0% 50%}50%{background-position:100% 50%}}',
  ].join('');
  document.head.appendChild(el);
}
import PanelTile from './PanelTile';
import BackgroundPicker, { PRESETS, bgStyleFromPreset } from './BackgroundPicker';
import PrivateRoomGate from './PrivateRoomGate';
import PanelJoinModal from './PanelJoinModal';
import JoinRequestQueue from './JoinRequestQueue';
import AudioOnlyToggle from './AudioOnlyToggle';
import PanelReactionBar from './PanelReactionBar';
import PanelPrivacySettings from './PanelPrivacySettings';
import PanelChatTray from './PanelChatTray';
import { useAutoSpeakGate } from '../../hooks/useAutoSpeakGate.js';

var GOLD = 'var(--gold)';
var CREAM = 'var(--text)';
var RED = '#FF1A3C';

function fmtUptime(s) {
  var h = Math.floor(s / 3600);
  var m = Math.floor((s % 3600) / 60);
  var sec = s % 60;
  if (h > 0) return h + ':' + (m < 10 ? '0' : '') + m + ':' + (sec < 10 ? '0' : '') + sec;
  return (m < 10 ? '0' : '') + m + ':' + (sec < 10 ? '0' : '') + sec;
}

/**
 * Responsive grid: N tiles in a roughly-square grid when nothing is
 * expanded; when one tile is expanded, it takes the majority of the space
 * and the rest collapse into a scrollable strip. Works for any count up to
 * the platform's MAX_PANEL_GUESTS=20 ceiling.
 */
export default function PanelGrid({ socket, roomId, userId, username, isHost, rtcManager, guests, addToast, panelInvite, setPanelInvite, viewerCount, isLive, uptime, streamTitle }) {
  var [slots, setSlots] = useState([]);
  var [gatingMode, setGatingMode] = useState(null);
  var [isAudioOnlyRoom, setIsAudioOnlyRoom] = useState(false);
  var [showJoinModal, setShowJoinModal] = useState(false);
  var [localStream, setLocalStream] = useState(null);
  var [raisedHands, setRaisedHands] = useState({});
  var [screenSharingIds, setScreenSharingIds] = useState({});
  var [spotlightUserId, setSpotlightUserId] = useState(null);
  var [exitingIds, setExitingIds] = useState(new Set());
  // panelInvite / setPanelInvite are lifted to App.jsx so the invite fires on all tabs
  var [swapSourceId, setSwapSourceId] = useState(null); // userId selected for swap (host only)
  var [pkBattle, setPkBattle] = useState(null);
  var [currentSpeaker, setCurrentSpeaker] = useState(null);
  var [speakerDuration, setSpeakerDuration] = useState(0);
  var [shareCopied, setShareCopied] = useState(false);
  var [confirmLeave, setConfirmLeave] = useState(false);
  var confirmLeaveTimerRef = useRef(null);
  var [localAudioStream, setLocalAudioStream] = useState(null);
  var [roomBackground, setRoomBackground] = useState('default');
  var [roomBgCustomUrl, setRoomBgCustomUrl] = useState('');
  var [brbBanner, setBrbBanner] = useState(null); // { msg } or null
  var [brbActive, setBrbActive] = useState(false); // host BRB toggle state (local tracking)
  var [showInviteMenu, setShowInviteMenu] = useState(false);
  var prevSpotlightRef = useRef(null);
  var exitTimersRef = useRef({});
  var localStreamRef = useRef(null);
  var prevSlotKeysRef = useRef(new Set());
  var pkTimerRef = useRef(null);

  useEffect(function() { injectPanelGridStyles(); }, []);

  // Acquire local mic stream for speaking-level visualization on local tile (audio-only rooms)
  useEffect(function() {
    if (!isAudioOnlyRoom || !userId) return;
    var active = true;
    navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      .then(function(stream) {
        if (!active) { stream.getTracks().forEach(function(t) { t.stop(); }); return; }
        localStreamRef.current = stream;
        setLocalStream(stream);
      })
      .catch(function() { if (addToast) addToast('Microphone access denied — audio panel unavailable', 'error'); });
    return function() {
      active = false;
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach(function(t) { t.stop(); });
        localStreamRef.current = null;
        setLocalStream(null);
      }
    };
  }, [isAudioOnlyRoom, userId]);

  // In video-room mode, derive speaking-level stream from the published audio producer track
  useEffect(function() {
    if (!rtcManager || isAudioOnlyRoom) { setLocalAudioStream(null); return; }
    var onPublished = function(data) {
      var at = data && data.audioTrack;
      setLocalAudioStream(at && at.readyState !== 'ended' ? new MediaStream([at]) : null);
    };
    var onReset = function() { setLocalAudioStream(null); };
    rtcManager.on('streamPublished', onPublished);
    rtcManager.on('rtcReset', onReset);
    // Seed immediately when audio producer already exists (e.g. component mounted after publish)
    var ap = rtcManager.producers && rtcManager.producers['audio'];
    if (ap && ap.track && ap.track.readyState !== 'ended') {
      setLocalAudioStream(new MediaStream([ap.track]));
    }
    return function() {
      rtcManager.off('streamPublished', onPublished);
      rtcManager.off('rtcReset', onReset);
      setLocalAudioStream(null);
    };
  }, [rtcManager, isAudioOnlyRoom]);

  var gate = useAutoSpeakGate({ stream: isAudioOnlyRoom ? localStream : localAudioStream });

  var currentSpeakerId = currentSpeaker ? currentSpeaker.userId : null;
  useEffect(function() {
    if (!currentSpeakerId) { setSpeakerDuration(0); return; }
    setSpeakerDuration(0);
    var t = setInterval(function() { setSpeakerDuration(function(d) { return d + 1; }); }, 1000);
    return function() { clearInterval(t); };
  }, [currentSpeakerId]);

  useEffect(function() {
    if (!socket || !roomId) return;
    var unsubs = [];
    (function() {
      panelService.fetchPanelState(roomId)
        .then(function(initial) {
          var slotArr = Array.isArray(initial) ? initial : (initial.slots || []);
          setSlots(slotArr);
          if (!Array.isArray(initial) && initial.gatingMode) setGatingMode(initial.gatingMode);
        })
        .catch(function() { if (addToast) addToast('Failed to load panel state', 'error'); });

      unsubs.push(panelService.onSlotAssigned(socket, function(payload) {
        var rid = payload.roomId, slot = payload.slot;
        if (rid !== roomId) return;
        setSlots(function(prev) {
          var isNew = !prev.some(function(s) { return s.slot_index === slot.slot_index; });
          if (isNew && addToast && slot.user_id !== userId) {
            addToast('🎙 ' + (slot.display_name || 'Someone') + ' joined the stage', 'info');
          }
          return isNew
            ? prev.concat([slot])
            : prev.map(function(s) { return s.slot_index === slot.slot_index ? Object.assign({}, s, slot) : s; });
        });
      }));

      unsubs.push(panelService.onSlotReleased(socket, function(payload) {
        var rid = payload.roomId, releasedUserId = payload.userId;
        if (rid !== roomId) return;
        prevSlotKeysRef.current.delete(releasedUserId);
        // Animate exit then remove
        setExitingIds(function(prev) { var next = new Set(prev); next.add(releasedUserId); return next; });
        exitTimersRef.current[releasedUserId] = setTimeout(function() {
          setSlots(function(prev) { return prev.filter(function(s) { return s.user_id !== releasedUserId; }); });
          setExitingIds(function(prev) { var next = new Set(prev); next.delete(releasedUserId); return next; });
          delete exitTimersRef.current[releasedUserId];
        }, 350);
      }));

      unsubs.push(panelService.onLayoutUpdate(socket, function(payload) {
        var rid = payload.roomId, slot = payload.slot;
        if (rid !== roomId) return;
        setSlots(function(prev) {
          return prev.map(function(s) {
            return s.slot_index === slot.slot_index
              ? Object.assign({}, s, { is_expanded: slot.is_expanded })
              : Object.assign({}, s, { is_expanded: false });
          });
        });
      }));

      unsubs.push(panelService.onAudioOnlyChanged(socket, function(payload) {
        var rid = payload.roomId, isAudioOnly = payload.isAudioOnly;
        if (rid !== roomId) return;
        setIsAudioOnlyRoom(isAudioOnly);
      }));

      var onSlotMuted = function(payload) {
        var rid = payload.roomId, uid = payload.userId, isMuted = payload.isMuted;
        if (rid !== roomId) return;
        if (uid === userId && isMuted && addToast) addToast('🔇 You were muted by the host', 'info');
        setSlots(function(prev) {
          return prev.map(function(s) { return s.user_id === uid ? Object.assign({}, s, { is_muted: isMuted }) : s; });
        });
      }
      socket.on('panel:slot_muted', onSlotMuted);
      unsubs.push(function() { socket.off('panel:slot_muted', onSlotMuted); });

      var onAllMuted = function(payload) {
        if (payload.roomId !== roomId) return;
        setSlots(function(prev) {
          if (addToast && prev.some(function(s) { return s.user_id === userId; })) {
            addToast('🔇 All panelists muted by the host', 'info');
          }
          return prev.map(function(s) { return Object.assign({}, s, { is_muted: true }); });
        });
      }
      socket.on('panel:all_muted', onAllMuted);
      unsubs.push(function() { socket.off('panel:all_muted', onAllMuted); });

      var onKicked = function(payload) {
        if (payload.roomId !== roomId) return;
        setSlots(function(prev) { return prev.filter(function(s) { return s.user_id !== userId; }); });
      }
      socket.on('panel:kicked', onKicked);
      unsubs.push(function() { socket.off('panel:kicked', onKicked); });

      var onSpotlightChanged = function(payload) {
        if (payload.roomId !== roomId) return;
        setSpotlightUserId(payload.spotlitUserId || null);
      }
      socket.on('panel:spotlight_changed', onSpotlightChanged);
      unsubs.push(function() { socket.off('panel:spotlight_changed', onSpotlightChanged); });

      var onSlotsSwapped = function(payload) {
        if (payload.roomId !== roomId) return;
        if (Array.isArray(payload.slots)) setSlots(payload.slots);
      }
      socket.on('panel:slots_swapped', onSlotsSwapped);
      unsubs.push(function() { socket.off('panel:slots_swapped', onSlotsSwapped); });

      unsubs.push(panelService.onStageBackgroundChanged(socket, function(payload) {
        if (payload.roomId !== roomId) return;
        setRoomBackground(payload.presetId || 'default');
        setRoomBgCustomUrl(payload.customUrl || '');
      }));

      var onBrb = function(data) {
        if (!data.active) { setBrbBanner(null); setBrbActive(false); return; }
        setBrbBanner({ msg: data.msg || '', from: data.from || 'Host' });
        setBrbActive(true);
      };
      socket.on('brb', onBrb);
      unsubs.push(function() { socket.off('brb', onBrb); });


      var onHandUpdate = function(payload) {
        if (payload.roomId !== roomId) return;
        setRaisedHands(function(prev) {
          var next = Object.assign({}, prev);
          if (payload.raised) {
            next[payload.userId] = payload.displayName || payload.userId || '?';
            if (isHost && addToast) {
              var _handName = payload.displayName || payload.userId || 'Someone';
              addToast('✋ ' + _handName + ' raised their hand', 'info');
            }
          } else {
            delete next[payload.userId];
          }
          return next;
        });
      }
      socket.on('panel:hand_update', onHandUpdate);
      unsubs.push(function() { socket.off('panel:hand_update', onHandUpdate); });

      var onScreenShareActive = function(payload) {
        if (payload.roomId !== roomId) return;
        setScreenSharingIds(function(prev) {
          var next = Object.assign({}, prev);
          next[payload.userId] = true;
          return next;
        });
      }
      var onScreenShareEnded = function() {
        // server emits {} with no roomId — already scoped to the room via io.to(roomId)
        setScreenSharingIds({});
      }
      socket.on('screen-share-active', onScreenShareActive);
      socket.on('screen-share-ended', onScreenShareEnded);
      unsubs.push(function() { socket.off('screen-share-active', onScreenShareActive); });
      unsubs.push(function() { socket.off('screen-share-ended', onScreenShareEnded); });
    })();

      // PK battle score overlay events
      var onPkStart = function(data) {
        if (!data) return;
        setPkBattle({ active: true, challenger: data.challenger || '', defender: data.defender || '', challengerScore: 0, defenderScore: 0, duration: data.duration || 300 });
      }
      var onPkVoteUpdate = function(data) {
        if (!data) return;
        setPkBattle(function(prev) {
          if (!prev) return prev;
          return Object.assign({}, prev, {
            challengerScore: typeof data.challengerVotes === 'number' ? data.challengerVotes : prev.challengerScore,
            defenderScore: typeof data.defenderVotes === 'number' ? data.defenderVotes : prev.defenderScore,
          });
        });
      }
      var onPkEnd = function(data) {
        if (!data) return;
        setPkBattle(function(prev) {
          if (!prev) return null;
          return Object.assign({}, prev, { active: false, winner: data.winner || null });
        });
        if (pkTimerRef.current) clearTimeout(pkTimerRef.current);
        pkTimerRef.current = setTimeout(function() { setPkBattle(null); }, 8000);
      }
      if (socket) {
        socket.on('pk-start', onPkStart);
        socket.on('pk-vote-update', onPkVoteUpdate);
        socket.on('pk-end', onPkEnd);
      }

    return function() {
      unsubs.forEach(function(u) { u(); });
      if (socket) {
        socket.off('pk-start', onPkStart);
        socket.off('pk-vote-update', onPkVoteUpdate);
        socket.off('pk-end', onPkEnd);
      }
      Object.keys(exitTimersRef.current).forEach(function(id) { clearTimeout(exitTimersRef.current[id]); });
      if (pkTimerRef.current) clearTimeout(pkTimerRef.current);
    };
  }, [socket, roomId]);

  // Spotlight → simulcast layer hint: upgrade spotlighted guest to r2, downgrade previous
  useEffect(function() {
    if (!socket || !roomId) return;
    if (prevSpotlightRef.current && prevSpotlightRef.current !== spotlightUserId) {
      socket.emit('consumer:set-layer', { roomId: roomId, guestId: prevSpotlightRef.current, spatialLayer: 0 });
    }
    if (spotlightUserId) {
      socket.emit('consumer:set-layer', { roomId: roomId, guestId: spotlightUserId, spatialLayer: 2 });
    }
    prevSpotlightRef.current = spotlightUserId;
  }, [spotlightUserId, socket, roomId]);

  var hasSlot = slots.some(function(s) { return s.user_id === userId; });

  // Private room gate — shown to non-hosts who haven't claimed a slot
  if (gatingMode && !isHost && !hasSlot) {
    return (
      <PrivateRoomGate
        socket={socket}
        roomId={roomId}
        gatingMode={gatingMode}
        onJoined={function(slot) {
          setSlots(function(prev) { return prev.concat([slot]); });
          setGatingMode(null);
        }}
      />
    );
  }

  var handleJoined = function(slot) {
    setSlots(function(prev) {
      var exists = prev.some(function(s) { return s.slot_index === slot.slot_index; });
      return exists
        ? prev.map(function(s) { return s.slot_index === slot.slot_index ? Object.assign({}, s, slot) : s; })
        : prev.concat([slot]);
    });
    setShowJoinModal(false);
  }

  var handleLeave = function() {
    if (!socket) return;
    panelService.leavePanel(socket, roomId);
    setSlots(function(prev) { return prev.filter(function(s) { return s.user_id !== userId; }); });
  }

  var tileProps = function(slot) {
    var isLocal = !!(userId && slot.user_id === userId);
    var guest = guests && guests.find(function(g) { return (g.guestId || g.userId) === slot.user_id; });
    return {
      socket: socket,
      roomId: roomId,
      slot: slot,
      isAudioOnlyRoom: isAudioOnlyRoom,
      isHost: isHost,
      micLevel: isLocal ? gate.micLevel : 0,
      isSpeaking: isLocal ? gate.isSpeaking : false,
      rtcManager: rtcManager || null,
      producerId: guest ? (guest.producerId || null) : null,
      audioProducerId: guest ? (guest.audioProducerId || null) : null,
      isLocal: isLocal,
      isRaisedHand: !!(raisedHands[slot.user_id]),
      onRaiseHand: isLocal
        ? function(raised) { socket.emit('panel:raise_hand', { roomId: roomId, raised: raised }); }
        : null,
      onKick: (!isLocal && isHost)
        ? function() { panelService.kickPanelist(socket, roomId, slot.user_id).catch(function() {}); }
        : null,
      onMuteToggle: (!isLocal && isHost)
        ? function(isMuted) { panelService.mutePanelist(socket, roomId, slot.user_id, isMuted); }
        : null,
      onPromote: (!isLocal && isHost)
        ? function() {
            var currentRole = guest ? (guest.role || 'guest') : 'guest';
            var newRole = currentRole === 'cohost' ? 'guest' : 'cohost';
            socket.emit('promote-guest', { guestId: slot.user_id, role: newRole });
          }
        : null,
      role: guest ? (guest.role || null) : null,
      isScreenSharing: !!(screenSharingIds[slot.user_id]),
      remoteCamOff: !!(guest && guest.remoteCamOff),
      isSpotlighted: !!(spotlightUserId && slot.user_id === spotlightUserId),
      onSpotlight: function() {
        var next = (spotlightUserId && spotlightUserId === slot.user_id) ? null : slot.user_id;
        socket.emit('panel:spotlight', { roomId: roomId, targetUserId: next });
      },
      isExpanded: !!slot.is_expanded,
      onExpand: spotlightUserId ? null : function() { panelService.expandTile(socket, roomId, slot.slot_index, !slot.is_expanded); },
      isSwapSource: !!(swapSourceId && swapSourceId === slot.user_id),
      onSwap: isHost ? function() {
        if (!swapSourceId) {
          setSwapSourceId(slot.user_id);
        } else if (swapSourceId === slot.user_id) {
          setSwapSourceId(null);
        } else {
          socket.emit('panel:swap_slots', { roomId: roomId, userA: swapSourceId, userB: slot.user_id });
          setSwapSourceId(null);
        }
      } : null,
      onSpeakChange: function(speaking) {
        if (speaking) {
          setCurrentSpeaker({ userId: slot.user_id, name: slot.display_name || '' });
        } else {
          setCurrentSpeaker(function(prev) {
            return (prev && prev.userId === slot.user_id) ? null : prev;
          });
        }
      },
    };
  }

  var expandedSlot = slots.find(function(s) { return s.is_expanded; });
  var otherSlots = slots.filter(function(s) { return !s.is_expanded; });
  var spotlightSlot = spotlightUserId ? slots.find(function(s) { return s.user_id === spotlightUserId; }) : null;
  var sidebarSlots = spotlightUserId ? slots.filter(function(s) { return s.user_id !== spotlightUserId; }) : [];

  var videoProducer = rtcManager && rtcManager.producers && rtcManager.producers['video'];

  var renderControls = function() {
    return (
      <div style={{ padding: '6px 8px 0' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ color: 'var(--gold-ink)', fontSize: 11, fontFamily: '"DM Sans", sans-serif', fontWeight: 600, letterSpacing: 0.5, display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'rgba(255,26,60,.12)', borderRadius: 10, padding: '2px 7px', fontSize: 9, color: RED, border: '1px solid rgba(255,26,60,.28)', letterSpacing: 0.8 }}>
              <span style={{ width: 5, height: 5, borderRadius: '50%', background: RED, flexShrink: 0, animation: 'livePulse 1.5s ease-in-out infinite' }} />
              LIVE
            </span>
            Stage {slots.length > 0 && <span style={{ color: '#888' }}>· {slots.length}</span>}
            {viewerCount > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 9, color: '#666', fontWeight: 400 }}>
                👁 {viewerCount >= 1000 ? (Math.floor(viewerCount / 100) / 10).toFixed(1) + 'K' : viewerCount}
              </span>
            )}
            {isLive && uptime > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 9, color: '#888', fontWeight: 400, fontFamily: '"DM Mono", monospace' }}>
                ⏱ {fmtUptime(uptime)}
              </span>
            )}
            {currentSpeaker && (
              <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: CREAM, fontWeight: 500, fontSize: 10, background: 'rgba(var(--gold-rgb),.12)', borderRadius: 10, padding: '2px 8px', border: '1px solid rgba(var(--gold-rgb),.22)' }}>
                <span style={{ fontSize: 9, flexShrink: 0 }}>🎤</span>
                <span style={{ maxWidth: 80, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{currentSpeaker.name}</span>
                <span style={{ color: '#888', fontSize: 9, flexShrink: 0 }}>{Math.floor(speakerDuration / 60) + ':' + (speakerDuration % 60 < 10 ? '0' : '') + (speakerDuration % 60)}</span>
              </span>
            )}
            {Object.keys(raisedHands).length > 0 && (
              <span
                title={Object.values(raisedHands).join(', ')}
                style={{ display: 'flex', alignItems: 'center', gap: 3, background: 'rgba(var(--gold-rgb),.18)', borderRadius: 10, padding: '2px 8px', fontSize: 10, color: 'var(--gold-ink)', border: '1px solid rgba(var(--gold-rgb),.35)', animation: 'panelSpeakPulse 2s ease-in-out infinite', flexShrink: 0, cursor: 'default' }}>
                ✋ {Object.keys(raisedHands).length}
              </span>
            )}
          </span>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button
              onClick={function() {
                var url = window.location.href;
                if (navigator.share) {
                  navigator.share({ title: 'Join me live on SeeWhy', url: url }).catch(function() {});
                } else {
                  navigator.clipboard.writeText(url).then(function() {
                    setShareCopied(true);
                    setTimeout(function() { setShareCopied(false); }, 2200);
                  }).catch(function() { if (addToast) addToast('Copy the URL from your browser', 'info'); });
                }
              }}
              title="Share room link"
              style={{
                background: 'transparent', color: shareCopied ? GOLD : '#888',
                border: '1px solid ' + (shareCopied ? 'rgba(var(--gold-rgb),.4)' : '#333'),
                borderRadius: 6, padding: '4px 8px', fontSize: 11,
                fontFamily: '"DM Sans", sans-serif', cursor: 'pointer',
                transition: 'color 0.2s, border-color 0.2s',
              }}
            >
              {shareCopied ? '✓' : '🔗'}
            </button>
            {isHost && (
              <AudioOnlyToggle
                socket={socket}
                roomId={roomId}
                isAudioOnly={isAudioOnlyRoom}
                videoProducer={videoProducer || null}
              />
            )}
            {isHost && slots.length > 0 && (
              <button
                onClick={function() { panelService.muteAll(socket, roomId); }}
                title="Mute all panelists"
                style={{
                  background: 'transparent', color: '#888', border: '1px solid #333',
                  borderRadius: 6, padding: '4px 8px', fontSize: 11,
                  fontFamily: '"DM Sans", sans-serif', cursor: 'pointer',
                }}
              >
                🔇 All
              </button>
            )}
            {isHost && <PanelPrivacySettings roomId={roomId} addToast={addToast} />}
            {isHost && (
              <BackgroundPicker
                currentBgId={roomBackground}
                currentCustomUrl={roomBgCustomUrl}
                onSelect={function(preset) {
                  panelService.setStageBackground(socket, roomId, preset).catch(function() {
                    if (addToast) addToast('Failed to set background', 'error');
                  });
                }}
              />
            )}
            {isHost && isLive && (
              <button
                onClick={function() {
                  if (brbActive) {
                    socket.emit('brb-end', { roomId: roomId });
                  } else {
                    socket.emit('brb-start', { roomId: roomId, msg: '' });
                  }
                }}
                title={brbActive ? 'End BRB — resume stream' : 'Go BRB'}
                style={{
                  background: brbActive ? 'rgba(var(--gold-rgb),.2)' : 'transparent',
                  color: brbActive ? GOLD : '#888',
                  border: '1px solid ' + (brbActive ? 'rgba(var(--gold-rgb),.4)' : '#333'),
                  borderRadius: 6, padding: '4px 8px', fontSize: 11,
                  fontFamily: '"DM Sans", sans-serif', cursor: 'pointer',
                  transition: 'color 0.2s, border-color 0.2s, background 0.2s',
                }}
              >
                {brbActive ? '▶ Back' : '⏸ BRB'}
              </button>
            )}
            {isHost && (
              <div style={{ position: 'relative' }}>
                <button
                  onClick={function() { setShowInviteMenu(function(v) { return !v; }); }}
                  title="Invite viewer to panel"
                  style={{
                    background: showInviteMenu ? 'rgba(var(--gold-rgb),.2)' : 'transparent',
                    color: showInviteMenu ? GOLD : '#888',
                    border: '1px solid ' + (showInviteMenu ? 'rgba(var(--gold-rgb),.4)' : '#333'),
                    borderRadius: 6, padding: '4px 8px', fontSize: 11,
                    fontFamily: '"DM Sans", sans-serif', cursor: 'pointer',
                  }}
                >
                  👤+
                </button>
                {showInviteMenu && (function() {
                  var panelUserIds = slots.map(function(s) { return s.user_id; });
                  var uninvited = (guests || []).filter(function(g) {
                    var gid = g.guestId || g.userId;
                    return gid && gid !== userId && panelUserIds.indexOf(gid) === -1;
                  });
                  return (
                    <div style={{
                      position: 'absolute', top: 32, right: 0, zIndex: 200,
                      background: 'var(--surf)', border: '1px solid rgba(var(--gold-rgb),.25)',
                      borderRadius: 8, padding: '8px 0', minWidth: 180, maxHeight: 220,
                      overflowY: 'auto', boxShadow: '0 4px 16px rgba(0,0,0,.6)',
                    }}>
                      <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2, padding: '0 10px 6px' }}>INVITE TO PANEL</div>
                      {uninvited.length === 0 && (
                        <div style={{ fontFamily: '"DM Sans",sans-serif', fontSize: 10, color: '#666', textAlign: 'center', padding: '8px 12px' }}>No viewers to invite</div>
                      )}
                      {uninvited.map(function(g) {
                        var gid = g.guestId || g.userId;
                        return (
                          <div key={gid} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 10px', cursor: 'default' }}>
                            <span style={{ flex: 1, fontFamily: '"DM Sans",sans-serif', fontSize: 11, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {g.username || gid.slice(0, 8)}
                            </span>
                            <button
                              onClick={function() {
                                socket.emit('panel:invite', { roomId: roomId, targetUserId: gid }, function(res) {
                                  if (addToast) {
                                    if (res && res.ok) addToast('Invite sent to ' + (g.username || 'viewer'), 'success');
                                    else addToast((res && res.error) || 'Invite failed', 'error');
                                  }
                                });
                                setShowInviteMenu(false);
                              }}
                              style={{
                                background: 'rgba(var(--gold-rgb),.15)', border: '1px solid rgba(var(--gold-rgb),.35)',
                                borderRadius: 4, padding: '3px 8px', color: 'var(--gold-ink)',
                                fontFamily: '"DM Mono",monospace', fontSize: 8, fontWeight: 700,
                                cursor: 'pointer', flexShrink: 0,
                              }}
                            >INVITE</button>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            )}
            {!hasSlot && userId && (
              <button
                onClick={function() { setShowJoinModal(true); }}
                style={{
                  background: 'rgba(var(--gold-rgb),.15)', color: 'var(--gold-ink)',
                  border: '1px solid rgba(var(--gold-rgb),.4)',
                  borderRadius: 20, padding: '5px 14px', fontSize: 12,
                  fontWeight: 700, fontFamily: '"DM Sans", sans-serif', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: 5,
                }}
              >
                <span>✋</span><span>Ask to speak</span>
              </button>
            )}
            {hasSlot && !confirmLeave && (
              <button
                onClick={function() {
                  setConfirmLeave(true);
                  clearTimeout(confirmLeaveTimerRef.current);
                  confirmLeaveTimerRef.current = setTimeout(function() { setConfirmLeave(false); }, 3000);
                }}
                style={{
                  background: 'transparent', color: RED, border: '1px solid ' + RED,
                  borderRadius: 6, padding: '5px 10px', fontSize: 12,
                  fontFamily: '"DM Sans", sans-serif', cursor: 'pointer',
                }}
              >
                Leave Panel
              </button>
            )}
            {hasSlot && confirmLeave && (
              <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                <button
                  onClick={function() { clearTimeout(confirmLeaveTimerRef.current); setConfirmLeave(false); handleLeave(); }}
                  style={{ background: RED, color: CREAM, border: 'none', borderRadius: 6, padding: '5px 10px', fontSize: 12, fontFamily: '"DM Sans", sans-serif', cursor: 'pointer', fontWeight: 700 }}
                >
                  Confirm
                </button>
                <button
                  onClick={function() { clearTimeout(confirmLeaveTimerRef.current); setConfirmLeave(false); }}
                  style={{ background: 'transparent', color: '#888', border: '1px solid #333', borderRadius: 6, padding: '5px 8px', fontSize: 12, fontFamily: '"DM Sans", sans-serif', cursor: 'pointer' }}
                >
                  ✕
                </button>
              </div>
            )}
          </div>
        </div>
        {streamTitle && (
          <div style={{ marginTop: 2, fontFamily: '"DM Sans", sans-serif', fontSize: 9, color: '#666', letterSpacing: 0.3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>
            {streamTitle}
          </div>
        )}
        {isHost && (
          <JoinRequestQueue socket={socket} roomId={roomId} />
        )}
      </div>
    );
  }

  var cols = isAudioOnlyRoom
    ? Math.min(3, slots.length)
    : (slots.length <= 1 ? 1 : slots.length <= 4 ? 2 : slots.length <= 9 ? 3 : slots.length <= 16 ? 4 : 5);

  var bgStyle = bgStyleFromPreset(roomBackground, roomBgCustomUrl);

  return (
    <div style={Object.assign({ display: 'flex', flexDirection: 'column', height: '100%', transition: 'background 0.6s ease' }, bgStyle)}>
      {renderControls()}

      {/* BRB banner */}
      {brbBanner && (
        <div style={{
          margin: '4px 8px 0',
          background: 'rgba(var(--gold-rgb),.1)',
          border: '1px solid rgba(var(--gold-rgb),.35)',
          borderRadius: 8,
          padding: '5px 10px',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}>
          <span style={{ fontSize: 14 }}>⏸</span>
          <span style={{ fontFamily: '"DM Sans", sans-serif', fontSize: 10, color: 'var(--gold-ink)', fontWeight: 600 }}>
            {brbBanner.from} is BRB{brbBanner.msg ? ' — ' + brbBanner.msg : ''}
          </span>
        </div>
      )}

      {/* PK Battle live score banner */}
      {pkBattle && (
        <div style={{
          margin: '4px 8px 0',
          background: pkBattle.active
            ? 'linear-gradient(135deg,rgba(128,0,32,.3),rgba(var(--gold-rgb),.15))'
            : 'rgba(var(--gold-rgb),.12)',
          border: '1px solid ' + (pkBattle.active ? 'rgba(128,0,32,.5)' : 'rgba(var(--gold-rgb),.4)'),
          borderRadius: 8,
          padding: '6px 10px',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          transition: 'all 0.3s ease',
        }}>
          <div style={{ fontFamily: '"DM Sans",sans-serif', fontSize: 9, color: pkBattle.active ? '#FF1A3C' : GOLD, letterSpacing: 1, flexShrink: 0 }}>
            {pkBattle.active ? '⚔ LIVE' : '🏆 RESULT'}
          </div>
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'center' }}>
            <span style={{ fontFamily: '"DM Sans",sans-serif', fontWeight: 700, fontSize: 11, color: 'var(--text)', maxWidth: 70, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {pkBattle.challenger}
            </span>
            <span style={{ fontFamily: '"Bebas Neue",sans-serif', fontSize: 18, color: '#FF1A3C', minWidth: 26, textAlign: 'center' }}>
              {pkBattle.challengerScore}
            </span>
            <span style={{ fontFamily: '"DM Sans",sans-serif', fontSize: 9, color: 'var(--muted)' }}>VS</span>
            <span style={{ fontFamily: '"Bebas Neue",sans-serif', fontSize: 18, color: 'var(--gold-ink)', minWidth: 26, textAlign: 'center' }}>
              {pkBattle.defenderScore}
            </span>
            <span style={{ fontFamily: '"DM Sans",sans-serif', fontWeight: 700, fontSize: 11, color: 'var(--text)', maxWidth: 70, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {pkBattle.defender}
            </span>
          </div>
          {pkBattle.winner && (
            <div style={{ fontFamily: '"DM Sans",sans-serif', fontSize: 8, color: 'var(--gold-ink)', flexShrink: 0 }}>
              🏆 {pkBattle.winner}
            </div>
          )}
        </div>
      )}

      {slots.length === 0 ? (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, color: '#555', fontFamily: '"DM Sans", sans-serif' }}>
          <div style={{ fontSize: 36 }}>🎙</div>
          <div style={{ fontSize: 14 }}>No one is on stage yet</div>
          {userId && !hasSlot && (
            <button
              onClick={function() { setShowJoinModal(true); }}
              style={{
                background: GOLD, color: 'var(--bg)', border: 'none',
                borderRadius: 24, padding: '11px 28px', fontSize: 14,
                fontWeight: 700, fontFamily: '"DM Sans", sans-serif', cursor: 'pointer',
                display: 'flex', alignItems: 'center', gap: 7,
              }}
            >
              <span>✋</span><span>Be the first to speak</span>
            </button>
          )}
        </div>
      ) : spotlightSlot ? (
        <div style={{ flex: 1, display: 'flex', gap: 6, padding: 8 }}>
          <div style={{ flex: '0 0 70%' }}>
            <PanelTile {...tileProps(spotlightSlot)} />
          </div>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4, overflowY: 'auto' }}>
            {sidebarSlots.map(function(slot) {
              return (
                <div key={slot.slot_index} style={{ flexShrink: 0 }}>
                  <PanelTile {...tileProps(slot)} />
                </div>
              );
            })}
          </div>
        </div>
      ) : expandedSlot ? (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8, padding: 8 }}>
          <div style={{ flex: 1 }}>
            <PanelTile {...tileProps(expandedSlot)} />
          </div>
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto' }}>
            {otherSlots.map(function(slot) {
              return (
                <div key={slot.slot_index} style={{ minWidth: 70, width: 70, flexShrink: 0 }}>
                  <PanelTile {...tileProps(slot)} />
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(' + cols + ', 1fr)', gap: 6, padding: 8, transition: 'grid-template-columns 0.35s ease' }}>
          {slots.map(function(slot) {
            var key = slot.user_id || ('slot-' + slot.slot_index);
            var isNew = !prevSlotKeysRef.current.has(key);
            var isExiting = exitingIds.has(slot.user_id);
            prevSlotKeysRef.current.add(key);
            return (
              <div
                key={slot.slot_index}
                style={{
                  animation: isExiting
                    ? 'panelTileExit 0.35s ease forwards'
                    : isNew
                      ? 'panelTileEnter 0.35s ease'
                      : 'none',
                  transition: 'opacity 0.2s, transform 0.2s',
                }}
              >
                <PanelTile {...tileProps(slot)} />
              </div>
            );
          })}
        </div>
      )}

      {/* On-stage avatar strip — video mode only; audio-only tiles already show names */}
      {slots.length > 0 && !isAudioOnlyRoom && (
        <div style={{ padding: '0 8px 4px', display: 'flex', alignItems: 'center', gap: 8, overflowX: 'auto' }}>
          <span style={{ color: '#444', fontSize: 8, fontFamily: '"DM Sans", sans-serif', flexShrink: 0, letterSpacing: 0.8, textTransform: 'uppercase' }}>On stage</span>
          {slots.map(function(slot) {
            var isSpeaking = currentSpeaker && currentSpeaker.userId === slot.user_id;
            return (
              <div key={slot.user_id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                {slot.avatar_url ? (
                  <img src={slot.avatar_url} alt={slot.display_name} style={{ width: 22, height: 22, borderRadius: '50%', objectFit: 'cover', border: isSpeaking ? ('2px solid ' + GOLD) : '2px solid var(--card2)', transition: 'border-color 0.2s' }} />
                ) : (
                  <div style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--surf)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, color: CREAM, fontFamily: '"DM Sans", sans-serif', border: isSpeaking ? ('2px solid ' + GOLD) : '2px solid var(--card2)', transition: 'border-color 0.2s' }}>
                    {(slot.display_name || '?')[0].toUpperCase()}
                  </div>
                )}
                <span style={{ fontSize: 7, color: '#666', fontFamily: '"DM Sans", sans-serif', maxWidth: 34, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{slot.display_name}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Reaction bar + floating emojis (relative container for floats) */}
      {slots.length > 0 && (
        <div style={{ position: 'relative', padding: '2px 8px 4px', display: 'flex', justifyContent: 'center' }}>
          <PanelReactionBar socket={socket} roomId={roomId} userId={userId} />
        </div>
      )}

      {/* Compact chat tray for panelists — collapsed by default, unread badge shows */}
      <PanelChatTray
        socket={socket}
        roomId={roomId}
        userId={userId}
        username={username}
      />

      {showJoinModal && (
        <PanelJoinModal
          socket={socket}
          roomId={roomId}
          onJoined={handleJoined}
          onCancel={function() { setShowJoinModal(false); }}
        />
      )}

      {panelInvite && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.72)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999 }}>
          <div style={{ background: 'var(--surf)', border: '1px solid rgba(var(--gold-rgb),.45)', borderRadius: 14, padding: '24px 22px', maxWidth: 300, width: '90%', textAlign: 'center' }}>
            <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 22, color: 'var(--gold-ink)', marginBottom: 6, letterSpacing: 1 }}>PANEL INVITE</div>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: CREAM, marginBottom: 18, lineHeight: 1.5 }}>
              <strong>{panelInvite.fromUsername}</strong> is inviting you to join the panel
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button
                onClick={function() { setShowJoinModal(true); setPanelInvite(null); }}
                style={{ background: 'rgba(var(--gold-rgb),.2)', border: '1px solid rgba(var(--gold-rgb),.5)', borderRadius: 8, padding: '9px 18px', color: 'var(--gold-ink)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, cursor: 'pointer', letterSpacing: 1 }}>
                JOIN PANEL
              </button>
              <button
                onClick={function() { setPanelInvite(null); }}
                style={{ background: 'rgba(255,26,60,.08)', border: '1px solid rgba(255,26,60,.3)', borderRadius: 8, padding: '9px 18px', color: RED, fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, cursor: 'pointer', letterSpacing: 1 }}>
                DECLINE
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
