import React, { useReducer, useRef, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Mic, MicOff, Video, VideoOff, X, Star, Headphones } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import SpeakerHighlightSettings from './SpeakerHighlightSettings';
var MAX_PANEL_GUESTS = 20;
var OCT = 'polygon(29% 0%,71% 0%,100% 29%,100% 71%,71% 100%,29% 100%,0% 71%,0% 29%)';
var GOLD = '#FFB800';
var SPEAKER_SCALE = {
  glow: 1.05,
  zoom: 1.06,
  pulse: 1,
  dim: 1,
  off: 1
};
var SPEAKER_RING_SHOW = {
  glow: true,
  zoom: false,
  pulse: true,
  dim: false,
  off: false
};
var SPEAKER_LABEL_SHOW = {
  glow: true,
  zoom: false,
  pulse: true,
  dim: true,
  off: false
};
var ROLE_CONFIG = {
  HOST: {
    label: 'HOST',
    color: '#FFB800',
    icon: '👑',
    textColor: '#000'
  },
  COHOST: {
    label: 'CO-HOST',
    color: '#FFB800',
    icon: '⚡',
    textColor: '#000'
  },
  FEATURED: {
    label: 'FEATURED',
    color: '#FF2040',
    icon: '⭐',
    textColor: '#fff'
  },
  GUEST: {
    label: 'GUEST',
    color: '#FF8C00',
    icon: '🎙',
    textColor: '#000'
  },
  VIEWER: {
    label: 'VIEWER',
    color: '#666',
    icon: '👁',
    textColor: '#fff'
  }
};

// ── Grid engine: maps guest count → column count (1×1 → 4×5) ─────────────
function getGridCols(count) {
  if (count <= 1) return 1;
  if (count <= 4) return 2;
  if (count <= 9) return 3;
  if (count <= 16) return 4;
  return 5;
}

// ── Reducer ───────────────────────────────────────────────────────────────
var initState = {
  spotlight: null,
  expanded: null,
  guests: []
};
function reducer(state, action) {
  switch (action.type) {
    case 'SET_GUESTS':
      return {
        ...state,
        guests: action.payload
      };
    case 'ADD_GUEST':
      if (state.guests.length >= MAX_PANEL_GUESTS) return state;
      return {
        ...state,
        guests: [...state.guests, action.payload]
      };
    case 'REMOVE_GUEST':
      return {
        ...state,
        guests: state.guests.filter(function (g) {
          return g.id !== action.id;
        }),
        spotlight: state.spotlight === action.id ? null : state.spotlight,
        expanded: state.expanded === action.id ? null : state.expanded
      };
    case 'TOGGLE_MIC':
      return {
        ...state,
        guests: state.guests.map(function (g) {
          return g.id === action.id ? {
            ...g,
            micMuted: !g.micMuted
          } : g;
        })
      };
    case 'TOGGLE_CAM':
      return {
        ...state,
        guests: state.guests.map(function (g) {
          return g.id === action.id ? {
            ...g,
            camOff: !g.camOff
          } : g;
        })
      };
    case 'SET_SPOTLIGHT':
      return {
        ...state,
        spotlight: state.spotlight === action.id ? null : action.id
      };
    case 'SET_EXPANDED':
      return {
        ...state,
        expanded: state.expanded === action.id ? null : action.id
      };
    case 'PROMOTE_GUEST':
      {
        var ORDER = ['VIEWER', 'GUEST', 'FEATURED', 'COHOST'];
        return {
          ...state,
          guests: state.guests.map(function (g) {
            if (g.id !== action.id) return g;
            var idx = ORDER.indexOf(g.role);
            var next = ORDER[Math.min(idx + 1, ORDER.length - 1)];
            return {
              ...g,
              role: next
            };
          })
        };
      }
    default:
      return state;
  }
}

// ── Video feed inside an octagon ──────────────────────────────────────────
function VideoOctInner({
  stream
}) {
  var vRef = useRef(null);
  useEffect(function () {
    if (vRef.current && stream) vRef.current.srcObject = stream;
  }, [stream]);
  if (!stream) return null;
  return <video ref={vRef} autoPlay playsInline muted style={{
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    position: 'absolute',
    inset: 0
  }} />;
}

// ── Single octagonal guest cell ───────────────────────────────────────────
function OctCell({
  guest,
  size,
  onClick,
  onDoubleClick,
  isSpotlight,
  isSpeaking,
  stream,
  highlightStyle = 'glow',
  anySpeaking = false,
  quickOpen = false,
  onLongPress,
  onQuickMute,
  onQuickPin,
  onQuickRemove,
  quality = 'good'
}) {
  var role = ROLE_CONFIG[guest.role] || ROLE_CONFIG.GUEST;
  var initials = (guest.name || 'G').slice(0, 2).toUpperCase();
  var pressTimer = useRef(null);
  var longFired = useRef(false);

  // Long-press (480ms) opens the host quick-action overlay; the follow-up click is suppressed
  function startPress() {
    longFired.current = false;
    if (!onLongPress) return;
    pressTimer.current = setTimeout(function () {
      longFired.current = true;
      onLongPress();
    }, 480);
  }
  function cancelPress() {
    clearTimeout(pressTimer.current);
  }
  function handleCellClick() {
    cancelPress();
    if (longFired.current) {
      longFired.current = false;
      return;
    }
    onClick && onClick();
  }
  var hasLiveCam = !!stream && !guest.camOff;
  return <motion.div layout initial={{
    scale: 0,
    opacity: 0
  }} animate={{
    scale: isSpeaking ? SPEAKER_SCALE[highlightStyle] || 1 : 1,
    opacity: highlightStyle === 'dim' && anySpeaking && !isSpeaking ? 0.55 : 1
  }} exit={{
    scale: 0,
    opacity: 0
  }} whileTap={{
    scale: 0.9
  }} onClick={handleCellClick} onDoubleClick={onDoubleClick} onPointerDown={startPress} onPointerUp={cancelPress} onPointerLeave={cancelPress} style={{
    position: 'relative',
    width: size,
    height: size,
    cursor: 'pointer',
    flexShrink: 0
  }}>
      {/* Speaker highlight ring — style-dependent (contained, no overlap) */}
      {highlightStyle === 'pulse' && isSpeaking ? <motion.div animate={{
      opacity: [0.45, 1, 0.45]
    }} transition={{
      duration: 0.9,
      repeat: Infinity,
      ease: 'easeInOut'
    }} style={{
      position: 'absolute',
      inset: 0,
      clipPath: OCT,
      background: GOLD,
      filter: 'drop-shadow(0 0 10px rgba(255,184,0,0.85))'
    }} /> : <div style={{
      position: 'absolute',
      inset: 0,
      clipPath: OCT,
      background: SPEAKER_RING_SHOW[highlightStyle] && isSpeaking ? GOLD : isSpotlight ? GOLD + '70' : role.color + '50',
      transition: 'background 0.2s',
      filter: SPEAKER_RING_SHOW[highlightStyle] && isSpeaking ? 'drop-shadow(0 0 10px rgba(255,184,0,0.85))' : 'none'
    }} />}
      {/* Inner content */}
      <div style={{
      position: 'absolute',
      inset: 3,
      clipPath: OCT,
      background: '#0d0618',
      overflow: 'hidden',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center'
    }}>
        {hasLiveCam ? <VideoOctInner stream={stream} /> : <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 4
      }}>
            <div style={{
          position: 'relative',
          width: size * 0.38,
          height: size * 0.38,
          borderRadius: '50%',
          background: isSpeaking ? role.color + '28' : role.color + '18',
          border: '2px solid ' + (isSpeaking ? role.color : role.color + '50'),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: size * 0.18,
          fontWeight: 900,
          color: role.color,
          fontFamily: 'Barlow Condensed, sans-serif',
          transition: 'border-color 0.2s, background 0.2s',
          boxShadow: isSpeaking ? '0 0 ' + size * 0.1 + 'px ' + role.color + '55' : 'none'
        }}>
              {guest.avatar_url ? React.createElement('img', {
            src: guest.avatar_url,
            style: {
              width: '100%',
              height: '100%',
              borderRadius: '50%',
              objectFit: 'cover'
            }
          }) : initials}
            </div>
            {/* Waveform bars — visible when audio-only guest is speaking */}
            {isSpeaking && <div style={{
          display: 'flex',
          alignItems: 'flex-end',
          gap: 2,
          height: size * 0.14
        }}>
                {[0.4, 0.75, 1, 0.75, 0.4].map(function (h, i) {
            return React.createElement(motion.div, {
              key: i,
              animate: {
                scaleY: [h, 1, h * 0.5, 1, h]
              },
              transition: {
                duration: 0.6,
                repeat: Infinity,
                delay: i * 0.08,
                ease: 'easeInOut'
              },
              style: {
                width: size * 0.045,
                borderRadius: 2,
                background: role.color,
                transformOrigin: 'bottom',
                height: size * 0.14
              }
            });
          })}
              </div>}
          </div>}
      </div>
      {/* Audio-only badge */}
      {guest.camOff && !guest.micMuted && <div style={{
      position: 'absolute',
      top: size * 0.3,
      right: size * 0.07,
      background: 'rgba(0,255,136,0.18)',
      border: '1px solid rgba(0,255,136,0.4)',
      borderRadius: 99,
      padding: '1px 3px',
      zIndex: 3,
      display: 'flex',
      alignItems: 'center'
    }}>
          <Headphones size={size * 0.09} color="#00FF88" />
        </div>}
      {/* Mic indicator */}
      <div style={{
      position: 'absolute',
      bottom: size * 0.12,
      left: '50%',
      transform: 'translateX(-50%)',
      width: size * 0.22,
      height: size * 0.22,
      borderRadius: '50%',
      background: guest.micMuted ? 'rgba(239,68,68,0.9)' : 'rgba(0,255,136,0.9)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 2
    }}>
        {guest.micMuted ? <MicOff size={size * 0.1} color="#fff" /> : <Mic size={size * 0.1} color="#fff" />}
      </div>
      {/* Connection quality dot */}
      <div style={{
      position: 'absolute',
      top: size * 0.14,
      right: size * 0.14,
      width: size * 0.11,
      height: size * 0.11,
      borderRadius: '50%',
      background: quality === 'good' ? '#00FF88' : quality === 'ok' ? '#FFB800' : '#FF2040',
      zIndex: 3,
      boxShadow: '0 0 3px rgba(0,0,0,0.7)'
    }} />
      {/* Hand-raise badge */}
      {guest.handRaised && <motion.div animate={{
      scale: [1, 1.25, 1],
      rotate: [0, 18, -12, 0]
    }} transition={{
      duration: 1.1,
      repeat: Infinity
    }} style={{
      position: 'absolute',
      top: size * 0.03,
      right: size * 0.03,
      fontSize: size * 0.19,
      zIndex: 4,
      filter: 'drop-shadow(0 0 5px rgba(255,184,0,0.95))',
      lineHeight: 1,
      pointerEvents: 'none'
    }}>
          🖐
        </motion.div>}
      {/* Role badge */}
      <div style={{
      position: 'absolute',
      top: size * 0.06,
      left: '50%',
      transform: 'translateX(-50%)',
      background: role.color,
      borderRadius: 99,
      padding: '1px 5px',
      fontSize: size * 0.09,
      fontWeight: 900,
      color: role.textColor,
      fontFamily: 'Barlow Condensed, sans-serif',
      letterSpacing: '0.04em',
      whiteSpace: 'nowrap',
      zIndex: 2
    }}>
        {role.label}
      </div>
      {/* Name */}
      <div style={{
      position: 'absolute',
      bottom: size * 0.32,
      left: '50%',
      transform: 'translateX(-50%)',
      fontSize: size * 0.1,
      fontWeight: 700,
      color: '#fff',
      fontFamily: 'Barlow Condensed, sans-serif',
      whiteSpace: 'nowrap',
      textShadow: '0 1px 4px rgba(0,0,0,0.8)',
      maxWidth: size * 0.8,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      zIndex: 2
    }}>
        {guest.name}
      </div>
      {/* Speaking label */}
      {isSpeaking && SPEAKER_LABEL_SHOW[highlightStyle] && <motion.div animate={{
      opacity: [0.7, 1, 0.7]
    }} transition={{
      duration: 0.9,
      repeat: Infinity
    }} style={{
      position: 'absolute',
      top: -18,
      left: '50%',
      transform: 'translateX(-50%)',
      fontSize: 9,
      fontWeight: 900,
      color: GOLD,
      fontFamily: 'Barlow Condensed, sans-serif',
      letterSpacing: '0.08em',
      whiteSpace: 'nowrap'
    }}>
          ● SPEAKING
        </motion.div>}
      {/* Host quick actions — long-press to open, tap a cell to close */}
      {quickOpen && <div style={{
      position: 'absolute',
      inset: 3,
      clipPath: OCT,
      background: 'rgba(5,3,16,0.94)',
      zIndex: 5,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: Math.max(6, size * 0.06)
    }}>
          {[{
        key: 'mute',
        Icon: guest.micMuted ? Mic : MicOff,
        label: guest.micMuted ? 'UNMUTE' : 'MUTE',
        color: guest.micMuted ? '#ef4444' : '#00FF88',
        onClick: onQuickMute
      }, {
        key: 'pin',
        Icon: Star,
        label: 'PIN',
        color: GOLD,
        onClick: onQuickPin
      }, {
        key: 'remove',
        Icon: X,
        label: 'REMOVE',
        color: '#ef4444',
        onClick: onQuickRemove
      }].map(function (btn) {
        var btnSize = Math.max(42, size * 0.3);
        return <button key={btn.key} onClick={function (e) {
          e.stopPropagation();
          cancelPress();
          if (btn.onClick) btn.onClick();
        }} style={{
          width: btnSize,
          height: btnSize,
          borderRadius: 12,
          border: `1px solid ${btn.color}66`,
          background: btn.color + '20',
          color: btn.color,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 3,
          cursor: 'pointer',
          WebkitTapHighlightColor: 'transparent'
        }}>
                <btn.Icon size={Math.max(14, size * 0.1)} />
                <span style={{
            fontSize: Math.max(7, size * 0.055),
            fontWeight: 900,
            fontFamily: 'Barlow Condensed, sans-serif',
            letterSpacing: '0.06em'
          }}>{btn.label}</span>
              </button>;
      })}
        </div>}
    </motion.div>;
}

// ── Ghost slot ────────────────────────────────────────────────────────────
function GhostCell({
  size
}) {
  return <div style={{
    position: 'relative',
    width: size,
    height: size,
    flexShrink: 0
  }}>
      <div style={{
      position: 'absolute',
      inset: 0,
      clipPath: OCT,
      border: '2px dashed rgba(255,184,0,0.2)',
      background: 'rgba(255,255,255,0.02)'
    }} />
      <div style={{
      position: 'absolute',
      inset: 3,
      clipPath: OCT,
      background: 'rgba(0,0,0,0.3)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'column',
      gap: 3
    }}>
        <span style={{
        fontSize: size * 0.18,
        color: 'rgba(255,184,0,0.3)'
      }}>+</span>
        <span style={{
        fontSize: size * 0.09,
        color: 'rgba(255,184,0,0.3)',
        fontFamily: 'Barlow Condensed, sans-serif',
        fontWeight: 700
      }}>OPEN</span>
      </div>
    </div>;
}

// ── Bigo-style spotlight: full stage + thumbnail strip ────────────────────
function SpotlightView({
  spotlightGuest,
  allGuests,
  streams,
  isSpeaking,
  dispatch,
  isHost,
  speakingIds,
  highlightStyle = 'glow',
  anySpeaking = false
}) {
  var videoRef = useRef(null);
  var stream = streams[spotlightGuest.id] || null;
  useEffect(function () {
    if (videoRef.current && stream) videoRef.current.srcObject = stream;
  }, [stream]);
  var role = ROLE_CONFIG[spotlightGuest.role] || ROLE_CONFIG.GUEST;
  var others = allGuests.filter(function (g) {
    return g.id !== spotlightGuest.id;
  });
  return <div style={{
    display: 'flex',
    flexDirection: 'column',
    gap: 8
  }}>
      {/* Full-stage featured view */}
      <div style={{
      position: 'relative',
      background: '#050310',
      border: `2px solid ${isSpeaking ? GOLD : 'rgba(255,184,0,0.3)'}`,
      borderRadius: 14,
      aspectRatio: '16/9',
      overflow: 'hidden',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      transition: 'border-color 0.3s'
    }}>
        {stream ? <video ref={videoRef} autoPlay playsInline muted style={{
        width: '100%',
        height: '100%',
        objectFit: 'cover'
      }} /> : <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 10
      }}>
            <div style={{
          width: 80,
          height: 80,
          borderRadius: '50%',
          background: role.color + '25',
          border: '3px solid ' + role.color,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 32
        }}>{role.icon}</div>
            <div style={{
          fontSize: 22,
          fontWeight: 900,
          color: '#fff',
          fontFamily: 'Barlow Condensed, sans-serif'
        }}>{spotlightGuest.name}</div>
          </div>}
        {/* Overlays */}
        <div style={{
        position: 'absolute',
        top: 10,
        left: 10,
        background: GOLD,
        color: '#000',
        fontSize: 10,
        fontWeight: 900,
        padding: '3px 10px',
        borderRadius: 6,
        fontFamily: 'Barlow Condensed, sans-serif'
      }}>⭐ SPOTLIGHT</div>
        {isSpeaking && <motion.div animate={{
        opacity: [0.7, 1, 0.7]
      }} transition={{
        duration: 0.8,
        repeat: Infinity
      }} style={{
        position: 'absolute',
        top: 10,
        right: 44,
        background: 'rgba(0,255,136,0.9)',
        color: '#fff',
        fontSize: 10,
        fontWeight: 900,
        padding: '3px 10px',
        borderRadius: 6,
        fontFamily: 'Barlow Condensed, sans-serif'
      }}>
            ● SPEAKING
          </motion.div>}
        <button onClick={function () {
        return dispatch({
          type: 'SET_SPOTLIGHT',
          id: spotlightGuest.id
        });
      }} style={{
        position: 'absolute',
        top: 8,
        right: 8,
        background: 'rgba(0,0,0,0.55)',
        border: '1px solid rgba(255,255,255,0.2)',
        borderRadius: 6,
        padding: '4px 8px',
        color: 'rgba(255,255,255,0.7)',
        cursor: 'pointer',
        fontSize: 11,
        fontFamily: 'Barlow Condensed, sans-serif'
      }}>
          ✕
        </button>
        {/* Name bar */}
        <div style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        background: 'linear-gradient(transparent, rgba(0,0,0,0.85))',
        padding: '20px 14px 10px',
        display: 'flex',
        alignItems: 'center',
        gap: 8
      }}>
          {isHost && <>
              <button onClick={function () {
            return dispatch({
              type: 'TOGGLE_MIC',
              id: spotlightGuest.id
            });
          }} style={{
            padding: '4px 10px',
            borderRadius: 6,
            border: spotlightGuest.micMuted ? '1px solid rgba(239,68,68,0.6)' : '1px solid rgba(0,255,136,0.5)',
            background: spotlightGuest.micMuted ? 'rgba(239,68,68,0.2)' : 'rgba(0,255,136,0.15)',
            color: spotlightGuest.micMuted ? '#ef4444' : '#00FF88',
            cursor: 'pointer',
            fontSize: 10,
            fontFamily: 'Barlow Condensed, sans-serif',
            fontWeight: 900,
            display: 'flex',
            alignItems: 'center',
            gap: 4
          }}>
                {spotlightGuest.micMuted ? <MicOff size={10} /> : <Mic size={10} />}
                {spotlightGuest.micMuted ? 'UNMUTE' : 'MUTE'}
              </button>
              <button onClick={function () {
            return dispatch({
              type: 'TOGGLE_CAM',
              id: spotlightGuest.id
            });
          }} style={{
            padding: '4px 10px',
            borderRadius: 6,
            border: '1px solid rgba(255,140,0,0.4)',
            background: 'rgba(255,140,0,0.1)',
            color: '#FF8C00',
            cursor: 'pointer',
            fontSize: 10,
            fontFamily: 'Barlow Condensed, sans-serif',
            fontWeight: 900,
            display: 'flex',
            alignItems: 'center',
            gap: 4
          }}>
                {spotlightGuest.camOff ? <VideoOff size={10} /> : <Video size={10} />} CAM
              </button>
            </>}
          <span style={{
          fontSize: 15,
          fontWeight: 900,
          color: '#fff',
          fontFamily: 'Barlow Condensed, sans-serif',
          marginLeft: 'auto'
        }}>{spotlightGuest.name}</span>
          <span style={{
          fontSize: 11,
          color: (ROLE_CONFIG[spotlightGuest.role] || ROLE_CONFIG.GUEST).color,
          fontFamily: 'Barlow Condensed, sans-serif',
          fontWeight: 700
        }}>{(ROLE_CONFIG[spotlightGuest.role] || ROLE_CONFIG.GUEST).label}</span>
        </div>
      </div>

      {/* Thumbnail strip — remaining 19 guests */}
      {others.length > 0 && <div style={{
      display: 'flex',
      gap: 6,
      overflowX: 'auto',
      padding: '2px 0',
      scrollbarWidth: 'none'
    }}>
          {others.map(function (g) {
        return <OctCell key={g.id} guest={g} size={56} stream={streams[g.id] || null} isSpeaking={speakingIds ? speakingIds.has(g.user_id || g.id) : false} isSpotlight={false} highlightStyle={highlightStyle} anySpeaking={anySpeaking} onClick={function () {
          return dispatch({
            type: 'SET_SPOTLIGHT',
            id: g.id
          });
        }} onDoubleClick={function () {
          return dispatch({
            type: 'SET_EXPANDED',
            id: g.id
          });
        }} />;
      })}
        </div>}
    </div>;
}

// ── Director "manage guest" modal ─────────────────────────────────────────
function DirectorModal({
  guest,
  onClose,
  onMuteMic,
  onToggleCam,
  onRemove,
  onSpotlight,
  onPromote
}) {
  var role = ROLE_CONFIG[guest.role] || ROLE_CONFIG.GUEST;
  return <motion.div initial={{
    opacity: 0
  }} animate={{
    opacity: 1
  }} exit={{
    opacity: 0
  }} style={{
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,0.88)',
    zIndex: 200,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  }} onClick={onClose}>
      <motion.div initial={{
      scale: 0.85,
      y: 20
    }} animate={{
      scale: 1,
      y: 0
    }} exit={{
      scale: 0.85,
      y: 20
    }} onClick={function (e) {
      return e.stopPropagation();
    }} style={{
      background: '#0d0618',
      border: `1px solid ${role.color}40`,
      borderRadius: 20,
      padding: 28,
      width: '88vw',
      maxWidth: 400,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: 18
    }}>
        <div style={{
        width: 96,
        height: 96,
        clipPath: OCT,
        background: role.color + '25',
        border: '3px solid ' + role.color,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 36
      }}>{role.icon}</div>
        <div style={{
        textAlign: 'center'
      }}>
          <div style={{
          fontSize: 24,
          fontWeight: 900,
          color: '#fff',
          fontFamily: 'Barlow Condensed, sans-serif'
        }}>{guest.name}</div>
          <div style={{
          fontSize: 11,
          fontWeight: 900,
          color: role.color,
          fontFamily: 'Barlow Condensed, sans-serif',
          letterSpacing: '0.1em'
        }}>{role.label}</div>
        </div>
        {/* Director controls */}
        <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 8,
        justifyContent: 'center'
      }}>
          <button onClick={onSpotlight} style={{
          padding: '8px 16px',
          borderRadius: 9,
          border: `1px solid ${GOLD}60`,
          background: `${GOLD}15`,
          color: GOLD,
          cursor: 'pointer',
          fontWeight: 900,
          fontFamily: 'Barlow Condensed, sans-serif',
          fontSize: 12,
          display: 'flex',
          alignItems: 'center',
          gap: 5
        }}>
            <Star size={12} /> SPOTLIGHT
          </button>
          {guest.role !== 'HOST' && guest.role !== 'COHOST' && <button onClick={onPromote} style={{
          padding: '8px 16px',
          borderRadius: 9,
          border: '1px solid rgba(0,255,136,0.4)',
          background: 'rgba(0,255,136,0.1)',
          color: '#00FF88',
          cursor: 'pointer',
          fontWeight: 900,
          fontFamily: 'Barlow Condensed, sans-serif',
          fontSize: 12,
          display: 'flex',
          alignItems: 'center',
          gap: 5
        }}>
              ↑ PROMOTE
            </button>}
          {guest.handRaised && <div style={{
          padding: '6px 14px',
          borderRadius: 9,
          border: `1px solid ${GOLD}50`,
          background: `${GOLD}12`,
          color: GOLD,
          fontWeight: 900,
          fontFamily: 'Barlow Condensed, sans-serif',
          fontSize: 11,
          display: 'flex',
          alignItems: 'center',
          gap: 5
        }}>
              🖐 HAND RAISED
            </div>}
          <button onClick={onMuteMic} style={{
          padding: '8px 16px',
          borderRadius: 9,
          border: guest.micMuted ? '1px solid rgba(239,68,68,0.5)' : '1px solid rgba(0,255,136,0.5)',
          background: guest.micMuted ? 'rgba(239,68,68,0.12)' : 'rgba(0,255,136,0.1)',
          color: guest.micMuted ? '#ef4444' : '#00FF88',
          cursor: 'pointer',
          fontWeight: 900,
          fontFamily: 'Barlow Condensed, sans-serif',
          fontSize: 12,
          display: 'flex',
          alignItems: 'center',
          gap: 5
        }}>
            {guest.micMuted ? <MicOff size={12} /> : <Mic size={12} />} {guest.micMuted ? 'UNMUTE' : 'MUTE'}
          </button>
          <button onClick={onToggleCam} style={{
          padding: '8px 16px',
          borderRadius: 9,
          border: '1px solid rgba(255,140,0,0.4)',
          background: 'rgba(255,140,0,0.08)',
          color: '#FF8C00',
          cursor: 'pointer',
          fontWeight: 900,
          fontFamily: 'Barlow Condensed, sans-serif',
          fontSize: 12,
          display: 'flex',
          alignItems: 'center',
          gap: 5
        }}>
            {guest.camOff ? <VideoOff size={12} /> : <Video size={12} />} CAM {guest.camOff ? 'ON' : 'OFF'}
          </button>
          <button onClick={onRemove} style={{
          padding: '8px 16px',
          borderRadius: 9,
          border: '1px solid rgba(239,68,68,0.4)',
          background: 'rgba(239,68,68,0.08)',
          color: '#ef4444',
          cursor: 'pointer',
          fontWeight: 900,
          fontFamily: 'Barlow Condensed, sans-serif',
          fontSize: 12,
          display: 'flex',
          alignItems: 'center',
          gap: 5
        }}>
            <X size={12} /> REMOVE
          </button>
        </div>
        <button onClick={onClose} style={{
        background: 'none',
        border: 'none',
        color: 'rgba(255,255,255,0.35)',
        cursor: 'pointer',
        fontSize: 12,
        fontFamily: 'Barlow Condensed, sans-serif'
      }}>Close</button>
      </motion.div>
    </motion.div>;
}

// ── Main PanelGrid export ─────────────────────────────────────────────────
export default function PanelGrid({
  guests: propGuests,
  isHost,
  onRemoveGuest,
  compact,
  streams = {},
  speakingIds,
  // Set<userId> from useMultiSpeakingSet / useRemoteSpeakingMap
  autoSpotlight // boolean — auto-spotlights loudest active speaker
}) {
  var [state, dispatch] = useReducer(reducer, {
    ...initState,
    guests: propGuests || []
  });
  var lastTap = useRef({});
  var autoSpotlightTimer = useRef(null);
  var [quickId, setQuickId] = useState(null);
  var [highlightStyle, setHighlightStyle] = useState(function () {
    try {
      return localStorage.getItem('seewhy_speaker_highlight') || 'glow';
    } catch {
      return 'glow';
    }
  });
  useEffect(function () {
    try {
      localStorage.setItem('seewhy_speaker_highlight', highlightStyle);
    } catch {}
  }, [highlightStyle]);
  var anySpeaking = !!(speakingIds && speakingIds.size > 0);

  // Auto-spotlight: when a new speaker appears and no spotlight is active, promote them
  useEffect(function () {
    if (!autoSpotlight || !speakingIds || speakingIds.size === 0) return;
    if (state.spotlight) return; // host already chose someone
    var guests = state.guests;
    var firstSpeaker = guests.find(function (g) {
      return speakingIds.has(g.user_id || g.id);
    });
    if (firstSpeaker) {
      // debounce 800ms to avoid jitter
      clearTimeout(autoSpotlightTimer.current);
      autoSpotlightTimer.current = setTimeout(function () {
        dispatch({
          type: 'SET_SPOTLIGHT',
          id: firstSpeaker.id
        });
      }, 800);
    }
    return function () {
      return clearTimeout(autoSpotlightTimer.current);
    };
  }, [speakingIds, autoSpotlight, state.spotlight, state.guests]);
  var guests = state.guests;
  var cols = getGridCols(guests.length);
  var cellSize = compact ? 72 : Math.min(130, Math.floor((Math.min(window.innerWidth, 900) - 40) / cols));
  var ghostCount = Math.max(0, Math.min(3, MAX_PANEL_GUESTS - guests.length));
  var spotlightGuest = guests.find(function (g) {
    return g.id === state.spotlight;
  });
  var expandedGuest = guests.find(function (g) {
    return g.id === state.expanded;
  });
  function handleTap(id) {
    if (quickId === id) {
      setQuickId(null);
      return;
    }
    var now = Date.now();
    var last = lastTap.current[id] || 0;
    if (now - last < 320) {
      dispatch({
        type: 'SET_EXPANDED',
        id
      });
    } else {
      dispatch({
        type: 'SET_SPOTLIGHT',
        id
      });
    }
    lastTap.current[id] = now;
  }
  function isSpeaking(guest) {
    if (!speakingIds) return false;
    return speakingIds.has(guest.user_id || guest.id);
  }
  return <div style={{
    position: 'relative',
    background: '#07050A',
    borderRadius: compact ? 0 : 16,
    padding: compact ? 6 : 14,
    fontFamily: 'Rajdhani, sans-serif'
  }}>
      <AnimatePresence>
        {expandedGuest && !isHost && <motion.div key="viewer-expand" initial={{
        opacity: 0
      }} animate={{
        opacity: 1
      }} exit={{
        opacity: 0
      }} style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999,
        background: 'rgba(0,0,0,0.92)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center'
      }} onClick={function () {
        return dispatch({
          type: 'SET_EXPANDED',
          id: expandedGuest.id
        });
      }}>
            <motion.div initial={{
          scale: 0.85
        }} animate={{
          scale: 1
        }} exit={{
          scale: 0.85
        }} style={{
          position: 'relative',
          width: '90vw',
          maxWidth: 540,
          aspectRatio: '9/16',
          borderRadius: 20,
          overflow: 'hidden',
          background: '#000'
        }} onClick={function (e) {
          e.stopPropagation();
        }}>
              {streams[expandedGuest.id] ? React.createElement('video', {
            key: expandedGuest.id,
            ref: function (el) {
              if (el && streams[expandedGuest.id]) {
                el.srcObject = streams[expandedGuest.id];
              }
            },
            autoPlay: true,
            playsInline: true,
            muted: true,
            style: {
              width: '100%',
              height: '100%',
              objectFit: 'cover'
            }
          }) : <div style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'linear-gradient(135deg,#1a0510,#07050A)',
            flexDirection: 'column',
            gap: 10
          }}>
                  <div style={{
              width: 72,
              height: 72,
              borderRadius: '50%',
              background: 'rgba(255,184,0,0.12)',
              border: '2px solid rgba(255,184,0,0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 32
            }}>
                    {expandedGuest.avatar_url ? null : (expandedGuest.name || '?')[0].toUpperCase()}
                  </div>
                  <span style={{
              fontFamily: 'Rajdhani, sans-serif',
              fontWeight: 900,
              fontSize: 18,
              color: '#fff'
            }}>{expandedGuest.name || expandedGuest.display_name || 'Guest'}</span>
                </div>}
              {/* Name tag */}
              <div style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            padding: '32px 16px 16px',
            background: 'linear-gradient(to top,rgba(0,0,0,0.85),transparent)'
          }}>
                <span style={{
              fontFamily: 'Rajdhani, sans-serif',
              fontWeight: 900,
              fontSize: 20,
              color: '#fff'
            }}>{expandedGuest.name || expandedGuest.display_name || 'Guest'}</span>
                {expandedGuest.role && <span style={{
              marginLeft: 8,
              fontSize: 11,
              fontWeight: 700,
              color: GOLD,
              fontFamily: 'Barlow Condensed, sans-serif',
              textTransform: 'uppercase',
              letterSpacing: '0.08em'
            }}>{expandedGuest.role}</span>}
              </div>
              {/* Close */}
              <button onClick={function () {
            dispatch({
              type: 'SET_EXPANDED',
              id: expandedGuest.id
            });
          }} style={{
            position: 'absolute',
            top: 12,
            right: 12,
            width: 32,
            height: 32,
            borderRadius: '50%',
            background: 'rgba(0,0,0,0.6)',
            border: '1px solid rgba(255,255,255,0.15)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff'
          }}>
                <X style={{
              width: 16,
              height: 16
            }} />
              </button>
            </motion.div>
            <p style={{
          marginTop: 12,
          fontFamily: 'Barlow Condensed, sans-serif',
          fontSize: 12,
          color: 'rgba(255,255,255,0.3)'
        }}>Tap outside to close</p>
          </motion.div>}
      </AnimatePresence>

      <AnimatePresence>
        {expandedGuest && isHost && <DirectorModal guest={expandedGuest} onClose={function () {
        return dispatch({
          type: 'SET_EXPANDED',
          id: expandedGuest.id
        });
      }} onSpotlight={function () {
        dispatch({
          type: 'SET_SPOTLIGHT',
          id: expandedGuest.id
        });
        dispatch({
          type: 'SET_EXPANDED',
          id: expandedGuest.id
        });
      }} onMuteMic={function () {
        dispatch({
          type: 'TOGGLE_MIC',
          id: expandedGuest.id
        });
        base44.entities.Participant.update(expandedGuest.id, {
          is_audio_enabled: !!expandedGuest.micMuted
        }).catch(function () {});
      }} onToggleCam={function () {
        dispatch({
          type: 'TOGGLE_CAM',
          id: expandedGuest.id
        });
        base44.entities.Participant.update(expandedGuest.id, {
          is_video_enabled: !!expandedGuest.camOff
        }).catch(function () {});
      }} onPromote={function () {
        dispatch({
          type: 'PROMOTE_GUEST',
          id: expandedGuest.id
        });
        var nextRole = expandedGuest.role === 'VIEWER' ? 'guest' : expandedGuest.role === 'GUEST' ? 'featured' : 'co-host';
        base44.entities.Participant.update(expandedGuest.id, {
          role: nextRole
        }).catch(function () {});
        dispatch({
          type: 'SET_EXPANDED',
          id: expandedGuest.id
        });
      }} onRemove={function () {
        dispatch({
          type: 'REMOVE_GUEST',
          id: expandedGuest.id
        });
        base44.entities.Participant.update(expandedGuest.id, {
          role: 'viewer',
          is_streaming: false
        }).catch(function () {});
        if (onRemoveGuest) onRemoveGuest(expandedGuest.id);
      }} />}
      </AnimatePresence>

      {/* Bigo-style spotlight (full-stage + thumbnail strip) */}
      {spotlightGuest ? <SpotlightView spotlightGuest={spotlightGuest} allGuests={guests} streams={streams} isSpeaking={isSpeaking(spotlightGuest)} dispatch={dispatch} isHost={isHost} speakingIds={speakingIds} highlightStyle={highlightStyle} anySpeaking={anySpeaking} /> : (/* Auto-scaling grid */
    <motion.div layout style={{
      display: 'grid',
      gridTemplateColumns: `repeat(${cols}, ${cellSize}px)`,
      gap: compact ? 8 : 12,
      justifyContent: 'center'
    }}>
          <AnimatePresence>
            {guests.map(function (guest) {
          return <OctCell key={guest.id} guest={guest} size={cellSize} stream={streams[guest.id] || null} isSpeaking={isSpeaking(guest)} isSpotlight={false} highlightStyle={highlightStyle} anySpeaking={anySpeaking} onClick={function () {
            return handleTap(guest.id);
          }} onDoubleClick={function () {
            return dispatch({
              type: 'SET_EXPANDED',
              id: guest.id
            });
          }} quickOpen={isHost && quickId === guest.id} onLongPress={isHost ? function () {
            return setQuickId(guest.id);
          } : null} onQuickMute={function () {
            dispatch({
              type: 'TOGGLE_MIC',
              id: guest.id
            });
            base44.entities.Participant.update(guest.id, {
              is_audio_enabled: !guest.micMuted
            }).catch(function () {});
            setQuickId(null);
          }} onQuickPin={function () {
            dispatch({
              type: 'SET_SPOTLIGHT',
              id: guest.id
            });
            setQuickId(null);
          }} onQuickRemove={function () {
            dispatch({
              type: 'REMOVE_GUEST',
              id: guest.id
            });
            base44.entities.Participant.update(guest.id, {
              role: 'viewer',
              is_streaming: false
            }).catch(function () {});
            if (onRemoveGuest) onRemoveGuest(guest.id);
            setQuickId(null);
          }} />;
        })}
            {Array.from({
          length: ghostCount
        }).map(function (_, i) {
          return <GhostCell key={'ghost_' + i} size={cellSize} />;
        })}
          </AnimatePresence>
        </motion.div>)}

      {!compact && <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 10,
      gap: 8
    }}>
          <div style={{
        fontSize: 9,
        color: 'rgba(255,255,255,0.2)',
        fontFamily: 'Barlow Condensed, sans-serif',
        letterSpacing: '0.08em'
      }}>
            {guests.length}/{MAX_PANEL_GUESTS} · Tap = Spotlight · Double-tap = Director{isHost ? ' · Hold = Quick Actions · Director ↑ = Promote' : ''}
          </div>
          {isHost && <SpeakerHighlightSettings value={highlightStyle} onChange={setHighlightStyle} />}
        </div>}
    </div>;
}