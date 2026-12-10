import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';

import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import AlertConfig from '../components/live/AlertConfig';
import ShopDashboard from '../components/merch/ShopDashboard';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import StreamGoals from '../components/live/StreamGoals';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import HostAlertCenter from '../components/live/HostAlertCenter';
import ViewerCount from '../components/live/ViewerCount';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import ContentRecommendations from '../components/social/ContentRecommendations';
import CreatorBridge from '../components/social/CreatorBridge';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import StreamEventBus from '../components/live/StreamEventBus';
import {
  Link2, Zap, Camera, Radio, Globe, Users, Heart,
  Copy, Check, RefreshCw,
  Monitor, Rss
} from 'lucide-react';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var BG    = '#0E0C09';
var GOLD  = '#C9A84C';
var BURG  = '#800020';
var AMBER = '#D4854A';
var TEXT  = '#F0E8D4';
var MUTED = '#8A7A62';
var FF    = 'Barlow Condensed, sans-serif';

function Card({ children, style }) {
  return (
    <div style={Object.assign({
      borderRadius: 16,
      background: 'rgba(255,255,255,0.03)',
      border: '1px solid rgba(201,168,76,0.12)',
      padding: 20,
    }, style)}>
      {children}
    </div>
  );
}

function Toggle({ value, onChange }) {
  return (
    <button
      onClick={function() { onChange(!value); }}
      style={{
        position: 'relative', width: 40, height: 22, borderRadius: 11,
        background: value ? GOLD : 'rgba(255,255,255,0.12)',
        border: 'none', cursor: 'pointer', flexShrink: 0, transition: 'background 0.2s',
      }}
    >
      <div style={{
        position: 'absolute', top: 3, left: value ? 20 : 3,
        width: 16, height: 16, borderRadius: 8,
        background: '#fff', transition: 'left 0.2s',
        boxShadow: '0 1px 4px rgba(0,0,0,0.4)',
      }} />
    </button>
  );
}

function CopyButton({ value }) {
  var [copied, setCopied] = useState(false);
  function copy() {
    navigator.clipboard.writeText(value).catch(function() {});
    setCopied(true);
    setTimeout(function() { setCopied(false); }, 2000);
  }
  return (
    <button onClick={copy}
      style={{
        display: 'flex', alignItems: 'center', gap: 4,
        padding: '4px 10px', borderRadius: 6,
        background: copied ? 'rgba(109,191,126,0.15)' : 'rgba(201,168,76,0.1)',
        border: '1px solid ' + (copied ? 'rgba(109,191,126,0.3)' : 'rgba(201,168,76,0.25)'),
        color: copied ? '#6DBF7E' : GOLD, fontSize: 11, fontWeight: 900,
        cursor: 'pointer', fontFamily: FF,
      }}>
      {copied ? <Check size={11} /> : <Copy size={11} />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

function PlatformBadge({ name, icon, connected, color, onToggle }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px',
      borderRadius: 12, border: '1px solid ' + (connected ? color + '40' : 'rgba(255,255,255,0.08)'),
      background: connected ? color + '0d' : 'rgba(255,255,255,0.02)',
      transition: 'all 0.2s',
    }}>
      <span style={{ fontSize: 22, lineHeight: 1 }}>{icon}</span>
      <div style={{ flex: 1 }}>
        <p style={{ fontFamily: FF, fontSize: 13, fontWeight: 800, color: connected ? TEXT : 'rgba(255,255,255,0.5)', margin: 0 }}>{name}</p>
        <p style={{ fontFamily: FF, fontSize: 10, color: connected ? color : MUTED, margin: 0 }}>{connected ? '● Connected' : '○ Not connected'}</p>
      </div>
      <Toggle value={connected} onChange={onToggle} />
    </div>
  );
}

export default function MultiPlatformIntegration() {
  var { user } = useAuth();
  var { data: activeRoom } = useQuery({
    queryKey: ['activeRoom', (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!(user && user.id),
    refetchInterval: 30000,
  });
  var activeRoomId = (activeRoom && activeRoom.id) || null;
  var roomId = activeRoomId;
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, activeRoomId);

  var [webhookUrl, setWebhookUrl] = useState('');
  var [webhookSecret, setWebhookSecret] = useState('');
  var [webhookEvents, setWebhookEvents] = useState({
    stream_start: true, stream_end: true, new_follower: true,
    tip_received: true, chat_message: false, viewer_milestone: true,
  });
  var [webhookTestLoading, setWebhookTestLoading] = useState(false);
  var [webhookTestResult, setWebhookTestResult] = useState(null);

  var [platforms, setPlatforms] = useState({
    fanbase: false, youtube: false, tiktok: false,
    instagram: false, twitch: false, x: false,
  });

  var [rtmpDestinations, setRtmpDestinations] = useState([
    { id: 'd1', name: 'YouTube Live', url: '', key: '', enabled: false },
    { id: 'd2', name: 'Twitch',       url: 'rtmp://live.twitch.tv/live/', key: '', enabled: false },
    { id: 'd3', name: 'Facebook Live',url: 'rtmps://live-api-s.facebook.com:443/rtmp/', key: '', enabled: false },
  ]);
  var [addingDest, setAddingDest] = useState(false);
  var [newDest, setNewDest] = useState({ name: '', url: '', key: '' });

  var [vcamEnabled, setVcamEnabled] = useState(false);
  var [vcamLayout, setVcamLayout] = useState('solo');
  var [vcamBackground, setVcamBackground] = useState('blur');
  var [vcamBranding, setVcamBranding] = useState(true);

  var [engagements, setEngagements] = useState({
    autoGreet: true, followerAlerts: true, tipAlerts: true,
    milestoneAlerts: true, pollSync: true, shoutouts: false,
  });

  var [scheduledPost, setScheduledPost] = useState('');
  var [postPlatforms, setPostPlatforms] = useState({ x: false, facebook: false, instagram: false, tiktok: false, snapchat: false, whatsapp: false, telegram: false });
  var [postLoading, setPostLoading] = useState(false);
  var [postSent, setPostSent] = useState(false);
  var [embedCopied, setEmbedCopied] = useState(false);
  var [watchLinkCopied, setWatchLinkCopied] = useState(false);

  var apiKey = user ? ('sw_' + ((user.id && user.id.slice(0, 8)) || 'demo') + '_live_key') : 'sw_demo_live_key';
  var webhookEndpoint = 'https://api.seewhylive.online/webhooks/' + ((user && user.id) || 'demo');

  function toggleEvent(key) {
    setWebhookEvents(function(prev) {
      var updated = Object.assign({}, prev);
      updated[key] = !prev[key];
      return updated;
    });
  }

  function togglePlatform(key) {
    setPlatforms(function(prev) {
      var updated = Object.assign({}, prev);
      updated[key] = !prev[key];
      return updated;
    });
  }

  function updateDest(id, field, val) {
    setRtmpDestinations(function(prev) {
      return prev.map(function(d) {
        if (d.id !== id) return d;
        var updated = Object.assign({}, d);
        updated[field] = val;
        return updated;
      });
    });
  }

  function addDestination() {
    if (!newDest.name.trim()) return;
    setRtmpDestinations(function(prev) {
      return prev.concat([{ id: 'd' + Date.now(), name: newDest.name, url: newDest.url, key: newDest.key, enabled: false }]);
    });
    setNewDest({ name: '', url: '', key: '' });
    setAddingDest(false);
  }

  async function testWebhook() {
    if (!webhookUrl) { setWebhookTestResult({ ok: false, msg: 'Enter a webhook URL first.' }); return; }
    setWebhookTestLoading(true);
    setWebhookTestResult(null);
    try {
      var payload = {
        event: 'test', creator_id: (user && user.id), timestamp: Date.now(),
        data: { stream_title: 'Test Stream', viewer_count: 42 },
      };
      var resp = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-SeeWhy-Secret': webhookSecret },
        body: JSON.stringify(payload),
      });
      setWebhookTestResult({ ok: resp.ok, msg: resp.ok ? ('Success — ' + resp.status) : ('HTTP ' + resp.status) });
    } catch (e) {
      setWebhookTestResult({ ok: false, msg: (e && e.message) || 'Request failed (CORS or network)' });
    } finally {
      setWebhookTestLoading(false);
    }
  }

  var SOCIAL_PLATFORMS = [
    { key: 'x',        label: 'X / Twitter', emoji: '🐦', shareUrl: function(u, t) { return 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(t) + '&url=' + encodeURIComponent(u); }, popup: true },
    { key: 'facebook', label: 'Facebook',    emoji: '👥', shareUrl: function(u, t) { return 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(u) + '&quote=' + encodeURIComponent(t); }, popup: true },
    { key: 'whatsapp', label: 'WhatsApp',    emoji: '💬', shareUrl: function(u, t) { return 'https://wa.me/?text=' + encodeURIComponent(t + ' ' + u); }, popup: true },
    { key: 'telegram', label: 'Telegram',    emoji: '✈️', shareUrl: function(u, t) { return 'https://t.me/share/url?url=' + encodeURIComponent(u) + '&text=' + encodeURIComponent(t); }, popup: true },
    { key: 'snapchat', label: 'Snapchat',    emoji: '👻', shareUrl: function(u) { return 'https://www.snapchat.com/scan?attachmentUrl=' + encodeURIComponent(u); }, popup: true },
    { key: 'instagram', label: 'Instagram',  emoji: '📸', shareUrl: null, copyOnly: true, hint: 'Copy link → paste in Story or Bio' },
    { key: 'tiktok',   label: 'TikTok',     emoji: '🎵', shareUrl: null, copyOnly: true, hint: 'Copy link → paste in TikTok bio or DM' },
  ];

  var watchUrl = roomId
    ? window.location.origin + '/watch?id=' + roomId
    : window.location.origin;

  var iframeCode = roomId
    ? '<iframe src="' + window.location.origin + '/watch?id=' + roomId + '&embed=1" width="640" height="360" allow="camera; microphone; autoplay" allowfullscreen style="border:none;border-radius:12px"></iframe>'
    : '';

  async function schedulePost() {
    if (!scheduledPost.trim()) return;
    setPostLoading(true);
    var chosen = Object.entries(postPlatforms).filter(function(e) { return e[1]; }).map(function(e) { return e[0]; });
    if (!chosen.length) { setPostLoading(false); return; }
    var postText = scheduledPost + ' — Watch live 🔴 ' + watchUrl + ' #SeeWhyLIVE';
    chosen.forEach(function(key) {
      var p = SOCIAL_PLATFORMS.find(function(sp) { return sp.key === key; });
      if (!p) return;
      if (p.copyOnly || !p.shareUrl) {
        navigator.clipboard.writeText(postText).catch(function() {});
      } else {
        window.open(p.shareUrl(watchUrl, scheduledPost + ' — Watch live 🔴'), '_blank', 'width=620,height=400,noopener,noreferrer');
      }
    });
    setPostSent(true);
    setPostLoading(false);
    setTimeout(function() { setPostSent(false); setScheduledPost(''); }, 3000);
  }

  var platformList = [
    { key: 'fanbase',   name: 'Fanbase.com',  icon: '🌟', color: '#FF5A00' },
    { key: 'youtube',   name: 'YouTube',      icon: '▶️',  color: '#FF0000' },
    { key: 'tiktok',    name: 'TikTok',       icon: '🎵',  color: '#F0E8D4' },
    { key: 'instagram', name: 'Instagram',    icon: '📸',  color: AMBER },
    { key: 'twitch',    name: 'Twitch',       icon: '🎮',  color: BURG },
    { key: 'x',        name: 'X (Twitter)',  icon: '✖',  color: MUTED },
  ];

  var eventList = [
    { key: 'stream_start',      label: '🔴 Stream Start' },
    { key: 'stream_end',        label: '⬛ Stream End' },
    { key: 'new_follower',      label: '❤️ New Follower' },
    { key: 'tip_received',      label: '💰 Tip Received' },
    { key: 'chat_message',      label: '💬 Chat Message' },
    { key: 'viewer_milestone',  label: '🎯 Viewer Milestone' },
  ];

  var layoutList = [
    { id: 'solo',      label: '📺 Solo Host' },
    { id: 'panel',     label: '👥 20-Person Panel' },
    { id: 'watchparty',label: '🎬 Watch Party' },
    { id: 'split',     label: '⚡ PK Battle' },
  ];

  var bgList = [
    { id: 'blur',    label: '🔵 Blur' },
    { id: 'virtual', label: '🌄 Virtual BG' },
    { id: 'dark',    label: '⬛ Dark Studio' },
    { id: 'none',    label: 'None' },
  ];

  var engagementList = [
    { key: 'autoGreet',       label: '👋 Auto-greet new viewers',       desc: 'Welcome message on first visit' },
    { key: 'followerAlerts',  label: '❤️ Follower alerts',              desc: 'On-screen notification + sound' },
    { key: 'tipAlerts',       label: '💰 Tip & gift alerts',            desc: 'Animated overlay for every tip' },
    { key: 'milestoneAlerts', label: '🎯 Viewer milestones',            desc: '10, 50, 100, 500... celebrations' },
    { key: 'pollSync',        label: '📊 Sync polls across platforms',  desc: 'Aggregate votes from all sources' },
    { key: 'shoutouts',       label: '📢 Auto-shoutouts',               desc: 'Auto-read top gifters in chat' },
  ];

  var toolList = [
    { icon: '📅', title: 'Stream Scheduler',   desc: 'Schedule streams across platforms', href: '/Greenroom' },
    { icon: '✂️',  title: 'Clip Generator',     desc: 'AI highlight clips from your stream', href: '/clips' },
    { icon: '📊', title: 'Analytics Dashboard', desc: 'Cross-platform viewer analytics', href: '/Dashboard' },
    { icon: '💌', title: 'Newsletter Hub',      desc: 'Send to your fanbase directly', href: '/newsletter' },
    { icon: '🎁', title: 'Loyalty Hub',         desc: 'Rewards for your top fans', href: '/LoyaltyHub' },
    { icon: '🎙', title: 'Broadcast Studio',    desc: '20-person panel + watch party', href: '/BroadcastStudio' },
  ];

  var quickShareList = [
    { label: '👥 Facebook', url: function() { return 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(watchUrl); } },
    { label: '🐦 X',        url: function() { return 'https://twitter.com/intent/tweet?text=' + encodeURIComponent("🔴 I'm LIVE on SeeWhy LIVE! Join me →") + '&url=' + encodeURIComponent(watchUrl); } },
    { label: '💬 WhatsApp', url: function() { return 'https://wa.me/?text=' + encodeURIComponent("🔴 I'm LIVE on SeeWhy LIVE! Watch → " + watchUrl); } },
    { label: '✈️ Telegram', url: function() { return 'https://t.me/share/url?url=' + encodeURIComponent(watchUrl) + '&text=' + encodeURIComponent("🔴 I'm LIVE on SeeWhy LIVE!"); } },
  ];

  return (
    <div style={{ minHeight: '100vh', background: BG, color: TEXT, paddingBottom: 60 }}>

      {/* Header */}
      <div style={{
        padding: '20px 24px 16px', borderBottom: '1px solid rgba(201,168,76,0.12)',
        background: 'rgba(14,12,9,0.97)', position: 'sticky', top: 0, zIndex: 20,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{
            width: 40, height: 40, borderRadius: 10, flexShrink: 0,
            background: 'linear-gradient(135deg, ' + BURG + ', ' + AMBER + ')',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Globe size={18} color="#fff" />
          </div>
          <div>
            <h1 style={{ fontFamily: FF, fontSize: 22, fontWeight: 900, margin: 0, color: TEXT }}>Multi-Platform Integration</h1>
            <p style={{ fontFamily: FF, fontSize: 11, color: MUTED, margin: 0 }}>Webhooks · RTMP · Virtual Camera · Audience Sync</p>
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 900, margin: '0 auto', padding: '24px 16px', display: 'flex', flexDirection: 'column', gap: 24 }}>

        {/* ── PLATFORM CONNECTIONS ── */}
        <Card>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <Link2 size={15} color={GOLD} />
            <span style={{ fontFamily: FF, fontSize: 14, fontWeight: 900, color: GOLD, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Platform Connections</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 10 }}>
            {platformList.map(function(p) {
              return (
                <PlatformBadge key={p.key} name={p.name} icon={p.icon} color={p.color} connected={platforms[p.key]} onToggle={function() { togglePlatform(p.key); }} />
              );
            })}
          </div>
          {platforms.fanbase && (
            <div style={{ marginTop: 14, padding: '10px 14px', borderRadius: 10, background: 'rgba(212,133,74,0.06)', border: '1px solid rgba(212,133,74,0.2)' }}>
              <p style={{ fontFamily: FF, fontSize: 11, color: '#D4854A', margin: 0 }}>
                <strong>Fanbase.com connected.</strong> Fan counts, tips, and Super Chats will sync automatically. Go live on both platforms simultaneously using the RTMP destinations below.
              </p>
            </div>
          )}
        </Card>

        {/* ── WEBHOOK CONFIG ── */}
        <Card>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <Zap size={15} color={AMBER} />
            <span style={{ fontFamily: FF, fontSize: 14, fontWeight: 900, color: AMBER, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Webhooks</span>
          </div>
          <p style={{ fontFamily: FF, fontSize: 11, color: MUTED, marginBottom: 16 }}>Send real-time events to your server or Zapier/Make automations.</p>

          <div style={{ marginBottom: 12 }}>
            <label style={{ fontFamily: FF, display: 'block', fontSize: 10, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 6 }}>Your Incoming Webhook Endpoint</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
              <code style={{ flex: 1, fontSize: 11, color: GOLD, wordBreak: 'break-all', fontFamily: 'monospace' }}>{webhookEndpoint}</code>
              <CopyButton value={webhookEndpoint} />
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={{ fontFamily: FF, display: 'block', fontSize: 10, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 6 }}>API Key</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
              <code style={{ flex: 1, fontSize: 11, color: GOLD, fontFamily: 'monospace' }}>{apiKey}</code>
              <CopyButton value={apiKey} />
            </div>
          </div>

          <div style={{ marginBottom: 12 }}>
            <label style={{ fontFamily: FF, display: 'block', fontSize: 10, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 6 }}>Outgoing Webhook URL (your server)</label>
            <input
              value={webhookUrl}
              onChange={function(e) { setWebhookUrl(e.target.value); }}
              placeholder="https://your-server.com/seewhy-webhook"
              style={{ width: '100%', height: 36, padding: '0 12px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#fff', fontSize: 12, outline: 'none', boxSizing: 'border-box', fontFamily: FF }}
            />
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={{ fontFamily: FF, display: 'block', fontSize: 10, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 6 }}>Webhook Secret (optional)</label>
            <input
              value={webhookSecret}
              onChange={function(e) { setWebhookSecret(e.target.value); }}
              placeholder="your_secret_token"
              type="password"
              style={{ width: '100%', height: 36, padding: '0 12px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#fff', fontSize: 12, outline: 'none', boxSizing: 'border-box', fontFamily: FF }}
            />
          </div>

          <div style={{ marginBottom: 16 }}>
            <p style={{ fontFamily: FF, fontSize: 10, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 10 }}>Events to send</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8 }}>
              {eventList.map(function(ev) {
                return (
                  <div key={ev.key} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Toggle value={webhookEvents[ev.key]} onChange={function() { toggleEvent(ev.key); }} />
                    <span style={{ fontFamily: FF, fontSize: 11, color: webhookEvents[ev.key] ? TEXT : MUTED }}>{ev.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              onClick={testWebhook}
              disabled={webhookTestLoading}
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '8px 16px', borderRadius: 8,
                background: webhookTestLoading ? 'rgba(212,133,74,0.1)' : 'rgba(212,133,74,0.18)',
                border: '1px solid rgba(212,133,74,0.35)',
                color: AMBER, fontSize: 12, fontWeight: 900, cursor: webhookTestLoading ? 'not-allowed' : 'pointer', fontFamily: FF,
              }}>
              {webhookTestLoading ? <RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> : <Zap size={12} />}
              {webhookTestLoading ? 'Sending…' : 'Test Webhook'}
            </button>
            {webhookTestResult && (
              <span style={{ fontFamily: FF, fontSize: 11, color: (webhookTestResult && webhookTestResult.ok) ? '#6DBF7E' : '#C0392B', fontWeight: 700 }}>
                {(webhookTestResult && webhookTestResult.ok) ? '✓' : '✗'} {webhookTestResult && webhookTestResult.msg}
              </span>
            )}
          </div>
        </Card>

        {/* ── RTMP MULTI-STREAM ── */}
        <Card>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Radio size={15} color={BURG} />
              <span style={{ fontFamily: FF, fontSize: 14, fontWeight: 900, color: '#C0395A', textTransform: 'uppercase', letterSpacing: '0.06em' }}>RTMP Multi-Stream</span>
            </div>
            <button
              onClick={function() { setAddingDest(function(v) { return !v; }); }}
              style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '5px 12px', borderRadius: 8, background: 'rgba(212,175,55,0.1)', border: '1px solid rgba(212,175,55,0.25)', color: GOLD, fontSize: 11, fontWeight: 900, cursor: 'pointer', fontFamily: FF }}>
              + Add Destination
            </button>
          </div>
          <p style={{ fontFamily: FF, fontSize: 11, color: MUTED, marginBottom: 16 }}>Broadcast to multiple platforms simultaneously using RTMP.</p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {rtmpDestinations.map(function(dest) {
              return (
                <div key={dest.id} style={{ padding: '12px 14px', borderRadius: 12, background: 'rgba(255,255,255,0.03)', border: '1px solid ' + (dest.enabled ? 'rgba(201,168,76,0.25)' : 'rgba(255,255,255,0.06)') }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: dest.enabled ? 10 : 0 }}>
                    <Toggle value={dest.enabled} onChange={function(v) { updateDest(dest.id, 'enabled', v); }} />
                    <span style={{ fontFamily: FF, fontSize: 13, fontWeight: 800, color: dest.enabled ? TEXT : MUTED, flex: 1 }}>{dest.name}</span>
                    {dest.enabled && <span style={{ fontFamily: FF, fontSize: 10, color: '#6DBF7E', fontWeight: 900 }}>● ACTIVE</span>}
                  </div>
                  {dest.enabled && (
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input
                        value={dest.url}
                        onChange={function(e) { updateDest(dest.id, 'url', e.target.value); }}
                        placeholder="rtmp://ingest.example.com/live/"
                        style={{ flex: 2, height: 30, padding: '0 10px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, color: '#fff', fontSize: 11, outline: 'none', fontFamily: FF }}
                      />
                      <input
                        value={dest.key}
                        onChange={function(e) { updateDest(dest.id, 'key', e.target.value); }}
                        placeholder="Stream key"
                        type="password"
                        style={{ flex: 1, height: 30, padding: '0 10px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, color: '#fff', fontSize: 11, outline: 'none', fontFamily: FF }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {addingDest && (
            <div style={{ marginTop: 12, padding: 14, borderRadius: 12, background: 'rgba(212,175,55,0.05)', border: '1px solid rgba(212,175,55,0.2)' }}>
              <p style={{ fontFamily: FF, fontSize: 11, fontWeight: 900, color: GOLD, marginBottom: 10 }}>New RTMP Destination</p>
              <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                <input value={newDest.name} onChange={function(e) { setNewDest(function(p) { return Object.assign({}, p, { name: e.target.value }); }); }} placeholder="Platform name" style={{ flex: '1 1 120px', height: 30, padding: '0 10px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 6, color: '#fff', fontSize: 11, outline: 'none', fontFamily: FF }} />
                <input value={newDest.url} onChange={function(e) { setNewDest(function(p) { return Object.assign({}, p, { url: e.target.value }); }); }} placeholder="rtmp://..." style={{ flex: '2 1 200px', height: 30, padding: '0 10px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 6, color: '#fff', fontSize: 11, outline: 'none', fontFamily: FF }} />
                <input value={newDest.key} onChange={function(e) { setNewDest(function(p) { return Object.assign({}, p, { key: e.target.value }); }); }} placeholder="Stream key" type="password" style={{ flex: '1 1 120px', height: 30, padding: '0 10px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 6, color: '#fff', fontSize: 11, outline: 'none', fontFamily: FF }} />
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={addDestination} style={{ padding: '6px 14px', borderRadius: 8, background: 'rgba(201,168,76,0.18)', border: '1px solid rgba(201,168,76,0.35)', color: GOLD, fontSize: 11, fontWeight: 900, cursor: 'pointer', fontFamily: FF }}>Add</button>
                <button onClick={function() { setAddingDest(false); }} style={{ padding: '6px 14px', borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', color: MUTED, fontSize: 11, fontWeight: 900, cursor: 'pointer', fontFamily: FF }}>Cancel</button>
              </div>
            </div>
          )}
        </Card>

        {/* ── VIRTUAL CAMERA ── */}
        <Card>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Camera size={15} color={AMBER} />
              <span style={{ fontFamily: FF, fontSize: 14, fontWeight: 900, color: AMBER, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Virtual Camera</span>
            </div>
            <Toggle value={vcamEnabled} onChange={setVcamEnabled} />
          </div>
          <p style={{ fontFamily: FF, fontSize: 11, color: MUTED, marginBottom: vcamEnabled ? 16 : 0 }}>
            Output your SeeWhy LIVE composite feed as a virtual webcam for OBS, Zoom, Teams, or any app.
          </p>

          {vcamEnabled && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <p style={{ fontFamily: FF, fontSize: 10, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>Output Layout</p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {layoutList.map(function(l) {
                    return (
                      <button key={l.id} onClick={function() { setVcamLayout(l.id); }}
                        style={{ padding: '5px 12px', borderRadius: 8, fontFamily: FF, fontSize: 11, fontWeight: 800, cursor: 'pointer', background: vcamLayout === l.id ? 'rgba(212,133,74,0.2)' : 'rgba(255,255,255,0.05)', border: '1px solid ' + (vcamLayout === l.id ? 'rgba(212,133,74,0.4)' : 'rgba(255,255,255,0.08)'), color: vcamLayout === l.id ? AMBER : MUTED }}>
                        {l.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p style={{ fontFamily: FF, fontSize: 10, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>Background</p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {bgList.map(function(b) {
                    return (
                      <button key={b.id} onClick={function() { setVcamBackground(b.id); }}
                        style={{ padding: '5px 12px', borderRadius: 8, fontFamily: FF, fontSize: 11, fontWeight: 800, cursor: 'pointer', background: vcamBackground === b.id ? 'rgba(212,175,55,0.15)' : 'rgba(255,255,255,0.05)', border: '1px solid ' + (vcamBackground === b.id ? 'rgba(212,175,55,0.35)' : 'rgba(255,255,255,0.08)'), color: vcamBackground === b.id ? GOLD : MUTED }}>
                        {b.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Toggle value={vcamBranding} onChange={setVcamBranding} />
                <span style={{ fontFamily: FF, fontSize: 12, color: vcamBranding ? TEXT : MUTED }}>Overlay SeeWhy LIVE branding on virtual camera output</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 10, background: 'rgba(109,191,126,0.08)', border: '1px solid rgba(109,191,126,0.2)' }}>
                <Monitor size={13} color="#6DBF7E" />
                <span style={{ fontFamily: FF, fontSize: 11, color: '#6DBF7E', fontWeight: 800 }}>Virtual camera active — select "SeeWhy LIVE Camera" in OBS, Zoom, or Teams</span>
              </div>
            </div>
          )}
        </Card>

        {/* ── AUDIENCE ENGAGEMENT ── */}
        <Card>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <Heart size={15} color={BURG} />
            <span style={{ fontFamily: FF, fontSize: 14, fontWeight: 900, color: '#C0395A', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Audience Engagement</span>
          </div>
          <p style={{ fontFamily: FF, fontSize: 11, color: MUTED, marginBottom: 16 }}>Automated tools that keep your community active across all connected platforms.</p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
            {engagementList.map(function(eng) {
              return (
                <div key={eng.key} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, background: engagements[eng.key] ? 'rgba(201,168,76,0.05)' : 'rgba(255,255,255,0.02)', border: '1px solid ' + (engagements[eng.key] ? 'rgba(201,168,76,0.15)' : 'rgba(255,255,255,0.06)') }}>
                  <Toggle value={engagements[eng.key]} onChange={function(v) { setEngagements(function(prev) { var updated = Object.assign({}, prev); updated[eng.key] = v; return updated; }); }} />
                  <div>
                    <p style={{ fontFamily: FF, fontSize: 12, fontWeight: 800, margin: 0, color: engagements[eng.key] ? TEXT : MUTED }}>{eng.label}</p>
                    <p style={{ fontFamily: FF, fontSize: 10, margin: 0, color: MUTED }}>{eng.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        {/* ── CROSS-PLATFORM POST ── */}
        <Card>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <Rss size={15} color={GOLD} />
            <span style={{ fontFamily: FF, fontSize: 14, fontWeight: 900, color: GOLD, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Cross-Platform Post</span>
          </div>
          <p style={{ fontFamily: FF, fontSize: 11, color: MUTED, marginBottom: 14 }}>Compose once — AI optimizes and posts to all connected platforms.</p>

          <textarea
            value={scheduledPost}
            onChange={function(e) { setScheduledPost(e.target.value); }}
            placeholder="I'm going LIVE right now! Join me for…"
            rows={3}
            style={{ width: '100%', padding: 12, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, color: '#fff', fontSize: 13, outline: 'none', resize: 'vertical', boxSizing: 'border-box', fontFamily: FF }}
          />

          <div style={{ display: 'flex', gap: 8, margin: '10px 0', flexWrap: 'wrap' }}>
            {SOCIAL_PLATFORMS.map(function(p) {
              return (
                <button key={p.key}
                  onClick={function() { setPostPlatforms(function(prev) { var updated = Object.assign({}, prev); updated[p.key] = !prev[p.key]; return updated; }); }}
                  style={{
                    padding: '5px 12px', borderRadius: 8, fontFamily: FF, fontSize: 11, fontWeight: 800, cursor: 'pointer',
                    background: postPlatforms[p.key] ? 'rgba(201,168,76,0.15)' : 'rgba(255,255,255,0.04)',
                    border: '1px solid ' + (postPlatforms[p.key] ? 'rgba(201,168,76,0.35)' : 'rgba(255,255,255,0.08)'),
                    color: postPlatforms[p.key] ? GOLD : 'rgba(255,255,255,0.4)',
                  }}>
                  {p.emoji} {postPlatforms[p.key] ? '✓ ' : ''}{p.label}
                </button>
              );
            })}
          </div>

          <button
            onClick={schedulePost}
            disabled={postLoading || !scheduledPost.trim()}
            style={{
              display: 'flex', alignItems: 'center', gap: 6, padding: '9px 18px', borderRadius: 10,
              background: postSent ? 'rgba(109,191,126,0.18)' : postLoading ? 'rgba(212,175,55,0.08)' : 'rgba(212,175,55,0.18)',
              border: '1px solid ' + (postSent ? 'rgba(109,191,126,0.35)' : 'rgba(212,175,55,0.35)'),
              color: postSent ? '#6DBF7E' : GOLD, fontSize: 12, fontWeight: 900, cursor: postLoading ? 'not-allowed' : 'pointer', fontFamily: FF,
            }}>
            {postSent ? <><Check size={13} /> Posted!</> : postLoading ? <><RefreshCw size={13} style={{ animation: 'spin 1s linear infinite' }} /> Posting…</> : <><Rss size={13} /> Post Now (AI Optimized)</>}
          </button>
        </Card>

        {/* ── STREAM EMBED KIT ── */}
        <Card>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <Globe size={15} color={GOLD} />
            <span style={{ fontFamily: FF, fontSize: 14, fontWeight: 900, color: GOLD, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Stream Embed Kit</span>
          </div>
          <p style={{ fontFamily: FF, fontSize: 11, color: MUTED, marginBottom: 14 }}>Let outsiders watch your stream anywhere — no SeeWhy account needed.</p>

          <div style={{ marginBottom: 14 }}>
            <p style={{ fontFamily: FF, fontSize: 11, fontWeight: 800, color: 'rgba(255,255,255,0.5)', marginBottom: 6 }}>PUBLIC WATCH LINK</p>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                readOnly
                value={roomId ? watchUrl : 'Start a live stream to get your watch link'}
                style={{ flex: 1, padding: '8px 12px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: 'rgba(255,255,255,0.7)', fontSize: 12, outline: 'none', boxSizing: 'border-box', fontFamily: FF }}
              />
              <button
                onClick={function() {
                  if (!roomId) return;
                  navigator.clipboard.writeText(watchUrl).catch(function() {});
                  setWatchLinkCopied(true);
                  setTimeout(function() { setWatchLinkCopied(false); }, 2000);
                }}
                style={{ flexShrink: 0, padding: '8px 12px', borderRadius: 8, border: 'none', background: watchLinkCopied ? '#4A9B5E' : GOLD, color: watchLinkCopied ? '#fff' : '#000', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontFamily: FF, fontSize: 11, fontWeight: 800 }}
              >
                {watchLinkCopied ? <><Check size={12} /> Copied!</> : <><Copy size={12} /> Copy</>}
              </button>
            </div>
            <p style={{ fontFamily: FF, fontSize: 10, color: MUTED, marginTop: 4 }}>Anyone with this link can watch — no account required. Share it on Instagram, TikTok, Snapchat, anywhere.</p>
          </div>

          {roomId && (
            <div>
              <p style={{ fontFamily: FF, fontSize: 11, fontWeight: 800, color: 'rgba(255,255,255,0.5)', marginBottom: 6 }}>EMBED ON YOUR WEBSITE</p>
              <textarea
                readOnly
                value={iframeCode}
                rows={3}
                style={{ width: '100%', padding: '8px 12px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: 'rgba(255,255,255,0.7)', fontSize: 11, outline: 'none', resize: 'none', boxSizing: 'border-box', fontFamily: 'monospace' }}
              />
              <button
                onClick={function() {
                  navigator.clipboard.writeText(iframeCode).catch(function() {});
                  setEmbedCopied(true);
                  setTimeout(function() { setEmbedCopied(false); }, 2000);
                }}
                style={{ marginTop: 6, padding: '6px 14px', borderRadius: 8, border: 'none', background: embedCopied ? '#4A9B5E' : 'rgba(255,255,255,0.08)', color: embedCopied ? '#fff' : MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontFamily: FF, fontSize: 11, fontWeight: 800 }}
              >
                {embedCopied ? <><Check size={12} /> Embed code copied!</> : <><Copy size={12} /> Copy embed code</>}
              </button>
            </div>
          )}

          <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
            <p style={{ fontFamily: FF, fontSize: 11, fontWeight: 800, color: 'rgba(255,255,255,0.5)', marginBottom: 8 }}>QUICK SHARE THIS STREAM</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {quickShareList.map(function(btn) {
                return (
                  <button key={btn.label}
                    onClick={function() { if (roomId) window.open(btn.url(), '_blank', 'width=620,height=400,noopener,noreferrer'); else navigator.clipboard.writeText(watchUrl).catch(function() {}); }}
                    style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.7)', cursor: 'pointer', fontFamily: FF, fontSize: 11, fontWeight: 700 }}
                  >{btn.label}</button>
                );
              })}
              <button
                onClick={function() {
                  navigator.clipboard.writeText("🔴 I'm LIVE on SeeWhy LIVE! Watch → " + watchUrl + ' #SeeWhyLIVE').catch(function() {});
                }}
                style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.7)', cursor: 'pointer', fontFamily: FF, fontSize: 11, fontWeight: 700 }}
              >📸 Instagram / TikTok (copy caption)</button>
            </div>
          </div>
        </Card>

        {/* ── CREATOR TOOLS ── */}
        <Card>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <Users size={15} color={GOLD} />
            <span style={{ fontFamily: FF, fontSize: 14, fontWeight: 900, color: GOLD, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Creator Tools</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 10 }}>
            {toolList.map(function(tool) {
              return (
                <a key={tool.title} href={tool.href}
                  style={{
                    display: 'flex', alignItems: 'flex-start', gap: 10, padding: '12px 14px', borderRadius: 12,
                    background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)',
                    textDecoration: 'none', transition: 'all 0.2s',
                  }}
                  onMouseEnter={function(e) { e.currentTarget.style.background = 'rgba(201,168,76,0.08)'; e.currentTarget.style.borderColor = 'rgba(201,168,76,0.2)'; }}
                  onMouseLeave={function(e) { e.currentTarget.style.background = 'rgba(255,255,255,0.03)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.06)'; }}
                >
                  <span style={{ fontSize: 20, lineHeight: 1, marginTop: 1 }}>{tool.icon}</span>
                  <div>
                    <p style={{ fontFamily: FF, fontSize: 12, fontWeight: 800, color: TEXT, margin: 0 }}>{tool.title}</p>
                    <p style={{ fontFamily: FF, fontSize: 10, color: MUTED, margin: 0 }}>{tool.desc}</p>
                  </div>
                </a>
              );
            })}
          </div>
        </Card>

      </div>

      <style>{'@keyframes spin{to{transform:rotate(360deg)}}'}</style>
      <SwanAIRecommendations roomId={activeRoomId} currentLayout="default" viewerCount={(activeRoom && activeRoom.viewer_count) || 0} />
      <MilestoneAlerts userId={(user && user.id)} roomId={activeRoomId} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(user && user.id) && <ShopDashboard creatorId={user.id} />}
      <SwanyBotWidget />
      <CollaborationMatcher />
      <ContentRecommendations />
      <CreatorBridge user={user || null} />
      {activeRoomId && <StreamEventBus roomId={activeRoomId} isHost={true} sessionId={activeRoomId} onTipReceived={goalMetrics.onTipReceived} />}
      <StreamGoals isHost={true} currentTips={goalMetrics.tipTotal} currentSubs={goalMetrics.subCount} currentViewers={(activeRoom && activeRoom.viewer_count) || 0} />
      <StreamerMonetizationCenter />
      <NotificationBell />
      <RewardShop creatorId={(user && user.id) || null} roomId={activeRoomId} currentUser={user || null} />
      <HostAlertCenter />
      <ViewerCount count={(activeRoom && activeRoom.viewer_count) || 0} peakViewers={(activeRoom && activeRoom.peak_viewers) || 0} />
      {/* Creator Studios */}
      <div style={{ margin: '0 0 16px', padding: 16, borderRadius: 16, border: '1px solid rgba(123,45,139,0.22)', background: 'rgba(13,6,24,0.5)' }}>
        <p style={{ fontSize: 11, fontWeight: 900, fontFamily: FF, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(176,102,204,0.7)', marginBottom: 12 }}>Creator Studios</p>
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
                  <div style={{ fontSize: 11, fontWeight: 900, fontFamily: FF, color: s.color, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{s.label}</div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: FF, marginTop: 2 }}>{s.sub}</div>
                </div>
              </Link>
            );
          })}
        </div>
        <Link to={createPageUrl('EpisodeCreatorStudio')} style={{ textDecoration: 'none' }}>
          <div style={{ borderRadius: 12, padding: '8px 12px', textAlign: 'center', fontSize: 11, fontWeight: 900, fontFamily: FF, textTransform: 'uppercase', letterSpacing: '0.08em', background: 'rgba(123,45,139,0.1)', border: '1px solid rgba(123,45,139,0.3)', color: '#B066CC', cursor: 'pointer' }}>
            🎬 Launch Episode Creator Studio →
          </div>
        </Link>
      </div>
      <BackgroundCustomizer />
    </div>
  );
}