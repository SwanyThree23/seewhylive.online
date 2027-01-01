import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useMobileNavigation } from '@/hooks/useMobileNavigation';
import { injectFocusRing } from '@/hooks/useMobileUtils';
import { createPageUrl } from './utils';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { completeStripeTipFromUrl, recoverPendingPayment } from '@/lib/stripeTip';
import ThankYouSheet from '@/components/monetization/ThankYouSheet';
import {
  Home, Radio, Search as SearchIcon,
  LayoutDashboard, Layers, Shield, Server,
  Trophy, Eye, X, User, ChevronRight,
  MessageSquare, ArrowLeft, DollarSign, Video, Sparkles, Lock, Globe, Mic2, Swords, Heart, Bot, Tv,
  Users, Calendar, Bell, FileText, Settings2, Activity, Clapperboard
} from 'lucide-react';
// DollarSign, Heart, Sparkles already imported above
import NotificationHub from '@/components/live/NotificationHub';
import UserMenu from '@/components/shared/UserMenu';
import ErrorBoundary from '@/components/shared/ErrorBoundary';
import { AnimatePresence, motion } from 'framer-motion';
import { usePresenceHeartbeat } from '@/components/shared/PresenceDot';
import useMediaToken from '@/hooks/useMediaToken';
import { useBackground } from '@/lib/BackgroundManager';
import BrandChyron from '@/components/live/BrandChyron';
import SignalBars from '@/components/live/SignalBars';
import { isStoreApp } from '@/utils/storeApp';

// Secondary overlay components — lazy-loaded so they don't bloat the initial bundle
var GlobalSearch    = lazy(function() { return import('@/components/shared/GlobalSearch'); });
var GlobalChatWidget = lazy(function() { return import('@/components/live/GlobalChatWidget'); });
var SwanyBotWidget  = lazy(function() { return import('@/components/guide/ARIAWidget'); });

// ── 5 Bottom Nav Tabs ──────────────────────────────────────────────────────
var BOTTOM_NAV = [
  { name: 'Home',  icon: Home,         href: createPageUrl('Home') },
  { name: 'Watch', icon: Eye,          href: createPageUrl('Discover') },
  { name: 'Go Live', icon: Radio,      href: createPageUrl('GoLive'), isCenter: true },
  { name: 'Chat',  icon: MessageSquare, href: createPageUrl('Messages') },
  { name: 'Me',    icon: User,         href: createPageUrl('Profile') },
];

// ── Consolidated drawer nav groups (deduplicated from 91 → 65 items) ─────────
var DRAWER_WATCH = [
  { name: 'Home',             icon: Home,    href: createPageUrl('Home') },
  { name: 'Discover',         icon: Eye,     href: createPageUrl('Discover') },
  { name: 'State vs State',   icon: Swords,  href: createPageUrl('StateVsState') },
  { name: 'Tribute Wall',     icon: Heart,   href: createPageUrl('TributeWall') },
  { name: 'Fallen Legends',   icon: Heart,   href: createPageUrl('FallenLegendsPage') },
  { name: 'Watch Party',      icon: Eye,     href: createPageUrl('WatchParty') },
  { name: 'Audio Room',       icon: Radio,   href: createPageUrl('AudioRoom') },
  { name: 'VOD Library',      icon: Video,   href: createPageUrl('VODLibrary') },
  { name: 'Recordings',       icon: Video,   href: createPageUrl('RecordingsLibrary') },
  { name: 'PPV Events',       icon: Eye,     href: createPageUrl('PayPerViewEvents') },
  { name: 'Challenges',       icon: Trophy,  href: createPageUrl('ChallengesHub') },
  { name: 'Washington Classic',icon: Swords, href: createPageUrl('WashingtonClassic') },
  { name: 'WisperFlo',        icon: MessageSquare, href: createPageUrl('WisperFlo') },
  { name: 'Leaderboard',      icon: Trophy,  href: createPageUrl('Leaderboard') },
  { name: 'Communities',      icon: Users,   href: createPageUrl('Communities') },
  { name: 'Live Battles',     icon: Swords,  href: createPageUrl('LiveBattles') },
  { name: 'Loyalty Hub',      icon: Trophy,  href: createPageUrl('LoyaltyHub') },
  { name: 'Search',           icon: SearchIcon, href: createPageUrl('Search') },
  { name: 'PKBattle Arena',   icon: Swords,  href: createPageUrl('PKBattleArena') },
  { name: 'SVS Arena',        icon: Swords,  href: createPageUrl('SVSArena') },
];

var DRAWER_CREATE = [
  { name: 'Go Live',           icon: Radio,           href: createPageUrl('GoLive') },
  { name: 'Studio Hub',        icon: Tv,              href: createPageUrl('StudioHub') },
  { name: 'LIVE Studio v37',   icon: Tv,              href: createPageUrl('SeeWhyLIVEv37') },
  { name: 'LIVE Studio v36',   icon: Tv,              href: createPageUrl('SeeWhyLIVEv36') },
  { name: 'Broadcast Studio',  icon: Video,           href: createPageUrl('BroadcastStudio') },
  { name: 'Green Room',        icon: Video,           href: createPageUrl('GreenroomEnhanced') },
  { name: 'Video Post',        icon: Video,           href: createPageUrl('VideoPost') },
  { name: 'Stream Share',      icon: Globe,           href: createPageUrl('StreamShareHub') },
  { name: 'Monetize',          icon: DollarSign,      href: createPageUrl('Monetization') },
  { name: 'Payout Center',     icon: DollarSign,      href: createPageUrl('PayoutCenter') },
  { name: 'Merch Store',       icon: DollarSign,      href: createPageUrl('MerchStore') },
  { name: 'Dashboard',         icon: LayoutDashboard, href: createPageUrl('CreatorDashboard') },
  { name: 'Creator Analytics', icon: LayoutDashboard, href: createPageUrl('CreatorAnalytics') },
  { name: 'Clip Revenue',      icon: Video,           href: createPageUrl('ClipRevenue') },
  { name: 'Studio Forge',      icon: Sparkles,        href: createPageUrl('StudioForge') },
  { name: 'AI Hub',            icon: Sparkles,        href: createPageUrl('AIHub') },
  { name: 'INS Forge',         icon: Sparkles,        href: createPageUrl('INSForge') },
  { name: 'INS Forge Studio',  icon: Sparkles,        href: createPageUrl('INSForgeStudio') },
  { name: 'AI Music Studio',   icon: Radio,           href: createPageUrl('AIMusic') },
  { name: 'Podcast Studio',    icon: Mic2,            href: createPageUrl('PodcastStudio') },
  { name: 'Multi-Platform',    icon: Globe,           href: createPageUrl('MultiPlatform') },
  { name: 'Multi-Platform+',   icon: Globe,           href: createPageUrl('MultiPlatformIntegration') },
  { name: 'Newsletter Hub',    icon: MessageSquare,   href: createPageUrl('NewsletterHub') },
  { name: 'Creator Profile',   icon: User,            href: createPageUrl('CreatorPublicProfile') },
  { name: 'Joyce AI',          icon: Bot,             href: createPageUrl('JoyceAI') },
  { name: 'Messages',          icon: MessageSquare,   href: createPageUrl('Messages') },
  { name: 'Swany Bot',         icon: Bot,             href: createPageUrl('SwanyBotPage') },
  { name: 'Overlay Builder',   icon: Layers,          href: createPageUrl('OverlayBuilder') },
  { name: 'Scene Templates',   icon: Tv,              href: createPageUrl('SceneTemplates') },
  { name: 'AI Storyboard',     icon: Clapperboard,    href: createPageUrl('AIStoryboardAssistant') },
  { name: 'Content Calendar',  icon: Calendar,        href: createPageUrl('ContentCalendar') },
  { name: 'Stream Alerts',     icon: Bell,            href: createPageUrl('StreamAlerts') },
  { name: 'Stream Analytics',  icon: LayoutDashboard, href: createPageUrl('StreamAnalytics') },
  { name: 'Transcription',     icon: FileText,        href: createPageUrl('TranscriptionStudio') },
  { name: 'Voice AI Settings', icon: Settings2,       href: createPageUrl('VoiceAISettings') },
  { name: 'Hybrid Stream',     icon: Globe,           href: createPageUrl('HybridStreamRoom') },
  { name: 'Poll Manager',      icon: LayoutDashboard, href: createPageUrl('PollManager') },
];

var DRAWER_ACCOUNT = [
  { name: 'My Dashboard', icon: LayoutDashboard, href: createPageUrl('Dashboard') },
  { name: 'Profile',  icon: User,       href: createPageUrl('Profile') },
  { name: 'Settings', icon: Settings2, href: createPageUrl('Settings') },
  { name: 'My Link-in-Bio', icon: Globe, href: '/link-in-bio' },
  { name: 'VaultPro', icon: Lock,       href: createPageUrl('VaultPro') },
  { name: 'Terms',    icon: FileText,   href: createPageUrl('TermsOfService') },
  { name: 'Privacy',  icon: Shield,     href: createPageUrl('PrivacyPolicy') },
  { name: 'Platform Status',   icon: Radio,     href: createPageUrl('BetaStatus') },
  { name: 'Notifications',    icon: Bell,      href: createPageUrl('Notifications') },
  { name: 'Activity',         icon: Activity,  href: createPageUrl('Activity') },
  { name: 'Viewer Dashboard', icon: LayoutDashboard, href: createPageUrl('ViewerDashboard') },
  { name: 'Loyalty Program',  icon: Trophy,    href: createPageUrl('LoyaltyProgram') },
];

var DRAWER_ADMIN = [
  { name: 'AdminDashboard',  icon: Shield, href: createPageUrl('AdminDashboard') },
  { name: 'Guardian AI',     icon: Shield, href: createPageUrl('GuardianAI') },
  { name: 'Rooms Manager',   icon: Layers, href: createPageUrl('RoomsManager') },
  { name: 'StageCleanup',    icon: Layers, href: createPageUrl('StageCleanup') },
  { name: 'RTMPServer',      icon: Server, href: createPageUrl('RTMPServer') },
  { name: 'Infra Reference',   icon: Server,          href: createPageUrl('StreamInfraRef') },
  { name: 'Moderation',       icon: Shield,          href: createPageUrl('ModerationDashboard') },
  { name: 'Community Admin',  icon: Users,           href: createPageUrl('CommunityAdmin') },
  { name: 'Advanced Analytics', icon: LayoutDashboard, href: createPageUrl('AdvancedAnalytics') },
  { name: 'Stream Infra',     icon: Server,          href: createPageUrl('StreamInfra') },
];

// Tab ownership map — which URL patterns belong to each bottom-nav tab
var TAB_OWNERSHIP = {
  Home: /^(\/|\/Home)$/,
  Watch: /\/(Discover|LiveRoom|Room|StateVsState|WashingtonClassic|SVSArena|PKBattleArena|LiveBattles|VODLibrary|WatchParty|TributeWall|FallenLegends|AudioRoom)/i,
  Chat: /\/[Mm]essages/,
  Me: /\/(Profile|Settings|CreatorDashboard|CreatorAnalytics|CreatorPublicProfile|Payouts|PayoutCenter|Notifications|Activity|CreatorSubscriptions|ViewerDashboard)/i,
};

function WorkspaceSwitcher({ user }) {
  var [open, setOpen] = useState(false);
  var ref = useRef(null);

  var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
  function getToken() { return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || ''; }

  var { data: wsData } = useQuery({
    queryKey: ['workspace-list'],
    queryFn: function() {
      var tok = getToken();
      if (!tok) return { tenants: [] };
      return fetch(API_BASE + '/tenant/list', { headers: { 'Authorization': 'Bearer ' + tok } })
        .then(function(r) { return r.ok ? r.json() : { tenants: [] }; });
    },
    enabled: !!user,
    staleTime: 60000,
  });

  var tenants = (wsData && wsData.tenants) || [];

  // Current subdomain from location
  var host = window.location.hostname;
  var currentSub = host.split('.')[0];

  useEffect(function() {
    function onClickOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    if (open) document.addEventListener('mousedown', onClickOutside);
    return function() { document.removeEventListener('mousedown', onClickOutside); };
  }, [open]);

  if (!user || tenants.length < 2) return null;

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        onClick={function() { setOpen(function(v) { return !v; }); }}
        style={{
          display: 'flex', alignItems: 'center', gap: 6,
          padding: '5px 10px', borderRadius: 99,
          background: 'rgba(201,168,76,0.1)',
          border: '1px solid rgba(201,168,76,0.3)',
          color: '#FFB800', cursor: 'pointer',
          fontSize: 11, fontWeight: 900,
          fontFamily: 'Barlow Condensed, sans-serif',
          letterSpacing: '0.08em', textTransform: 'uppercase',
          userSelect: 'none', WebkitUserSelect: 'none',
        }}
        aria-label="Switch workspace"
      >
        <span>{currentSub}</span>
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
          <path d="M2 3.5l3 3 3-3" stroke="#FFB800" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div style={{
          position: 'absolute', top: 'calc(100% + 8px)', right: 0,
          minWidth: 180, background: 'rgba(28,31,53,0.99)',
          border: '1px solid rgba(201,168,76,0.2)',
          borderRadius: 14, boxShadow: '0 12px 40px rgba(0,0,0,0.5)',
          overflow: 'hidden', zIndex: 200,
        }}>
          <p style={{ margin: 0, padding: '8px 14px 4px', fontSize: 9, fontWeight: 900, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.3)', fontFamily: 'Barlow Condensed, sans-serif' }}>Workspaces</p>
          {tenants.map(function(t) {
            var isCurrent = t.subdomain === currentSub;
            return (
              <div
                key={t.id}
                onClick={function() {
                  if (!isCurrent) {
                    window.location.href = 'https://' + t.subdomain + '.seewhylive.online';
                  }
                  setOpen(false);
                }}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '10px 14px', cursor: isCurrent ? 'default' : 'pointer',
                  background: isCurrent ? 'rgba(201,168,76,0.08)' : 'transparent',
                  borderLeft: isCurrent ? '2px solid #FFB800' : '2px solid transparent',
                }}
              >
                <div style={{ width: 24, height: 24, borderRadius: 8, background: 'rgba(201,168,76,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 900, color: '#FFB800', fontFamily: 'Barlow Condensed, sans-serif', flexShrink: 0 }}>
                  {(t.name || t.subdomain).charAt(0).toUpperCase()}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: 12, fontWeight: 700, color: isCurrent ? '#FFB800' : 'rgba(255,255,255,0.8)', fontFamily: 'Barlow Condensed, sans-serif', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.name || t.subdomain}</p>
                  <p style={{ margin: 0, fontSize: 10, color: 'rgba(255,255,255,0.3)', fontFamily: 'Barlow Condensed, sans-serif' }}>{t.plan_tier || 'starter'}</p>
                </div>
                {isCurrent && <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#6DBF7E', flexShrink: 0 }} />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function Layout({ children, currentPageName }) {
  var [showSearch, setShowSearch] = useState(false);
  var [showMobileMenu, setShowMobileMenu] = useState(false);
  var scrollPositions = useRef({});
  var tabMemory = useRef({});
  var STORE = isStoreApp();
  var location = useLocation();
  var { canGoBack, goBack } = useMobileNavigation();
  useEffect(function() { injectFocusRing(); }, []);

  // Android hardware back button: push state when drawer opens so back dismisses it
  useEffect(function() {
    if (showMobileMenu) {
      window.history.pushState({ swDrawer: true }, '');
    }
  }, [showMobileMenu]);

  useEffect(function() {
    function onPop() {
      if (showMobileMenu) setShowMobileMenu(false);
    }
    window.addEventListener('popstate', onPop);
    return function() { window.removeEventListener('popstate', onPop); };
  }, [showMobileMenu]);
  var navigate = useNavigate();
  var { backgroundStyle, backgrounds } = useBackground();
  // Scroll-position preservation per bottom-nav tab: save on scroll, restore via rAF on navigate
  useEffect(function() {
    function saveScroll() {
      scrollPositions.current[location.pathname] = window.scrollY;
    }
    window.addEventListener('scroll', saveScroll, { passive: true });
    return function() { window.removeEventListener('scroll', saveScroll); };
  }, [location.pathname]);

  // Pages that own their full viewport — suppress header, bottom nav, and padding
  var isFullscreen = ['BroadcastStudio', 'LiveRoom'].includes(currentPageName);

  var { data: user } = useQuery({
    queryKey: ['currentUser'],
    queryFn: function() { return base44.auth.me(); },
  });

  var { data: liveRooms } = useQuery({
    queryKey: ['layout-live-count'],
    queryFn: function() { return base44.entities.Room.filter({ status: 'live' }, '-viewer_count', 20); },
    refetchInterval: 10000,
  });

  usePresenceHeartbeat();
  // One media-server token per session, whatever the sign-in method.
  useMediaToken(!!user);

  // Back from Stripe Checkout: record the card tip once Stripe has it as paid.
  var tipQc = useQueryClient();
  var tipDoneRef = useRef(false);
  var [thanks, setThanks] = useState(null);
  var closeThanks = React.useCallback(function() { setThanks(null); }, []);
  useEffect(function() {
    if (tipDoneRef.current || !user) return;
    tipDoneRef.current = true;
    if (!/[?&](tip_session|tip)=/.test(window.location.search)) {
      // Paid, then closed the tab before Stripe sent them back: record it now.
      recoverPendingPayment(user).then(function(r) {
        if (!r || !r.recorded) return;
        setThanks(r);
        tipQc.invalidateQueries({ queryKey: ['tip-alerts'] });
        tipQc.invalidateQueries({ queryKey: ['userInventory'] });
      });
      return;
    }
    completeStripeTipFromUrl(user).then(function(r) {
      if (!r) return;
      if (r.cancelled) { toast.info('Payment cancelled, nothing was charged.'); return; }
      setThanks(r);
      tipQc.invalidateQueries({ queryKey: ['tip-alerts'] });
      tipQc.invalidateQueries({ queryKey: ['userInventory'] });
    }, function(err) { toast.error(err.message || 'We could not confirm this payment. If you were charged, refresh this page in a minute.', { duration: 10000 }); });
  }, [user]);

  var liveCount = (liveRooms && liveRooms.length) || 0;
  var isAdmin = user && user.role === 'admin';

  useEffect(function() {
    function handler(e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setShowSearch(function(s) { return !s; });
      }
    }
    window.addEventListener('keydown', handler);
    return function() { window.removeEventListener('keydown', handler); };
  }, []);

  useEffect(function() {
    var path = location.pathname;
    var saved = scrollPositions.current[path];
    if (saved !== undefined) {
      window.requestAnimationFrame(function() { window.scrollTo({ top: saved, behavior: 'instant' }); });
    }
    return function() {
      scrollPositions.current[path] = window.scrollY;
    };
  }, [location.pathname]);

  // Update tab memory when navigation occurs within a tab's domain
  useEffect(function() {
    var path = location.pathname;
    var tabs = Object.keys(TAB_OWNERSHIP);
    for (var i = 0; i < tabs.length; i++) {
      if (TAB_OWNERSHIP[tabs[i]].test(path)) {
        tabMemory.current[tabs[i]] = path + location.search;
        break;
      }
    }
  }, [location.pathname, location.search]);

  function isActive(href) {
    var path = location.pathname;
    var hrefPath = href.split('?')[0];
    return path === hrefPath || path === '/' + currentPageName;
  }

  function isTabActive(item) {
    var pattern = TAB_OWNERSHIP[item.name];
    if (pattern) return pattern.test(location.pathname);
    return isActive(item.href);
  }

  var MAIN_PATHS = BOTTOM_NAV.map(function(i) { return i.href.split('?')[0]; });
  var isMainPage = MAIN_PATHS.includes(location.pathname) || location.pathname === '/';

  function DrawerSection({ label, items, labelColor }) {
    return (
      <div className="px-3 pt-3 pb-2" style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
        <p className="text-[11px] uppercase font-bold tracking-widest mb-2 px-1"
          style={{ fontFamily: 'Barlow Condensed, sans-serif', color: labelColor || 'rgba(255,255,255,0.42)' }}>
          {label}
        </p>
        <div className="space-y-1">
          {items.map(function(item) {
            var Icon = item.icon;
            var active = isActive(item.href);
            return (
              <Link key={item.name} to={item.href} onClick={function() { setShowMobileMenu(false); }}>
                <div className="flex items-center gap-3 px-3 py-3 rounded-xl transition-all"
                  style={{
                    background: active ? 'rgba(255,184,0,0.1)' : 'transparent',
                    borderLeft: active ? '2px solid #FFB800' : '2px solid transparent',
                    userSelect: 'none', WebkitUserSelect: 'none',
                  }}>
                  <Icon className="w-4 h-4 shrink-0" style={{ color: active ? '#FFB800' : 'rgba(255,255,255,0.55)' }} />
                  <span className="text-sm font-bold"
                    style={{ fontFamily: 'Barlow Condensed, sans-serif', color: active ? '#FFB800' : 'rgba(255,255,255,0.78)', letterSpacing: '0.04em' }}>
                    {item.name}
                  </span>
                  {active && <ChevronRight className="w-3.5 h-3.5 ml-auto" style={{ color: '#FFB800' }} />}
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen"
      style={{
        ...(backgrounds[backgroundStyle] || backgrounds.default),
        // Landscape notch / rounded-corner clearance. env() is 0px on desktop,
        // so desktop layout is unaffected.
        paddingLeft: 'env(safe-area-inset-left, 0px)',
        paddingRight: 'env(safe-area-inset-right, 0px)',
      }}>
      <ThankYouSheet result={thanks} onClose={closeThanks} />
      <AnimatePresence>
        {showSearch && (
          <Suspense fallback={null}>
            <GlobalSearch onClose={function() { setShowSearch(false); }} />
          </Suspense>
        )}
      </AnimatePresence>

      {!isFullscreen && <>
      {/* Brand accent line — sits below status bar on notch devices */}
      <div className="fixed top-0 left-0 right-0 z-[101] pt-safe"
        style={{ background: 'rgba(25,28,49,0.94)' }}>
        <div className="h-[2px]" style={{ background: 'linear-gradient(90deg, var(--ac), var(--go), var(--cy), var(--em), var(--pu), transparent)' }} />
      </div>

      {/* ── HEADER ── */}
      <header className="sticky z-50 w-full"
        style={{ top: 0, paddingTop: 'calc(2px + env(safe-area-inset-top, 0px))', background: 'rgba(25,28,49,0.94)', borderBottom: '1px solid var(--bd)', backdropFilter: 'blur(14px)', boxShadow: '0 10px 30px rgba(3,3,10,0.45)' }}>

        <div className="flex h-14 items-center justify-between px-2 md:px-6 max-w-7xl mx-auto">
          {/* Logo / Back */}
          {isMainPage || !canGoBack ? (
            <Link to={createPageUrl('Home')} className="flex items-center gap-2 shrink-0 active:opacity-70 transition-opacity" style={{ userSelect: 'none' }}>
              <div className="w-9 h-9 rounded-xl flex items-center justify-center"
                style={{ background: 'linear-gradient(135deg, #B37F00, #FFB800)' }}>
                <Video className="w-5 h-5 text-white" />
              </div>
              <div className="flex flex-col">
                <span className="font-bold text-base leading-none"
                  style={{ fontFamily: 'Syne, sans-serif', color: '#FFB800', letterSpacing: '0.05em' }}>SeeWhy</span>
                <span className="text-[11px] text-white/30 leading-none"
                  style={{ fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.2em' }}>LIVE</span>
              </div>
              {liveCount > 0 && (
                <div className="hidden sm:flex items-center gap-1 ml-1 px-1.5 py-0.5 rounded-full"
                  style={{ background: 'rgba(255,21,100,0.16)', border: '1px solid rgba(255,21,100,0.45)' }}>
                  <div className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: 'var(--ac)' }} />
                  <span className="text-[10px] font-bold" style={{ color: 'var(--ac)', fontFamily: 'DM Mono, monospace' }}>LIVE</span>
                </div>
              )}
              <div className="px-1.5 py-0.5 rounded-full hidden sm:flex items-center"
                style={{ background: 'rgba(255,184,0,0.12)', border: '1px solid rgba(255,184,0,0.3)' }}>
                <span className="text-[10px] font-bold" style={{ color: 'var(--go)', fontFamily: 'DM Mono, monospace' }}>90/10</span>
              </div>
              <SignalBars count={5} active={liveCount > 0} size="xs" className="ml-0.5" />
            </Link>
          ) : (
            <button onClick={function() { goBack(); }}
              className="flex items-center gap-2 shrink-0 active:opacity-70 transition-all active:scale-95"
              style={{ userSelect: 'none', WebkitUserSelect: 'none', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: '6px 12px 6px 8px' }}>
              <ArrowLeft className="w-4 h-4" style={{ color: '#FFB800' }} />
              <span className="text-sm font-black" style={{ fontFamily: 'Barlow Condensed, sans-serif', color: 'rgba(255,255,255,0.7)', letterSpacing: '0.04em' }}>Back</span>
            </button>
          )}

          {/* Right actions */}
          <div className="flex items-center gap-1 md:gap-2">
            {/* Search */}
            <button onClick={function() { setShowSearch(true); }} aria-label="Search"
              className="flex items-center justify-center rounded-xl transition-all active:scale-95"
              style={{ width: 44, height: 44, minWidth: 44, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)', userSelect: 'none', WebkitUserSelect: 'none' }}>
              <SearchIcon className="w-4.5 h-4.5 text-white/50" style={{ width: 18, height: 18 }} />
            </button>

            <WorkspaceSwitcher user={user} />

            <div className="relative">
              <NotificationHub />
            </div>
            <UserMenu user={user} isAdmin={isAdmin} />

            {/* Hamburger — animated bars morph to × */}
            <button
              aria-label="Open menu"
              className="flex items-center justify-center rounded-xl transition-all active:scale-95"
              style={{ width: 44, height: 44, minWidth: 44, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)', userSelect: 'none', WebkitUserSelect: 'none' }}
              onClick={function() { setShowMobileMenu(function(v) { return !v; }); }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'center' }}>
                <div style={{ width: 16, height: 2, background: showMobileMenu ? '#FFB800' : 'rgba(255,255,255,0.5)', borderRadius: 1, transformOrigin: 'center', transform: showMobileMenu ? 'rotate(45deg) translate(4px, 4px)' : 'none', transition: 'all .2s' }} />
                <div style={{ width: 16, height: 2, background: showMobileMenu ? '#FFB800' : 'rgba(255,255,255,0.5)', borderRadius: 1, opacity: showMobileMenu ? 0 : 1, transition: 'all .2s' }} />
                <div style={{ width: 16, height: 2, background: showMobileMenu ? '#FFB800' : 'rgba(255,255,255,0.5)', borderRadius: 1, transformOrigin: 'center', transform: showMobileMenu ? 'rotate(-45deg) translate(4px, -4px)' : 'none', transition: 'all .2s' }} />
              </div>
            </button>
          </div>
        </div>

        {/* Live ticker strip */}
        {liveCount > 0 && (
          <div className="flex items-center justify-between px-4 py-1 text-[10px] font-bold"
            style={{ background: 'rgba(180,50,30,0.12)', borderTop: '1px solid rgba(200,80,30,0.15)', fontFamily: 'Barlow Condensed, sans-serif' }}>
            <div className="flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: '#FF2040' }} />
              <span style={{ color: 'rgba(255,255,255,0.5)' }}>SeeWhy LIVE</span>
              <span style={{ color: 'rgba(255,255,255,0.2)' }}>·</span>
              <span style={{ color: '#FF8C00' }}>{liveCount} stream{liveCount !== 1 ? 's' : ''} live now</span>
            </div>
            <Link to={createPageUrl('Discover')} style={{ color: '#FFB800' }}>
              Watch <ChevronRight className="inline w-3 h-3" />
            </Link>
          </div>
        )}

      </header>
      </>}

      {/* ── SLIDE-OUT LEFT DRAWER ──────────────────────────────────────────── */}
      <AnimatePresence>
        {showMobileMenu && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-[90]"
              style={{ background: 'rgba(12,14,26,0.55)', backdropFilter: 'blur(6px)' }}
              onClick={function() { setShowMobileMenu(false); }}
            />
            {/* Drawer panel */}
            <motion.div
              initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 280 }}
              className="fixed top-0 left-0 bottom-0 z-[91] flex flex-col overflow-y-auto w-full sm:w-[80vw] sm:max-w-[320px]"
              style={{ background: 'rgba(28,31,53,0.99)', borderRight: '1px solid rgba(255,184,0,0.12)', boxShadow: 'var(--sh-3)' }}>

              {/* Drawer header */}
              <div className="flex items-center justify-between px-4 pb-4" style={{ borderBottom: '1px solid rgba(255,255,255,0.06)', paddingTop: 'calc(env(safe-area-inset-top, 0px) + 16px)' }}>
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl flex items-center justify-center"
                    style={{ background: 'linear-gradient(135deg, #B37F00, #FFB800)' }}>
                    <Radio className="w-4 h-4 text-black" />
                  </div>
                  <div className="flex flex-col">
                    <span className="font-bold text-sm leading-none" style={{ fontFamily: 'Syne, sans-serif', color: '#FFB800' }}>SeeWhy</span>
                    <span className="text-[11px] text-white/30 leading-none mt-0.5" style={{ fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.2em' }}>LIVE</span>
                  </div>
                </div>
                <button onClick={function() { setShowMobileMenu(false); }} aria-label="Close menu"
                  className="flex items-center justify-center rounded-xl"
                  style={{ width: 44, height: 44, minWidth: 44, background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.4)', userSelect: 'none', WebkitUserSelect: 'none' }}>
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Group 1: Watch & Play */}
              <DrawerSection label="Watch & Play" items={DRAWER_WATCH} />

              {/* Group 2: Create & Stream */}
              <DrawerSection label="Create & Stream" items={DRAWER_CREATE} />

              {/* Group 3: Account */}
              <DrawerSection label="Account" items={DRAWER_ACCOUNT} />

              {/* Group 4: Admin (isAdmin only) */}
              {isAdmin && (
                <div className="px-3 pt-3 pb-2" style={{ borderTop: '1px solid rgba(255,140,0,0.12)' }}>
                  <p className="text-[11px] uppercase font-bold tracking-widest mb-2 px-1 text-orange-400/40"
                    style={{ fontFamily: 'Barlow Condensed, sans-serif' }}>Admin</p>
                  <div className="space-y-0.5">
                    {DRAWER_ADMIN.map(function(item) {
                      var Icon = item.icon;
                      return (
                        <Link key={item.name} to={item.href} onClick={function() { setShowMobileMenu(false); }}>
                          <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl"
                            style={{ background: 'rgba(255,140,0,0.04)', borderLeft: '2px solid rgba(255,140,0,0.15)', userSelect: 'none', WebkitUserSelect: 'none' }}>
                            <Icon className="w-4 h-4 shrink-0 text-orange-400/70" />
                            <span className="text-sm font-bold text-orange-400/60" style={{ fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.04em' }}>{item.name}</span>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Drawer footer */}
              <div className="px-4 py-3 text-center" style={{ borderTop: '1px solid rgba(255,184,0,0.1)', background: 'rgba(255,184,0,0.04)', marginTop: 'auto' }}>
                <span className="text-[10px]" style={{ color: 'rgba(255,184,0,0.5)', fontFamily: 'Space Mono, monospace', letterSpacing: '0.08em' }}>Creator · 90% · Always</span>
              </div>
              {/* Bottom padding for safe area */}
              <div className="h-20" />
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Main — with slide-in route transitions */}
      <main className={isFullscreen ? '' : 'pb-main-mobile md:pb-10'}>
        <ErrorBoundary resetKey={location.key}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={location.key}
              initial={{ opacity: 0, x: 40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -40 }}
              transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </ErrorBoundary>
      </main>

      {/* Brand chyron */}
      <BrandChyron />

      {/* Global multilingual chat widget — lazy chunk */}
      <Suspense fallback={null}>
        <GlobalChatWidget />
      </Suspense>

      {/* SwanyBot — Voice AI Guide — lazy chunk */}
      <Suspense fallback={null}>
        <SwanyBotWidget pageName={currentPageName} />
      </Suspense>

      {/* ── MOBILE BOTTOM NAV (5 tabs) ── */}
      {!isFullscreen && (
        <div className={'md:hidden fixed z-40' + (STORE ? ' sw-tabbar' : ' bottom-0 left-0 right-0')}
          style={STORE ? {
            /* Store app: rounded bar floating 12px in from each side and exactly
               8px above the bottom edge. The 8px is not added to the safe area;
               whatever safe area is left after it is padding inside the bar. */
            bottom: 8, left: 'calc(12px + env(safe-area-inset-left, 0px))', right: 'calc(12px + env(safe-area-inset-right, 0px))',
            background: 'rgba(25,28,49,0.96)',
            backdropFilter: 'blur(14px)',
            border: '1px solid rgba(255,184,0,0.18)',
            borderRadius: 24,
            boxShadow: '0 10px 30px rgba(3,3,10,0.55)',
            paddingBottom: 'max(0px, calc(env(safe-area-inset-bottom, 0px) - 8px))',
          } : {
            background: 'rgba(25,28,49,0.96)',
            backdropFilter: 'blur(14px)',
            borderTop: '1px solid rgba(255,184,0,0.15)',
            boxShadow: '0 -10px 30px rgba(3,3,10,0.5)',
            paddingBottom: 'env(safe-area-inset-bottom, 16px)',
            paddingLeft: 'env(safe-area-inset-left, 0px)',
            paddingRight: 'env(safe-area-inset-right, 0px)',
          }}>
          <nav aria-label="Main" className="flex items-end justify-around px-3 pt-3" style={{ height: 68 }}>
            {BOTTOM_NAV.map(function(item) {
              var Icon = item.icon;
              var active = item.isCenter ? isActive(item.href) : isTabActive(item);

              function handleTabPress(e) {
                e.preventDefault();
                if (active && !item.isCenter) {
                  // Tap active tab → scroll to top
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                  // Store app: also go back to the tab's first screen and forget its history
                  if (STORE) {
                    delete tabMemory.current[item.name];
                    var root = item.href.split('?')[0];
                    if (location.pathname !== root) navigate(item.href);
                  }
                } else {
                  // Save scroll of current page, then navigate to tab's remembered path
                  scrollPositions.current[location.pathname] = window.scrollY;
                  var dest = item.isCenter
                    ? item.href
                    : (tabMemory.current[item.name] || item.href);
                  navigate(dest);
                }
              }

              if (item.isCenter) {
                return (
                  <Link key={item.name} to={item.href} aria-label={item.name} className="flex flex-col items-center" style={{ marginTop: -8 }} onClick={handleTabPress}>
                    <motion.div
                      whileTap={{ scale: 0.92 }}
                      className="flex items-center justify-center shadow-lg"
                      style={{
                        width: 56, height: 56, borderRadius: '50%',
                        background: 'linear-gradient(135deg, #B37F00, #FFB800)',
                        boxShadow: '0 4px 20px rgba(255,184,0,0.4)',
                      }}>
                      <Icon className="w-6 h-6 text-black" />
                    </motion.div>
                    <span className="text-[11px] font-black mt-1 uppercase"
                      style={{ fontFamily: 'Barlow Condensed, sans-serif', color: '#FFB800', letterSpacing: '0.1em' }}>
                      {item.name}
                    </span>
                  </Link>
                );
              }

              return (
                <Link key={item.name} to={item.href}
                  onClick={handleTabPress} aria-label={item.name} aria-current={active ? 'page' : undefined}
                  className="flex flex-col items-center gap-1 px-3 pb-1 transition-all active:scale-90"
                  style={{ color: active ? '#FFB800' : 'rgba(255,255,255,0.3)', userSelect: 'none', WebkitUserSelect: 'none', borderTop: active ? '2px solid #FFB800' : '2px solid transparent', paddingTop: 6, transition: 'all .15s', filter: active ? 'drop-shadow(0 0 7px rgba(255,184,0,0.55))' : 'none' }}>
                  <Icon className="w-5 h-5" />
                  <span className="text-[10px] uppercase font-bold"
                    style={{ fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.06em' }}>{item.name}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      )}

      {/* Desktop footer */}
      <footer className="hidden md:block py-3 px-6 text-[10px]"
        style={{ background: 'rgba(25,28,49,0.9)', borderTop: '1px solid rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.32)' }}>
        <div className="max-w-7xl mx-auto flex items-center justify-between flex-wrap gap-2">
          <span style={{ fontFamily: 'Share Tech Mono, monospace' }}>© {new Date().getFullYear()} SeeWhy LIVE</span>
          <div className="flex items-center gap-4">
            <Link to={createPageUrl('TermsOfService')} className="hover:text-white/50 transition-colors">Terms</Link>
            <Link to={createPageUrl('PrivacyPolicy')} className="hover:text-white/50 transition-colors">Privacy</Link>
            <Link to={createPageUrl('BetaStatus')} className="hover:text-white/50 transition-colors">Status</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}