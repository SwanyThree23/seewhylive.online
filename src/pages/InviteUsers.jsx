import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { UserPlus, Mail, Copy, Check, Users, Shield } from 'lucide-react';
import { toast } from 'sonner';
import SpotlightBanner from '../components/community/SpotlightBanner';
import DiscussionFeed from '../components/community/DiscussionFeed';
import ReferralProgram from '../components/community/ReferralProgram';
import AnnouncementFeed from '../components/community/AnnouncementFeed';
import AnnouncementPanel from '../components/community/AnnouncementPanel';
import ChallengeLeaderboard from '../components/community/ChallengeLeaderboard';
import ZEGOMobileAppBanner from '../components/zego/ZEGOMobileAppBanner';
import ContentRecommendations from '../components/social/ContentRecommendations';
import CollaborationMatcher from '../components/social/CollaborationMatcher';


import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import AlertConfig from '../components/live/AlertConfig';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import ShopDashboard from '../components/merch/ShopDashboard';
import CreatorBridge from '../components/social/CreatorBridge';
import StreamGoals from '../components/live/StreamGoals';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import HostAlertCenter from '../components/live/HostAlertCenter';
import ViewerCount from '../components/live/ViewerCount';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var BG = '#080B18';
var GOLD = '#D4AF37';
var CRIMSON = '#800020';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };
var inp = { width: '100%', padding: '10px 14px', background: 'rgba(8,11,24,0.85)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#fff', fontSize: 13, outline: 'none', boxSizing: 'border-box', fontFamily: 'Barlow Condensed, sans-serif' };
var lbl = { display: 'block', fontSize: 11, fontFamily: 'Barlow Condensed, sans-serif', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 6, marginTop: 14 };

var REFERRAL_BASE = window.location.origin + '/Welcome';

export default function InviteUsersPage() {
  var [email, setEmail] = useState('');
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, null);

  var [role, setRole] = useState('user');
  var [inviting, setInviting] = useState(false);
  var [invitedList, setInvitedList] = useState([]);
  var [copiedLink, setCopiedLink] = useState(false);

  var { data: user } = useQuery({
    queryKey: ['currentUser'],
    queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
  });
  var { data: userCommunity } = useQuery({
    queryKey: ['userCommunity', (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!(user && user.id),
  });
  var userCommunityId = (userCommunity && userCommunity.id) || null;

  var isAdmin = (user && user.role) === 'admin';
  var referralLink = REFERRAL_BASE + '?ref=' + (user && user.id);

  var handleInvite = async function() {
    if (!email.trim() || !email.includes('@')) { toast.error('Please enter a valid email address'); return; }
    setInviting(true);
    try {
      await fetch(API_BASE + '/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ email: email.trim(), role: isAdmin ? role : 'user' }),
      }).then(function(r) { return r.ok ? r.json() : {}; });
      setInvitedList(function(prev) { return prev.concat([{ email: email.trim(), role: isAdmin ? role : 'user', sentAt: new Date() }]); });
      toast.success('Invite sent to ' + email.trim() + '!');
      setEmail('');
    } catch {
      toast.error('Failed to send invite. They may already be registered.');
    }
    setInviting(false);
  };

  var handleCopyLink = function() {
    navigator.clipboard.writeText(referralLink).then(function() {
      setCopiedLink(true);
      setTimeout(function() { setCopiedLink(false); }, 2500);
      toast.success('Invite link copied!');
    }).catch(function() { toast.error('Copy failed.'); });
  };

  return (
    <div className="min-h-screen pb-10" style={{ background: BG }}>
      {/* Header */}
      <div className="sticky top-0 z-20 px-4 py-4 md:px-8 flex items-center justify-between gap-3 border-b"
        style={{ borderColor: 'rgba(212,175,55,0.12)', background: 'rgba(8,11,24,0.97)', backdropFilter: 'blur(12px)' }}>
        <div className="flex items-center gap-3">
          <UserPlus className="w-5 h-5" style={{ color: GOLD }} />
          <div>
            <h1 className="text-xl font-black text-white leading-none" style={T}>Invite Users</h1>
            <p className="text-[11px] mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>Invite users to join SeeWhy LIVE</p>
          </div>
        </div>
        <span className="text-[11px] font-black px-3 py-1 rounded-full uppercase"
          style={Object.assign({}, T, { background: 'rgba(109,191,126,0.12)', border: '1px solid rgba(109,191,126,0.3)', color: '#6DBF7E' })}>
          LIVE
        </span>
      </div>

      <div className="max-w-3xl mx-auto px-4 md:px-6 pt-6 space-y-4">
        {/* Stats */}
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: 'Invited This Session', value: invitedList.length, color: GOLD },
            { label: 'Slots Available', value: '∞', color: '#6DBF7E' },
            { label: 'Access', value: 'Free', color: '#4A8A7A' },
          ].map(function(item) {
            var label = item.label; var value = item.value; var color = item.color;
            return (
              <div key={label} className="rounded-2xl p-4 text-center"
                style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.08)' }}>
                <p className="text-2xl font-black" style={{ fontFamily: 'Orbitron, monospace', color: color }}>{value}</p>
                <p className="text-[10px] font-black uppercase mt-1" style={Object.assign({}, T, { color: 'rgba(255,255,255,0.35)' })}>{label}</p>
              </div>
            );
          })}
        </div>

        {/* Invite by email */}
        <div className="rounded-2xl p-5" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)' }}>
          <div className="flex items-center gap-2 mb-1">
            <Mail className="w-4 h-4" style={{ color: GOLD }} />
            <p className="font-black text-sm text-white" style={T}>Invite by Email</p>
          </div>
          <p className="text-[11px] mb-4" style={{ color: 'rgba(255,255,255,0.35)' }}>
            Send a direct invite — they'll receive an email with login instructions
          </p>
          <label style={lbl}>Email Address</label>
          <div className="flex gap-2">
            <input
              type="email"
              placeholder="friend@example.com"
              value={email}
              onChange={function(e) { setEmail(e.target.value); }}
              onKeyDown={function(e) { if (e.key === 'Enter') handleInvite(); }}
              style={Object.assign({}, inp, { flex: 1 })}
            />
            {isAdmin && (
              <div style={{ display: 'flex', gap: 4 }}>
                {['user', 'admin'].map(function(r) {
                  return (
                    <button key={r} onClick={function() { setRole(r); }}
                      style={{ padding: '6px 12px', borderRadius: 99, fontSize: 11, border: '1px solid ' + (role === r ? '#D4AF37' : 'rgba(255,255,255,0.1)'), background: role === r ? 'rgba(212,175,55,0.15)' : 'rgba(255,255,255,0.04)', color: role === r ? '#D4AF37' : 'rgba(255,255,255,0.5)', cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, textTransform: 'capitalize' }}>
                      {r}
                    </button>
                  );
                })}
              </div>
            )}
            <button onClick={handleInvite} disabled={inviting}
              className="px-4 py-2 rounded-lg font-black uppercase text-xs"
              style={Object.assign({}, T, { background: inviting ? 'rgba(128,0,32,0.3)' : 'linear-gradient(90deg, ' + CRIMSON + ', ' + GOLD + ')', border: 'none', color: inviting ? 'rgba(255,255,255,0.3)' : '#000', cursor: inviting ? 'default' : 'pointer', whiteSpace: 'nowrap' })}>
              {inviting ? 'Sending…' : 'Send Invite'}
            </button>
          </div>
          {!isAdmin && (
            <p className="text-[10px] mt-2 flex items-center gap-1" style={{ color: 'rgba(255,255,255,0.3)' }}>
              <Shield className="w-3 h-3" />
              Only admins can invite with admin role. Your invites will be standard users.
            </p>
          )}
        </div>

        {/* Share invite link */}
        <div className="rounded-2xl p-5" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)' }}>
          <div className="flex items-center gap-2 mb-1">
            <Copy className="w-4 h-4" style={{ color: GOLD }} />
            <p className="font-black text-sm text-white" style={T}>Share Invite Link</p>
          </div>
          <p className="text-[11px] mb-4" style={{ color: 'rgba(255,255,255,0.35)' }}>Anyone with this link can join SeeWhy LIVE</p>
          <div className="flex gap-2">
            <input
              readOnly
              value={referralLink}
              style={Object.assign({}, inp, { flex: 1, fontSize: 11, color: '#4A8A7A', fontFamily: 'monospace' })}
            />
            <button onClick={handleCopyLink}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg font-black uppercase text-xs"
              style={Object.assign({}, T, { background: copiedLink ? 'rgba(109,191,126,0.12)' : 'rgba(255,255,255,0.06)', border: '1px solid ' + (copiedLink ? 'rgba(109,191,126,0.3)' : 'rgba(255,255,255,0.12)'), color: copiedLink ? '#6DBF7E' : 'rgba(255,255,255,0.5)', cursor: 'pointer', whiteSpace: 'nowrap' })}>
              {copiedLink ? <><Check className="w-3.5 h-3.5" /> Copied!</> : <><Copy className="w-3.5 h-3.5" /> Copy</>}
            </button>
          </div>
        </div>

        {/* Invited this session */}
        {invitedList.length > 0 && (
          <div className="rounded-2xl p-5" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)' }}>
            <div className="flex items-center gap-2 mb-4">
              <Users className="w-4 h-4" style={{ color: GOLD }} />
              <p className="font-black text-sm text-white" style={T}>Invited This Session ({invitedList.length})</p>
            </div>
            <div className="space-y-2">
              {invitedList.map(function(inv, i) {
                return (
                  <div key={i} className="flex items-center justify-between p-3 rounded-xl"
                    style={{ background: 'rgba(109,191,126,0.06)', border: '1px solid rgba(109,191,126,0.15)' }}>
                    <div className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5" style={{ color: '#6DBF7E' }} />
                      <span className="text-sm font-black text-white" style={T}>{inv.email}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-black px-2 py-0.5 rounded-full uppercase capitalize"
                        style={Object.assign({}, T, { background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', color: 'rgba(255,255,255,0.4)' })}>
                        {inv.role}
                      </span>
                      <span className="text-[10px]" style={{ color: 'rgba(255,255,255,0.25)' }}>
                        {inv.sentAt.toLocaleTimeString()}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div style={{ marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <SpotlightBanner communityId={userCommunityId} isAdmin={false} />
          <DiscussionFeed communityId="invite" />
          <ReferralProgram communityId={userCommunityId} />
          <AnnouncementFeed communityId={userCommunityId} />
          <AnnouncementPanel communityId={userCommunityId} />
          <ChallengeLeaderboard challengeId={null} />
          <ZEGOMobileAppBanner />
        </div>

        {/* Platform info */}
        <div className="rounded-2xl p-5" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.2)' }}>
          <div className="flex gap-3">
            <span className="text-2xl">🚀</span>
            <div>
              <p className="font-black text-sm text-white mb-1" style={T}>SeeWhy LIVE — Now Open</p>
              <p className="text-xs" style={{ color: 'rgba(255,255,255,0.45)' }}>
                All features are live and multi-user ready. Please report any issues via the platform or to your admin.
                The 90/10 revenue split applies to all creators.
              </p>
            </div>
          </div>
        </div>
      </div>
      <SwanAIRecommendations roomId={null} currentLayout="default" viewerCount={0} />
      <MilestoneAlerts userId={(user && user.id)} roomId={null} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(user && user.id) && <ShopDashboard creatorId={user.id} />}
      <SwanyBotWidget />
      <CollaborationMatcher />
      <ContentRecommendations />
      <CreatorBridge user={user || null} />
      <StreamGoals isHost={true} currentTips={goalMetrics.tipTotal} currentSubs={goalMetrics.subCount} currentViewers={0} />
      <StreamerMonetizationCenter />
      <NotificationBell />
      <RewardShop creatorId={(user && user.id) || null} roomId={null} currentUser={user || null} />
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
