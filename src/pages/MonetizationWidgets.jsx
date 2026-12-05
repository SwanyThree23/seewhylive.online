import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Target, Bell, Gavel, Zap, Info } from 'lucide-react';
import StreamerGoalsWidget from '../components/monetization/StreamerGoalsWidget';
import SoundAlertsManager from '../components/monetization/SoundAlertsManager';
import LiveAuctionWidget from '../components/monetization/LiveAuctionWidget';
import SubscriptionTiers from '../components/monetization/SubscriptionTiers';
import AnimatedGiftShop from '../components/monetization/AnimatedGiftShop';
import TipAlert from '../components/monetization/TipAlert';
import TippingModal from '../components/monetization/TippingModal';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import ContentRecommendations from '../components/social/ContentRecommendations';
import MonetizationDashboard from '../components/monetization/MonetizationDashboard';
import VirtualGoodsStore from '../components/monetization/VirtualGoodsStore';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import AlertConfig from '../components/live/AlertConfig';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import ShopDashboard from '../components/merch/ShopDashboard';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import CreatorBridge from '../components/social/CreatorBridge';
import StreamGoals from '../components/live/StreamGoals';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import HostAlertCenter from '../components/live/HostAlertCenter';
import ViewerCount from '../components/live/ViewerCount';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import CollaborationMatcher from '../components/social/CollaborationMatcher';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var BG = '#080B18';
var GOLD = '#D4AF37';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };

var TABS = [
  { id: 'goals', label: 'Goals', icon: Target, color: GOLD },
  { id: 'alerts', label: 'Sound Alerts', icon: Bell, color: '#6DBF7E' },
  { id: 'auctions', label: 'Auctions', icon: Gavel, color: '#7B5DA6' },
];

export default function MonetizationWidgets() {
  var [activeTab, setActiveTab] = useState('goals');
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, null);

  var userQuery = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });
  var user = userQuery.data || null;

  var userCommunityQ = useQuery({
    queryKey: ['userCommunity', (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!(user && user.id),
  });
  var userCommunity = userCommunityQ.data || null;
  var userCommunityId = (userCommunity && userCommunity.id) || null;

  var myRoomsQ = useQuery({
    queryKey: ['my-live-rooms', (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.streams ? d.streams : []); });
    },
    enabled: !!user,
  });
  var myRooms = myRoomsQ.data || [];

  var activeRoom = myRooms[0];

  return (
    <div className="min-h-screen pb-10 text-white" style={{ background: BG }}>
      {/* Header */}
      <div className="sticky top-0 z-20 px-4 py-4 md:px-8 flex items-center gap-3 border-b"
        style={{ borderColor: 'rgba(212,175,55,0.12)', background: 'rgba(8,11,24,0.97)', backdropFilter: 'blur(12px)' }}>
        <Zap className="w-5 h-5" style={{ color: GOLD }} />
        <div>
          <h1 className="text-xl font-black text-white leading-none" style={T}>Monetization Widgets</h1>
          <p className="text-[11px] mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>Streamer Goals, Sound Alerts &amp; Live Auctions</p>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 md:px-6 pt-6 space-y-4">
        {/* Info notice */}
        <div className="flex items-start gap-3 p-4 rounded-xl"
          style={{ background: 'rgba(74,138,122,0.05)', border: '1px solid rgba(74,138,122,0.2)' }}>
          <Info className="w-4 h-4 mt-0.5 shrink-0" style={{ color: '#4A8A7A' }} />
          <div>
            <p className="text-sm font-black" style={{ fontFamily: 'Barlow Condensed, sans-serif', color: '#4A8A7A' }}>Monetization Widgets</p>
            <p className="text-xs mt-0.5" style={{ color: 'rgba(255,255,255,0.45)' }}>
              Goals update in real-time, sound alerts fire during streams, and auctions var viewers bid during live sessions.
              {activeRoom ? (
                <span> Using room: <strong className="text-white">{activeRoom.title}</strong></span>
              ) : (
                <span> <Link to={createPageUrl('CreateRoom')} className="underline" style={{ color: '#4A8A7A' }}>Start a live room</Link> to enable auction bidding.</span>
              )}
            </p>
          </div>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-3 gap-3">
          {TABS.map(function(s, i) { return (
            <motion.div key={s.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.1 }}>
              <button onClick={function() { setActiveTab(s.id); }}
                className="w-full flex items-center gap-3 p-4 rounded-2xl transition-all"
                style={{ background: activeTab === s.id ? (s.color + '10') : 'rgba(8,11,24,0.9)', border: '1px solid ' + (activeTab === s.id ? s.color + '30' : 'rgba(212,175,55,0.08)'), cursor: 'pointer' }}>
                <s.icon className="w-5 h-5 shrink-0" style={{ color: s.color }} />
                <p className="text-xs font-black" style={{ fontFamily: 'Barlow Condensed, sans-serif', color: activeTab === s.id ? s.color : 'rgba(255,255,255,0.5)' }}>{s.label}</p>
              </button>
            </motion.div>
          ); })}
        </div>

        {/* Tab bar */}
        <div className="flex border-b" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
          {TABS.map(function(t) { return (
            <button key={t.id} onClick={function() { setActiveTab(t.id); }}
              className="px-4 py-2.5 text-[10px] font-black uppercase border-b-2 transition-all"
              style={{ fontFamily: 'Barlow Condensed, sans-serif', color: activeTab === t.id ? t.color : 'rgba(255,255,255,0.35)', borderBottomColor: activeTab === t.id ? t.color : 'transparent', background: 'transparent' }}>
              {t.label}
            </button>
          ); })}
        </div>

        {/* Goals */}
        {activeTab === 'goals' && (
          <div className="rounded-2xl overflow-hidden" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.08)' }}>
            <div className="px-5 py-4 border-b" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
              <p className="font-black text-sm" style={{ fontFamily: 'Barlow Condensed, sans-serif', color: GOLD }}>Streamer Goals — Real-Time</p>
              <p className="text-[11px] mt-0.5" style={{ color: 'rgba(255,255,255,0.35)' }}>Goals update live and celebrate when reached with confetti</p>
            </div>
            <div className="p-5">
              <StreamerGoalsWidget creatorId={(user && user.id)} roomId={(activeRoom && activeRoom.id)} isCreator={true} />
            </div>
          </div>
        )}

        {/* Sound Alerts */}
        {activeTab === 'alerts' && (
          <div className="rounded-2xl overflow-hidden" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(109,191,126,0.1)' }}>
            <div className="px-5 py-4 border-b" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
              <p className="font-black text-sm" style={{ fontFamily: 'Barlow Condensed, sans-serif', color: '#6DBF7E' }}>Sound Alert Configuration</p>
              <p className="text-[11px] mt-0.5" style={{ color: 'rgba(255,255,255,0.35)' }}>Alerts trigger automatically when donation thresholds are met</p>
            </div>
            <div className="p-5">
              <SoundAlertsManager creatorId={(user && user.id)} />
            </div>
          </div>
        )}

        {/* Auctions */}
        {activeTab === 'auctions' && (
          <div className="rounded-2xl overflow-hidden" style={{ background: 'rgba(13,6,24,0.9)', border: '1px solid rgba(123,93,166,0.1)' }}>
            <div className="px-5 py-4 border-b" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
              <p className="font-black text-sm" style={{ fontFamily: 'Barlow Condensed, sans-serif', color: '#7B5DA6' }}>Live Auctions</p>
              <p className="text-[11px] mt-0.5" style={{ color: 'rgba(255,255,255,0.35)' }}>Start real-time auctions — viewers bid live during your stream</p>
            </div>
            <div className="p-5">
              <LiveAuctionWidget creatorId={(user && user.id)} roomId={(activeRoom && activeRoom.id)} isCreator={true} currentUser={user} />
            </div>
          </div>
        )}

        {(user && user.id) && (
          <div className="mt-4">
            <SubscriptionTiers creatorId={user.id} currentUserId={user.id} />
          </div>
        )}
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <AnimatedGiftShop recipientId={(user && user.id)} roomId={(activeRoom && activeRoom.id) || null} onClose={function() {}} />
          <TipAlert roomId={(activeRoom && activeRoom.id) || null} recipientId={(user && user.id)} />
          <TippingModal isOpen={false} onClose={function() {}} recipient={null} roomId={(activeRoom && activeRoom.id) || null} communityId={null} />
        </div>
      </div>

      <div style={{ display:'flex', flexDirection:'column', gap:12, padding:'0 16px 24px' }}>
        <OnlineUsersGrid compact maxVisible={10} />
        <ContentRecommendations />
        <MonetizationDashboard roomId={(activeRoom && activeRoom.id) || null} />
        <VirtualGoodsStore userId={(user && user.id)} />
      </div>
      <SwanAIRecommendations roomId={(activeRoom && activeRoom.id) || null} currentLayout="monetize" viewerCount={0} />
      <MilestoneAlerts userId={(user && user.id)} roomId={(activeRoom && activeRoom.id) || null} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(user && user.id) && <ShopDashboard creatorId={user.id} />}
      <SwanyBotWidget />
      <CollaborationMatcher />
      <ContentRecommendations />
      <CreatorBridge user={user || null} />
      <StreamGoals isHost={true} currentTips={goalMetrics.tipTotal} currentSubs={goalMetrics.subCount} currentViewers={0} />
      <StreamerMonetizationCenter />
      <NotificationBell />
      <RewardShop creatorId={(user && user.id) || null} roomId={(activeRoom && activeRoom.id) || null} currentUser={user || null} />
      <HostAlertCenter />
      <ViewerCount count={0} peakViewers={0} />
      {/* Creator Studios */}
      <div style={{ margin: '0 0 16px', padding: 16, borderRadius: 16, border: '1px solid rgba(123,45,139,0.22)', background: 'rgba(13,6,24,0.5)' }}>
        <p style={{ fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(176,102,204,0.7)', marginBottom: 12 }}>Creator Studios</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 10 }}>
          {[
            { emoji: '🎬', label: 'Micro Drama', sub: 'Episode creator', href: 'EpisodeCreatorStudio', color: '#7B2D8B' },
            { emoji: '🎵', label: 'AI Music', sub: 'Beat & vocal studio', href: 'AIMusic', color: '#00A8E8' },
            { emoji: '🎙️', label: 'Podcast Studio', sub: 'AI-assisted pods', href: 'PodcastStudio', color: '#B066CC' },
          ].map(function(s) {
            return (
              <Link key={s.href} to={createPageUrl(s.href)} style={{ textDecoration: 'none' }}>
                <div style={{ borderRadius: 12, padding: '10px 12px', border: '1px solid rgba(123,45,139,0.18)', background: 'rgba(255,255,255,0.03)', cursor: 'pointer' }}>
                  <div style={{ fontSize: 20, marginBottom: 4 }}>{s.emoji}</div>
                  <div style={{ fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', color: s.color, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{s.label}</div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif', marginTop: 2 }}>{s.sub}</div>
                </div>
              </Link>
            );
          })}
        </div>
        <Link to={createPageUrl('EpisodeCreatorStudio')} style={{ textDecoration: 'none' }}>
          <div style={{ borderRadius: 12, padding: '8px 12px', textAlign: 'center', fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', textTransform: 'uppercase', letterSpacing: '0.08em', background: 'rgba(123,45,139,0.1)', border: '1px solid rgba(123,45,139,0.3)', color: '#B066CC', cursor: 'pointer' }}>
            🎬 Launch Episode Creator Studio →
          </div>
        </Link>
      </div>
      <BackgroundCustomizer />
    </div>
  );
}
