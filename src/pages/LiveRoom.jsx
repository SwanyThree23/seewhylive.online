import React, { useState, useRef, useEffect } from 'react';
import { toast } from 'sonner';
import { MobileSelect } from '@/components/ui/MobileSelect';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Mic, MicOff, MessageCircle, Heart, Hand, Crown,
  ChevronLeft, MoreHorizontal, Share2, Minus, Radio,
  Users, LayoutGrid, Send, X, Settings, Volume2,
} from 'lucide-react';
import { useCameraDevices } from '../hooks/useCameraDevices';
import { useQuery } from '@tanstack/react-query';
import { useLocalMedia } from '../hooks/useLocalMedia';
import { useWebRTCPeers } from '../hooks/useWebRTCPeers';
import { useRemoteSpeakingMap } from '../hooks/useRemoteSpeakingMap';
import { useConnectionQuality } from '../hooks/useConnectionQuality';
import { useAutoSpeakGate } from '../hooks/useAutoSpeakGate';
import { useVODRecording } from '../hooks/useVODRecording';
import { useSubscriptionCount } from '../hooks/useSubscriptionCount';
import { useHighlightDetector } from '../hooks/useHighlightDetector';
import { useVoiceAgentRuntime } from '../hooks/useVoiceAgentRuntime';
import TipWidget from '../components/live/TipWidget';
import ShareModal from '../components/live/ShareModal';
import KeyboardShortcutsHelp from '../components/live/KeyboardShortcutsHelp';
import NetworkQualityBanner from '../components/live/NetworkQualityBanner';
import DirectPayments from '../components/live/DirectPayments';
import LoveHearts from '../components/live/LoveHearts';
import LoveTap from '../components/live/LoveTap';
import GiftShop from '../components/live/GiftShop';
import GiftAnimation from '../components/live/GiftAnimation';
import { Gift } from 'lucide-react';
import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import AlertConfig from '../components/live/AlertConfig';
import ShopDashboard from '../components/merch/ShopDashboard';
import ZEGOGuestApprovalPanel from '../components/zego/ZEGOGuestApprovalPanel';
import ZEGOStreamHealthCard from '../components/zego/ZEGOStreamHealthCard';
import ZEGOConfigPanel from '../components/zego/ZEGOConfigPanel';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';

import ClipCreator from '../components/live/ClipCreator';
import RealtimeLeaderboard from '../components/live/RealtimeLeaderboard';
import LiveTranscription from '../components/live/LiveTranscription';
import ViewerControlsPanel from '../components/live/ViewerControlsPanel';
import VirtualCurrencyTips from '../components/live/VirtualCurrencyTips';
import StreamHighlightCapture from '../components/live/StreamHighlightCapture';
import GoldenWall from '../components/live/GoldenWall';
import QuickPollLauncher from '../components/live/QuickPollLauncher';
import GiftTray from '../components/live/GiftTray';
import ModerationToast, { useModerationToasts } from '../components/shared/ModerationToast';
import RoomBrandingEditor from '../components/live/RoomBrandingEditor';
import SwanDirectorPanel, { SwanDirectorHUD } from '../components/live/SwanDirectorPanel';
import HostAlertCenter from '../components/live/HostAlertCenter';
import AICopilotSidebar from '../components/live/AICopilotSidebar';
import EnhancedPollingSystem from '../components/live/EnhancedPollingSystem';
import SuperChatBar from '../components/live/SuperChatBar';
import StreamGoals from '../components/live/StreamGoals';
import ViewerCount from '../components/live/ViewerCount';
import LiveViewersPanel from '../components/live/LiveViewersPanel';
import { useHostControls } from '../hooks/useHostControls';
import StreamMetricsBar from '../components/live/StreamMetricsBar';
import LiveAudiencePulse from '../components/live/LiveAudiencePulse';
import StreamAnalyticsDashboard from '../components/live/StreamAnalyticsDashboard';
import AIStreamSummary from '../components/live/AIStreamSummary';
import ChatModeration from '../components/live/ChatModeration';
import BrandChyron from '../components/live/BrandChyron';
import { WhisperPanel } from '../components/live/DMWhisperPanel';
import LowerThirdsBanner from '../components/live/LowerThirdsBanner';
import SceneSwitcher from '../components/live/SceneSwitcher';
import NotificationHub from '../components/live/NotificationHub';
import SoundboardWidget from '../components/live/SoundboardWidget';
import RaidPanelButton from '../components/live/RaidPanel';
import BroadcastAnalyticsDashboard from '../components/streaming/BroadcastAnalyticsDashboard';
import AutomatedHighlightReels from '../components/streaming/AutomatedHighlightReels';
import PerformanceDashboard from '../components/streaming/PerformanceDashboard';
import StreamHealthDashboard from '../components/streaming/StreamHealthDashboard';
import QuickTip from '../components/rooms/QuickTip';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import AnimatedGiftShop from '../components/monetization/AnimatedGiftShop';
import VirtualGoodsStore from '../components/monetization/VirtualGoodsStore';
import SoundAlertsManager from '../components/monetization/SoundAlertsManager';
import ShareToSocial from '../components/social/ShareToSocial';
import VideoShortRecorder from '../components/vod/VideoShortRecorder';
import RecordingManager from '../components/content/RecordingManager';
import OBSBridge from '../components/obs/OBSBridge';
import ZEGOMobileAppBanner from '../components/zego/ZEGOMobileAppBanner';
import AutomatedClipGenerator from '../components/streaming/AutomatedClipGenerator';
import InteractivePollWidget from '../components/streaming/InteractivePollWidget';
import StreamMetadataEditor from '../components/streaming/StreamMetadataEditor';
import GreenroomQueue from '../components/streaming/GreenroomQueue';
import StreamingPresets from '../components/streaming/StreamingPresets';
import EmbedPlayer from '../components/streaming/EmbedPlayer';
import LiveTranslationWidget from '../components/streaming/LiveTranslationWidget';
import PointsEarnWidget from '../components/loyalty/PointsEarnWidget';
import RedemptionQueue from '../components/loyalty/RedemptionQueue';
import RewardShop from '../components/loyalty/RewardShop';
import ViewerLoyaltyCard from '../components/loyalty/ViewerLoyaltyCard';
import PKBattleInterface from '../components/pk/PKBattleInterface';
import CoStreamPanel from '../components/collaboration/CoStreamPanel';
import CollaborativeWhiteboard from '../components/collaboration/CollaborativeWhiteboard';
import TipAlert from '../components/monetization/TipAlert';
import TippingModal from '../components/monetization/TippingModal';
import LiveAuctionWidget from '../components/monetization/LiveAuctionWidget';
import { MerchStrip as MerchWidget } from '../components/merch/MerchWidget';
import NotificationBell from '../components/shared/NotificationBell';
import FollowButton from '../components/shared/FollowButton';
import StreamerGoalsWidget from '../components/monetization/StreamerGoalsWidget';
import PayPerViewManager from '../components/monetization/PayPerViewManager';
import MonetizationDashboard from '../components/monetization/MonetizationDashboard';
import GiftShopTray from '../components/live/GiftShopTray';
import { GiftLeaderboard } from '../components/live/GiftSystem';
import SubscriptionManager from '../components/monetization/SubscriptionManager';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import ContentRecommendations from '../components/social/ContentRecommendations';
import CreatorBridge from '../components/social/CreatorBridge';
import BattleMode from '../components/streaming/BattleMode';
import BitratePresets from '../components/streaming/BitratePresets';
import GuestRTMPPanel from '../components/streaming/GuestRTMPPanel';
import GuestStreamMonitor from '../components/streaming/GuestStreamMonitor';
import TranscriptionPanel from '../components/streaming/TranscriptionPanel';
import AuraEmotionDisplay from '../components/live/AuraEmotionDisplay';
import BattleScoreboard from '../components/live/BattleScoreboard';
import EnhancedStreamChat from '../components/live/EnhancedStreamChat';
import GlobalChatWidget from '../components/live/GlobalChatWidget';
import GuestConnector from '../components/live/GuestConnector';
import InteractivePollingSystem from '../components/live/InteractivePollingSystem';
import LeaderboardPanel from '../components/live/LeaderboardPanel';
import MobileStreamControls from '../components/live/MobileStreamControls';
import PointsNotification from '../components/live/PointsNotification';
import EngagementBadgesDisplay from '../components/live/EngagementBadgesDisplay';
import ChatOverlay from '../components/live/ChatOverlay';
import PKBattleSoundboard from '../components/live/PKBattleSoundboard';
import PKBattleModal from '../components/live/PKBattleModal';
import PanelMusicPlayer from '../components/live/PanelMusicPlayer';
import PollLaunchBar from '../components/live/PollLaunchBar';
import PreStreamCountdown from '../components/live/PreStreamCountdown';
import PrivatePanel from '../components/live/PrivatePanel';
import StreamChatbot from '../components/live/StreamChatbot';
import StreamEventBus from '../components/live/StreamEventBus';
import TippingOverlay from '../components/live/TippingOverlay';
import UnifiedChat from '../components/live/UnifiedChat';
import AIPersonaCustomizer from '../components/live/AIPersonaCustomizer';
import AudioMixer from '../components/live/AudioMixer';
import EnhancedAudioMixer from '../components/live/EnhancedAudioMixer';
import ScreenSharePanel from '../components/live/ScreenSharePanel';
import PayPerViewGate from '../components/live/PayPerViewGate';
import PaywallGate from '../components/live/PaywallGate';
import SubscriptionGate from '../components/live/SubscriptionGate';
import ModerationAppealPanel from '../components/live/ModerationAppealPanel';
import GuestDestinationsPanel from '../components/live/GuestDestinationsPanel';
import CoStreamStudio from '../components/costream/CoStreamStudio';
import GuestStreamingPermissions from '../components/live/GuestStreamingPermissions';
import MultiStreamConfig from '../components/live/MultiStreamConfig';
import VdoNinjaGuestLink from '../components/live/VdoNinjaGuestLink';
import WebRTCSetupBanner from '../components/live/WebRTCSetupBanner';
import CameraDeviceSelector from '../components/live/CameraDeviceSelector';
import WebhookHooks from '../components/live/WebhookHooks';
import CreatorTierManager from '../components/subscriptions/CreatorTierManager';
import TierBadge from '../components/subscriptions/TierBadge';
import LoyaltyBadge from '../components/rooms/LoyaltyBadge';
import GuestGrid from '../components/live/GuestGrid';
import GuestInviteGenerator from '../components/live/GuestInviteGenerator';
import EnhancedRoomControls from '../components/live/EnhancedRoomControls';
import CollabPlaylist from '../components/watchparty/CollabPlaylist';
import YouTubeDiscovery from '../components/youtube/YouTubeDiscovery';
import ActivitySidebar from '../components/shared/ActivitySidebar';
import GlobalSearch from '../components/shared/GlobalSearch';
import AudioPanel from '../components/live/AudioPanel';
import EvmuxWebSource from '../components/live/EvmuxWebSource';
import LivePollOverlay from '../components/live/LivePollOverlay';
import StripeConnectButton from '../components/monetization/StripeConnectButton';
import StripeSubscribeButton from '../components/monetization/StripeSubscribeButton';
import SubscriptionTiers from '../components/monetization/SubscriptionTiers';
import WatchPartyAnalytics from '../components/watchparty/WatchPartyAnalytics';
import ZEGOGuestJoin from '../components/zego/ZEGOGuestJoin';
import PaymentMethodSelector from '../components/monetization/PaymentMethodSelector';
import LocalVideoTile from '../components/live/LocalVideoTile';
import OctagonalVideoWindow from '../components/live/OctagonalVideoWindow';
import PipCameraTile from '../components/live/PipCameraTile';
import PreJoinSettingsModal from '../components/live/PreJoinSettingsModal';
import LiveCaptionOverlay from '../components/live/LiveCaptionOverlay';
import SwanyBotEnhanced from '../components/guide/SwanyBotEnhanced';
import GuestCoStreamDashboard from '../components/live/GuestCoStreamDashboard';
import TipGoalBar from '../components/monetization/TipGoalBar';
import TopTippers from '../components/monetization/TopTippers';
import * as panelService from '../services/panelService';
import WebRTCConfigModal from '../components/live/WebRTCConfigModal';
import BreakoutRoomsModal from '../components/live/BreakoutRoomsModal';
import AIModeration from '../components/live/AIModeration';
import GreenRoomModal from '../components/live/GreenRoomModal';
import CoStreamHub from '../components/live/CoStreamHub';
import AuraPanelDrawer from '../components/live/AuraPanelDrawer';
import AuraPanel from '../components/live/AuraPanel';
import ClipMarker from '../components/live/ClipMarker';
import ClipCreatorSheet from '../components/live/ClipCreatorSheet';
import OverlayThemeBuilder from '../components/live/OverlayThemeBuilder';
import LiveGoalWidget from '../components/live/LiveGoalWidget';
import SuperChatRail from '../components/live/SuperChatRail';
import GuestQueue from '../components/live/GuestQueue';
import AggregatedChat from '../components/live/AggregatedChat';
import PartyHypeMeter from '../components/watchparty/PartyHypeMeter';
import PKBattle from '../components/live/PKBattle';
import RoomEntryGate from '../components/RoomEntryGate';
import RoomReactionOverlay from '../components/live/RoomReactionOverlay';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

// ── Brand tokens ──────────────────────────────────────────────────────────────
var GOLD    = '#D4AF37';
var CRIMSON = '#800020';
var PINK    = '#C0392B';
var BG      = '#080B18';
var BG2     = '#0d0618';
var BG3     = '#110822';
var OCT     = 'polygon(25% 0%, 75% 0%, 100% 25%, 100% 75%, 75% 100%, 25% 100%, 0% 75%, 0% 25%)';
var PALETTE = ['#8B6F47','#6B7C4A','#CC7755','#4A6B7C','#7C4A6B','#5C6BC0','#4A8A7A','#EF6C00'];

function avatarColor(name) {
  return PALETTE[((name && name.charCodeAt(0)) || 0) % PALETTE.length];
}

// ── Demo data (replaced by real WebRTC when roomId is available) ──────────────
var DEMO_STAGE = [];
var DEMO_AUDIENCE = [];
var DEMO_CHAT = [];

// ── Octagonal stage tile (speaker) ───────────────────────────────────────────
function StageTile({ p, size = 96, stream, isLocal = false, onClick }) {
  var videoRef = useRef(null);
  useEffect(function() { if (videoRef.current && stream) videoRef.current.srcObject = stream; }, [stream]);

  var isHost   = p.role === 'host';
  var isCohost = p.role === 'co-host';
  var border   = p.speaking ? GOLD
    : isHost                  ? 'rgba(212,175,55,0.45)'
    :                           'rgba(255,255,255,0.12)';

  return (
    <div className="flex flex-col items-center gap-1.5 cursor-pointer" onClick={onClick}>
      <div className="relative" style={{ width: size, height: size }}>

        {/* Speaking pulse ring */}
        {p.speaking && (
          <motion.div className="absolute inset-0"
            style={{ clipPath: OCT, background: GOLD, opacity: 0.18 }}
            animate={{ opacity: [0.18, 0.44, 0.18], scale: [1, 1.06, 1] }}
            transition={{ duration: 1.3, repeat: Infinity, ease: 'easeInOut' }}
          />
        )}

        {/* Gold / white octagonal border */}
        <div className="absolute inset-0"
          style={{ clipPath: OCT, background: border, filter: p.speaking ? 'blur(1.5px)' : 'none', transition: 'background 0.4s' }} />

        {/* Dark content shell */}
        <div className="absolute inset-[2.5px] overflow-hidden flex items-center justify-center"
          style={{ clipPath: OCT, background: 'linear-gradient(145deg, ' + CRIMSON + '99, ' + BG2 + ')' }}>

          {stream ? (
            <video ref={videoRef} autoPlay playsInline muted={isLocal}
              className={'absolute inset-0 w-full h-full object-cover' + (isLocal ? ' scale-x-[-1]' : '')} />
          ) : (
            <div className="w-12 h-12 rounded-full flex items-center justify-center text-lg font-black border-2 shrink-0"
              style={{ background: avatarColor(p.name) + '55', borderColor: avatarColor(p.name), color: '#fff' }}>
              {p.name.replace(/\s+\S*$/, '').charAt(0).toUpperCase()}
            </div>
          )}

          {/* Speaking waveform bars */}
          {p.speaking && !p.muted && (
            <div className="absolute bottom-2 left-0 right-0 flex justify-center items-end gap-[2px]">
              {[3,6,4,7,3,5,4].map(function(h, i) {
                return (
                  <motion.div key={i} className="w-[2px] rounded-full"
                    style={{ background: GOLD, height: h }}
                    animate={{ height: [h, h * 2.8, h] }}
                    transition={{ duration: 0.38, repeat: Infinity, delay: i * 0.07 }} />
                );
              })}
            </div>
          )}
        </div>

        {/* Muted badge */}
        {p.muted && (
          <div className="absolute -bottom-0.5 -right-0.5 w-[18px] h-[18px] rounded-full flex items-center justify-center"
            style={{ background: '#C0392B', border: '2px solid ' + BG }}>
            <MicOff className="w-2 h-2 text-white" />
          </div>
        )}

        {/* Crown */}
        {(isHost || isCohost) && (
          <div className="absolute -top-1 left-0 right-0 flex justify-center">
            <Crown className="w-3 h-3 drop-shadow" style={{ color: GOLD }} />
          </div>
        )}
      </div>

      {/* Name + role label */}
      <div className="text-center" style={{ maxWidth: size + 8 }}>
        <p className="text-[11px] font-bold text-white leading-none truncate">{p.name}</p>
        {(isHost || isCohost) && (
          <p className="text-[11px] mt-0.5 font-semibold" style={{ color: GOLD + 'BB' }}>
            {isHost ? 'Host' : 'Co-host'}
          </p>
        )}
      </div>
    </div>
  );
}

// ── Small octagonal audience tile ─────────────────────────────────────────────
function AudienceTile({ p }) {
  var color = avatarColor(p.name);
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative" style={{ width: 48, height: 48 }}>
        <div className="absolute inset-0"
          style={{ clipPath: OCT, background: 'rgba(255,255,255,0.07)' }} />
        <div className="absolute inset-[2px] overflow-hidden flex items-center justify-center"
          style={{ clipPath: OCT, background: 'linear-gradient(135deg, #1A0F0A, ' + BG2 + ')' }}>
          <span className="text-xs font-black" style={{ color }}>
            {p.name.charAt(0).toUpperCase()}
          </span>
        </div>
      </div>
      <p className="text-[11px] text-white/35 truncate leading-none" style={{ maxWidth: 48 }}>
        {p.name.split(' ')[0]}
      </p>
    </div>
  );
}

// ── Slide-up chat panel ────────────────────────────────────────────────────────
function ChatPanel({ messages, onClose, onSend, chatEnabled = true }) {
  var [text, setText] = useState('');
  var bottomRef = useRef(null);
  useEffect(function() { if (bottomRef.current) bottomRef.current.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  function submit() {
    if (!text.trim()) return;
    onSend(text.trim());
    setText('');
  }

  return (
    <motion.div
      initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
      transition={{ type: 'spring', damping: 28, stiffness: 300 }}
      className="fixed inset-x-0 bottom-0 z-50 flex flex-col rounded-t-2xl overflow-hidden"
      style={{ height: '62vh', background: BG3, borderTop: '1px solid rgba(212,175,55,0.18)' }}
    >
      {/* Drag handle */}
      <div className="absolute top-2 left-1/2 -translate-x-1/2 w-8 h-1 rounded-full bg-white/15" />

      {/* Header */}
      <div className="flex items-center justify-between px-4 pt-5 pb-3 shrink-0"
        style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
        <span className="text-sm font-black uppercase tracking-wide text-white"
          style={{ fontFamily: 'Barlow Condensed, sans-serif' }}>Room Chat</span>
        <span className="text-[11px] px-2 py-0.5 rounded-full font-bold uppercase"
          style={{ background: GOLD + '22', color: GOLD, border: '1px solid ' + GOLD + '44' }}>LIVE</span>
        <button onClick={onClose}><X className="w-4 h-4 text-white/40" /></button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-3">
        {messages.map(function(m) {
          return (
            <div key={m.id} className="flex gap-2.5">
              <div className="w-7 h-7 rounded-full shrink-0 flex items-center justify-center text-[11px] font-black"
                style={{ background: avatarColor(m.user) + '44', color: avatarColor(m.user) }}>
                {m.user.charAt(0).toUpperCase()}
              </div>
              <div>
                <div className="flex items-center gap-1.5 mb-0.5">
                  <span className="text-[10px] font-bold"
                    style={{ color: m.host ? GOLD : 'rgba(255,255,255,0.55)' }}>{m.user}</span>
                  {m.host && (
                    <span className="text-[7px] px-1 py-0.5 rounded font-bold uppercase"
                      style={{ background: GOLD + '22', color: GOLD }}>HOST</span>
                  )}
                </div>
                <p className="text-[12px] text-white/80 leading-snug">{m.text}</p>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Input — paused when the host switches room chat off */}
      <div className="shrink-0 flex gap-2 px-3 py-2.5"
        style={{ borderTop: '1px solid rgba(255,255,255,0.05)', background: BG2 }}>
        {chatEnabled ? (
          <>
            <input
              value={text}
              onChange={function(e) { return setText(e.target.value); }}
              onKeyDown={function(e) { return e.key === 'Enter' && submit(); }}
              placeholder="Say something…"
              className="flex-1 h-9 px-3 rounded-xl text-sm text-white placeholder:text-white/25 outline-none"
              style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}
            />
            <button onClick={submit}
              className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ background: 'linear-gradient(135deg, ' + CRIMSON + ', #A0003A)', border: '1px solid ' + GOLD + '44' }}>
              <Send className="w-3.5 h-3.5" style={{ color: GOLD }} />
            </button>
          </>
        ) : (
          <p className="flex-1 text-center text-[11px] font-black uppercase py-2.5"
            style={{ color: 'rgba(255,255,255,0.35)', fontFamily: 'Barlow Condensed, sans-serif' }}>
            Chat is paused by the host
          </p>
        )}
      </div>
    </motion.div>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────────
export default function LiveRoom() {
  var urlParams = new URLSearchParams(window.location.search);
  var roomId    = urlParams.get('id');

  var [entryPassed, setEntryPassed] = useState(false);

  // Device preferences (mic switching supported live)
  var [activeMicId, setActiveMicId] = useState(function() { try { return localStorage.getItem('swl_pref_mic') || null; } catch (e) { return null; } });
  var handleMicChange = function(id) { setActiveMicId(id); try { localStorage.setItem('swl_pref_mic', id); } catch (e) {} reacquireMedia({ audioDeviceId: id }); };

  // Real camera + peer mesh (falls back gracefully when no roomId)
  var { localStream, audioEnabled, toggleAudio, applyAudioConstraints, error: mediaError, reacquire: reacquireMedia } = useLocalMedia({
    audio: true,
    video: false,
    audioDeviceId: activeMicId,
  });
  var { cameras: cameraDevices, speakers } = useCameraDevices();
  var { remoteStreams, peerUserIds, announceJoin, leaveRoom, peersRef } = useWebRTCPeers(roomId, localStream);
  var announceJoinRef = useRef(announceJoin);
  var leaveRoomRef = useRef(leaveRoom);
  useEffect(function() { announceJoinRef.current = announceJoin; }, [announceJoin]);
  useEffect(function() { leaveRoomRef.current = leaveRoom; }, [leaveRoom]);

  // Fetch real room data — must precede any hook or expression that reads user/party
  var { data: user }    = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });
  var { data: members = [] } = useQuery({
    queryKey: ['room-members', roomId],
    queryFn: function() {
      return fetch(API_BASE + '/streams/' + encodeURIComponent(roomId) + '/participants', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.participants ? d.participants : []); });
    },
    enabled: !!roomId,
    refetchInterval: 10000,
  });
  var { data: party } = useQuery({
    queryKey: ['room', roomId],
    queryFn: function() {
      return fetch(API_BASE + '/streams/' + encodeURIComponent(roomId), { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!roomId,
  });

  useEffect(function() {
    if (!(user && user.id) || !roomId) return;
    if (announceJoinRef.current) announceJoinRef.current(user.id);
  }, [(user && user.id), roomId]);
  useEffect(function() { return function() { if (leaveRoomRef.current) leaveRoomRef.current(); }; }, []);

  var { isSpeaking: localSpeaking } = useAutoSpeakGate({ stream: localStream, enabled: true });
  var remoteSpeakingIds = useRemoteSpeakingMap(remoteStreams, peerUserIds);
  var speakingIds;
  if (localSpeaking && (user && user.id)) {
    var _sidExtra = {};
    _sidExtra[user.id] = true;
    speakingIds = Object.assign({}, remoteSpeakingIds, _sidExtra);
  } else {
    speakingIds = remoteSpeakingIds;
  }
  var { extractClipBlobUrl } = useVODRecording({ streamId: roomId || '', creatorId: (user && user.id) || '', title: '', stream: localStream });
  var subCount = useSubscriptionCount((party && party.host_id) || (user && user.id));

  // Derive the first active RTCPeerConnection for connection quality monitoring
  var [activePc, setActivePc] = useState(null);
  useEffect(function() {
    var entries = Array.from(peersRef.current.entries());
    var connected = entries.find(function(e) { return e[1].pc.connectionState === 'connected'; });
    setActivePc(connected ? connected[1].pc : null);
  }, [remoteStreams]);

  var { bars: netBars, label: netLabel, rtt: netRtt, quality: netQuality } = useConnectionQuality(activePc, 5000);

  var isExclusiveStream = (party && party.is_exclusive) === true;
  var isHost = (user && user.id) && (party && party.host_id) && user.id === party.host_id;

  // Host switches the whole room follows — chat, slow mode, gift alerts
  var { controls: roomControls } = useHostControls(roomId, user);

  // Moderation toasts for audience (show when someone gets muted/banned)
  var { toasts: modToasts, push: pushModToast } = useModerationToasts();
  useEffect(function() {
    if (!roomId) return;
    var unsub = function() {};
    return unsub;
  }, [roomId]);

  var { data: activeSubs = [] } = useQuery({
    queryKey: ['user-subscriptions', (user && user.id), (party && party.host_id)],
    queryFn: function() {
      return fetch(API_BASE + '/follows/my', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; })
        .then(function(d) { return Array.isArray(d) ? d : []; });
    },
    enabled: !!(user && user.id) && !!(party && party.host_id) && isExclusiveStream && !isHost,
  });

  var { data: activePoll } = useQuery({
    queryKey: ['active-poll', roomId],
    queryFn: function() {
      return fetch(API_BASE + '/polls/' + encodeURIComponent(roomId) + '/active', {
        headers: { 'Authorization': 'Bearer ' + getToken() },
      }).then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!roomId,
    refetchInterval: 5000,
  });

  var isSubscribed = activeSubs.length > 0;
  var showExclusiveGate = isExclusiveStream && !isHost && !isSubscribed && !!party;

  // Build stage from real members or demo data
  var stage = roomId && members.length > 0
    ? members.slice(0, 20).map(function(m) {
        return {
          id:       m.id,
          userId:   m.user_id,
          name:     m.user_name || 'Guest',
          role:     m.user_id === (party && party.host_id) ? 'host' : m.role || 'speaker',
          speaking: false,
          muted:    m.is_audio_enabled === false,
        };
      })
    : DEMO_STAGE;

  var audience = roomId && members.length > 6
    ? members.slice(6).map(function(m) { return { id: m.id, name: m.user_name || 'Viewer' }; })
    : DEMO_AUDIENCE;

  var roomTitle  = (party && party.title) || (roomId ? 'Live Room' : 'Demo Room');
  var _hostMember = party && members.find(function(m) { return m.user_id === party.host_id; });
  var hostName   = party ? ((_hostMember && _hostMember.user_name) || 'Host') : 'Host';
  var [busViewerCount, setBusViewerCount] = useState(0);
  var [tipTotal, setTipTotal] = useState(0);
  var [peakViewers, setPeakViewers] = useState(0);
  var liveCount  = Math.max(busViewerCount, members.length || 0) || 20;
  React.useEffect(function() { setPeakViewers(function(p) { return Math.max(p, liveCount); }); }, [liveCount]);
  var isLive     = !roomId || members.length > 0 || ((remoteStreams && remoteStreams.size) || 0) > 0;

  var [prefSpeaker, setPrefSpeaker]   = useState(function() { try { return localStorage.getItem('swl_pref_speaker') || ''; } catch (e) { return ''; } });
  var [noiseSupp,   setNoiseSupp]     = useState(true);
  var [echoCan,     setEchoCan]       = useState(true);
  var [autoGain,    setAutoGain]      = useState(true);
  var [audioSettingsOpen, setAudioSettingsOpen] = useState(false);
  var [showGreenRoomModal, setShowGreenRoomModal] = useState(false);
  var [showBreakoutRooms, setShowBreakoutRooms] = useState(false);
  var [showWebRTCConfig, setShowWebRTCConfig] = useState(false);
  var [showActivitySidebar, setShowActivitySidebar] = useState(false);
  var [showPKBattleModal, setShowPKBattleModal] = useState(false);
  var [showTippingModal, setShowTippingModal] = useState(false);
  var [showEvmux, setShowEvmux] = useState(false);
  var [showAuraPanelDrawer, setShowAuraPanelDrawer] = useState(false);
  var [showViewerControls, setShowViewerControls] = useState(false);
  var [showGiftShop, setShowGiftShop] = useState(false);
  var [showWhisperPanel, setShowWhisperPanel] = useState(false);
  var [showClipCreator, setShowClipCreator] = useState(false);
  var [pollTick, setPollTick] = useState(0);
  var [raidTick, setRaidTick] = useState(0);
  var [goalTick, setGoalTick] = useState(0);
  var [reactEmoji, setReactEmoji] = useState(null);
  var [showSwanPanel, setShowSwanPanel] = useState(false);
  var [showGlobalSearch, setShowGlobalSearch] = useState(false);
  var [showModerationAppeal, setShowModerationAppeal] = useState(false);
  var [showCamSettings, setShowCamSettings] = useState(false);

  // Elapsed-seconds counter (starts on mount)
  var [elapsed, setElapsed] = useState(0);
  useEffect(function() {
    var iv = setInterval(function() { setElapsed(function(s) { return s + 1; }); }, 1000);
    return function() { clearInterval(iv); };
  }, []);

  // Highlight auto-clip detector
  var [chatMessages, setChatMessages] = useState([]);
  var [hypeLevel, setHypeLevel] = useState(0);
  useHighlightDetector({ partyId: roomId, roomId: roomId, isHost: isHost, user: user, messages: chatMessages, hypeLevel: hypeLevel, elapsedSeconds: elapsed, getClipBlobUrl: extractClipBlobUrl });
  useVoiceAgentRuntime({ chatMessage: chatMessages[chatMessages.length - 1] || null });

  // Screen share
  var [isSharing, setIsSharing] = useState(false);
  var [activeScene, setActiveScene] = useState('main');
  var [selectedBitrate, setSelectedBitrate] = useState('auto');
  var screenStreamRef = useRef(null);
  var handleStartShare = async function() {
    try {
      var stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      screenStreamRef.current = stream;
      stream.getVideoTracks()[0].onended = function() { screenStreamRef.current = null; setIsSharing(false); };
      setIsSharing(true);
    } catch (e) {}
  };
  var handleStopShare = function() {
    if (screenStreamRef.current && screenStreamRef.current.getTracks) { screenStreamRef.current.getTracks().forEach(function(t) { t.stop(); }); }
    screenStreamRef.current = null;
    setIsSharing(false);
  };

  // Local UI state
  var [stageData, setStageData]       = useState(stage);
  var [spotlit, setSpotlit]           = useState(null);
  var [chatOpen, setChatOpen]         = useState(false);
  var [chatMsgs, setChatMsgs]         = useState(roomId ? [] : DEMO_CHAT);
  var [unread, setUnread]             = useState(0);
  var [liked, setLiked]               = useState(false);
  var [likeCount, setLikeCount]       = useState(0);
  var [handRaised, setHandRaised]     = useState(false);
  var [shareOpen, setShareOpen]       = useState(false);
  var [payOpen, setPayOpen]           = useState(false);
  var [giftOpen, setGiftOpen]         = useState(false);
  var [giftEvent, setGiftEvent]       = useState(null);
  var [battleOpen, setBattleOpen]     = useState(false);
  var lastGiftTsRef                   = useRef(0);
  // Panel Seat Approval
  var [approvalMode, setApprovalMode]   = useState(false);
  var [pendingRequests, setPendingRequests] = useState([]);

  // Sync stage when real data arrives
  useEffect(function() { if (stage.length) setStageData(stage); }, [members]);

  // Patch local user's speaking field with live VAD data
  useEffect(function() {
    if (!(user && user.id)) return;
    setStageData(function(prev) {
      return prev.map(function(s) {
        return s.userId === user.id ? Object.assign({}, s, { speaking: localSpeaking }) : s;
      });
    });
  }, [localSpeaking, (user && user.id)]);

  // Simulate rotating speaker in demo mode
  useEffect(function() {
    if (roomId) return;
    var idx = 0;
    var t = setInterval(function() {
      idx = (idx + 1) % DEMO_STAGE.length;
      setStageData(function(prev) {
        return prev.map(function(s, i) {
          return Object.assign({}, s, { speaking: i === idx && !s.muted });
        });
      });
    }, 4500);
    return function() { clearInterval(t); };
  }, [roomId]);

  var myMember = members.find(function(m) { return m.user_id === (user && user.id); });
  var [pttActive, setPttActive] = useState(false);
  var pttWasEnabledRef = useRef(false);

  function handleToggleAudio() {
    toggleAudio();
    if ((myMember && myMember.id)) {
      fetch(API_BASE + '/participants/' + encodeURIComponent(myMember.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ is_muted: audioEnabled }),
      }).catch(function() {});
    }
  }

  // Keyboard shortcuts: M = mic toggle, Space = push-to-talk
  useEffect(function() {
    var onDown = function(e) {
      var tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (document.activeElement && document.activeElement.isContentEditable)) return;
      if (e.key === 'm' || e.key === 'M') { e.preventDefault(); handleToggleAudio(); }
      if (e.key === ' ' && !e.repeat) {
        e.preventDefault();
        if (!audioEnabled) {
          pttWasEnabledRef.current = false;
          setPttActive(true);
          toggleAudio();
        } else {
          pttWasEnabledRef.current = true;
        }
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

  }, [audioEnabled, pttActive]);

  // Route audio output to selected speaker device
  useEffect(function() {
    if (!prefSpeaker) return;
    document.querySelectorAll('video, audio').forEach(function(el) {
      if (typeof el.setSinkId === 'function') {
        el.setSinkId(prefSpeaker).catch(function() {});
      }
    });
    try { localStorage.setItem('swl_pref_speaker', prefSpeaker); } catch (e) {}
  }, [prefSpeaker]);

  // Apply mic processing constraints live
  useEffect(function() {
    applyAudioConstraints({ noiseSuppression: noiseSupp, echoCancellation: echoCan, autoGainControl: autoGain });
  }, [noiseSupp, echoCan, autoGain, applyAudioConstraints]);

  var activeSpeaker = stageData.find(function(s) { return s.speaking; });
  var stageCols = stageData.length <= 4 ? 2 : stageData.length <= 9 ? 3 : 4;
  var tileSize = stageCols === 2 ? 120 : stageCols === 3 ? 88 : 72;

  function resolveStream(memberId, userId) {
    if (userId === (user && user.id)) return { stream: localStream, isLocal: true };
    var _peerEntry = Array.from((peerUserIds || new Map()).entries()).find(function(e) { return e[1] === userId; });
    var peerId = _peerEntry && _peerEntry[0];
    return { stream: peerId ? (remoteStreams && remoteStreams.get(peerId)) : null, isLocal: false };
  }

  // Real-time member roster sync
  useEffect(function() {
    if (!roomId) return;
    var unsub = function() {};
    return unsub;
  }, [roomId]);

  useEffect(function() {
    if (!roomId || !(user && user.id)) return;
    var iv = setInterval(async function() {
      try {
        var tips = await fetch(API_BASE + '/panel-tips/' + encodeURIComponent(roomId), { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : []; });
        var newest = tips
          .filter(function(t) { return t.user_id !== user.id; })
          .sort(function(a, b) { return new Date(b.created_date) - new Date(a.created_date); })[0];
        if (newest) {
          var ts = new Date(newest.created_date).getTime();
          if (ts > lastGiftTsRef.current) {
            lastGiftTsRef.current = ts;
            var { GIFTS } = await import('../components/live/GiftShop');
            var gift = GIFTS.find(function(g) { return g.id === newest.gift_id; }) || {
              emoji: newest.gift_emoji || '🎁',
              name:  newest.gift_name  || 'Gift',
              color: '#D4AF37',
              price: newest.amount || 0,
            };
            setGiftEvent({ id: ts, gift: gift, senderName: (newest.sender_name) || 'Guest' });
          }
        }
      } catch (e) {}
    }, 4000);
    return function() { clearInterval(iv); };
  }, [roomId, (user && user.id)]);

  // Panel service: join and listen for seat requests when host
  useEffect(function() {
    if (!roomId || !(user && user.id)) return;
    panelService.joinPanel(roomId, user.id);
    var offReq = panelService.onJoinRequest(function(req) {
      setPendingRequests(function(prev) { return prev.filter(function(r) { return r.id !== req.id; }).concat([req]); });
    });
    var offRes = panelService.onRequestResolved(function(resolved) {
      setPendingRequests(function(prev) { return prev.filter(function(r) { return r.id !== resolved.id; }); });
    });
    return function() {
      offReq();
      offRes();
      panelService.leavePanel(roomId, user.id);
    };
  }, [roomId, (user && user.id)]);

  function approveRequest(req) {
    panelService.resolveJoinRequest(roomId, req.id, true, (user && user.id));
    setPendingRequests(function(prev) { return prev.filter(function(r) { return r.id !== req.id; }); });
  }

  function denyRequest(req) {
    panelService.resolveJoinRequest(roomId, req.id, false, (user && user.id));
    setPendingRequests(function(prev) { return prev.filter(function(r) { return r.id !== req.id; }); });
  }

  function openChat()  { setChatOpen(true); setUnread(0); }
  function sendChat(t) { setChatMsgs(function(p) { return p.concat([{ id: Date.now(), user: (user && user.full_name) || 'You', text: t, host: false }]); }); }
  function handleLike() { setLiked(function(l) { return !l; }); setLikeCount(function(c) { return liked ? c - 1 : c + 1; }); }

  // ── Entry gate ────────────────────────────────────────────────────────────
  var viewerRole = isHost ? 'host' : 'viewer';
  if (!entryPassed) {
    return (
      <RoomEntryGate
        role={viewerRole}
        user={user}
        onPass={function() { return setEntryPassed(true); }}
        onRoleDowngrade={function() { return setEntryPassed(true); }}
        onExit={function() { return window.history.back(); }}
      />
    );
  }

  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden"
      style={{ background: BG, fontFamily: 'Barlow Condensed, sans-serif' }}>

      {/* ── Top bar ─────────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-2 px-3 py-2.5 shrink-0"
        style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
        <button className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
          style={{ background: 'rgba(255,255,255,0.07)' }}
          onClick={function() { return history.back(); }}>
          <ChevronLeft className="w-4 h-4 text-white" />
        </button>
        <div className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
          style={{ background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.1)' }}>
          <MessageCircle className="w-3 h-3 text-white/40" />
        </div>
        <h1 className="flex-1 text-sm font-bold text-white truncate">{roomTitle}</h1>
        {/* Connection quality badge */}
        <div className="flex items-center gap-0.5 px-1.5 py-1 rounded-lg shrink-0"
          style={{ background: 'rgba(0,0,0,0.35)' }}
          title={'Network: ' + netLabel + (netRtt ? ' · ' + netRtt + 'ms' : '')}>
          {[0,1,2,3].map(function(i) {
            return (
              <div key={i} className="w-1 rounded-sm"
                style={{
                  height: 4 + i * 3,
                  background: i < netBars
                    ? (netBars >= 3 ? '#6DBF7E' : netBars >= 2 ? '#D4AF37' : '#C0392B')
                    : 'rgba(255,255,255,0.15)',
                }} />
            );
          })}
        </div>
        <button className="w-7 h-7 flex items-center justify-center">
          <MoreHorizontal className="w-4 h-4 text-white/40" />
        </button>
        <button className="w-7 h-7 flex items-center justify-center" onClick={function() { return setShareOpen(true); }}>
          <Share2 className="w-4 h-4 text-white/40" />
        </button>
        <button className="w-7 h-7 rounded-full flex items-center justify-center"
          style={{ background: 'rgba(255,255,255,0.07)' }}>
          <Minus className="w-3.5 h-3.5 text-white/40" />
        </button>
      </div>

      {/* ── Scrollable content ──────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto" style={{ paddingBottom: 88 }}>

        {/* Room meta row */}
        <div className="px-4 pt-3 pb-1 flex items-center gap-3 flex-wrap">
          {/* Host */}
          <div className="flex items-center gap-1.5">
            <div className="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-black"
              style={{ background: avatarColor(hostName) + '55', color: avatarColor(hostName), border: '1.5px solid ' + avatarColor(hostName) }}>
              {hostName.charAt(0)}
            </div>
            <span className="text-xs font-semibold text-white/60">{hostName}</span>
          </div>
          {/* Follow button — hidden from host */}
          {!isHost && (party && party.host_id) && (
            <FollowButton targetUserId={(party && party.host_id)} targetUserName={hostName} size="sm" />
          )}
          {/* Counts */}
          <div className="flex items-center gap-2 text-[10px] text-white/35">
            <span className="flex items-center gap-1"><MessageCircle className="w-3 h-3" />{liveCount}</span>
            <span>•</span>
            <span>{liveCount} here now</span>
          </div>
          {/* Active speaker */}
          {activeSpeaker && (
            <div className="ml-auto flex items-center gap-1.5">
              <div className="w-4 h-4 rounded-full flex items-center justify-center text-[7px] font-black"
                style={{ background: avatarColor(activeSpeaker.name) + '55', color: avatarColor(activeSpeaker.name) }}>
                {activeSpeaker.name.charAt(0)}
              </div>
              <span className="text-[10px] text-white/40">{activeSpeaker.name.split(' ')[0]} is speaking</span>
            </div>
          )}
        </div>

        {/* LIVE + SeeWhy badge row */}
        <div className="px-4 pb-3 flex items-center gap-2">
          {isLive ? (
            <div className="flex items-center gap-1 px-2 py-0.5 rounded-full"
              style={{ background: PINK + '1A', border: '1px solid ' + PINK + '44' }}>
              <motion.div className="w-1.5 h-1.5 rounded-full" style={{ background: PINK }}
                animate={{ opacity: [1, 0.35, 1] }} transition={{ duration: 0.9, repeat: Infinity }} />
              <span className="text-[11px] font-black uppercase tracking-wider" style={{ color: PINK }}>Live</span>
            </div>
          ) : (
            <div className="flex items-center gap-1 px-2 py-0.5 rounded-full"
              style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)' }}>
              <div className="w-1.5 h-1.5 rounded-full" style={{ background: 'rgba(255,255,255,0.25)' }} />
              <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'rgba(255,255,255,0.4)' }}>Waiting to go live</span>
            </div>
          )}
          <div className="flex items-center gap-1 px-2 py-0.5 rounded-full"
            style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
            <Radio className="w-2.5 h-2.5" style={{ color: GOLD }} />
            <span className="text-[11px] font-semibold" style={{ color: GOLD }}>SeeWhy LIVE</span>
          </div>
        </div>

        {/* ── Who is watching right now (realtime) ─────────────────────────── */}
        <div className="px-4 mb-3">
          <LiveViewersPanel roomId={roomId} user={user} isHost={isHost} />
        </div>

        {/* ── Stage header ─────────────────────────────────────────────────── */}
        <div className="px-4 mb-3 flex items-center justify-between">
          <div className="flex items-baseline gap-2">
            <span className="text-[17px] font-black text-white">Stage</span>
            <span className="text-sm font-semibold" style={{ color: 'rgba(255,255,255,0.35)' }}>
              {stageData.length}/20
            </span>
          </div>
          <button
            onClick={function() { return setSpotlit(null); }}
            className="w-7 h-7 rounded-lg flex items-center justify-center"
            style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}>
            <LayoutGrid className="w-3.5 h-3.5 text-white/40" />
          </button>
        </div>

        {/* ── Stage grid ────────────────────────────────────────────────────── */}
        <div className="px-3 mb-5">
          {spotlit ? (
            /* Spotlight mode */
            <div className="space-y-4">
              <div className="flex justify-center py-3">
                <StageTile p={spotlit} size={170} onClick={function() { return setSpotlit(null); }} />
              </div>
              <div className="flex gap-3 overflow-x-auto pb-1 px-1">
                {stageData.filter(function(s) { return s.id !== spotlit.id; }).map(function(p) {
                  return (
                    <div key={p.id} className="shrink-0">
                      <StageTile p={p} size={72} onClick={function() { return setSpotlit(p); }} />
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(' + stageCols + ', 1fr)' }}>
              <AnimatePresence>
                {stageData.map(function(p) {
                  var _resolved = resolveStream(p.id, p.userId);
                  var stream = _resolved.stream;
                  var isLocal = _resolved.isLocal;
                  return (
                    <motion.div key={p.id} layout
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.8 }}
                      className="flex justify-center">
                      <StageTile p={p} size={tileSize} stream={stream} isLocal={isLocal}
                        onClick={function() { return setSpotlit(p); }} />
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </div>

        {/* ── Panel Seat Approval (host only) ──────────────────────────────── */}
        {isHost && (
          <div className="px-4 mb-4">
            <div className="p-3 rounded-2xl" style={{ background: 'rgba(212,175,55,0.06)', border: '1px solid rgba(212,175,55,0.18)' }}>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[13px] font-black text-white uppercase tracking-wide"
                  style={{ fontFamily: 'Barlow Condensed, sans-serif' }}>Panel Seat Approval</span>
                <button
                  onClick={function() { return setApprovalMode(function(m) { return !m; }); }}
                  className="flex items-center gap-1.5 px-3 py-1 rounded-xl text-[11px] font-black uppercase transition-all"
                  style={{
                    background: approvalMode ? 'linear-gradient(90deg, ' + CRIMSON + ', ' + GOLD + ')' : 'rgba(255,255,255,0.07)',
                    border: approvalMode ? 'none' : '1px solid rgba(255,255,255,0.12)',
                    color: approvalMode ? '#000' : 'rgba(255,255,255,0.5)',
                    fontFamily: 'Barlow Condensed, sans-serif',
                    userSelect: 'none',
                  }}>
                  {approvalMode ? 'ON' : 'OFF'}
                </button>
              </div>
              <p className="text-[11px] mb-2" style={{ color: 'rgba(255,255,255,0.35)', fontFamily: 'Barlow Condensed, sans-serif' }}>
                {approvalMode ? 'Viewers must be approved before joining the panel.' : 'Any viewer can join the panel freely.'}
              </p>
              {approvalMode && pendingRequests.length > 0 && (
                <div className="space-y-2 mt-2">
                  <p className="text-[10px] uppercase font-bold" style={{ color: GOLD, fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.08em' }}>
                    Pending Requests ({pendingRequests.length})
                  </p>
                  {pendingRequests.map(function(req) {
                    return (
                      <div key={req.id} className="flex items-center gap-2 p-2 rounded-xl"
                        style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)' }}>
                        <div className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-black shrink-0"
                          style={{ background: avatarColor(req.displayName || 'G') + '55', color: avatarColor(req.displayName || 'G') }}>
                          {(req.displayName || 'G').charAt(0).toUpperCase()}
                        </div>
                        <span className="flex-1 text-xs font-semibold text-white truncate"
                          style={{ fontFamily: 'Barlow Condensed, sans-serif' }}>
                          {req.displayName || 'Guest'}
                        </span>
                        <button onClick={function() { return approveRequest(req); }}
                          className="px-2.5 py-1 rounded-lg text-[10px] font-black uppercase"
                          style={{ background: 'rgba(109,191,126,0.15)', border: '1px solid rgba(109,191,126,0.3)', color: '#6DBF7E', fontFamily: 'Barlow Condensed, sans-serif', userSelect: 'none' }}>
                          Approve
                        </button>
                        <button onClick={function() { return denyRequest(req); }}
                          className="px-2.5 py-1 rounded-lg text-[10px] font-black uppercase"
                          style={{ background: 'rgba(192,57,43,0.12)', border: '1px solid rgba(192,57,43,0.25)', color: '#C0392B', fontFamily: 'Barlow Condensed, sans-serif', userSelect: 'none' }}>
                          Deny
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
              {approvalMode && pendingRequests.length === 0 && (
                <p className="text-center text-[11px] py-2" style={{ color: 'rgba(255,255,255,0.2)', fontFamily: 'Barlow Condensed, sans-serif' }}>
                  No pending requests
                </p>
              )}
            </div>
          </div>
        )}

        {/* ── Audience section ──────────────────────────────────────────────── */}
        <div className="px-4 mb-4">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-[13px] font-semibold" style={{ color: 'rgba(255,255,255,0.4)' }}>
              Others in the Room
            </span>
            <div className="flex-1 h-px" style={{ background: 'rgba(255,255,255,0.05)' }} />
            <div className="flex items-center gap-1" style={{ color: 'rgba(255,255,255,0.25)' }}>
              <Users className="w-3 h-3" />
              <span className="text-[10px]">{audience.length}</span>
            </div>
          </div>
          <div className="grid grid-cols-5 gap-x-2 gap-y-3">
            {audience.map(function(p) {
              return (
                <div key={p.id} className="flex justify-center">
                  <AudienceTile p={p} />
                </div>
              );
            })}
          </div>
        </div>

        {/* ── App shortcut carousel ─────────────────────────────────────────── */}
        <div className="px-3 pb-3">
          <div className="flex gap-3 overflow-x-auto pb-1">
            {[
              { label: 'Auction',      icon: '🏆', bg: 'rgba(212,175,55,0.08)',  action: null },
              { label: 'Destinations', icon: '📍', bg: 'rgba(0,200,200,0.06)',   action: null },
              { label: 'AI Trip',      icon: '🤖', bg: 'rgba(212,175,55,0.08)',  action: null },
              { label: 'Pay',          icon: '💸', bg: 'rgba(192,57,43,0.08)',   action: function() { return setPayOpen(true); } },
              { label: 'Battle',       icon: '⚔️', bg: 'rgba(212,175,55,0.08)', action: function() { return setBattleOpen(true); } },
              { label: 'QR Code',      icon: '📱', bg: 'rgba(255,255,255,0.04)', action: null },
            ].map(function(s) {
              return (
                <div key={s.label} className="flex flex-col items-center gap-1 shrink-0 cursor-pointer"
                  onClick={s.action}
                  style={{ userSelect: 'none' }}>
                  <div className="w-12 h-12 rounded-full flex items-center justify-center text-xl"
                    style={{ background: s.bg, border: '1px solid rgba(255,255,255,0.07)' }}>
                    {s.icon}
                  </div>
                  <span className="text-[11px] text-white/30">{s.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Fixed bottom toolbar ──────────────────────────────────────────────── */}
      <div className="fixed bottom-0 inset-x-0 flex items-center justify-between px-4 py-3 shrink-0"
        style={{ background: 'linear-gradient(to top, ' + BG + ' 70%, ' + BG + '00)', backdropFilter: 'blur(16px)', borderTop: '1px solid rgba(255,255,255,0.05)' }}>

        {/* Leave */}
        <button className="text-[13px] font-black uppercase tracking-wide" style={{ color: PINK }}>
          Leave room
        </button>

        {/* Action buttons */}
        <div className="flex items-center gap-3">

          {/* Chat */}
          <button onClick={openChat} className="relative flex flex-col items-center gap-0.5">
            <div className="w-11 h-11 rounded-full flex items-center justify-center"
              style={{ background: chatOpen ? GOLD + '15' : 'rgba(255,255,255,0.07)', border: chatOpen ? '1px solid ' + GOLD + '44' : '1px solid rgba(255,255,255,0.1)' }}>
              <MessageCircle className="w-4 h-4 text-white" />
            </div>
            {unread > 0 && (
              <div className="absolute -top-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center text-[11px] font-bold"
                style={{ background: PINK, color: '#fff' }}>{unread}</div>
            )}
            <span className="text-[11px] text-white/35">Chat</span>
          </button>

          {/* Heart */}
          <button onClick={handleLike} className="flex flex-col items-center gap-0.5">
            <div className="w-11 h-11 rounded-full flex items-center justify-center transition-all"
              style={{ background: liked ? PINK + '1A' : 'rgba(255,255,255,0.07)', border: liked ? '1px solid ' + PINK + '55' : '1px solid rgba(255,255,255,0.1)' }}>
              <Heart className="w-4 h-4 transition-all"
                style={{ color: liked ? PINK : 'rgba(255,255,255,0.6)', fill: liked ? PINK : 'none' }} />
            </div>
            <span className="text-[11px]" style={{ color: liked ? PINK : 'rgba(255,255,255,0.35)' }}>{likeCount}</span>
          </button>

          {/* Hand raise */}
          <button onClick={function() { return setHandRaised(function(h) { return !h; }); }} className="flex flex-col items-center gap-0.5">
            <div className="w-11 h-11 rounded-full flex items-center justify-center transition-all"
              style={{ background: handRaised ? GOLD + '1A' : 'rgba(255,255,255,0.07)', border: handRaised ? '1px solid ' + GOLD + '55' : '1px solid rgba(255,255,255,0.1)' }}>
              <Hand className="w-4 h-4 transition-all" style={{ color: handRaised ? GOLD : 'rgba(255,255,255,0.6)' }} />
            </div>
            <span className="text-[11px] text-white/35"> </span>
          </button>

          {/* Gift */}
          {party && (party && party.host_id) !== (user && user.id) && (
            <button onClick={function() { return setGiftOpen(true); }} className="flex flex-col items-center gap-0.5">
              <div className="w-11 h-11 rounded-full flex items-center justify-center transition-all"
                style={{ background: GOLD + '18', border: '1px solid ' + GOLD + '44' }}>
                <Gift className="w-4 h-4" style={{ color: GOLD }} />
              </div>
              <span className="text-[11px]" style={{ color: GOLD }}>Gift</span>
            </button>
          )}

          {/* Tip */}
          {party && (
            <div className="flex flex-col items-center gap-0.5">
              <TipWidget roomId={roomId} hostId={(party && party.host_id)} currentUser={user} />
              <span className="text-[11px] text-white/35">Tip</span>
            </div>
          )}

          {/* Mic + PTT */}
          <div className="relative flex flex-col items-center gap-0.5">
            <button onClick={handleToggleAudio} className="flex flex-col items-center gap-0.5">
              <div className="w-11 h-11 rounded-full flex items-center justify-center transition-all"
                style={{
                  background: pttActive ? 'rgba(109,191,126,0.25)' : !audioEnabled ? 'rgba(192,57,43,0.15)' : GOLD + '1A',
                  border: pttActive ? '1px solid rgba(109,191,126,0.6)' : !audioEnabled ? '1px solid rgba(192,57,43,0.4)' : '1px solid ' + GOLD + '55',
                }}>
                {!audioEnabled
                  ? <MicOff className="w-4 h-4 text-[#C0392B]" />
                  : <Mic className="w-4 h-4" style={{ color: pttActive ? '#6DBF7E' : GOLD }} />}
              </div>
              <span className="text-[11px] text-white/35">{pttActive ? 'PTT' : ' '}</span>
            </button>
          </div>

          {/* Audio settings */}
          <button onClick={function() { return setAudioSettingsOpen(function(v) { return !v; }); }} className="flex flex-col items-center gap-0.5" title="Audio settings">
            <div className="w-11 h-11 rounded-full flex items-center justify-center transition-all"
              style={{ background: audioSettingsOpen ? GOLD + '20' : 'rgba(255,255,255,0.07)', border: audioSettingsOpen ? '1px solid ' + GOLD + '55' : '1px solid rgba(255,255,255,0.1)' }}>
              <Settings className="w-4 h-4" style={{ color: audioSettingsOpen ? GOLD : 'rgba(255,255,255,0.55)' }} />
            </div>
            <span className="text-[11px] text-white/35"> </span>
          </button>
        </div>
      </div>

      {/* ── Chat panel overlay ─────────────────────────────────────────────── */}
      <AnimatePresence>
        {chatOpen && (
          <>
            <motion.div className="fixed inset-0 z-40"
              style={{ background: 'rgba(0,0,0,0.55)' }}
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={function() { return setChatOpen(false); }} />
            <ChatPanel messages={chatMsgs} onClose={function() { return setChatOpen(false); }} onSend={sendChat} chatEnabled={roomControls.chat_enabled} />
          </>
        )}
      </AnimatePresence>

      {/* Audio settings panel */}
      <AnimatePresence>
        {audioSettingsOpen && (
          <>
            <motion.div className="fixed inset-0 z-40" style={{ background: 'rgba(0,0,0,0.5)' }}
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={function() { return setAudioSettingsOpen(false); }} />
            <motion.div
              className="fixed inset-x-0 z-50 rounded-t-2xl overflow-hidden"
              style={{ bottom: 72, background: BG, borderTop: '1px solid rgba(212,175,55,0.2)' }}
              initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
            >
              <div className="flex items-center justify-between px-4 py-3"
                style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                <span className="text-sm font-black uppercase text-white" style={{ fontFamily: 'Barlow Condensed, sans-serif' }}>Audio Settings</span>
                <button onClick={function() { return setAudioSettingsOpen(false); }} className="text-white/40 text-sm">✕</button>
              </div>
              <div className="p-4 space-y-4" style={{ fontFamily: 'Barlow Condensed, sans-serif' }}>
                {speakers.length > 1 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <Volume2 className="w-3.5 h-3.5" style={{ color: GOLD }} />
                      <span className="text-xs font-bold uppercase text-white/60">Output Device</span>
                    </div>
                    <MobileSelect
                      value={prefSpeaker}
                      onChange={function(v) { return setPrefSpeaker(v); }}
                      options={speakers.map(function(d) { return { value: d.deviceId, label: d.label || ('Speaker ' + d.deviceId.slice(0, 6)) }; })}
                      placeholder="Default speaker"
                    />
                  </div>
                )}
                <div className="space-y-2">
                  <span className="text-xs font-bold uppercase text-white/60">Mic Processing</span>
                  {[
                    { label: 'Noise Suppression', value: noiseSupp, set: setNoiseSupp },
                    { label: 'Echo Cancellation', value: echoCan,   set: setEchoCan   },
                    { label: 'Auto Gain',          value: autoGain,  set: setAutoGain  },
                  ].map(function(item) {
                    var label = item.label;
                    var value = item.value;
                    var set = item.set;
                    return (
                      <div key={label} className="flex items-center justify-between">
                        <span className="text-sm text-white/80">{label}</span>
                        <button
                          onClick={function() { set(function(v) { return !v; }); }}
                          className="relative w-10 h-5 rounded-full transition-all"
                          style={{ background: value ? GOLD : 'rgba(255,255,255,0.15)' }}
                          aria-label={label}
                        >
                          <span className="absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform"
                            style={{ left: 2, transform: value ? 'translateX(20px)' : 'translateX(0)' }} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Share modal */}
      <AnimatePresence>
        {shareOpen && (
          <ShareModal
            isOpen={shareOpen}
            onClose={function() { return setShareOpen(false); }}
            url={window.location.origin + '/watch?id=' + (roomId || 'demo')}
            title={roomTitle}
            roomId={roomId}
          />
        )}
      </AnimatePresence>

      {/* Direct payments sheet */}
      <AnimatePresence>
        {payOpen && (
          <DirectPayments
            isOpen={payOpen}
            onClose={function() { return setPayOpen(false); }}
            creatorName={hostName}
            creatorId={(party && party.host_id)}
            isHost={isHost}
          />
        )}
          {battleOpen && (
            <PKBattleModal isOpen={battleOpen} onClose={function() { return setBattleOpen(false); }} roomId={roomId} isHost={isHost} currentUser={user} hostName={hostName} />
          )}
      </AnimatePresence>

      <ModerationToast toasts={modToasts} />

      {(roomId || (party && party.id)) && (
        <LoveHearts roomId={roomId || (party && party.id)} currentUser={user} creatorId={(party && party.host_id)} />
      )}

      {(roomId || (party && party.id)) && (party && party.host_id) !== (user && user.id) && (
        <LoveTap
          roomId={roomId || (party && party.id)}
          user={user}
          creatorId={(party && party.host_id)}
          creatorName={hostName}
        />
      )}

      <GiftShop
        isOpen={giftOpen}
        onClose={function() { return setGiftOpen(false); }}
        roomId={roomId || (party && party.id)}
        user={user}
        creatorId={(party && party.host_id)}
        creatorName={hostName}
        onGiftSent={function(gift, sender) {
          lastGiftTsRef.current = Date.now();
          setGiftEvent({ id: Date.now(), gift: gift, senderName: (sender && sender.full_name) || (sender && sender.email) || 'You' });
          setGiftOpen(false);
        }}
      />

      <GiftAnimation event={giftEvent} onDone={function() { return setGiftEvent(null); }} />

      {showExclusiveGate && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 60,
          background: 'rgba(8,11,24,0.96)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: 24,
        }}>
          <div style={{
            width: '100%', maxWidth: 360,
            background: 'rgba(13,6,24,0.98)',
            border: '1px solid rgba(212,175,55,0.3)',
            borderRadius: 20,
            padding: 32,
            textAlign: 'center',
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16,
          }}>
            <span style={{ fontSize: 60 }}>🔐</span>
            <h2 style={{ margin: 0, color: '#D4AF37', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 32, fontWeight: 900, letterSpacing: '0.04em' }}>
              Exclusive Live
            </h2>
            <p style={{ margin: 0, color: 'rgba(255,255,255,0.55)', fontSize: 14, lineHeight: 1.5 }}>
              This stream is for subscribers only
            </p>
            {hostName && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{
                  width: 32, height: 32, borderRadius: '50%',
                  background: 'linear-gradient(135deg, #800020, #D4AF37)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: '#fff', fontWeight: 900, fontSize: 14,
                }}>
                  {hostName.charAt(0).toUpperCase()}
                </div>
                <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: 14 }}>{hostName}</span>
              </div>
            )}
            <a
              href={'/CreatorSubscriptions?creator=' + (party && party.host_id)}
              style={{
                display: 'block', width: '100%',
                padding: '12px 0',
                background: 'linear-gradient(135deg, #D4AF37, #B8960C)',
                color: '#080B18',
                fontFamily: 'Barlow Condensed, sans-serif',
                fontWeight: 900, fontSize: 15,
                letterSpacing: '0.05em',
                borderRadius: 12, textDecoration: 'none',
                textTransform: 'uppercase',
              }}
            >
              Subscribe to Watch
            </a>
            <button
              onClick={function() { return history.back(); }}
              style={{
                background: 'transparent',
                border: '1px solid rgba(255,255,255,0.15)',
                borderRadius: 12,
                color: 'rgba(255,255,255,0.5)',
                fontFamily: 'Barlow Condensed, sans-serif',
                fontWeight: 700, fontSize: 14,
                padding: '10px 0',
                width: '100%',
                cursor: 'pointer',
              }}
            >
              Go Back
            </button>
          </div>
        </div>
      )}
      <SwanAIRecommendations roomId={roomId} currentLayout="live" viewerCount={liveCount} />
      <MilestoneAlerts userId={(user && user.id)} roomId={roomId} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(party && party.host_id) && <ShopDashboard creatorId={party.host_id} />}
      {roomId && <ZEGOGuestApprovalPanel roomId={roomId} isHost={isHost} />}
      {roomId && <ZEGOStreamHealthCard roomId={roomId} />}
      {user && <ZEGOConfigPanel user={user} />}
      {roomId && <RealtimeLeaderboard roomId={roomId} creatorId={(party && party.host_id) || (user && user.id)} />}
      {roomId && <LiveTranscription isLive={true} roomId={roomId} stream={localStream} />}
      {showViewerControls && roomId && <ViewerControlsPanel roomId={roomId} currentUser={user} onClose={function() { return setShowViewerControls(false); }} />}
      {roomId && (user && user.id) && <VirtualCurrencyTips roomId={roomId} creatorId={(party && party.host_id) || (user && user.id)} currentUser={user} isHost={isHost} />}
      {roomId && <GoldenWall roomId={roomId} />}
      {isHost && roomId && <SwanDirectorHUD roomId={roomId} hostId={(user && user.id)} onOpenPanel={function() { return setShowSwanPanel(true); }} />}
      {isHost && roomId && <StreamerGoalsWidget creatorId={(party && party.host_id) || (user && user.id)} roomId={roomId} isCreator={isHost} embedded={true} />}
      {isHost && roomId && <PayPerViewManager roomId={roomId} />}
      {isHost && roomId && <MonetizationDashboard roomId={roomId} />}
      {roomId && <GiftShopTray roomId={roomId} currentUser={user} />}
      {roomId && <GiftLeaderboard roomId={roomId} />}
      {isHost && <SubscriptionManager creatorId={(party && party.host_id) || (user && user.id)} />}
      {roomId && <TipAlert roomId={roomId} recipientId={(party && party.host_id) || (user && user.id)} />}
      {!isHost && roomId && <TippingModal isOpen={showTippingModal} onClose={function() { return setShowTippingModal(false); }} recipient={{ id: (party && party.host_id) }} roomId={roomId} />}
      {roomId && <LiveAuctionWidget creatorId={(party && party.host_id) || (user && user.id)} roomId={roomId} isCreator={isHost} currentUser={user} />}
      <MerchWidget roomId={roomId} currentUser={user} hostId={(party && party.host_id) || (user && user.id)} />
      <NotificationBell />
      {roomId && <PKBattleInterface roomId={roomId} />}
      {roomId && <CoStreamPanel roomId={roomId} />}
      {isHost && roomId && <CollaborativeWhiteboard roomId={roomId} />}
      {roomId && (user && user.id) && <PointsEarnWidget userId={user.id} creatorId={(party && party.host_id) || (user && user.id)} roomId={roomId} isHost={isHost} />}
      {isHost && roomId && <RedemptionQueue creatorId={(party && party.host_id) || (user && user.id)} roomId={roomId} />}
      {roomId && <RewardShop creatorId={(party && party.host_id) || (user && user.id)} roomId={roomId} currentUser={user} />}
      {!isHost && (user && user.id) && <ViewerLoyaltyCard userId={user.id} creatorId={(party && party.host_id) || (user && user.id)} compact={true} />}
      {roomId && <GreenroomQueue roomId={roomId} isHost={isHost} />}
      {isHost && <StreamingPresets onApply={function(p) { return reacquireMedia({ resolution: p.resolution }); }} />}
      {roomId && <EmbedPlayer roomId={roomId} creatorName={(user && user.full_name) || ''} streamTitle={(party && party.title) || 'Live Stream'} viewerCount={liveCount} />}
      <LiveTranslationWidget chatMessage={(chatMessages[chatMessages.length - 1] && chatMessages[chatMessages.length - 1].content) || null} onTranslation={function() {}} />
      {isHost && (user && user.id) && <RecordingManager userId={user.id} />}
      {isHost && <OBSBridge />}
      <ZEGOMobileAppBanner />
      {isHost && roomId && <AutomatedClipGenerator streamSession={{room_id: roomId}} isLive={roomId != null} />}
      {roomId && <InteractivePollWidget roomId={roomId} isHost={isHost} />}
      {isHost && <StreamMetadataEditor initialTitle={(party && party.title) || 'Live Stream'} initialCategory={'entertainment'} />}
      {isHost && <StreamerMonetizationCenter />}
      {!isHost && showGiftShop && roomId && <AnimatedGiftShop recipientId={(party && party.host_id) || (user && user.id)} roomId={roomId} onClose={function() { return setShowGiftShop(false); }} />}
      {(user && user.id) && roomId && <VirtualGoodsStore userId={user.id} roomId={roomId} hostId={(party && party.host_id) || ''} />}
      {isHost && <SoundAlertsManager creatorId={(party && party.host_id) || (user && user.id)} />}
      <ShareToSocial content={{ title: (party && party.title) || 'Live Room on SeeWhy LIVE', url: window.location.href }} />
      {isHost && roomId && (user && user.id) && <VideoShortRecorder roomId={roomId} creatorId={user.id} />}
      {isHost && <BroadcastAnalyticsDashboard streamSession={party || null} isLive={roomId != null} />}
      {isHost && roomId && <AutomatedHighlightReels streamSession={{room_id: roomId}} />}
      {roomId && <PerformanceDashboard roomId={roomId} sessionId={roomId} />}
      <StreamHealthDashboard isLive={roomId != null} />
      {!isHost && roomId && <QuickTip recipientId={(party && party.host_id) || (user && user.id)} recipientName={''} onTipSent={function(amount) { return setTipTotal(function(t) { return t + Math.floor(amount || 0); }); }} />}
      {isHost && <LowerThirdsBanner onBannerChange={function(b) { if (roomId && b && b.text) fetch(API_BASE + '/streams/' + encodeURIComponent(roomId), { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ title: b.text }) }).catch(function() {}); }} />}
      {isHost && <SceneSwitcher activeScene={activeScene} onSceneChange={function(s) { setActiveScene(s); if ((s === 'screen' || s === 'pip') && !isSharing) handleStartShare(); else if (s === 'camera' && isSharing) handleStopShare(); }} />}
      <NotificationHub />
      {isHost && <SoundboardWidget isVisible={true} />}
      {isHost && roomId && <RaidPanelButton room={party} currentUser={user} isHost={isHost} triggerOpen={raidTick} />}
      {roomId && <LiveAudiencePulse roomId={roomId} isHost={isHost} viewerCount={liveCount} />}
      {roomId && <StreamAnalyticsDashboard roomId={roomId} />}
      {isHost && roomId && <AIStreamSummary roomId={roomId} isHost={isHost} streamTitle={(party && party.title) || ''} viewerCount={liveCount} elapsedSeconds={elapsed} />}
      {isHost && <ChatModeration collapsed={true} />}
      <BrandChyron />
      {!isHost && showWhisperPanel && roomId && (user && user.id) && <WhisperPanel roomId={roomId} currentUser={user} recipientId={(party && party.host_id) || (user && user.id)} recipientName={''} onClose={function() { return setShowWhisperPanel(false); }} />}
      <HostAlertCenter />
      {roomId && <AICopilotSidebar roomId={roomId} isHost={isHost} viewerCount={liveCount} />}
      {isHost && roomId && <EnhancedPollingSystem roomId={roomId} hostId={(party && party.host_id) || (user && user.id)} isHost={isHost} />}
      {roomId && (user && user.id) && <SuperChatBar roomId={roomId} currentUser={user} recipientId={(party && party.host_id) || (user && user.id)} recipientName={''} />}
      {(user && user.id) && <SwanyBotEnhanced userId={user.id} conversationId={null} onContextReady={function() {}} />}
      {isHost && <LocalVideoTile stream={localStream} audioEnabled={audioEnabled} videoEnabled={false} userName={(user && user.full_name) || ''} isHost={isHost} isSpeaking={localSpeaking} />}
      {isHost && <OctagonalVideoWindow title={'My Mic'} isMuted={!audioEnabled} isVideoOff={true} onMicToggle={handleToggleAudio} onVideoToggle={function() {}} />}
      {isHost && roomId && <PipCameraTile localStream={localStream} videoEnabled={false} roomId={roomId} tipTotal={tipTotal} />}
      {isHost && <PreJoinSettingsModal open={showCamSettings} onClose={function() { return setShowCamSettings(false); }} stream={localStream} devices={{ cameras: cameraDevices }} onCameraChange={function(id) { return reacquireMedia({ cameraId: id }); }} onResolutionChange={function(res) { return reacquireMedia({ resolution: res }); }} />}
      {isHost && <LiveCaptionOverlay stream={localStream} />}
      {isHost && <AudioPanel micMuted={!audioEnabled} onMicToggle={toggleAudio} participants={members} />}
      {isHost && <EvmuxWebSource isActive={showEvmux} onClose={function() { return setShowEvmux(false); }} />}
      {roomId && <LivePollOverlay roomId={roomId} currentUser={user} isHost={isHost} position={'bottom-left'} />}
      {isHost && <StripeConnectButton creatorId={(party && party.host_id) || (user && user.id)} />}
      {!isHost && (user && user.id) && <StripeSubscribeButton creatorId={(party && party.host_id) || (user && user.id)} creatorName={''} currentUserId={user.id} />}
      {<SubscriptionTiers communityId={null} userId={(user && user.id)} />}
      {party && <WatchPartyAnalytics party={party} members={members} pollCount={0} reactionCount={0} />}
      {roomId && (user && user.id) && <ZEGOGuestJoin roomId={roomId} userId={user.id} userName={(user && user.full_name) || ''} onJoined={function() { return toast.success('Joined stream successfully!'); }} />}
      {roomId && <PaymentMethodSelector creatorId={(party && party.host_id) || (user && user.id)} roomId={roomId} onPaymentComplete={function() { return toast.success('Payment complete!'); }} />}
      {isHost && <CreatorTierManager creatorId={(party && party.host_id) || (user && user.id)} />}
      {(user && user.id) && <TierBadge tier={null} size={'sm'} showName={false} />}
      {(user && user.id) && <LoyaltyBadge userId={user.id} creatorId={(party && party.host_id) || (user && user.id)} />}
      {roomId && isHost && <GuestInviteGenerator roomId={roomId} isHost={isHost} />}
      {roomId && <GuestGrid participants={members} isHost={isHost} onInvite={function() { return navigator.clipboard.writeText(window.location.href).then(function() { return toast.success('Invite link copied!'); }).catch(function() {}); }} hostId={(user && user.id)} speakingIds={speakingIds} />}
      {isHost && roomId && <EnhancedRoomControls isHost={isHost} roomData={party} micMuted={!audioEnabled} onMicToggle={handleToggleAudio} onAudioSettingsChange={function(s) { if (s.noiseSuppression !== undefined) setNoiseSupp(s.noiseSuppression); if (s.echoCancellation !== undefined) setEchoCan(s.echoCancellation); }} />}
      <CollabPlaylist isHost={isHost} currentUser={user} onPlayVideo={function(url) { if (isHost && roomId && url) fetch(API_BASE + '/streams/' + encodeURIComponent(roomId), { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ video_url: url }) }).catch(function() {}); }} />
      <YouTubeDiscovery />
      <ActivitySidebar isOpen={showActivitySidebar} onClose={function() { return setShowActivitySidebar(false); }} />
      {showGlobalSearch && <GlobalSearch onClose={function() { return setShowGlobalSearch(false); }} />}
      {roomId && <PayPerViewGate roomId={roomId} ppvPrice={4.99} onPurchase={function() { return toast.success('Content unlocked!'); }} />}
      <PaywallGate isHost={isHost} streamTitle={(party && party.title) || ''} onUnlock={function() {}} isUnlocked={true} />
      {roomId && <SubscriptionGate creatorId={(party && party.host_id) || (user && user.id)} roomId={roomId} />}
      {showModerationAppeal && roomId && <ModerationAppealPanel flagId={null} messageId={null} roomId={roomId} onClose={function() { return setShowModerationAppeal(false); }} />}
      {/* Every panel participant manages their own destinations — that is the
          audience multiplication effect: each one feeds their own channel. */}
      {(user && user.id) && <GuestDestinationsPanel roomId={roomId} participantUserId={user.id} guestName={(user && user.full_name) || 'You'} />}
      {roomId && (user && user.id) && <CoStreamStudio roomId={roomId} user={user} hostViewers={liveCount} />}
      {isHost && <GuestStreamingPermissions participant={null} isHost={isHost} onPermissionChange={function() { return toast.success('Permissions updated'); }} />}
      {isHost && roomId && <MultiStreamConfig roomId={roomId} isHost={isHost} />}
      {roomId && <VdoNinjaGuestLink roomId={roomId} />}
      <CameraDeviceSelector compact currentAudioId={activeMicId} onAudioChange={handleMicChange} />
      <WebRTCSetupBanner error={mediaError} audioEnabled={audioEnabled} videoEnabled={false} onRetry={reacquireMedia} />
      {isHost && roomId && <WebhookHooks roomId={roomId} isHost={isHost} />}
      {isHost && <PKBattleSoundboard battleId={roomId} isBattleActive={roomId != null} />}
      <PanelMusicPlayer />
      {isHost && roomId && <PollLaunchBar roomId={roomId} hostId={(user && user.id)} activePoll={activePoll} isHost={isHost} />}
      {party && <PreStreamCountdown room={party} currentUser={user} onGoLive={function() { if (isHost && roomId) fetch(API_BASE + '/streams/' + encodeURIComponent(roomId), { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ playback_state: 'playing' }) }).catch(function() {}); }} />}
      <PrivatePanel isHost={isHost} currentUser={user} />
      {roomId && <StreamChatbot roomId={roomId} isHost={isHost} elapsedSeconds={elapsed} hostName={(user && user.full_name) || ''} room={party} />}
      {roomId && <StreamEventBus roomId={roomId} isHost={isHost} sessionId={roomId} onViewerUpdate={setBusViewerCount} onTipReceived={function(msg) { return setTipTotal(function(t) { return t + Math.floor((msg && msg.tip_amount) || 0); }); }} onMessageReceived={function(msg) { if (!chatOpen) setUnread(function(n) { return n + 1; }); if ((msg && msg.content)) { setChatMessages(function(prev) { var next = prev.concat([msg]); return next.length > 100 ? next.slice(-100) : next; }); setHypeLevel(function(prev) { return Math.min(100, prev + 2); }); } }} />}
      {roomId && <TippingOverlay roomId={roomId} creatorId={(party && party.host_id) || (user && user.id)} isVisible={true} />}
      {roomId && <UnifiedChat roomId={roomId} currentUser={user} isHost={isHost} />}
      {isHost && roomId && <AIPersonaCustomizer roomId={roomId} sessionId={roomId} onCustomized={function() { return toast.success('AI persona configured!'); }} />}
      {isHost && <AudioMixer micMuted={!audioEnabled} onMicToggle={handleToggleAudio} />}
      {isHost && <EnhancedAudioMixer micMuted={!audioEnabled} onMicToggle={handleToggleAudio} onAudioSettingsChange={function(s) { if (s.noiseSuppression !== undefined) setNoiseSupp(s.noiseSuppression); if (s.echoCancellation !== undefined) setEchoCan(s.echoCancellation); }} />}
      {isHost && <ScreenSharePanel isSharing={isSharing} onStartShare={handleStartShare} onStopShare={handleStopShare} />}
      {roomId && <AuraEmotionDisplay roomId={roomId} sessionId={roomId} auraPersona={'hype'} />}
      {roomId && <BattleScoreboard roomId={roomId} />}
      {roomId && (user && user.id) && <EnhancedStreamChat roomId={roomId} userId={user.id} userName={(user && user.full_name) || ''} userRole={isHost ? 'host' : 'viewer'} />}
      <GlobalChatWidget />
      {isHost && roomId && <GuestConnector roomId={roomId} roomName={''} />}
      {roomId && <InteractivePollingSystem roomId={roomId} isHost={isHost} currentUser={user} />}
      {roomId && <LeaderboardPanel roomId={roomId} />}
      {roomId && <MobileStreamControls micMuted={!audioEnabled} onMicToggle={handleToggleAudio} onReact={function(emoji) { return setReactEmoji({ emoji: emoji, ts: Date.now() }); }} onQuickTip={function() { return !isHost && setShowTippingModal(true); }} onWebSource={isHost ? function() { return setShowEvmux(true); } : undefined} onClip={isHost ? function() { return setShowClipCreator(true); } : undefined} onPoll={isHost ? function() { return setPollTick(function(t) { return t + 1; }); } : undefined} onRaid={isHost ? function() { return setRaidTick(function(t) { return t + 1; }); } : undefined} onGoal={isHost ? function() { return setGoalTick(function(t) { return t + 1; }); } : undefined} roomId={roomId} />}
      {(user && user.id) && <PointsNotification userId={user.id} />}
      {roomId && (user && user.id) && <EngagementBadgesDisplay roomId={roomId} userId={user.id} creatorId={(party && party.host_id) || (user && user.id)} />}
      {roomId && <ChatOverlay roomId={roomId} isVisible={true} />}
      {roomId && <BattleMode roomId={roomId} isHost={isHost} hostName={(user && user.full_name) || ''} />}
      {isHost && <BitratePresets selected={selectedBitrate} onChange={setSelectedBitrate} />}
      {isHost && (user && user.id) && <GuestRTMPPanel participantId={user.id} userId={user.id} />}
      {isHost && <GuestStreamMonitor guestName={(user && user.full_name) || ''} isStreaming={roomId != null} />}
      {roomId && <TranscriptionPanel recordingUrl={''} roomTitle={''} />}
      <SwanyBotWidget />
      <CollaborationMatcher />
      <ContentRecommendations />
      <CreatorBridge user={user || null} />
      <StreamGoals isHost={isHost} currentTips={tipTotal} currentSubs={subCount} currentViewers={liveCount} />
      <StreamMetricsBar startTime={elapsed > 0 ? Date.now() - elapsed * 1000 : null} memberCount={liveCount} tipTotal={tipTotal} peakViewers={peakViewers} netQuality={netQuality} netRtt={netRtt} />
      <ViewerCount count={liveCount} peakViewers={peakViewers} />
      {isHost && roomId && (user && user.id) && <ClipCreator roomId={roomId} creatorId={user.id} streamTitle={(party && party.title) || ''} elapsedSeconds={elapsed} currentUser={user} />}
      {isHost && roomId && (user && user.id) && <StreamHighlightCapture roomId={roomId} sessionId={roomId} creatorId={user.id} elapsedSeconds={elapsed} isHost={isHost} />}
      {isHost && roomId && <QuickPollLauncher roomId={roomId} hostId={(user && user.id)} isHost={isHost} triggerOpen={pollTick} />}
      {!isHost && roomId && (party && party.host_id) && <GiftTray roomId={roomId} currentUser={user} recipientId={party.host_id} />}
      {isHost && party && <RoomBrandingEditor roomData={party} onBrandingChange={function(b) { if ((party && party.id) && b) fetch(API_BASE + '/streams/' + encodeURIComponent(party.id), { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ title: b.title || undefined }) }).catch(function() {}); }} isHost={isHost} />}
      <BackgroundCustomizer />
      <GuestCoStreamDashboard roomId={roomId} currentUser={user || null} isHost={true} />
      <TipGoalBar roomId={roomId} goal={100} currentTotal={tipTotal} />
      <TopTippers roomId={roomId} />

      {/* ── New feature stubs ──────────────────────────────────────────────── */}
      {roomId && <AggregatedChat roomId={roomId} currentUser={user} isHost={isHost} onMessagesChange={setChatMessages} />}
      {roomId && <AIModeration roomId={roomId} isHost={isHost} />}
      {isHost && roomId && <GreenRoomModal isOpen={showGreenRoomModal} onClose={function() { return setShowGreenRoomModal(false); }} onReady={function() { setShowGreenRoomModal(false); fetch(API_BASE + '/streams/' + encodeURIComponent(roomId), { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ playback_state: 'playing' }) }).catch(function() {}); }} localStream={localStream} audioEnabled={audioEnabled} />}
      {isHost && roomId && <WebRTCConfigModal isOpen={showWebRTCConfig} onClose={function() { return setShowWebRTCConfig(false); }} onApply={function() { return setShowWebRTCConfig(false); }} currentConfig={{}} />}
      {roomId && <BreakoutRoomsModal isOpen={showBreakoutRooms} onClose={function() { return setShowBreakoutRooms(false); }} roomId={roomId} roomTitle={roomTitle} currentUser={user} />}
      {roomId && <CoStreamHub roomId={roomId} isHost={isHost} isCoHost={false} currentUser={user} compact={true} speakingIds={speakingIds} />}
      {roomId && (party && party.host_id) && showAuraPanelDrawer && <AuraPanelDrawer roomId={roomId} hostId={party.host_id} onClose={function() { return setShowAuraPanelDrawer(false); }} />}
      {showSwanPanel && roomId && <SwanDirectorPanel roomId={roomId} hostId={(party && party.host_id) || (user && user.id)} onClose={function() { return setShowSwanPanel(false); }} />}
      {roomId && <AuraPanel roomId={roomId} isHost={isHost} streamTitle={roomTitle} viewerCount={liveCount} isLive={isLive} userTier={'free'} />}
      {isHost && roomId && (user && user.id) && <ClipMarker roomId={roomId} user={user} streamStartTs={elapsed > 0 ? Date.now() - elapsed * 1000 : null} getClipBlobUrl={extractClipBlobUrl} />}
      {isHost && showClipCreator && roomId && (user && user.id) && <ClipCreatorSheet roomId={roomId} sessionId={roomId} creatorId={user.id} elapsedSeconds={elapsed} roomTitle={roomTitle} onClose={function() { return setShowClipCreator(false); }} />}
      {isHost && <OverlayThemeBuilder creatorId={(user && user.id)} />}
      <LiveGoalWidget memberCount={members.length} tipTotal={tipTotal} subCount={subCount} triggerEdit={goalTick} />
      {roomId && user && <RoomReactionOverlay roomId={roomId} currentUser={user} triggerReact={reactEmoji} />}
      {roomId && <PartyHypeMeter partyId={roomId} memberCount={liveCount} onHypeChange={setHypeLevel} />}
      <SuperChatRail roomId={roomId} currentUser={user} />
      {roomId && <GuestQueue roomId={roomId} isHost={isHost} />}
      {roomId && <PKBattle roomId={roomId} isHost={isHost} hostName={hostName} viewerCount={liveCount} />}
      {roomId && <PKBattleModal isOpen={showPKBattleModal} onClose={function() { return setShowPKBattleModal(false); }} roomId={roomId} isHost={isHost} currentUser={user} hostName={hostName} />}

      <NetworkQualityBanner quality={netQuality} rtt={netRtt} />

      <KeyboardShortcutsHelp shortcuts={[
        { key: 'M',     label: 'Toggle microphone' },
        { key: 'Space', label: 'Push-to-talk (hold when muted)' },
        { key: '?',     label: 'Show keyboard shortcuts' },
      ]} />
    </div>
  );
}