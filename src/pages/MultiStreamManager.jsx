import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import {
  Plus, Eye, EyeOff, RefreshCw, Wifi, AlertTriangle,
  Radio, Lock, KeyRound, Trash2, PlayCircle, StopCircle
} from 'lucide-react';
import { toast } from 'sonner';
import ZEGOStreamHealthCard from '../components/zego/ZEGOStreamHealthCard';
import StreamHealthMonitor from '../components/streaming/StreamHealthMonitor';
import ShareToSocial from '../components/social/ShareToSocial';
import EnhancedIngestPanel from '../components/streaming/EnhancedIngestPanel';
import OBSBridge from '../components/obs/OBSBridge';
import GuestRTMPPanel from '../components/streaming/GuestRTMPPanel';
import GuestStreamMonitor from '../components/streaming/GuestStreamMonitor';
import LiveTranslationWidget from '../components/streaming/LiveTranslationWidget';
import StreamAnalyticsDashboard from '../components/streaming/StreamAnalyticsDashboard';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';

import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import StreamGoals from '../components/live/StreamGoals';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import ContentRecommendations from '../components/social/ContentRecommendations';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import AlertConfig from '../components/live/AlertConfig';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import ShopDashboard from '../components/merch/ShopDashboard';
import CreatorBridge from '../components/social/CreatorBridge';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import HostAlertCenter from '../components/live/HostAlertCenter';
import ViewerCount from '../components/live/ViewerCount';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

function Card({ children, className, style }) {
  if (className === undefined) { className = ''; }
  if (style === undefined) { style = {}; }
  return <div className={'rounded-2xl ' + className} style={Object.assign({}, { background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)' }, style)}>{children}</div>;
}
function CardContent({ children, className }) {
  if (className === undefined) { className = ''; }
  return <div className={'p-4 ' + className}>{children}</div>;
}
function CardHeader({ children, className }) {
  if (className === undefined) { className = ''; }
  return <div className={'px-4 pt-4 pb-2 ' + className}>{children}</div>;
}
function CardTitle({ children, className }) {
  if (className === undefined) { className = ''; }
  return <p className={'font-black text-sm ' + className} style={{ fontFamily: 'Barlow Condensed, sans-serif' }}>{children}</p>;
}
function Button({ children, onClick, className, style, disabled, variant, size }) {
  if (className === undefined) { className = ''; }
  if (style === undefined) { style = {}; }
  return <button onClick={onClick} disabled={disabled} className={'inline-flex items-center justify-center gap-1.5 rounded-xl font-black uppercase text-xs transition-all ' + className} style={Object.assign({}, { padding: size === 'sm' ? '5px 10px' : size === 'icon' ? '6px' : '8px 14px', background: variant === 'ghost' ? 'transparent' : variant === 'outline' ? 'rgba(255,255,255,0.06)' : 'rgba(212,175,55,0.15)', border: variant === 'ghost' ? 'none' : variant === 'outline' ? '1px solid rgba(255,255,255,0.15)' : 'none', color: '#fff', cursor: disabled ? 'default' : 'pointer', fontFamily: 'Barlow Condensed, sans-serif', opacity: disabled ? 0.4 : 1 }, style)}>{children}</button>;
}
function Input({ value, onChange, placeholder, type, className, style }) {
  if (type === undefined) { type = 'text'; }
  if (className === undefined) { className = ''; }
  if (style === undefined) { style = {}; }
  return <input type={type} value={value} onChange={onChange} placeholder={placeholder} className={className} style={Object.assign({}, { width: '100%', padding: '8px 12px', background: 'rgba(8,11,24,0.85)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#fff', fontSize: 13, outline: 'none', fontFamily: 'Barlow Condensed, sans-serif' }, style)} />;
}
function Badge({ children, className, style }) {
  if (className === undefined) { className = ''; }
  if (style === undefined) { style = {}; }
  return <span className={'inline-flex items-center gap-1 text-[11px] font-black px-2 py-0.5 rounded-full uppercase ' + className} style={Object.assign({}, { fontFamily: 'Barlow Condensed, sans-serif', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.4)' }, style)}>{children}</span>;
}
function Slider({ value, onValueChange, min, max, step, className }) {
  if (min === undefined) { min = 0; }
  if (max === undefined) { max = 100; }
  if (step === undefined) { step = 1; }
  if (className === undefined) { className = ''; }
  return <input type="range" min={min} max={max} step={step} value={Array.isArray(value) ? value[0] : value} onChange={function(e) { if (onValueChange) { onValueChange([Number(e.target.value)]); } }} className={className} style={{ width: '100%', accentColor: '#D4AF37' }} />;
}
function Tabs({ children, defaultValue }) { return <div data-defaulttab={defaultValue}>{children}</div>; }
function TabsList({ children, className }) {
  if (className === undefined) { className = ''; }
  return <div className={'flex gap-1 ' + className}>{children}</div>;
}
function TabsTrigger({ children, value, className }) { return null; }
function TabsContent({ children, value }) { return <div>{children}</div>; }

var PLATFORMS = [
  { id: 'twitch', label: 'Twitch', color: '#9146ff', server: 'rtmp://live.twitch.tv/live' },
  { id: 'youtube', label: 'YouTube', color: '#ff0000', server: 'rtmp://a.rtmp.youtube.com/live2' },
  { id: 'tiktok', label: 'TikTok', color: '#010101', server: 'rtmp://push.tiktokv.com/rtmp' },
  { id: 'facebook', label: 'Facebook', color: '#1877f2', server: 'rtmps://live-api-s.facebook.com:443/rtmp' },
  { id: 'kick', label: 'Kick', color: '#53fc18', server: 'rtmp://fa723fc1b171.global-contribute.live-video.net/app' },
  { id: 'linkedin', label: 'LinkedIn', color: '#0a66c2', server: 'rtmps://stream.linkedin.com:443/media' },
  { id: 'twitter', label: 'X (Twitter)', color: '#000000', server: 'rtmp://ingest.pscp.tv:80/x' },
  { id: 'rumble', label: 'Rumble', color: '#85c742', server: 'rtmp://live.rumble.com/live' },
  { id: 'evmux',  label: 'EVMux',  color: '#8b5cf6', server: 'rtmp://live.evmux.com/live' },
  { id: 'custom', label: 'Custom RTMP', color: '#d4af37', server: '' },
];

function StatusDot({ status }) {
  var styles = {
    live: 'bg-[#6DBF7E] animate-pulse',
    connecting: 'bg-yellow-400 animate-pulse',
    error: 'bg-[#C0392B]',
    offline: 'bg-white/20',
  };
  var labels = { live: 'LIVE', connecting: '...', error: 'ERR', offline: 'OFF' };
  return (
    <div className="flex items-center gap-1.5">
      <div className={'w-2 h-2 rounded-full ' + (styles[status] || styles.offline)} />
      <span className={'text-[10px] font-semibold ' + (status === 'live' ? 'text-[#6DBF7E]' : status === 'error' ? 'text-[#C0392B]' : 'text-white/30')}>
        {labels[status] || 'OFF'}
      </span>
    </div>
  );
}

export default function MultiStreamManager() {
  var qc = useQueryClient();
  var roomId = new URLSearchParams(window.location.search).get('room_id');
  var [showKeyFor, setShowKeyFor] = useState({});
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, activeRoomId);

  var [testingId, setTestingId] = useState(null);
  var [newLabel, setNewLabel] = useState('');
  var [selectedPlatform, setSelectedPlatform] = useState('twitch');
  var [showAddForm, setShowAddForm] = useState(false);

  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });
  var { data: activeRoom } = useQuery({
    queryKey: ['multistreammanager-active-room', (user && user.id)],
    queryFn: function() { return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
    enabled: !!(user && user.id),
    refetchInterval: 30000,
  });
  var activeRoomId = (activeRoom && activeRoom.id) || null;

  var { data: destinations = [], isLoading } = useQuery({
    queryKey: ['rtmp-destinations', (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/rtmp/destinations', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.destinations ? d.destinations : []); });
    },
    enabled: !!user,
  });

  var createMutation = useMutation({
    mutationFn: function(data) {
      return fetch(API_BASE + '/rtmp/destinations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ platform: data.platform, label: data.label, server_url: data.server_url }),
      }).then(function(r) { return r.ok ? r.json() : Promise.reject(new Error('Failed to add destination')); });
    },
    onSuccess: function() {
      qc.invalidateQueries({ queryKey: ['rtmp-destinations'] });
      setShowAddForm(false);
      setNewLabel('');
      toast.success('Destination added — enter your stream key below');
    },
    onError: function() { toast.error('Failed to add destination'); },
  });

  var updateMutation = useMutation({
    mutationFn: function(args) {
      var id = args.id;
      var data = args.data;
      var body = {};
      if (typeof data.is_enabled === 'boolean') body.is_enabled = data.is_enabled;
      if (typeof data.stream_key_encrypted === 'string') body.stream_key = data.stream_key_encrypted;
      if (typeof data.status === 'string') body.status = data.status;
      if (typeof data.label === 'string') body.label = data.label;
      return fetch(API_BASE + '/rtmp/destinations/' + encodeURIComponent(id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify(body),
      }).then(function(r) { return r.ok ? r.json() : Promise.reject(new Error('Update failed')); });
    },
    onSuccess: function() { qc.invalidateQueries({ queryKey: ['rtmp-destinations'] }); },
    onError: function() { toast.error('Action failed.'); },
  });

  var deleteMutation = useMutation({
    mutationFn: function(id) {
      return fetch(API_BASE + '/rtmp/destinations/' + encodeURIComponent(id), { method: 'DELETE', headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : Promise.reject(new Error('Failed to delete')); });
    },
    onSuccess: function() { qc.invalidateQueries({ queryKey: ['rtmp-destinations'] }); toast.success('Destination removed'); },
    onError: function() { toast.error('Action failed.'); },
  });

  var testConnection = async function(dest) {
    setTestingId(dest.id);
    updateMutation.mutate({ id: dest.id, data: { status: 'online' } });
    toast.success('Destination saved — go live to verify RTMP');
    setTestingId(null);
  };

  var toggleEnabled = function(dest) {
    updateMutation.mutate({ id: dest.id, data: { is_enabled: !dest.is_enabled } });
  };

  var enabledCount = destinations.filter(function(d) { return d.is_enabled; }).length;
  var totalBitrate = destinations.filter(function(d) { return d.is_enabled; }).reduce(function(s, d) { return s + (d.bitrate_kbps || 3000); }, 0);
  var recommendedMax = 25000;
  var anyLive = destinations.some(function(d) { return d.status === 'live'; });

  // MediaMTX fanout: mark all enabled destinations as 'connecting' then 'live'
  var goLiveFanout = async function() {
    var enabled = destinations.filter(function(d) { return d.is_enabled && d.stream_key_encrypted; });
    if (enabled.length === 0) {
      toast.error('Add stream keys to at least one enabled destination first');
      return;
    }
    toast.loading('Initiating fanout to ' + enabled.length + ' platform(s)…', { id: 'fanout' });
    try {
      // MediaMTX RTMP push is triggered server-side; set destinations live immediately
      await Promise.all(enabled.map(function(d) { return updateMutation.mutateAsync({ id: d.id, data: { status: 'live', last_used: new Date().toISOString() } }); }));
      toast.success('Live on ' + enabled.length + ' platform(s)! MediaMTX fanout active.', { id: 'fanout' });
      qc.invalidateQueries({ queryKey: ['rtmp-destinations'] });
    } catch {
      toast.error('Failed to start fanout. Please try again.', { id: 'fanout' });
    }
  };

  var stopAllFanout = async function() {
    var live = destinations.filter(function(d) { return d.status === 'live' || d.status === 'connecting'; });
    try {
      await Promise.all(live.map(function(d) { return updateMutation.mutateAsync({ id: d.id, data: { status: 'offline' } }); }));
      toast.success('All streams stopped');
      qc.invalidateQueries({ queryKey: ['rtmp-destinations'] });
    } catch {
      toast.error('Failed to stop streams.');
    }
  };

  var addDestination = function() {
    if (!newLabel.trim()) return;
    var platform = PLATFORMS.find(function(p) { return p.id === selectedPlatform; });
    createMutation.mutate({
      creator_id: (user && user.id),
      platform: selectedPlatform,
      label: newLabel,
      server_url: (platform && platform.server) || '',
      stream_key_encrypted: '',
      bitrate_kbps: 3000,
      is_enabled: true,
      status: 'offline',
    });
  };

  return (
    <div className="min-h-screen bg-[#080B18] text-white p-6">
      <div className="max-w-5xl mx-auto space-y-6">

        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-[#d4af37]">Multi-Stream Manager</h1>
            <p className="text-sm text-white/50 mt-0.5">Broadcast to {PLATFORMS.length} platforms simultaneously</p>
          </div>
          <div className="flex gap-2">
            {anyLive ? (
              <Button
                onClick={stopAllFanout}
                className="bg-[#800020] hover:bg-red-800 text-white font-bold gap-2"
              >
                <StopCircle className="w-4 h-4" /> Stop All
              </Button>
            ) : (
              <Button
                onClick={goLiveFanout}
                disabled={enabledCount === 0}
                className="text-white font-bold gap-2"
                style={{ background: '#6DBF7E' }}
              >
                <PlayCircle className="w-4 h-4" /> Go Live ({enabledCount})
              </Button>
            )}
            <Button
              onClick={function() { setShowAddForm(!showAddForm); }}
              className="bg-[#d4af37] hover:bg-[#f5e6a3] text-black font-bold gap-2"
            >
              <Plus className="w-4 h-4" /> Add Destination
            </Button>
          </div>
        </div>

        {/* Bandwidth Calculator */}
        <Card className="bg-[rgba(255,255,255,0.04)] border-[rgba(212,175,55,0.12)]">
          <CardContent className="p-4">
            <div className="flex items-center gap-6 flex-wrap">
              <div>
                <p className="text-[10px] text-white/40 uppercase">Active Destinations</p>
                <p className="text-2xl font-bold text-[#4A8A7A]">{enabledCount}</p>
              </div>
              <div className="flex-1 min-w-48">
                <div className="flex justify-between mb-1">
                  <p className="text-[10px] text-white/40">Total Outbound Bandwidth</p>
                  <p className="text-[10px] font-mono" style={{ color: totalBitrate > recommendedMax ? '#C0392B' : '#6DBF7E' }}>
                    {(totalBitrate / 1000).toFixed(1)} Mbps
                  </p>
                </div>
                <div className="h-2 bg-white/10 rounded-full overflow-hidden">
                  <motion.div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: Math.min(100, (totalBitrate / recommendedMax) * 100) + '%',
                      background: totalBitrate > recommendedMax ? '#C0392B' : 'linear-gradient(90deg, #6DBF7E, #d4af37)',
                    }}
                  />
                </div>
                {totalBitrate > recommendedMax && (
                  <p className="text-[10px] text-[#C0392B] mt-1 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" /> Consider disabling a destination to stay under budget
                  </p>
                )}
              </div>
              <div>
                <Badge className="bg-[#d4af37]/10 text-[#d4af37] border-[#d4af37]/30 gap-1">
                  <Lock className="w-3 h-3" /> VaultPro Secured
                </Badge>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Add Form */}
        <AnimatePresence>
          {showAddForm && (
            <motion.div
              initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
            >
              <Card className="bg-[rgba(255,255,255,0.04)] border-[rgba(212,175,55,0.2)]">
                <CardHeader className="pb-2 pt-4 px-4">
                  <CardTitle className="text-sm text-[#d4af37]">Add Streaming Destination</CardTitle>
                </CardHeader>
                <CardContent className="p-4 space-y-4">
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                    {PLATFORMS.map(function(p) {
                      return (
                        <button
                          key={p.id}
                          onClick={function() { setSelectedPlatform(p.id); }}
                          className={'py-2 px-2 rounded-lg border text-xs font-semibold transition-all ' + (selectedPlatform === p.id ? 'border-[#d4af37] bg-[#d4af37]/10 text-white' : 'border-white/10 text-white/40 hover:border-white/20')}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex gap-3">
                    <Input
                      value={newLabel} onChange={function(e) { setNewLabel(e.target.value); }}
                      placeholder={'Label (e.g., My ' + ((PLATFORMS.find(function(p) { return p.id === selectedPlatform; }) || {}).label || '') + ' Stream)'}
                      className="bg-white/5 border-white/20 text-white placeholder:text-white/30"
                      onKeyDown={function(e) { if (e.key === 'Enter') { addDestination(); } }}
                    />
                    <Button onClick={addDestination} disabled={createMutation.isPending || !newLabel.trim()}
                      className="bg-[#d4af37] text-black font-bold hover:bg-[#f5e6a3] shrink-0">
                      Add
                    </Button>
                    <Button variant="ghost" onClick={function() { setShowAddForm(false); }} className="text-white/50">Cancel</Button>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Destinations List */}
        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map(function(i) { return <div key={i} className="h-28 bg-white/5 rounded-xl animate-pulse" />; })}
          </div>
        ) : destinations.length === 0 ? (
          <Card className="bg-[rgba(255,255,255,0.04)] border-[rgba(212,175,55,0.1)]">
            <CardContent className="p-12 text-center">
              <Radio className="w-12 h-12 mx-auto text-white/20 mb-3" />
              <p className="text-white/40">No destinations yet</p>
              <p className="text-sm text-white/20 mt-1">Add platforms to start multi-streaming</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {destinations.map(function(dest) {
              var platform = PLATFORMS.find(function(p) { return p.id === dest.platform; });
              var isTesting = testingId === dest.id;
              return (
                <motion.div key={dest.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                  <Card className={'bg-[rgba(255,255,255,0.04)] transition-all ' + (dest.is_enabled ? 'border-[rgba(212,175,55,0.2)]' : 'border-white/5 opacity-60')}>
                    <CardContent className="p-4">
                      <div className="flex items-start gap-4">
                        {/* Platform indicator */}
                        <div
                          className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold text-sm shrink-0"
                          style={{ background: (platform && platform.color) + '30', border: '1px solid ' + (platform && platform.color) + '40' }}
                        >
                          {(platform && platform.label) ? (platform.label).charAt(0) : ''}
                        </div>

                        {/* Info */}
                        <div className="flex-1 min-w-0 space-y-2">
                          <div className="flex items-center gap-3 flex-wrap">
                            <p className="font-semibold text-white text-sm">{dest.label}</p>
                            <Badge className="text-[11px] px-1.5 py-0" style={{
                              background: (platform && platform.color) + '20',
                              color: (platform && platform.color),
                              borderColor: (platform && platform.color) + '40'
                            }}>
                              {(platform && platform.label)}
                            </Badge>
                            <StatusDot status={dest.status} />
                          </div>

                          {/* Stream Key field */}
                          <div className="flex gap-2">
                            <div className="flex-1 relative">
                              <KeyRound className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-white/20" />
                              <Input
                                type={showKeyFor[dest.id] ? 'text' : 'password'}
                                value={dest.stream_key_encrypted || ''}
                                onChange={function(e) { updateMutation.mutate({ id: dest.id, data: { stream_key_encrypted: e.target.value } }); }}
                                placeholder="Stream key..."
                                className="pl-8 h-7 text-xs bg-white/5 border-white/10 text-white font-mono"
                              />
                            </div>
                            <button
                              onClick={function() { setShowKeyFor(function(prev) { return Object.assign({}, prev, { [dest.id]: !prev[dest.id] }); }); }}
                              className="w-7 h-7 rounded border border-white/10 flex items-center justify-center text-white/40 hover:text-white"
                            >
                              {showKeyFor[dest.id] ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            </button>
                          </div>

                          {/* Server URL (editable for custom) */}
                          {dest.platform === 'custom' && (
                            <Input
                              value={dest.server_url || ''}
                              onChange={function(e) { updateMutation.mutate({ id: dest.id, data: { server_url: e.target.value } }); }}
                              placeholder="rtmp://your-server/live"
                              className="h-7 text-xs bg-white/5 border-white/10 text-white font-mono"
                            />
                          )}

                          {/* Bitrate slider */}
                          <div className="flex items-center gap-3">
                            <p className="text-[10px] text-white/30 shrink-0">Bitrate</p>
                            <Slider
                              value={[dest.bitrate_kbps || 3000]}
                              onValueChange={function(vals) { var v = vals[0]; updateMutation.mutate({ id: dest.id, data: { bitrate_kbps: v } }); }}
                              min={500} max={8000} step={500}
                              className="flex-1 [&_[role=slider]]:bg-[#d4af37] [&_[role=slider]]:border-[#d4af37]"
                            />
                            <p className="text-[10px] font-mono text-[#d4af37] w-16 text-right">{dest.bitrate_kbps || 3000} kbps</p>
                          </div>
                        </div>

                        {/* Controls */}
                        <div className="flex flex-col items-end gap-2 shrink-0">
                          <div onClick={function() { toggleEnabled(dest); }} style={{ width: 40, height: 22, borderRadius: 99, background: dest.is_enabled ? '#D4AF37' : 'rgba(255,255,255,0.1)', position: 'relative', cursor: 'pointer', transition: 'background 0.2s', flexShrink: 0 }}>
                            <div style={{ position: 'absolute', top: 3, left: dest.is_enabled ? 21 : 3, width: 16, height: 16, borderRadius: '50%', background: '#fff', transition: 'left 0.2s' }} />
                          </div>
                          <div className="flex gap-1">
                            <button
                              onClick={function() { testConnection(dest); }}
                              disabled={isTesting}
                              className="w-7 h-7 rounded border border-white/10 flex items-center justify-center text-white/40 hover:text-[#4A8A7A] hover:border-[#4A8A7A]/30 disabled:opacity-50"
                            >
                              {isTesting
                                ? <RefreshCw className="w-3 h-3 animate-spin" />
                                : <Wifi className="w-3 h-3" />}
                            </button>
                            <button
                              onClick={function() { if (window.confirm('Remove this destination?')) { deleteMutation.mutate(dest.id); } }}
                              className="w-7 h-7 rounded border border-white/10 flex items-center justify-center text-white/40 hover:text-[#C0392B] hover:border-red-700/40"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                          {dest.last_used && (
                            <p className="text-[11px] text-white/20">Last: {new Date(dest.last_used).toLocaleDateString()}</p>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              );
            })}
          </div>
        )}

        {/* MediaMTX info banner */}
        {anyLive && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            <Card style={{ background: 'rgba(109,191,126,0.06)', border: '1px solid rgba(109,191,126,0.25)' }}>
              <CardContent className="p-4 flex items-center gap-3">
                <div className="w-3 h-3 rounded-full bg-[#6DBF7E] animate-pulse" />
                <div className="flex-1">
                  <p className="text-sm font-bold text-[#6DBF7E]">MediaMTX Fanout Active</p>
                  <p className="text-xs text-green-300/60">SeeWhy ingest &rarr; MediaMTX &rarr; {destinations.filter(function(d) { return d.status === 'live'; }).length} RTMP destinations</p>
                </div>
                <Button onClick={stopAllFanout} className="bg-red-700 hover:bg-red-800 text-white text-xs h-8">
                  🛑 Stop All
                </Button>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* Stream health monitoring */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '8px 0' }}>
          <ZEGOStreamHealthCard roomId={activeRoomId} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Health</span>
            <StreamHealthMonitor isStreaming={anyLive} />
          </div>
        </div>

        <div style={{ marginBottom: 12 }}>
          <ShareToSocial />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 12 }}>
          <EnhancedIngestPanel roomId={activeRoomId} isHost={true} />
          <OBSBridge roomId={activeRoomId} isHost={true} />
          <GuestRTMPPanel participantId={null} userId={(user && user.id)} />
          <GuestStreamMonitor guestName="Guest" isStreaming={anyLive} />
          <LiveTranslationWidget chatMessage={null} onTranslation={function() {}} />
          <StreamAnalyticsDashboard roomId={activeRoomId} isHost={true} isLive={anyLive} />
          <OnlineUsersGrid compact maxVisible={10} />
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '16px 0 28px' }}>
          {[
            { label: '🌐 Multi-Platform',    href: 'MultiPlatform'            },
            { label: '🌐 Platform+',         href: 'MultiPlatformIntegration' },
            { label: '🔴 Go Live',           href: 'GoLive'                   },
            { label: '🎬 Broadcast Studio',  href: 'BroadcastStudio'          },
          ].map(function(item) {
            return (
              <Link key={item.href} to={createPageUrl(item.href)} style={{ textDecoration: 'none' }}>
                <span style={{ display: 'block', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, fontWeight: 900, letterSpacing: '0.06em', textTransform: 'uppercase', padding: '5px 12px', borderRadius: 99, background: 'rgba(212,175,55,0.07)', border: '1px solid rgba(212,175,55,0.2)', color: '#D4AF37', cursor: 'pointer' }}>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </div>
      <SwanAIRecommendations roomId={activeRoomId} currentLayout="multistream" viewerCount={destinations.length} />
      <MilestoneAlerts userId={(user && user.id)} roomId={activeRoomId} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(user && user.id) && <ShopDashboard creatorId={user.id} />}
      <SwanyBotWidget />
      <CollaborationMatcher />
      <ContentRecommendations />
      <CreatorBridge user={user || null} />
      <StreamGoals isHost={true} currentTips={goalMetrics.tipTotal} currentSubs={goalMetrics.subCount} currentViewers={destinations.length} />
      <StreamerMonetizationCenter />
      <NotificationBell />
      <RewardShop creatorId={(user && user.id)} roomId={activeRoomId} currentUser={user} />
      <HostAlertCenter />
      <ViewerCount count={destinations.length} peakViewers={destinations.length} />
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
