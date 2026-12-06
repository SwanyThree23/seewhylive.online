import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2, RefreshCw, AlertTriangle, CheckCircle, Layers, Clock } from 'lucide-react';
import { toast } from 'sonner';
import AnalyticsOverview from '../components/dashboard/AnalyticsOverview';
import SpotlightBanner from '../components/community/SpotlightBanner';
import BitratePresets from '../components/streaming/BitratePresets';
import StreamingPresets from '../components/streaming/StreamingPresets';
import GreenroomQueue from '../components/streaming/GreenroomQueue';
import StreamHealthDashboard from '../components/streaming/StreamHealthDashboard';
import AIModeration from '../components/live/AIModeration';
import GreenroomWaitlistPanel from '../components/greenroom/GreenroomWaitlistPanel';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import ContentRecommendations from '../components/social/ContentRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import SwanAIRecommendations from '../components/live/SwanAIRecommendations';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var BG = '#080B18';
var GOLD = '#D4AF37';
var CRIMSON = '#800020';
var AMBER = '#D4854A';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };

var AGE_OPTIONS = [
  { label: '1 day', days: 1 },
  { label: '3 days', days: 3 },
  { label: '7 days', days: 7 },
  { label: '14 days', days: 14 },
  { label: '30 days', days: 30 },
];

export default function StageCleanupPage() {
  var qc = useQueryClient();
  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); }});
  var { data: activeRoom } = useQuery({
    queryKey: ['activeRoom', (user && user.id)],
    queryFn: function() { return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
    enabled: !!(user && user.id),
    refetchInterval: 30000,
  });
  var activeRoomId = (activeRoom && activeRoom.id) || null;
  var roomId = activeRoomId;
  var { data: userCommunity } = useQuery({
    queryKey: ['userCommunity', (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!(user && user.id),
  });
  var userCommunityId = (userCommunity && userCommunity.id) || null;
  var [ageDays, setAgeDays] = useState(7);
  var [deletedCount, setDeletedCount] = useState(0);

  var { data: stages = [], isLoading, refetch } = useQuery({
    queryKey: ['all-stages'],
    queryFn: function() {
      return fetch(API_BASE + '/streams/live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.streams ? d.streams : []); });
    },
  });

  var { data: rooms = [] } = useQuery({
    queryKey: ['all-rooms-cleanup'],
    queryFn: function() {
      return fetch(API_BASE + '/streams/live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.streams ? d.streams : []); });
    },
  });

  var roomMap = Object.fromEntries(rooms.map(function(r) { return [r.id, r]; }));
  var cutoff = new Date(Date.now() - ageDays * 24 * 60 * 60 * 1000);

  var ghostStages = stages.filter(function(stage) {
    var createdAt = new Date(stage.created_date);
    if (createdAt >= cutoff) return false;
    var room = roomMap[stage.room_id];
    return !room || room.status === 'ended' || !stage.is_active;
  });

  var deleteMutation = useMutation({
    mutationFn: async function(ids) {
      await Promise.all(ids.map(function(id) { return fetch(API_BASE + '/streams/' + encodeURIComponent(id), { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ status: 'ended' }) }).then(function(r) { return r.ok ? r.json() : { ok: false }; }); }));
      return ids.length;
    },
    onSuccess: function(count) {
      setDeletedCount(function(prev) { return prev + count; });
      toast.success(`Deleted ${count} ghost stage${count !== 1 ? 's' : ''}.`);
      qc.invalidateQueries(['all-stages']);
    },
    onError: function() { return toast.error('Cleanup failed. Please try again.'); },
  });

  var getRoomStatus = function(roomId) {
    var room = roomMap[roomId];
    if (!room) return { label: 'Room Deleted', color: '#C0392B' };
    if (room.status === 'ended') return { label: 'Room Ended', color: AMBER };
    return { label: room.status, color: 'rgba(255,255,255,0.5)' };
  };

  return (
    <div className="min-h-screen pb-10" style={{ background: BG }}>
      {/* Header */}
      <div className="sticky top-0 z-20 px-4 py-4 md:px-8 border-b flex items-center justify-between flex-wrap gap-3"
        style={{ borderColor: 'rgba(212,175,55,0.12)', background: 'rgba(8,11,24,0.97)', backdropFilter: 'blur(12px)' }}>
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: 'rgba(212,133,74,0.12)', border: '1px solid rgba(212,133,74,0.2)' }}>
            <Layers className="w-5 h-5" style={{ color: AMBER }} />
          </div>
          <div>
            <h1 className="text-xl font-black text-white leading-none" style={T}>Stage Cleanup</h1>
            <p className="text-[11px] mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>Remove ghost and orphaned stages</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={function() { return refetch(); }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl font-black uppercase text-xs"
            style={{ ...T, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.5)', cursor: 'pointer' }}>
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <button
            disabled={ghostStages.length === 0 || deleteMutation.isPending}
            onClick={function() { return deleteMutation.mutate(ghostStages.map(function(s) { return s.id; })); }}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-black uppercase text-xs"
            style={{ ...T, background: ghostStages.length === 0 ? 'rgba(192,57,43,0.06)' : 'rgba(192,57,43,0.15)', border: '1px solid rgba(192,57,43,0.3)', color: '#C0392B', cursor: ghostStages.length === 0 || deleteMutation.isPending ? 'not-allowed' : 'pointer', opacity: ghostStages.length === 0 || deleteMutation.isPending ? 0.5 : 1 }}>
            <Trash2 className="w-3.5 h-3.5" /> Delete All ({ghostStages.length})
          </button>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 md:px-6 py-6 space-y-5">
        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: 'Total Stages', value: stages.length, icon: Layers, color: GOLD },
            { label: 'Ghost / Orphaned', value: ghostStages.length, icon: AlertTriangle, color: AMBER },
            { label: 'Active Stages', value: stages.filter(function(s) { return s.is_active; }).length, icon: CheckCircle, color: '#6DBF7E' },
            { label: 'Cleaned Up', value: deletedCount, icon: Trash2, color: 'rgba(255,255,255,0.35)' },
          ].map(function({ label, value, icon: Icon, color }) { return (
            <div key={label} className="p-4 rounded-2xl text-center" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.08)' }}>
              <Icon className="w-5 h-5 mx-auto mb-1" style={{ color }} />
              <p className="text-2xl font-black" style={{ color, fontFamily: 'Orbitron, monospace' }}>{value}</p>
              <p className="text-[10px] font-black uppercase mt-0.5" style={{ ...T, color: 'rgba(255,255,255,0.3)' }}>{label}</p>
            </div>
          ); })}
        </div>

        {/* Age filter */}
        <div className="p-4 rounded-2xl flex items-center flex-wrap gap-3" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.08)' }}>
          <Clock className="w-4 h-4 shrink-0" style={{ color: GOLD }} />
          <span className="text-sm font-black text-white" style={T}>Show stages older than:</span>
          <div className="flex gap-2 flex-wrap">
            {AGE_OPTIONS.map(function(o) { return (
              <button key={o.days} onClick={function() { return setAgeDays(o.days); }}
                className="px-3 py-1.5 rounded-lg text-[11px] font-black uppercase"
                style={{ ...T, background: ageDays === o.days ? 'rgba(212,175,55,0.12)' : 'rgba(255,255,255,0.04)', border: `1px solid ${ageDays === o.days ? 'rgba(212,175,55,0.3)' : 'rgba(255,255,255,0.08)'}`, color: ageDays === o.days ? GOLD : 'rgba(255,255,255,0.4)', cursor: 'pointer' }}>
                {o.label}
              </button>
            ); })}
          </div>
          <span className="ml-auto text-[10px] font-black uppercase px-2 py-0.5 rounded-full"
            style={{ ...T, background: ghostStages.length > 0 ? 'rgba(212,133,74,0.12)' : 'rgba(109,191,126,0.08)', border: `1px solid ${ghostStages.length > 0 ? 'rgba(212,133,74,0.3)' : 'rgba(109,191,126,0.2)'}`, color: ghostStages.length > 0 ? AMBER : '#6DBF7E' }}>
            {ghostStages.length} ghost stage{ghostStages.length !== 1 ? 's' : ''} found
          </span>
        </div>

        {/* Ghost Stage List */}
        {isLoading ? (
          <div className="flex justify-center py-16">
            <div className="w-8 h-8 rounded-full animate-spin" style={{ border: `2px solid ${GOLD}`, borderTopColor: 'transparent' }} />
          </div>
        ) : ghostStages.length === 0 ? (
          <div style={{ background:'rgba(13,6,24,0.9)', border:'1px solid rgba(212,175,55,0.1)', borderRadius:16, padding:20 }}>
            <div style={{ padding:'64px 0', textAlign:'center' }} className="space-y-3">
              <CheckCircle className="w-14 h-14 mx-auto text-[#6DBF7E]" />
              <p className="text-lg font-semibold">All clean!</p>
              <p className="text-sm text-muted-foreground">No ghost stages older than {ageDays} day{ageDays !== 1 ? 's' : ''} found.</p>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {ghostStages.map(function(stage) {
              var { label, color } = getRoomStatus(stage.room_id);
              var room = roomMap[stage.room_id];
              var ageDays2 = Math.floor((Date.now() - new Date(stage.created_date)) / 86400000);
              return (
                <div key={stage.id} className="p-4 rounded-2xl" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,133,74,0.15)' }}>
                  <div className="flex items-center justify-between gap-4 flex-wrap">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <span className="font-black text-sm text-white truncate" style={T}>{stage.name}</span>
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full uppercase"
                          style={{ ...T, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.5)' }}>{stage.type}</span>
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full uppercase"
                          style={{ ...T, background: `${color}18`, border: `1px solid ${color}40`, color }}>{label}</span>
                        {!stage.is_active && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full uppercase"
                            style={{ ...T, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.3)' }}>Inactive</span>
                        )}
                      </div>
                      <div className="flex gap-4 flex-wrap" style={{ color: 'rgba(255,255,255,0.35)', fontSize: 11 }}>
                        <span>Room: {(room && room.title) || 'Deleted'}</span>
                        <span>Created: {new Date(stage.created_date).toLocaleDateString()}</span>
                        <span>Age: {ageDays2}d</span>
                      </div>
                    </div>
                    <button
                      onClick={function() { return deleteMutation.mutate([stage.id]); }}
                      disabled={deleteMutation.isPending}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-black uppercase text-xs shrink-0"
                      style={{ ...T, background: 'rgba(192,57,43,0.08)', border: '1px solid rgba(192,57,43,0.25)', color: '#C0392B', cursor: deleteMutation.isPending ? 'not-allowed' : 'pointer', opacity: deleteMutation.isPending ? 0.5 : 1 }}>
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div style={{ marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <AnalyticsOverview creatorId={(user && user.id)} timeRange="7d" />
          <SpotlightBanner communityId={userCommunityId} isAdmin={false} />
          <BitratePresets onPresetSelect={function() {}} selectedPreset={null} />
          <StreamingPresets onPresetSelect={function() {}} currentPreset={null} />
          <GreenroomQueue roomId={activeRoomId} hostId={(user && user.id)} onApprove={function() {}} />
          <StreamHealthDashboard isLive={!!activeRoomId} />
          <AIModeration roomId={activeRoomId} isHost={true} />
          <GreenroomWaitlistPanel roomId={activeRoomId} currentUser={user} onAdmit={function() {}} />
          <OnlineUsersGrid compact maxVisible={10} />
          <ContentRecommendations />
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '8px 0 28px' }}>
          {[
            { label: '← Admin Dashboard', href: 'AdminDashboard' },
            { label: '🛡 AI Moderation',  href: 'AIModeration'  },
            { label: '🚦 Infra Ref',      href: 'StreamInfraRef' },
          ].map(function(item) { return (
            <Link key={item.href} to={createPageUrl(item.href)} style={{ textDecoration: 'none' }}>
              <span style={{ display: 'block', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, fontWeight: 900, letterSpacing: '0.06em', textTransform: 'uppercase', padding: '5px 12px', borderRadius: 99, background: 'rgba(212,175,55,0.07)', border: '1px solid rgba(212,175,55,0.2)', color: '#D4AF37', cursor: 'pointer' }}>{item.label}</span>
            </Link>
          ); })}
        </div>
      </div>
        <MilestoneAlerts userId={(user && user.id)} roomId={roomId} />
        <SwanAIRecommendations roomId={roomId} currentLayout="default" viewerCount={0} />
    </div>
  );
}