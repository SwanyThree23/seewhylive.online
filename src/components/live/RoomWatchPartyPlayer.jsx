import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useWatchPartySocket } from '../../hooks/useWatchPartySocket';
import { motion, AnimatePresence } from 'framer-motion';
import { Tv2, Search, X, Volume2, VolumeX } from 'lucide-react';
import { toast } from 'sonner';
var REACTIONS = ['👏', '❤️', '😂', '🔥', '😮'];
var ytApiLoading = false;
function extractYouTubeId(input) {
  if (!input) return null;
  var patterns = [/[?&]v=([a-zA-Z0-9_-]{11})/, /\/embed\/([a-zA-Z0-9_-]{11})/, /\/shorts\/([a-zA-Z0-9_-]{11})/, /youtu\.be\/([a-zA-Z0-9_-]{11})/, /^([a-zA-Z0-9_-]{11})$/];
  for (var p of patterns) {
    var m = input.match(p);
    if (m) return m[1];
  }
  return null;
}
function loadYTApi() {
  if (window.YT && window.YT.Player || ytApiLoading) return;
  ytApiLoading = true;
  var tag = document.createElement('script');
  tag.src = 'https://www.youtube.com/iframe_api';
  document.head.appendChild(tag);
}
export default function RoomWatchPartyPlayer({
  roomId,
  isHost,
  currentUser
}) {
  var [videoId, setVideoId] = useState(null);
  var [urlInput, setUrlInput] = useState('');
  var [showInput, setShowInput] = useState(false);
  var [muted, setMuted] = useState(!isHost);
  var [reactions, setReactions] = useState([]);
  var [connected, setConnectedState] = useState(false);
  var playerDivRef = useRef(null);
  var ytPlayerRef = useRef(null);
  var isHostRef = useRef(isHost);
  isHostRef.current = isHost;

  // Emit helpers are set after the hook initialises
  var emitRef = useRef({});
  var destroyPlayer = useCallback(function () {
    try {
      ytPlayerRef.current && ytPlayerRef.current.destroy();
    } catch {}
    ytPlayerRef.current = null;
  }, []);
  var createYTPlayer = useCallback(function (vid) {
    destroyPlayer();
    var tryCreate = function () {
      if (!playerDivRef.current || !window.YT && window.YT.Player) return false;
      ytPlayerRef.current = new window.YT.Player(playerDivRef.current, {
        videoId: vid,
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: 0,
          controls: isHostRef.current ? 1 : 0,
          modestbranding: 1,
          rel: 0,
          origin: window.location.origin,
          enablejsapi: 1
        },
        events: {
          onReady(e) {
            if (!isHostRef.current) e.target.mute();
          },
          onStateChange(e) {
            if (!isHostRef.current) return;
            var pos = e.target.getCurrentTime();
            if (e.data === window.YT.PlayerState.PLAYING) {
              emitRef.current.emitPlay && emitRef.current.emitPlay(pos);
            } else if (e.data === window.YT.PlayerState.PAUSED) {
              emitRef.current.emitPause && emitRef.current.emitPause(pos);
            }
          }
        }
      });
      return true;
    };
    if (!tryCreate()) {
      var poll = setInterval(function () {
        if (tryCreate()) clearInterval(poll);
      }, 150);
    }
  }, [destroyPlayer]);

  // Wire up the socket
  var socketControls = useWatchPartySocket({
    partyId: roomId,
    userId: currentUser && currentUser.id,
    userName: currentUser && currentUser.full_name,
    isHost,
    onPlay({
      position,
      lag
    }) {
      var p = ytPlayerRef.current;
      if (!p) return;
      p.seekTo(position + lag, true);
      p.unMute();
      p.playVideo();
      setMuted(false);
    },
    onPause({
      position
    }) {
      var p = ytPlayerRef.current;
      if (!p) return;
      p.seekTo(position, true);
      p.pauseVideo();
    },
    onSeek({
      position
    }) {
      ytPlayerRef.current && ytPlayerRef.current.seekTo(position, true);
    },
    onUrl({
      videoId: vid,
      url
    }) {
      var id = vid || extractYouTubeId(url);
      if (!id) return;
      setVideoId(id);
      createYTPlayer(id);
    },
    onSync(state) {
      var id = state && state.videoId || extractYouTubeId(state && state.url);
      if (!id) return;
      setVideoId(id);
      createYTPlayer(id);
      if (state && state.playing) {
        setTimeout(function () {
          ytPlayerRef.current && ytPlayerRef.current.seekTo(state.position || 0, true);
          ytPlayerRef.current && ytPlayerRef.current.unMute();
          ytPlayerRef.current && ytPlayerRef.current.playVideo();
        }, 600);
      }
    }
  });

  // Keep emit refs current
  useEffect(function () {
    emitRef.current = socketControls;
    setConnectedState(socketControls.connected);
  }, [socketControls]);

  // Load YT API on mount
  useEffect(function () {
    loadYTApi();
    return destroyPlayer;
  }, [destroyPlayer]);

  // Heartbeat: host syncs state every 5s
  useEffect(function () {
    if (!isHost || !videoId) return;
    var id = setInterval(function () {
      var p = ytPlayerRef.current;
      if (!p) return;
      try {
        emitRef.current.emitSync && emitRef.current.emitSync({
          videoId,
          url: `https://www.youtube.com/watch?v=${videoId}`,
          type: 'youtube',
          playing: !!(window.YT && window.YT.PlayerState && p.getPlayerState() === window.YT.PlayerState.PLAYING),
          position: p.getCurrentTime()
        });
      } catch {}
    }, 5000);
    return function () {
      return clearInterval(id);
    };
  }, [isHost, videoId]);
  var handleLoadUrl = function () {
    var vid = extractYouTubeId(urlInput.trim());
    if (!vid) {
      toast.error('Could not parse a YouTube video ID from that URL');
      return;
    }
    setVideoId(vid);
    setUrlInput('');
    setShowInput(false);
    createYTPlayer(vid);
    socketControls.emitUrl({
      videoId: vid,
      url: urlInput.trim(),
      type: 'youtube'
    });
    toast.success('Watch Party video set — viewers are syncing');
  };
  var addReaction = function (emoji) {
    var id = crypto.randomUUID && crypto.randomUUID() || Date.now() + Math.random();
    var x = Math.random() * 75 + 5;
    setReactions(function (r) {
      return [...r, {
        id,
        emoji,
        x
      }];
    });
    setTimeout(function () {
      return setReactions(function (r) {
        return r.filter(function (rx) {
          return rx.id !== id;
        });
      });
    }, 3200);
  };

  // ── No video loaded ──────────────────────────────────────────────────────
  if (!videoId) {
    return <div className="rounded-xl overflow-hidden" style={{
      background: 'rgba(13,6,24,0.9)',
      border: '1px solid rgba(255,184,0,0.12)'
    }}>
        <div className="flex items-center gap-2 px-4 py-3 border-b border-white/5">
          <Tv2 className="w-4 h-4" style={{
          color: '#FFB800'
        }} />
          <span className="font-black text-sm text-white uppercase" style={{
          fontFamily: 'Barlow Condensed, sans-serif',
          letterSpacing: '0.1em'
        }}>
            Watch Party
          </span>
          <div className="ml-auto flex items-center gap-1.5">
            <div className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-[#00FF88]' : 'bg-white/20'}`} />
            <span className="text-[10px]" style={{
            color: connected ? '#00FF88' : 'rgba(255,255,255,0.3)'
          }}>
              {connected ? 'Connected' : 'Connecting…'}
            </span>
          </div>
        </div>

        <div className="p-6 text-center space-y-4">
          {isHost ? <>
              <p className="text-sm text-white/50">
                Paste a YouTube link to watch together in real time
              </p>
              <div className="flex gap-2 max-w-sm mx-auto">
                <input value={urlInput} onChange={function (e) {
              return setUrlInput(e.target.value);
            }} onKeyDown={function (e) {
              return e.key === 'Enter' && handleLoadUrl();
            }} placeholder="youtube.com/watch?v=… or video ID" className="flex-1 px-3 py-2 rounded-xl text-sm text-white outline-none" style={{
              background: 'rgba(255,255,255,0.07)',
              border: '1px solid rgba(255,184,0,0.25)',
              fontFamily: 'Barlow Condensed, sans-serif'
            }} />
                <button onClick={handleLoadUrl} disabled={!urlInput.trim()} className="px-4 py-2 rounded-xl font-black text-xs uppercase transition-opacity" style={{
              background: '#FFB800',
              color: '#000',
              opacity: urlInput.trim() ? 1 : 0.5
            }}>
                  Play
                </button>
              </div>
              <p className="text-[10px] text-white/20">
                All viewers will sync automatically when you press play
              </p>
            </> : <div className="py-6 space-y-2">
              <Tv2 className="w-10 h-10 mx-auto" style={{
            color: 'rgba(255,184,0,0.25)'
          }} />
              <p className="text-sm text-white/30">Waiting for the host to start Watch Party…</p>
            </div>}
        </div>
      </div>;
  }

  // ── Player view ──────────────────────────────────────────────────────────
  return <div className="rounded-xl overflow-hidden" style={{
    background: '#000',
    border: '1px solid rgba(255,184,0,0.18)'
  }}>

      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2" style={{
      background: 'rgba(3,3,10,0.97)',
      borderBottom: '1px solid rgba(255,255,255,0.04)'
    }}>
        <div className="flex items-center gap-2">
          <Tv2 className="w-3.5 h-3.5" style={{
          color: '#FFB800'
        }} />
          <span className="text-[11px] font-black uppercase text-white/70" style={{
          fontFamily: 'Barlow Condensed, sans-serif',
          letterSpacing: '0.12em'
        }}>
            Watch Party
          </span>
          <div className="w-1.5 h-1.5 rounded-full bg-[#FF2040] animate-pulse" />
          <span className="text-[10px] text-[#FF2040] font-bold">LIVE</span>
        </div>
        {isHost && <div className="flex gap-1.5">
            <button onClick={function () {
          return setShowInput(function (s) {
            return !s;
          });
        }} className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition-all" style={{
          background: showInput ? 'rgba(255,184,0,0.2)' : 'rgba(255,184,0,0.08)',
          border: '1px solid rgba(255,184,0,0.25)',
          color: '#FFB800'
        }}>
              <Search className="w-3 h-3" /> Change
            </button>
          </div>}
      </div>

      {/* URL input (host) */}
      <AnimatePresence>
        {showInput && isHost && <motion.div initial={{
        height: 0,
        opacity: 0
      }} animate={{
        height: 'auto',
        opacity: 1
      }} exit={{
        height: 0,
        opacity: 0
      }} className="overflow-hidden">
            <div className="flex gap-2 p-3" style={{
          background: 'rgba(3,3,10,0.95)',
          borderBottom: '1px solid rgba(255,255,255,0.04)'
        }}>
              <input autoFocus value={urlInput} onChange={function (e) {
            return setUrlInput(e.target.value);
          }} onKeyDown={function (e) {
            return e.key === 'Enter' && handleLoadUrl();
          }} placeholder="Paste YouTube URL…" className="flex-1 px-3 py-1.5 rounded-lg text-sm text-white outline-none" style={{
            background: 'rgba(255,255,255,0.07)',
            border: '1px solid rgba(255,184,0,0.2)',
            fontFamily: 'Barlow Condensed, sans-serif'
          }} />
              <button onClick={handleLoadUrl} className="px-3 py-1.5 rounded-lg text-xs font-black uppercase" style={{
            background: '#FFB800',
            color: '#000'
          }}>Load</button>
              <button onClick={function () {
            return setShowInput(false);
          }} className="w-7 h-7 flex items-center justify-center rounded-lg" style={{
            background: 'rgba(255,255,255,0.06)',
            color: 'rgba(255,255,255,0.4)'
          }}>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>}
      </AnimatePresence>

      {/* 16:9 player area */}
      <div className="relative w-full" style={{
      paddingTop: '56.25%'
    }}>
        <div ref={playerDivRef} className="absolute inset-0 w-full h-full" />

        {/* Floating emoji reactions */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <AnimatePresence>
            {reactions.map(function (r) {
            return <motion.div key={r.id} initial={{
              opacity: 1,
              y: 0,
              scale: 0.8
            }} animate={{
              opacity: 0,
              y: -140,
              scale: 1.6
            }} exit={{
              opacity: 0
            }} transition={{
              duration: 2.8,
              ease: 'easeOut'
            }} className="absolute bottom-16 select-none text-3xl" style={{
              left: `${r.x}%`
            }}>
                {r.emoji}
              </motion.div>;
          })}
          </AnimatePresence>
        </div>
      </div>

      {/* Reaction bar */}
      <div className="flex items-center justify-between px-4 py-2.5" style={{
      background: 'rgba(3,3,10,0.97)',
      borderTop: '1px solid rgba(255,255,255,0.04)'
    }}>
        <div className="flex gap-3">
          {REACTIONS.map(function (emoji) {
          return <button key={emoji} onClick={function () {
            return addReaction(emoji);
          }} className="text-xl leading-none select-none transition-transform active:scale-125 hover:scale-110" title={`React ${emoji}`}>
              {emoji}
            </button>;
        })}
        </div>
        <button onClick={function () {
        var p = ytPlayerRef.current;
        if (!p) return;
        if (muted) {
          p.unMute();
          setMuted(false);
        } else {
          p.mute();
          setMuted(true);
        }
      }} className="w-7 h-7 flex items-center justify-center rounded-lg transition-all" style={{
        background: 'rgba(255,255,255,0.06)',
        color: muted ? '#FF2040' : 'rgba(255,255,255,0.5)'
      }}>
          {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>;
}