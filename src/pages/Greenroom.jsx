import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle, ChevronDown, ChevronUp, Settings, Users, ArrowRight, X, Layers
} from 'lucide-react';
import { toast } from 'sonner';
import DevicePreview from '../components/greenroom/DevicePreview';
import GreenroomWaitlistPanel from '../components/greenroom/GreenroomWaitlistPanel';
import SelectSheet from '../components/shared/SelectSheet';
import NetworkQualityBanner from '../components/live/NetworkQualityBanner';
import SwanDirectorPanel, { SwanDirectorHUD } from '../components/live/SwanDirectorPanel';
import { useSubscriptionCount } from '../hooks/useSubscriptionCount';
import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import AlertConfig from '../components/live/AlertConfig';
import ShopDashboard from '../components/merch/ShopDashboard';
import ZEGOGuestApprovalPanel from '../components/zego/ZEGOGuestApprovalPanel';
import ZEGOConfigPanel from '../components/zego/ZEGOConfigPanel';
import ZEGOStreamHealthCard from '../components/zego/ZEGOStreamHealthCard';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';

import HostAlertCenter from '../components/live/HostAlertCenter';
import AICopilotSidebar from '../components/live/AICopilotSidebar';
import EnhancedPollingSystem from '../components/live/EnhancedPollingSystem';
import SuperChatBar from '../components/live/SuperChatBar';
import StreamGoals from '../components/live/StreamGoals';
import ViewerCount from '../components/live/ViewerCount';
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
import StreamerGoalsWidget from '../components/monetization/StreamerGoalsWidget';
import PayPerViewManager from '../components/monetization/PayPerViewManager';
import MonetizationDashboard from '../components/monetization/MonetizationDashboard';
import GiftShopTray from '../components/live/GiftShopTray';
import { GiftLeaderboard } from '../components/live/GiftSystem';
import SubscriptionManager from '../components/monetization/SubscriptionManager';
import ClipCreator from '../components/live/ClipCreator';
import ClipCreatorSheet from '../components/live/ClipCreatorSheet';
import RoomReactionOverlay from '../components/live/RoomReactionOverlay';
import RealtimeLeaderboard from '../components/live/RealtimeLeaderboard';
import ViewerControlsPanel from '../components/live/ViewerControlsPanel';
import VirtualCurrencyTips from '../components/live/VirtualCurrencyTips';
import StreamHighlightCapture from '../components/live/StreamHighlightCapture';
import GoldenWall from '../components/live/GoldenWall';
import QuickPollLauncher from '../components/live/QuickPollLauncher';
import GiftTray from '../components/live/GiftTray';
import RoomBrandingEditor from '../components/live/RoomBrandingEditor';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import ContentRecommendations from '../components/social/ContentRecommendations';
import CreatorBridge from '../components/social/CreatorBridge';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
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
import PanelMusicPlayer from '../components/live/PanelMusicPlayer';
import PollLaunchBar from '../components/live/PollLaunchBar';
import PreStreamCountdown from '../components/live/PreStreamCountdown';
import PrivatePanel from '../components/live/PrivatePanel';
import StreamChatbot from '../components/live/StreamChatbot';
import StreamEventBus from '../components/live/StreamEventBus';
import { useVoiceAgentRuntime } from '../hooks/useVoiceAgentRuntime';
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
import GuestStreamingPermissions from '../components/live/GuestStreamingPermissions';
import MultiStreamConfig from '../components/live/MultiStreamConfig';
import VdoNinjaGuestLink from '../components/live/VdoNinjaGuestLink';
import WebRTCSetupBanner from '../components/live/WebRTCSetupBanner';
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
import SwanyBotEnhanced from '../components/guide/SwanyBotEnhanced';
import AuraPanel from '../components/live/AuraPanel';
import LivePoll from '../components/live/LivePoll';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}
var GOLD = '#D4AF37';
var BURGUNDY = '#800020';

var DEST_COLORS = {
  room:        { label: 'ROOM',        bg: 'rgba(212,175,55,0.15)',  color: GOLD,      border: 'rgba(212,175,55,0.35)' },
  panel:       { label: 'PANEL',       bg: 'rgba(212,133,74,0.15)', color: '#D4854A', border: 'rgba(212,133,74,0.35)' },
  watch_party: { label: 'WATCH PARTY', bg: 'rgba(128,0,32,0.15)',   color: '#C0395A', border: 'rgba(128,0,32,0.35)' },
  new_room:    { label: 'NEW ROOM',    bg: 'rgba(201,168,76,0.12)', color: GOLD,      border: 'rgba(201,168,76,0.3)' },
};

var ROLES = ['audience', 'speaker', 'guest', 'co-host'];

function PermissionPill({ label, status }) {
  var cfg = {
    granted: { color: '#6DBF7E', border: 'rgba(109,191,126,0.3)', icon: '✓' },
    denied:  { color: '#FF4444', border: 'rgba(255,68,68,0.3)',  icon: '✗' },
    prompt:  { color: '#D4AF37', border: 'rgba(212,175,55,0.3)',  icon: '…' },
  }[status] || { color: 'rgba(255,255,255,0.3)', border: 'rgba(255,255,255,0.1)', icon: '?' };

  return (
    <span className="flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-black uppercase"
      style={{ background: cfg.color + '15', border: '1px solid ' + cfg.border, color: cfg.color, fontFamily: 'Barlow Condensed, sans-serif' }}>
      {cfg.icon} {label}
    </span>
  );
}

function WaitingRoom(props) {
  var waitlistEntry = props.waitlistEntry;
  var onCancel = props.onCancel;
  var [elapsed, setElapsed] = useState(0);
  var qc = useQueryClient();
  var navigate = useNavigate();

  useEffect(function() {
    var iv = setInterval(function() { setElapsed(function(e) { return e + 1; }); }, 1000);
    return function() { clearInterval(iv); };
  }, []);

  // Poll for admission
  var entryQuery = useQuery({
    queryKey: ['greenroom-wl-status', (waitlistEntry && waitlistEntry.id)],
    queryFn: function() {
      var wid = waitlistEntry && waitlistEntry.id;
      var rid = new URLSearchParams(window.location.search).get('room_id');
      if (!wid || !rid) return Promise.resolve(null);
      return fetch(API_BASE + '/rooms/' + encodeURIComponent(rid) + '/join-requests/' + encodeURIComponent(wid), { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!(waitlistEntry && waitlistEntry.id),
    refetchInterval: 2000,
  });
  var entry = entryQuery.data || null;

  useEffect(function() {
    if (!entry) return;
    if (entry.status === 'admitted') {
      toast.success('You\'ve been admitted!');
      var roomId = new URLSearchParams(window.location.search).get('room_id');
      navigate('/LiveRoom?id=' + roomId);
    }
    if (entry.status === 'denied') {
      toast.error('The host isn\'t admitting new guests right now');
    }
  }, [(entry && entry.status)]);

  var cancelMut = useMutation({
    mutationFn: function() {
      var wid = waitlistEntry && waitlistEntry.id;
      var rid = new URLSearchParams(window.location.search).get('room_id');
      if (!wid || !rid) return Promise.resolve({ ok: true });
      return fetch(API_BASE + '/rooms/' + encodeURIComponent(rid) + '/join-requests/' + encodeURIComponent(wid), {
        method: 'DELETE',
        headers: { 'Authorization': 'Bearer ' + getToken() },
      }).then(function(r) { return r.ok ? r.json() : Promise.reject(new Error('cancel failed')); });
    },
    onError: function() { toast.error('Failed to cancel. Please try again.'); },
    onSuccess: function() { onCancel(); },
  });

  var fmt = function(s) { return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  var isDenied = (entry && entry.status) === 'denied';

  if (isDenied) {
    return (
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
        className="flex flex-col items-center gap-4 p-8 text-center rounded-2xl"
        style={{ background: 'rgba(128,0,32,0.12)', border: '1px solid rgba(128,0,32,0.3)' }}>
        <X className="w-12 h-12 text-[#C0392B]" />
        <div>
          <h3 className="font-black text-lg uppercase" style={{ color: '#C0392B', fontFamily: 'Barlow Condensed, sans-serif' }}>Not Admitted</h3>
          <p className="text-[12px] mt-1" style={{ color: 'rgba(255,255,255,0.4)' }}>The host isn't admitting new guests right now.</p>
          {(entry && entry.deny_reason) && <p className="text-[11px] mt-1 italic" style={{ color: 'rgba(255,255,255,0.3)' }}>"{entry.deny_reason}"</p>}
        </div>
        <Link to="/Discover">
          <button className="px-6 py-2 rounded-xl font-black uppercase text-[11px]"
            style={{ background: 'rgba(212,175,55,0.12)', border: '1px solid rgba(212,175,55,0.3)', color: GOLD, fontFamily: 'Barlow Condensed, sans-serif' }}>
            Browse Other Rooms
          </button>
        </Link>
      </motion.div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
      className="flex flex-col items-center gap-5 p-8 text-center rounded-2xl"
      style={{ background: '#1A1A1A', border: '1px solid rgba(212,175,55,0.2)' }}>
      {/* Spinning ring */}
      <div className="relative w-20 h-20">
        <motion.div className="absolute inset-0 rounded-full"
          style={{ border: '2px solid rgba(212,175,55,0.15)' }} />
        <motion.div className="absolute inset-0 rounded-full"
          style={{ border: '2px solid transparent', borderTopColor: GOLD }}
          animate={{ rotate: 360 }}
          transition={{ duration: 1.2, repeat: Infinity, ease: 'linear' }} />
        <div className="absolute inset-2 rounded-full overflow-hidden">
          <div className="w-full h-full flex items-center justify-center font-black text-xl"
            style={{ background: BURGUNDY, color: GOLD }}>
            {((waitlistEntry && waitlistEntry.user_name) || 'U')[0]}
          </div>
        </div>
      </div>

      <div>
        <h3 className="font-black text-xl uppercase tracking-wide"
          style={{ color: GOLD, fontFamily: 'Barlow Condensed, sans-serif' }}>
          Waiting for Host
        </h3>
        <p className="text-[12px] mt-1" style={{ color: 'rgba(255,255,255,0.4)' }}>Waiting for host to admit you...</p>
      </div>

      <div className="flex items-center gap-4">
        {(waitlistEntry && waitlistEntry.position) && (
          <div className="px-3 py-2 rounded-xl text-center"
            style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div className="font-black text-xl" style={{ color: GOLD, fontFamily: 'Barlow Condensed, sans-serif' }}>
              #{waitlistEntry.position}
            </div>
            <div className="text-[11px] uppercase" style={{ color: 'rgba(255,255,255,0.3)' }}>in queue</div>
          </div>
        )}
        <div className="px-3 py-2 rounded-xl text-center"
          style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
          <div className="font-black text-xl font-mono" style={{ color: GOLD }}>
            {fmt(elapsed)}
          </div>
          <div className="text-[11px] uppercase" style={{ color: 'rgba(255,255,255,0.3)' }}>wait time</div>
        </div>
      </div>

      {(waitlistEntry && waitlistEntry.join_message) && (
        <p className="text-[11px] italic px-4 py-2 rounded-xl"
          style={{ color: 'rgba(255,255,255,0.4)', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
          "{waitlistEntry.join_message}"
        </p>
      )}

      <button onClick={function() { cancelMut.mutate(); }}
        className="px-5 py-2 rounded-xl font-black uppercase text-[10px] transition-all"
        style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif' }}>
        Cancel &amp; Leave Queue
      </button>
    </motion.div>
  );
}

export default function GreenroomPage() {
  var navigate = useNavigate();
  var params = new URLSearchParams(window.location.search);
  var roomId = params.get('room_id');
  var destType = params.get('destination_type') || 'room'; // room | panel | watch_party | new_room

  var qc = useQueryClient();
  var [deviceState, setDeviceState] = useState({ cameraOn: false, micOn: false, networkQuality: 3, isSim: false });
  var [previewStream, setPreviewStream] = useState(null);
  var [displayName, setDisplayName] = useState('');
  var [roleRequested, setRoleRequested] = useState('audience');
  var [joinMessage, setJoinMessage] = useState('');
  var [settingsOpen, setSettingsOpen] = useState(true);
  var [videoQuality, setVideoQuality] = useState('720p');
  var [echoCancel, setEchoCancel] = useState(true);
  var [noiseCancel, setNoiseCancel] = useState(true);
  var [bgBlur, setBgBlur] = useState(false);
  var [bypassDeviceCheck, setBypassDeviceCheck] = useState(false);
  var [permissions, setPermissions] = useState({ camera: 'prompt', mic: 'prompt', speaker: 'granted' });
  var [waitlistEntry, setWaitlistEntry] = useState(null);
  var [newRoomTitle, setNewRoomTitle] = useState('');
  var [newRoomCategory, setNewRoomCategory] = useState('other');
  var [isSharing, setIsSharing] = useState(false);
  var screenStreamRef = useRef(null);
  var _applyShareStream = function(stream) { screenStreamRef.current = stream; var vt = stream.getVideoTracks()[0]; if (vt) vt.onended = function() { screenStreamRef.current = null; setIsSharing(false); }; setIsSharing(true); };
  var handleStartShare = function(stream) { if (stream) { _applyShareStream(stream); return; } navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }).then(_applyShareStream).catch(function() {}); };
  var handleStopShare = function() { if (screenStreamRef.current && screenStreamRef.current.getTracks) { screenStreamRef.current.getTracks().forEach(function(t) { t.stop(); }); } screenStreamRef.current = null; setIsSharing(false); };
  var [showActivitySidebar, setShowActivitySidebar] = useState(false);
  var [activeScene, setActiveScene] = useState('main');
  var [selectedBitrate, setSelectedBitrate] = useState('auto');
  var [showTippingModal, setShowTippingModal] = useState(false);
  var [showEvmux, setShowEvmux] = useState(false);
  var [showViewerControls, setShowViewerControls] = useState(false);
  var [showGiftShop, setShowGiftShop] = useState(false);
  var [showWhisperPanel, setShowWhisperPanel] = useState(false);
  var [showSwanPanel, setShowSwanPanel] = useState(false);
  var [showGlobalSearch, setShowGlobalSearch] = useState(false);
  var [showModerationAppeal, setShowModerationAppeal] = useState(false);
  var [showClipCreator, setShowClipCreator] = useState(false);
  var [pollTick, setPollTick] = useState(0);
  var [raidTick, setRaidTick] = useState(0);
  var [reactEmoji, setReactEmoji] = useState(null);

  var [elapsed, setElapsed] = useState(0);
  var userQuery = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });
  var user = userQuery.data || null;
  var roomQuery = useQuery({
    queryKey: ['greenroom-target', roomId],
    queryFn: function() {
      return fetch(API_BASE + '/streams/' + encodeURIComponent(roomId), { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!roomId && destType !== 'new_room',
  });
  var room = roomQuery.data || null;
  var participantsQuery = useQuery({
    queryKey: ['greenroomParticipants', roomId],
    queryFn: function() {
      return fetch(API_BASE + '/streams/' + encodeURIComponent(roomId) + '/participants', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.participants ? d.participants : []); });
    },
    enabled: !!roomId,
    refetchInterval: 10000,
  });
  var participants = participantsQuery.data || [];

  var activePollQuery = useQuery({
    queryKey: ['active-poll', roomId],
    queryFn: function() {
      return fetch(API_BASE + '/polls/' + encodeURIComponent(roomId) + '/active', {
        headers: { 'Authorization': 'Bearer ' + getToken() },
      }).then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!roomId,
    refetchInterval: 5000,
  });
  var activePoll = activePollQuery.data || null;

  var subCount = useSubscriptionCount((room && room.host_id) || (user && user.id));

  useEffect(function() {
    var iv = setInterval(function() { setElapsed(function(s) { return s + 1; }); }, 1000);
    return function() { clearInterval(iv); };
  }, []);
  var [peakViewers, setPeakViewers] = useState(0);
  useEffect(function() { setPeakViewers(function(prev) { return Math.max(prev, participants.length); }); }, [participants.length]);
  var [deviceRetryKey, setDeviceRetryKey] = useState(0);
  var [busViewerCount, setBusViewerCount] = useState(0);
  var [tipTotal, setTipTotal] = useState(0);
  var [lastChatMsg, setLastChatMsg] = useState(null);
  var [lastChatMsgObj, setLastChatMsgObj] = useState(null);
  useVoiceAgentRuntime({ chatMessage: lastChatMsgObj });

  useEffect(function() {
    if ((user && user.full_name)) setDisplayName(user.full_name);
  }, [(user && user.full_name)]);

  // Check permissions
  useEffect(function() {
    var check = async function() {
      if (!navigator.permissions) return;
      var cam = await navigator.permissions.query({ name: 'camera' }).catch(function() { return { state: 'prompt' }; });
      var mic = await navigator.permissions.query({ name: 'microphone' }).catch(function() { return { state: 'prompt' }; });
      setPermissions(function(p) { return Object.assign({}, p, { camera: cam.state, mic: mic.state }); });
    };
    check();
  }, []);

  useEffect(function() {
    if (deviceState.cameraOn) setPermissions(function(p) { return Object.assign({}, p, { camera: 'granted' }); });
    if (deviceState.micOn) setPermissions(function(p) { return Object.assign({}, p, { mic: 'granted' }); });
  }, [deviceState.cameraOn, deviceState.micOn]);

  var deviceCheckPassed = (deviceState.cameraOn || deviceState.micOn) || bypassDeviceCheck;
  var destCfg = DEST_COLORS[destType] || DEST_COLORS.room;
  var isHost = (room && room.host_id) === (user && user.id) || destType === 'new_room' || (!roomId && (destType === 'room' || destType === 'panel'));

  var readyMut = useMutation({
    mutationFn: async function() {
      // Create/upsert GreenroomSession
      var sessionData = {
        user_id: user.id,
        user_name: displayName || user.full_name || user.email,
        room_id: roomId || '',
        destination_type: destType,
        camera_enabled: deviceState.cameraOn,
        mic_enabled: deviceState.micOn,
        network_quality: ['poor', 'poor', 'fair', 'good', 'excellent'][deviceState.networkQuality] || 'good',
        video_quality: videoQuality,
        device_check_passed: deviceCheckPassed,
        permissions_granted: permissions,
        role_requested: roleRequested,
        join_message: joinMessage,
        status: 'ready',
        ready_at: new Date().toISOString(),
        display_name_override: displayName,
      };
      if (destType === 'new_room') {
        var nr = await fetch(API_BASE + '/stream-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
          body: JSON.stringify({ title: displayName ? displayName + "'s Room" : 'Live Room', status: 'live', viewer_count: 0, category: 'live' }),
        });
        if (!nr.ok) return Promise.reject(new Error('create_failed'));
        var nrd = await nr.json();
        var nrArr = (nrd && nrd.stream) || [];
        var nrs = Array.isArray(nrArr) ? nrArr[0] : nrArr;
        if (!nrs || !nrs.id) return Promise.reject(new Error('no_stream_id'));
        return { action: 'navigate', path: '/LiveRoom?id=' + nrs.id };
      }

      if (destType === 'watch_party') {
        return { action: 'navigate', path: '/WatchParty?id=' + roomId };
      }

      // room or panel — create join request
      var jrRes = await fetch(API_BASE + '/rooms/' + encodeURIComponent(roomId) + '/join-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ message: joinMessage }),
      });
      var wlEntry = jrRes.ok ? await jrRes.json() : { id: null };
      return { action: 'wait', wlEntry };
    },
    onSuccess: function(result) {
      if (result.action === 'navigate') {
        navigate(result.path);
      } else if (result.action === 'wait') {
        setWaitlistEntry(result.wlEntry);
      }
    },
    onError: function() { toast.error('Something went wrong — please try again'); },
  });

  var hostReadyMut = useMutation({
    mutationFn: async function() {
      // Go Live / Panel always enters SeeWhyLIVEv17
      if (!roomId || destType === 'room' || destType === 'panel') {
        return '/SeeWhyLIVEv17?direct=1';
      }
      return '/LiveRoom?id=' + roomId;
    },
    onSuccess: function(path) { navigate(path); },
    onError: function() { toast.error('Something went wrong — please try again'); },
  });

  // ─── Waiting Room State ───────────────────────────────────────────────────
  if (waitlistEntry) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4" style={{ background: '#0D0D0D' }}>
        <div className="w-full max-w-md">
          <div className="flex items-center gap-2 mb-6 justify-center">
            <Layers className="w-5 h-5" style={{ color: GOLD }} />
            <span className="font-black uppercase text-sm" style={{ color: GOLD, fontFamily: 'Barlow Condensed, sans-serif' }}>
              SeeWhy LIVE — Greenroom
            </span>
          </div>
          <WaitingRoom waitlistEntry={waitlistEntry} onCancel={function() { setWaitlistEntry(null); }} />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen" style={{ background: '#080B18' }}>
      {showSwanPanel && roomId && <SwanDirectorPanel roomId={roomId} hostId={(room && room.host_id) || (user && user.id)} onClose={function() { setShowSwanPanel(false); }} />}
      <NetworkQualityBanner quality={['offline','poor','fair','good','excellent'][deviceState.networkQuality] || 'good'} />
      {isHost && roomId && <SwanDirectorHUD roomId={roomId} hostId={(room && room.host_id) || (user && user.id)} onOpenPanel={function() { setShowSwanPanel(true); }} />}
      {/* ── FANBASE-STYLE HEADER ── */}
      <div className="sticky top-0 z-30" style={{ background: 'rgba(8,11,24,0.97)', borderBottom: '1px solid rgba(212,175,55,0.1)', backdropFilter: 'blur(12px)' }}>
        <div className="flex items-center gap-2 px-3 h-12">
          <Link to={roomId ? ('/Room?id=' + roomId) : '/Discover'}>
            <button className="w-8 h-8 flex items-center justify-center rounded-xl shrink-0 transition-all active:scale-95"
              style={{ background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.5)' }}>
              <X className="w-4 h-4" />
            </button>
          </Link>
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <Layers className="w-4 h-4 shrink-0" style={{ color: GOLD }} />
            <span className="font-black text-white" style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 17, letterSpacing: '0.04em' }}>Greenroom</span>
            <span className="text-[11px] px-2 py-0.5 rounded-full font-black uppercase shrink-0"
              style={{ background: destCfg.bg, color: destCfg.color, border: '1px solid ' + destCfg.border, fontFamily: 'Barlow Condensed, sans-serif' }}>
              {destCfg.label}
            </span>
          </div>
          {/* Live permission pills in header */}
          <div className="hidden sm:flex items-center gap-1 shrink-0">
            <PermissionPill label="Cam" status={permissions.camera} />
            <PermissionPill label="Mic" status={permissions.mic} />
          </div>
        </div>
      </div>

      {/* Two-column layout */}
      <div className="max-w-5xl mx-auto px-4 py-6 flex flex-col md:flex-row gap-6">

        {/* ── LEFT: Device Preview ── */}
        <div className="w-full md:w-[60%] space-y-4">
          <DevicePreview key={deviceRetryKey} user={user} onDeviceState={setDeviceState} onStreamReady={setPreviewStream} />
        </div>

        {/* ── RIGHT: Controls ── */}
        <div className="w-full md:w-[40%] space-y-4">

          {/* Room identity card */}
          <div className="rounded-xl p-4"
            style={{ background: '#1A1A1A', border: '1px solid rgba(212,175,55,0.15)' }}>
            {destType === 'new_room' ? (
              <div className="space-y-2">
                <p className="text-[11px] font-black uppercase" style={{ color: 'rgba(255,255,255,0.25)', fontFamily: 'Barlow Condensed, sans-serif' }}>New Room</p>
                <input placeholder="Room title..." value={newRoomTitle} onChange={function(e) { setNewRoomTitle(e.target.value); }}
                  style={{ width: '100%', height: 32, padding: '0 10px', fontSize: 11, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 6, color: '#fff', outline: 'none', boxSizing: 'border-box' }} />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {['gaming','music','education','talk','fitness','tech','irl','other'].map(function(c) { return (
                    <button key={c} onClick={function() { setNewRoomCategory(c); }}
                      style={{ padding: '3px 8px', borderRadius: 99, fontSize: 10, border: '1px solid ' + (newRoomCategory === c ? '#D4AF37' : 'rgba(255,255,255,0.12)'), background: newRoomCategory === c ? 'rgba(212,175,55,0.15)' : 'rgba(255,255,255,0.06)', color: newRoomCategory === c ? '#D4AF37' : 'rgba(255,255,255,0.5)', cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, textTransform: 'capitalize' }}>
                      {c}
                    </button>
                  ); })}
                </div>
              </div>
            ) : room ? (
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl overflow-hidden shrink-0"
                  style={{ border: '1px solid rgba(212,175,55,0.2)', background: BURGUNDY }}>
                  {room.thumbnail_url
                    ? <img src={room.thumbnail_url} className="w-full h-full object-cover" alt="" />
                    : <div className="w-full h-full flex items-center justify-center">
                        <Layers className="w-5 h-5" style={{ color: GOLD }} />
                      </div>}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-black text-sm text-white truncate">{room.title}</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-[11px] uppercase font-bold px-1.5 py-0.5 rounded"
                      style={{ background: room.status === 'live' ? 'rgba(192,57,43,0.15)' : 'rgba(255,255,255,0.07)', color: room.status === 'live' ? '#C0392B' : 'rgba(255,255,255,0.4)' }}>
                      {room.status}
                    </span>
                    <span className="text-[11px]" style={{ color: 'rgba(255,255,255,0.3)' }}>
                      <Users className="w-2.5 h-2.5 inline mr-0.5" />{room.viewer_count || 0}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-12 animate-pulse rounded" style={{ background: 'rgba(255,255,255,0.05)' }} />
            )}
          </div>

          {/* Display name + role */}
          <div className="rounded-xl p-4 space-y-3"
            style={{ background: '#1A1A1A', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div>
              <label className="text-[11px] font-black uppercase block mb-1"
                style={{ color: 'rgba(255,255,255,0.3)', fontFamily: 'Barlow Condensed, sans-serif' }}>
                Display Name
              </label>
              <input value={displayName} onChange={function(e) { setDisplayName(e.target.value); }}
                placeholder="Your name..."
                style={{ width: '100%', height: 32, padding: '0 10px', fontSize: 11, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 6, color: '#fff', outline: 'none', boxSizing: 'border-box' }} />
            </div>
            {!isHost && (
              <>
                <div>
                  <label className="text-[11px] font-black uppercase block mb-1"
                    style={{ color: 'rgba(255,255,255,0.3)', fontFamily: 'Barlow Condensed, sans-serif' }}>
                    Join As
                  </label>
                  <SelectSheet
                    label="Join As"
                    value={roleRequested}
                    onChange={function(v) { setRoleRequested(v); }}
                    options={ROLES.map(function(r) { return { value: r, label: r.charAt(0).toUpperCase() + r.slice(1) }; })}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-black uppercase block mb-1"
                    style={{ color: 'rgba(255,255,255,0.3)', fontFamily: 'Barlow Condensed, sans-serif' }}>
                    Message to Host <span style={{ color: 'rgba(255,255,255,0.2)' }}>(optional)</span>
                  </label>
                  <textarea
                    value={joinMessage} onChange={function(e) { setJoinMessage(e.target.value.slice(0, 140)); }}
                    placeholder="Say hi to the host..." rows={2}
                    className="w-full px-3 py-2 rounded-lg resize-none text-[11px]"
                    style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', color: 'white', outline: 'none' }} />
                  <p className="text-right text-[11px] mt-0.5" style={{ color: 'rgba(255,255,255,0.2)' }}>{joinMessage.length}/140</p>
                </div>
              </>
            )}
          </div>

          {/* Device settings (collapsible) */}
          <div className="rounded-xl overflow-hidden"
            style={{ background: '#1A1A1A', border: '1px solid rgba(255,255,255,0.08)' }}>
            <button className="w-full flex items-center justify-between px-4 py-3"
              onClick={function() { setSettingsOpen(function(s) { return !s; }); }}>
              <div className="flex items-center gap-2">
                <Settings className="w-3.5 h-3.5" style={{ color: GOLD }} />
                <span className="text-[10px] font-black uppercase"
                  style={{ color: GOLD, fontFamily: 'Barlow Condensed, sans-serif' }}>
                  Device Settings
                </span>
              </div>
              {settingsOpen ? <ChevronUp className="w-4 h-4 text-white/30" /> : <ChevronDown className="w-4 h-4 text-white/30" />}
            </button>
            <AnimatePresence>
              {settingsOpen && (
                <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }}
                  className="overflow-hidden">
                  <div className="px-4 pb-4 space-y-3" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                    <div className="pt-3">
                      <label className="text-[11px] font-black uppercase block mb-1"
                        style={{ color: 'rgba(255,255,255,0.25)', fontFamily: 'Barlow Condensed, sans-serif' }}>
                        Video Quality
                      </label>
                      <div className="flex gap-1.5">
                        {['360p', '480p', '720p', '1080p'].map(function(q) { return (
                          <button key={q} onClick={function() { setVideoQuality(q); }}
                            className="flex-1 py-1.5 rounded text-[11px] font-black uppercase transition-all"
                            style={{
                              background: videoQuality === q ? 'rgba(212,175,55,0.15)' : 'rgba(255,255,255,0.04)',
                              border: videoQuality === q ? '1px solid rgba(212,175,55,0.4)' : '1px solid rgba(255,255,255,0.08)',
                              color: videoQuality === q ? GOLD : 'rgba(255,255,255,0.3)',
                              fontFamily: 'Barlow Condensed, sans-serif',
                            }}>{q}</button>
                        ); })}
                      </div>
                    </div>

                    {/* Toggles */}
                    {[
                      { label: 'Echo Cancellation', state: echoCancel, set: setEchoCancel },
                      { label: 'Noise Cancellation', state: noiseCancel, set: setNoiseCancel },
                      { label: 'Background Blur', state: bgBlur, set: setBgBlur },
                    ].map(function(item) { var label = item.label; var state = item.state; var set = item.set; return (
                      <div key={label} className="flex items-center justify-between">
                        <span className="text-[10px]" style={{ color: 'rgba(255,255,255,0.5)' }}>{label}</span>
                        <button onClick={function() { set(function(s) { return !s; }); }}
                          className="w-10 h-5 rounded-full relative transition-all"
                          style={{ background: state ? GOLD : 'rgba(255,255,255,0.1)' }}>
                          <motion.div animate={{ x: state ? 20 : 2 }} transition={{ type: 'spring', stiffness: 400, damping: 25 }}
                            className="absolute top-0.5 w-4 h-4 rounded-full"
                            style={{ background: state ? '#000' : 'rgba(255,255,255,0.4)' }} />
                        </button>
                      </div>
                    ); })}

                    {bgBlur && (
                      <div>
                        <p className="text-[11px] mb-1.5" style={{ color: 'rgba(255,255,255,0.25)' }}>Background</p>
                        <div className="flex gap-2">
                          {['#0D0D0D', BURGUNDY, '#0A0A2E'].map(function(c) { return (
                            <button key={c} className="w-8 h-8 rounded-lg border transition-all"
                              style={{ background: c, border: '2px solid rgba(212,175,55,0.3)' }} />
                          ); })}
                          <button className="flex-1 h-8 rounded-lg text-[11px] font-bold"
                            style={{ background: 'rgba(255,255,255,0.04)', border: '1px dashed rgba(255,255,255,0.15)', color: 'rgba(255,255,255,0.3)' }}>
                            Upload
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Permissions */}
          <div className="rounded-xl p-4 space-y-3"
            style={{ background: '#1A1A1A', border: '1px solid rgba(255,255,255,0.08)' }}>
            <p className="text-[11px] font-black uppercase" style={{ color: 'rgba(255,255,255,0.25)', fontFamily: 'Barlow Condensed, sans-serif' }}>
              Permissions
            </p>
            <div className="flex flex-wrap gap-1.5">
              <PermissionPill label="Camera" status={permissions.camera} />
              <PermissionPill label="Microphone" status={permissions.mic} />
              <PermissionPill label="Speakers" status={permissions.speaker} />
            </div>
            {(permissions.camera === 'denied' || permissions.mic === 'denied') && (
              <p className="text-[11px]" style={{ color: 'rgba(255,100,100,0.8)' }}>
                Some permissions are blocked — check browser settings or use "Join without audio/video" below.
              </p>
            )}

            {/* Device check badge */}
            <AnimatePresence>
              {deviceCheckPassed && (
                <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl"
                  style={{ background: 'rgba(109,191,126,0.08)', border: '1px solid rgba(109,191,126,0.2)' }}>
                  <CheckCircle className="w-4 h-4 text-[#6DBF7E]" />
                  <span className="text-[10px] font-black uppercase" style={{ color: '#6DBF7E', fontFamily: 'Barlow Condensed, sans-serif' }}>
                    Device Check ✓
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Ready button */}
          <div className="space-y-2">
            <motion.button
              whileTap={{ scale: 0.97 }}
              onClick={function() { if (isHost) { hostReadyMut.mutate(); } else { readyMut.mutate(); } }}
              disabled={(!deviceCheckPassed) || readyMut.isPending || hostReadyMut.isPending}
              className="w-full py-4 rounded-xl font-black uppercase text-base flex items-center justify-center gap-2 transition-all"
              style={{
                background: deviceCheckPassed
                  ? 'linear-gradient(135deg, ' + BURGUNDY + ', #D4AF37)'
                  : 'rgba(255,255,255,0.06)',
                border: deviceCheckPassed ? '1px solid rgba(212,175,55,0.5)' : '1px solid rgba(255,255,255,0.1)',
                color: deviceCheckPassed ? '#000' : 'rgba(255,255,255,0.25)',
                fontFamily: 'Barlow Condensed, sans-serif',
                letterSpacing: '0.12em',
                boxShadow: deviceCheckPassed ? '0 0 40px rgba(128,0,32,0.6), 0 0 80px rgba(128,0,32,0.25)' : 'none',
              }}>
              {readyMut.isPending || hostReadyMut.isPending
                ? 'Preparing…'
                : isHost || destType === 'watch_party'
                  ? <><ArrowRight className="w-5 h-5" /> Enter Now</>
                  : <><ArrowRight className="w-5 h-5" /> I'm Ready — Join</>}
            </motion.button>

            <label className="flex items-center gap-2 cursor-pointer px-1">
              <input type="checkbox" checked={bypassDeviceCheck} onChange={function(e) { setBypassDeviceCheck(e.target.checked); }}
                className="rounded" style={{ accentColor: GOLD }} />
              <span className="text-[10px]" style={{ color: 'rgba(255,255,255,0.35)' }}>Join without audio/video</span>
            </label>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
              <ZEGOStreamHealthCard roomId={(room && room.id) || null} />
              {isHost && <StreamGoals isHost={true} currentTips={tipTotal} currentSubs={subCount} currentViewers={Math.max(busViewerCount, participants.length)} />}
              <EnhancedAudioMixer roomId={(room && room.id) || null} isHost={isHost} />
              <PanelMusicPlayer roomId={(room && room.id) || null} isHost={isHost} />
              <PrivatePanel roomId={(room && room.id) || null} currentUser={user} isHost={isHost} />
              {isHost && <GreenroomWaitlistPanel roomId={(room && room.id) || null} currentUser={user} onAdmit={function() {}} />}
              <OnlineUsersGrid compact maxVisible={10} />
              <ContentRecommendations />
              <CollaborationMatcher />
            </div>
          </div>
        </div>
      </div>
      <SwanAIRecommendations roomId={roomId} currentLayout="greenroom" viewerCount={participants.length} />
      <MilestoneAlerts userId={(user && user.id)} roomId={roomId} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(user && user.id) && <ShopDashboard creatorId={user.id} />}
      {roomId && <ZEGOGuestApprovalPanel roomId={roomId} isHost={isHost} />}
      {user && <ZEGOConfigPanel user={user} />}
      {roomId && isHost && <ZEGOStreamHealthCard roomId={roomId} />}
      <BackgroundCustomizer />
      {isHost && roomId && <StreamerGoalsWidget creatorId={(room && room.host_id) || (user && user.id)} roomId={roomId} isCreator={isHost} embedded={true} />}
      {isHost && roomId && <PayPerViewManager roomId={roomId} />}
      {isHost && roomId && <MonetizationDashboard roomId={roomId} />}
      {roomId && <GiftShopTray roomId={roomId} currentUser={user} />}
      {roomId && <GiftLeaderboard roomId={roomId} />}
      {isHost && <SubscriptionManager creatorId={(room && room.host_id) || (user && user.id)} />}
      {roomId && <TipAlert roomId={roomId} recipientId={(room && room.host_id) || (user && user.id)} />}
      {!isHost && roomId && <TippingModal isOpen={showTippingModal} onClose={function() { setShowTippingModal(false); }} recipient={{ id: (room && room.host_id) }} roomId={roomId} />}
      {roomId && <LiveAuctionWidget creatorId={(room && room.host_id) || (user && user.id)} roomId={roomId} isCreator={isHost} currentUser={user} />}
      <MerchWidget />
      <NotificationBell />
      {roomId && <PKBattleInterface roomId={roomId} />}
      {roomId && <CoStreamPanel roomId={roomId} />}
      {isHost && roomId && <CollaborativeWhiteboard roomId={roomId} />}
      {roomId && (user && user.id) && <PointsEarnWidget userId={user.id} creatorId={(room && room.host_id) || (user && user.id)} roomId={roomId} isHost={isHost} />}
      {isHost && roomId && <RedemptionQueue creatorId={(room && room.host_id) || (user && user.id)} roomId={roomId} />}
      {roomId && <RewardShop creatorId={(room && room.host_id) || (user && user.id)} roomId={roomId} currentUser={user} />}
      {!isHost && (user && user.id) && <ViewerLoyaltyCard userId={user.id} creatorId={(room && room.host_id) || (user && user.id)} compact={true} />}
      {roomId && <GreenroomQueue roomId={roomId} isHost={isHost} />}
      {isHost && <StreamingPresets onApply={function() {}} />}
      {roomId && <EmbedPlayer roomId={roomId} creatorName={(user && user.full_name) || ''} streamTitle={(room && room.title) || 'Greenroom'} viewerCount={participants.length} />}
      <LiveTranslationWidget chatMessage={null} onTranslation={function() {}} />
      {isHost && (user && user.id) && <RecordingManager userId={user.id} />}
      {isHost && <OBSBridge />}
      <ZEGOMobileAppBanner />
      {isHost && roomId && <AutomatedClipGenerator streamSession={{room_id: roomId}} isLive={roomId != null} />}
      {roomId && <InteractivePollWidget roomId={roomId} isHost={isHost} />}
      {isHost && <StreamMetadataEditor initialTitle={(room && room.title) || 'Greenroom'} initialCategory={'entertainment'} />}
      {isHost && <StreamerMonetizationCenter />}
      {!isHost && showGiftShop && roomId && <AnimatedGiftShop recipientId={(room && room.host_id) || (user && user.id)} roomId={roomId} onClose={function() { setShowGiftShop(false); }} />}
      {isHost && (user && user.id) && <VirtualGoodsStore userId={user.id} />}
      {isHost && <SoundAlertsManager creatorId={(room && room.host_id) || (user && user.id)} />}
      <ShareToSocial content={{ title: (room && room.title) || 'Green Room on SeeWhy LIVE', url: window.location.href }} />
      {isHost && roomId && (user && user.id) && <VideoShortRecorder roomId={roomId} creatorId={user.id} />}
      {isHost && <BroadcastAnalyticsDashboard streamSession={room || null} isLive={roomId != null} />}
      {isHost && roomId && <AutomatedHighlightReels streamSession={{room_id: roomId}} />}
      {roomId && <PerformanceDashboard roomId={roomId} sessionId={roomId} />}
      <StreamHealthDashboard isLive={roomId != null} />
      {!isHost && roomId && <QuickTip recipientId={(room && room.host_id) || (user && user.id)} recipientName={''} onTipSent={function(amount) { setTipTotal(function(t) { return t + Math.floor(amount || 0); }); }} />}
      {isHost && <LowerThirdsBanner onBannerChange={function(b) { if (roomId) fetch(API_BASE + '/streams/' + encodeURIComponent(roomId), { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ title: b.text }) }).catch(function() {}); }} />}
      {isHost && <SceneSwitcher activeScene={activeScene} onSceneChange={function(s) { setActiveScene(s); if ((s === 'screen' || s === 'pip') && !isSharing) handleStartShare(); else if (s === 'camera' && isSharing) handleStopShare(); }} />}
      <NotificationHub />
      {isHost && <SoundboardWidget isVisible={true} />}
      {isHost && roomId && <RaidPanelButton room={room} currentUser={user} isHost={isHost} triggerOpen={raidTick} />}
      {roomId && <LiveAudiencePulse roomId={roomId} isHost={isHost} viewerCount={participants.length} />}
      {roomId && <StreamAnalyticsDashboard roomId={roomId} />}
      {isHost && roomId && <AIStreamSummary roomId={roomId} isHost={isHost} streamTitle={(room && room.title) || ''} viewerCount={participants.length} elapsedSeconds={elapsed} />}
      {isHost && <ChatModeration collapsed={true} />}
      <BrandChyron />
      {!isHost && showWhisperPanel && roomId && (user && user.id) && <WhisperPanel roomId={roomId} currentUser={user} recipientId={(room && room.host_id) || (user && user.id)} recipientName={''} onClose={function() { setShowWhisperPanel(false); }} />}
      {roomId && <RealtimeLeaderboard roomId={roomId} creatorId={(room && room.host_id) || (user && user.id)} />}
      {showViewerControls && roomId && <ViewerControlsPanel roomId={roomId} currentUser={user} onClose={function() { setShowViewerControls(false); }} />}
      {roomId && (user && user.id) && <VirtualCurrencyTips roomId={roomId} creatorId={(room && room.host_id) || (user && user.id)} currentUser={user} isHost={isHost} />}
      {roomId && <GoldenWall roomId={roomId} />}
      {isHost && roomId && (user && user.id) && <ClipCreator roomId={roomId} creatorId={user.id} streamTitle={(room && room.title) || ''} elapsedSeconds={elapsed} currentUser={user} />}
      {isHost && roomId && (user && user.id) && showClipCreator && <ClipCreatorSheet roomId={roomId} sessionId={roomId} creatorId={user.id} elapsedSeconds={elapsed} roomTitle={(room && room.title) || ''} onClose={function() { setShowClipCreator(false); }} />}
      {isHost && roomId && (user && user.id) && <StreamHighlightCapture roomId={roomId} sessionId={roomId} creatorId={user.id} elapsedSeconds={elapsed} isHost={isHost} />}
      {isHost && roomId && <QuickPollLauncher roomId={roomId} hostId={(user && user.id)} isHost={isHost} triggerOpen={pollTick} />}
      {!isHost && roomId && (room && room.host_id) && <GiftTray roomId={roomId} currentUser={user} recipientId={room.host_id} />}
      {isHost && room && <RoomBrandingEditor roomData={room} onBrandingChange={function(b) { if (roomId) fetch(API_BASE + '/streams/' + encodeURIComponent(roomId), { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ title: b.title }) }).catch(function() {}); }} isHost={true} />}
      <HostAlertCenter />
      {roomId && <AICopilotSidebar roomId={roomId} isHost={isHost} viewerCount={participants.length} />}
      {isHost && roomId && <EnhancedPollingSystem roomId={roomId} hostId={(room && room.host_id) || (user && user.id)} isHost={isHost} />}
      {roomId && (user && user.id) && <SuperChatBar roomId={roomId} currentUser={user} recipientId={(room && room.host_id) || (user && user.id)} recipientName={''} />}
      {(user && user.id) && <SwanyBotEnhanced userId={user.id} conversationId={null} onContextReady={function() {}} />}
      {isHost && <LocalVideoTile stream={previewStream} audioEnabled={deviceState.micOn} videoEnabled={deviceState.cameraOn} userName={(user && user.full_name) || ''} isHost={isHost} />}
      {isHost && <OctagonalVideoWindow title={'My Camera'} isMuted={!deviceState.micOn} isVideoOff={!deviceState.cameraOn} onMicToggle={function() { setDeviceState(function(prev) { return Object.assign({}, prev, { micOn: !prev.micOn }); }); }} onVideoToggle={function() { setDeviceState(function(prev) { return Object.assign({}, prev, { cameraOn: !prev.cameraOn }); }); }} />}
      {isHost && <AudioPanel micMuted={!deviceState.micOn} onMicToggle={function() { setDeviceState(function(prev) { return Object.assign({}, prev, { micOn: !prev.micOn }); }); }} participants={participants} />}
      {isHost && <EvmuxWebSource isActive={showEvmux} onClose={function() { setShowEvmux(false); }} />}
      {roomId && <LivePollOverlay roomId={roomId} currentUser={user} isHost={isHost} position={'bottom-left'} />}
      {isHost && <StripeConnectButton creatorId={(room && room.host_id) || (user && user.id)} />}
      {!isHost && (user && user.id) && <StripeSubscribeButton creatorId={(room && room.host_id) || (user && user.id)} creatorName={''} currentUserId={user.id} />}
      {<SubscriptionTiers communityId={null} userId={(user && user.id)} />}
      {room && <WatchPartyAnalytics party={room} members={participants} pollCount={0} reactionCount={0} />}
      {roomId && (user && user.id) && <ZEGOGuestJoin roomId={roomId} userId={user.id} userName={(user && user.full_name) || ''} onJoined={function() { toast.success('Joined stream successfully!'); }} />}
      {roomId && <PaymentMethodSelector creatorId={(room && room.host_id) || (user && user.id)} roomId={roomId} onPaymentComplete={function() { toast.success('Payment complete!'); }} />}
      {isHost && <CreatorTierManager creatorId={(room && room.host_id) || (user && user.id)} />}
      {(user && user.id) && <TierBadge tier={null} size={'sm'} showName={false} />}
      {(user && user.id) && <LoyaltyBadge userId={user.id} creatorId={(room && room.host_id) || (user && user.id)} />}
      {roomId && isHost && <GuestInviteGenerator roomId={roomId} isHost={isHost} />}
      {roomId && <GuestGrid participants={participants} isHost={isHost} onInvite={function() { navigator.clipboard.writeText(window.location.href).then(function() { toast.success('Invite link copied!'); }).catch(function() {}); }} hostId={(user && user.id)} />}
      {isHost && roomId && <EnhancedRoomControls isHost={isHost} roomData={room} micMuted={!deviceState.micOn} onMicToggle={function() { setDeviceState(function(prev) { return Object.assign({}, prev, { micOn: !prev.micOn }); }); }} onAudioSettingsChange={function(s) { if (s.noiseSuppression !== undefined) setNoiseCancel(s.noiseSuppression); if (s.echoCancellation !== undefined) setEchoCancel(s.echoCancellation); }} />}
      <CollabPlaylist isHost={isHost} currentUser={user} onPlayVideo={function(url) { if (isHost && roomId) fetch(API_BASE + '/streams/' + encodeURIComponent(roomId), { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ video_url: url }) }).catch(function() {}); }} />
      <YouTubeDiscovery />
      <ActivitySidebar isOpen={showActivitySidebar} onClose={function() { setShowActivitySidebar(false); }} />
      {showGlobalSearch && <GlobalSearch onClose={function() { setShowGlobalSearch(false); }} />}
      {roomId && <PayPerViewGate roomId={roomId} ppvPrice={4.99} onPurchase={function() { toast.success('Content unlocked!'); }} />}
      <PaywallGate isHost={isHost} streamTitle={(room && room.title) || ''} onUnlock={function() {}} isUnlocked={true} />
      {roomId && <SubscriptionGate creatorId={(room && room.host_id) || (user && user.id)} roomId={roomId} />}
      {showModerationAppeal && roomId && <ModerationAppealPanel flagId={null} messageId={null} roomId={roomId} onClose={function() { setShowModerationAppeal(false); }} />}
      {isHost && (user && user.id) && <GuestDestinationsPanel participantUserId={user.id} guestName={(user && user.full_name) || ''} />}
      {isHost && <GuestStreamingPermissions participant={null} isHost={isHost} onPermissionChange={function() { toast.success('Permissions updated'); }} />}
      {isHost && roomId && <MultiStreamConfig roomId={roomId} isHost={isHost} />}
      {roomId && <VdoNinjaGuestLink roomId={roomId} />}
      <WebRTCSetupBanner error={null} audioEnabled={deviceState.micOn} videoEnabled={deviceState.cameraOn} onRetry={function() { setDeviceRetryKey(function(k) { return k + 1; }); }} />
      {isHost && roomId && <WebhookHooks roomId={roomId} isHost={isHost} />}
      {isHost && <PKBattleSoundboard battleId={roomId} isBattleActive={roomId != null} />}
      <PanelMusicPlayer />
      {isHost && roomId && <PollLaunchBar roomId={roomId} hostId={(user && user.id)} activePoll={activePoll} isHost={isHost} />}
      {room && <PreStreamCountdown room={room} currentUser={user} onGoLive={function() { if (isHost) hostReadyMut.mutate(); }} />}
      <PrivatePanel isHost={isHost} currentUser={user} />
      {roomId && <StreamChatbot roomId={roomId} isHost={isHost} elapsedSeconds={elapsed} hostName={(user && user.full_name) || ''} room={room} />}
      {roomId && <StreamEventBus roomId={roomId} isHost={isHost} sessionId={roomId} onViewerUpdate={setBusViewerCount} onTipReceived={function(msg) { setTipTotal(function(t) { return t + Math.floor((msg && msg.tip_amount) || 0); }); }} onMessageReceived={function(msg) { if ((msg && msg.content)) { setLastChatMsg(msg.content); setLastChatMsgObj(msg); } }} />}
      {roomId && <TippingOverlay roomId={roomId} creatorId={(room && room.host_id) || (user && user.id)} isVisible={true} />}
      {roomId && <UnifiedChat roomId={roomId} currentUser={user} isHost={isHost} />}
      {isHost && roomId && <AIPersonaCustomizer roomId={roomId} sessionId={roomId} onCustomized={function() { toast.success('AI persona configured!'); }} />}
      {isHost && <AudioMixer micMuted={!deviceState.micOn} onMicToggle={function() { setDeviceState(function(prev) { return Object.assign({}, prev, { micOn: !prev.micOn }); }); }} />}
      {isHost && <EnhancedAudioMixer micMuted={!deviceState.micOn} onMicToggle={function() { setDeviceState(function(prev) { return Object.assign({}, prev, { micOn: !prev.micOn }); }); }} onAudioSettingsChange={function(s) { if (s.noiseSuppression !== undefined) setNoiseCancel(s.noiseSuppression); if (s.echoCancellation !== undefined) setEchoCancel(s.echoCancellation); }} />}
      {isHost && <ScreenSharePanel isSharing={isSharing} onStartShare={handleStartShare} onStopShare={handleStopShare} />}
      {roomId && <AuraEmotionDisplay roomId={roomId} sessionId={roomId} auraPersona={'hype'} />}
      {roomId && <BattleScoreboard roomId={roomId} />}
      {roomId && (user && user.id) && <EnhancedStreamChat roomId={roomId} userId={user.id} userName={(user && user.full_name) || ''} userRole={isHost ? 'host' : 'viewer'} />}
      <GlobalChatWidget />
      {isHost && roomId && <GuestConnector roomId={roomId} roomName={''} />}
      {roomId && <InteractivePollingSystem roomId={roomId} isHost={isHost} currentUser={user} />}
      {roomId && <LeaderboardPanel roomId={roomId} />}
      {roomId && <MobileStreamControls micMuted={!deviceState.micOn} onMicToggle={function() { setDeviceState(function(prev) { return Object.assign({}, prev, { micOn: !prev.micOn }); }); }} onReact={function(emoji) { setReactEmoji({ emoji: emoji, ts: Date.now() }); }} onQuickTip={function() { if (!isHost) setShowTippingModal(true); }} onWebSource={isHost ? function() { setShowEvmux(true); } : undefined} onClip={isHost ? function() { setShowClipCreator(true); } : undefined} onPoll={isHost ? function() { setPollTick(function(t) { return t + 1; }); } : undefined} onRaid={isHost ? function() { setRaidTick(function(t) { return t + 1; }); } : undefined} roomId={roomId} />}
      {(user && user.id) && <PointsNotification userId={user.id} />}
      {roomId && (user && user.id) && <EngagementBadgesDisplay roomId={roomId} userId={user.id} creatorId={(room && room.host_id) || (user && user.id)} />}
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
      <StreamGoals isHost={isHost} currentTips={tipTotal} currentSubs={subCount} currentViewers={Math.max(busViewerCount, participants.length)} />
      <ViewerCount count={Math.max(busViewerCount, participants.length)} peakViewers={peakViewers} />
      <AuraPanel roomId={roomId} isHost={isHost} streamTitle={(room && room.title) || ''} viewerCount={participants.length} isLive={roomId != null} userTier="free" />
      {isHost && roomId && <LivePoll roomId={roomId} isHost={isHost} />}
      {roomId && user && <RoomReactionOverlay roomId={roomId} currentUser={user} triggerReact={reactEmoji} />}
    </div>
  );
}
