import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useWatchPartySync } from '@/hooks/useWatchPartySync';
import { useMultiSpeakingSet } from '@/hooks/useMultiSpeakingSet';
import { MobileSelect } from '@/components/ui/MobileSelect';
import { useCameraDevices } from '../hooks/useCameraDevices';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { Users, Plus, Youtube, Video, LogOut, Maximize2, Minimize2, X as XIcon, Mic, MicOff, Settings } from 'lucide-react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { createPageUrl } from '../utils';
import { toast } from 'sonner';
import VideoSourcePicker, { getYouTubeId, detectVideoType } from '../components/video/VideoSourcePicker';
import VideoPlayerControls from '../components/video/VideoPlayerControls';
import AggregatedChat from '../components/live/AggregatedChat';
import SuperChatBar from '../components/live/SuperChatBar';
import StreamGoals from '../components/live/StreamGoals';
import ViewerRail from '../components/watchparty/ViewerRail';
import ReactionOverlay from '../components/watchparty/ReactionOverlay';
import ShareButtons from '../components/shared/ShareButtons';
import PanelGrid from '../components/watchparty/PanelGrid';
import BattleTiers from '../components/watchparty/BattleTiers';
import PKBattleHostControls from '../components/pk/PKBattleHostControls';
import PKLiveScoreboard from '../components/pk/PKLiveScoreboard';
import SocialLeaderboard from '../components/watchparty/SocialLeaderboard';
import HostControls from '../components/watchparty/HostControls';
import WatchPartyPoll from '../components/watchparty/WatchPartyPoll';
import VideoQueuePanel from '../components/watchparty/VideoQueuePanel';
import PartyReactionsOverlay from '../components/watchparty/PartyReactionsOverlay';
import PartyAnalyticsDashboard from '../components/watchparty/PartyAnalyticsDashboard';
import PartyHypeMeter from '../components/watchparty/PartyHypeMeter';
import LiveEmoticonStorm from '../components/watchparty/LiveEmoticonStorm';
import CompositorOverlay from '../components/streaming/CompositorOverlay';
import { useLocalMedia } from '../hooks/useLocalMedia';
import { useWebRTCPeers } from '../hooks/useWebRTCPeers';
import { useVODRecording } from '../hooks/useVODRecording';
import { useConnectionQuality } from '../hooks/useConnectionQuality';
import { useHighlightDetector } from '../hooks/useHighlightDetector';
import { useSubscriptionCount } from '../hooks/useSubscriptionCount';
import NetworkQualityBanner from '../components/live/NetworkQualityBanner';
import WatchPartyTab from '../components/watchparty/WatchPartyTab';
import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import YouTubeDiscovery from '../components/youtube/YouTubeDiscovery';
import LivePollOverlay from '../components/live/LivePollOverlay';
import WatchPartyPlayer from '../components/streaming/WatchPartyPlayer';

import ViewerControlsPanel from '../components/live/ViewerControlsPanel';
import GiftTray from '../components/live/GiftTray';
import AICopilotSidebar from '../components/live/AICopilotSidebar';
import LiveAudiencePulse from '../components/live/LiveAudiencePulse';
import ShareToSocial from '../components/social/ShareToSocial';
import PointsEarnWidget from '../components/loyalty/PointsEarnWidget';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import ContentRecommendations from '../components/social/ContentRecommendations';
import ChatOverlay from '../components/live/ChatOverlay';
import PollLaunchBar from '../components/live/PollLaunchBar';
import UnifiedChat from '../components/live/UnifiedChat';
import FanoutEnginePanel from '../components/live/FanoutEnginePanel';
import CollabPlaylist from '../components/watchparty/CollabPlaylist';
import WatchPartyAnalytics from '../components/watchparty/WatchPartyAnalytics';
import { MerchStrip } from '../components/merch/MerchWidget';
import GiftAnimation from '../components/live/GiftAnimation';
import TipNowModal from '../components/live/TipNowModal';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import LoveTap from '../components/live/LoveTap';
import TipWidget from '../components/live/TipWidget';
import SuperChatRail from '../components/live/SuperChatRail';
import KeyboardShortcutsHelp from '../components/live/KeyboardShortcutsHelp';
import BrandChyron from '../components/live/BrandChyron';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var OCT = 'polygon(25% 0%, 75% 0%, 100% 25%, 100% 75%, 75% 100%, 25% 100%, 0% 75%, 0% 25%)';
var REACTION_EMOJIS = ['🔥', '❤️', '😂', '😮', '🎉', '👏', '💯', '🤩', '⚡'];

function Button({ children, onClick, disabled, className, size }) {
  var cls = className || '';
  return (
    <button onClick={onClick} disabled={disabled}
      className={'inline-flex items-center justify-center gap-1.5 rounded-xl font-black uppercase text-xs transition-all ' + cls}
      style={{ padding: size === 'sm' ? '5px 10px' : '8px 16px', background: 'rgba(212,175,55,0.15)', border: '1px solid rgba(212,175,55,0.3)', color: '#D4AF37', cursor: disabled ? 'default' : 'pointer', fontFamily: 'Barlow Condensed, sans-serif', opacity: disabled ? 0.4 : 1 }}>
      {children}
    </button>
  );
}
function Input({ value, onChange, placeholder, className, maxLength }) {
  var cls = className || '';
  return (
    <input value={value} onChange={onChange} placeholder={placeholder} maxLength={maxLength}
      className={cls}
      style={{ width: '100%', padding: '10px 14px', background: 'rgba(8,11,24,0.85)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#fff', fontSize: 13, outline: 'none', fontFamily: 'Barlow Condensed, sans-serif' }} />
  );
}
function Badge({ children, className }) {
  var cls = className || '';
  return (
    <span className={'inline-flex items-center gap-1 text-[11px] font-black px-2 py-0.5 rounded-full uppercase ' + cls}
      style={{ fontFamily: 'Barlow Condensed, sans-serif', background: 'rgba(212,175,55,0.1)', border: '1px solid rgba(212,175,55,0.25)', color: '#D4AF37' }}>
      {children}
    </span>
  );
}
function Card({ children, className }) {
  var cls = className || '';
  return <div className={'rounded-2xl ' + cls} style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)' }}>{children}</div>;
}
function CardContent({ children, className, style }) {
  return <div className={className} style={style}>{children}</div>;
}

function detectType(url) { return detectVideoType(url); }

function useSyncEngine({ party, isHost, onTimeSync }) {
  var qc = useQueryClient();
  var syncInterval = useRef(null);

  var pushState = useCallback(async function(playerState) {
    if (!isHost || !(party && party.id)) return;
    try {
      await fetch(API_BASE + '/streams/' + encodeURIComponent(party.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ current_time: playerState.currentTime || 0, playback_state: playerState.playing ? 'playing' : 'paused' }),
      });
    } catch {}
  }, [isHost, (party && party.id)]);

  useEffect(function() {
    if (!(party && party.id)) return;
    var unsub = function() {};
    return unsub;
  }, [(party && party.id), isHost, onTimeSync, qc]);

  return { pushState };
}

function YouTubeEmbed({ videoId, isHost, syncData, onStateChange }) {
  var iframeRef = useRef(null);
  var playerRef = useRef(null);

  useEffect(function() {
    if (!videoId) return;
    var tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
    window.onYouTubeIframeAPIReady = function() {
      playerRef.current = new window.YT.Player(iframeRef.current, {
        videoId,
        playerVars: { autoplay: 0, controls: isHost ? 1 : 0 },
        events: {
          onStateChange: function(e) {
            if (!isHost) return;
            var state = e.data;
            if (state === window.YT.PlayerState.PLAYING || state === window.YT.PlayerState.PAUSED) {
              onStateChange({
                playing: state === window.YT.PlayerState.PLAYING,
                currentTime: (playerRef.current && playerRef.current.getCurrentTime()) || 0,
              });
            }
          },
        },
      });
    };
  }, [videoId]);

  // Host: 5-second heartbeat so viewers always get a fresh reference point
  useEffect(function() {
    if (!isHost) return;
    var iv = setInterval(function() {
      if (!playerRef.current || !playerRef.current.getPlayerState) return;
      var state = playerRef.current.getPlayerState();
      if (state === (window.YT && window.YT.PlayerState && window.YT.PlayerState.PLAYING)) {
        onStateChange({ playing: true, currentTime: playerRef.current.getCurrentTime() || 0 });
      }
    }, 5000);
    return function() { clearInterval(iv); };
  }, [isHost, onStateChange]);

  // Viewer: 300ms drift-correction via the shared sync hook
  useWatchPartySync({
    isHost,
    syncData,
    getCurrentTime: function() { return (playerRef.current && playerRef.current.getCurrentTime) ? playerRef.current.getCurrentTime() : 0; },
    onSeek:  function(t) { if (playerRef.current && playerRef.current.seekTo) playerRef.current.seekTo(t, true); },
    onPlay:  function() { if (playerRef.current && playerRef.current.playVideo) playerRef.current.playVideo(); },
    onPause: function() { if (playerRef.current && playerRef.current.pauseVideo) playerRef.current.pauseVideo(); },
  });

  return <div ref={iframeRef} className="w-full h-full" />;
}

function DirectPlayer({ url, isHost, syncData, onStateChange }) {
  var videoRef = useRef(null);

  var handleEvent = function() {
    if (!isHost || !videoRef.current) return;
    onStateChange({
      playing: !videoRef.current.paused,
      currentTime: videoRef.current.currentTime,
    });
  };

  // Host: 5-second heartbeat
  useEffect(function() {
    if (!isHost) return;
    var iv = setInterval(function() {
      if (!videoRef.current || videoRef.current.paused) return;
      onStateChange({ playing: true, currentTime: videoRef.current.currentTime });
    }, 5000);
    return function() { clearInterval(iv); };
  }, [isHost, onStateChange]);

  // Viewer: 300ms drift-correction via the shared sync hook
  useWatchPartySync({
    isHost,
    syncData,
    getCurrentTime: function() { return (videoRef.current && videoRef.current.currentTime) || 0; },
    onSeek:  function(t) { if (videoRef.current) videoRef.current.currentTime = t; },
    onPlay:  function() { if (videoRef.current && videoRef.current.play) { videoRef.current.play().catch(function() {}); } },
    onPause: function() { if (videoRef.current && videoRef.current.pause) { videoRef.current.pause(); } },
  });

  return (
    <video
      ref={videoRef}
      src={url}
      controls={isHost}
      className="w-full h-full object-contain bg-black"
      onPlay={handleEvent}
      onPause={handleEvent}
      onSeeked={handleEvent}
    />
  );
}

function OctVideoCell({ member, isHost: isMemberHost, isSpeaking, stream, size, onDoubleClick }) {
  var cellSize = size || 52;
  var vRef = useRef(null);
  useEffect(function() { if (vRef.current && stream) vRef.current.srcObject = stream; }, [stream]);
  return (
    <div style={{ position: 'relative', width: cellSize, height: cellSize, flexShrink: 0 }} onDoubleClick={onDoubleClick}>
      {isSpeaking && (
        <motion.div
          style={{ position: 'absolute', inset: 0, clipPath: OCT, background: '#D4AF37', zIndex: 0 }}
          animate={{ opacity: [0.3, 0.65, 0.3] }}
          transition={{ duration: 1.0, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}
      <div style={{ position: 'absolute', inset: 0, clipPath: OCT, background: isSpeaking ? 'rgba(212,175,55,0.7)' : isMemberHost ? 'rgba(212,175,55,0.5)' : 'rgba(255,255,255,0.15)', transition: 'background 0.3s', zIndex: 1 }} />
      <div style={{ position: 'absolute', inset: 3, clipPath: OCT, background: '#0d0618', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2 }}>
        {stream ? (
          <video ref={vRef} autoPlay playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : (
          <span style={{ fontSize: cellSize * 0.28, fontWeight: 900, color: '#d4af37', fontFamily: 'Barlow Condensed, sans-serif' }}>
            {member.user_name ? member.user_name.charAt(0).toUpperCase() : '?'}
          </span>
        )}
      </div>
      {isMemberHost && (
        <span style={{ position: 'absolute', top: cellSize * 0.04, left: '50%', transform: 'translateX(-50%)', fontSize: cellSize * 0.14, zIndex: 3 }}>👑</span>
      )}
    </div>
  );
}

function MobileParticipantStrip({ members, hostId, speakingIds, remoteStreams, peerUserIds, onSpotlight }) {
  var displayMembers = members.slice(0, 8);
  var overflow = members.length - 8;
  return (
    <div className="flex md:hidden items-center gap-2 px-3 py-1.5 overflow-x-auto shrink-0"
      style={{ background: 'rgba(8,11,24,0.9)', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
      {displayMembers.map(function(m) {
        var isHostMember = m.user_id === hostId;
        var isSpeaking = speakingIds && speakingIds.has(m.user_id);
        var _pe = peerUserIds && Array.from(peerUserIds.entries()).find(function(_e) { return _e[1] === m.user_id; });
        var peerId = _pe ? _pe[0] : undefined;
        var stream = (peerId && remoteStreams) ? remoteStreams.get(peerId) : null;
        return (
          <div key={m.id || m.user_id} className="flex flex-col items-center shrink-0 gap-0.5">
            <OctVideoCell member={m} isHost={isHostMember} isSpeaking={isSpeaking} stream={stream} size={52} onDoubleClick={onSpotlight ? function() { onSpotlight(m); } : undefined} />
            <span className="text-white/50 truncate max-w-[52px]" style={{ fontSize: 7 }}>{m.user_name}</span>
          </div>
        );
      })}
      {overflow > 0 && (
        <div className="shrink-0 flex flex-col items-center gap-0.5">
          <div style={{ width: 52, height: 52, clipPath: OCT, background: 'rgba(212,175,55,0.15)', border: '1px solid rgba(212,175,55,0.3)', color: '#d4af37', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif' }}>
            +{overflow}
          </div>
          <span style={{ fontSize: 7, color: 'transparent' }}>.</span>
        </div>
      )}
    </div>
  );
}

function ReactionsPanel({ partyId }) {
  var [counts, setCounts] = useState({});
  var [floaters, setFloaters] = useState([]);
  var floaterIdRef = useRef(0);

  var handleReaction = function(emoji) {
    setCounts(function(prev) {
      var next = Object.assign({}, prev);
      next[emoji] = (prev[emoji] || 0) + 1;
      return next;
    });
    var id = ++floaterIdRef.current;
    setFloaters(function(prev) { return prev.concat([{ id: id, emoji: emoji }]); });
    setTimeout(function() { setFloaters(function(prev) { return prev.filter(function(f) { return f.id !== id; }); }); }, 1200);
  };

  return (
    <div className="relative space-y-3">
      <div className="grid grid-cols-3 gap-2">
        {REACTION_EMOJIS.map(function(emoji) {
          return (
            <button key={emoji}
              onClick={function() { handleReaction(emoji); }}
              className="relative flex flex-col items-center justify-center rounded-xl transition-all"
              style={{ height: 52, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}
              onMouseEnter={function(e) { e.currentTarget.style.borderColor = 'rgba(212,175,55,0.5)'; }}
              onMouseLeave={function(e) { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.08)'; }}
            >
              <span style={{ fontSize: 24 }}>{emoji}</span>
              {counts[emoji] > 0 && (
                <span className="absolute top-1 right-1 text-[11px] font-bold rounded-full px-1"
                  style={{ background: 'rgba(212,175,55,0.3)', color: '#d4af37' }}>
                  {counts[emoji]}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <AnimatePresence>
          {floaters.map(function(f) {
            return (
              <motion.div key={f.id}
                initial={{ y: 0, opacity: 1, x: Math.random() * 80 + 40 }}
                animate={{ y: -80, opacity: 0 }}
                exit={{}}
                transition={{ duration: 1.1, ease: 'easeOut' }}
                className="absolute bottom-0 text-2xl pointer-events-none"
              >
                {f.emoji}
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}

function InviteCard({ partyUrl }) {
  var handleCopy = function() {
    navigator.clipboard.writeText(partyUrl).then(function() {
      toast.success('Link copied!');
    });
  };
  return (
    <div className="rounded-xl p-3 space-y-2" style={{ border: '1px solid rgba(212,175,55,0.35)', background: 'rgba(212,175,55,0.04)' }}>
      <p className="text-[11px] font-black uppercase" style={{ color: '#d4af37', fontFamily: 'Barlow Condensed, sans-serif' }}>Invite Friends</p>
      <div className="rounded px-2 py-1.5 text-[10px] truncate" style={{ fontFamily: 'monospace', background: 'rgba(0,0,0,0.4)', color: 'rgba(255,255,255,0.6)', border: '1px solid rgba(255,255,255,0.08)' }}>
        {partyUrl}
      </div>
      <button onClick={handleCopy}
        className="w-full py-1.5 rounded-lg text-[11px] font-bold transition-all"
        style={{ background: 'rgba(212,175,55,0.2)', border: '1px solid rgba(212,175,55,0.3)', color: '#d4af37' }}>
        Copy Link
      </button>
    </div>
  );
}

function AISummaryButton({ members, elapsed, partyId }) {
  var [loading, setLoading] = useState(false);
  async function handleSummary() {
    setLoading(true);
    try {
      var _msgs = members.slice(0, 50).map(function(m) { return (m.name || m.user_name || m.id || 'Viewer') + ' watched ' + Math.floor(elapsed / 60) + ' min'; }).join('\n');
      var _sumR = await fetch(API_BASE + '/summarize-chat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ messages: _msgs }) }).then(function(r) { return r.ok ? r.json() : {}; });
      var result = (_sumR.summary || 'No summary available.');
      toast.success(result || 'No summary available.');
    } catch (err) {
      toast.error('AI Summary failed — try again.');
    } finally {
      setLoading(false);
    }
  }
  return (
    <button
      onClick={handleSummary}
      disabled={loading}
      className="text-[11px] px-2 py-0.5 rounded-full font-bold transition-all"
      style={{ border: '1px solid rgba(212,175,55,0.4)', color: '#d4af37', background: 'rgba(212,175,55,0.06)', fontFamily: 'Barlow Condensed, sans-serif', opacity: loading ? 0.6 : 1 }}
    >
      {loading ? '…' : '✨ AI Summary'}
    </button>
  );
}

export default function WatchPartyPage() {
  var navigate = useNavigate();
  var [searchParams, setSearchParams] = useSearchParams();
  var partyId = searchParams.get('id');
  var qc = useQueryClient();

  var [videoUrl, setVideoUrl] = useState('');
  var [partyTitle, setPartyTitle] = useState('');
  var [creating, setCreating] = useState(false);
  var [syncData, setSyncData] = useState(null);
  var [activePanel, setActivePanel] = useState('chat');
  var [reactionCount, setReactionCount] = useState(0);
  var [pollCount, setPollCount] = useState(0);
  var [playlist, setPlaylist] = useState([]);
  var [theaterMode, setTheaterMode] = useState(false);
  var [showSyncWarn, setShowSyncWarn] = useState(false);
  var [elapsed, setElapsed] = useState(0);
  var [tipTotal, setTipTotal] = useState(0);
  var [peakViewers, setPeakViewers] = useState(0);
  var [chatMessages, setChatMessages] = useState([]);
  var [hypeLevel, setHypeLevel] = useState(0);
  var [activeScene, setActiveScene] = useState('main');
  var [selectedBitrate, setSelectedBitrate] = useState(3000);
  var handleBitrateChange = function(b) { setSelectedBitrate(b); reacquireMedia({ resolution: ({1500:'480p',3000:'720p',5000:'1080p',7500:'1080p'})[b]||'720p' }); };
  var [busViewerCount, setBusViewerCount] = useState(0);
  var directVideoRef = useRef(null);
  var prevMemberCountRef = useRef(null);

  // AI panel state
  var [showActivitySidebar, setShowActivitySidebar] = useState(false);
  var [aiPanelOpen, setAiPanelOpen] = useState(false);
  var [showTippingModal, setShowTippingModal] = useState(false);
  var [showEvmux, setShowEvmux] = useState(false);
  var [showViewerControls, setShowViewerControls] = useState(false);
  var [showGiftShop, setShowGiftShop] = useState(false);
  var [showWhisperPanel, setShowWhisperPanel] = useState(false);
  var [showSwanPanel, setShowSwanPanel] = useState(false);
  var [showGlobalSearch, setShowGlobalSearch] = useState(false);
  var [showModerationAppeal, setShowModerationAppeal] = useState(false);
  var [wpAriaOn, setWpAriaOn] = useState(false);
  var [wpGuardianOn, setWpGuardianOn] = useState(true);
  var [wpAriaMessage, setWpAriaMessage] = useState('');
  var [wpAriaLoading, setWpAriaLoading] = useState(false);
  var [wpDjTrack, setWpDjTrack] = useState(null);

  // Read DJ track from localStorage
  useEffect(function() {
    function readDjTrack() {
      try {
        var raw = sessionStorage.getItem('seewhy_dj_track');
        setWpDjTrack(raw ? JSON.parse(raw) : null);
      } catch {
        setWpDjTrack(null);
      }
    }
    readDjTrack();
    var iv = setInterval(readDjTrack, 4000);
    return function() { clearInterval(iv); };
  }, []);

  async function generateWpAriaWelcome() {
    setWpAriaLoading(true);
    try {
      var result = await fetch(API_BASE + '/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ message: 'Generate a warm, hype welcome message for a SeeWhy LIVE watch party (1-2 sentences, conversational, creator-first vibe).', system: 'You are ARIA, the SeeWhy LIVE watch party AI host. Be warm, brief, and energetic.' }) }).then(function(r) { return r.ok ? r.json() : {}; });
      setWpAriaMessage((result.text || result.message || ''));
    } catch {
      setWpAriaMessage('Welcome to the watch party! Great to have you here — enjoy the show!');
    } finally {
      setWpAriaLoading(false);
    }
  }

  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });

  var { data: party } = useQuery({
    queryKey: ['watchparty', partyId],
    queryFn: function() {
      return fetch(API_BASE + '/streams/' + encodeURIComponent(partyId), { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!partyId,
    refetchInterval: 30000,
  });

  var { data: members = [] } = useQuery({
    queryKey: ['watchparty-members', partyId],
    queryFn: function() {
      return fetch(API_BASE + '/streams/' + encodeURIComponent(partyId) + '/participants', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.participants ? d.participants : []); });
    },
    enabled: !!partyId,
  });
  useEffect(function() { setPeakViewers(function(prev) { return Math.max(prev, members.length); }); }, [members.length]);

  var { data: activePoll } = useQuery({
    queryKey: ['active-poll', partyId],
    queryFn: function() {
      return fetch(API_BASE + '/polls/' + encodeURIComponent(partyId) + '/active', {
        headers: { 'Authorization': 'Bearer ' + getToken() },
      }).then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!partyId,
    refetchInterval: 5000,
  });

  var { data: activeBattle } = useQuery({
    queryKey: ['pk-battle-active', partyId],
    queryFn: function() {
      return fetch(API_BASE + '/battles/active', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; })
        .then(function(d) { return (d && d.battle) ? d.battle : (Array.isArray(d) ? (d[0] || null) : null); });
    },
    enabled: !!partyId,
    refetchInterval: 3000,
  });

  useEffect(function() {
    if (!partyId) return;
    var unsub = function() {};
    return unsub;
  }, [partyId, qc]);

  var isHost = (party && party.host_id) === (user && user.id);
  var subCount = useSubscriptionCount((party && party.host_id) || (user && user.id));

  var { localStream, audioEnabled, toggleAudio, applyAudioConstraints, reacquire: reacquireMedia } = useLocalMedia({ audio: true, video: true });
  var { remoteStreams, peerUserIds, announceJoin, leaveRoom: leaveRTCRoom, peersRef } = useWebRTCPeers(partyId, localStream);

  var [activeWpPc, setActiveWpPc] = useState(null);
  useEffect(function() {
    for (var { pc } of peersRef.current.values()) {
      if (pc.connectionState === 'connected') { setActiveWpPc(pc); return; }
    }
    setActiveWpPc(null);
  }, [peerUserIds]);
  var { quality: netQuality, rtt: netRtt } = useConnectionQuality(activeWpPc, 5000);
  var { extractClipBlobUrl } = useVODRecording({ streamId: partyId || '', creatorId: (user && user.id) || '', title: (party && party.title) || 'Watch Party', stream: localStream });
  var [peerQuality, setPeerQuality] = useState(function() { return new Map(); });
  var speakingSet = useMultiSpeakingSet({ localStream, localUserId: (user && user.id), remoteStreams, peerUserIds });
  var [spotlightMember, setSpotlightMember] = useState(null);

  // ── Audio controls ────────────────────────────────────────────────────────
  var [noiseSupp, setNoiseSupp] = useState(true);
  var [echoCan, setEchoCan] = useState(true);
  var [autoGain, setAutoGain] = useState(true);
  var [pttActive, setPttActive] = useState(false);
  var pttWasEnabledRef = useRef(false);
  var [prefSpeaker, setPrefSpeaker] = useState(function() { try { return localStorage.getItem('swl_pref_speaker') || ''; } catch { return ''; } });
  var [wpAudioSettingsOpen, setWpAudioSettingsOpen] = useState(false);
  var { speakers: speakerDevices } = useCameraDevices();
  useHighlightDetector({ partyId, roomId: partyId, isHost, user, messages: chatMessages, hypeLevel, elapsedSeconds: elapsed, getClipBlobUrl: extractClipBlobUrl });

  var [screenCaptureStream, setScreenCaptureStream] = useState(null);
  var [chatLines, setChatLines] = useState([]);

  var handleScreenCapture = async function() {
    try {
      var stream = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'browser' }, audio: true });
      // Stop old stream only after successfully acquiring the new one
      if (screenCaptureStream) screenCaptureStream.getTracks().forEach(function(t) { t.stop(); });
      setScreenCaptureStream(stream);
      stream.getVideoTracks()[0].onended = function() { setScreenCaptureStream(null); };
      return stream;
    } catch {
      // User cancelled or permission denied — leave existing stream running
    }
  };

  useEffect(function() {
    return function() {
      if (screenCaptureStream && screenCaptureStream.getTracks) {
        screenCaptureStream.getTracks().forEach(function(t) { t.stop(); });
      }
    };
  }, [screenCaptureStream]);

  useEffect(function() {
    if (!partyId || !(user && user.id)) return;
    announceJoin(user.id);
    return leaveRTCRoom;
  }, [partyId, (user && user.id)]);

  var wpCompositorSlots = [{ stream: screenCaptureStream, label: '' }];
  var wpOverlayConfig = {
    title: (party && party.title) || 'Watch Party',
    subtitle: ((members && members.length) || 0) + ' watching',
    showLive: true,
    chatLines,
  };

  useEffect(function() {
    if (!partyId) return;
    var unsub = function() {};
    return unsub;
  }, [partyId, qc]);

  useEffect(function() {
    if (!party || !user) return;
    var mounted = true;
    var join = async function() {
      try {
        var r = await fetch(API_BASE + '/streams/' + encodeURIComponent(party.id) + '/participants', { headers: { 'Authorization': 'Bearer ' + getToken() } });
        var existing = r.ok ? await r.json() : [];
        var list = Array.isArray(existing) ? existing : (existing && existing.participants ? existing.participants : []);
        var already = list.find(function(p) { return p.user_id === (user && user.id); });
        if (!mounted) return;
        if (!already) {
          await fetch(API_BASE + '/streams/' + encodeURIComponent(party.id) + '/participants', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
            body: JSON.stringify({ role: 'viewer' }),
          });
          if (mounted) qc.invalidateQueries({ queryKey: ['watchparty-members', party.id] });
        }
      } catch {}
    };
    join();
    return function() { mounted = false; };
  }, [(party && party.id), (user && user.id)]);

  useEffect(function() {
    return function() {
      if (!party || !user) return;
      fetch(API_BASE + '/streams/' + encodeURIComponent(party.id) + '/participants/leave', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        keepalive: true,
      }).catch(function() {});
    };
  }, [(party && party.id), (user && user.id)]);

  useEffect(function() {
    if (prevMemberCountRef.current === null) {
      prevMemberCountRef.current = members.length;
      return;
    }
    if (members.length > prevMemberCountRef.current) {
      var newest = members[members.length - 1];
      toast.success('👤 ' + ((newest && newest.user_name) || 'Someone') + ' joined!', { duration: 2500 });
    }
    prevMemberCountRef.current = members.length;
  }, [members.length]);

  useEffect(function() {
    if (!partyId) return;
    var iv = setInterval(function() { setElapsed(function(s) { return s + 1; }); }, 1000);
    return function() { clearInterval(iv); };
  }, [partyId]);

  // Speaker output routing
  useEffect(function() {
    if (!prefSpeaker) return;
    document.querySelectorAll('video, audio').forEach(function(el) {
      if (typeof el.setSinkId === 'function') el.setSinkId(prefSpeaker).catch(function() {});
    });
    try { localStorage.setItem('swl_pref_speaker', prefSpeaker); } catch {}
  }, [prefSpeaker]);

  // Audio processing constraints (NS / EC / AGC)
  useEffect(function() {
    applyAudioConstraints({ noiseSuppression: noiseSupp, echoCancellation: echoCan, autoGainControl: autoGain });
  }, [noiseSupp, echoCan, autoGain, applyAudioConstraints]);

  // Keyboard shortcuts: M = mic toggle, Space = push-to-talk
  useEffect(function() {
    if (!partyId) return;
    var onDown = function(e) {
      var tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (document.activeElement && document.activeElement.isContentEditable)) return;
      if (e.key === 'm' || e.key === 'M') { e.preventDefault(); toggleAudio(); }
      if (e.key === ' ' && !e.repeat) {
        e.preventDefault();
        if (!audioEnabled) { pttWasEnabledRef.current = false; setPttActive(true); toggleAudio(); }
        else { pttWasEnabledRef.current = true; }
      }
    };
    var onUp = function(e) {
      if (e.key === ' ') {
        e.preventDefault();
        if (pttActive && !pttWasEnabledRef.current) toggleAudio();
        setPttActive(false);
      }
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return function() { window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp); };

  }, [partyId, audioEnabled, pttActive]);

  useEffect(function() {
    if (isHost || !partyId) return;
    var iv = setInterval(function() {
      var lastMs = (syncData && syncData.updated_at_ms) || (party && party.updated_at_ms);
      if (lastMs && (Date.now() - lastMs) > 8000) {
        setShowSyncWarn(true);
      } else {
        setShowSyncWarn(false);
      }
    }, 5000);
    return function() { clearInterval(iv); };
  }, [isHost, syncData, party, partyId]);

  var onTimeSync = useCallback(function(data) {
    setSyncData(data);
    setShowSyncWarn(false);
  }, []);
  var { pushState } = useSyncEngine({ party, isHost, onTimeSync });

  var createMutation = useMutation({
    mutationFn: async function() {
      if (!(user && user.id)) throw new Error('auth_required');
      var type = detectType(videoUrl);
      return fetch(API_BASE + '/stream-sync', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ title: partyTitle || videoUrl || 'Watch Party', status: 'live', viewer_count: 0, category: 'watch_party' }) }).then(function(r) { if (!r.ok) throw new Error('create_failed'); return r.json(); }).then(function(d) { var arr = (d && d.stream) || []; var s = Array.isArray(arr) ? arr[0] : arr; if (!s || !s.id) throw new Error('no_stream_id'); return s; });
    },
    onSuccess: function(p) {
      if ((user && user.id)) {
        fetch(API_BASE + '/streams/' + encodeURIComponent(p.id) + '/participants', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
          body: JSON.stringify({ user_id: user.id, display_name: user.full_name || user.email || '', role: 'host' }),
        }).catch(function() {});
      }
      navigate(window.location.pathname + '?id=' + p.id);
    },
    onError: function(e) {
      if ((e && e.message) === 'auth_required') {
        toast.error('Please sign in to create a Watch Party');
      } else {
        toast.error('Failed to create Watch Party. Please try again.');
      }
    },
  });

  var endPartyMutation = useMutation({
    mutationFn: function() { if (!(party && party.id)) return Promise.resolve({ ok: true }); return fetch(API_BASE + '/stream-end', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ stream_id: party.id }) }).then(function(r) { return r.ok ? r.json() : Promise.reject(new Error('end_failed')); }); },
    onSuccess: function() {
      toast.success('Watch party ended');
      if ((user && user.id)) {
        fetch(API_BASE + '/notifications/broadcast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
          body: JSON.stringify({ message: 'Watch party ended.' }),
        }).catch(function() {});
      }
      setSearchParams({});
    },
    onError: function() { toast.error('Failed to end watch party.'); },
  });

  var copyInvite = function() {
    navigator.clipboard.writeText(window.location.href).then(function() { toast.success('Invite link copied!'); }).catch(function() { toast.error('Copy failed.'); });
  };

  var changeVideo = async function(source) {
    if (!isHost || !(party && party.id)) return;
    try {
      var r = await fetch(API_BASE + '/streams/' + encodeURIComponent(party.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ video_url: source }),
      });
      if (!r.ok) throw new Error('update failed');
      qc.invalidateQueries({ queryKey: ['watchparty', partyId] });
      toast.success('Video changed!');
    } catch { toast.error('Failed to change video.'); }
  };

  var handlePip = function() {
    try {
      var el = document.querySelector('[data-video-container] video, [data-video-container] iframe');
      if (el && el.requestPictureInPicture) {
        el.requestPictureInPicture();
      }
    } catch (e) {}
  };

  // ── Active parties for lobby ───────────────────────────────────────────────
  var { data: activeParties = [], refetch: refetchParties } = useQuery({
    queryKey: ['watchparties-active'],
    queryFn: function() {
      return fetch(API_BASE + '/streams/live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.streams ? d.streams : []); });
    },
    enabled: !partyId,
    refetchInterval: 15000,
  });

  // Real-time lobby updates
  useEffect(function() {
    if (partyId) return;
    var unsub = function() {};
    return unsub;
  }, [partyId, refetchParties]);

  if (!partyId) {
    return (
      <div style={{ background: '#0B0B18', minHeight: '100vh', paddingBottom: 40 }}>
        {/* Header */}
        <div style={{ padding: '20px 16px 12px', borderBottom: '1px solid rgba(212,175,55,0.1)' }}>
          <h1 style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, fontSize: 28, color: '#D4AF37', letterSpacing: '0.03em', margin: 0 }}>
            🎬 Watch Party
          </h1>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: 'rgba(255,255,255,0.4)', margin: '4px 0 0' }}>
            Watch together in sync · real-time reactions · shared chat
          </p>
        </div>

        {/* Active parties */}
        {activeParties.length > 0 && (
          <div style={{ padding: '16px 16px 0' }}>
            <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, fontSize: 11, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.25)', margin: '0 0 10px' }}>
              🟢 Live Now · {activeParties.length} {activeParties.length === 1 ? 'party' : 'parties'}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {activeParties.map(function(p) {
                var ytId = p.video_type === 'youtube' ? getYouTubeId(p.video_url) : null;
                return (
                  <motion.a
                    key={p.id}
                    href={'/WatchParty?id=' + p.id}
                    whileTap={{ scale: 0.98 }}
                    style={{ textDecoration: 'none', display: 'block', borderRadius: 16, overflow: 'hidden', background: 'rgba(8,11,24,0.95)', border: '1px solid rgba(212,175,55,0.15)', boxShadow: '0 4px 16px rgba(0,0,0,0.4)' }}
                  >
                    <div style={{ display: 'flex', gap: 12, padding: '12px 14px', alignItems: 'center' }}>
                      {/* Thumbnail */}
                      <div style={{ width: 80, height: 45, borderRadius: 8, overflow: 'hidden', flexShrink: 0, background: '#0F1428', position: 'relative' }}>
                        {ytId ? (
                          <img src={'https://img.youtube.com/vi/' + ytId + '/mqdefault.jpg'} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Video size={20} style={{ color: 'rgba(212,175,55,0.3)' }} />
                          </div>
                        )}
                        <div style={{ position: 'absolute', top: 4, left: 4 }}>
                          <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, fontSize: 9, letterSpacing: '0.1em', color: '#C0392B', background: 'rgba(192,57,43,0.2)', border: '1px solid rgba(192,57,43,0.4)', borderRadius: 4, padding: '1px 5px' }}>
                            ● LIVE
                          </span>
                        </div>
                      </div>
                      {/* Info */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, fontSize: 15, color: '#fff', margin: 0, letterSpacing: '0.02em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {p.title || 'Watch Party'}
                        </p>
                        <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 12, color: 'rgba(212,175,55,0.6)', margin: '2px 0 0' }}>
                          {p.participant_count || 0} watching · {p.host_name || 'Host'}
                        </p>
                      </div>
                      {/* Join btn */}
                      <div style={{ flexShrink: 0, fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, fontSize: 12, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#000', background: 'linear-gradient(135deg, #B8860B, #D4AF37)', borderRadius: 20, padding: '7px 14px' }}>
                        Join
                      </div>
                    </div>
                  </motion.a>
                );
              })}
            </div>
          </div>
        )}

        {/* Create form */}
        <div style={{ padding: '16px 16px 0' }}>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, fontSize: 11, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.25)', margin: '0 0 10px' }}>
            ＋ Start a new party
          </p>
          <div className="rounded-2xl p-5 space-y-4" style={{ background: 'rgba(8,11,24,0.95)', border: '1px solid rgba(212,175,55,0.15)' }}>
            <Input
              placeholder="Party title (e.g. Movie Night)"
              value={partyTitle}
              onChange={function(e) { setPartyTitle(e.target.value); }}
              className="h-11 text-white placeholder:text-white/30"
            />
            <div className="space-y-2">
              <p className="text-[10px] text-white/40 uppercase font-bold tracking-wider">Video Source</p>
              <Input
                placeholder="YouTube URL or direct video URL"
                value={videoUrl}
                onChange={function(e) { setVideoUrl(e.target.value); }}
                className="h-11 text-white placeholder:text-white/30"
              />
              {videoUrl && (
                <div className="flex items-center gap-2 text-xs" style={{ color: detectType(videoUrl) === 'youtube' ? '#FF0000' : '#D4AF37' }}>
                  {detectType(videoUrl) === 'youtube'
                    ? <><Youtube className="w-3.5 h-3.5" /> YouTube video detected {getYouTubeId(videoUrl) && '✓'}</>
                    : <><Video className="w-3.5 h-3.5" /> Direct video URL</>}
                </div>
              )}
              {videoUrl && getYouTubeId(videoUrl) && (
                <img
                  src={'https://img.youtube.com/vi/' + getYouTubeId(videoUrl) + '/mqdefault.jpg'}
                  className="w-full rounded-xl object-cover" style={{ maxHeight: 130 }}
                  alt="preview"
                />
              )}
            </div>
            <Button
              className="w-full h-11 text-sm font-bold"
              disabled={!videoUrl.trim() || createMutation.isPending}
              onClick={function() { createMutation.mutate(); }}
            >
              <Plus className="w-4 h-4 mr-2" />
              {!user ? 'Sign In to Create Watch Party' : createMutation.isPending ? 'Creating…' : 'Create Watch Party'}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!party) {
    return <div className="flex items-center justify-center h-64"><div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" /></div>;
  }

  var syncDrift = !isHost
    ? Math.round((((syncData && syncData.current_time) || 0) - ((directVideoRef && directVideoRef.current && directVideoRef.current.currentTime) || 0)) * 1000)
    : 0;

  var tabDefs = [
    { id: 'chat',        label: '💬 Chat' },
    { id: 'queue',       label: '🎵 Queue' },
    { id: 'reactions',   label: '⚡ React' },
    { id: 'battle',      label: '⚔️ Battle' },
    { id: 'leaderboard', label: '🏆 Ranks' },
    { id: 'polls',       label: '📊 Polls' },
    { id: 'collab',      label: '🎬 Collab' },
    { id: 'viewers',     label: '👥 Viewers' },
    { id: 'screen',      label: '🖥️ Screen' },
  ];
  if (isHost) { tabDefs.splice(7, 0, { id: 'analytics', label: '📈 Stats' }); }

  return (
    <div className={'flex flex-col overflow-hidden transition-all duration-300 ' + (theaterMode ? 'h-screen fixed inset-0 z-50' : 'h-[calc(100vh-120px)]')} style={{ background: '#0B0B18' }}>
      <div className="shrink-0" style={{ background: 'rgba(8,11,24,0.97)', borderBottom: '1px solid rgba(212,175,55,0.1)', backdropFilter: 'blur(12px)' }}>

        <div className="flex items-center gap-2 px-3 h-12">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <h2 className="font-black text-white truncate" style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 17, letterSpacing: '0.02em' }}>{party.title}</h2>
            <span className="shrink-0 flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full font-black uppercase"
              style={{ background: 'rgba(192,57,43,0.18)', color: '#C0392B', border: '1px solid rgba(192,57,43,0.35)', fontFamily: 'Barlow Condensed, sans-serif' }}>
              <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />LIVE
            </span>
            <span className="shrink-0 text-[11px] px-2 py-0.5 rounded-full font-black uppercase hidden sm:block"
              style={{ background: 'rgba(212,175,55,0.1)', color: '#D4AF37', border: '1px solid rgba(212,175,55,0.25)', fontFamily: 'Barlow Condensed, sans-serif' }}>
              Watch Party
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {/* Mic toggle */}
            <button
              onClick={toggleAudio}
              title={audioEnabled ? 'Mute mic (M)' : 'Unmute mic (M)'}
              className="w-8 h-8 flex items-center justify-center rounded-xl transition-all active:scale-95"
              style={{ background: audioEnabled ? 'rgba(109,191,126,0.15)' : 'rgba(192,57,43,0.15)', border: '1px solid ' + (audioEnabled ? 'rgba(109,191,126,0.35)' : 'rgba(192,57,43,0.35)') }}>
              {audioEnabled
                ? <Mic className="w-3.5 h-3.5" style={{ color: '#6DBF7E' }} />
                : <MicOff className="w-3.5 h-3.5" style={{ color: '#C0392B' }} />}
            </button>
            {/* Audio settings */}
            <button
              onClick={function() { setWpAudioSettingsOpen(function(v) { return !v; }); }}
              title="Audio settings"
              className="w-8 h-8 flex items-center justify-center rounded-xl transition-all active:scale-95"
              style={{ background: wpAudioSettingsOpen ? 'rgba(212,175,55,0.15)' : 'rgba(255,255,255,0.05)', color: wpAudioSettingsOpen ? '#D4AF37' : 'rgba(255,255,255,0.4)' }}>
              <Settings className="w-3.5 h-3.5" />
            </button>
            {document.pictureInPictureEnabled && (
              <button onClick={handlePip}
                className="w-8 h-8 flex items-center justify-center rounded-xl transition-all active:scale-95 text-sm"
                style={{ background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.4)' }}
                title="Picture in Picture">
                📺
              </button>
            )}
            <ShareButtons
              url={window.location.href}
              title={'Join my Watch Party: ' + (party && party.title)}
              className="text-white [&_button]:text-white/60"
            />
            <VideoSourcePicker
              compact
              isHost={isHost}
              isCoHost={false}
              playlist={playlist}
              onPlaylistChange={setPlaylist}
              onSelect={changeVideo}
            />
            <button onClick={function() { setTheaterMode(function(v) { return !v; }); }}
              className="w-8 h-8 flex items-center justify-center rounded-xl transition-all active:scale-95"
              style={{ background: theaterMode ? 'rgba(212,175,55,0.15)' : 'rgba(255,255,255,0.05)', color: theaterMode ? '#d4af37' : 'rgba(255,255,255,0.4)' }}
              title="Theater Mode">
              {theaterMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
            {isHost && (
              <CompositorOverlay
                layout="watchparty"
                slots={wpCompositorSlots}
                overlayConfig={wpOverlayConfig}
                userId={(user && user.id)}
                onScreenCapture={handleScreenCapture}
                isHost={isHost}
              />
            )}
            {isHost && (
              <Button size="sm" onClick={function() { endPartyMutation.mutate(); }}
                className="h-7 text-[10px] px-2">
                <LogOut className="w-3 h-3 mr-1" /> End
              </Button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 px-3 py-1.5" style={{ background: 'rgba(0,0,0,0.25)', borderTop: '1px solid rgba(255,255,255,0.04)' }}>
          <div className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-[11px] font-black text-white"
            style={{ background: 'linear-gradient(135deg, #800020, #D4AF37)' }}>
            {((user && user.full_name) || (user && user.email) || 'H').charAt(0).toUpperCase()}
          </div>
          <span className="text-[10px] text-white/50 truncate max-w-[80px]" style={{ fontFamily: 'Barlow Condensed, sans-serif' }}>
            {(user && user.full_name) || 'Host'}
          </span>
          <span className="text-white/15 mx-0.5">·</span>
          <Users className="w-3 h-3 shrink-0" style={{ color: '#d4af37' }} />
          <span className="text-[10px] font-bold shrink-0" style={{ color: '#d4af37', fontFamily: 'Barlow Condensed, sans-serif' }}>{members.length}/20</span>
          {isHost ? (
            <span className="ml-1 text-[11px] px-2 py-0.5 rounded-full font-bold uppercase shrink-0"
              style={{ background: 'rgba(212,175,55,0.1)', color: '#d4af37', border: '1px solid rgba(212,175,55,0.2)', fontFamily: 'Barlow Condensed, sans-serif' }}>
              Host
            </span>
          ) : (
            <span className="ml-1 text-[11px] px-2 py-0.5 rounded-full font-bold uppercase shrink-0"
              style={{ background: 'rgba(107,124,74,0.15)', color: '#6B7C4A', border: '1px solid rgba(107,124,74,0.25)', fontFamily: 'Barlow Condensed, sans-serif' }}>
              Synced
            </span>
          )}
          {isHost ? (
            <span className="ml-auto flex items-center gap-1 shrink-0">
              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: '#6DBF7E' }} />
              <span className="text-[11px] font-mono" style={{ color: 'rgba(109,191,126,0.6)' }}>±0ms</span>
            </span>
          ) : (
            <span className="ml-auto flex items-center gap-1 shrink-0">
              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: '#6DBF7E' }} />
              <span className="text-[11px] font-mono" style={{ color: 'rgba(109,191,126,0.6)' }}>Live Sync ±{Math.abs(syncDrift)}ms</span>
            </span>
          )}
        </div>
      </div>

      <NetworkQualityBanner quality={netQuality} rtt={netRtt} />

      {/* Audio settings drawer */}
      <AnimatePresence>
        {wpAudioSettingsOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="shrink-0 overflow-hidden"
            style={{ background: 'rgba(8,11,24,0.98)', borderBottom: '1px solid rgba(212,175,55,0.15)' }}
          >
            <div className="px-4 py-3 space-y-3">
              <p className="text-[10px] font-black uppercase tracking-widest" style={{ color: 'rgba(212,175,55,0.6)', fontFamily: 'Barlow Condensed, sans-serif' }}>Audio Settings</p>

              {/* Speaker output */}
              {speakerDevices.length > 0 && (
                <div>
                  <p className="text-[10px] font-bold uppercase mb-1" style={{ color: 'rgba(255,255,255,0.35)', fontFamily: 'Barlow Condensed, sans-serif' }}>Output Device</p>
                  <MobileSelect
                    value={prefSpeaker}
                    onChange={setPrefSpeaker}
                    label="Output Device"
                    options={[{ value: '', label: 'Default speakers' }].concat(speakerDevices.map(function(d) {
                      return { value: d.deviceId, label: d.label || ('Speaker ' + d.deviceId.slice(0, 6)) };
                    }))}
                  />
                </div>
              )}

              {/* NS / EC / AGC toggles */}
              <div className="flex items-center gap-2 flex-wrap">
                {[
                  { label: 'Noise Suppress.', val: noiseSupp, set: setNoiseSupp },
                  { label: 'Echo Cancel.', val: echoCan, set: setEchoCan },
                  { label: 'Auto Gain', val: autoGain, set: setAutoGain },
                ].map(function(item) {
                  var label = item.label;
                  var val = item.val;
                  var set = item.set;
                  return (
                    <button
                      key={label}
                      onClick={function() { set(function(v) { return !v; }); }}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase transition-all"
                      style={{
                        fontFamily: 'Barlow Condensed, sans-serif',
                        background: val ? 'rgba(109,191,126,0.15)' : 'rgba(255,255,255,0.05)',
                        border: '1px solid ' + (val ? 'rgba(109,191,126,0.4)' : 'rgba(255,255,255,0.1)'),
                        color: val ? '#6DBF7E' : 'rgba(255,255,255,0.35)',
                      }}>
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: val ? '#6DBF7E' : 'rgba(255,255,255,0.2)', display: 'inline-block', flexShrink: 0 }} />
                      {label}
                    </button>
                  );
                })}
              </div>
              {pttActive && (
                <p className="text-[10px] font-bold uppercase" style={{ color: '#D4AF37', fontFamily: 'Barlow Condensed, sans-serif' }}>● PTT Active — release Space to mute</p>
              )}
              <p className="text-[10px]" style={{ color: 'rgba(255,255,255,0.2)', fontFamily: 'Barlow Condensed, sans-serif' }}>M = toggle mic · Space (hold) = push-to-talk</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {showSyncWarn && !isHost && (
        <div className="shrink-0 flex items-center gap-2 px-3 py-2" style={{ background: 'rgba(212,175,55,0.15)', borderBottom: '1px solid rgba(212,175,55,0.3)' }}>
          <span className="text-xs font-bold" style={{ color: '#D4AF37' }}>⚠️ Sync lost — tap to resync</span>
          <button onClick={function() { if (syncData) onTimeSync(syncData); else if (party) onTimeSync(party); setShowSyncWarn(false); }}
            className="ml-auto px-3 py-1 rounded-lg text-[10px] font-bold"
            style={{ background: 'rgba(212,175,55,0.25)', color: '#D4AF37', border: '1px solid rgba(212,175,55,0.4)' }}>
            Resync
          </button>
        </div>
      )}

      <div className="shrink-0 relative bg-black group" data-video-container style={{ aspectRatio: '16/9', width: '100%' }}>
        {party.video_type === 'youtube' ? (
          <YouTubeEmbed
            videoId={getYouTubeId(party.video_url)}
            isHost={isHost}
            syncData={isHost ? null : (syncData || party)}
            onStateChange={pushState}
          />
        ) : (
          <DirectPlayer
            url={party.video_url}
            isHost={isHost}
            syncData={isHost ? null : (syncData || party)}
            onStateChange={pushState}
          />
        )}
        <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none group-hover:pointer-events-auto">
          <VideoPlayerControls
            playerRef={directVideoRef}
            playerType={party.video_type === 'youtube' ? 'youtube' : 'direct'}
            isHost={isHost}
            isCoHost={false}
            onPlay={function() { pushState({ playing: true, currentTime: 0 }); }}
            onPause={function() { pushState({ playing: false, currentTime: 0 }); }}
            syncStatus={!isHost ? 'synced' : null}
          />
        </div>
        {!isHost && (
          <div className="absolute top-2 right-2 text-white text-[11px] px-1.5 py-0.5 rounded flex items-center gap-1"
            style={{ background: 'rgba(0,0,0,0.7)', border: '1px solid rgba(107,124,74,0.3)' }}>
            <div className="w-1.5 h-1.5 rounded-full bg-[#6DBF7E] animate-pulse" />
            Live Sync
          </div>
        )}
      </div>

      <MobileParticipantStrip members={members} hostId={party.host_id} speakingIds={speakingSet} remoteStreams={remoteStreams} peerUserIds={peerUserIds} onSpotlight={function(m) { setSpotlightMember(function(prev) { return (prev && prev.user_id) === m.user_id ? null : m; }); }} />

      <ViewerRail members={members} hostId={party.host_id} />

      <div className="shrink-0 px-3 py-1.5">
        <PartyHypeMeter partyId={partyId} memberCount={members.length} onHypeChange={setHypeLevel} />
      </div>

      <div className="shrink-0 relative">
        <PartyReactionsOverlay
          partyId={partyId}
          currentUser={user}
          currentTime={(syncData && syncData.current_time) || (party && party.current_time) || 0}
        />
        <ReactionOverlay partyId={partyId} currentUser={user} />
      </div>

      <LiveEmoticonStorm partyId={partyId} currentUser={user} />

      {/* Floating chat overlay on video */}
      {partyId && <ChatOverlay roomId={partyId} />}

      {/* ── AI Floating Button ── */}
      <motion.button
        whileTap={{ scale: 0.9 }}
        onClick={function() { setAiPanelOpen(function(v) { return !v; }); }}
        style={{
          position: 'fixed', bottom: 80, right: 16, zIndex: 200,
          width: 44, height: 44, borderRadius: '50%',
          background: 'linear-gradient(135deg, #800020, #D4AF37)',
          border: 'none', cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 18,
          boxShadow: '0 4px 20px rgba(0,0,0,0.5), 0 0 16px rgba(212,175,55,0.2)',
        }}
        title="AI Controls"
      >
        🤖
      </motion.button>

      {/* ── AI Drawer ── */}
      <AnimatePresence>
        {aiPanelOpen && (
          <motion.div
            initial={{ opacity: 0, y: '100%' }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: '100%' }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            style={{
              position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 300,
              background: 'rgba(8,11,24,0.98)', borderTop: '1px solid rgba(212,175,55,0.2)',
              borderRadius: '16px 16px 0 0',
              padding: '16px 20px 32px',
              maxHeight: '80vh', overflowY: 'auto', overscrollBehavior: 'contain',
              backdropFilter: 'blur(20px)',
            }}
          >
            {/* Drawer header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 16, fontWeight: 900, color: '#D4AF37', letterSpacing: '0.04em' }}>
                🤖 AI Controls
              </span>
              <button
                onClick={function() { setAiPanelOpen(false); }}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.4)', padding: 4 }}
              >
                <XIcon size={18} />
              </button>
            </div>

            {/* ARIA Section */}
            <div style={{
              borderRadius: 12, padding: '14px 16px', marginBottom: 12,
              background: 'rgba(212,175,55,0.06)', border: '1px solid rgba(212,175,55,0.15)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 14, fontWeight: 800, color: '#fff' }}>
                  🤖 ARIA Co-host
                </span>
                <button
                  onClick={function() { setWpAriaOn(function(v) { return !v; }); }}
                  style={{
                    width: 40, height: 22, borderRadius: 11, border: 'none', cursor: 'pointer',
                    background: wpAriaOn ? '#D4AF37' : 'rgba(255,255,255,0.12)',
                    position: 'relative', transition: 'background 0.2s', flexShrink: 0,
                  }}
                >
                  <motion.div
                    animate={{ x: wpAriaOn ? 18 : 2 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                    style={{ position: 'absolute', top: 2, width: 18, height: 18, borderRadius: 9, background: '#fff' }}
                  />
                </button>
              </div>
              {wpAriaOn && (
                <>
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    disabled={wpAriaLoading}
                    onClick={generateWpAriaWelcome}
                    style={{
                      fontFamily: 'Barlow Condensed, sans-serif', width: '100%', padding: '8px 0',
                      borderRadius: 8, border: '1px solid rgba(212,175,55,0.3)',
                      background: wpAriaLoading ? 'rgba(212,175,55,0.06)' : 'rgba(212,175,55,0.12)',
                      color: '#D4AF37', fontSize: 12, fontWeight: 800, letterSpacing: '0.06em',
                      textTransform: 'uppercase', cursor: wpAriaLoading ? 'not-allowed' : 'pointer',
                      marginBottom: wpAriaMessage ? 8 : 0, opacity: wpAriaLoading ? 0.7 : 1,
                    }}
                  >
                    {wpAriaLoading ? '⏳ Generating…' : '✨ Generate Welcome'}
                  </motion.button>
                  {wpAriaMessage && (
                    <div style={{
                      padding: '10px 12px', borderRadius: 8,
                      background: 'rgba(212,175,55,0.08)', border: '1px solid rgba(212,175,55,0.2)',
                    }}>
                      <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: '#fff', margin: 0, lineHeight: 1.5 }}>
                        💬 {wpAriaMessage}
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Guardian Section */}
            <div style={{
              borderRadius: 12, padding: '14px 16px', marginBottom: 12,
              background: 'rgba(192,57,43,0.05)', border: '1px solid rgba(192,57,43,0.15)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 14, fontWeight: 800, color: '#fff' }}>
                  🛡️ Guardian
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{
                    fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, fontWeight: 800,
                    padding: '2px 8px', borderRadius: 999, letterSpacing: '0.08em',
                    background: wpGuardianOn ? 'rgba(109,191,126,0.15)' : 'rgba(255,255,255,0.08)',
                    border: '1px solid ' + (wpGuardianOn ? 'rgba(109,191,126,0.4)' : 'rgba(255,255,255,0.1)'),
                    color: wpGuardianOn ? '#6DBF7E' : 'rgba(255,255,255,0.3)',
                    textTransform: 'uppercase',
                  }}>
                    {wpGuardianOn ? 'Active' : 'Off'}
                  </span>
                  <button
                    onClick={function() { setWpGuardianOn(function(v) { return !v; }); }}
                    style={{
                      width: 40, height: 22, borderRadius: 11, border: 'none', cursor: 'pointer',
                      background: wpGuardianOn ? '#6DBF7E' : 'rgba(255,255,255,0.12)',
                      position: 'relative', transition: 'background 0.2s', flexShrink: 0,
                    }}
                  >
                    <motion.div
                      animate={{ x: wpGuardianOn ? 18 : 2 }}
                      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                      style={{ position: 'absolute', top: 2, width: 18, height: 18, borderRadius: 9, background: '#fff' }}
                    />
                  </button>
                </div>
              </div>
            </div>

            {/* AI Music Section */}
            <div style={{
              borderRadius: 12, padding: '14px 16px',
              background: 'rgba(212,175,55,0.05)', border: '1px solid rgba(212,175,55,0.15)',
            }}>
              <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 14, fontWeight: 800, color: '#fff', display: 'block', marginBottom: 10 }}>
                🎵 AI Music
              </span>
              {wpDjTrack ? (
                <div style={{
                  padding: '8px 12px', borderRadius: 8, marginBottom: 10,
                  background: 'rgba(212,175,55,0.08)', border: '1px solid rgba(212,175,55,0.2)',
                }}>
                  <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 12, color: '#D4AF37', fontWeight: 700, margin: 0 }}>
                    Now Playing: {wpDjTrack.emoji && (wpDjTrack.emoji + ' ')}{wpDjTrack.title}
                  </p>
                </div>
              ) : (
                <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 12, color: 'rgba(255,255,255,0.35)', marginBottom: 10 }}>
                  No track active
                </p>
              )}
              <Link to={createPageUrl('AIMusic')} style={{ textDecoration: 'none' }} onClick={function() { setAiPanelOpen(false); }}>
                <div style={{
                  fontFamily: 'Barlow Condensed, sans-serif', padding: '8px 0', borderRadius: 8,
                  textAlign: 'center', background: 'rgba(212,175,55,0.1)', border: '1px solid rgba(212,175,55,0.25)',
                  color: '#D4AF37', fontSize: 12, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase',
                  cursor: 'pointer',
                }}>
                  Open Music Studio →
                </div>
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">

        <div className={'shrink-0 overflow-hidden ' + (theaterMode ? 'hidden md:block md:w-[160px] relative' : 'hidden md:block')}
          style={{
            width: theaterMode ? undefined : '220px',
            borderRight: '1px solid rgba(255,255,255,0.06)',
            position: theaterMode ? 'absolute' : undefined,
            right: theaterMode ? 0 : undefined,
            top: theaterMode ? 0 : undefined,
            bottom: theaterMode ? 0 : undefined,
            zIndex: theaterMode ? 10 : undefined,
            background: theaterMode ? 'rgba(8,11,24,0.95)' : undefined,
          }}>
          <AnimatePresence>
            {activeBattle && <PKLiveScoreboard battle={activeBattle} />}
          </AnimatePresence>
          <PanelGrid
            members={members}
            currentUser={user}
            hostId={party.host_id}
            maxSlots={20}
            isHost={isHost}
            onInvite={copyInvite}
            localStream={localStream}
            remoteStreams={remoteStreams}
            peerUserIds={peerUserIds}
            peerQuality={peerQuality}
          />
        </div>

        <div className="flex-1 flex flex-col overflow-hidden" style={{ background: '#080B18' }}>
          <div className="flex shrink-0 border-b" style={{ borderColor: 'rgba(255,255,255,0.06)', background: '#0B0B18' }}>
            {tabDefs.map(function(tab) {
              return (
                <button key={tab.id} onClick={function() { setActivePanel(tab.id); }}
                  className="flex-1 py-2 text-[11px] font-black uppercase transition-all"
                  style={{
                    fontFamily: 'Barlow Condensed, sans-serif',
                    letterSpacing: '0.06em',
                    color: activePanel === tab.id ? '#d4af37' : 'rgba(255,255,255,0.3)',
                    background: activePanel === tab.id ? 'rgba(212,175,55,0.07)' : 'transparent',
                    borderBottom: activePanel === tab.id ? '2px solid #d4af37' : '2px solid transparent',
                  }}>
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-2" style={{ overscrollBehavior: "contain" }}>
            {activePanel === 'chat' && (
              <>
                <div className="flex items-center justify-between px-1 pt-1">
                  <span className="text-[11px] font-black uppercase" style={{ color: 'rgba(255,255,255,0.3)', fontFamily: 'Barlow Condensed, sans-serif' }}>Live Chat</span>
                  <AISummaryButton members={members} elapsed={elapsed} partyId={partyId} />
                </div>
                {isHost && (
                  <HostControls isHost={isHost} party={party} onUpdate={function(updates) { if ((party && party.id)) fetch(API_BASE + '/streams/' + encodeURIComponent(party.id), { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify(updates) }).catch(function() {}); }} />
                )}
                <AggregatedChat roomId={party.room_id || partyId} currentUser={user} isHost={isHost} />
                {(party && party.host_id) && (
                  <SuperChatBar roomId={partyId} currentUser={user} recipientId={party.host_id} recipientName={party.host_name || ''} />
                )}
                {(party && party.host_id) && partyId && (
                  <MerchStrip roomId={partyId} currentUser={user} hostId={party.host_id} />
                )}
                {members.length < 10 && (
                  <InviteCard partyUrl={window.location.href} />
                )}
              </>
            )}
            {activePanel === 'queue' && (
              <VideoQueuePanel
                partyId={partyId}
                party={party}
                isHost={isHost}
                currentUser={user}
                onPlayVideo={function(url) {
                  if (isHost && (party && party.id)) {
                    changeVideo(url);
                  }
                }}
              />
            )}
            {activePanel === 'reactions' && (
              <ReactionsPanel partyId={partyId} />
            )}
            {activePanel === 'polls' && (
              <WatchPartyPoll
                partyId={partyId}
                roomId={party.room_id}
                currentUser={user}
                isHost={isHost}
                onPollLaunched={function() { setPollCount(function(c) { return c + 1; }); }}
              />
            )}
            {activePanel === 'analytics' && (
              <div className="space-y-3">
                {partyId && <StreamGoals roomId={partyId} isHost={isHost} creatorId={(party && party.host_id) || (user && user.id)} />}
                {partyId && isHost && <LiveAudiencePulse roomId={partyId} isHost={isHost} viewerCount={members.length} />}
                {partyId && isHost && <AICopilotSidebar roomId={partyId} isHost={isHost} viewerCount={members.length} />}
                {partyId && isHost && (user && user.id) && (party && party.host_id) && (
                  <PointsEarnWidget userId={user.id} creatorId={party.host_id} roomId={partyId} isHost={isHost} />
                )}
                <WatchPartyAnalytics
                  party={party}
                  members={members}
                  pollCount={pollCount}
                  reactionCount={reactionCount}
                />
                <PartyAnalyticsDashboard
                  partyId={partyId}
                  isHost={isHost}
                />
              </div>
            )}
            {activePanel === 'viewers' && (
              <PanelGrid
                members={members}
                currentUser={user}
                hostId={party.host_id}
                maxSlots={20}
                isHost={isHost}
                onInvite={copyInvite}
                localStream={localStream}
                remoteStreams={remoteStreams}
                peerUserIds={peerUserIds}
                peerQuality={peerQuality}
              />
            )}
            {activePanel === 'collab' && (
              <div className="space-y-3 p-2">
                <CollabPlaylist isHost={isHost} currentUser={user} onPlayVideo={function(url) { setVideoUrl(url); }} />
              </div>
            )}
            {activePanel === 'battle' && (
              <div className="space-y-2">
                <PKBattleHostControls partyId={partyId} hostUser={user} hostName={(user && user.full_name) || (user && user.email)} isHost={isHost} />
                <BattleTiers partyId={partyId} currentUser={user} members={members} hostId={party.host_id} />
              </div>
            )}
            {activePanel === 'leaderboard' && (
              <SocialLeaderboard members={members} />
            )}
            {activePanel === 'discover' && (
              <div className="space-y-3 p-2">
                <YouTubeDiscovery />
              </div>
            )}
            {activePanel === 'player' && partyId && (
              <div className="space-y-3 p-2">
                <WatchPartyPlayer roomId={partyId} isHost={isHost} />
              </div>
            )}
            {activePanel === 'screen' && (
              <WatchPartyTab
                roomId={partyId}
                user={user}
                party={party}
                members={members}
                remoteStreams={remoteStreams}
                onSyncEvent={function(type, payload) {
                  if (isHost && (party && party.id)) {
                    pushState({ playing: type === 'play', currentTime: (payload && payload.time) || 0 });
                  }
                }}
                syncEvent={party ? { type: party.playback_state === 'playing' ? 'play' : 'pause', payload: { time: party.current_time }, ts: party.updated_at_ms } : null}
              />
            )}
          </div>
        </div>
      </div>

      <div style={{ padding: '0 16px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <GiftTray roomId={partyId} currentUser={user} recipientId={(party && party.host_id)} />
        {partyId && <GiftAnimation roomId={partyId} />}
        <ViewerControlsPanel roomId={partyId} currentUser={user} isHost={isHost} />
        <LivePollOverlay roomId={partyId} isHost={isHost} currentUser={user} />
        <UnifiedChat roomId={partyId} currentUser={user} isHost={isHost} />
        {!isHost && (party && party.host_id) && <TipNowModal roomId={partyId} recipientId={party.host_id} isOpen={showTippingModal} onClose={function() { setShowTippingModal(false); }} />}
        <OnlineUsersGrid roomId={partyId} remoteStreams={remoteStreams} peerUserIds={peerUserIds} localStream={localStream} currentUser={user} compact maxVisible={10} />
        <ContentRecommendations />
        <CollaborationMatcher />
        <SwanAIRecommendations roomId={partyId} currentLayout="default" viewerCount={0} />
        <MilestoneAlerts userId={(user && user.id)} roomId={partyId} />
        {partyId && <SuperChatRail roomId={partyId} currentUser={user} />}
        {isHost && partyId && <PollLaunchBar roomId={partyId} hostId={(user && user.id)} activePoll={activePoll} />}
        {isHost && (user && user.id) && <FanoutEnginePanel members={members} isHost={isHost} roomId={partyId} />}
        <ShareToSocial content={{ url: window.location.href, title: (party && party.title) ? ('Watching "' + party.title + '" on SeeWhy LIVE!') : 'Join my watch party on SeeWhy LIVE!' }} />
        {partyId && (party && party.host_id) && !isHost && (
          <LoveTap roomId={partyId} user={user} creatorId={party.host_id} creatorName={party.host_name || 'Host'} />
        )}
        {partyId && (party && party.host_id) && !isHost && (
          <TipWidget roomId={partyId} recipient={{ id: party.host_id, name: party.host_name || 'Host' }} currentUser={user} />
        )}
      </div>

      <KeyboardShortcutsHelp shortcuts={[
        { key: 'M',     label: 'Toggle microphone' },
        { key: 'Space', label: 'Push-to-talk (hold when muted)' },
        { key: '?',     label: 'Show keyboard shortcuts' },
      ]} />
      <BrandChyron />


      {/* Spotlight overlay — double-tap any octagon in the participant strip */}
      <AnimatePresence>
        {spotlightMember && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={function() { setSpotlightMember(null); }}
            style={{
              position: 'fixed', inset: 0, zIndex: 600,
              background: 'rgba(0,0,0,0.92)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 16,
            }}
          >
            <OctVideoCell
              member={spotlightMember}
              isHost={spotlightMember.user_id === (party && party.host_id)}
              isSpeaking={speakingSet.has(spotlightMember.user_id)}
              stream={(function() {
                if (peerUserIds && remoteStreams) {
                  for (var [peerId, uid] of peerUserIds) {
                    if (uid === spotlightMember.user_id) return remoteStreams.get(peerId) || null;
                  }
                }
                return spotlightMember.user_id === (user && user.id) ? localStream : null;
              })()}
              size={160}
            />
            <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 22, fontWeight: 900, color: '#D4AF37', letterSpacing: '0.05em', margin: 0 }}>
              {spotlightMember.user_name}
            </p>
            {speakingSet.has(spotlightMember.user_id) && (
              <motion.span
                animate={{ opacity: [0.6, 1, 0.6] }}
                transition={{ duration: 1.0, repeat: Infinity }}
                style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, letterSpacing: '0.14em', color: '#D4AF37', textTransform: 'uppercase' }}
              >
                ● Speaking
              </motion.span>
            )}
            <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 12, color: 'rgba(255,255,255,0.3)', margin: 0 }}>Tap anywhere to close</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
