import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Mic, MicOff, Video, VideoOff, Maximize2, Minimize2, Crown, Link, Radio, GripVertical } from 'lucide-react';
import GuestDestinationsPanel from './GuestDestinationsPanel';
import GuestStreamingPermissions from './GuestStreamingPermissions';
import SpeakingIndicator from './SpeakingIndicator';
import { useVAD } from '../../hooks/useVAD';
var OCT = 'polygon(25% 0%, 75% 0%, 100% 25%, 100% 75%, 75% 100%, 25% 100%, 0% 75%, 0% 25%)';
var GOLD = '#FFB800';
var CRIMSON = '#FF1564';
var T = {
  fontFamily: 'Barlow Condensed, sans-serif'
};
var ROLE_GLOW = {
  host: '#FFB800',
  'co-host': '#FFB800',
  speaker: '#00FF88',
  guest: '#FF8C00',
  viewer: 'rgba(255,255,255,0.2)'
};
var LAYOUTS = [1, 2, 4, 6, 9, 12, 16, 20];
function getGridClass(slots) {
  if (slots <= 1) return 'grid-cols-1';
  if (slots <= 2) return 'grid-cols-2';
  if (slots <= 4) return 'grid-cols-2 sm:grid-cols-4';
  if (slots <= 6) return 'grid-cols-3';
  if (slots <= 9) return 'grid-cols-3';
  if (slots <= 12) return 'grid-cols-4';
  return 'grid-cols-5';
}
function GuestTile({
  participant,
  isSpotlight,
  compact,
  isHost: isHostUser,
  isHostBadge,
  onSpotlight,
  isHostUser: hostCtrl,
  externalSpeaking
}) {
  var [simSpeaking, setSimSpeaking] = useState(false);
  var videoRef = useRef(null);

  // Use real speaking data when available; fall back to simulation
  var hasRealData = externalSpeaking !== undefined && externalSpeaking !== null;
  var speaking = hasRealData ? externalSpeaking : simSpeaking;

  // Derived display values
  var glow = ROLE_GLOW[participant && participant.role] || ROLE_GLOW.viewer;
  var connDots = Math.min(4, Math.max(1, participant && participant.signal_strength != null ? participant.signal_strength : 3));

  // Fallback sim-speaking when no real VAD data
  useEffect(function () {
    if (compact || hasRealData) return;
    var interval = setInterval(function () {
      return setSimSpeaking(Math.random() > 0.6);
    }, 800);
    return function () {
      return clearInterval(interval);
    };
  }, [compact, hasRealData]);

  // Attach remote/local stream to <video> element
  useEffect(function () {
    if (!videoRef.current) return;
    var s = participant && participant.remoteStream || null;
    if (videoRef.current.srcObject !== s) {
      videoRef.current.srcObject = s;
      if (s) videoRef.current.play && videoRef.current.play().catch(function () {});
    }
  }, [participant && participant.remoteStream]);
  var px = isSpotlight ? 180 : compact ? 60 : 110;
  var stream = participant && participant.remoteStream;
  var hasVideo = !!stream && (participant && participant.is_video_enabled) !== false && (stream.getVideoTracks ? stream.getVideoTracks().some(function (t) {
    return t.enabled && t.readyState !== 'ended';
  }) : true);
  var isLocal = !!(participant && participant.isLocal);
  return <SpeakingIndicator isSpeaking={speaking && !compact} isHost={isHostUser}>
    <motion.div layout initial={{
      opacity: 0,
      scale: 0.8
    }} animate={{
      opacity: 1,
      scale: 1
    }} exit={{
      opacity: 0,
      scale: 0.8
    }} className="relative group flex flex-col items-center gap-1">
      {/* Speaking pulse ring */}
      {speaking && !compact && <div className="absolute animate-ping rounded-full" style={{
        clipPath: OCT,
        width: px + 12,
        height: px + 12,
        background: `${glow}18`,
        top: -6,
        left: -6,
        zIndex: 0
      }} />}

      {/* Octagonal cell */}
      <div className={`w-full h-full rounded-lg border-2 overflow-hidden bg-gradient-to-br from-[#1a0a20] to-[#0d0618] flex flex-col relative transition-all duration-200 ${speaking && !compact ? 'border-[#00F5FF] shadow-[0_0_16px_rgba(0,245,255,0.4)]' : 'border-white/10 group-hover:border-[#FFB800]/40'}`}>
        {/* Video feed or avatar */}
        <div className="flex-1 flex items-center justify-center relative">
          {hasVideo && <video ref={videoRef} autoPlay playsInline muted={isLocal} className="absolute inset-0 w-full h-full object-cover" />}
          {/* Avatar shown when no video */}
          {!hasVideo && <div style={{
            width: isSpotlight ? 96 : compact ? 40 : 56,
            height: isSpotlight ? 96 : compact ? 40 : 56,
            borderRadius: '50%',
            overflow: 'hidden',
            background: 'linear-gradient(to bottom right, #FF1564, #FFB800)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: isSpotlight ? 32 : compact ? 14 : 20,
            fontWeight: 700,
            color: '#fff'
          }}>
            {participant.user_name && (participant.user_name.charAt(0) && participant.user_name.charAt(0).toUpperCase)()}
          </div>}
          {speaking && !compact && <div className="absolute flex items-end gap-0.5 bottom-10 left-1/2 -translate-x-1/2 z-10">
              {[3, 5, 4, 6, 3].map(function (h, i) {
              return <motion.div key={i} animate={{
                height: [h, h * 1.8, h]
              }} transition={{
                duration: 0.3,
                repeat: Infinity,
                delay: i * 0.05
              }} className="w-0.5 rounded-full bg-[#00F5FF]" style={{
                height: h
              }} />;
            })}
            </div>}
        </div>

        {/* Bottom overlay */}
        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 to-transparent p-2">
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1 min-w-0">
              {isHostUser && <Crown className="w-3 h-3 text-[#FFB800] shrink-0" />}
              <p className={`text-white font-semibold truncate ${compact ? 'text-[11px]' : 'text-xs'}`}>
                {participant.user_name}
              </p>
            </div>
            {!compact && <div className="flex items-center gap-1 shrink-0">
                {participant.is_audio_enabled !== false ? <Mic className="w-2.5 h-2.5 text-[#00FF88]" /> : <MicOff className="w-2.5 h-2.5 text-[#FF2040]" />}
                {Array.from({
                length: connDots
              }).map(function (_, i) {
                return <div key={i} className="w-1 h-1 rounded-full bg-[#00FF88]" />;
              })}
              </div>}
          </div>
        </div>

        {/* Hover controls */}
        {!compact && <div className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
            <button onClick={function () {
            return onSpotlight && onSpotlight(participant.id);
          }} aria-label={isSpotlight ? 'Remove from spotlight' : 'Spotlight guest'} className="rounded bg-black/60 hover:bg-[#FFB800]/20 flex items-center justify-center" style={{
            minWidth: 44,
            minHeight: 44
          }}>
              {isSpotlight ? <Minimize2 className="w-3 h-3 text-white" /> : <Maximize2 className="w-3 h-3 text-white" />}
            </button>
            {hostCtrl && <GuestStreamingPermissions participant={participant} isHost={hostCtrl} onPermissionChange={function () {}} />}
          </div>}

        {/* Live badge */}
        {participant && participant.is_streaming && <div className="absolute top-2 left-1/2 -translate-x-1/2 flex items-center gap-1 px-1.5 py-px rounded-full" style={{
          background: '#FF2040',
          border: '1px solid rgba(255,184,0,0.5)'
        }}>
            <div className="w-1 h-1 rounded-full bg-white animate-pulse" />
            <span className="text-[7px] font-black text-white uppercase" style={T}>Live</span>
          </div>}

        {/* Muted indicator */}
        {participant && participant.is_audio_enabled === false && !compact && <div className="absolute bottom-2 right-2 w-5 h-5 rounded-full flex items-center justify-center" style={{
          background: 'rgba(200,50,50,0.85)'
        }}>
            <MicOff className="w-2.5 h-2.5 text-white" />
          </div>}

        {/* Spotlight toggle */}
        {!compact && <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
            <button onClick={function (e) {
            e.stopPropagation();
            onSpotlight && onSpotlight(participant.id);
          }} aria-label={isSpotlight ? 'Remove from spotlight' : 'Spotlight guest'} className="rounded flex items-center justify-center" style={{
            minWidth: 44,
            minHeight: 44,
            background: 'rgba(0,0,0,0.7)',
            border: 'none',
            cursor: 'pointer'
          }}>
              {isSpotlight ? <Minimize2 className="w-3 h-3 text-white" /> : <Maximize2 className="w-3 h-3 text-white" />}
            </button>
          </div>}
      </div>

      {/* Name + role + controls */}
      {!compact && <div className="flex flex-col items-center gap-0.5" style={{
        maxWidth: px + 8
      }}>
          <div className="flex items-center gap-1">
            {isHostBadge && <Crown className="w-2.5 h-2.5" style={{
            color: GOLD
          }} />}
            <p className="text-white font-black truncate" style={{
            fontFamily: T.fontFamily,
            fontSize: 9,
            maxWidth: px,
            textShadow: '0 0 6px ' + glow
          }}>
              {participant && participant.user_name}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <span className="px-1 py-px rounded text-[7px] font-black uppercase" style={{
            background: glow + '22',
            color: glow,
            border: '1px solid ' + glow + '44',
            fontFamily: T.fontFamily
          }}>
              {participant && participant.role}
            </span>
            {(participant && participant.is_audio_enabled) !== false ? <Mic className="w-2 h-2 text-[#00FF88]" /> : <MicOff className="w-2 h-2 text-red-400" />}
            {participant && participant.is_video_enabled ? <Video className="w-2 h-2" style={{
            color: GOLD
          }} /> : <VideoOff className="w-2 h-2 text-red-400" />}
          </div>
          {/* Host controls */}
          {isHostUser && <div className="opacity-0 group-hover:opacity-100 transition-opacity mt-0.5">
              <GuestStreamingPermissions participant={participant} isHost={isHostUser} onPermissionChange={function () {}} />
            </div>}
        </div>}
    </motion.div>
    </SpeakingIndicator>;
}
function EmptySlot(props) {
  var onInvite = props.onInvite;
  var isHost = props.isHost;
  return <motion.div initial={{
    opacity: 0
  }} animate={{
    opacity: 0.4
  }} role="button" tabIndex={0} aria-label="Invite a guest to the stage" className="flex flex-col items-center gap-1 cursor-pointer group" onClick={onInvite} onKeyDown={function (e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (onInvite) onInvite();
    }
  }}>
      <div style={{
      clipPath: OCT,
      width: 80,
      height: 80,
      background: 'rgba(255,255,255,0.02)',
      border: '2px dashed rgba(255,184,0,0.15)'
    }} className="flex items-center justify-center group-hover:border-[#FFB800]/40 transition-all">
        {isHost && <Link className="w-4 h-4" style={{
        color: 'rgba(255,184,0,0.3)'
      }} />}
      </div>
      {isHost && <p className="text-[8px] font-black uppercase opacity-0 group-hover:opacity-100 transition-opacity" style={{
      color: 'rgba(255,184,0,0.5)',
      ...T
    }}>
          Invite
        </p>}
    </motion.div>;
}

/* ───── main component ───── */
export default React.memo(function GuestGrid({
  participants = [],
  isHost,
  onInvite,
  hostId,
  maxGuests = 20,
  remoteStreams,
  // Map<peerId, MediaStream> from useWebRTCPeers
  peerUserIds,
  // Map<peerId, userId> from useWebRTCPeers
  localStream,
  // MediaStream from useLocalMedia (for current user's tile)
  currentUserId,
  // current user's id, to identify which tile gets localStream
  speakingIds = {}
}) {
  var [layoutSlots, setLayoutSlots] = useState(function () {
    try {
      return parseInt(localStorage.getItem('guest_grid_slots') || '4', 10) || 4;
    } catch {
      return 4;
    }
  });
  var [spotlightId, setSpotlightId] = useState(null);
  var [showDestsFor, setShowDestsFor] = useState(null);

  // Build stream map for VAD: { userId: MediaStream }
  var vadStreams = useMemo(function () {
    var map = {};
    if (currentUserId && localStream) map[currentUserId] = localStream;
    if (remoteStreams && peerUserIds) {
      peerUserIds.forEach(function (uid, peerId) {
        var s = remoteStreams.get(peerId);
        if (s) map[uid] = s;
      });
    }
    return map;
  }, [localStream, remoteStreams, peerUserIds, currentUserId]);

  // Real Web Audio VAD; falls back to speakingIds prop when no streams available
  var vadResult = useVAD({
    streams: vadStreams
  });
  var activeSpeakers = Object.keys(vadStreams).length > 0 ? vadResult : speakingIds;
  var speakers = participants.filter(function (p) {
    return ['host', 'co-host', 'speaker', 'guest'].includes(p.role);
  }).slice(0, maxGuests).map(function (p) {
    var isLocalUser = currentUserId && p.user_id === currentUserId;
    if (isLocalUser && localStream) {
      return {
        ...p,
        remoteStream: localStream,
        isLocal: true
      };
    }
    var peerId = peerUserIds ? Array.from(peerUserIds.entries()).find(function ([, uid]) {
      return uid === p.user_id;
    }) && Array.from(peerUserIds.entries()).find(function ([, uid]) {
      return uid === p.user_id;
    })[0] : undefined;
    var stream = peerId && remoteStreams ? remoteStreams.get(peerId) : undefined;
    return {
      ...p,
      remoteStream: stream
    };
  });
  var viewers = participants.filter(function (p) {
    return p.role === 'viewer';
  });
  var empty = Math.max(0, layoutSlots - speakers.length);
  var spotlightGuest = spotlightId ? speakers.find(function (s) {
    return s.id === spotlightId;
  }) : null;
  return <div className="h-full flex flex-col rounded-xl overflow-hidden" style={{
    background: 'rgba(3,3,10,0.7)',
    border: '1px solid rgba(255,184,0,0.12)'
  }}>

      {/* Per-guest destinations panel */}
      {isHost && showDestsFor && <div className="shrink-0 px-2 pt-2">
          <GuestDestinationsPanel participantUserId={showDestsFor} guestName={participants.find(function (p) {
        return p.user_id === showDestsFor;
      }) && participants.find(function (p) {
        return p.user_id === showDestsFor;
      }).user_name || 'Guest'} />
        </div>}

      {/* Top bar */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-white/5 shrink-0" style={{
      background: 'rgba(3,3,10,0.9)'
    }}>
        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full flex items-center gap-1" style={{
        ...T,
        background: 'rgba(255,21,100,0.6)',
        color: GOLD,
        border: '1px solid rgba(255,184,0,0.3)'
      }}>
          <Radio className="w-2.5 h-2.5" />
          {speakers.length}/{maxGuests} on stage
        </span>
        {viewers.length > 0 && <span className="text-[10px]" style={{
        ...T,
        color: 'rgba(255,255,255,0.35)'
      }}>
            · {viewers.length} viewing
          </span>}
        <div className="flex gap-1 ml-auto shrink-0 overflow-x-auto" style={{
        scrollbarWidth: 'none',
        msOverflowStyle: 'none'
      }}>
          {LAYOUTS.map(function (n) {
          return <button key={n} onClick={function () {
            setLayoutSlots(n);
            try {
              localStorage.setItem('guest_grid_slots', String(n));
            } catch {}
          }} aria-label={`Show ${n} stage slots`} aria-pressed={layoutSlots === n} className="text-[9px] rounded border transition-all flex items-center justify-center shrink-0" style={{
            minWidth: 44,
            minHeight: 44,
            border: `1px solid ${layoutSlots === n ? GOLD : 'rgba(255,255,255,0.1)'}`,
            color: layoutSlots === n ? GOLD : 'rgba(255,255,255,0.35)',
            background: layoutSlots === n ? 'rgba(255,184,0,0.1)' : 'transparent',
            cursor: 'pointer'
          }}>
              {n}
            </button>;
        })}
        </div>
      </div>

      {/* Spotlight layout */}
      {spotlightGuest ? <div className="flex-1 flex flex-col gap-3 p-3 overflow-hidden">
          <div className="flex justify-center">
            <GuestTile participant={spotlightGuest} isSpotlight isHostBadge={spotlightGuest.user_id === hostId} isHostUser={isHost} onSpotlight={function () {
          setSpotlightId(null);
        }} externalSpeaking={activeSpeakers[spotlightGuest.user_id]} />
          </div>
          <div className="flex gap-3 overflow-x-auto justify-center pb-1">
            {speakers.filter(function (s) {
          return s.id !== spotlightId;
        }).map(function (p) {
          return <GuestTile key={p.id} participant={p} compact isHostBadge={p.user_id === hostId} isHostUser={isHost} onSpotlight={function (id) {
            setSpotlightId(id);
          }} externalSpeaking={activeSpeakers[p.user_id]} />;
        })}
          </div>
        </div> : <div className={`flex-1 p-3 grid ${getGridClass(layoutSlots)} gap-4 content-center overflow-auto place-items-center`}>
          <AnimatePresence>
            {speakers.map(function (p) {
          return <GuestTile key={p.id} participant={p} isHostBadge={p.user_id === hostId} isHostUser={isHost} onSpotlight={function (id) {
            setSpotlightId(id);
          }} externalSpeaking={activeSpeakers[p.user_id]} />;
        })}
            {Array.from({
          length: Math.min(empty, 8)
        }).map(function (_, i) {
          return <EmptySlot key={'empty-' + i} onInvite={onInvite} isHost={isHost} />;
        })}
          </AnimatePresence>
        </div>}

      {/* Viewers strip */}
      {viewers.length > 0 && <div className="shrink-0 px-3 py-2 flex items-center gap-2 overflow-x-auto border-t" style={{
      borderColor: 'rgba(255,255,255,0.04)',
      background: 'rgba(0,0,0,0.25)'
    }}>
          <span className="text-[8px] font-black uppercase shrink-0" style={{
        ...T,
        color: 'rgba(255,255,255,0.2)'
      }}>
            Watching
          </span>
          {viewers.slice(0, 16).map(function (v) {
        return <div key={v.id} title={v.user_name} className="w-5 h-5 rounded-full shrink-0 flex items-center justify-center text-[7px] font-black text-white" style={{
          background: 'linear-gradient(135deg, ' + CRIMSON + ', ' + GOLD + ')'
        }}>
              {v.user_name && v.user_name.charAt(0) ? v.user_name.charAt(0).toUpperCase() : '?'}
            </div>;
      })}
          {viewers.length > 16 && <span className="text-[8px] shrink-0" style={{
        color: 'rgba(255,255,255,0.25)',
        ...T
      }}>
              +{viewers.length - 16}
            </span>}
        </div>}
    </div>;
});