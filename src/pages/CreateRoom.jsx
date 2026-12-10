import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Switch } from "@/components/ui/switch";
import { Plus, X, Upload, Radio } from 'lucide-react';
import { toast } from 'sonner';
import AgeGuard from '@/components/AgeGuard';
import { useNavigate } from 'react-router-dom';
import StreamGoals from '../components/live/StreamGoals';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import ZEGOStreamHealthCard from '../components/zego/ZEGOStreamHealthCard';
import GuestStreamingPermissions from '../components/live/GuestStreamingPermissions';
import SpotlightBanner from '../components/community/SpotlightBanner';
import StreamMetadataEditor from '../components/streaming/StreamMetadataEditor';
import CameraSourcePicker from '../components/streaming/CameraSourcePicker';
import GreenroomQueue from '../components/streaming/GreenroomQueue';
import ContentRecommendations from '../components/social/ContentRecommendations';

import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import AlertConfig from '../components/live/AlertConfig';
import ShopDashboard from '../components/merch/ShopDashboard';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import CreatorBridge from '../components/social/CreatorBridge';
import HostAlertCenter from '../components/live/HostAlertCenter';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import ViewerCount from '../components/live/ViewerCount';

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

function Section({ title, children }) {
  return (
    <div style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)', borderRadius: 16, padding: 20 }}>
      <p className="font-black text-sm mb-4" style={{ color: GOLD, ...T }}>{title}</p>
      {children}
    </div>
  );
}

// Hosting is 21+; watching and joining as audience stays 18+.
export default function CreateRoomPage() {
  return (
    <AgeGuard minAge={21} feature="host a room">
      <CreateRoomInner />
    </AgeGuard>
  );
}

function CreateRoomInner() {
  var navigate = useNavigate();
  var [formData, setFormData] = useState({
    title: '',
    description: '',
    type: 'video',
    status: 'live',
    is_public: true,
    max_participants: 50,
    scheduled_start: null,
    tags: [],
    recording_enabled: false,
    community_id: '',
  });
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, activeRoomId);

  var [tagInput, setTagInput] = useState('');
  var [uploadingThumbnail, setUploadingThumbnail] = useState(false);

  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); }});
  var { data: activeRoom } = useQuery({
    queryKey: ['activeRoom', (user && user.id)],
    queryFn: function() { return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
    enabled: !!(user && user.id),
    refetchInterval: 30000,
  });
  var activeRoomId = (activeRoom && activeRoom.id) || null;
  var { data: userCommunity } = useQuery({
    queryKey: ['userCommunity', (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!(user && user.id),
  });
  var userCommunityId = (userCommunity && userCommunity.id) || null;

  var { data: communities = [] } = useQuery({
    queryKey: ['myCommunities'],
    queryFn: async function() {
      if (!user) return [];
      return fetch(API_BASE + '/streams/live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.streams ? d.streams : []); });
    },
    enabled: !!user,
  });

  var createRoomMutation = useMutation({
    mutationFn: async function(roomData) {
      var room = await fetch(API_BASE + '/stream-sync', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ title: roomData.title || '', status: roomData.status || 'live', viewer_count: 0, category: roomData.type || roomData.category || 'live' }) }).then(function(r) { return r.ok ? r.json() : {}; }).then(function(d) { return (d && d.stream && d.stream[0]) ? d.stream[0] : (d && d.stream ? d.stream : {}); });
      await fetch(API_BASE + '/streams/' + encodeURIComponent(room.id) + '/participants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ user_id: (user && user.id), display_name: (user && (user.full_name || user.email)) || '', role: 'host' }),
      }).then(function(r) { return r.ok ? r.json() : {}; }).catch(function() {});
      return room;
    },
    onSuccess: function(room) {
      toast.success('Room created successfully!');
      if ((user && user.id)) {
        fetch(API_BASE + '/notifications/broadcast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
          body: JSON.stringify({ message: 'Room created: ' + (room && room.id ? room.id : '') }),
        }).catch(function() {});
      }
      window.location.href = `/LiveRoom?id=${room.id}`;
    },
    onError: function() { return toast.error('Failed to create room. Please try again.'); },
  });

  var handleSubmit = function(e) {
    e.preventDefault();
    if (!formData.title) { toast.error('Please enter a room title'); return; }
    createRoomMutation.mutate(formData);
  };

  var handleThumbnailUpload = async function(e) {
    var file = (e.target.files && e.target.files[0]);
    if (!file) return;
    setUploadingThumbnail(true);
    try {
      var _thumbFd = new FormData(); _thumbFd.append('file', file);
      var { file_url } = await fetch(API_BASE + '/media/upload', { method: 'POST', headers: { 'Authorization': 'Bearer ' + getToken() }, body: _thumbFd }).then(function(r) { return r.ok ? r.json() : {}; }).then(function(d) { return { file_url: d && d.url ? d.url : null }; });
      setFormData(function(prev) { return ({ ...prev, thumbnail_url: file_url }); });
      toast.success('Thumbnail uploaded!');
    } catch {
      toast.error('Failed to upload thumbnail');
    } finally {
      setUploadingThumbnail(false);
    }
  };

  var addTag = function() {
    if (tagInput.trim() && !formData.tags.includes(tagInput.trim())) {
      setFormData(function(prev) { return ({ ...prev, tags: [...prev.tags, tagInput.trim()] }); });
      setTagInput('');
    }
  };

  var set = function(key, val) { return setFormData(function(prev) { return ({ ...prev, [key]: val }); }); };

  return (
    <div className="min-h-screen pb-10" style={{ background: BG }}>
      {/* Header */}
      <div className="sticky top-0 z-20 px-4 py-4 md:px-8 flex items-center gap-3 border-b"
        style={{ borderColor: 'rgba(212,175,55,0.12)', background: 'rgba(8,11,24,0.97)', backdropFilter: 'blur(12px)' }}>
        <Radio className="w-5 h-5" style={{ color: GOLD }} />
        <div>
          <h1 className="text-xl font-black text-white leading-none" style={T}>Create a Room</h1>
          <p className="text-[11px] mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>Set up your live audio/video streaming room</p>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Basic Info */}
          <Section title="Basic Information">
            <label style={lbl}>Room Title *</label>
            <input style={inp} placeholder="Enter room title…" value={formData.title} onChange={function(e) { return set('title', e.target.value); }} required maxLength={100} />

            <label style={lbl}>Description</label>
            <textarea style={{ ...inp, height: 80, resize: 'none' }} placeholder="What's this room about?" value={formData.description} onChange={function(e) { return set('description', e.target.value); }} maxLength={500} />

            <label style={lbl}>Thumbnail</label>
            {formData.thumbnail_url ? (
              <div className="relative w-full rounded-xl overflow-hidden" style={{ aspectRatio: '16/9' }}>
                <img src={formData.thumbnail_url} alt="Thumbnail" className="w-full h-full object-cover" />
                <button type="button" onClick={function() { return set('thumbnail_url', ''); }}
                  className="absolute top-2 right-2 w-8 h-8 rounded-full flex items-center justify-center"
                  style={{ background: 'rgba(0,0,0,0.7)', border: '1px solid rgba(255,255,255,0.2)', color: '#fff' }}>
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <label className="flex flex-col items-center justify-center w-full rounded-xl cursor-pointer transition-all"
                style={{ height: 120, border: '2px dashed rgba(212,175,55,0.2)', background: 'rgba(212,175,55,0.03)' }}>
                <Upload className="w-8 h-8 mb-2" style={{ color: 'rgba(212,175,55,0.4)' }} />
                <span className="text-xs" style={{ color: 'rgba(255,255,255,0.3)', ...T }}>{uploadingThumbnail ? 'Uploading…' : 'Click to upload thumbnail'}</span>
                <input type="file" className="hidden" accept="image/*" onChange={handleThumbnailUpload} disabled={uploadingThumbnail} />
              </label>
            )}

            <label style={lbl}>Tags</label>
            <div className="flex gap-2">
              <input style={{ ...inp, flex: 1 }} placeholder="Add a tag…" value={tagInput} onChange={function(e) { return setTagInput(e.target.value); }}
                onKeyDown={function(e) { if (e.key === 'Enter') { e.preventDefault(); addTag(); } }} maxLength={30} />
              <button type="button" onClick={addTag}
                className="px-4 rounded-lg font-black text-xs uppercase flex items-center gap-1"
                style={{ background: 'rgba(212,175,55,0.1)', border: '1px solid rgba(212,175,55,0.25)', color: GOLD, ...T }}>
                <Plus className="w-4 h-4" />
              </button>
            </div>
            {formData.tags.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-2">
                {formData.tags.map(function(tag) { return (
                  <span key={tag} className="flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black"
                    style={{ background: 'rgba(212,175,55,0.1)', border: '1px solid rgba(212,175,55,0.2)', color: GOLD, ...T }}>
                    {tag}
                    <button type="button" onClick={function() { return set('tags', formData.tags.filter(function(t) { return t !== tag; })); }}>
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ); })}
              </div>
            )}
          </Section>

          {/* Room Settings */}
          <Section title="Room Settings">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label style={lbl}>Room Type</label>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {[{v:'audio',l:'🎙 Audio Only'},{v:'video',l:'📹 Video'},{v:'hybrid',l:'📹🎙 Hybrid'}].map(function(opt) { return (
                    <button key={opt.v} type="button" onClick={function() { return set('type', opt.v); }}
                      style={{ padding: '8px 14px', borderRadius: 99, fontSize: 12, border: `1px solid ${formData.type === opt.v ? '#D4AF37' : 'rgba(255,255,255,0.12)'}`, background: formData.type === opt.v ? 'rgba(212,175,55,0.15)' : 'rgba(255,255,255,0.04)', color: formData.type === opt.v ? '#D4AF37' : 'rgba(255,255,255,0.5)', cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700 }}>
                      {opt.l}
                    </button>
                  ); })}
                </div>
              </div>

              <div>
                <label style={lbl}>Start</label>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {[{v:'live',l:'🔴 Start Now'},{v:'scheduled',l:'📅 Schedule'}].map(function(opt) { return (
                    <button key={opt.v} type="button" onClick={function() { return set('status', opt.v); }}
                      style={{ padding: '8px 14px', borderRadius: 99, fontSize: 12, border: `1px solid ${formData.status === opt.v ? '#D4AF37' : 'rgba(255,255,255,0.12)'}`, background: formData.status === opt.v ? 'rgba(212,175,55,0.15)' : 'rgba(255,255,255,0.04)', color: formData.status === opt.v ? '#D4AF37' : 'rgba(255,255,255,0.5)', cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700 }}>
                      {opt.l}
                    </button>
                  ); })}
                </div>
              </div>

              {formData.status === 'scheduled' && (
                <div className="md:col-span-2">
                  <label style={lbl}>Scheduled Start Time</label>
                  <input type="datetime-local" style={inp}
                    value={formData.scheduled_start ? new Date(formData.scheduled_start).toISOString().slice(0, 16) : ''}
                    onChange={function(e) { return set('scheduled_start', e.target.value ? new Date(e.target.value).toISOString() : null); }} />
                </div>
              )}

              <div>
                <label style={lbl}>Max Participants on Stage</label>
                <input type="number" style={inp} min="1" max="100" value={formData.max_participants} onChange={function(e) { return set('max_participants', parseInt(e.target.value)); }} />
              </div>

              {communities.length > 0 && (
                <div>
                  <label style={lbl}>Community (Optional)</label>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {[{id:'',name:'None'}, ...communities].map(function(c) { return (
                      <button key={c.id} type="button" onClick={function() { return set('community_id', c.id); }}
                        style={{ padding: '8px 14px', borderRadius: 99, fontSize: 12, border: `1px solid ${formData.community_id === c.id ? '#D4AF37' : 'rgba(255,255,255,0.12)'}`, background: formData.community_id === c.id ? 'rgba(212,175,55,0.15)' : 'rgba(255,255,255,0.04)', color: formData.community_id === c.id ? '#D4AF37' : 'rgba(255,255,255,0.5)', cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700 }}>
                        {c.name}
                      </button>
                    ); })}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-4 pt-4 mt-2 border-t" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
              {[
                { id: 'is_public', key: 'is_public', label: 'Public Room', desc: 'Anyone can discover and join' },
                { id: 'recording', key: 'recording_enabled', label: 'Enable Recording', desc: 'Save this session for later' },
              ].map(function({ id, key, label, desc }) { return (
                <div key={id} className="flex items-center justify-between">
                  <div>
                    <p className="font-black text-sm text-white" style={T}>{label}</p>
                    <p className="text-xs mt-0.5" style={{ color: 'rgba(255,255,255,0.35)' }}>{desc}</p>
                  </div>
                  <Switch id={id} checked={formData[key]} onCheckedChange={function(v) { return set(key, v); }} />
                </div>
              ); })}
            </div>
          </Section>

          {/* Stream readiness tools */}
          {(user && user.id) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16 }}>
              <StreamGoals isHost={true} currentTips={goalMetrics.tipTotal} currentSubs={goalMetrics.subCount} currentViewers={(activeRoom && activeRoom.viewer_count) || 0} />
              <ZEGOStreamHealthCard roomId={activeRoomId} />
              <GuestStreamingPermissions participant={null} isHost={true} onPermissionChange={function() {}} />
              <SpotlightBanner communityId={userCommunityId} isAdmin={false} />
              <StreamMetadataEditor />
              <CameraSourcePicker onSourceSelected={function() {}} currentDeviceId={null} />
              <GreenroomQueue roomId={activeRoomId} isHost={true} />
            </div>
          )}

          {/* Submit */}
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={function() { return window.history.back(); }}
              className="flex-1 py-3 rounded-xl font-black uppercase text-sm"
              style={{ background: 'transparent', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.5)', ...T }}>
              Cancel
            </button>
            <button type="submit" disabled={createRoomMutation.isPending}
              className="flex-1 py-3 rounded-xl font-black uppercase text-sm"
              style={{ background: createRoomMutation.isPending ? 'rgba(128,0,32,0.3)' : `linear-gradient(90deg, ${CRIMSON}, ${GOLD})`, border: 'none', color: createRoomMutation.isPending ? 'rgba(255,255,255,0.4)' : '#000', cursor: createRoomMutation.isPending ? 'default' : 'pointer', ...T }}>
              {createRoomMutation.isPending ? 'Creating…' : formData.status === 'live' ? '🔴 Create & Go Live' : '📅 Schedule Room'}
            </button>
          </div>
        </form>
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
      <BackgroundCustomizer />
    </div>
  );
}