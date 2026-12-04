import React, { useState, useEffect, useRef, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { Play, Pause, SkipBack, SkipForward, Volume2, Camera, Trash2, Plus, Tv2, Gamepad2 } from 'lucide-react';
import { toast } from 'sonner';
import NativeSelect from '@/components/shared/NativeSelect';

// ── Brand tokens ──────────────────────────────────────────────────────────────
var G = '#FFB800';
var CRIMSON = '#FF1564';
var PINK = '#FF2040';
var BG = '#03030A';
var T = {
  fontFamily: 'Barlow Condensed, sans-serif'
};
var C = {
  card: 'rgba(3,3,10,0.98)',
  border: 'rgba(255,184,0,0.15)',
  text: '#e8e8e8',
  muted: '#888'
};

// ── Helpers ───────────────────────────────────────────────────────────────────
var YT_REGEX = /(?:v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
function parseQueueItem(url) {
  var ytMatch = url.match(YT_REGEX);
  if (ytMatch) {
    var id = ytMatch[1];
    return {
      id: `yt-${id}-${Date.now()}`,
      title: 'YouTube Video',
      url,
      type: 'youtube',
      thumb: `https://img.youtube.com/vi/${id}/mqdefault.jpg`
    };
  }
  var isRtmp = url.startsWith('rtmp://') || url.startsWith('rtmps://');
  return {
    id: `custom-${Date.now()}`,
    title: isRtmp ? 'RTMP Stream' : 'Custom Source',
    url,
    type: isRtmp ? 'rtmp' : 'custom',
    thumb: null
  };
}
function fmt(s) {
  var m = Math.floor(s / 60).toString().padStart(2, '0');
  var sec = (s % 60).toString().padStart(2, '0');
  return `${m}:${sec}`;
}

// ── Flying Reaction ───────────────────────────────────────────────────────────
function FlyReaction({
  emoji,
  onDone
}) {
  return <motion.div initial={{
    opacity: 1,
    y: 0,
    scale: 1
  }} animate={{
    opacity: 0,
    y: -60,
    scale: 1.4
  }} transition={{
    duration: 1.2,
    ease: 'easeOut'
  }} onAnimationComplete={onDone} style={{
    position: 'absolute',
    bottom: 60,
    right: 24,
    fontSize: 28,
    pointerEvents: 'none',
    zIndex: 50
  }}>
      {emoji}
    </motion.div>;
}

// ── Section Header ────────────────────────────────────────────────────────────
function SectionHeader({
  children,
  action
}) {
  return <div style={{
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8
  }}>
      <span style={{
      ...T,
      color: G,
      fontSize: 11,
      fontWeight: 700,
      letterSpacing: 1.5,
      textTransform: 'uppercase'
    }}>
        {children}
      </span>
      {action}
    </div>;
}
function IcoBtn({
  disabled,
  onClick,
  children
}) {
  return <button onClick={onClick} disabled={disabled} style={{
    background: 'none',
    border: `1px solid ${disabled ? 'rgba(255,255,255,0.1)' : 'rgba(255,184,0,0.3)'}`,
    borderRadius: 6,
    padding: '5px 8px',
    color: disabled ? '#555' : G,
    cursor: disabled ? 'not-allowed' : 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  }}>
      {children}
    </button>;
}

// ── Main Component ────────────────────────────────────────────────────────────
export default function WatchPartyCoStreamPanel({
  roomId,
  isHost: _isHost,
  participants = [],
  currentUser
}) {
  // ── Queue state ──────────────────────────────────────────────────────────────
  var [queue, setQueue] = useState([]);
  var [urlInput, setUrlInput] = useState('');
  var [nowPlaying, setNowPlaying] = useState(null);
  var [queueHistory, setQueueHistory] = useState([]);

  // ── Playback ─────────────────────────────────────────────────────────────────
  var [playing, setPlaying] = useState(false);
  var [elapsed, setElapsed] = useState(0);
  var [volume, setVolume] = useState(function () {
    try {
      var s = localStorage.getItem('watchparty_volume');
      return s ? Number(s) : 75;
    } catch {
      return 75;
    }
  });
  var intervalRef = useRef(null);

  // ── Sync ─────────────────────────────────────────────────────────────────────
  var [syncOffsets, setSyncOffsets] = useState({});

  // ── Co-host control ──────────────────────────────────────────────────────────
  var [coHostControlEnabled, setCoHostControlEnabled] = useState(function () {
    try {
      return localStorage.getItem('watch_party_cohost_ctrl') === 'true';
    } catch {
      return false;
    }
  });
  var [coHostControllerId, setCoHostControllerId] = useState('');

  // ── Reactions ────────────────────────────────────────────────────────────────
  var [flyReactions, setFlyReactions] = useState([]);
  var [recentReactions, setRecentReactions] = useState([]);
  var reactionIdRef = useRef(0);

  // ── Playback timer ───────────────────────────────────────────────────────────
  useEffect(function () {
    if (playing) {
      intervalRef.current = setInterval(function () {
        return setElapsed(function (e) {
          return e + 1;
        });
      }, 1000);
    } else {
      clearInterval(intervalRef.current);
    }
    return function () {
      return clearInterval(intervalRef.current);
    };
  }, [playing]);

  // Initialize all sync offsets to 0; users can adjust manually per participant
  useEffect(function () {
    var map = {};
    participants.forEach(function (p) {
      map[p.id] = 0;
    });
    setSyncOffsets(map);
  }, [participants.length]);

  // ── Entity mutation ──────────────────────────────────────────────────────────
  var syncMutation = useMutation({
    mutationFn: function (payload) {
      return base44.entities.WatchPartySync ? base44.entities.WatchPartySync.create(payload) : Promise.resolve(payload);
    },
    onError: function () {}
  });

  // ── Queue actions ────────────────────────────────────────────────────────────
  var addToQueue = useCallback(function () {
    var url = urlInput.trim();
    if (!url) return;
    if (queue.length >= 10) {
      toast.error('Queue limit is 10 items');
      return;
    }
    var item = parseQueueItem(url);
    setQueue(function (q) {
      return [...q, item];
    });
    setUrlInput('');
  }, [urlInput, queue.length]);
  var removeFromQueue = useCallback(function (id) {
    setQueue(function (q) {
      return q.filter(function (i) {
        return i.id !== id;
      });
    });
    if ((nowPlaying && nowPlaying.id) === id) setNowPlaying(null);
  }, [nowPlaying]);
  var playNow = useCallback(function (item) {
    if (nowPlaying) setQueueHistory(function (h) {
      return [...h, nowPlaying];
    });
    setNowPlaying(item);
    setElapsed(0);
    setPlaying(true);
  }, [nowPlaying]);
  var playPrev = useCallback(function () {
    if (!queueHistory.length) return;
    var prev = queueHistory[queueHistory.length - 1];
    if (nowPlaying) setQueue(function (q) {
      return [nowPlaying, ...q];
    });
    setQueueHistory(function (h) {
      return h.slice(0, -1);
    });
    setNowPlaying(prev);
    setElapsed(0);
    setPlaying(true);
  }, [queueHistory, nowPlaying]);
  var playNext = useCallback(function () {
    if (!queue.length) return;
    var [next, ...rest] = queue;
    if (nowPlaying) setQueueHistory(function (h) {
      return [...h, nowPlaying];
    });
    setNowPlaying(next);
    setQueue(rest);
    setElapsed(0);
    setPlaying(true);
  }, [queue, nowPlaying]);
  var syncAll = useCallback(function () {
    toast.success('Syncing all guests to current timestamp…');
    setSyncOffsets(function (o) {
      var reset = {};
      Object.keys(o).forEach(function (k) {
        reset[k] = 0;
      });
      return reset;
    });
    syncMutation.mutate({
      roomId,
      action: 'syncAll',
      timestamp: elapsed
    });
  }, [elapsed, roomId, syncMutation]);
  var syncGuest = useCallback(function (guestId) {
    toast.success('Guest synced to current timestamp');
    setSyncOffsets(function (o) {
      return {
        ...o,
        [guestId]: 0
      };
    });
  }, []);

  // ── Reactions ────────────────────────────────────────────────────────────────
  var fireReaction = useCallback(function (emoji) {
    var id = ++reactionIdRef.current;
    setFlyReactions(function (r) {
      return [...r, {
        id,
        emoji
      }];
    });
    setRecentReactions(function (r) {
      return [...r.slice(-4), emoji];
    });
  }, []);
  var removeFlyReaction = useCallback(function (id) {
    setFlyReactions(function (r) {
      return r.filter(function (x) {
        return x.id !== id;
      });
    });
  }, []);
  var streamingParticipants = participants.filter(function (p) {
    return p.id !== (currentUser && currentUser.id);
  });
  var coHostController = streamingParticipants.find(function (p) {
    return p.id === coHostControllerId;
  });

  // ── Render ───────────────────────────────────────────────────────────────────
  return <div style={{
    ...T,
    position: 'relative',
    background: C.card,
    border: `1px solid ${C.border}`,
    borderRadius: 14,
    padding: '18px 16px',
    display: 'flex',
    flexDirection: 'column',
    gap: 18,
    maxHeight: 600,
    overflowY: 'auto',
    color: C.text
  }}>
      {/* Flying reactions */}
      <AnimatePresence>
        {flyReactions.map(function (r) {
        return <FlyReaction key={r.id} emoji={r.emoji} onDone={function () {
          return removeFlyReaction(r.id);
        }} />;
      })}
      </AnimatePresence>

      {/* Recent reactions strip */}
      {recentReactions.length > 0 && <div style={{
      position: 'absolute',
      top: 12,
      right: 16,
      display: 'flex',
      gap: 4,
      zIndex: 10
    }}>
          {recentReactions.map(function (e, i) {
        return <motion.span key={i} initial={{
          scale: 0.5,
          opacity: 0
        }} animate={{
          scale: 1,
          opacity: 1
        }} style={{
          fontSize: 18,
          background: 'rgba(255,255,255,0.08)',
          borderRadius: 8,
          padding: '2px 5px'
        }}>
              {e}
            </motion.span>;
      })}
        </div>}

      {/* ══ MEDIA QUEUE ══ */}
      <section>
        <SectionHeader>Media Queue ({queue.length}/10)</SectionHeader>

        <div style={{
        display: 'flex',
        gap: 6,
        marginBottom: 10
      }}>
          <input value={urlInput} onChange={function (e) {
          return setUrlInput(e.target.value);
        }} onKeyDown={function (e) {
          return e.key === 'Enter' && addToQueue();
        }} placeholder="YouTube URL or RTMP link…" style={{
          flex: 1,
          background: 'rgba(255,255,255,0.06)',
          border: `1px solid ${C.border}`,
          borderRadius: 7,
          padding: '6px 10px',
          color: C.text,
          fontSize: 13,
          ...T,
          outline: 'none'
        }} />
          <button onClick={addToQueue} style={{
          background: G,
          border: 'none',
          borderRadius: 7,
          padding: '6px 12px',
          color: BG,
          fontWeight: 700,
          fontSize: 13,
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          ...T
        }}>
            <Plus size={14} /> Add
          </button>
        </div>

        {queue.length === 0 ? <div style={{
        color: C.muted,
        fontSize: 13,
        textAlign: 'center',
        padding: '14px 0'
      }}>
            Add a YouTube or RTMP link to get started
          </div> : <div style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6
      }}>
            <AnimatePresence>
              {queue.map(function (item, idx) {
            return <motion.div key={item.id} initial={{
              opacity: 0,
              x: -10
            }} animate={{
              opacity: 1,
              x: 0
            }} exit={{
              opacity: 0,
              x: 10
            }} style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              background: (nowPlaying && nowPlaying.id) === item.id ? 'rgba(255,184,0,0.08)' : 'rgba(255,255,255,0.03)',
              borderRadius: 8,
              padding: '6px 8px',
              border: (nowPlaying && nowPlaying.id) === item.id ? `1px solid ${G}30` : '1px solid transparent'
            }}>
                  {item.thumb ? <img src={item.thumb} alt="" style={{
                width: 48,
                height: 34,
                objectFit: 'cover',
                borderRadius: 4,
                flexShrink: 0
              }} /> : <div style={{
                width: 48,
                height: 34,
                background: 'rgba(255,255,255,0.06)',
                borderRadius: 4,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}>
                      <Camera size={16} color={C.muted} />
                    </div>}
                  <span style={{
                flex: 1,
                fontSize: 13,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}>
                    <span style={{
                  color: C.muted,
                  marginRight: 4
                }}>{idx + 1}.</span>
                    {item.title}
                    <span style={{
                  marginLeft: 6,
                  fontSize: 10,
                  color: item.type === 'youtube' ? '#FF2040' : G,
                  border: `1px solid ${item.type === 'youtube' ? '#FF2040' : G}40`,
                  borderRadius: 3,
                  padding: '1px 4px',
                  textTransform: 'uppercase'
                }}>
                      {item.type}
                    </span>
                  </span>
                  <button onClick={function () {
                return playNow(item);
              }} style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: G,
                fontSize: 12,
                ...T,
                padding: '2px 6px'
              }}>
                    ▶ Play Now
                  </button>
                  <button onClick={function () {
                return removeFromQueue(item.id);
              }} style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: '#FF2040',
                padding: 2
              }}>
                    <Trash2 size={13} />
                  </button>
                </motion.div>;
          })}
            </AnimatePresence>
          </div>}
      </section>

      {/* ══ NOW PLAYING ══ */}
      <AnimatePresence>
        {nowPlaying && <motion.section initial={{
        opacity: 0,
        y: -8
      }} animate={{
        opacity: 1,
        y: 0
      }} exit={{
        opacity: 0,
        y: -8
      }} style={{
        background: 'rgba(255,184,0,0.06)',
        border: `1px solid ${G}30`,
        borderRadius: 10,
        padding: '10px 12px'
      }}>
            <SectionHeader>Now Playing</SectionHeader>

            <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          marginBottom: 10
        }}>
              {nowPlaying.thumb ? <img src={nowPlaying.thumb} alt="" style={{
            width: 40,
            height: 28,
            objectFit: 'cover',
            borderRadius: 4
          }} /> : <div style={{
            width: 40,
            height: 28,
            background: 'rgba(255,255,255,0.06)',
            borderRadius: 4,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
                  <Tv2 size={14} color={C.muted} />
                </div>}
              <span style={{
            flex: 1,
            fontSize: 13,
            fontWeight: 600,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap'
          }}>
                {nowPlaying.title}
              </span>
              <span style={{
            fontSize: 12,
            color: nowPlaying.type === 'rtmp' ? PINK : G,
            fontWeight: 700,
            letterSpacing: 1
          }}>
                {nowPlaying.type === 'rtmp' ? '● LIVE' : fmt(elapsed)}
              </span>
            </div>

            <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8
        }}>
              <IcoBtn disabled={!queueHistory.length} onClick={playPrev}><SkipBack size={16} /></IcoBtn>
              <button onClick={function () {
            return setPlaying(function (p) {
              return !p;
            });
          }} style={{
            background: G,
            border: 'none',
            borderRadius: '50%',
            width: 34,
            height: 34,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            color: BG,
            flexShrink: 0
          }}>
                {playing ? <Pause size={16} /> : <Play size={16} />}
              </button>
              <IcoBtn disabled={!queue.length} onClick={playNext}><SkipForward size={16} /></IcoBtn>

              <Volume2 size={14} color={C.muted} style={{
            marginLeft: 6
          }} />
              <input type="range" min={0} max={100} value={volume} onChange={function (e) {
            var v = Number(e.target.value);
            setVolume(v);
            try {
              localStorage.setItem('watchparty_volume', String(v));
            } catch {}
          }} style={{
            flex: 1,
            accentColor: G,
            height: 4
          }} />
              <span style={{
            fontSize: 11,
            color: C.muted,
            width: 26,
            textAlign: 'right'
          }}>{volume}</span>

              <button onClick={syncAll} style={{
            background: `${CRIMSON}cc`,
            border: 'none',
            borderRadius: 6,
            padding: '4px 10px',
            color: '#fff',
            fontSize: 11,
            cursor: 'pointer',
            ...T,
            marginLeft: 6,
            fontWeight: 700
          }}>
                Sync All
              </button>
            </div>
          </motion.section>}
      </AnimatePresence>

      {/* ══ GUEST SYNC STATUS ══ */}
      {streamingParticipants.length > 0 && <section>
          <SectionHeader action={<button onClick={syncAll} style={{
        background: 'none',
        border: `1px solid ${G}50`,
        borderRadius: 10,
        padding: '2px 8px',
        color: G,
        fontSize: 10,
        cursor: 'pointer',
        ...T
      }}>
                Sync All
              </button>}>
            Guest Sync Status
          </SectionHeader>

          <div style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 5
      }}>
            {streamingParticipants.map(function (p) {
          var offset = syncOffsets[p.id] != null ? syncOffsets[p.id] : 0;
          var abs = Math.abs(offset);
          var badgeColor = '#00FF88';
          var badgeText = 'IN SYNC';
          var showSync = false;
          if (abs >= 2 && abs <= 5) {
            badgeColor = '#FFB800';
            badgeText = `${offset > 0 ? '+' : ''}${offset.toFixed(1)}s`;
          } else if (abs > 5) {
            badgeColor = '#FF2040';
            badgeText = `${offset > 0 ? '+' : ''}${offset.toFixed(1)}s`;
            showSync = true;
          }
          var name = p.name || p.user_name || p.id;
          var initial = (name[0] || '?').toUpperCase();
          return <div key={p.id} style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8
          }}>
                  <div style={{
              width: 20,
              height: 20,
              borderRadius: '50%',
              background: `linear-gradient(135deg, ${CRIMSON}, ${G})`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 10,
              fontWeight: 700,
              color: '#fff',
              flexShrink: 0
            }}>
                    {initial}
                  </div>
                  <span style={{
              flex: 1,
              fontSize: 12,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}>
                    {name}
                  </span>
                  <span style={{
              fontSize: 10,
              fontWeight: 700,
              color: badgeColor,
              border: `1px solid ${badgeColor}50`,
              borderRadius: 8,
              padding: '1px 6px',
              letterSpacing: 0.5
            }}>
                    {badgeText}
                  </span>
                  {showSync && <button onClick={function () {
              return syncGuest(p.id);
            }} style={{
              background: 'none',
              border: `1px solid #FF204050`,
              borderRadius: 6,
              padding: '1px 7px',
              color: '#FF2040',
              fontSize: 10,
              cursor: 'pointer',
              ...T
            }}>
                      Sync
                    </button>}
                </div>;
        })}
          </div>
        </section>}

      {/* ══ CO-HOST PLAYER CONTROL ══ */}
      <section>
        <SectionHeader>Co-host Player Control</SectionHeader>

        <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        marginBottom: 8
      }}>
          <div onClick={function () {
          return setCoHostControlEnabled(function (v) {
            var n = !v;
            try {
              localStorage.setItem('watch_party_cohost_ctrl', String(n));
            } catch {}
            return n;
          });
        }} style={{
          width: 38,
          height: 20,
          borderRadius: 10,
          background: coHostControlEnabled ? G : 'rgba(255,255,255,0.15)',
          position: 'relative',
          cursor: 'pointer',
          flexShrink: 0,
          transition: 'background 0.2s'
        }}>
            <div style={{
            position: 'absolute',
            top: 2,
            left: coHostControlEnabled ? 20 : 2,
            width: 16,
            height: 16,
            borderRadius: '50%',
            background: coHostControlEnabled ? BG : '#888',
            transition: 'left 0.2s'
          }} />
          </div>
          <span style={{
          fontSize: 13,
          color: C.text
        }}>Grant player control to co-host</span>
        </div>

        {coHostControlEnabled && streamingParticipants.length > 0 && <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8
      }}>
            <NativeSelect value={coHostControllerId} onChange={function (val) {
          return setCoHostControllerId(val);
        }} style={{
          background: 'rgba(255,255,255,0.06)',
          border: `1px solid ${C.border}`,
          borderRadius: 7,
          padding: '5px 8px',
          color: C.text,
          fontSize: 12,
          ...T,
          flex: 1,
          outline: 'none'
        }} options={[{
          value: '',
          label: 'Select co-host…'
        }, ...streamingParticipants.map(function (p) {
          return {
            value: p.id,
            label: p.name || p.user_name || p.id
          };
        })]} />

            {coHostController && <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 5,
          background: `${G}18`,
          border: `1px solid ${G}40`,
          borderRadius: 8,
          padding: '3px 10px'
        }}>
                <Gamepad2 size={12} color={G} />
                <span style={{
            fontSize: 11,
            color: G
          }}>
                  Player controlled by {coHostController.name || coHostController.user_name}
                </span>
              </div>}
          </div>}

        {coHostControlEnabled && coHostController && <div style={{
        marginTop: 8,
        fontSize: 12,
        color: G,
        display: 'flex',
        alignItems: 'center',
        gap: 5
      }}>
            <Gamepad2 size={12} />
            🎮 {coHostController.name || coHostController.user_name} controls playback
          </div>}
      </section>

      {/* ══ REACTION FEED ══ */}
      <section>
        <SectionHeader>Reactions</SectionHeader>
        <div style={{
        display: 'flex',
        gap: 10
      }}>
          {['🔥', '❤️', '😂', '😮', '👏'].map(function (emoji) {
          return <button key={emoji} onClick={function () {
            return fireReaction(emoji);
          }} style={{
            background: 'rgba(255,255,255,0.06)',
            border: `1px solid ${C.border}`,
            borderRadius: 10,
            padding: '8px 12px',
            fontSize: 20,
            cursor: 'pointer',
            transition: 'background 0.15s'
          }} onMouseEnter={function (e) {
            e.currentTarget.style.background = `${G}20`;
          }} onMouseLeave={function (e) {
            e.currentTarget.style.background = 'rgba(255,255,255,0.06)';
          }}>
              {emoji}
            </button>;
        })}
        </div>
      </section>
    </div>;
}