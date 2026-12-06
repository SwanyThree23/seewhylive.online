import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Settings,
  AlertTriangle,
  Check,
  Copy,
  Globe,
  Lock,
  ArrowLeft,
  Tag,
  Users,
} from 'lucide-react';
import { createPageUrl } from '@/utils';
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
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import ContentRecommendations from '../components/social/ContentRecommendations';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import SpotlightBanner from '../components/community/SpotlightBanner';
import ShareToSocial from '../components/social/ShareToSocial';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

function Toggle({ checked, onChange }) {
  return (
    <div onClick={function() { return onChange(!checked); }} style={{ width: 40, height: 22, borderRadius: 99, background: checked ? '#800020' : 'rgba(255,255,255,0.1)', position: 'relative', cursor: 'pointer', transition: 'background 0.2s', flexShrink: 0 }}>
      <div style={{ position: 'absolute', top: 3, left: checked ? 21 : 3, width: 16, height: 16, borderRadius: '50%', background: '#fff', transition: 'left 0.2s' }} />
    </div>
  );
}


var BG = '#080B18';
var GOLD = '#D4AF37';
var CRIMSON = '#800020';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };
var inp = { width: '100%', padding: '10px 14px', background: 'rgba(8,11,24,0.85)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#fff', fontSize: 13, outline: 'none', boxSizing: 'border-box', fontFamily: 'Barlow Condensed, sans-serif' };
var lbl = { display: 'block', fontSize: 11, fontFamily: 'Barlow Condensed, sans-serif', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 6, marginTop: 14 };

function Section({ title, desc, icon: Icon, accent, children }) {
  return (
    <div style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)', borderRadius: 16, padding: 20, marginBottom: 16 }}>
      <div className="flex items-center gap-2 mb-1">
        {Icon && <Icon className="w-4 h-4" style={{ color: accent || GOLD }} />}
        <p className="font-black text-sm text-white" style={T}>{title}</p>
      </div>
      {desc && <p className="text-[11px] mt-0.5 mb-4" style={{ color: 'rgba(255,255,255,0.35)' }}>{desc}</p>}
      {children}
    </div>
  );
}

var CATEGORIES = [
  'Gaming', 'Music', 'Talk Show', 'Fitness', 'Art', 'Cooking',
  'Tech', 'Sports', 'Education', 'Entertainment', 'News', 'Other',
];

var TAG_OPTIONS = [
  '18+', 'Family Friendly', 'Competitive', 'Chill', 'Educational',
  'Roleplay', 'Charity', 'Amateur', 'Professional', 'Local',
];

export default function CommunitySettingsPage() {
  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); }});
  var urlParams = new URLSearchParams(window.location.search);
  var communityId = urlParams.get('id');
  var queryClient = useQueryClient();

  var [name, setName] = useState('');
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, null);

  var [description, setDescription] = useState('');
  var [rules, setRules] = useState('');
  var [isPublic, setIsPublic] = useState(true);
  var [requireApproval, setRequireApproval] = useState(false);
  var [category, setCategory] = useState('');
  var [tags, setTags] = useState([]);
  var [bannerUrl, setBannerUrl] = useState('');
  var [avatarUrl, setAvatarUrl] = useState('');
  var [copiedInvite, setCopiedInvite] = useState(false);
  var [showDanger, setShowDanger] = useState(false);

  var { data: community, isLoading } = useQuery({
    queryKey: ['community-settings', communityId],
    queryFn: function() {
      return fetch(API_BASE + '/streams/' + encodeURIComponent(communityId), { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!communityId,
  });

  var { data: memberCount = 0 } = useQuery({
    queryKey: ['community-member-count', communityId],
    queryFn: function() {
      return fetch(API_BASE + '/follows/followers', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; })
        .then(function(d) { return Array.isArray(d) ? d.length : 0; });
    },
    enabled: !!communityId,
  });

  useEffect(function() {
    if (community) {
      setName(community.name || '');
      setDescription(community.description || '');
      setRules(community.rules || '');
      setIsPublic(community.is_public || true);
      setRequireApproval(community.require_approval || false);
      setCategory(community.category || '');
      setTags(community.tags || []);
      setBannerUrl(community.banner_url || '');
      setAvatarUrl(community.avatar_url || '');
    }
  }, [community]);

  var { data: currentUser } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); }});

  var updateMutation = useMutation({
    mutationFn: function(data) { return fetch(API_BASE + '/streams/' + encodeURIComponent(communityId), { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify(data) }).then(function(r) { return r.ok ? r.json() : { ok: false }; }); },
    onSuccess: function() {
      toast.success('Community settings saved!');
      queryClient.invalidateQueries({ queryKey: ['community-settings'] });
      queryClient.invalidateQueries({ queryKey: ['search-communities'] });
      if ((currentUser && currentUser.id)) {
        fetch(API_BASE + '/notifications/broadcast', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ message: 'Community settings updated' }) });
      }
    },
    onError: function() { return toast.error('Failed to save community settings.'); },
  });

  var handleSave = function() {
    if (!name.trim()) { toast.error('Community name is required'); return; }
    updateMutation.mutate({ name, description, rules, is_public: isPublic, require_approval: requireApproval, category, tags, banner_url: bannerUrl, avatar_url: avatarUrl });
  };

  var toggleTag = function(tag) {
    setTags(function(prev) { return prev.includes(tag) ? prev.filter(function(t) { return t !== tag; }) : prev.concat([tag]); });
  };

  var copyInviteLink = function() {
    var link = `${window.location.origin}${createPageUrl('Community')}?id=${communityId}`;
    navigator.clipboard.writeText(link).then(function() {
      setCopiedInvite(true);
      setTimeout(function() { return setCopiedInvite(false); }, 2500);
      toast.success('Invite link copied!');
    }).catch(function() { return toast.error('Copy failed.'); });
  };

  if (!communityId) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: BG }}>
      <p className="text-white/40" style={T}>No community selected</p>
    </div>
  );

  return (
    <div className="min-h-screen pb-16" style={{ background: BG }}>
      {/* Header */}
      <div className="sticky top-0 z-20 px-4 py-4 md:px-8 flex items-center justify-between gap-3 border-b"
        style={{ borderColor: 'rgba(212,175,55,0.12)', background: 'rgba(8,11,24,0.97)', backdropFilter: 'blur(12px)' }}>
        <div className="flex items-center gap-3">
          <Link to={createPageUrl('CommunityAdmin') + `?id=${communityId}`} className="opacity-40 hover:opacity-70 transition-opacity">
            <ArrowLeft className="w-4 h-4 text-white" />
          </Link>
          <Settings className="w-5 h-5" style={{ color: GOLD }} />
          <div>
            <h1 className="text-xl font-black text-white leading-none" style={T}>Community Settings</h1>
            {(community && community.name) && <p className="text-[11px] mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>{community.name} · {memberCount} members</p>}
          </div>
        </div>
        <button onClick={handleSave} disabled={updateMutation.isPending}
          className="px-4 py-2 rounded-xl font-black uppercase text-xs"
          style={{ background: `linear-gradient(90deg, ${CRIMSON}, ${GOLD})`, border: 'none', color: '#000', cursor: 'pointer', ...T, opacity: updateMutation.isPending ? 0.6 : 1 }}>
          {updateMutation.isPending ? 'Saving…' : 'Save'}
        </button>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-6 space-y-0">
        {/* Basic Info */}
        <Section title="Basic Information" desc="Name, description, and rules visible to all members" icon={Settings}>
          <label style={lbl}>Community Name *</label>
          <input style={inp} value={name} onChange={function(e) { return setName(e.target.value); }} placeholder="My Awesome Community" maxLength={60} />
          <div className="flex justify-end mt-1">
            <span className="text-[10px]" style={{ color: 'rgba(255,255,255,0.2)' }}>{name.length}/60</span>
          </div>

          <label style={lbl}>Description</label>
          <textarea style={{ ...inp, height: 80, resize: 'none' }} value={description} onChange={function(e) { return setDescription(e.target.value); }} placeholder="What is this community about?" maxLength={500} />

          <label style={lbl}>Community Rules</label>
          <textarea style={{ ...inp, height: 96, resize: 'none' }} value={rules} onChange={function(e) { return setRules(e.target.value); }} placeholder="1. Be respectful&#10;2. No spam&#10;3. Stay on topic" maxLength={1000} />

          <label style={lbl}>Category</label>
          <div className="flex flex-wrap gap-2 mt-1">
            {CATEGORIES.map(function(cat) { return (
              <button key={cat} onClick={function() { return setCategory(cat === category ? '' : cat); }}
                className="px-3 py-1 rounded-full text-[11px] font-black transition-all"
                style={{ ...T, border: `1px solid ${category === cat ? '#D4AF37' : 'rgba(255,255,255,0.1)'}`, background: category === cat ? 'rgba(212,175,55,0.15)' : 'rgba(255,255,255,0.04)', color: category === cat ? GOLD : 'rgba(255,255,255,0.5)', cursor: 'pointer' }}>
                {cat}
              </button>
            ); })}
          </div>

          <label style={lbl}>Tags</label>
          <div className="flex flex-wrap gap-2 mt-1">
            {TAG_OPTIONS.map(function(tag) { return (
              <button key={tag} onClick={function() { return toggleTag(tag); }}
                className="px-3 py-1 rounded-full text-[11px] font-black transition-all"
                style={{ ...T, border: `1px solid ${tags.includes(tag) ? '#6DBF7E' : 'rgba(255,255,255,0.1)'}`, background: tags.includes(tag) ? 'rgba(109,191,126,0.1)' : 'rgba(255,255,255,0.04)', color: tags.includes(tag) ? '#6DBF7E' : 'rgba(255,255,255,0.5)', cursor: 'pointer' }}>
                <Tag className="w-2.5 h-2.5 inline mr-1" />{tag}
              </button>
            ); })}
          </div>
        </Section>

        {/* Media */}
        <Section title="Media & Branding" desc="Banner and avatar images for your community page" icon={Image}>
          <label style={lbl}>Banner Image URL</label>
          <input style={inp} value={bannerUrl} onChange={function(e) { return setBannerUrl(e.target.value); }} placeholder="https://..." />
          {bannerUrl && (
            <div className="mt-2 rounded-lg overflow-hidden" style={{ height: 80 }}>
              <img src={bannerUrl} alt="banner preview" className="w-full h-full object-cover" onError={function(e) { return e.target.style.display = 'none'; }} />
            </div>
          )}
          <label style={lbl}>Avatar / Icon URL</label>
          <div className="flex items-center gap-3">
            <input style={{ ...inp, flex: 1 }} value={avatarUrl} onChange={function(e) { return setAvatarUrl(e.target.value); }} placeholder="https://..." />
            {avatarUrl && (
              <div className="w-10 h-10 rounded-full overflow-hidden shrink-0" style={{ border: '2px solid rgba(212,175,55,0.3)' }}>
                <img src={avatarUrl} alt="avatar" className="w-full h-full object-cover" onError={function(e) { return e.target.style.display = 'none'; }} />
              </div>
            )}
          </div>
        </Section>

        {/* Privacy */}
        <Section title="Privacy & Access" desc="Control who can see and join your community" icon={Lock} accent="#D4854A">
          <div className="space-y-3 mt-2">
            <div className="flex items-center justify-between p-3 rounded-xl" style={{ background: 'rgba(255,255,255,0.03)' }}>
              <div>
                <div className="flex items-center gap-2">
                  <Globe className="w-3.5 h-3.5" style={{ color: isPublic ? '#6DBF7E' : 'rgba(255,255,255,0.3)' }} />
                  <p className="font-black text-sm text-white" style={T}>Public Community</p>
                </div>
                <p className="text-xs mt-0.5 ml-5" style={{ color: 'rgba(255,255,255,0.35)' }}>Visible in search and accessible to anyone</p>
              </div>
              <Toggle checked={isPublic} onChange={setIsPublic} />
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl" style={{ background: 'rgba(255,255,255,0.03)' }}>
              <div>
                <div className="flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5" style={{ color: requireApproval ? GOLD : 'rgba(255,255,255,0.3)' }} />
                  <p className="font-black text-sm text-white" style={T}>Require Approval</p>
                </div>
                <p className="text-xs mt-0.5 ml-5" style={{ color: 'rgba(255,255,255,0.35)' }}>New members must be approved by an admin</p>
              </div>
              <Toggle checked={requireApproval} onChange={setRequireApproval} />
            </div>
          </div>
        </Section>

        {/* Invite Link */}
        <Section title="Invite Link" desc="Share this link to invite people directly to your community" icon={Users}>
          <div className="flex gap-2 mt-2">
            <input
              readOnly
              value={`${window.location.origin}${createPageUrl('Community')}?id=${communityId}`}
              style={{ ...inp, flex: 1, fontSize: 11, color: GOLD, fontFamily: 'monospace' }}
            />
            <button onClick={copyInviteLink}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg font-black uppercase text-xs shrink-0"
              style={{ ...T, background: copiedInvite ? 'rgba(109,191,126,0.12)' : 'rgba(255,255,255,0.06)', border: `1px solid ${copiedInvite ? 'rgba(109,191,126,0.3)' : 'rgba(255,255,255,0.12)'}`, color: copiedInvite ? '#6DBF7E' : 'rgba(255,255,255,0.5)', cursor: 'pointer' }}>
              {copiedInvite ? <><Check className="w-3.5 h-3.5" /> Copied!</> : <><Copy className="w-3.5 h-3.5" /> Copy</>}
            </button>
          </div>
        </Section>

        {/* Save Button */}
        <button onClick={handleSave} disabled={updateMutation.isPending}
          className="w-full py-3 rounded-xl font-black uppercase text-sm"
          style={{ background: updateMutation.isPending ? 'rgba(128,0,32,0.3)' : `linear-gradient(90deg, ${CRIMSON}, ${GOLD})`, border: 'none', color: updateMutation.isPending ? 'rgba(255,255,255,0.4)' : '#000', cursor: updateMutation.isPending ? 'default' : 'pointer', ...T }}>
          {updateMutation.isPending ? 'Saving Changes…' : 'Save Community Settings'}
        </button>

        {/* Danger Zone */}
        <div className="mt-6 rounded-2xl p-5" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(128,0,32,0.3)' }}>
          <button onClick={function() { return setShowDanger(!showDanger); }}
            className="flex items-center gap-2 w-full text-left"
            style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
            <AlertTriangle className="w-4 h-4" style={{ color: CRIMSON }} />
            <p className="font-black text-sm" style={{ color: CRIMSON, ...T }}>Danger Zone</p>
          </button>
          {showDanger && (
            <div className="mt-4 space-y-3">
              <p className="text-xs" style={{ color: 'rgba(255,255,255,0.4)' }}>
                These actions are permanent and cannot be undone. Proceed with caution.
              </p>
              <button
                onClick={function() {
                  if (window.confirm('Are you sure you want to permanently delete this community? This cannot be undone.')) {
                    fetch(API_BASE + '/streams/' + encodeURIComponent(communityId), { method: 'DELETE', headers: { 'Authorization': 'Bearer ' + getToken() } });
                  }
                }}
                className="w-full py-2.5 rounded-xl font-black uppercase text-xs"
                style={{ background: 'rgba(128,0,32,0.08)', border: '1px solid rgba(128,0,32,0.3)', color: '#C0392B', cursor: 'pointer', ...T }}>
                Delete Community
              </button>
            </div>
          )}
        </div>

        <div style={{ display:'flex', flexDirection:'column', gap:12, padding:'0 16px 24px' }}>
          <OnlineUsersGrid compact maxVisible={10} />
          <ContentRecommendations />
          <CollaborationMatcher />
          <ShareToSocial content={{ title: 'SeeWhy LIVE', url: window.location.href }} />
        </div>
      </div>
      <SwanAIRecommendations roomId={null} currentLayout="default" viewerCount={0} />
      <MilestoneAlerts userId={(user && user.id)} roomId={null} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(user && user.id) && <ShopDashboard creatorId={user.id} />}
      <SpotlightBanner communityId={communityId} isAdmin={true} />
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