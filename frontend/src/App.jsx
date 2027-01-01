import React, { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import { reportVisit } from './visitSource.js';
import LoanActivityCard from './components/LoanActivityCard.jsx';
import { currentSource } from './viewerSource.js';
import { getSocket, setRejoinPayload, onReconnectCallback } from './socket.js';
import { SOUNDS, playSound } from './utils/soundFx.js';
import { creatorCents, platformCents } from './platformConfig.js';
import { cleanName, isRealName, savedName } from './displayName.js';
import { usePushNotifications } from './usePushNotifications.js';
import rtcManager from './webrtc.js';
import { markJoined, startNetReporter } from './netStats.js';
import { getViewMode, isPairScreen } from './roomSync.js';
import { loadStripe } from '@stripe/stripe-js/pure';  // pure: no script until loadStripe() runs
import { Elements, CardElement, useStripe, useElements } from '@stripe/react-stripe-js';
import { TourModal } from './design/ui.jsx';
import { injectMotion } from './design/theme.js';

/* Always-loaded: default tab + persistent overlays */
// The live room is the biggest screen: loaded on its own, and fetched in the
// background right after the first paint so opening a room stays instant.
var loadLiveRoom = function() { return import('./components/LiveRoomPage.jsx'); };
var LiveRoomPage = React.lazy(loadLiveRoom);
if (typeof window !== 'undefined') {
  var _warmRoom = function() { loadLiveRoom().catch(function() {}); };
  if (window.requestIdleCallback) window.requestIdleCallback(_warmRoom, { timeout: 2500 }); else setTimeout(_warmRoom, 1200);
}
var ROOM_FALLBACK = <div data-testid="room-loading" style={{ minHeight: '60dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', fontSize: 14 }}>Opening the room…</div>;
import Toasts from './components/Toasts.jsx';
import { Toaster } from 'sonner';
import SelectSheet from './components/SelectSheet.jsx';
import PullToRefresh from './components/PullToRefresh.jsx';
import Ticker from './components/Ticker.jsx';
import BrandChyron from './components/BrandChyron.jsx';
import MobileNavBar from './components/MobileNavBar.jsx';
import { NAV_GROUPS, groupOf, visibleTabs } from './design/navGroups.js';
import { getFocus, setFocus } from './templates.js';
import Icon from './components/Icon.jsx';
import { isStoreApp } from './storeApp.js';
import * as storeNav from './storeNav.js';
var PlansTab = React.lazy(function() { return import('./components/growth/PlansTab.jsx'); });
var PromoteTab = React.lazy(function() { return import('./components/growth/PromoteTab.jsx'); });
var ReleaseLinksTab = React.lazy(function() { return import('./components/growth/ReleaseLinksTab.jsx'); });
var AutopilotTab = React.lazy(function() { return import('./components/autopilot/AutopilotTab.jsx'); });
var VideoMakerTab = React.lazy(function() { return import('./components/videomaker/VideoMakerTab.jsx'); });
var AffiliatesTab = React.lazy(function() { return import('./components/growth/AffiliatesTab.jsx'); });
var TwistVote = React.lazy(function() { return import('./components/TwistVote.jsx'); });
var GrowthAdminTab = React.lazy(function() { return import('./components/growth/GrowthAdminTab.jsx'); });
import HelpAssistant from './components/HelpAssistant.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import Login from './components/Login.jsx';
import WelcomeCard from './components/WelcomeCard.jsx';
import JoinWithCode from './components/JoinWithCode.jsx';
import { linkSignIn, saveSession, clearSession, existingSession } from './session.js';
import ReadyCheckSheet from './components/ReadyCheckSheet.jsx';
import WelcomeAudio from './components/WelcomeAudio.jsx';
import AgeGate from './components/AgeGate.jsx';
import LoveTap from './components/LoveTap.jsx';
import StreamGoalBar from './components/StreamGoalBar.jsx';
import WhatsNew, { shouldShowWhatsNew } from './components/WhatsNew.jsx';
import LockedDoor from './components/LockedDoor.jsx';
import { inviteFromUrl } from './roomInvite.js';
import MiniAudioPlayer, { miniAudioEnabled } from './components/MiniAudioPlayer.jsx';
import { swipeDirection, neighborTab } from './design/gestures.js';
import * as producerMode from './producerMode.js';
import { pendingChat, receiveChat, failChat, dropNewestPending, removeLocal } from './optimistic.js';
import { ensureMotion, reducedMotion } from './motion.js';
import PaidTicket from './components/PaidTicket.jsx';
import PasteKeyButton from './components/PasteKeyButton';
import { cleanKey } from './clipboard';
/* Conditionally-shown overlays — lazy-split so they don't bloat the initial bundle */
var GiftLeaderboardOverlay = React.lazy(function() { return import('./components/GiftLeaderboardOverlay.jsx'); });
var DonationAlert          = React.lazy(function() { return import('./components/DonationAlert.jsx'); });
var GoLiveWizard           = React.lazy(function() { return import('./components/GoLiveWizard.jsx'); });

/* Lazy-loaded tabs — each splits into its own chunk */
var FadesTab            = React.lazy(function() { return import('./components/FadesTab.jsx'); });
var BrandingTab         = React.lazy(function() { return import('./components/BrandingTab.jsx'); });
var EmbedTab            = React.lazy(function() { return import('./components/EmbedTab.jsx'); });
var SwanyBotTab         = React.lazy(function() { return import('./components/SwanyBotTab.jsx'); });
var AnalyticsTab        = React.lazy(function() { return import('./components/AnalyticsTab.jsx'); });
var RTMPFanoutTab       = React.lazy(function() { return import('./components/RTMPFanoutTab.jsx'); });
var PushStreamTab       = React.lazy(function() { return import('./components/PushStreamTab.jsx'); });
var ClipEngineTab       = React.lazy(function() { return import('./components/ClipEngineTab.jsx'); });
var WatchPartyTab       = React.lazy(function() { return import('./components/WatchPartyTab.jsx'); });
var GreenRoomTab        = React.lazy(function() { return import('./components/GreenRoomTab.jsx'); });
var InsForgeTab         = React.lazy(function() { return import('./components/InsForgeTab.jsx'); });
var AnalyticsDeepDiveTab= React.lazy(function() { return import('./components/AnalyticsDeepDiveTab.jsx'); });
var ScheduleTab         = React.lazy(function() { return import('./components/ScheduleTab.jsx'); });
var WashingtonClassicTab= React.lazy(function() { return import('./components/WashingtonClassicTab.jsx'); });
var MonetizeTab         = React.lazy(function() { return import('./components/MonetizeTab.jsx'); });
var AuraTab             = React.lazy(function() { return import('./components/AuraTab.jsx'); });
var SwanAITab           = React.lazy(function() { return import('./components/SwanAITab.jsx'); });
var AvatarHubTab        = React.lazy(function() { return import('./components/AvatarHubTab.jsx'); });
var MusicStudioTab      = React.lazy(function() { return import('./components/MusicStudioTab.jsx'); });
var MusicVideoTab       = React.lazy(function() { return import('./components/MusicVideoTab.jsx'); });
var RemixStudioTab      = React.lazy(function() { return import('./components/RemixStudioTab.jsx'); });
var NewsletterTab       = React.lazy(function() { return import('./components/NewsletterTab.jsx'); });
var CreatorDiscoveryTab = React.lazy(function() { return import('./components/CreatorDiscoveryTab.jsx'); });
var LeaderboardPage     = React.lazy(function() { return import('./pages/Leaderboard.jsx'); });
var PKBattleArenaPage   = React.lazy(function() { return import('./pages/PKBattleArena.jsx'); });
var StateRankingsTab    = React.lazy(function() { return import('./components/StateRankingsTab.jsx'); });
var ShowcaseTab         = React.lazy(function() { return import('./components/ShowcaseTab.jsx'); });
var UploadTab           = React.lazy(function() { return import('./components/UploadTab.jsx'); });
var OverlayTab          = React.lazy(function() { return import('./components/OverlayTab.jsx'); });
var PortalTab           = React.lazy(function() { return import('./components/PortalTab.jsx'); });
var CollabTab           = React.lazy(function() { return import('./components/CollabTab.jsx'); });
var AutomationsTab      = React.lazy(function() { return import('./components/AutomationsTab.jsx'); });
var MerchTab            = React.lazy(function() { return import('./components/MerchTab.jsx'); });
var ReplayTab           = React.lazy(function() { return import('./components/ReplayTab.jsx'); });
var MCPTab              = React.lazy(function() { return import('./components/MCPTab.jsx'); });
var GuardianTab         = React.lazy(function() { return import('./components/GuardianTab.jsx'); });
var SocialShareTab      = React.lazy(function() { return import('./components/SocialShareTab.jsx'); });
var DiscoverTab         = React.lazy(function() { return import('./components/DiscoverTab.jsx'); });
var CreatorProfileTab   = React.lazy(function() { return import('./components/CreatorProfileTab.jsx'); });
var SettingsTab         = React.lazy(function() { return import('./components/SettingsTab.jsx'); });
var PKBattleTab         = React.lazy(function() { return import('./components/PKBattleTab.jsx'); });
var VODLibraryTab       = React.lazy(function() { return import('./components/VODLibraryTab.jsx'); });
var TemplatesTab        = React.lazy(function() { return import('./components/TemplatesTab.jsx'); });
var ReplaySalesTab      = React.lazy(function() { return import('./components/ReplaySalesTab.jsx'); });
var CreatorTipsTab      = React.lazy(function() { return import('./components/CreatorTipsTab.jsx'); });
var LiveStreamHubTab    = React.lazy(function() { return import('./components/LiveStreamHubTab.jsx'); });
var AudioStageTab       = React.lazy(function() { return import('./components/AudioStageTab.jsx'); });
var SoundBoardTab       = React.lazy(function() { return import('./components/SoundBoardTab.jsx'); });
var TriviaTab           = React.lazy(function() { return import('./components/TriviaTab.jsx'); });
var PanelGrid           = React.lazy(function() { return import('./components/panel/PanelGrid.jsx'); });
var LiveSyncTab         = React.lazy(function() { return import('./components/LiveSyncTab.jsx'); });
var PlatformHealthTab   = React.lazy(function() { return import('./components/PlatformHealthTab.jsx'); });
var CreatorDashboard    = React.lazy(function() { return import('./components/CreatorDashboard.jsx'); });
var DesktopStudioTab   = React.lazy(function() { return import('./components/DesktopStudioTab.jsx'); });
var AdminDashboard     = React.lazy(function() { return import('./components/AdminDashboard.jsx'); });
var ReferralTab        = React.lazy(function() { return import('./components/ReferralTab.jsx'); });
var BlocksTab          = React.lazy(function() { return import('./components/BlocksTab.jsx'); });
var DMTab              = React.lazy(function() { return import('./components/DMTab.jsx'); });
var ScheduledRoomsTab  = React.lazy(function() { return import('./components/ScheduledRoomsTab.jsx'); });
var AccessibilityTab   = React.lazy(function() { return import('./components/AccessibilityTab.jsx'); });
var SupportTab         = React.lazy(function() { return import('./components/SupportTab.jsx'); });
import LegalFooter from './components/LegalFooter.jsx';
import ShowReadyCard from './components/ShowReadyCard.jsx';

// The room this page is in: the one in the link (?room=), else the main room.
// Every creator has their own room (GET /api/rooms/mine); a creator who opens
// the app without a room link is taken to theirs before joining.
var MAIN_ROOM_ID = '6990f5f2-4823-453e-a1fc-dc9d00000000';
var ROOM_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
function roomFromUrl() {
  try { var r = new URLSearchParams(window.location.search).get('room'); return r && ROOM_ID_RE.test(r) ? r : null; } catch (e) { return null; }
}
function roomHref(id) {
  var q = new URLSearchParams(window.location.search);
  if (id === MAIN_ROOM_ID) q.delete('room'); else q.set('room', id);
  var qs = q.toString();
  return window.location.pathname + (qs ? '?' + qs : '') + window.location.hash;
}
function fetchMyRoom() {
  var t = ''; try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  if (!t) return Promise.resolve(null);
  return fetch('/api/rooms/mine', { headers: { Authorization: 'Bearer ' + t } })
    .then(function(r) { return r.ok ? r.json() : null; })
    .then(function(d) {
      var id = d && d.roomId && ROOM_ID_RE.test(d.roomId) ? d.roomId : null;
      // Remembered so this page can tell "my own room" from a room link someone shared.
      if (id) { try { localStorage.setItem('sw_my_room', id); } catch (e) {} }
      return id;
    }, function() { return null; });
}
var URL_ROOM = roomFromUrl();
var APP_ID = URL_ROOM || MAIN_ROOM_ID;
// Resolves when this page may join APP_ID. A creator without a room link is
// sent to their own room instead (the page navigates away, so it never resolves).
var HOME_READY = (function() {
  var role = ''; try { role = localStorage.getItem('sw_role') || ''; } catch (e) {}
  if (URL_ROOM || role !== 'host') return Promise.resolve();
  return fetchMyRoom().then(function(mine) {
    if (mine && mine !== APP_ID) { window.location.replace(roomHref(mine)); return new Promise(function() {}); }
  });
})();
// Invite key from a locked room's invite link (?invite=), sent with every join.
var INVITE_KEY = inviteFromUrl();
// Multi-device views (Phase 2): ?view=stage (TV / projector board),
// ?view=control (phone remote), ?pair (TV pairing code entry).
var VIEW_MODE = getViewMode();
var PAIR_MODE = isPairScreen();
// A creator's twist poll, opened from its share link: /?twist=<episodeId>
var TWIST_ID = (function() {
  try { var t = new URLSearchParams(window.location.search).get('twist'); return t && /^[A-Za-z0-9_-]{1,64}$/.test(t) ? t : null; } catch (e) { return null; }
})();
var ControlPanel = React.lazy(function() { return import('./components/ControlPanel.jsx'); });
var PairScreen   = React.lazy(function() { return import('./components/PairScreen.jsx'); });
var TABS = [
  { id: 'room',      label: '🎙 ROOM' },
  { id: 'fades',     label: '⚡ FADES' },
  { id: 'brand',     label: '🎨 BRAND' },
  { id: 'embed',     label: '🎬 EMBED' },
  { id: 'bot',       label: '🤖 SWANYBOT' },
  { id: 'data',      label: '📊 DATA' },
  { id: 'analytics', label: '📊 STATS', roles: ['host', 'cohost'] },
  { id: 'keys',      label: '🔑 KEYS' },
  { id: 'fanout',   label: '📡 FANOUT' },
  { id: 'push',     label: '📺 PUSH' },
  { id: 'clips',    label: '🎞 CLIPS' },
  { id: 'watch',    label: '📺 WATCH' },
  { id: 'stage',    label: '🎙 STAGE' },
  { id: 'sfx',      label: '🎚 SFX' },
  { id: 'trivia',   label: '🎯 TRIVIA' },
  { id: 'green',    label: '🟢 GREEN' },
  { id: 'forge',    label: '⚙️ FORGE' },
  { id: 'deepdata', label: '📊 DEEP' },
  { id: 'schedule', label: '📅 SCHED' },
  { id: 'classic',  label: '🎲 DC' },
  { id: 'money',    label: '💰 MONEY' },
  { id: 'aura',      label: '🤖 AURA' },
  { id: 'swanai',    label: '🎯 SWANAI' },
  { id: 'avatar',    label: '🎭 AVATAR' },
  { id: 'music',     label: '🎵 STUDIO' },
  { id: 'musicvid',  label: '🎬 MV GEN' },
  { id: 'remix',     label: '🪄 REMIX' },
  { id: 'discover',  label: '🔭 DISCOVER' },
  { id: 'creators',  label: '🔭 CREATORS' },
  { id: 'leaderboard', label: '🏅 LEADERBOARD' },
  { id: 'pkbattle-arena', label: '⚔️ PK ARENA' },
  { id: 'rankings',  label: '🏅 RANKS' },
  { id: 'showcase',  label: '🏆 SHOWCASE' },
  { id: 'upload',    label: '📤 UPLOAD' },
  { id: 'overlay',   label: '🎬 OVERLAY' },
  { id: 'portal',    label: '🌐 PORTAL' },
  { id: 'collab',    label: '🤝 COLLAB' },
  { id: 'n8n',       label: '⚙ N8N' },
  { id: 'merch',     label: '👕 MERCH' },
  { id: 'replay',    label: '▶ REPLAY' },
  { id: 'replaysales', label: '🎬 RECORDINGS' },
  { id: 'mcp',       label: '🔌 MCP' },
  { id: 'guardian',  label: '🛡 GUARDIAN' },
  { id: 'share',     label: '📡 SHARE' },
  { id: 'newsletter', label: '✉️ NEWSLETTER' },
  { id: 'battles',   label: '⚡ BATTLES' },
  { id: 'vod',       label: '🎬 VOD' },
  { id: 'profile',   label: '👤 PROFILE' },
  { id: 'settings',  label: '⚙ SETTINGS' },
  { id: 'tips',      label: '💡 TIPS' },
  { id: 'templates', label: '🧩 TEMPLATES' },
  { id: 'streams',   label: '📡 STREAMS' },
  { id: "panel", label: "Panel Studio" },
  { id: "watchparty", label: "Watch Party" },
  { id: "vsbattle", label: "VS Battle" },
  { id: "livesync", label: "Live Sync" },
  { id: "health", label: "Platform Health" },
  { id: 'desktop-studio', label: '🖥 DESKTOP STUDIO' },
  { id: 'admin-dash', label: '🔐 ADMIN', roles: ['admin'] },
  { id: 'referral',  label: '🔗 REFERRAL' },
  { id: 'blocks',    label: '🚫 BLOCKS' },
  { id: 'dms',       label: '💬 DMS' },
  { id: 'upcoming',  label: '📅 UPCOMING' },
  { id: 'a11y',      label: '♿ ACCESS' },
  { id: 'support',   label: '📮 SUPPORT' },
];

function CountdownClock({ targetTs }) {
  var [secs, setSecs] = React.useState(Math.max(0, Math.floor(targetTs - Date.now() / 1000)));
  React.useEffect(function() {
    var id = setInterval(function() {
      setSecs(Math.max(0, Math.floor(targetTs - Date.now() / 1000)));
    }, 1000);
    return function() { clearInterval(id); };
  }, [targetTs]);
  var h = Math.floor(secs / 3600);
  var m = Math.floor((secs % 3600) / 60);
  var s = secs % 60;
  var pad = function(n) { return n < 10 ? '0' + n : String(n); }
  return (
    <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 24, color: 'var(--text)', letterSpacing: 2, marginTop: 4 }}>
      {pad(h)}:{pad(m)}:{pad(s)}
    </div>
  );
}




/* ===== PLATFORM HEALTH MONITOR ===== */
function PlatformHealthMonitor() {
  var checks = [
    {id:"server", label:"VPS Server", url:"/api/n8n/ping", key:"pong"},
    {id:"hls", label:"HLS Stream", url:"https://seewhylive.online/hls/live/index.m3u8", key:null},
    {id:"n8n", label:"n8n Automation", url:"https://n8n.srv1587098.hstgr.cloud/healthz", key:null},
  ];

  var statusState = useState({});
  var statuses = statusState[0];
  var setStatuses = statusState[1];
  var lastCheckState = useState(null);
  var lastCheck = lastCheckState[0];
  var setLastCheck = lastCheckState[1];
  var loadingState = useState(false);
  var loading = loadingState[0];
  var setLoading = loadingState[1];
  var socketState = useState(null);
  var socketInfo = socketState[0];
  var setSocketInfo = socketState[1];

  var runChecks = async function() {
    setLoading(true);
    var next = {};
    for (var i = 0; i < checks.length; i++) {
      var check = checks[i];
      try {
        var r = await fetch(check.url, { signal: AbortSignal.timeout(5000) });
        if (check.key) {
          var d = await r.json();
          next[check.id] = d[check.key] ? "ok" : "error";
        } else {
          next[check.id] = r.ok || r.status === 200 || r.status === 404 ? "ok" : "error";
        }
      } catch(e) {
        next[check.id] = "error";
      }
    }
    // Get socket client count
    try {
      var hr = await fetch("/api/n8n/health");
      var hd = await hr.json();
      setSocketInfo(hd);
    } catch(e) {}
    setStatuses(next);
    setLastCheck(new Date().toLocaleTimeString());
    setLoading(false);
  }

  useEffect(function() { runChecks(); }, []);

  var metrics = [
    {label:"Stream ID", value:"6991033b"},
    {label:"RTMP Ingest", value:"rtmp://seewhylive.online/live"},
    {label:"HLS Playback", value:"seewhylive.online/hls/live"},
    {label:"VDO Room", value:"SeeWhy_6991033b"},
    {label:"n8n Webhooks", value:"seewhylive.online/api/n8n"},
    {label:"Supabase", value:"rxlgywvfclyjdfyvfvyc"},
  ];

  var endpoints = [
    {method:"GET", path:"/api/n8n/ping", desc:"Server heartbeat"},
    {method:"POST", path:"/api/n8n/stream-live", desc:"Stream start alert"},
    {method:"POST", path:"/api/n8n/gem-transaction", desc:"Gem send + 90/10 split"},
    {method:"POST", path:"/api/n8n/guardian-flag", desc:"Auto-moderation action"},
    {method:"POST", path:"/api/n8n/battle-result", desc:"Battle outcome broadcast"},
    {method:"POST", path:"/api/n8n/viewer-milestone", desc:"Viewer count celebration"},
  ];

  var pillColor = {ok:"#3C5C2A", error:"#5C2A2A", unknown:"#2A2A30"};
  var pillText = {ok:"#7AD45A", error:"#C06060", unknown:"var(--muted)"};

  return React.createElement("div",{style:{color:"#EDE7D9"}},
    React.createElement("div",{style:{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14}},
      React.createElement("h2",{style:{margin:0,color:"var(--gold)",fontSize:22}},"Platform Health"),
      React.createElement("div",{style:{display:"flex",gap:8,alignItems:"center"}},
        lastCheck?React.createElement("span",{style:{fontSize: 11,color:"var(--muted)"}},"Last check: "+lastCheck):null,
        React.createElement("button",{onClick:runChecks,disabled:loading,style:{background:"var(--gold)",color:"#0B0B0D",border:"none",borderRadius:4,padding:"7px 14px",fontWeight:700,fontSize:12,cursor:"pointer"}},loading?"Checking...":"Run Checks"))),

    React.createElement("div",{style:{display:"flex",gap:10,marginBottom:14,flexWrap:"wrap"}},
      checks.map(function(c){
        var s = statuses[c.id] || "unknown";
        return React.createElement("div",{key:c.id,style:{flex:"1 1 140px",background:pillColor[s],border:"1px solid #2A2A30",borderRadius:6,padding:12,textAlign:"center"}},
          React.createElement("div",{style:{fontSize:18,marginBottom:4}},s==="ok"?"\u2705":s==="error"?"\u274C":"\u23F3"),
          React.createElement("div",{style:{fontSize:12,fontWeight:700,color:pillText[s]}},c.label),
          React.createElement("div",{style:{fontSize: 11,color:"var(--muted)",marginTop:2}},s.toUpperCase()));
      }),
      socketInfo?React.createElement("div",{style:{flex:"1 1 140px",background:"#1A2A1A",border:"1px solid #3C5C2A",borderRadius:6,padding:12,textAlign:"center"}},
        React.createElement("div",{style:{fontSize:18,marginBottom:4}},"\uD83D\uDD0C"),
        React.createElement("div",{style:{fontSize:12,fontWeight:700,color:"#7AD45A"}},"Socket.IO"),
        React.createElement("div",{style:{fontSize: 11,color:"var(--muted)",marginTop:2}},(socketInfo.socket_clients||0)+" clients")):null),

    React.createElement("div",{style:{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(260px,1fr))",gap:8,marginBottom:14}},
      metrics.map(function(m){
        return React.createElement("div",{key:m.label,style:{background:"#1A1A1F",border:"1px solid #2A2A30",borderRadius:6,padding:10}},
          React.createElement("div",{style:{fontSize: 11,color:"var(--muted)",textTransform:"uppercase",letterSpacing:1,marginBottom:3}},m.label),
          React.createElement("div",{style:{fontSize:11,color:"#6A9AF0",fontFamily:"monospace",wordBreak:"break-all"}},m.value));
      })),

    React.createElement("div",{style:{background:"#1A1A1F",border:"1px solid #2A2A30",borderRadius:6,overflow:"hidden"}},
      React.createElement("div",{style:{padding:"7px 12px",background:"#151518",fontSize: 11,color:"var(--muted)",fontWeight:700,letterSpacing:1,textTransform:"uppercase"}},"n8n Webhook Endpoints"),
      endpoints.map(function(ep){
        return React.createElement("div",{key:ep.path,style:{display:"flex",alignItems:"center",gap:10,padding:"9px 12px",borderBottom:"1px solid #151518"}},
          React.createElement("span",{style:{fontSize: 11,fontWeight:700,background:ep.method==="GET"?"#1A3A1A":"#1A2A3A",color:ep.method==="GET"?"#7AD45A":"#6A9AF0",padding:"2px 6px",borderRadius:3,minWidth:36,textAlign:"center"}},ep.method),
          React.createElement("div",{style:{flex:1}},
            React.createElement("div",{style:{fontSize:11,fontFamily:"monospace",color:"var(--gold)"}},ep.path),
            React.createElement("div",{style:{fontSize: 11,color:"var(--muted)"}},ep.desc)));
      })));
}
/* ===== END PLATFORM HEALTH MONITOR ===== */

// Stripe's script loads the first time a payment form opens, not on every visit.
// The publishable key comes from the server (GET /api/stripe/config), so it
// changes with the secret key in Admin → Server keys without a rebuild. When
// the server has none, the key the site was built with is used.
var _stripeKeyP = null;
var stripeKey = function() {
  var built = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || '';
  if (!_stripeKeyP) _stripeKeyP = fetch('/api/stripe/config').then(function(r) { return r.ok ? r.json() : {}; }).then(function(j) {
    if (j && j.configured) return typeof j.publishableKey === 'string' && /^pk_(test|live)_/.test(j.publishableKey) ? j.publishableKey : '';
    return built;
  }, function() { return built; });
  return _stripeKeyP;
};
var _stripeP = null;
function getStripe() {
  if (!_stripeP) _stripeP = stripeKey().then(function(k) { return k ? loadStripe(k) : null; });
  return _stripeP;
}

// Modal rendered inside <Elements> so useStripe/useElements hooks are in scope.
var GiftPayConfirmModal = function(props) {
  var stripe   = useStripe();
  var elements = useElements();
  var [cardError,   setCardError]   = useState('');
  var [processing,  setProcessing]  = useState(false);
  var [done,        setDone]        = useState(false);

  var handleConfirm = function() {
    if (!stripe || !elements) return;
    setProcessing(true);
    setCardError('');
    var cardEl = elements.getElement(CardElement);
    stripe.confirmCardPayment(props.clientSecret, { payment_method: { card: cardEl } }).then(function(result) {
      setProcessing(false);
      if (result.error) {
        setCardError(result.error.message);
      } else {
        setDone(true);
        setTimeout(props.onClose, 2000);
      }
    });
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.85)', zIndex: 9500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div style={{ background: 'var(--surf)', border: '1.5px solid rgba(var(--gold-rgb),.45)', borderRadius: 16, padding: 24, width: '100%', maxWidth: 380, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, color: 'var(--gold-ink)', letterSpacing: 1.2 }}>🎁 COMPLETE GIFT PAYMENT</div>
        {done ? (
          <div style={{ color: '#4CAF50', fontFamily: "'DM Mono',monospace", fontSize: 13, textAlign: 'center', padding: '16px 0' }}>✅ Payment confirmed! Thank you.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ background: 'var(--bg)', borderRadius: 8, padding: 14, border: '1px solid rgba(var(--gold-rgb),.2)' }}>
              <CardElement options={{ style: { base: { color: (getComputedStyle(document.documentElement).getPropertyValue('--text') || '').trim() || '#2A2118', fontFamily: 'monospace', fontSize: '14px' } } }} />
            </div>
            {cardError ? <div style={{ color: '#FF6B81', fontFamily: "'DM Mono',monospace", fontSize: 11 }}>{cardError}</div> : null}
            <button onClick={handleConfirm} disabled={processing || !stripe}
              style={{ background: processing ? 'var(--card2)' : 'linear-gradient(135deg,var(--gold),#A07830)', border: 'none', borderRadius: 10, padding: '12px 0', color: 'var(--on-gold)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, letterSpacing: 1.2, cursor: processing ? 'not-allowed' : 'pointer', opacity: processing ? 0.7 : 1 }}>
              {processing ? 'PROCESSING...' : 'CONFIRM PAYMENT'}
            </button>
            <button onClick={props.onClose}
              style={{ background: 'transparent', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 8, padding: '8px 0', color: 'var(--muted)', fontFamily: "'DM Mono',monospace", fontSize: 11, cursor: 'pointer' }}>
              CANCEL
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

injectMotion();

export default function App() {
  // Opened from a room link: count where this visit came from (buckets only).
  useEffect(function() {
    if (!URL_ROOM) return;
    var t = setTimeout(function() { reportVisit(URL_ROOM); }, 2500);
    return function() { clearTimeout(t); };
  }, []);
  var [splash, setSplash] = useState(VIEW_MODE === 'participant' && !PAIR_MODE && !TWIST_ID);
  var [twistOpen, setTwistOpen] = useState(!!TWIST_ID);
  // Templates' focus mode: the menu shows one kind of show's tools.
  var [menuFocus, setMenuFocus] = useState(getFocus);
  useEffect(function() {
    var on = function() { setMenuFocus(getFocus()); };
    window.addEventListener('sw-focus', on);
    return function() { window.removeEventListener('sw-focus', on); };
  }, []);
  var [activeTab, setActiveTab] = useState(function() {
    try {
      var qs = new URLSearchParams(window.location.search);
      if (qs.get('vod')) return 'vod';
      var t = qs.get('tab');
      if (t && t !== 'room' && groupOf(t).tabs.some(function(x) { return x.id === t; })) return t;
    } catch (e) {}
    return 'room';
  });
  // The team dashboard is its own page (src/dashboard/Dashboard.jsx).
  useEffect(function() { if (activeTab === 'team-dash') window.location.assign('/dashboard'); }, [activeTab]);
  var [isLive, setIsLive] = useState(false);
  // "What's new" carousel: once per release, not over a shared ?vod / ?room deep link.
  // A creator is sent to ?room=<their own room> on every visit: that one still counts as home.
  var [showWhatsNew, setShowWhatsNew] = useState(function() {
    try {
      var q = new URLSearchParams(window.location.search);
      var mine = ''; try { mine = localStorage.getItem('sw_my_room') || ''; } catch (e2) {}
      if (q.get('vod') || (q.get('room') && q.get('room') !== mine)) return false;
    } catch (e) {}
    return shouldShowWhatsNew();
  });
  var [initialStreamTitle, setInitialStreamTitle] = useState('');
  var [viewerCount, setViewerCount] = useState(0);

  var refreshLiveRoomData = function() {
    fetch('/api/active-rooms')
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (!d || !d.rooms) return;
        var match = d.rooms.filter(function(r) { return r.roomId === APP_ID; })[0];
        if (match) setViewerCount(match.viewers || 0);
      })
      .catch(function() {});
  }
  var refreshDiscoverData = function() {
    refreshLiveRoomData();
  }
  var [loveTotal, setLoveTotal] = useState(0);
  var [guests, setGuests] = useState([]);
  var [panelInvite, setPanelInvite] = useState(null);
  var [chat, setChat] = useState([]);
  var [botLogs, setBotLogs] = useState([]);
  var [toasts, setToasts] = useState([]);
  var [isOffline, setIsOffline] = useState(false);
  var [uptime, setUptime] = useState(0);
  var [connected, setConnected] = useState(false);
  var [apiHealth, setApiHealth] = useState('unknown');
  var [sessionId] = useState(function() { return 'sess-' + Date.now(); });
  var [userId] = useState(function() {
    var stored = localStorage.getItem('sw_userId');
    if (stored) return stored;
    var id = 'u-' + Date.now() + '-' + Math.floor(Math.random() * 9999);
    localStorage.setItem('sw_userId', id);
    return id;
  });
  var [username, setUsername] = useState(function() { return savedName(); });
  var [showNameModal, setShowNameModal] = useState(function() { return !savedName(); });
  var [nameInput,     setNameInput]     = useState('');
  var [nameError,     setNameError]     = useState('');
  var nameBlockedRef = useRef(false);  // join-room was refused for want of a name
  var nameRejoinRef  = useRef(null);   // re-sends join-room once a name is set
  var [editingName,   setEditingName]   = useState(false);
  var [nameEditVal,   setNameEditVal]   = useState('');
  var [role, setRole] = useState(function() {
    // Producer mode (Live Control → Produce this show): claim co-host powers,
    // off camera. The server checks the team role and may say no.
    if (producerMode.fromUrl(window.location, window.history) || producerMode.isOn()) return 'cohost';
    return localStorage.getItem('sw_role') || 'viewer';
  });
  var [syncRejoinBanner, setSyncRejoinBanner] = useState(null); // { roomId, role, tab } from another device
  // remix:show-ready → ShowReadyCard. Kept for this tab (30 min), because closing the
  // stream recap reloads the page and the card should still be there after it.
  var [showReady, setShowReadyState] = useState(function() {
    try { var d = JSON.parse(sessionStorage.getItem('sw_show_ready') || 'null'); return d && Date.now() - (d.at || 0) < 1800000 ? d : null; } catch (e) { return null; }
  });
  var setShowReady = function(d) {
    setShowReadyState(d);
    try { if (d) sessionStorage.setItem('sw_show_ready', JSON.stringify(Object.assign({ at: Date.now() }, d))); else sessionStorage.removeItem('sw_show_ready'); } catch (e) {}
  };
  var [showWizard, setShowWizard] = useState(function() {
    try { return role === 'host' && !localStorage.getItem('swlv_wizard_done'); } catch(e) { return false; }
  });

  // The server refused the join for age: show the gate, then join again.
  var _askAge = function(ack) {
    ageBlockedRef.current = true;
    setAgeGateInfo({ minAge: ack.ageRequired, reason: ack.reason, message: ack.error });
    setShowAgeGate(true);
  };
  var onAgeGateDone = function() {
    setShowAgeGate(false);
    setAgeGateInfo(null);
    if (ageBlockedRef.current && nameRejoinRef.current) { ageBlockedRef.current = false; nameRejoinRef.current(); }
  };
  var handleGoLive = function() {
    var newRole = 'host';
    producerMode.turnOff();
    try { localStorage.setItem('sw_role', newRole); } catch (e) {}
    // Go live in your own room: if this page is another room, open yours.
    fetchMyRoom().then(function(mine) {
      if (mine && mine !== APP_ID) { window.location.assign(roomHref(mine)); return; }
      joinAsHost();
    });
  }
  var joinAsHost = function() {
    var newRole = 'host';
    setRole(newRole);
    var token = localStorage.getItem('sw_token') || '';
    var hostPayload = { roomId: APP_ID, userId: userId, username: username, role: newRole, token: token, birthDate: localStorage.getItem('sw_dob') || '' };
    if (socketRef.current) socketRef.current.emit('join-room', hostPayload, function(ack) {
      if (ack && ack.ageRequired) { _askAge(ack); return; }
      if (ack && ack.error) addToast('Room join failed: ' + ack.error, 'error');
    });
    setActiveTab('room');
  }
  var [showTour, setShowTour] = useState(function() {
    try { return !localStorage.getItem('sw_tour_done'); } catch(e) { return false; }
  });
  var [ageGateInfo, setAgeGateInfo] = useState(null);  // { minAge, reason, message } from the server
  var ageBlockedRef = useRef(false);
  var [showAgeGate, setShowAgeGate] = useState(function() {
    var key = (localStorage.getItem('sw_role') === 'host' || localStorage.getItem('sw_role') === 'cohost') ? 'sw_age_ok_host' : 'sw_age_ok_viewer';
    // A date of birth is required now; an old checkbox-only pass doesn't count.
    return !localStorage.getItem(key) || !localStorage.getItem('sw_dob');
  });
  var [showLoginModal, setShowLoginModal] = useState(false);
  // A guest's first steps after the welcome slides: check the camera, then find creators.
  var [guestSetup, setGuestSetup] = useState(false);
  var [acctMenu, setAcctMenu] = useState(false);
  // Once both welcomes are done (the slides and the audio rundown): guests who
  // didn't arrive on a room or video link check their camera, then see Creators.
  var maybeGuestSetup = function() {
    try {
      if (localStorage.getItem('sw_guest_setup_done')) return;
      if (!localStorage.getItem('sw_tour_done') || !localStorage.getItem('sw_welcomed_v33')) return; // the other welcome is still to come
      var r = localStorage.getItem('sw_role') || role;
      if (r === 'host' || r === 'cohost') return;
      var q = new URLSearchParams(window.location.search);
      if (q.get('room') || q.get('vod')) return;
      localStorage.setItem('sw_guest_setup_done', '1');
    } catch (e) { return; }
    setGuestSetup(true);
  };
  var [showWelcome, setShowWelcome] = useState(false); // first run after an email sign-up
  // After any sign-in: adopt the role and handle, and greet new accounts.
  var onSignedIn = function(newRole, newUserId, extra) {
    setRole(newRole);
    var h = extra && extra.username;
    if (h) { usernameRef.current = h; setUsername(h); try { localStorage.setItem('sw_username', h); } catch (e) {} setShowNameModal(false); if (nameBlockedRef.current && nameRejoinRef.current) { nameBlockedRef.current = false; nameRejoinRef.current(); } }
    if (extra && extra.isNew) setShowWelcome(true);
  };
  // Opened from the emailed sign-in link: …/?signin=link#access_token=…
  useEffect(function() {
    var l = linkSignIn();
    var isLink = false;
    try { isLink = new URLSearchParams(window.location.search).get('signin') === 'link'; } catch (e) {}
    if (!l && !isLink) return;
    try { var u = new URL(window.location.href); u.searchParams.delete('signin'); u.hash = ''; window.history.replaceState(null, '', u.pathname + u.search); } catch (e) {}
    if (!l) return;
    if (l.error) { addToast('That sign-in link has expired. Ask for a new one.', 'error'); setShowLoginModal(true); return; }
    fetch('/api/login/email-session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accessToken: l.accessToken }) })
      .then(function(r) { return r.json().catch(function() { return {}; }).then(function(d) { return { ok: r.ok, d: d }; }); })
      .then(function(x) {
        if (!x.ok) { addToast(x.d.error || 'Sign-in failed', 'error'); setShowLoginModal(true); return; }
        saveSession(x.d);
        onSignedIn(x.d.role, x.d.userId, { isNew: x.d.isNew, username: x.d.username });
        addToast(x.d.username ? 'Welcome back, @' + x.d.username : 'You\'re signed in', 'success');
      })
      .catch(function() { addToast('Network error — try the link again', 'error'); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  var [branding, setBranding] = useState(function() {
    try {
      var b = localStorage.getItem('sw_branding');
      if (b) return JSON.parse(b);
    } catch(e) {}
    return { gold: 'var(--gold)', burg: '#800020', showScoreBar: true };
  });
  var [fadesScores, setFadesScores] = useState({ team1: 0, team2: 0 });
  var [paidRoom,    setPaidRoom]    = useState({ enabled: false, priceCents: 0 });
  var [paidUnlocked, setPaidUnlocked] = useState(function() { return role === 'host'; });
  var ppvBlockedRef = useRef(false);   // join-room was refused for paid entry
  var rejoinRef     = useRef(null);    // re-sends join-room (after a Stripe unlock)
  var [followGate, setFollowGate] = useState(null); // { hostId } when a followers-only room refused us
  var [lockedDoor, setLockedDoor] = useState(null); // { canKnock } when an invite-only room refused us
  var onPpvUnlocked = function() {
    setPaidUnlocked(true);
    if (ppvBlockedRef.current && rejoinRef.current) { ppvBlockedRef.current = false; rejoinRef.current(); }
  };
  var [activeBattleChallenge, setActiveBattleChallenge] = useState(null);
  var [ppvToken, setPpvToken] = useState(function() { return sessionStorage.getItem('sw_ppv_token') || null; });
  var [overlayConfig, setOverlayConfig] = useState({ banner: { text: '', position: 'bottom', color: 'var(--gold-ink)', visible: false }, countdown: { label: 'STARTING SOON', targetTs: 0, visible: false }, scoreBug: { label: 'DOMINO CLASSIC', team1: { name: 'EAST', score: 0 }, team2: { name: 'WEST', score: 0 }, visible: false }, lowerThirds: {} });
  var [streamInfo, setStreamInfo] = useState({ title: '', category: '', desc: '' });
  var [userTier, setUserTier] = useState(function() { return localStorage.getItem('sw_user_tier') || 'free'; });
  var [auraMessages, setAuraMessages] = useState([]);
  var [auraUnread, setAuraUnread] = useState(0);
  var [dmUnread, setDmUnread] = useState(0);
  // Admin inbox badge: support messages the team hasn't opened (/api/admin/support/unread).
  var [adminInbox, setAdminInbox] = useState(0);
  useEffect(function() {
    if (role !== 'admin' && role !== 'owner') { setAdminInbox(0); return; }
    var stop = false;
    var check = function() {
      var tok = ''; try { tok = localStorage.getItem('sw_token') || ''; } catch (e) {}
      if (!tok || document.hidden) return;
      fetch('/api/admin/support/unread', { headers: { Authorization: 'Bearer ' + tok } }).then(function(r) { return r.ok ? r.json() : null; })
        .then(function(j) { if (!stop && j) setAdminInbox(j.unread || 0); }).catch(function() {});
    };
    check();
    var id = setInterval(check, 120000);
    window.addEventListener('sw-admin-inbox', check);
    document.addEventListener('visibilitychange', check);
    return function() { stop = true; clearInterval(id); window.removeEventListener('sw-admin-inbox', check); document.removeEventListener('visibilitychange', check); };
  }, [role]);
  var [sessionEarningsCents, setSessionEarningsCents] = useState(0);
  var [streamRecap, setStreamRecap] = useState(null);
  var [streamGoal, setStreamGoal] = useState(function() {
    try { var g = localStorage.getItem('sw_stream_goal'); if (g) return JSON.parse(g); } catch(e) {}
    return null;
  });
  var [installPrompt, setInstallPrompt] = useState(null);
  var [showInstallBanner, setShowInstallBanner] = useState(false);
  var [showPushBanner, setShowPushBanner] = useState(false);
  var pushNotif = usePushNotifications();
  var [myLoyalty, setMyLoyalty] = useState(null);
  var [editingTitle, setEditingTitle] = useState(false);
  var [titleDraft, setTitleDraft] = useState('');
  var [showMoreDrawer, setShowMoreDrawer] = useState(false);
  // Steps taken inside the app (kept in each history entry), so Back only shows
  // when there's somewhere in the app to go back to.
  var navDepthRef = useRef(0);
  var [navDepth, setNavDepth] = useState(0);
  var firstTabRunRef = useRef(true);
  var replaceTabRef = useRef(false);
  var [nextEventCountdown, setNextEventCountdown] = useState(null);
  var [tabResetKey, setTabResetKey] = useState(0);

  // Phones: mini audio player, swipe between tools, collapsible tool menu.
  var [isPhone, setIsPhone] = useState(function() { return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 767px)').matches; });
  useEffect(function() {
    if (!window.matchMedia) return undefined;
    var mq = window.matchMedia('(max-width: 767px)');
    var on = function() { setIsPhone(mq.matches); };
    if (mq.addEventListener) mq.addEventListener('change', on); else mq.addListener(on);
    return function() { if (mq.removeEventListener) mq.removeEventListener('change', on); else mq.removeListener(on); };
  }, []);
  var [miniAudio, setMiniAudio] = useState(false);
  var [subnavOpen, setSubnavOpen] = useState(false);
  var prevTabRef = useRef(activeTab);
  var leftRoomRef = useRef(false);
  useEffect(function() {
    var prev = prevTabRef.current;
    prevTabRef.current = activeTab;
    swipeDirRef.current = 0;
    setSubnavOpen(false);
    if (activeTab === 'room') { setMiniAudio(false); leftRoomRef.current = false; return; }
    // Browsing away from the live room while it's on air: keep listening in
    // the mini player. Not after "Leave room": that means stop.
    var left = leftRoomRef.current;
    leftRoomRef.current = false;
    if (prev === 'room' && !left && isLive && role !== 'host' && role !== 'cohost' && miniAudioEnabled()) setMiniAudio(true);
  }, [activeTab]);
  useEffect(function() { if (!isLive) setMiniAudio(false); }, [isLive]);
  var swipeRef = useRef(null);
  var onTabTouchStart = function(e) {
    if (!isPhone || activeTab === 'room' || !e.touches || e.touches.length !== 1) { swipeRef.current = null; return; }
    // Leave alone anything that scrolls sideways, form fields and sliders.
    var el = e.target;
    while (el && el !== e.currentTarget) {
      if (el.matches && el.matches('input,textarea,select,[contenteditable="true"],[data-no-swipe],canvas,video,[role="slider"]')) { swipeRef.current = null; return; }
      if (el.scrollWidth > el.clientWidth + 4) {
        var ox = window.getComputedStyle(el).overflowX;
        if (ox === 'auto' || ox === 'scroll') { swipeRef.current = null; return; }
      }
      el = el.parentElement;
    }
    var t = e.touches[0];
    swipeRef.current = { x: t.clientX, y: t.clientY, t: Date.now() };
  };
  var onTabTouchEnd = function(e) {
    var st = swipeRef.current;
    swipeRef.current = null;
    if (!st || !e.changedTouches || !e.changedTouches.length) return;
    var t = e.changedTouches[0];
    var dir = swipeDirection({ dx: t.clientX - st.x, dy: t.clientY - st.y, ms: Date.now() - st.t, startX: st.x, width: window.innerWidth });
    if (!dir) return;
    var next = neighborTab(visibleTabs(groupOf(activeTab), role, menuFocus, activeTab), activeTab, dir);
    if (next) { swipeDirRef.current = dir; setActiveTab(next); }
  };
  var swipeDirRef = useRef(0);
  // Store app only: each bottom tab keeps its own stack of screens, mirrored
  // into history so the system back button walks it (storeNav.js).
  var STORE = isStoreApp();
  var [snav, setSnav] = useState(function() { return storeNav.initial(activeTab, groupOf); });
  var snavRef = useRef(snav);
  var snavPendingRef = useRef(null);   // next state, already worked out (tab tap / back)
  var snavReplaceRef = useRef(true);   // the next history entry replaces this one (first one: on load)
  var storeAnimRef = useRef('fade');   // next screen change: push | pop | fade
  var storeSelect = function(root) {
    var n = storeNav.select(snavRef.current, root);
    var t = storeNav.top(n);
    if (t === activeTabRef.current) {
      // Tapped the tab you're on, already at its root: back to top, fresh screen.
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setTabResetKey(function(k) { return k + 1; });
      snavRef.current = n; setSnav(n);
      return;
    }
    storeAnimRef.current = 'fade';
    snavPendingRef.current = n;
    setActiveTab(t);
  };
  var storeBack = function() {
    var n = storeNav.back(snavRef.current);
    storeAnimRef.current = 'pop';
    snavPendingRef.current = n;
    snavReplaceRef.current = true;
    setActiveTab(storeNav.top(n));
  };
  var [giftFloats, setGiftFloats] = useState([]);
  var [panelReactions, setPanelReactions] = useState([]); // [{ id, guestId, emoji, ts }]
  var [gifts, setGifts] = useState([]);
  var [giftPayIntent,        setGiftPayIntent]        = useState(null); // { clientSecret, paymentIntentId } | null
  var [superChatPayIntent,   setSuperChatPayIntent]   = useState(null); // super-chat Stripe PI
  var [superChatTtsPayIntent,setSuperChatTtsPayIntent] = useState(null); // super-chat:tts Stripe PI
  var [merchPayIntent,       setMerchPayIntent]       = useState(null); // merch-order Stripe PI

  var socketRef      = useRef(null);
  var roleRef        = useRef(role);
  var usernameRef    = useRef(username);
  var activeTabRef   = useRef(activeTab);
  var firstJoinDoneRef = useRef(false);
  var uptimeRef = useRef(null);
  var liveStartRef = useRef(null);
  var peakViewerRef = useRef(0);
  var passedMilestonesRef = useRef({});
  var sessionEarningsRef = useRef(0);
  var viewerCountRef = useRef(0);
  var popstateNavRef = useRef(false);
  var streamRecapRef = useRef(null);
  var prevEarningsRef = useRef(0);
  var prevGuestIdsRef = useRef(null);

  var lastToastRef = useRef({ msg: '', ts: 0 });
  var addToast = useCallback(function(msg, type) {
    var now = Date.now();
    if (msg === lastToastRef.current.msg && now - lastToastRef.current.ts < 3000) return;
    lastToastRef.current = { msg: msg, ts: now };
    var id = now + Math.random();
    setToasts(function(prev) { return [...prev, { id: id, msg: msg, type: type || 'info' }]; });
    setTimeout(function() { setToasts(function(prev) { return prev.filter(function(t) { return t.id !== id; }); }); }, 4000);
  }, []);

  useEffect(function() {
    var t = setTimeout(function() { setSplash(false); }, 2200);
    return function() { clearTimeout(t); };
  }, []);

  // Show push notification opt-in banner once if permission not yet decided and not dismissed
  useEffect(function() {
    if (!pushNotif.supported) return;
    if (localStorage.getItem('sw_push_dismissed')) return;
    if (Notification.permission !== 'default') return;
    var t = setTimeout(function() { setShowPushBanner(true); }, 5000);
    return function() { clearTimeout(t); };
  }, []);

  // Fetch viewer's loyalty points/level when logged in
  useEffect(function() {
    var tok = localStorage.getItem('sw_token') || '';
    if (!tok) return;
    fetch('/api/leaderboard/me', { headers: { 'Authorization': 'Bearer ' + tok } })
      .then(function(r) { return r.ok ? r.json() : null; })
      .then(function(d) { if (d && d.level) setMyLoyalty(d); })
      .catch(function() {});
  }, []);

  // Emit watch-heartbeat every 30s while the room is live (awards 1 loyalty point per tick server-side)
  useEffect(function() {
    if (!isLive) return;
    var id = setInterval(function() {
      if (socketRef.current) socketRef.current.emit('watch-heartbeat');
    }, 30000);
    return function() { clearInterval(id); };
  }, [isLive]);

  // Keep streamRecapRef in sync for the popstate handler
  useEffect(function() { streamRecapRef.current = streamRecap; }, [streamRecap]);

  // History API — wire Android back button to tab navigation + overlay dismissal
  useEffect(function() {
    window.history.replaceState(STORE ? { swTab: activeTabRef.current, swNav: snavRef.current } : { swTab: activeTabRef.current, swDepth: 0 }, '');
    var onPop = function(e) {
      // If the stream recap modal is open, dismiss it instead of navigating
      if (streamRecapRef.current) {
        setStreamRecap(null);
        if (e.state && e.state.swTab) { popstateNavRef.current = true; }
        // Ending the show closed every camera connection: come back to the
        // room fresh, so going live again (or hanging out on camera) works.
        window.location.reload();
        return;
      }
      if (e.state && e.state.swTab) {
        popstateNavRef.current = true;
        navDepthRef.current = e.state.swDepth || 0; setNavDepth(navDepthRef.current);
        if (e.state.swNav) {
          var prevDepth = snavRef.current.stacks[e.state.swNav.current] ? snavRef.current.stacks[e.state.swNav.current].length : 0;
          storeAnimRef.current = e.state.swNav.current === snavRef.current.current ? (e.state.swNav.stacks[e.state.swNav.current].length < prevDepth ? 'pop' : 'push') : 'fade';
          snavRef.current = e.state.swNav; setSnav(e.state.swNav);
        }
        setActiveTab(e.state.swTab);
      }
    }
    window.addEventListener('popstate', onPop);
    return function() { window.removeEventListener('popstate', onPop); };
  }, []);

  useEffect(function() {
    if (STORE) storeAnimRef.current = 'push';
    if (popstateNavRef.current) { popstateNavRef.current = false; firstTabRunRef.current = false; return; }
    if (!STORE) {
      // The first page already has its history entry (replaceState above): adding
      // a second identical one made Back land on the same page and do nothing.
      if (firstTabRunRef.current) { firstTabRunRef.current = false; return; }
      if (replaceTabRef.current) { replaceTabRef.current = false; window.history.replaceState({ swTab: activeTab, swDepth: navDepthRef.current }, ''); return; }
      navDepthRef.current += 1; setNavDepth(navDepthRef.current);
      window.history.pushState({ swTab: activeTab, swDepth: navDepthRef.current }, ''); return;
    }
    var n = snavPendingRef.current;
    snavPendingRef.current = null;
    if (!n) n = storeNav.go(snavRef.current, activeTab, groupOf);
    snavRef.current = n; setSnav(n);
    var st = { swTab: activeTab, swNav: n };
    if (snavReplaceRef.current) { snavReplaceRef.current = false; window.history.replaceState(st, '', storeNav.urlFor(activeTab)); }
    else window.history.pushState(st, '', storeNav.urlFor(activeTab));
  }, [activeTab]);

  var canGoBack = navDepth > 0 || activeTab !== 'room';
  var goBack = function() {
    if (navDepthRef.current > 0) { window.history.back(); return; }
    replaceTabRef.current = true; setActiveTab('room'); // opened straight on a page: Back goes to the live room
  };

  useEffect(function() {
    var onOffline = function() { setIsOffline(true); };
    var onOnline = function() {
      setIsOffline(false);
      var s = socketRef.current;
      if (s && !s.connected) s.connect();
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return function() {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  useEffect(function() {
    var stored = localStorage.getItem('sw_reminders');
    if (!stored) return;
    var _remTok = localStorage.getItem('sw_token') || '';
    if (!_remTok) return;
    fetch('/api/schedule', { headers: { 'Authorization': 'Bearer ' + _remTok } })
      .then(function(r) { if (!r.ok) return null; return r.json(); })
      .then(function(data) {
        if (!data) return;
        var events = data && data.events ? data.events : [];
        var reminders = [];
        try { reminders = JSON.parse(stored); } catch(e) {}
        var now = Date.now() / 1000;
        var upcoming = events.filter(function(ev) {
          return reminders.indexOf(ev.id) >= 0 && ev.scheduled_at > now;
        }).sort(function(a, b) { return a.scheduled_at - b.scheduled_at; });
        if (upcoming.length > 0) {
          setNextEventCountdown({ label: upcoming[0].title || upcoming[0].label, ts: upcoming[0].scheduled_at });
        }
      })
      .catch(function() {});
  }, []);

  // Earnings milestone celebration toasts
  useEffect(function() {
    var prev = prevEarningsRef.current;
    var curr = sessionEarningsCents;
    var MILESTONES = [1000, 2500, 5000, 10000, 25000, 50000];
    for (var i = 0; i < MILESTONES.length; i++) {
      if (curr >= MILESTONES[i] && prev < MILESTONES[i]) {
        addToast('🏆 $' + Math.floor(MILESTONES[i] / 100) + ' milestone — stream is POPPING!', 'success');
        break;
      }
    }
    prevEarningsRef.current = curr;
  }, [sessionEarningsCents, addToast]);

  useEffect(function() {
    var handleInstallPrompt = function(e) {
      e.preventDefault();
      setInstallPrompt(e);
      setShowInstallBanner(true);
    }
    window.addEventListener('beforeinstallprompt', handleInstallPrompt);
    return function() { window.removeEventListener('beforeinstallprompt', handleInstallPrompt); };
  }, []);

  // Keep roleRef and usernameRef current so socket callbacks read live values
  // without needing role/username in the socket useEffect deps (which would
  // re-register all 60+ listeners on every role or username change).
  // The stage display only watches: never publish a camera from the TV.
  roleRef.current     = VIEW_MODE === 'stage' ? 'viewer' : role;
  usernameRef.current = username;
  activeTabRef.current = activeTab;

  useEffect(function() {
    var token = localStorage.getItem('sw_token') || '';
    var socket = getSocket(token);
    socketRef.current = socket;

    var joinPayload = { roomId: APP_ID, userId: userId, username: usernameRef.current, role: producerMode.claim(roleRef.current), token: token, src: currentSource(), invite: INVITE_KEY };
    setRejoinPayload(joinPayload);
    onReconnectCallback(function() {
      setConnected(true);
      addToast('Reconnected to SeeWhy LIVE', 'success');
    });

    var onConnect = function() {
      setConnected(true);
      // Destroy stale client-side mediasoup transports so nothing can use them
      // during the reconnect window. LiveRoomPage's join-room-ack handler calls
      // rtcManager.connect() which rebuilds fresh transports against the new
      // server-side socket session.
      rtcManager.destroy();
      var _joinEmitAt = Date.now();
      // Rejoin with the role and name we have NOW: a viewer the host brought on
      // stage is a guest, and must come back as one after a dropped connection
      // (the server holds their seat for a short grace, lib/reconnectGrace.js).
      var _payload = Object.assign({}, joinPayload, { role: producerMode.claim(roleRef.current), username: usernameRef.current, birthDate: localStorage.getItem('sw_dob') || '', token: localStorage.getItem('sw_token') || joinPayload.token });
      HOME_READY.then(function() { socket.emit('join-room', _payload, function(ack) {
        if (ack && ack.ageRequired) { _askAge(ack); return; }
        // Someone else's room: a creator who opened another creator's link
        // watches instead (their own room is one GO LIVE tap away).
        if (ack && ack.error === 'forbidden' && _payload.role === 'host') {
          roleRef.current = 'viewer';
          setRole('viewer');
          socket.emit('join-room', Object.assign({}, _payload, { role: 'viewer' }));
          addToast('You\u2019re watching this room. Tap GO LIVE to open your own room.', 'info');
          return;
        }
        if (ack && ack.nameRequired) {
          // No anonymous viewers: ask for a name, then join again.
          nameBlockedRef.current = true;
          setShowNameModal(true);
          return;
        }
        if (ack && ack.ppv) {
          // Paid entry: the server holds the door until Stripe says paid.
          ppvBlockedRef.current = true;
          setPaidRoom({ enabled: true, priceCents: Math.floor(ack.amountCents || 0) });
          setPaidUnlocked(false);
          return;
        }
        if (ack && ack.private) { setLockedDoor({ canKnock: !!ack.canKnock }); return; }
        setLockedDoor(null);
        if (ack && ack.error && ack.followRequired) { setFollowGate({ hostId: ack.hostId || '' }); return; }
        setFollowGate(null);
        if (ack && ack.error) { addToast('Room join failed: ' + ack.error, 'error'); return; }
        // Producer mode refused (not an editor or above in this room's team):
        // carry on as a viewer.
        if (producerMode.isOn() && roleRef.current === 'cohost' && !(ack && ack.producer)) {
          producerMode.turnOff();
          roleRef.current = 'viewer';
          setRole('viewer');
          addToast('Only editors and up in this channel’s team can produce. You’re watching as a viewer.', 'error');
        } else if (ack && ack.producer && !firstJoinDoneRef.current) {
          addToast('🎛 You’re producing: co-host controls, off camera. Viewers don’t see you in the guest list.', 'success');
        }
        // First join: page load → in room. Rejoin: emit → ack.
        if (!firstJoinDoneRef.current) {
          firstJoinDoneRef.current = true;
          markJoined(window.performance && performance.now ? performance.now() : Date.now() - _joinEmitAt);
        } else {
          markJoined(Date.now() - _joinEmitAt);
        }
      }); });
      // Ask other devices of this user to share their current state
      socket.emit('user:request-state');
    };
    var onDisconnect = function() {
      setConnected(false);
      addToast('Connection lost — reconnecting...', 'error');
    };
    nameRejoinRef.current = onConnect;
    rejoinRef.current = onConnect;
    socket.on('removed-for-safety', function(d) {
      var why = d && d.reason === 'age_check' ? 'You were removed pending an age check.' : 'You were removed by a moderator.';
      addToast(why, 'error');
      if (d && d.reason === 'age_check') { ageBlockedRef.current = true; setAgeGateInfo({ minAge: 18, reason: 'flagged_minor', message: why }); setShowAgeGate(true); }
    });
    socket.on('chat-guarded', function(d) {
      if (d && d.kinds && d.kinds.indexOf('secret') !== -1) {
        addToast('🔒 That looked like a stream or API key, so it was hidden. Never share keys in chat: lend a channel from Co-stream & keys instead.', 'error');
        return;
      }
      addToast('For your safety, contact details and off-platform payment info are hidden in chat.', 'info');
    });
    socket.on('safety:report', function(d) {
      if (!d) return;
      addToast((d.urgent ? '🚨 ' : '⚑ ') + (d.targetName || 'Someone') + ' reported: ' + d.label + (d.reporters > 1 ? ' (' + d.reporters + ' people)' : ''), d.urgent ? 'error' : 'info');
    });
    socket.on('safety:auto-action', function(d) {
      if (!d) return;
      addToast('🛡 ' + (d.action === 'muted' ? 'Auto-muted in chat: ' : 'Removed pending ID check: ') + d.reason, 'info');
    });
    socket.on('username-rejected', function(d) { addToast((d && d.error) || 'Pick a real display name', 'error'); });
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    var stopNetReporter = startNetReporter(socket);

    socket.on('roster-update', function(data) {
      if (!data || !data.guests) return;
      var newGuests = data.guests;
      var prevMap = prevGuestIdsRef.current;
      if (prevMap !== null) {
        newGuests.forEach(function(g) {
          var gid = g.guestId ? g.guestId : g.userId;
          if (gid && gid !== userId && !prevMap[gid]) {
            addToast((g.username || gid) + ' joined the room', 'info');
          }
        });
        var newGuestIds = {};
        newGuests.forEach(function(g) { var gid = g.guestId || g.userId; if (gid) newGuestIds[gid] = true; });
        Object.keys(prevMap).forEach(function(gid) {
          if (!newGuestIds[gid] && gid !== userId) {
            addToast((prevMap[gid] || gid) + ' left', 'info');
          }
        });
      }
      var nextMap = {};
      newGuests.forEach(function(g) { var gid = g.guestId || g.userId; if (gid) nextMap[gid] = g.username || gid; });
      prevGuestIdsRef.current = nextMap;
      setGuests(function(prev) {
        return newGuests.map(function(g) {
          var gid = g.guestId ? g.guestId : g.userId;
          var existing = null;
          for (var i = 0; i < prev.length; i++) {
            var pid = prev[i].guestId ? prev[i].guestId : prev[i].userId;
            if (pid === gid) { existing = prev[i]; break; }
          }
          if (!existing) return g;
          var merged = Object.assign({}, g);
          if (existing.producerId)               merged.producerId      = existing.producerId;
          if (existing.audioProducerId)          merged.audioProducerId = existing.audioProducerId;
          if (existing.remoteMuted !== undefined) merged.remoteMuted    = existing.remoteMuted;
          if (existing.remoteCamOff)             merged.remoteCamOff   = existing.remoteCamOff;
          return merged;
        });
      });
    });

    socket.on('username-updated', function(data) {
      if (!data || !data.userId || !data.username) return;
      setGuests(function(prev) {
        return prev.map(function(g) {
          var gid = g.guestId ? g.guestId : g.userId;
          if (gid !== data.userId) return g;
          return Object.assign({}, g, { username: data.username });
        });
      });
    });

    var viewerMilestones = [50, 100, 250, 500, 1000, 2500, 5000, 10000];
    socket.on('viewer-count', function(data) {
      if (!data || typeof data.count !== 'number') return;
      var prevCount = viewerCountRef.current;
      if (data.count > peakViewerRef.current) peakViewerRef.current = data.count;
      viewerCountRef.current = data.count;
      setViewerCount(data.count);
      viewerMilestones.forEach(function(m) {
        if (data.count >= m && prevCount < m && !passedMilestonesRef.current[m]) {
          passedMilestonesRef.current[m] = true;
          addToast('🎉 ' + m.toLocaleString() + ' VIEWERS!', 'success');
          var floatId = Date.now() + Math.random();
          setGiftFloats(function(gf) { return gf.concat([{ floatId: floatId, emoji: '👁', name: m.toLocaleString() + ' viewers!', from_user: 'Milestone', value_cents: 0 }]); });
          setTimeout(function() { setGiftFloats(function(gf) { return gf.filter(function(g) { return g.floatId !== floatId; }); }); }, 5000);
        }
      });
    });

    socket.on('chat-message', function(msg) {
      if (!msg) return;
      setChat(function(prev) { return receiveChat(prev, msg, usernameRef.current); });
    });
    // 🔒 A private reply from the host's Autopilot (only this viewer gets it).
    socket.on('autopilot:whisper', function(w) {
      if (!w || !w.text) return;
      var link = typeof w.url === 'string' && /^https:\/\//i.test(w.url) ? w.url : null;
      setChat(function(prev) { return prev.concat([{ id: w.id, type: 'whisper', username: w.from || 'Host', message: w.text, link: link, ts: w.ts }]); });
    });

    // My chat shows the moment I send it (pending); the server's copy
    // replaces it. No copy within 8s → "Not sent" with a retry.
    var lastSent = null;   // the server refuses synchronously, so a refusal is about this one
    var onOutgoing = function(event, payload) {
      if (event !== 'chat-message' || !payload || !payload.message || payload.type === 'gif') return;
      var pc = pendingChat(usernameRef.current, payload);
      lastSent = pc;
      setChat(function(prev) { return prev.concat([pc]); });
      setTimeout(function() { setChat(function(prev) { return failChat(prev, pc.localId); }); }, 8000);
    };
    socket.onAnyOutgoing(onOutgoing);
    var onRefused = function() { setChat(function(prev) { return dropNewestPending(prev, usernameRef.current); }); };
    socket.on('chat-slow-mode', onRefused);
    socket.on('chat-paused', onRefused);
    // Sent too soon after the last one: send it again shortly instead of failing.
    var onChatRefused = function(d) {
      var reason = d && d.reason;
      if (reason === 'too-fast' && lastSent) {
        var m = lastSent; lastSent = null;
        setChat(function(prev) { return removeLocal(prev, m.localId); });
        setTimeout(function() { socket.emit('chat-message', { message: m.message, replyTo: m.replyTo }); }, 600);
        return;
      }
      onRefused();
      if (reason === 'signin') addToast('Sign in to chat', 'info');
      else if (reason === 'not-in-room') addToast('Still joining the room — try again in a moment', 'info');
    };
    socket.on('chat-refused', onChatRefused);
    var onRetry = function(e) {
      var m = e && e.detail;
      if (!m || !m.localId) return;
      setChat(function(prev) { return removeLocal(prev, m.localId); });
      socket.emit('chat-message', { message: m.message, replyTo: m.replyTo });
    };
    window.addEventListener('sw-chat-retry', onRetry);

    socket.on('chat-deleted', function(data) {
      if (!data || !data.id) return;
      setChat(function(prev) { return prev.filter(function(m) { return m.id !== data.id; }); });
    });

    socket.on('super-chat', function(sc) {
      if (!sc) return;
      if (roleRef.current === 'host') {
        var scCents = Math.floor(sc.amountCents || 0);
        var _scNewEarnings = sessionEarningsRef.current + scCents;
        sessionEarningsRef.current = _scNewEarnings;
        setSessionEarningsCents(_scNewEarnings);
        addToast('💬 Super Chat $' + (scCents / 100).toFixed(2) + ' from ' + (sc.username || 'viewer'), 'success');
      }
    });

    socket.on('earnings-update', function(data) {
      if (!data || roleRef.current !== 'host') return;
      var newTotal = Math.floor(data.sessionCents || 0);
      if (newTotal > sessionEarningsRef.current) {
        setSessionEarningsCents(newTotal);
        sessionEarningsRef.current = newTotal;
      }
    });

    socket.on('room-paywall', function(data) {
      if (!data) return;
      setPaidRoom({ enabled: !!data.enabled, priceCents: Math.floor(data.amountCents || data.priceCents || 0) });
      if (!data.enabled) setPaidUnlocked(false);
    });

    socket.on('new-subscription', function(data) {
      if (!data) return;
      var name = data.username || data.from_user || 'Someone';
      var tier = data.tier || 'fan';
      var tierLabel = tier === 'ride_or_die' ? '👑 RIDE OR DIE' : tier === 'supporter' ? '🥈 SUPPORTER' : '🥉 FAN';
      addToast('⭐ ' + name + ' subscribed at ' + tierLabel + '!', 'success');
      var floatId = Date.now() + Math.random();
      setGiftFloats(function(prev) { return prev.concat([{ floatId: floatId, emoji: '⭐', name: tierLabel + ' Sub', from_user: name, value_cents: data.price_cents || 0 }]); });
      setTimeout(function() { setGiftFloats(function(prev) { return prev.filter(function(g) { return g.floatId !== floatId; }); }); }, 5000);
      var subCents = Math.floor(data.price_cents || 0);
      var _subNewEarnings = sessionEarningsRef.current + subCents;
      sessionEarningsRef.current = _subNewEarnings;
      setSessionEarningsCents(_subNewEarnings);
    });

    socket.on('gift-payment-intent', function(data) {
      if (!data || !data.clientSecret) return;
      setGiftPayIntent({ clientSecret: data.clientSecret, paymentIntentId: data.paymentIntentId || null });
    });

    socket.on('gift-error', function(data) {
      addToast((data && data.message) || 'Gift failed', 'error');
    });

    socket.on('super-chat-payment-intent', function(data) {
      if (!data || !data.clientSecret) return;
      setSuperChatPayIntent({ clientSecret: data.clientSecret, paymentIntentId: data.paymentIntentId || null });
    });
    socket.on('super-chat-error', function(data) {
      if (!data) return;
      addToast((data && data.message) || 'Super chat failed', 'error');
    });

    socket.on('super-chat-tts-payment-intent', function(data) {
      if (!data || !data.clientSecret) return;
      setSuperChatTtsPayIntent({ clientSecret: data.clientSecret, paymentIntentId: data.paymentIntentId || null });
    });
    socket.on('super-chat-tts-error', function(data) {
      if (!data) return;
      addToast((data && data.message) || 'Voice super chat failed', 'error');
    });

    socket.on('merch-order-payment-intent', function(data) {
      if (!data || !data.clientSecret) return;
      setMerchPayIntent({ clientSecret: data.clientSecret, paymentIntentId: data.paymentIntentId || null });
    });
    socket.on('merch-order-error', function(data) {
      if (!data) return;
      addToast((data && data.message) || 'Merch order failed', 'error');
    });

    socket.on('clip-render-done', function(data) {
      if (!data) return;
      addToast('Clip ready: ' + (data.label || 'clip'), 'success');
    });
    socket.on('clip-render-error', function(data) {
      if (!data) return;
      addToast((data && data.error) || 'Clip render failed', 'error');
    });

    socket.on('host:primary-changed', function(data) {
      if (!data) return;
      var isPrimary = data.socketId === socket.id;
      if (isPrimary) addToast('You are now the primary host', 'success');
    });

    socket.on('bot-log', function(log) {
      if (!log) return;
      setBotLogs(function(prev) { return [...prev.slice(-100), { ...log, id: Date.now() + Math.random() }]; });
    });

    socket.on('go-live-confirmed', function() {
      setIsLive(true);
      liveStartRef.current = Date.now();
      peakViewerRef.current = 0;
      passedMilestonesRef.current = {};
      sessionEarningsRef.current = 0;
      setLoveTotal(0);
      addToast('🔴 LIVE! Stream is broadcasting', 'success');
    });

    socket.on('love-update', function(data) {
      if (!data || String(data.roomId) !== String(APP_ID)) return;
      setLoveTotal(data.total || 0);
    });

    socket.on('stream-goal-set', function(data) {
      if (!data || String(data.roomId) !== String(APP_ID)) return;
      setStreamGoal({ label: data.label || 'Stream Goal', goalCents: data.target || 0 });
    });
    socket.on('stream-goal-clear', function(data) {
      if (!data || String(data.roomId) !== String(APP_ID)) return;
      setStreamGoal(null);
      try { localStorage.removeItem('sw_stream_goal'); } catch(e) {}
    });
    socket.on('stream-goal-progress', function(data) {
      if (!data || !data.currentCents) return;
      var newTotal = Math.floor(data.currentCents);
      if (newTotal > sessionEarningsRef.current) {
        setSessionEarningsCents(newTotal);
        sessionEarningsRef.current = newTotal;
      }
    });

    socket.on('stream-alert', function(data) {
      if (!data) return;
      if (data.type === 'live') {
        addToast((data.title || 'SeeWhy LIVE is streaming!'), 'info');
      } else if (data.type === 'ended') {
        addToast('Stream has ended', 'info');
      }
    });

    socket.on('battle-result', function(data) {
      if (!data || !data.winner) return;
      addToast('🏆 ' + data.winner + ' wins the battle!', 'success');
    });

    socket.on('gem-send', function(data) {
      if (!data || !data.user) return;
      addToast('💎 ' + data.user + ' sent ' + data.amount + ' gems', 'gift');
    });

    socket.on('moderation-action', function(data) {
      if (!data || !data.user) return;
      var msg = data.action === 'ban' ? '🚫 ' + data.user + ' was auto-banned (Guardian)'
              : data.action === 'mute' ? '🔇 ' + data.user + ' was auto-muted (Guardian)'
              : '⚠️ ' + data.user + ' flagged by Guardian (score ' + data.score + ')';
      addToast(msg, data.action === 'ban' ? 'error' : data.action === 'mute' ? 'warning' : 'info');
    });

    socket.on('broadcast-ended', function(data) {
      setIsLive(false);
      var durationSecs = liveStartRef.current ? Math.floor((Date.now() - liveStartRef.current) / 1000) : 0;
      liveStartRef.current = null;
      addToast('Stream ended', 'info');
      // Viewers get the public "that's a wrap" payload (recap === false) and
      // LiveRoomPage shows them the wrap screen — the earnings recap is host-only.
      if (data && data.recap === false) return;
      var recap = {
        durationSecs:   durationSecs,
        peakViewers:    (data && data.peakViewers)         || peakViewerRef.current,
        earningsCents:  (data && data.sessionRevenueCents) || sessionEarningsRef.current,
        topGifters:     (data && data.topGifters)          || [],
        clipCount:      (data && data.clipCount)           || 0,
        superChatCount: (data && data.superChatCount)      || 0,
      };
      setStreamRecap(recap);
      window.history.pushState({ swOverlay: 'recap' }, '');
      peakViewerRef.current = 0;
      sessionEarningsRef.current = 0;
      setSessionEarningsCents(0);
    });

    socket.on('fades-event', function(data) {
      if (data && data.scores) setFadesScores(data.scores);
    });

    // The media server couldn't take this room any more: everyone reconnects
    // in direct mode (browser to browser).
    socket.on('media-mode', function(d) {
      if (d && d.mode === 'p2p' && socket.swMediaMode !== 'p2p') window.location.reload();
      // The media server lost this room and took it back: reconnect.
      if (d && d.mode === 'sfu' && d.reset) window.location.reload();
    });

    socket.on('new-producer', function(data) {
      if (!data || !data.guestId || !data.producerId) return;
      setGuests(function(prev) {
        var found = false;
        var updated = prev.map(function(g) {
          var gid = g.guestId ? g.guestId : g.userId;
          if (gid !== data.guestId) return g;
          found = true;
          var update = Object.assign({}, g);
          if (data.kind === 'video') { update.producerId = data.producerId; update.remoteCamOff = false; }
          if (data.kind === 'audio') update.audioProducerId = data.producerId;
          return update;
        });
        // Producer arrived before roster-update added this guest — store a placeholder
        // so roster-update's merge logic picks up the producerId when it arrives.
        if (!found) {
          var placeholder = { guestId: data.guestId, userId: data.guestId };
          if (data.kind === 'video') { placeholder.producerId = data.producerId; placeholder.remoteCamOff = false; }
          if (data.kind === 'audio') placeholder.audioProducerId = data.producerId;
          return updated.concat([placeholder]);
        }
        return updated;
      });
    });

    socket.on('join-room-ack', function(ackData) {
      if (!ackData) return;
      // LiveRoomPage may mount after this fires (fast join, tab switch): it
      // replays the latest ack so WebRTC still connects.
      socket.swLastJoinAck = ackData.error ? null : ackData;
      if (!ackData.error) socket.swMediaMode = ackData.mediaMode === 'p2p' ? 'p2p' : 'sfu';
      // The server gave back a seat held across a reload (or otherwise settled
      // the role): show that role, not the one in the link.
      if (!ackData.error && ackData.myRole && ackData.myRole !== roleRef.current &&
          (ackData.myRole === 'guest' || ackData.myRole === 'cohost') && roleRef.current === 'viewer') {
        roleRef.current = ackData.myRole;
        setRole(ackData.myRole);
      }
      if (ackData.error) {
        addToast('Failed to go live: ' + ackData.error, 'error');
        setActiveTab('discover');
        return;
      }
      if (Array.isArray(ackData.existingProducers)) {
        setGuests(function(prev) {
          var prevMap = {};
          prev.forEach(function(g) { var gid = g.guestId || g.userId; if (gid) prevMap[gid] = g; });
          // Apply producers to existing guests
          var updated = prev.map(function(g) {
            var gid = g.guestId ? g.guestId : g.userId;
            var update = Object.assign({}, g);
            for (var i = 0; i < ackData.existingProducers.length; i++) {
              var p = ackData.existingProducers[i];
              if (p.guestId !== gid) continue;
              if (p.kind === 'video') { update.producerId = p.producerId; update.remoteCamOff = !!p.paused; }
              if (p.kind === 'audio') { update.audioProducerId = p.producerId; update.remoteMicOff = !!p.paused; }
            }
            return update;
          });
          // Also add placeholders for any producers from guests not yet in the list
          var added = {};
          for (var i = 0; i < ackData.existingProducers.length; i++) {
            var p = ackData.existingProducers[i];
            if (!p.guestId || prevMap[p.guestId]) continue;
            if (!added[p.guestId]) {
              added[p.guestId] = { guestId: p.guestId, userId: p.guestId };
            }
            if (p.kind === 'video') { added[p.guestId].producerId = p.producerId; added[p.guestId].remoteCamOff = !!p.paused; }
            if (p.kind === 'audio') { added[p.guestId].audioProducerId = p.producerId; added[p.guestId].remoteMicOff = !!p.paused; }
          }
          var addedArr = Object.keys(added).map(function(k) { return added[k]; });
          return addedArr.length ? updated.concat(addedArr) : updated;
        });
      }
      if (ackData.isLive) {
        setIsLive(true);
        // The server sends unix seconds; the timer counts in ms.
        if (!liveStartRef.current) liveStartRef.current = ackData.liveStartedAt ? (ackData.liveStartedAt < 1e12 ? ackData.liveStartedAt * 1000 : ackData.liveStartedAt) : Date.now();
        if (ackData.streamTitle) setInitialStreamTitle(ackData.streamTitle);
      }
      if (ackData.streamGoal) {
        setStreamGoal({ label: ackData.streamGoal.label || 'Stream Goal', goalCents: ackData.streamGoal.target || 0 });
      }
      if (typeof ackData.sessionRevenueCents === 'number' && ackData.sessionRevenueCents > 0) {
        setSessionEarningsCents(ackData.sessionRevenueCents);
        sessionEarningsRef.current = ackData.sessionRevenueCents;
      }
    });

    socket.on('producer-closed', function(data) {
      if (!data || !data.producerId) return;
      setGuests(function(prev) {
        return prev.map(function(g) {
          var update = Object.assign({}, g);
          if (g.producerId      === data.producerId) { update.producerId = null; update.remoteCamOff = false; }
          if (g.audioProducerId === data.producerId) update.audioProducerId = null;
          return update;
        });
      });
    });

    // Mic pauses (kind 'audio') mark the guest's mic off; video pauses mark cam off.
    var _onProducerPauseState = function(data, paused) {
      if (!data || !data.producerId) return;
      setGuests(function(prev) {
        return prev.map(function(g) {
          var gid = g.guestId ? g.guestId : g.userId;
          if (data.kind === 'audio') {
            if (!data.guestId || gid !== data.guestId) return g;
            return Object.assign({}, g, { remoteMicOff: paused, remoteMuted: paused ? g.remoteMuted : false });
          }
          if (g.producerId !== data.producerId) return g;
          return Object.assign({}, g, { remoteCamOff: paused });
        });
      });
    };
    socket.on('producer-paused', function(data) { _onProducerPauseState(data, true); });
    socket.on('producer-resumed', function(data) { _onProducerPauseState(data, false); });

    socket.on('guest-muted', function(data) {
      if (!data || !data.guestId) return;
      setGuests(function(prev) {
        return prev.map(function(g) {
          var gid = g.guestId ? g.guestId : g.userId;
          if (gid !== data.guestId) return g;
          return Object.assign({}, g, { remoteMuted: true, hostMuted: true });
        });
      });
    });

    socket.on('muted', function() {
      onRefused();
      addToast('⚠ Your chat has been restricted by SwanyBot', 'error');
    });

    socket.on('fanout-failed', function() {
      addToast('⚠ Stream fanout lost — attempting to reconnect', 'error');
    });

    socket.on('fanout-restarted', function(data) {
      var attempt = data && data.attempt ? ' (attempt ' + data.attempt + ')' : '';
      addToast('✓ Stream fanout reconnected' + attempt, 'success');
    });

    socket.on('guest-unmuted', function(data) {
      if (!data || !data.guestId) return;
      setGuests(function(prev) {
        return prev.map(function(g) {
          var gid = g.guestId ? g.guestId : g.userId;
          if (gid !== data.guestId) return g;
          // Lifting a host mute doesn't turn the mic on; producer-resumed does.
          return Object.assign({}, g, { hostMuted: false });
        });
      });
    });

    socket.on('guest-cam-state', function(data) {
      if (!data || !data.guestId) return;
      setGuests(function(prev) {
        return prev.map(function(g) {
          var gid = g.guestId ? g.guestId : g.userId;
          if (gid !== data.guestId) return g;
          return Object.assign({}, g, { remoteCamOff: !!data.camOff });
        });
      });
    });

    socket.on('guest-mic-state', function(data) {
      if (!data || !data.guestId) return;
      setGuests(function(prev) {
        return prev.map(function(g) {
          var gid = g.guestId ? g.guestId : g.userId;
          if (gid !== data.guestId) return g;
          return Object.assign({}, g, { remoteMuted: !!data.muted });
        });
      });
    });

    socket.on('guest-kicked', function(data) {
      if (!data || !data.guestId) return;
      setGuests(function(prev) {
        return prev.filter(function(g) {
          var gid = g.guestId ? g.guestId : g.userId;
          return gid !== data.guestId;
        });
      });
      addToast('A guest was removed from the room', 'info');
    });

    socket.on('you-were-kicked', function(data) {
      if (data && data.roomId && data.roomId !== APP_ID) return;
      addToast('⚠ You were removed from this room by the host', 'error');
    });

    socket.on('panel:invite_received', function(payload) {
      if (!payload || payload.roomId !== APP_ID) return;
      setPanelInvite({ fromUserId: payload.fromUserId, fromUsername: payload.fromUsername || 'the host' });
      if (activeTab !== 'panel') {
        addToast('🎙 ' + (payload.fromUsername || 'The host') + ' invited you to the panel — open the Panel tab', 'info');
      }
    });

    socket.on('user-sync', function(data) {
      if (!data || !data.event) return;
      if (data.event === 'device_joined' && data.socketId && data.socketId !== socket.id) {
        if (data.deviceCount && data.deviceCount > 1) {
          addToast('📱 You joined this room on another device (' + data.deviceCount + ' connections)', 'info');
        }
      } else if (data.event === 'device_left') {
        if (data.remainingDevices > 0) {
          addToast('📵 A device disconnected (' + data.remainingDevices + ' still connected)', 'info');
        }
      } else if (data.event === 'role_changed' && data.role) {
        setRole(data.role);
        // Toast only if role-changed didn't already show one (avoid duplicates for the current socket)
        if (data.role === 'cohost') {
          addToast('🌟 You are now a Co-Host! You have moderator controls.', 'success');
        } else if (data.role !== 'cohost') {
          addToast('Your role was updated to ' + data.role, 'info');
        }
      } else if (data.event === 'state_requested' && data.requestingSocketId) {
        // Another device of ours just connected — share our current state
        socket.emit('user:respond-state', {
          targetSocketId: data.requestingSocketId,
          tab: activeTabRef.current,
          roomId: APP_ID
        });
      } else if (data.event === 'state_response' && data.roomId) {
        // Another device told us it's in a room — offer to sync
        setSyncRejoinBanner({ roomId: data.roomId, role: data.role || 'viewer', tab: data.tab || 'room' });
      } else if (data.event === 'force_disconnect') {
        addToast('🔒 This device was signed out remotely.', 'info');
        socket.disconnect();
      }
    });

    socket.on('role-changed', function(data) {
      if (!data || !data.guestId) return;
      setGuests(function(prev) {
        return prev.map(function(g) {
          var gid = g.guestId ? g.guestId : g.userId;
          if (gid !== data.guestId) return g;
          return Object.assign({}, g, { role: data.role });
        });
      });
      // If this is the current user, update our own role immediately
      if (data.guestId === userId) {
        // Moving between viewer and the stage changes what this socket may do
        // (viewers can't publish). Rejoin so the server hands out a send
        // transport and LiveRoomPage rebuilds WebRTC with the new role.
        var _wasViewer = roleRef.current === 'viewer';
        var _isViewer  = data.role === 'viewer';
        if (_wasViewer !== _isViewer) {
          rtcManager.destroy();
          socket.emit('join-room', Object.assign({}, joinPayload, { role: data.role, username: usernameRef.current, birthDate: localStorage.getItem('sw_dob') || '' }), function(ack) {
            if (ack && ack.error) addToast('Could not switch to stage: ' + ack.error, 'error');
          });
        }
        roleRef.current = data.role;
        setRole(data.role);
        if (data.role === 'cohost') {
          addToast('🌟 You are now a Co-Host! You have moderator controls.', 'success');
        } else if (data.role === 'guest') {
          addToast('You are now a Guest on stage.', 'info');
        } else if (data.role === 'viewer') {
          addToast('You have been moved to viewer.', 'info');
        }
      }
    });

    socket.on('host-alert', function(data) {
      if (!data) return;
      if (data.type === 'engagement_surge') {
        addToast('🚀 SURGE! Viewers up ' + data.pct + '% in 60s — ' + data.viewers + ' watching!', 'success');
      } else if (data.type === 'viewers_drop') {
        addToast('⚠ Viewer drop: ' + data.current + ' (was ' + data.previous + ')', 'info');
      } else if (data.type === 'revenue_milestone') {
        addToast('💰 ' + data.message, 'success');
      } else if (data.type === 'retention_coach') {
        addToast(data.message, 'info');
      } else if (data.message) {
        addToast(data.message, 'info');
      }
    });

    socket.on('stage-invite', function(data) {
      if (!data || data.guestId !== userId) return;
      addToast('🎙 You\'ve been invited to speak on stage!', 'success');
    });

    socket.on('stage-remove', function(data) {
      if (!data || !data.guestId || data.guestId !== userId) return;
      addToast('You have been removed from the audio stage', 'error');
    });

    socket.on('sound-fx', function(data) {
      if (!data || !data.sfxId) return;
      var sfx = SOUNDS.find(function(s) { return s.id === data.sfxId; });
      if (sfx) playSound(sfx);
    });

    socket.on('overlay-update', function(data) {
      if (!data || !data.overlay) return;
      setOverlayConfig(data.overlay);
    });

    socket.on('stream-info', function(data) {
      if (!data) return;
      setStreamInfo({ title: data.title || '', category: data.category || '', desc: data.desc || '' });
    });

    socket.on('watch-party-started', function() {
      addToast('🎉 Watch Party started! Head to the WATCH tab.', 'success');
    });

    socket.on('host-disconnected', function() {
      addToast('Host lost connection — waiting for them to reconnect…', 'error');
    });

    socket.on('server:restarting', function(data) {
      addToast('Quick server update \u2014 you\u2019ll be back in a few seconds, in the same place.', 'info');
    });

    socket.on('remix:show-ready', function(data) { if (data && data.id) setShowReady(data); });
    socket.on('notification', function(data) {
      if (!data || !data.message) return;
      var kind = data.type || '';
      var toastType = (kind === 'gift' || kind === 'subscription' || kind === 'super_chat' || kind === 'merch') ? 'success' : 'info';
      addToast(data.message, toastType);
    });

    socket.on('collab-request', function(data) {
      if (!data || !data.from) return;
      addToast('📩 Collab request from ' + data.from + '!', 'info');
    });

    socket.on('collab-accept', function(data) {
      if (!data) return;
      addToast('🤝 ' + (data.partner || data.from || 'Creator') + ' accepted collab!', 'success');
    });

    socket.on('aura-message', function(data) {
      if (!data || !data.text) return;
      var msg = { text: data.text, mode: data.mode || 'hype', ts: Date.now() };
      setAuraMessages(function(prev) { return [msg].concat(prev.slice(0, 19)); });
      setAuraUnread(function(n) { return n + 1; });
    });

    socket.on('dm:new', function() {
      setDmUnread(function(n) { return n + 1; });
    });

    socket.on('user-muted', function(data) {
      if (!data) return;
      addToast('Guardian muted a user: ' + (data.reason || 'violation'), 'info');
    });

    socket.on('battle:challenge', function(data) {
      if (!data) return;
      var challenger = data.challenger_name || data.challenger_username || data.challenger_id || 'Someone';
      addToast('⚔️ ' + challenger + ' challenged you to a PK Battle!', 'info');
      setActiveBattleChallenge(data);
    });

    socket.on('battle:accept', function(data) {
      if (!data) return;
      var defender = data.defender_name || data.defender_username || data.defender_id || 'Your opponent';
      addToast('✅ ' + defender + ' accepted your PK Challenge!', 'success');
    });

    socket.on('battle:decline', function(data) {
      if (!data) return;
      addToast('❌ Your PK challenge was declined.', 'info');
    });

    socket.on('creator-followed', function(data) {
      if (!data || !data.follower) return;
      if (roleRef.current === 'host' || roleRef.current === 'cohost') {
        addToast('❤️ ' + data.follower + ' followed you!', 'success');
      }
    });

    // ── Panel events ───────────────────────────────────────────────────────
    socket.on('panel:slot_assigned', function(data) {
      if (!data || !data.slot) return;
      var slotUserId = data.slot.userId || data.slot.user_id;
      if (!slotUserId) return;
      setGuests(function(prev) {
        var exists = false;
        var updated = prev.map(function(g) {
          var gid = g.guestId || g.userId;
          if (gid !== slotUserId) return g;
          exists = true;
          return Object.assign({}, g, { panelSlot: data.slot.slot_number || data.slot.slotNumber });
        });
        if (!exists) updated = updated.concat([{ guestId: slotUserId, userId: slotUserId, username: data.slot.username || slotUserId, panelSlot: data.slot.slot_number || data.slot.slotNumber }]);
        return updated;
      });
    });

    socket.on('panel:slot_released', function(data) {
      if (!data) return;
      var slotUserId = data.userId;
      if (!slotUserId) return;
      setGuests(function(prev) {
        return prev.map(function(g) {
          var gid = g.guestId || g.userId;
          if (gid !== slotUserId) return g;
          return Object.assign({}, g, { panelSlot: null });
        });
      });
    });

    socket.on('panel:hand_update', function(data) {
      if (!data || !data.userId) return;
      setGuests(function(prev) {
        return prev.map(function(g) {
          var gid = g.guestId || g.userId;
          if (gid !== data.userId) return g;
          return Object.assign({}, g, { handRaised: Boolean(data.raised) });
        });
      });
    });

    socket.on('panel:layout_update', function(data) {
      if (!data || !data.slot) return;
      var slotUserId = data.slot.userId || data.slot.user_id;
      if (!slotUserId) return;
      setGuests(function(prev) {
        return prev.map(function(g) {
          var gid = g.guestId || g.userId;
          if (gid !== slotUserId) return g;
          return Object.assign({}, g, { slotExpanded: Boolean(data.slot.is_expanded || data.slot.isExpanded) });
        });
      });
    });

    socket.on('panel:reaction', function(data) {
      if (!data || !data.emoji || !data.guestId) return;
      var rid = Date.now() + Math.random();
      setPanelReactions(function(prev) { return prev.concat([{ id: rid, guestId: data.guestId, emoji: data.emoji, ts: Date.now() }]); });
      setTimeout(function() {
        setPanelReactions(function(prev) { return prev.filter(function(r) { return r.id !== rid; }); });
      }, 2500);
    });

    return function() {
      stopNetReporter();
      socket.off('connect',    onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('roster-update');
      socket.off('viewer-count');
      socket.off('chat-message');
      socket.off('autopilot:whisper');
      socket.offAnyOutgoing(onOutgoing);
      socket.off('chat-slow-mode', onRefused);
      socket.off('chat-paused', onRefused);
      socket.off('chat-refused', onChatRefused);
      window.removeEventListener('sw-chat-retry', onRetry);
      socket.off('room-paywall');
      socket.off('bot-log');
      socket.off('go-live-confirmed');
      socket.off('broadcast-ended');
      socket.off('fades-event');
      socket.off('new-producer');
      socket.off('join-room-ack');
      socket.off('producer-closed');
      socket.off('producer-paused');
      socket.off('producer-resumed');
      socket.off('host-alert');
      socket.off('guest-muted');
      socket.off('muted');
      socket.off('fanout-failed');
      socket.off('fanout-restarted');
      socket.off('guest-unmuted');
      socket.off('guest-cam-state');
      socket.off('guest-mic-state');
      socket.off('guest-kicked');
      socket.off('you-were-kicked');
      socket.off('panel:invite_received');
      socket.off('user-sync');
      socket.off('role-changed');
      socket.off('overlay-update');
      socket.off('stream-info');
      socket.off('watch-party-started');
      socket.off('aura-message');
      socket.off('user-muted');
      socket.off('battle:challenge');
      socket.off('battle:accept');
      socket.off('battle:decline');
      socket.off('creator-followed');
      socket.off('username-updated');
      socket.off('super-chat');
      socket.off('earnings-update');
      socket.off('panel:slot_assigned');
      socket.off('panel:slot_released');
      socket.off('panel:hand_update');
      socket.off('panel:layout_update');
      socket.off('panel:reaction');
      socket.off('gift-payment-intent');
      socket.off('super-chat-payment-intent');
      socket.off('gift-error');
      socket.off('super-chat-error');
      socket.off('super-chat-tts-payment-intent');
      socket.off('super-chat-tts-error');
      socket.off('merch-order-payment-intent');
      socket.off('merch-order-error');
      socket.off('clip-render-done');
      socket.off('clip-render-error');
      socket.off('host:primary-changed');
      socket.off('stage-invite');
      socket.off('stage-remove');
      socket.off('sound-fx');
      socket.off('notification');
      socket.off('remix:show-ready');
      socket.off('collab-request');
      socket.off('collab-accept');
      socket.off('chat-deleted');
      socket.off('stream-goal-progress');
      socket.off('stream-goal-set');
      socket.off('stream-goal-clear');
      socket.off('love-update');
      socket.off('new-subscription');
      socket.off('host-disconnected');
      socket.off('server:restarting');
      socket.off('stream-alert');
      socket.off('battle-result');
      socket.off('gem-send');
      socket.off('moderation-action');
    };
  }, [userId, addToast]);

  useEffect(function() {
    uptimeRef.current = setInterval(function() {
      if (isLive && liveStartRef.current) {
        setUptime(Math.floor((Date.now() - liveStartRef.current) / 1000));
      }
    }, 1000);
    return function() { clearInterval(uptimeRef.current); };
  }, [isLive]);

  useEffect(function() {
    localStorage.setItem('sw_branding', JSON.stringify(branding));
  }, [branding]);

  useEffect(function() {
    if (streamGoal) {
      try { localStorage.setItem('sw_stream_goal', JSON.stringify(streamGoal)); } catch(e) {}
    } else {
      try { localStorage.removeItem('sw_stream_goal'); } catch(e) {}
    }
  }, [streamGoal]);

  var handleNameSubmit = function() {
    var name = cleanName(nameInput);
    if (!isRealName(name)) { setNameError('Pick a name people will see (not Guest, Viewer or Anonymous).'); return; }
    setNameError('');
    localStorage.setItem('sw_username', name);
    usernameRef.current = name;
    setUsername(name);
    setShowNameModal(false);
    if (nameBlockedRef.current && nameRejoinRef.current) { nameBlockedRef.current = false; nameRejoinRef.current(); }
  }

  var saveNameEdit = function() {
    var name = cleanName(nameEditVal);
    if (!name) { setEditingName(false); return; }
    if (!isRealName(name)) { addToast('Pick a real display name', 'error'); return; }
    localStorage.setItem('sw_username', name);
    setUsername(name);
    setEditingName(false);
    if (socketRef.current) socketRef.current.emit('update-username', { roomId: APP_ID, userId: userId, username: name });
    addToast('Name updated', 'success');
  }

  var shareRoom = function() {
    var url = window.location.origin;
    if (navigator.share) {
      navigator.share({ title: 'SeeWhy LIVE', text: 'Join me on SeeWhy LIVE!', url: url }).catch(function() {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(function() { addToast('Link copied!', 'success'); }).catch(function() {});
    }
  }

  var formatUptime = function(s) {
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    return (h > 0 ? String(h).padStart(2,'0') + ':' : '') + String(m).padStart(2,'0') + ':' + String(sec).padStart(2,'0');
  }

  useEffect(function() {
    var checkHealth = function() {
      fetch('/api/health').then(function(r) {
        setApiHealth(r.ok ? 'good' : 'degraded');
      }).catch(function() { setApiHealth('down'); });
    }
    checkHealth();
    var healthInterval = setInterval(checkHealth, 30000);
    return function() { clearInterval(healthInterval); };
  }, []);

  if (PAIR_MODE) {
    return (
      <Suspense fallback={null}>
        <PairScreen socket={socketRef.current} />
      </Suspense>
    );
  }

  if (VIEW_MODE === 'stage' && !showNameModal) {
    // The TV board needs a name like any viewer (asked below); the age gate still applies.
    if (showAgeGate) {
      return <AgeGate role="viewer" minAge={ageGateInfo && ageGateInfo.minAge} reason={ageGateInfo && ageGateInfo.reason} message={ageGateInfo && ageGateInfo.message} onConfirm={onAgeGateDone} />;
    }
    return (
      <div data-testid="stage-display" style={{ height: '100dvh', background: '#000', color: 'var(--text)', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        <ErrorBoundary>
          {followGate ? (
            <FollowGateScreen hostId={followGate.hostId} addToast={addToast}
              onSignIn={function() { setShowLoginModal(true); }}
              onFollowed={function() { setFollowGate(null); if (rejoinRef.current) rejoinRef.current(); }} />
          ) : lockedDoor ? (
            <LockedDoor socket={socketRef.current} canKnock={lockedDoor.canKnock}
              onIn={function() { setLockedDoor(null); if (rejoinRef.current) rejoinRef.current(); }}
              onFindRooms={function() { setLockedDoor(null); leftRoomRef.current = true; setActiveTab('discover'); }} />
          ) : paidRoom.enabled && !paidUnlocked ? (
            <PaywallScreen priceCents={paidRoom.priceCents} onUnlock={onPpvUnlocked} addToast={addToast} />
          ) : (
            <Suspense fallback={ROOM_FALLBACK}><LiveRoomPage
              socket={socketRef.current}
              guests={guests}
              chat={chat}
              setChat={setChat}
              isLive={isLive}
              setIsLive={setIsLive}
              initialStreamTitle={initialStreamTitle}
              userId={userId}
              username={username}
              role="viewer"
              roomId={APP_ID}
              branding={branding}
              addToast={addToast}
              overlayConfig={overlayConfig}
              viewerCount={viewerCount}
              streamInfo={streamInfo}
              streamGoal={streamGoal}
              setStreamGoal={setStreamGoal}
              sessionEarningsCents={0}
              viewMode="stage"
              onLeave={function() { window.location.replace(window.location.origin + '/'); }}
            /></Suspense>
          )}
        </ErrorBoundary>
        <Toasts toasts={toasts} />
      </div>
    );
  }

  // Twist vote page: needs a signed-in account, not a room display name.
  if (twistOpen && !showLoginModal) {
    // 18+ to take part: the age check comes first, the room's name prompt never.
    if (showAgeGate) {
      return <AgeGate role={role} minAge={ageGateInfo && ageGateInfo.minAge} reason={ageGateInfo && ageGateInfo.reason} message={ageGateInfo && ageGateInfo.message} onConfirm={onAgeGateDone} />;
    }
    var _twistSignedIn = false;
    try { _twistSignedIn = !!localStorage.getItem('sw_token'); } catch (e) {}
    return (
      <Suspense fallback={<div style={{ minHeight: '100dvh', background: 'var(--bg)' }} />}>
        <TwistVote episodeId={TWIST_ID} signedIn={_twistSignedIn}
          onSignIn={function() { setShowLoginModal(true); }}
          onClose={function() {
            try { var u = new URL(window.location.href); u.searchParams.delete('twist'); window.history.replaceState(null, '', u.pathname + u.search); } catch (e) {}
            setTwistOpen(false);
          }} />
      </Suspense>
    );
  }
  if (showLoginModal) {
    return <Login
      onClose={function() { setShowLoginModal(false); }}
      onSuccess={function(newRole, newUserId, extra) {
        onSignedIn(newRole, newUserId, extra);
        setShowLoginModal(false);
      }}
    />;
  }

  if (showWelcome) {
    return <WelcomeCard roomId={APP_ID} addToast={addToast} onDone={function(h) {
      setShowWelcome(false);
      if (h) {
        usernameRef.current = h; setUsername(h); setShowNameModal(false);
        if (nameBlockedRef.current && nameRejoinRef.current) { nameBlockedRef.current = false; nameRejoinRef.current(); }
        if (socketRef.current) socketRef.current.emit('update-username', { roomId: APP_ID, userId: userId, username: h });
      }
    }} />;
  }

  if (showNameModal) {
    return (
      <div style={{ position: 'fixed', inset: 0, background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 24 }}>
        <div style={{ width: '100%', maxWidth: 360, display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 48, color: 'var(--text)', letterSpacing: 2, lineHeight: 1 }}>SeeWhy LIVE</div>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--muted)', marginTop: 4, letterSpacing: 1.2 }}>v33.0 · WASHINGTON CLASSIC</div>
          </div>
          <div style={{ background: 'rgba(var(--surf-rgb),.95)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 14, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 18, color: 'var(--text)', letterSpacing: 1 }}>What's your display name?</div>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>This is how others see you in the room</div>
            </div>
            <input
              autoFocus
              type="text"
              maxLength={32}
              placeholder="Enter your name..."
              value={nameInput}
              onChange={function(e) { setNameInput(e.target.value); if (nameError) setNameError(''); }}
              onKeyDown={function(e) { if (e.key === 'Enter') handleNameSubmit(); }}
              style={{ width: '100%', boxSizing: 'border-box', background: 'var(--bg)', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 9, padding: '12px 14px', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 18, outline: 'none', letterSpacing: 0.5 }}
            />
            <button
              onClick={handleNameSubmit}
              disabled={!nameInput.trim()}
              style={{ width: '100%', padding: '13px', background: nameInput.trim() ? 'linear-gradient(135deg,#800020,#C01838)' : 'rgba(var(--surf-rgb),.5)', border: '1px solid ' + (nameInput.trim() ? '#C01838' : 'var(--muted)'), borderRadius: 9, color: nameInput.trim() ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, letterSpacing: 1.5, cursor: nameInput.trim() ? 'pointer' : 'default' }}>
              JOIN THE ROOM
            </button>
            {nameError ? <div data-testid="name-error" style={{ color: '#FF6B81', fontFamily: "'DM Mono',monospace", fontSize: 11, textAlign: 'center' }}>{nameError}</div> : null}
              <button
                onClick={function() { setShowLoginModal(true); }}
                style={{ background: 'none', border: 'none', color: 'var(--muted)', fontFamily: "'DM Mono',monospace", fontSize: 11, cursor: 'pointer', textDecoration: 'underline', textAlign: 'center' }}
              >
                Have an account? Sign in with email — no password
              </button>
              <div style={{ borderTop: '1px solid rgba(var(--ink-rgb),.08)', paddingTop: 14 }}>
                <JoinWithCode />
              </div>
          </div>
        </div>
      </div>
    );
  }

  if (showAgeGate) {
    return <AgeGate role={role} minAge={ageGateInfo && ageGateInfo.minAge} reason={ageGateInfo && ageGateInfo.reason} message={ageGateInfo && ageGateInfo.message} onConfirm={onAgeGateDone} />;
  }


  if (VIEW_MODE === 'control') {
    return (
      <div style={{ minHeight: '100dvh', background: 'var(--bg)' }}>
        <ErrorBoundary>
          <Suspense fallback={<div style={{ padding: 24, fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--muted)', letterSpacing: 1.2 }}>LOADING REMOTE...</div>}>
            <ControlPanel
              socket={socketRef.current}
              role={role}
              userId={userId}
              username={username}
              isLive={isLive}
              viewerCount={viewerCount}
              guests={guests}
              addToast={addToast}
              onClaimHost={function() {
                var tok = '';
                try { tok = localStorage.getItem('sw_token') || ''; } catch (e) {}
                if (!tok) { setShowLoginModal(true); return; }
                handleGoLive();
              }}
            />
          </Suspense>
        </ErrorBoundary>
        <Toasts toasts={toasts} />
      </div>
    );
  }

  if (splash) {
    return (
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, overflow: 'hidden' }}>
        <style dangerouslySetInnerHTML={{ __html: [
          '@keyframes splashFade{from{opacity:0;transform:scale(.94)}to{opacity:1;transform:scale(1)}}',
          '@keyframes splashPulse{0%,100%{box-shadow:0 0 0 0 rgba(var(--gold-rgb),.5)}70%{box-shadow:0 0 0 24px rgba(var(--gold-rgb),0)}}',
          '@keyframes splashBar{0%{opacity:.2}50%{opacity:1}100%{opacity:.2}}',
          '@keyframes splashDot{0%,100%{transform:scaleY(.3)}50%{transform:scaleY(1)}}',
        ].join('') }} />
        <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 50% 40%, rgba(128,0,32,.18) 0%, transparent 70%)' }} />
        <div style={{ textAlign: 'center', animation: 'splashFade .5s ease', position: 'relative', zIndex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 8 }}>
            {[0,1,2,3,4].map(function(i) {
              return <div key={i} style={{ width: 4, borderRadius: 2, background: i % 2 === 0 ? '#800020' : 'var(--gold)', height: 18 + (i === 2 ? 14 : i === 1 || i === 3 ? 8 : 0), animation: 'splashDot 1s ease ' + (i * .1) + 's infinite' }} />;
            })}
          </div>
          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 62, color: 'var(--text)', letterSpacing: 5, lineHeight: 1, animation: 'splashPulse 1.8s infinite' }}>SeeWhy LIVE</div>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--gold-ink)', marginTop: 6, letterSpacing: 1.5 }}>v33.0 · WASHINGTON CLASSIC</div>
          <div style={{ marginTop: 14, display: 'flex', gap: 8, justifyContent: 'center' }}>
            {['DOMINO ENTERTAINMENT','VIBENBONES','WASHINGTON DC'].map(function(label, i) {
              return <span key={i} style={{ background: 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 4, padding: '3px 9px', color: 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 11, fontWeight: 700, letterSpacing: 1 }}>{label}</span>;
            })}
          </div>
          {nextEventCountdown && (
            <div style={{ background: 'rgba(128,0,32,.3)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 10, padding: '10px 20px', textAlign: 'center', marginTop: 10 }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 11, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 4 }}>NEXT EVENT</div>
              <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 16, color: 'var(--gold-ink)', letterSpacing: 1.2 }}>{nextEventCountdown.label}</div>
              <CountdownClock targetTs={nextEventCountdown.ts} />
            </div>
          )}
          <div style={{ marginTop: 24, display: 'flex', gap: 4, justifyContent: 'center', alignItems: 'flex-end', height: 28 }}>
            {[4,7,5,9,6,8,4,6,9,7,5,8,6].map(function(h, i) {
              return <div key={i} style={{ width: 3, borderRadius: 2, background: 'rgba(var(--gold-rgb),.5)', height: h * 2 + 4, animation: 'splashBar ' + (.6 + i * .07) + 's ease ' + (i * .04) + 's infinite' }} />;
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif" }}>
      <style dangerouslySetInnerHTML={{ __html: '@keyframes tabSlideIn{from{opacity:0;transform:translateX(8px)}to{opacity:1;transform:translateX(0)}}' }} />
      {showTour && !showWizard && (
        <TourModal
          storageKey="sw_tour_done"
          onDone={function() { setShowTour(false); maybeGuestSetup(); }}
          steps={[
            { icon: '🎙', title: 'Welcome to SeeWhy LIVE', body: 'The live streaming platform that puts creators first. 90% of every tip goes straight to you.' },
            { icon: '📡', title: 'Go Live Instantly', body: 'Tap GO LIVE to start streaming in seconds. Invite up to 9 panel guests to your show.' },
            { icon: '👁', title: 'Discover Creators', body: 'Browse live streams, support your favourites, and join panel rooms.' },
            { icon: '💰', title: 'Earn Real Money', body: 'Collect tips, super chats, and direct payments from your fans — 90/10 split, always.' },
          ]}
        />
      )}
      {guestSetup && (
        <ReadyCheckSheet socket={socketRef.current} addToast={addToast} setup
          title="Step 1 of 2: check your camera"
          note="So you’re ready when a creator brings you on stage. Nothing is recorded or sent."
          joinLabel="Next: find creators →"
          onJoin={function() { setGuestSetup(false); setActiveTab('creators'); addToast('Step 2 of 2: pick a creator to watch or join their room', 'info'); }}
          onClose={function() { setGuestSetup(false); setActiveTab('creators'); }} />
      )}
      {showWizard && role === 'host' && (
        <Suspense fallback={null}>
          <GoLiveWizard
            onComplete={function(title, priv) {
              setShowWizard(false);
              if (title) setStreamInfo(function(s) { return Object.assign({}, s, { title: title }); });
              // Hand the room name to the go-live form (it reads sw_stream_title), so it isn't lost.
              if (title) { try { localStorage.setItem('sw_stream_title', String(title).slice(0, 100)); } catch (e) {} window.dispatchEvent(new CustomEvent('sw-stream-title', { detail: String(title).slice(0, 100) })); }
              if (priv) { if (socketRef.current) socketRef.current.emit('room-private', { enabled: true }); }
            }}
            onDismiss={function() { setShowWizard(false); }}
          />
        </Suspense>
      )}
      <BrandChyron isLive={isLive} streamTitle={streamInfo.title} />
      {/* Header HUD */}
      <header className="sw-app-header" style={{ position: 'sticky', top: 0, zIndex: 100, background: 'rgba(var(--bg-rgb),.95)', borderBottom: '1px solid rgba(var(--ink-rgb),.07)', display: 'flex', alignItems: 'center', padding: '6px 16px', gap: 12, height: 44, paddingTop: 'max(6px, env(safe-area-inset-top, 6px))' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0, overflow: 'hidden' }}>
          {STORE && storeNav.depth(snav) > 1 && activeTab !== 'room' ? (
            <>
              <button type="button" onClick={storeBack} aria-label="Back" data-testid="store-back"
                style={{ background: 'none', border: 'none', color: 'var(--gold)', fontSize: 22, cursor: 'pointer', padding: '0 8px 0 0', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <span aria-hidden="true">‹</span>
              </button>
              <h1 className="sw-store-title" style={{ margin: 0 }}>{(function() { var g = groupOf(activeTab); var t = g && g.tabs.find(function(x) { return x.id === activeTab; }); return t ? t.label : 'SeeWhy LIVE'; })()}</h1>
            </>
          ) : null}
          {!STORE && canGoBack && (
            <button
              onClick={goBack} aria-label="Back" data-testid="web-back"
              style={{ background: 'none', border: 'none', color: 'var(--gold)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, cursor: 'pointer', padding: '4px 8px 4px 0', letterSpacing: 1, userSelect: 'none', WebkitUserSelect: 'none', flexShrink: 0 }}>
              ←<span className="sw-hide-sm"> BACK</span>
            </button>
          )}
          {!(STORE && storeNav.depth(snav) > 1 && activeTab !== 'room') && <span className="sw-brand" style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 22, color: 'var(--text)', letterSpacing: 1.2, whiteSpace: 'nowrap' }}>SeeWhy LIVE</span>}
          <span className="sw-hide-sm" style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--muted)' }}>v33.0</span>
          {isLive && <span className="sw-hide-sm" style={{ background: 'rgba(255,26,60,.2)', border: '1px solid rgba(255,26,60,.5)', borderRadius: 4, padding: '2px 8px', color: '#FF1A3C', fontFamily: "'DM Mono',monospace", fontSize: 11, fontWeight: 700 }}>● LIVE</span>}
          {!connected && <span style={{ background: 'rgba(var(--gold-rgb),.15)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 4, padding: '2px 8px', color: 'var(--gold)', fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 11 }}>OFFLINE</span>}
        </div>
        <div className="sw-hide-sm" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, minWidth: 0, flexDirection: 'column', gap: 1 }}>
          {isLive && <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--gold-ink)' }}>{formatUptime(uptime)}</span>}
          {isLive && !editingTitle && streamInfo.title ? (
            <span
              title="Click to edit title"
              onClick={function() { setTitleDraft(streamInfo.title); setEditingTitle(true); }}
              style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, color: 'var(--text)', letterSpacing: 0.5, maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'pointer', borderBottom: '1px dashed rgba(var(--gold-rgb),.35)' }}>
              {streamInfo.title}
            </span>
          ) : null}
          {isLive && editingTitle ? (
            <input
              autoFocus
              value={titleDraft}
              onChange={function(e) { setTitleDraft(e.target.value.slice(0, 80)); }}
              onKeyDown={function(e) {
                if (e.key === 'Enter') {
                  var t = titleDraft.trim();
                  if (t && socketRef.current) socketRef.current.emit('stream-info', { roomId: APP_ID, title: t, category: streamInfo.category, desc: streamInfo.desc });
                  if (t) setStreamInfo(function(prev) { return Object.assign({}, prev, { title: t }); });
                  setEditingTitle(false);
                }
                if (e.key === 'Escape') setEditingTitle(false);
              }}
              onBlur={function() {
                var t = titleDraft.trim();
                if (t && socketRef.current) socketRef.current.emit('stream-info', { roomId: APP_ID, title: t, category: streamInfo.category, desc: streamInfo.desc });
                if (t) setStreamInfo(function(prev) { return Object.assign({}, prev, { title: t }); });
                setEditingTitle(false);
              }}
              style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, color: 'var(--text)', letterSpacing: 0.5, maxWidth: 180, background: 'rgba(var(--gold-rgb),.1)', border: '1px solid rgba(var(--gold-rgb),.5)', borderRadius: 4, padding: '1px 5px', outline: 'none' }}
            />
          ) : null}
          {isLive && streamInfo.category ? <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--gold-ink)', letterSpacing: 1 }}>{streamInfo.category.toUpperCase()}</span> : null}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 0, justifyContent: 'flex-end' }}>
          {isLive && viewerCount > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(255,26,60,.1)', border: '1px solid rgba(255,26,60,.3)', borderRadius: 999, padding: '3px 8px' }}>
              <div style={{ width: 5, height: 5, borderRadius: '50%', background: '#FF1A3C', boxShadow: '0 0 5px #FF1A3C' }} />
              <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 12, color: '#FF6B81', letterSpacing: 1 }}>
                {viewerCount >= 1000 ? (Math.floor(viewerCount / 100) / 10).toFixed(1) + 'K' : viewerCount}
              </span>
              <span style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 11, color: 'var(--muted)' }}>LIVE</span>
            </div>
          )}
          {!isLive && (
            <span className="sw-hide-sm" style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--muted)', whiteSpace: 'nowrap' }}>👁 {viewerCount}</span>
          )}
          {myLoyalty && (
            <div className="sw-hide-sm" style={{ display: 'flex', alignItems: 'center', gap: 3, background: 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 999, padding: '3px 7px' }}>
              <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: 'var(--gold-ink)' }}>
                ⭐ Lvl {myLoyalty.level} · {myLoyalty.total_points}pts
              </span>
            </div>
          )}
          {isLive && sessionEarningsCents > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 3, background: 'rgba(var(--gold-rgb),.1)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 999, padding: '3px 7px' }}>
              <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 12, color: 'var(--gold-ink)', letterSpacing: 1 }}>
                ${(Math.floor(sessionEarningsCents) / 100).toFixed(2)}
              </span>
              <span style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 11, color: 'var(--muted)' }}>SESSION</span>
            </div>
          )}
          {/* Username chip — tap to edit */}
          {editingName ? (
            <input
              autoFocus
              value={nameEditVal}
              maxLength={32}
              onChange={function(e) { setNameEditVal(e.target.value); }}
              onKeyDown={function(e) { if (e.key === 'Enter') saveNameEdit(); if (e.key === 'Escape') setEditingName(false); }}
              onBlur={saveNameEdit}
              style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, color: 'var(--text)', background: 'rgba(var(--gold-rgb),.1)', border: '1px solid rgba(var(--gold-rgb),.5)', borderRadius: 6, padding: '2px 7px', outline: 'none', width: 90 }}
            />
          ) : (
            <button className="sw-hide-sm"
              onClick={function() { setNameEditVal(username); setEditingName(true); }}
              title="Edit display name"
              style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 6, padding: '3px 8px', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, maxWidth: 100, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{username}</span>
              <span style={{ fontSize: 11, color: 'var(--muted)', flexShrink: 0 }}>✏</span>
            </button>
          )}
          {/* Account: Sign in, or a menu with Sign out */}
          {(function() {
            var sess = existingSession();
            if (!sess) return (
              <button type="button" data-testid="hdr-signin" onClick={function() { setShowLoginModal(true); }}
                style={{ background: 'var(--gold)', border: 'none', borderRadius: 6, padding: '5px 10px', color: 'var(--on-gold)', fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 700, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0 }}>
                Sign in
              </button>
            );
            return (
              <div style={{ position: 'relative', flexShrink: 0 }}>
                <button type="button" data-testid="hdr-account" aria-label="Account menu" aria-expanded={acctMenu} onClick={function() { setAcctMenu(!acctMenu); }}
                  style={{ width: 32, height: 32, borderRadius: '50%', border: '1px solid rgba(var(--gold-rgb),.4)', background: 'rgba(var(--gold-rgb),.12)', color: 'var(--gold-ink)', fontWeight: 800, fontSize: 14, cursor: 'pointer', padding: 0 }}>
                  {(sess.handle || username || '?').charAt(0).toUpperCase()}
                </button>
                {acctMenu && (
                  <div role="menu" style={{ position: 'absolute', right: 0, top: 38, zIndex: 2500, minWidth: 190, background: 'var(--card)', border: '1px solid var(--dim)', borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,.18)', padding: 6, fontFamily: "Inter,'DM Sans',system-ui,sans-serif" }}>
                    <div style={{ padding: '6px 10px', fontSize: 13, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Signed in as <b style={{ color: 'var(--text)' }}>@{sess.handle || username}</b></div>
                    <button type="button" role="menuitem" onClick={function() { setAcctMenu(false); setActiveTab('profile'); }} style={{ display: 'block', width: '100%', textAlign: 'left', minHeight: 40, background: 'none', border: 'none', borderRadius: 6, padding: '0 10px', color: 'var(--text)', fontSize: 14, cursor: 'pointer' }}>👤 Profile</button>
                    <button type="button" role="menuitem" onClick={function() { setAcctMenu(false); setActiveTab('settings'); }} style={{ display: 'block', width: '100%', textAlign: 'left', minHeight: 40, background: 'none', border: 'none', borderRadius: 6, padding: '0 10px', color: 'var(--text)', fontSize: 14, cursor: 'pointer' }}>⚙ Settings</button>
                    <button type="button" role="menuitem" data-testid="hdr-signout" onClick={function() {
                        if (!window.confirm('Sign out on this device?')) return;
                        setAcctMenu(false);
                        if (isLive && role === 'host' && !window.confirm('You’re live. Signing out ends your show on this device. Sign out anyway?')) return;
                        clearSession();
                        window.location.href = window.location.origin + '/';
                      }} style={{ display: 'block', width: '100%', textAlign: 'left', minHeight: 40, background: 'none', border: 'none', borderRadius: 6, padding: '0 10px', color: '#C01838', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>↩ Sign out</button>
                  </div>
                )}
              </div>
            );
          })()}
          {/* Share / Invite button */}
          <button onClick={shareRoom} title="Share room link"
            style={{ background: 'rgba(var(--gold-rgb),.1)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 6, padding: '4px 8px', color: 'var(--gold)', fontFamily: "'DM Mono',monospace", fontSize: 11, cursor: 'pointer', flexShrink: 0 }}>
            🔗
          </button>
          {(apiHealth === 'degraded' || apiHealth === 'down') && (
            <span title="Connection to the server is degraded" style={{ fontSize: 11, fontFamily: "'DM Mono',monospace", color: apiHealth === 'degraded' ? 'var(--gold-ink)' : '#FF1A3C', marginRight: 4, whiteSpace: 'nowrap' }}>
              {apiHealth === 'degraded' ? '◑ SLOW' : '○ OFFLINE'}
            </span>
          )}
          {showInstallBanner && installPrompt && (
            <button
              onClick={function() {
                installPrompt.prompt();
                installPrompt.userChoice.then(function(result) {
                  if (result.outcome === 'accepted') {
                    addToast('SeeWhy LIVE installed!', 'success');
                  }
                  setInstallPrompt(null);
                  setShowInstallBanner(false);
                });
              }}
              style={{ background: 'linear-gradient(135deg,#800020,#C01838)', border: 'none', borderRadius: 6, padding: '4px 10px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer', letterSpacing: 1, whiteSpace: 'nowrap' }}
            >
              ⬇ INSTALL
            </button>
          )}
          {showPushBanner && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(var(--gold-rgb),.12)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 6, padding: '3px 8px' }}>
              <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, color: 'var(--gold-ink)', whiteSpace: 'nowrap' }}>🔔 ALERTS</span>
              <button
                onClick={function() {
                  var _name = localStorage.getItem('sw_username') || 'viewer';
                  pushNotif.subscribe(_name, function() {
                    setShowPushBanner(false);
                    addToast('Notifications enabled', 'success');
                  }, function() {
                    setShowPushBanner(false);
                    localStorage.setItem('sw_push_dismissed', '1');
                  });
                }}
                style={{ background: 'linear-gradient(135deg,var(--gold),var(--gold-hi))', border: 'none', borderRadius: 4, padding: '2px 7px', color: 'var(--on-gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer', letterSpacing: 0.5 }}>
                ON
              </button>
              <button
                onClick={function() {
                  setShowPushBanner(false);
                  localStorage.setItem('sw_push_dismissed', '1');
                }}
                style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 12, cursor: 'pointer', padding: '0 2px', lineHeight: 1 }}>
                ✕
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Section bar: five creator-first groups, then the tools inside the current one */}
      {activeTab !== 'room' && (function() {
        var curGroup = groupOf(activeTab);
        return (
          <nav aria-label="Sections" data-testid="section-nav" className="sw-section-nav" style={{ background: 'rgba(var(--bg-rgb),.92)', borderBottom: '1px solid rgba(var(--ink-rgb),.08)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', position: 'sticky', top: 44, zIndex: 90 }}>
            <div className="sw-scroll-x sw-hide-sm" style={{ display: 'flex', gap: 6, padding: '8px 12px 6px', overflowX: 'auto' }}>
              {NAV_GROUPS.filter(function(g) { return !menuFocus || g.id === curGroup.id || g.id === 'account' || g.tabs.some(function(t) { return t.id === 'templates' || menuFocus.tools.indexOf(t.id) !== -1; }); }).map(function(g) {
                var on = g.id === curGroup.id;
                return (
                  <button key={g.id} data-testid={'group-' + g.id} aria-current={on ? 'true' : undefined}
                    onClick={function() { if (!on) setActiveTab(visibleTabs(g, role, menuFocus)[0].id); }}
                    style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 999, cursor: 'pointer', fontFamily: "'Inter','DM Sans',system-ui,sans-serif", fontSize: 14, fontWeight: on ? 700 : 500,
                      background: on ? 'var(--gold)' : 'var(--card)', color: on ? 'var(--on-gold)' : 'var(--text)', border: '1px solid ' + (on ? 'var(--gold)' : 'rgba(var(--ink-rgb),.1)'), boxShadow: on ? 'var(--shadow)' : 'none' }}>
                    <Icon name={g.glyph} size={16} />{g.label}
                  </button>
                );
              })}
              {menuFocus && (
                <button data-testid="menu-focus-chip" title="Show all tools" onClick={function() { setFocus(null); }}
                  style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 999, cursor: 'pointer', fontFamily: "'Inter','DM Sans',system-ui,sans-serif", fontSize: 13, fontWeight: 600,
                    background: 'transparent', color: 'var(--muted)', border: '1px dashed rgba(var(--ink-rgb),.25)' }}>
                  {menuFocus.label} tools · Show all ✕
                </button>
              )}
            </div>
            {(function() {
              // Ultra-narrow phones: the tools fold into one button that opens a list.
              var tabs = visibleTabs(curGroup, role, menuFocus, activeTab);
              var cur = tabs.filter(function(t) { return t.id === activeTab; })[0] || tabs[0];
              var idx = tabs.indexOf(cur);
              return (
                <div className="sw-subnav-acc" style={{ padding: '0 12px 8px' }}>
                  <button type="button" data-testid="subnav-toggle" aria-expanded={subnavOpen} aria-controls="sw-subnav-list" onClick={function() { setSubnavOpen(!subnavOpen); }}
                    style={{ width: '100%', minHeight: 44, display: 'flex', alignItems: 'center', gap: 8, padding: '0 12px', borderRadius: 12, cursor: 'pointer', fontFamily: "'Inter','DM Sans',system-ui,sans-serif", fontSize: 14, fontWeight: 700,
                      background: 'var(--card)', color: 'var(--text)', border: '1px solid rgba(var(--ink-rgb),.1)', boxShadow: 'var(--shadow)' }}>
                    <Icon name={cur.glyph} size={16} />
                    <span style={{ flex: 1, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cur.label}</span>
                    <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--muted)' }}>{(idx + 1) + ' of ' + tabs.length}</span>
                    <span aria-hidden="true" style={{ transition: 'transform .2s', transform: subnavOpen ? 'rotate(180deg)' : 'none', color: 'var(--muted)' }}>▾</span>
                  </button>
                  {subnavOpen && (
                    <div id="sw-subnav-list" role="list" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 6, animation: 'tabSlideIn .16s ease-out' }}>
                      {tabs.map(function(tab) {
                        var on = tab.id === activeTab;
                        return (
                          <button key={tab.id} role="listitem" type="button" aria-current={on ? 'page' : undefined} data-testid={'acc-tab-' + tab.id}
                            onClick={function() { setActiveTab(tab.id); setSubnavOpen(false); if (tab.id === 'aura') setAuraUnread(0); }}
                            style={{ minHeight: 44, display: 'flex', alignItems: 'center', gap: 6, padding: '0 10px', borderRadius: 10, cursor: 'pointer', fontFamily: "'Inter','DM Sans',system-ui,sans-serif", fontSize: 13, textAlign: 'left',
                              background: on ? 'rgba(var(--gold-rgb),.16)' : 'var(--card)', color: on ? 'var(--gold-ink)' : 'var(--text)', fontWeight: on ? 700 : 500, border: '1px solid ' + (on ? 'rgba(var(--gold-rgb),.4)' : 'rgba(var(--ink-rgb),.08)') }}>
                            <Icon name={tab.glyph} size={16} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tab.label}</span>
                            {tab.id === 'admin-dash' && adminInbox > 0 && <span data-testid="admin-inbox-badge" aria-label={adminInbox + ' new support messages'} style={{ marginLeft: 'auto', background: '#FF1A3C', color: '#fff', borderRadius: 999, minWidth: 18, height: 18, padding: '0 5px', fontSize: 11, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{adminInbox > 9 ? '9+' : adminInbox}</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}
            <div className="sw-scroll-x sw-subnav-pills" style={{ display: 'flex', gap: 4, padding: '0 12px 8px', overflowX: 'auto' }}>
              {visibleTabs(curGroup, role, menuFocus, activeTab).map(function(tab) {
                var on = activeTab === tab.id;
                return (
                  <button key={tab.id} data-testid={'tab-' + tab.id}
                    onClick={function() { setActiveTab(tab.id); if (tab.id === 'aura') setAuraUnread(0); }}
                    style={{ position: 'relative', flexShrink: 0, padding: '6px 12px', borderRadius: 10, cursor: 'pointer', fontFamily: "'Inter','DM Sans',system-ui,sans-serif", fontSize: 13, whiteSpace: 'nowrap',
                      background: on ? 'rgba(var(--gold-rgb),.16)' : 'transparent', color: on ? 'var(--gold-ink)' : 'var(--muted)', fontWeight: on ? 700 : 500, border: 'none' }}>
                    <Icon name={tab.glyph} size={15} style={{ marginRight: 6, display: 'inline-block', verticalAlign: '-2px' }} />{tab.label}
                    {tab.id === 'admin-dash' && adminInbox > 0 && (
                      <span data-testid="admin-inbox-pill-badge" aria-label={adminInbox + ' new support messages'} style={{ position: 'absolute', top: 0, right: 0, background: '#FF1A3C', color: '#fff', borderRadius: 999, minWidth: 14, height: 14, fontSize: 9, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{adminInbox > 9 ? '9+' : adminInbox}</span>
                    )}
                    {tab.id === 'aura' && auraUnread > 0 && (
                      <span style={{ position: 'absolute', top: 0, right: 0, background: '#FF1A3C', color: '#fff', borderRadius: 999, minWidth: 14, height: 14, fontSize: 9, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {auraUnread > 9 ? '9+' : auraUnread}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </nav>
        );
      })()}

      {/* Stream Goal Progress Bar */}
      {streamGoal && isLive && (
        (function() {
          var pct = Math.min(100, Math.floor((sessionEarningsCents / Math.max(1, streamGoal.goalCents)) * 100));
          var barColor = pct >= 100 ? 'var(--gold)' : pct >= 75 ? 'var(--gold)' : 'var(--gold)';
          return (
            <div style={{ background: 'rgba(var(--bg-rgb),.95)', borderBottom: '1px solid rgba(var(--ink-rgb),.05)', padding: '5px 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 11, color: 'var(--muted)', letterSpacing: 1, flexShrink: 0 }}>GOAL</span>
              <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, color: 'var(--text)', flexShrink: 0, maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{streamGoal.label || 'Stream Goal'}</span>
              <div style={{ flex: 1, background: 'rgba(var(--ink-rgb),.06)', borderRadius: 999, height: 6, overflow: 'hidden' }}>
                <div style={{ height: '100%', borderRadius: 999, background: barColor, width: pct + '%', transition: 'width .5s ease, background .3s' }} />
              </div>
              <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 11, color: barColor, letterSpacing: 1, flexShrink: 0 }}>{pct}%</span>
              <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--muted)', flexShrink: 0 }}>${(Math.floor(sessionEarningsCents) / 100).toFixed(0)}/${(Math.floor(streamGoal.goalCents) / 100).toFixed(0)}</span>
              <button onClick={function() { setStreamGoal(null); }} style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 11, padding: '0 2px', flexShrink: 0, lineHeight: 1, minWidth: 44, minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
            </div>
          );
        })()
      )}

      {isOffline && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 9800, background: '#1A0A00', borderBottom: '2px solid #FF1A3C', padding: '10px 16px', fontFamily: "'DM Mono',monospace", fontSize: 12, color: 'var(--text)', textAlign: 'center', letterSpacing: 1 }}>
          You are offline — reconnecting when connection restores
        </div>
      )}

      {/* Tab Content */}
      <main onTouchStart={onTabTouchStart} onTouchEnd={onTabTouchEnd} className={activeTab === 'room' ? undefined : 'sw-main-tabbed'} style={{ padding: activeTab === 'room' ? '0' : '16px', flex: 1, paddingBottom: activeTab === 'room' ? 0 : 70, display: 'flex', flexDirection: 'column', overflow: activeTab === 'room' ? 'hidden' : 'visible', overscrollBehavior: 'contain' }}>
      <ErrorBoundary>
      <Suspense fallback={<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 200, fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--muted)', letterSpacing: 1.2 }}>LOADING...</div>}>
      <div key={activeTab + '-' + tabResetKey} style={{ display: 'flex', flexDirection: 'column', flex: 1, animation: activeTab === 'room' ? 'none' : (STORE && !swipeDirRef.current) ? (storeAnimRef.current === 'pop' ? 'swStorePop .24s ease-out' : storeAnimRef.current === 'push' ? 'swStorePush .24s ease-out' : 'tabSlideIn .18s ease-out') : swipeDirRef.current > 0 ? 'swSwipeFromRight .22s ease-out' : swipeDirRef.current < 0 ? 'swSwipeFromLeft .22s ease-out' : 'tabSlideIn .18s ease-out' }}>
        {activeTab === 'room' && followGate && (
          <FollowGateScreen hostId={followGate.hostId} addToast={addToast}
            onSignIn={function() { setShowLoginModal(true); }}
            onFollowed={function() { setFollowGate(null); if (rejoinRef.current) rejoinRef.current(); }} />
        )}
        {activeTab === 'room' && !followGate && lockedDoor && (
          <LockedDoor socket={socketRef.current} canKnock={lockedDoor.canKnock}
              onIn={function() { setLockedDoor(null); if (rejoinRef.current) rejoinRef.current(); }}
              onFindRooms={function() { setLockedDoor(null); leftRoomRef.current = true; setActiveTab('discover'); }} />
        )}
        {activeTab === 'room' && !followGate && !lockedDoor && paidRoom.enabled && !paidUnlocked && (
          <PaywallScreen
            priceCents={paidRoom.priceCents}
            onUnlock={onPpvUnlocked}
            addToast={addToast}
          />
        )}
        {activeTab === 'room' && !followGate && !lockedDoor && (!paidRoom.enabled || paidUnlocked) && (
          <PullToRefresh onRefresh={refreshLiveRoomData}>
          <Suspense fallback={ROOM_FALLBACK}><LiveRoomPage
            socket={socketRef.current}
            guests={guests}
            chat={chat}
            setChat={setChat}
            isLive={isLive}
            setIsLive={setIsLive}
            initialStreamTitle={initialStreamTitle}
            userId={userId}
            username={username}
            role={role}
            roomId={APP_ID}
            branding={branding}
            addToast={addToast}
            overlayConfig={overlayConfig}
            viewerCount={viewerCount}
            streamInfo={streamInfo}
            streamGoal={streamGoal}
            setStreamGoal={setStreamGoal}
            sessionEarningsCents={sessionEarningsCents}
            onLeave={function() { leftRoomRef.current = true; setActiveTab('discover'); addToast('Left the room', 'info'); }}
            onMinimize={isPhone && isLive && role !== 'host' && role !== 'cohost' && miniAudioEnabled() ? function() { setActiveTab('discover'); } : null}
          /></Suspense>
          </PullToRefresh>
        )}
        {activeTab === 'fades' && (
          <FadesTab
            socket={socketRef.current}
            scores={fadesScores}
            guests={guests}
            roomId={APP_ID}
            isLive={isLive}
            role={role}
            userId={userId}
          />
        )}
        {activeTab === 'brand' && (
          <BrandingTab
            branding={branding}
            setBranding={setBranding}
            isLive={isLive}
            streamInfo={streamInfo}
          />
        )}
        {activeTab === 'embed' && (
          <EmbedTab
            roomId={APP_ID}
            ppvToken={ppvToken}
            setPpvToken={setPpvToken}
            isLive={isLive}
            ppvEnabled={paidRoom.enabled}
            ppvPrice={paidRoom.priceCents}
          />
        )}
        {activeTab === 'bot' && (
          <SwanyBotTab
            socket={socketRef.current}
            botLogs={botLogs}
            roomId={APP_ID}
            addToast={addToast}
            isLive={isLive}
          />
        )}
        {activeTab === 'data' && (
          <AnalyticsTab
            socket={socketRef.current}
            roomId={APP_ID}
            role={role}
            isLive={isLive}
            addToast={addToast}
          />
        )}
        {activeTab === 'analytics' && (role === 'host' || role === 'cohost') && (
          <CreatorDashboard />
        )}
        {activeTab === 'admin-dash' && role === 'admin' && (
          <AdminDashboard addToast={addToast} />
        )}
        {activeTab === 'referral' && (
          <ReferralTab addToast={addToast} />
        )}
        {activeTab === 'billing' && <PlansTab addToast={addToast} />}
        {activeTab === 'promote' && <PromoteTab addToast={addToast} roomId={APP_ID} />}
        {activeTab === 'releases' && <ReleaseLinksTab addToast={addToast} />}
        {activeTab === 'autopilot' && <AutopilotTab addToast={addToast} />}
        {activeTab === 'videomaker' && <VideoMakerTab addToast={addToast} />}
        {activeTab === 'affiliates' && <AffiliatesTab addToast={addToast} userId={userId} />}
        {activeTab === 'growth-admin' && ((role === 'admin' || role === 'owner') ? <GrowthAdminTab addToast={addToast} /> : <div data-testid="admin-only" style={{ padding: 40, textAlign: 'center', color: 'var(--muted)', fontSize: 14 }}>Growth admin is for platform admins.</div>)}
        {activeTab === 'blocks' && (
          <BlocksTab addToast={addToast} />
        )}
        {activeTab === 'dms' && (
          <DMTab addToast={addToast} socket={socket} />
        )}
        {activeTab === 'upcoming' && (
          <ScheduledRoomsTab addToast={addToast} />
        )}
        {activeTab === 'support' && (
          <SupportTab addToast={addToast} />
        )}
        {activeTab === 'a11y' && (
          <AccessibilityTab addToast={addToast} />
        )}
        {activeTab === 'keys' && (
          <StreamKeysTab
            socket={socketRef.current}
            userId={userId}
            guests={guests}
            role={role}
            addToast={addToast}
          />
        )}
        {activeTab === 'fanout' && (
          <RTMPFanoutTab
            isLive={isLive}
            addToast={addToast}
            socket={socketRef.current}
            roomId={APP_ID}
          />
        )}
        {activeTab === 'push' && (
          <PushStreamTab
            isLive={isLive}
            addToast={addToast}
            roomId={APP_ID}
          />
        )}
        {activeTab === 'clips' && (
          <ClipEngineTab
            isLive={isLive}
            addToast={addToast}
            streamId={APP_ID}
            creatorId={userId}
            socket={socketRef.current}
            roomId={APP_ID}
          />
        )}
        {activeTab === 'watch' && (
          <WatchPartyTab
            guests={guests}
            rtcManager={rtcManager}
            socket={socketRef.current}
            roomId={APP_ID}
            role={role}
            addToast={addToast}
            isLive={isLive}
            chat={chat}
          />
        )}
        {activeTab === 'stage' && (
          <AudioStageTab
            socket={socketRef.current}
            roomId={APP_ID}
            userId={userId}
            username={username}
            role={role}
            addToast={addToast}
            onSwitchTab={setActiveTab}
          />
        )}
        {activeTab === 'sfx' && (
          <SoundBoardTab
            socket={socketRef.current}
            roomId={APP_ID}
            role={role}
            addToast={addToast}
          />
        )}
        {activeTab === 'trivia' && (
          <TriviaTab
            socket={socketRef.current}
            roomId={APP_ID}
            role={role}
            username={username}
            addToast={addToast}
            isLive={isLive}
          />
        )}
        {activeTab === 'green' && (
          <GreenRoomTab
            guests={guests}
            addToast={addToast}
            socket={socketRef.current}
            roomId={APP_ID}
            userId={userId}
            role={role}
            isLive={isLive}
            streamInfo={streamInfo}
          />
        )}
        {activeTab === 'forge' && (
          <InsForgeTab
            addToast={addToast}
            isLive={isLive}
          />
        )}
        {activeTab === 'deepdata' && (
          <AnalyticsDeepDiveTab
            viewerCount={viewerCount}
            gifts={gifts}
            isLive={isLive}
            addToast={addToast}
            roomId={APP_ID}
          />
        )}
        {activeTab === 'schedule' && (
          <ScheduleTab
            addToast={addToast}
            isLive={isLive}
            streamInfo={streamInfo}
          />
        )}
        {activeTab === 'classic' && (
          <WashingtonClassicTab
            addToast={addToast}
            isLive={isLive}
            socket={socketRef.current}
            roomId={APP_ID}
            role={role}
          />
        )}
        {activeTab === 'money' && (
          <MonetizeTab
            addToast={addToast}
            isLive={isLive}
            socket={socketRef.current}
            roomId={APP_ID}
            username={username}
            streamGoal={streamGoal}
            setStreamGoal={setStreamGoal}
            sessionEarningsCents={sessionEarningsCents}
          />
        )}
        {activeTab === 'aura' && (
          <AuraTab
            isLive={isLive}
            viewerCount={viewerCount}
            addToast={addToast}
            userTier={userTier}
            socket={socketRef.current}
            roomId={APP_ID}
            incomingMessages={auraMessages}
          />
        )}
        {activeTab === 'swanai' && (
          <SwanAITab
            isLive={isLive}
            viewerCount={viewerCount}
            addToast={addToast}
            socket={socketRef.current}
            roomId={APP_ID}
            sessionEarningsCents={sessionEarningsCents}
            username={username}
            role={role}
          />
        )}
        {activeTab === 'avatar' && (
          <AvatarHubTab
            addToast={addToast}
            isLive={isLive}
          />
        )}
        {activeTab === 'music' && (
          <MusicStudioTab
            addToast={addToast}
            isLive={isLive}
            socket={socketRef.current}
            roomId={APP_ID}
          />
        )}
        {activeTab === 'musicvid' && (
          <MusicVideoTab
            addToast={addToast}
            userId={userId}
            username={username}
          />
        )}
        {activeTab === 'remix' && (
          <RemixStudioTab addToast={addToast} />
        )}
        {activeTab === 'newsletter' && (
          <NewsletterTab addToast={addToast} />
        )}
        {activeTab === 'desktop-studio' && (
          <DesktopStudioTab />
        )}
        {activeTab === 'discover' && (
          <PullToRefresh onRefresh={refreshDiscoverData}>
          <JoinWithCode compact style={{ marginBottom: 12 }} />
          <DiscoverTab
            onGoLive={handleGoLive}
            onSwitchTab={setActiveTab}
            addToast={addToast}
            isLive={isLive}
            socket={socketRef.current}
            roomId={APP_ID}
            username={username}
            role={role}
          />
          </PullToRefresh>
        )}
        {activeTab === 'rankings' && (
          <StateRankingsTab isLive={isLive} addToast={addToast} />
        )}
        {activeTab === 'showcase' && (
          <ShowcaseTab addToast={addToast} isLive={isLive} />
        )}
        {activeTab === 'upload' && (
          <UploadTab addToast={addToast} isLive={isLive} />
        )}
        {activeTab === 'overlay' && (
          <OverlayTab
            overlayConfig={overlayConfig}
            setOverlayConfig={setOverlayConfig}
            socket={socketRef.current}
            roomId={APP_ID}
            role={role}
            guests={guests}
            userId={userId}
            username={username}
            isLive={isLive}
          />
        )}
        {activeTab === 'portal' && (
          <PortalTab addToast={addToast} isLive={isLive} socket={socketRef.current} roomId={APP_ID} />
        )}
        {activeTab === 'collab' && (
          <CollabTab addToast={addToast} isLive={isLive} userId={userId} username={username} socket={socketRef.current} roomId={APP_ID} />
        )}
        {activeTab === 'creators' && (
          <CreatorDiscoveryTab addToast={addToast} isLive={isLive} socket={socketRef.current} roomId={APP_ID} username={username} />
        )}
        {activeTab === 'n8n' && (
          <AutomationsTab addToast={addToast} />
        )}
        {activeTab === 'merch' && (
          <MerchTab addToast={addToast} isLive={isLive} socket={socketRef.current} roomId={APP_ID} username={username} />
        )}
        {activeTab === 'replaysales' && (
          <ReplaySalesTab addToast={addToast} />
        )}
        {activeTab === 'replay' && (
          <ReplayTab addToast={addToast} isLive={isLive} socket={socket} roomId={roomId} />
        )}
        {activeTab === 'mcp' && (
          <MCPTab addToast={addToast} isLive={isLive} />
        )}
        {activeTab === 'guardian' && (
          <GuardianTab
            addToast={addToast}
            isLive={isLive}
            chat={chat}
            socket={socketRef.current}
            roomId={APP_ID}
          />
        )}
        {activeTab === 'share' && (
          <SocialShareTab addToast={addToast} isLive={isLive} roomId={APP_ID} username={username} />
        )}
        {activeTab === 'profile' && (
          <CreatorProfileTab
            addToast={addToast}
            creatorUsername={username}
            isOwner={true}
            onSwitchTab={setActiveTab}
            isLive={isLive}
            viewerCount={viewerCount}
            streamTitle={streamInfo.title}
            socket={socketRef.current}
            roomId={APP_ID}
          />
        )}
        {activeTab === 'settings' && (
          <SettingsTab
            addToast={addToast}
            userId={userId}
            username={username}
            userTier={userTier}
            setUserTier={setUserTier}
          />
        )}
        {activeTab === 'battles' && (
          <PKBattleTab
            socket={socketRef.current}
            roomId={APP_ID}
            role={role}
            isLive={isLive}
            addToast={addToast}
            viewerCount={viewerCount}
            username={username}
          />
        )}
        {activeTab === 'vod' && (
          <VODLibraryTab
            addToast={addToast}
            isLive={isLive}
          />
        )}
        {activeTab === 'templates' && (
          <TemplatesTab addToast={addToast} setActiveTab={setActiveTab} />
        )}
        {activeTab === 'tips' && (
          <CreatorTipsTab
            addToast={addToast}
            username={username}
          />
        )}
        {activeTab === 'streams' && (
          <LiveStreamHubTab
            addToast={addToast}
            isLive={isLive}
            socket={socketRef.current}
            roomId={APP_ID}
          />
        )}
        {activeTab === 'panel' && (
          <PanelGrid
            socket={socketRef.current}
            roomId={APP_ID}
            userId={userId}
            username={username}
            isHost={role === 'host' || role === 'cohost'}
            rtcManager={rtcManager}
            guests={guests}
            addToast={addToast}
            panelInvite={panelInvite}
            setPanelInvite={setPanelInvite}
            viewerCount={viewerCount}
            isLive={isLive}
            uptime={uptime}
            streamTitle={streamInfo ? streamInfo.title : ''}
          />
        )}
        {activeTab === 'watchparty' && (
          <WatchPartyTab
            addToast={addToast}
            socket={socketRef.current}
            roomId={APP_ID}
            role={role}
            guests={guests}
            rtcManager={rtcManager}
          />
        )}
        {activeTab === 'vsbattle' && (
          <PKBattleTab
            addToast={addToast}
            socket={socketRef.current}
            roomId={APP_ID}
            role={role}
            isLive={isLive}
            username={username}
            viewerCount={viewerCount}
          />
        )}
        {activeTab === 'livesync' && (
          <LiveSyncTab
            socket={socketRef.current}
            roomId={APP_ID}
            isLive={isLive}
            addToast={addToast}
          />
        )}
        {activeTab === 'health' && (
          <PlatformHealthTab
            socket={socketRef.current}
            addToast={addToast}
          />
        )}
        {activeTab === 'leaderboard' && (
          <LeaderboardPage currentUserId={userId} />
        )}
        {activeTab === 'pkbattle-arena' && (
          <PKBattleArenaPage
            battleId={APP_ID}
            socket={socketRef.current}
            userId={userId}
            guests={guests}
            rtcManager={rtcManager}
          />
        )}
      </div>
      </Suspense>
      </ErrorBoundary>
      <ShowReadyCard data={streamRecap || activeTab === 'remix' ? null : showReady} onClose={function() { setShowReady(null); }} onOpen={function() { setShowReady(null); setActiveTab('remix'); }} />
      {activeTab !== 'room' && <LegalFooter tab={activeTab} onSupport={function() { setActiveTab('support'); }} adminInbox={adminInbox} onInbox={function() { try { sessionStorage.setItem('sw_admin_focus', 'support'); } catch (e) {} setActiveTab('admin-dash'); window.dispatchEvent(new Event('sw-admin-focus')); }} />}
      </main>

      {showWhatsNew && !streamRecap && (
        <WhatsNew onClose={function() { setShowWhatsNew(false); }} onNavigate={setActiveTab} />
      )}

      {/* Stream Recap Modal */}
      {streamRecap && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(var(--bg-rgb),.88)', zIndex: 9000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: 'linear-gradient(160deg,var(--surf),var(--bg))', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 16, padding: '28px 24px', maxWidth: 360, width: '100%', textAlign: 'center', boxShadow: '0 0 60px rgba(var(--gold-rgb),.15), 0 4px 30px rgba(0,0,0,.7)' }}>
            <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 32, color: 'var(--gold-ink)', letterSpacing: 2, marginBottom: 4 }}>STREAM RECAP</div>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 20 }}>SeeWhy LIVE · Washington Classic</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
              <div style={{ background: 'rgba(255,26,60,.08)', border: '1px solid rgba(255,26,60,.2)', borderRadius: 10, padding: '12px 8px' }}>
                <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 28, color: '#FF6B81', letterSpacing: 1 }}>{streamRecap.peakViewers >= 1000 ? (Math.floor(streamRecap.peakViewers / 100) / 10).toFixed(1) + 'K' : streamRecap.peakViewers}</div>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 11, color: 'var(--muted)', letterSpacing: 1, marginTop: 2 }}>PEAK VIEWERS</div>
              </div>
              <div style={{ background: 'rgba(18,137,124,.08)', border: '1px solid rgba(18,137,124,.2)', borderRadius: 10, padding: '12px 8px' }}>
                <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 28, color: '#12897C', letterSpacing: 1 }}>
                  {streamRecap.durationSecs >= 3600
                    ? Math.floor(streamRecap.durationSecs / 3600) + 'h ' + Math.floor((streamRecap.durationSecs % 3600) / 60) + 'm'
                    : Math.floor(streamRecap.durationSecs / 60) + 'm ' + (streamRecap.durationSecs % 60) + 's'}
                </div>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 11, color: 'var(--muted)', letterSpacing: 1, marginTop: 2 }}>DURATION</div>
              </div>
              <div style={{ background: 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 10, padding: '12px 8px' }}>
                <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 28, color: 'var(--gold-ink)', letterSpacing: 1 }}>${(creatorCents(streamRecap.earningsCents) / 100).toFixed(2)}</div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--muted)', letterSpacing: 1, marginTop: 2 }}>YOUR CUT (90%)</div>
              </div>
              <div style={{ background: 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 10, padding: '12px 8px' }}>
                <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 28, color: 'var(--gold-ink)', letterSpacing: 1 }}>${(Math.floor(streamRecap.earningsCents) / 100).toFixed(2)}</div>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1, marginTop: 2 }}>TOTAL EARNED</div>
              </div>
              <div style={{ background: 'rgba(var(--gold-rgb),.06)', border: '1px solid rgba(var(--gold-rgb),.15)', borderRadius: 10, padding: '12px 8px' }}>
                <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 28, color: 'var(--gold-ink)', letterSpacing: 1 }}>{streamRecap.superChatCount || 0}</div>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1, marginTop: 2 }}>SUPER CHATS</div>
              </div>
              <div style={{ background: 'rgba(var(--gold-rgb),.06)', border: '1px solid rgba(var(--gold-rgb),.15)', borderRadius: 10, padding: '12px 8px' }}>
                <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 28, color: 'var(--gold-ink)', letterSpacing: 1 }}>{streamRecap.clipCount || 0}</div>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1, marginTop: 2 }}>CLIPS MARKED</div>
              </div>
            </div>
            {streamRecap.topGifters && streamRecap.topGifters.length > 0 && (
              <div style={{ marginBottom: 16, padding: '10px 12px', background: 'rgba(var(--gold-rgb),.06)', border: '1px solid rgba(var(--gold-rgb),.15)', borderRadius: 10, textAlign: 'left' }}>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 8 }}>🏆 TOP GIFTERS</div>
                {streamRecap.topGifters.map(function(g, i) {
                  var medals = ['🥇', '🥈', '🥉'];
                  return (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: i < streamRecap.topGifters.length - 1 ? 5 : 0 }}>
                      <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 600, fontSize: 13, color: 'var(--text)' }}>{medals[i] || '·'} {g.username}</span>
                      <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: 'var(--gold-ink)' }}>${(creatorCents(g.totalCents) / 100).toFixed(2)}</span>
                    </div>
                  );
                })}
              </div>
            )}
            <button
              onClick={function() { window.history.back(); }}
              style={{ background: 'linear-gradient(135deg,#800020,#C01838)', border: 'none', borderRadius: 10, padding: '12px 32px', minHeight: 44, color: 'var(--gold)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 16, letterSpacing: 1.5, cursor: 'pointer', width: '100%', userSelect: 'none', WebkitUserSelect: 'none' }}
            >
              CLOSE RECAP
            </button>
          </div>
        </div>
      )}

      {/* Cross-device rejoin banner */}
      {syncRejoinBanner && (
        <div style={{ position: 'fixed', top: 12, left: '50%', transform: 'translateX(-50%)', zIndex: 9999, background: 'var(--surf)', border: '1px solid var(--gold)', borderRadius: 8, padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 12, boxShadow: '0 4px 16px rgba(0,0,0,0.5)', maxWidth: 340, width: '90vw' }}>
          <span style={{ color: 'var(--text)', fontSize: 13, flex: 1 }}>
            📱 Another device is live as <strong style={{ color: 'var(--gold-ink)' }}>{syncRejoinBanner.role}</strong>. Switch to that tab?
          </span>
          <button
            onClick={function() { setActiveTab(syncRejoinBanner.tab || 'room'); setSyncRejoinBanner(null); }}
            style={{ background: 'var(--gold)', color: 'var(--on-gold)', border: 'none', borderRadius: 5, padding: '5px 12px', fontWeight: 700, cursor: 'pointer', fontSize: 12, whiteSpace: 'nowrap' }}
          >Switch</button>
          <button
            onClick={function() { setSyncRejoinBanner(null); }}
            aria-label="Dismiss cross-device sync banner"
            style={{ background: 'transparent', border: 'none', color: '#888', cursor: 'pointer', fontSize: 16, padding: '0 4px', lineHeight: 1 }}
          >×</button>
        </div>
      )}

      {/* Overlays */}
      <Toasts toasts={toasts} />
      <Toaster richColors position="top-center" />
      {/* Room-only extras: the chat ticker and love taps belong to the room. */}
      {activeTab === 'room' && <Ticker chat={chat} isLive={isLive} />}
      {socketRef.current && activeTab === 'room' && (
        <LoveTap
          socket={socketRef.current}
          roomId={APP_ID}
          userId={userId}
          username={username}
          addToast={addToast}
        />
      )}
      {socketRef.current && (
        <Suspense fallback={null}>
          <GiftLeaderboardOverlay
            socket={socketRef.current}
            roomId={APP_ID}
            isLive={isLive}
          />
        </Suspense>
      )}
      {socketRef.current && (
        <StreamGoalBar
          socket={socketRef.current}
          roomId={APP_ID}
          role={role}
          isLive={isLive}
          viewerCount={viewerCount}
          earningsCents={sessionEarningsCents}
          loveTotal={loveTotal}
        />
      )}
      {socketRef.current && (
        <Suspense fallback={null}>
          <DonationAlert
            socket={socketRef.current}
            roomId={APP_ID}
          />
        </Suspense>
      )}
      {activeTab !== 'room' && (<>
        {miniAudio && isPhone && (
          <MiniAudioPlayer roomId={APP_ID} title={streamInfo.title || initialStreamTitle || 'Live room'}
            onOpen={function() { setActiveTab('room'); }} onDismiss={function() { setMiniAudio(false); }} />
        )}
        <MobileNavBar role={role} activeTab={activeTab} setActiveTab={function(tab) { setActiveTab(tab); if (tab === 'dms') setDmUnread(0); }} isLive={isLive} onGoLive={handleGoLive} auraUnread={auraUnread} dmUnread={dmUnread} adminInbox={adminInbox} onAuraClick={function() { setAuraUnread(0); }} onResetTab={function() { setTabResetKey(function(k) { return k + 1; }); }} onSelectRoot={STORE ? function(root) { if (root === 'room' && !isLive && handleGoLive) { handleGoLive(); return; } storeSelect(root); } : undefined} />
      </>)}
      <WelcomeAudio socket={socketRef.current} onClose={maybeGuestSetup} />
      <HelpAssistant inRoom={activeTab === 'room'} />

      {/* Panel emoji reactions overlay */}
      {panelReactions.length > 0 && (
        <div style={{ position: 'fixed', bottom: 200, right: 80, pointerEvents: 'none', zIndex: 820 }}>
          {panelReactions.map(function(r) {
            return (
              <div key={r.id} style={{ position: 'absolute', bottom: 0, right: 0, fontSize: 28, animation: 'heartFloat 2.5s ease forwards', userSelect: 'none' }}>
                {r.emoji}
              </div>
            );
          })}
        </div>
      )}

      {/* Gift / subscription float overlay */}
      {giftFloats.length > 0 && (
        <div style={{ position: 'fixed', bottom: 120, left: 12, zIndex: 820, pointerEvents: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {giftFloats.map(function(gf) {
            return (
              <div key={gf.floatId} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(var(--bg-rgb),.92)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 10, padding: '7px 12px', animation: 'heartFloat 5s ease forwards', boxShadow: '0 4px 16px rgba(0,0,0,.5)' }}>
                <span style={{ fontSize: 20 }}>{gf.emoji}</span>
                <div>
                  <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, color: 'var(--gold-ink)', lineHeight: 1 }}>{gf.name}</div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--muted)', marginTop: 2 }}>{gf.from_user}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Gift Stripe payment confirmation modal */}
      {giftPayIntent && (
        <Elements stripe={getStripe()}>
          <GiftPayConfirmModal
            clientSecret={giftPayIntent.clientSecret}
            onClose={function() { setGiftPayIntent(null); }}
          />
        </Elements>
      )}

      {/* Super Chat Stripe payment confirmation modal */}
      {superChatPayIntent && (
        <Elements stripe={getStripe()}>
          <GiftPayConfirmModal
            clientSecret={superChatPayIntent.clientSecret}
            onClose={function() { setSuperChatPayIntent(null); }}
          />
        </Elements>
      )}

      {/* Voice Super Chat Stripe payment confirmation modal */}
      {superChatTtsPayIntent && (
        <Elements stripe={getStripe()}>
          <GiftPayConfirmModal
            clientSecret={superChatTtsPayIntent.clientSecret}
            onClose={function() { setSuperChatTtsPayIntent(null); }}
          />
        </Elements>
      )}

      {/* Merch order Stripe payment confirmation modal */}
      {merchPayIntent && (
        <Elements stripe={getStripe()}>
          <GiftPayConfirmModal
            clientSecret={merchPayIntent.clientSecret}
            onClose={function() { setMerchPayIntent(null); }}
          />
        </Elements>
      )}

      {/* PK Battle challenge incoming */}
      {activeBattleChallenge && (
        <div style={{ position: 'fixed', bottom: 80, left: 16, right: 16, zIndex: 8900, animation: 'tabSlideIn .2s ease-out' }}>
          <div style={{ background: 'linear-gradient(135deg,var(--surf),var(--bg))', border: '1px solid rgba(var(--gold-rgb),.5)', borderRadius: 14, padding: '16px 18px', boxShadow: '0 0 40px rgba(var(--gold-rgb),.2)', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, color: 'var(--gold-ink)', letterSpacing: 1.5 }}>⚔️ PK CHALLENGE</div>
            <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 13, color: 'var(--text)' }}>
              <strong>{activeBattleChallenge.challenger_name || activeBattleChallenge.challenger_username || 'Someone'}</strong> challenged you to a PK Battle!
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={function() {
                if (socketRef.current) socketRef.current.emit('battle:accept', { battleId: activeBattleChallenge.id, challengerId: activeBattleChallenge.challenger_id });
                setActiveBattleChallenge(null);
                setActiveTab('pkbattle-arena');
              }} style={{ flex: 1, padding: '8px', background: 'linear-gradient(135deg,#800020,#C01838)', border: 'none', borderRadius: 8, color: 'var(--gold)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 14, letterSpacing: 1.2, cursor: 'pointer' }}>ACCEPT</button>
              <button onClick={function() {
                if (socketRef.current) socketRef.current.emit('battle:decline', { battleId: activeBattleChallenge.id, challengerId: activeBattleChallenge.challenger_id });
                setActiveBattleChallenge(null);
              }} style={{ flex: 1, padding: '8px', background: 'rgba(var(--ink-rgb),.06)', border: '1px solid rgba(var(--ink-rgb),.1)', borderRadius: 8, color: 'var(--muted)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 14, letterSpacing: 1.2, cursor: 'pointer' }}>DECLINE</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Paywall screen shown to viewers before entering a paid room ────────────
// Paid entry: card only, through Stripe (90% creator / 10% platform). The
// server refuses join-room until the PaymentIntent has succeeded, so there
// is no honor-system "I've paid" button.
function _ppvFetch(method, qs, body) {
  var tok = localStorage.getItem('sw_token') || '';
  return fetch('/api/rooms/' + encodeURIComponent(APP_ID) + (method === 'POST' ? '/ppv-intent' : '/ppv' + (qs || '')), {
    method: method,
    headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { 'Authorization': 'Bearer ' + tok } : {}),
    body: body ? JSON.stringify(body) : undefined,
  }).then(function(r) { return r.json().catch(function() { return {}; }).then(function(j) { j._status = r.status; return j; }); });
}

function PpvCardForm(props) {
  var stripe   = useStripe();
  var elements = useElements();
  var [err,  setErr]  = useState('');
  var [busy, setBusy] = useState(false);
  var pay = function() {
    if (!stripe || !elements || busy) return;
    setBusy(true); setErr('');
    stripe.confirmCardPayment(props.clientSecret, { payment_method: { card: elements.getElement(CardElement) } }).then(function(result) {
      if (result.error) { setBusy(false); setErr(result.error.message); return; }
      // Card accepted: wait for the server to record it (webhook, or a direct check).
      var tries = 0;
      var poll = function() {
        _ppvFetch('GET', '?pi=' + encodeURIComponent(props.paymentIntentId)).then(function(j) {
          if (j.unlocked) { props.onPaid(); return; }
          if (++tries < 12) setTimeout(poll, 1500);
          else { setBusy(false); setErr('Payment received but not confirmed yet. Wait a moment and tap again.'); }
        }, function() { if (++tries < 12) setTimeout(poll, 1500); else setBusy(false); });
      };
      poll();
    });
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div data-testid="ppv-card" style={{ background: 'var(--bg)', borderRadius: 10, padding: 14, border: '1px solid rgba(var(--gold-rgb),.25)' }}>
        <CardElement options={{ style: { base: { color: (getComputedStyle(document.documentElement).getPropertyValue('--text') || '').trim() || '#2A2118', fontFamily: 'monospace', fontSize: '15px' } } }} />
      </div>
      {err ? <div style={{ color: '#FF6B81', fontFamily: "'DM Mono',monospace", fontSize: 11 }}>{err}</div> : null}
      <button data-testid="ppv-confirm" onClick={pay} disabled={busy || !stripe}
        style={{ width: '100%', background: busy ? 'var(--card2)' : 'linear-gradient(135deg,var(--gold),#A07830)', border: 'none', borderRadius: 14, padding: '16px', color: 'var(--on-gold)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, letterSpacing: 1.2, cursor: busy ? 'not-allowed' : 'pointer', opacity: busy ? .7 : 1 }}>
        {busy ? 'CONFIRMING…' : ('PAY ' + props.label + ' & ENTER')}
      </button>
    </div>
  );
}

// Followers-only room: follow the host, then the join is sent again.
function FollowGateScreen({ hostId, onFollowed, onSignIn, addToast }) {
  var TEXT = 'var(--text)'; var MUTED = 'var(--muted)'; var TEAL = '#12897C';
  var [busy, setBusy] = useState(false);
  var [problem, setProblem] = useState('');
  var signedIn = false;
  try { signedIn = !!localStorage.getItem('sw_token'); } catch (e) {}
  var follow = function() {
    if (!signedIn) { onSignIn(); return; }
    if (!/^[0-9a-f-]{36}$/i.test(String(hostId || ''))) { setProblem('This room is for followers. Find the host on their profile to follow them.'); return; }
    setBusy(true); setProblem('');
    fetch('/api/follows/' + encodeURIComponent(hostId), { method: 'POST', headers: { Authorization: 'Bearer ' + (localStorage.getItem('sw_token') || '') } })
      .then(function(r) {
        setBusy(false);
        if (r.status === 401) { onSignIn(); return; }
        if (!r.ok) { setProblem('Could not follow right now. Try again.'); return; }
        if (addToast) addToast('Following. Joining the room…', 'success');
        onFollowed();
      }, function() { setBusy(false); setProblem('Could not follow right now. Try again.'); });
  };
  return (
    <div data-testid="follow-gate" style={{ flex: 1, minHeight: '70dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div style={{ width: '100%', maxWidth: 360, textAlign: 'center', background: 'rgba(var(--surf-rgb),.95)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 14, padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ fontSize: 34, lineHeight: 1 }}>★</div>
        <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 20, color: TEXT, letterSpacing: .5 }}>This room is for followers</div>
        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: MUTED, lineHeight: 1.5 }}>
          {signedIn ? 'Follow the host to join. You can unfollow any time.' : 'Sign in, then follow the host to join.'}
        </div>
        <button data-testid="follow-gate-btn" onClick={follow} disabled={busy}
          style={{ width: '100%', padding: 13, background: TEAL, border: 'none', borderRadius: 9, color: '#fff', fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, letterSpacing: 1.2, cursor: busy ? 'default' : 'pointer', opacity: busy ? .6 : 1 }}>
          {busy ? 'FOLLOWING…' : signedIn ? 'FOLLOW & JOIN' : 'SIGN IN'}
        </button>
        {problem ? <div data-testid="follow-gate-problem" style={{ color: '#FF6B81', fontFamily: "'DM Mono',monospace", fontSize: 11 }}>{problem}</div> : null}
      </div>
    </div>
  );
}

function PaywallScreen({ priceCents, onUnlock, addToast }) {
  var BG = 'var(--bg)'; var GOLD = 'var(--gold)'; var TEAL = '#12897C'; var MUTED = 'var(--muted)'; var TEXT = 'var(--text)';
  var [intent,   setIntent]   = useState(null);   // { clientSecret, paymentIntentId }
  var [starting, setStarting] = useState(false);
  var [problem,  setProblem]  = useState('');
  var [needSignIn, setNeedSignIn] = useState(!localStorage.getItem('sw_token'));
  // Opt-in, off by default: the host's automations get this buyer's email.
  var [shareEmail, setShareEmail] = useState(false);
  var [paid, setPaid] = useState(false);
  var [hasStripeKey, setHasStripeKey] = useState(!!import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY);
  useEffect(function() { var on = true; stripeKey().then(function(k) { if (on) setHasStripeKey(!!k); }); return function() { on = false; }; }, []);
  // Paid: the pass flips into a "you're in" ticket for a moment, then the room opens.
  var showPaid = function() {
    ensureMotion();
    setPaid(true);
    setTimeout(onUnlock, reducedMotion() ? 700 : 1900);
  };

  var totalCents = Math.floor(priceCents) || 0;
  var fmt = function(c) { return '$' + (c / 100).toFixed(2); };
  var label = totalCents > 0 ? fmt(totalCents) : '';

  // Already paid (another device, or a refresh): go straight in.
  useEffect(function() {
    if (needSignIn) return;
    _ppvFetch('GET').then(function(j) {
      if (j._status === 401) { setNeedSignIn(true); return; }
      if (j.unlocked) onUnlock();
    }, function() {});
  }, [priceCents]);

  var start = function() {
    if (starting) return;
    setStarting(true); setProblem('');
    _ppvFetch('POST', '', { shareEmail: shareEmail === true }).then(function(j) {
      setStarting(false);
      if (j.unlocked) { onUnlock(); return; }
      if (j._status === 401) { setNeedSignIn(true); return; }
      if (!j.clientSecret) { setProblem(j.error || 'Payment could not be started'); return; }
      setIntent({ clientSecret: j.clientSecret, paymentIntentId: j.paymentIntentId });
    }, function() { setStarting(false); setProblem('Network error, try again'); });
  };

 if (paid) {
    return (
      <div data-testid="paywall-screen" style={{ height: '100%', background: BG, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 20px' }}>
        <PaidTicket label={label} />
      </div>
    );
  }

  return (
    <div data-testid="paywall-screen" style={{ height: '100%', background: BG, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px 20px', fontFamily: "'Barlow Condensed',sans-serif", overflowY: 'auto' }}>
      <div style={{ width: '100%', maxWidth: 380 }}>
        <div style={{ textAlign: 'center', marginBottom: 22 }}>
          <div style={{ fontSize: 48, marginBottom: 10 }}>🔒</div>
          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 28, color: TEXT, letterSpacing: 1.2, marginBottom: 4 }}>PAID ACCESS</div>
          {label && <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 42, color: 'var(--gold-ink)', letterSpacing: 1, lineHeight: 1, marginBottom: 6 }}>{label}</div>}
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: MUTED, letterSpacing: 1 }}>
            {fmt(creatorCents(totalCents))} to the creator &bull; {fmt(platformCents(totalCents))} platform fee
          </div>
        </div>

        {needSignIn ? (
          <div data-testid="ppv-signin" style={{ textAlign: 'center', fontFamily: "'DM Mono',monospace", fontSize: 12, color: TEAL, lineHeight: 1.6 }}>
            Sign in to buy entry. Your pass is tied to your account, so it works on any device.
          </div>
        ) : !hasStripeKey ? (
          <div style={{ textAlign: 'center', fontFamily: "'DM Mono',monospace", fontSize: 12, color: MUTED }}>Card payments are not set up on this server yet.</div>
        ) : intent ? (
          <Elements stripe={getStripe()}>
            <PpvCardForm clientSecret={intent.clientSecret} paymentIntentId={intent.paymentIntentId} label={label}
              onPaid={function() { if (addToast) addToast('✅ Paid. Welcome in!', 'success'); showPaid(); }} />
          </Elements>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label data-testid="ppv-share-email-label" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontFamily: "'DM Mono',monospace", fontSize: 12, color: TEXT, lineHeight: 1.5, cursor: 'pointer', textAlign: 'left' }}>
            <input type="checkbox" data-testid="ppv-share-email" checked={shareEmail} onChange={function(e) { setShareEmail(e.target.checked); }}
              style={{ width: 20, height: 20, marginTop: 1, flexShrink: 0, accentColor: 'var(--gold)' }} />
            <span>Share my email with the host so they can sign me up for this event's extras, like an after-show lounge. Optional.</span>
          </label>
          <button data-testid="ppv-start" onClick={start} disabled={starting}
            style={{ width: '100%', background: 'linear-gradient(135deg,var(--gold),#A07830)', border: 'none', borderRadius: 14, padding: '16px', color: 'var(--on-gold)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, letterSpacing: 1.2, cursor: starting ? 'wait' : 'pointer' }}>
            {starting ? 'STARTING…' : ('💳 PAY ' + label + ' BY CARD')}
          </button>
          </div>
        )}
        {problem ? <div data-testid="ppv-problem" style={{ marginTop: 10, textAlign: 'center', color: '#FF6B81', fontFamily: "'DM Mono',monospace", fontSize: 11 }}>{problem}</div> : null}
        <div style={{ marginTop: 14, textAlign: 'center', fontFamily: "'DM Mono',monospace", fontSize: 10, color: MUTED, letterSpacing: .5 }}>
          Secure card payment by Stripe. Your entry unlocks as soon as it clears.
        </div>
      </div>
    </div>
  );
}

function _streamKeysAuthHeaders(extra) {
  var tok = localStorage.getItem('sw_token') || '';
  var h = tok ? { 'Authorization': 'Bearer ' + tok } : {};
  return Object.assign(h, extra || {});
}

// "costream:youtube" → "YouTube · co-stream", "aikey:openai" → "OpenAI · AI key".
var KEY_NAMES = { youtube: 'YouTube', twitch: 'Twitch', kick: 'Kick', facebook: 'Facebook', tiktok: 'TikTok', x: 'X', custom: 'Custom RTMP', openrouter: 'OpenRouter', openai: 'OpenAI', elevenlabs: 'ElevenLabs' };
function keyLabel(destId) {
  var parts = String(destId || '').split(':');
  var name = KEY_NAMES[parts[parts.length - 1]] || parts[parts.length - 1];
  return parts[0] === 'costream' ? name + ' · co-stream' : parts[0] === 'aikey' ? name + ' · AI key' : (KEY_NAMES[parts[0]] || String(destId).toUpperCase());
}
// StreamKeysTab inline (7th tab)
function StreamKeysTab(props) {
  var socket = props.socket;
  var userId = props.userId;
  var guests = props.guests;
  var role = props.role;
  var addToast = props.addToast;

  var [platform, setPlatform] = useState('youtube');
  var [streamKey, setStreamKey] = useState('');
  var [saving, setSaving] = useState(false);
  var [savedKeys, setSavedKeys] = useState([]);

  var PLATFORMS = [
    { id: 'youtube', label: 'YouTube' },
    { id: 'tiktok', label: 'TikTok' },
    { id: 'twitch', label: 'Twitch' },
    { id: 'facebook', label: 'Facebook' },
    { id: 'custom', label: 'Custom RTMP' }
  ];

  useEffect(function() {
    fetch('/api/keys/meta/' + encodeURIComponent(userId), { headers: _streamKeysAuthHeaders() })
      .then(function(r) { return r.json(); })
      .then(function(data) {
        if (data && Array.isArray(data)) setSavedKeys(data);
      })
      .catch(function(e) { console.error('fetch keys meta error:', e); });
  }, [userId]);

  var handleSave = function() {
    if (!streamKey.trim()) { addToast('Enter a stream key', 'error'); return; }
    setSaving(true);
    fetch('/api/keys/save', {
      method: 'POST',
      headers: _streamKeysAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ guestId: userId, destId: platform, plainKey: streamKey })
    })
      .then(function(r) { if (!r.ok) return r.json().then(function(d) { throw new Error((d && d.error) || 'Save failed ' + r.status); }); return r.json(); })
      .then(function(data) {
        setSaving(false);
        if (data && data.saved) {
          setStreamKey('');
          addToast('🔒 Encrypted & Vaulted', 'success');
          setSavedKeys(function(prev) {
            var filtered = prev.filter(function(k) { return k.destId !== platform; });
            return [...filtered, { destId: platform, createdAt: Date.now() }];
          });
        } else {
          addToast('Save failed', 'error');
        }
      })
      .catch(function(e) { setSaving(false); addToast('Save error: ' + e.message, 'error'); });
  }

  var handleDelete = function(destId) {
    fetch('/api/keys/delete', {
      method: 'DELETE',
      headers: _streamKeysAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ guestId: userId, destId: destId })
    })
      .then(function(r) { if (!r.ok) return r.json().then(function(d) { throw new Error((d && d.error) || 'Delete failed ' + r.status); }); return r.json(); })
      .then(function(data) {
        if (data && data.deleted) {
          setSavedKeys(function(prev) { return prev.filter(function(k) { return k.destId !== destId; }); });
          addToast('Key deleted', 'info');
        }
      })
      .catch(function(e) { addToast('Delete error: ' + e.message, 'error'); });
  }

  var glassCard = { background: 'rgba(var(--surf-rgb),.8)', border: '1px solid rgba(var(--ink-rgb),.07)', borderRadius: 12, padding: '16px' };
  var panelTitle = { fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, color: 'var(--text)', letterSpacing: 1.2, margin: '0 0 4px 0' };
  var panelSub = { fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--muted)', margin: '0 0 12px 0' };
  var formRow = { marginBottom: 10 };
  var inputStyle = { background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 8, padding: '8px 12px', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 13, width: '100%', boxSizing: 'border-box' };
  var btnGold = { background: 'rgba(var(--gold-rgb),.2)', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 8, padding: '9px 18px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, cursor: 'pointer' };
  var btnDelete = { background: 'rgba(255,26,60,.1)', border: '1px solid rgba(255,26,60,.3)', borderRadius: 6, padding: '4px 10px', color: '#FF6B81', fontFamily: "'DM Mono',monospace", fontSize: 11, cursor: 'pointer' };
  var keyRow = { display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: '1px solid rgba(var(--ink-rgb),.04)' };
  var keyPlatform = { fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, color: 'var(--text)', flex: 1 };
  var keyStatus = { fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--gold-ink)' };
  var keyDate = { fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--muted)' };
  var mutedText = { fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--muted)' };

  return (
    <div style={{ padding: '8px 0' }}>
      <div style={Object.assign({}, glassCard, { marginBottom: '1rem' })}>
        <h2 style={panelTitle}>🔑 STREAM KEYS VAULT</h2>
        <p style={panelSub}>Keys are encrypted with AES-256-GCM. They cannot be retrieved after saving.</p>
        <div style={formRow}>
          <SelectSheet
            label="Platform"
            value={platform}
            onChange={setPlatform}
            options={PLATFORMS.map(function(p) { return { value: p.id, label: p.label }; })}
            style={inputStyle}
          />
        </div>
        <div style={formRow}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input
            style={Object.assign({}, inputStyle, { flex: 1, minWidth: 0 })}
            type="password"
            placeholder="Paste your stream key..."
            value={streamKey}
            onChange={function(e) { setStreamKey(cleanKey(e.target.value)); }}
            autoComplete="off"
          />
          <PasteKeyButton onPaste={setStreamKey} />
          </div>
        </div>
        <button style={btnGold} onClick={handleSave} disabled={saving}>
          {saving ? 'Encrypting...' : '🔒 SAVE TO VAULT'}
        </button>
      </div>

      <div style={glassCard}>
        <h3 style={panelTitle}>Saved Keys</h3>
        {savedKeys.length === 0 && <p style={mutedText}>No keys saved yet.</p>}
        {savedKeys.map(function(k) {
          return (
            <div key={k.destId} style={keyRow}>
              <span style={keyPlatform}>{keyLabel(k.destId)}</span>
              <span style={keyStatus}>🔒 Encrypted</span>
              <span style={keyDate}>{new Date(k.createdAt < 1e12 ? k.createdAt * 1000 : k.createdAt).toLocaleDateString()}</span>
              <button style={btnDelete} onClick={function() { handleDelete(k.destId); }}>Delete</button>
            </div>
          );
        })}
      </div>

      {/* Where your saved channels were lent and used (only you see it). */}
      <LoanActivityCard />
    </div>
  );
}