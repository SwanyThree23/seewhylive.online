import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Shield, AlertTriangle, CheckCircle, XCircle, Eye, Zap, RefreshCw, MessageSquare } from 'lucide-react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import { toast } from 'sonner';
import ModerationAppealPanel from '../components/live/ModerationAppealPanel';
import ReportsManager from '../components/admin/ReportsManager';
import SpotlightBanner from '../components/community/SpotlightBanner';
import AnnouncementScheduler from '../components/admin/AnnouncementScheduler';
import ReportModal from '../components/moderation/ReportModal';
import AIModeration from '../components/live/AIModeration';
import HostAlertCenter from '../components/live/HostAlertCenter';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import StreamHealthDashboard from '../components/streaming/StreamHealthDashboard';
import EngagementBadgesDisplay from '../components/live/EngagementBadgesDisplay';
import AnnouncementPanel from '../components/community/AnnouncementPanel';


import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import AlertConfig from '../components/live/AlertConfig';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import ShopDashboard from '../components/merch/ShopDashboard';
import CreatorBridge from '../components/social/CreatorBridge';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import ContentRecommendations from '../components/social/ContentRecommendations';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var BG = '#080B18';
var GOLD = '#D4AF37';
var CRIMSON = '#800020';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };

var VIOLATION_STYLE = {
  spam:         { bg: 'rgba(212,175,55,0.1)',   border: 'rgba(212,175,55,0.3)',   color: '#D4AF37' },
  harassment:   { bg: 'rgba(192,57,43,0.1)',   border: 'rgba(192,57,43,0.3)',   color: '#C0392B' },
  hate_speech:  { bg: 'rgba(192,57,43,0.1)',  border: 'rgba(192,57,43,0.3)',  color: '#C0392B' },
  inappropriate:{ bg: 'rgba(212,175,55,0.1)',  border: 'rgba(212,175,55,0.3)',  color: GOLD },
  safe:         { bg: 'rgba(109,191,126,0.08)',  border: 'rgba(109,191,126,0.25)', color: '#6DBF7E' },
};

var TABS = ['pending', 'reviewed', 'insights'];

export default function AIModerationPage() {
  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });
  var queryClient = useQueryClient();
  var roomId = new URLSearchParams(window.location.search).get('room_id');
  var [isScanning, setIsScanning] = useState(false);
  var [scanProgress, setScanProgress] = useState(0);
  var [activeTab, setActiveTab] = useState('pending');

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

  var { data: moderations = [] } = useQuery({
    queryKey: ['moderations'],
    queryFn: function() {
      return fetch(API_BASE + '/moderation/bans', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; })
        .then(function(d) { return Array.isArray(d) ? d : []; });
    },
  });

  var reviewMutation = useMutation({
    mutationFn: async function(args) {
      var id = args.id; var decision = args.decision; var action = args.action;
      return await fetch(API_BASE + '/moderation/ban', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ content_id: id, decision: decision, action: action }),
      }).then(function(r) { return r.ok ? r.json() : {}; });
    },
    onSuccess: function() {
      toast.success('Review submitted');
      queryClient.invalidateQueries({ queryKey: ['moderations'] });
    },
    onError: function() { toast.error('Action failed.'); },
  });

  var handleAIScan = async function() {
    setIsScanning(true);
    setScanProgress(10);
    try {
      var messages = await fetch(API_BASE + '/chat/history?roomId=' + (activeRoomId || '') + '&limit=200', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : []; }).catch(function() { return []; });
      setScanProgress(30);
      if (messages.length === 0) { toast.info('No messages to scan yet.'); setIsScanning(false); setScanProgress(0); return; }
      var scannedIds = new Set(moderations.map(function(m) { return m.content_id; }));
      var unscanned = messages.filter(function(m) { return !scannedIds.has(m.id); });
      if (unscanned.length === 0) { toast.info('All recent messages already scanned.'); setIsScanning(false); setScanProgress(0); return; }
      setScanProgress(50);
      var _modLines = unscanned.slice(0, 50).map(function(m) { return 'ID:' + m.id + ' User:' + (m.user_name || 'anon') + ' Msg:"' + m.content + '"'; }).join('\n');
      var _modR = await fetch(API_BASE + '/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ message: 'Analyze these chat messages for violations. Return JSON: { results: [{ id, violation_type: "safe"|"spam"|"hate_speech"|"harassment"|"explicit", ai_confidence: 0.0-1.0, ai_explanation: string }] }. Messages:\n' + _modLines, system: 'You are a content moderation AI for SeeWhy LIVE. Respond ONLY with valid JSON with a results array.' }) }).then(function(r) { return r.ok ? r.json() : {}; });
      var result; try { result = JSON.parse((_modR.text || '').replace(/```json\n?/g, '').replace(/```/g, '').trim()); } catch (_) { result = { results: [] }; }
      setScanProgress(80);
      var scanResults = (result && result.results) || [];
      var violations = scanResults.filter(function(r) { return r.violation_type !== 'safe'; });
      await fetch(API_BASE + '/notifications/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ message: 'AI scan: ' + scanResults.length + ' messages scanned, ' + violations.length + ' violation(s) found.' }),
      }).catch(function() {});
      setScanProgress(100);
      toast.success('Scanned ' + scanResults.length + ' messages — ' + violations.length + ' violation(s) found.');
      queryClient.invalidateQueries({ queryKey: ['moderations'] });
    } catch (err) {
      toast.error('AI scan failed. Please try again.');
    } finally {
      setIsScanning(false);
      setScanProgress(0);
    }
  };

  var flagged = moderations.filter(function(m) { return m.violation_type !== 'safe' && !m.reviewed_by; });
  var reviewed = moderations.filter(function(m) { return m.reviewed_by; });
  var stats = {
    total: moderations.length,
    pending: flagged.length,
    safe: moderations.filter(function(m) { return m.violation_type === 'safe'; }).length,
    violations: moderations.filter(function(m) { return m.violation_type !== 'safe'; }).length,
  };

  function ViolationBadge({ type }) {
    var s = VIOLATION_STYLE[type] || VIOLATION_STYLE.safe;
    return (
      <span className="text-[11px] font-black px-2 py-0.5 rounded-full uppercase"
        style={{ ...T, background: s.bg, border: '1px solid ' + s.border, color: s.color }}>
        {(type || '').replace('_', ' ')}
      </span>
    );
  }

  var tabLabels = { pending: 'Pending (' + flagged.length + ')', reviewed: 'Reviewed (' + reviewed.length + ')', insights: 'AI Insights' };

  return (
    <div className="min-h-screen pb-10" style={{ background: BG }}>
      {/* Header */}
      <div className="sticky top-0 z-20 px-4 py-4 md:px-8 flex items-center justify-between gap-3 border-b"
        style={{ borderColor: 'rgba(212,175,55,0.12)', background: 'rgba(8,11,24,0.97)', backdropFilter: 'blur(12px)' }}>
        <div className="flex items-center gap-3">
          <Link to={createPageUrl('AdminDashboard')} style={{ color: 'rgba(255,255,255,0.35)', fontSize: 11, fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, textDecoration: 'none', letterSpacing: '0.06em', marginRight: 4 }}>← Admin</Link>
          <Shield className="w-5 h-5" style={{ color: GOLD }} />
          <div>
            <h1 className="text-xl font-black text-white leading-none" style={T}>AI Moderation</h1>
            <p className="text-[11px] mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>Scan and review content for policy violations</p>
          </div>
        </div>
        <button onClick={handleAIScan} disabled={isScanning}
          className="flex items-center gap-2 px-4 py-2 rounded-xl font-black uppercase text-xs"
          style={{ background: isScanning ? 'rgba(128,0,32,0.3)' : 'linear-gradient(90deg, ' + CRIMSON + ', ' + GOLD + ')', border: 'none', color: isScanning ? 'rgba(255,255,255,0.3)' : '#000', cursor: isScanning ? 'default' : 'pointer', ...T }}>
          {isScanning ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
          {isScanning ? 'Scanning…' : 'Run AI Scan'}
        </button>
      </div>

      <div className="max-w-7xl mx-auto px-4 md:px-6 pt-6 space-y-5">
        {/* Scan progress */}
        {isScanning && (
          <div className="rounded-2xl p-4" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.12)' }}>
            <div className="flex items-center gap-2 mb-2 text-xs" style={{ color: 'rgba(255,255,255,0.5)', ...T }}>
              <MessageSquare className="w-4 h-4 animate-pulse" />
              Analyzing messages with AI…
            </div>
            <div className="rounded-full h-1.5 overflow-hidden" style={{ background: 'rgba(255,255,255,0.06)' }}>
              <div className="h-full rounded-full transition-all duration-500"
                style={{ width: scanProgress + '%', background: 'linear-gradient(90deg, ' + CRIMSON + ', ' + GOLD + ')' }} />
            </div>
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: 'Total Scanned', value: stats.total, icon: Shield, color: GOLD },
            { label: 'Pending Review', value: stats.pending, icon: AlertTriangle, color: '#ff6400' },
            { label: 'Safe Content', value: stats.safe, icon: CheckCircle, color: '#6DBF7E' },
            { label: 'Violations', value: stats.violations, icon: XCircle, color: '#C0392B' },
          ].map(function({ label, value, icon: Icon, color }) { return (
            <div key={label} className="rounded-2xl p-4 flex flex-col gap-2"
              style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.08)' }}>
              <div className="flex items-center gap-2">
                <Icon className="w-4 h-4" style={{ color }} />
                <span className="text-[10px] font-black uppercase" style={{ ...T, color: 'rgba(255,255,255,0.4)' }}>{label}</span>
              </div>
              <p className="text-3xl font-black" style={{ fontFamily: 'Orbitron, monospace', color }}>{value}</p>
            </div>
          ); })}
        </div>

        {/* Tabs */}
        <div className="flex border-b" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
          {TABS.map(function(t) { return (
            <button key={t} onClick={function() { setActiveTab(t); }}
              className="px-4 py-2.5 text-[10px] font-black uppercase border-b-2 transition-all"
              style={{ ...T, color: activeTab === t ? GOLD : 'rgba(255,255,255,0.35)', borderBottomColor: activeTab === t ? GOLD : 'transparent', background: 'transparent' }}>
              {tabLabels[t]}
            </button>
          ); })}
        </div>

        {/* Pending */}
        {activeTab === 'pending' && (
          flagged.length === 0 ? (
            <div className="text-center py-16" style={{ color: 'rgba(255,255,255,0.25)' }}>
              <CheckCircle className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p className="font-black uppercase text-sm" style={T}>
                {stats.total === 0 ? 'No content scanned yet. Click Run AI Scan to begin.' : 'All flagged content has been reviewed.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {flagged.map(function(mod) { return (
                <div key={mod.id} className="rounded-2xl p-4"
                  style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.08)' }}>
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2 flex-wrap">
                        <ViolationBadge type={mod.violation_type} />
                        <span className="text-[11px] font-black px-2 py-0.5 rounded-full uppercase"
                          style={{ ...T, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', color: 'rgba(255,255,255,0.45)' }}>
                          {((mod.ai_confidence || 0) * 100).toFixed(0)}% confidence
                        </span>
                        <span className="text-[11px] font-black px-2 py-0.5 rounded-full uppercase"
                          style={{ ...T, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.3)' }}>
                          {mod.content_type}
                        </span>
                      </div>
                      {mod.ai_explanation && (
                        <p className="text-xs italic mb-2" style={{ color: 'rgba(255,255,255,0.4)' }}>"{mod.ai_explanation}"</p>
                      )}
                      <p className="text-[10px]" style={{ color: 'rgba(255,255,255,0.25)' }}>
                        Detected: {new Date(mod.created_date).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button onClick={function() { reviewMutation.mutate({ id: mod.id, decision: 'upheld', action: 'hidden' }); }}
                        disabled={reviewMutation.isPending}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-black uppercase text-[10px]"
                        style={{ ...T, background: 'rgba(109,191,126,0.08)', border: '1px solid rgba(109,191,126,0.25)', color: '#6DBF7E', cursor: 'pointer' }}>
                        <CheckCircle className="w-3.5 h-3.5" /> Uphold
                      </button>
                      <button onClick={function() { reviewMutation.mutate({ id: mod.id, decision: 'reversed', action: 'none' }); }}
                        disabled={reviewMutation.isPending}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-black uppercase text-[10px]"
                        style={{ ...T, background: 'rgba(192,57,43,0.08)', border: '1px solid rgba(192,57,43,0.2)', color: '#C0392B', cursor: 'pointer' }}>
                        <XCircle className="w-3.5 h-3.5" /> Reverse
                      </button>
                    </div>
                  </div>
                </div>
              ); })}
            </div>
          )
        )}

        {/* Reviewed */}
        {activeTab === 'reviewed' && (
          reviewed.length === 0 ? (
            <div className="text-center py-16" style={{ color: 'rgba(255,255,255,0.25)' }}>
              <Eye className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p className="font-black uppercase text-sm" style={T}>No reviewed items yet.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {reviewed.slice(0, 30).map(function(mod) { return (
                <div key={mod.id} className="rounded-2xl p-4 flex items-center justify-between flex-wrap gap-3"
                  style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.08)' }}>
                  <div className="flex items-center gap-2 flex-wrap">
                    <ViolationBadge type={mod.violation_type} />
                    <span className="text-[11px] font-black px-2 py-0.5 rounded-full uppercase"
                      style={{ ...T, background: mod.override_decision === 'upheld' ? 'rgba(109,191,126,0.08)' : 'rgba(255,255,255,0.06)', border: '1px solid ' + (mod.override_decision === 'upheld' ? 'rgba(109,191,126,0.25)' : 'rgba(255,255,255,0.12)'), color: mod.override_decision === 'upheld' ? '#6DBF7E' : 'rgba(255,255,255,0.45)' }}>
                      {mod.override_decision}
                    </span>
                    <span className="text-[10px]" style={{ color: 'rgba(255,255,255,0.25)' }}>
                      {new Date(mod.reviewed_at).toLocaleString()}
                    </span>
                  </div>
                </div>
              ); })}
            </div>
          )
        )}

        {/* Insights */}
        {activeTab === 'insights' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl p-5" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)' }}>
              <p className="font-black text-sm text-white mb-1" style={T}>Violation Distribution</p>
              <p className="text-[11px] mb-4" style={{ color: 'rgba(255,255,255,0.35)' }}>Breakdown of detected content types</p>
              {moderations.length === 0 ? (
                <p className="text-xs" style={{ color: 'rgba(255,255,255,0.3)' }}>No data yet. Run a scan first.</p>
              ) : (
                <div className="space-y-3">
                  {Object.entries(moderations.reduce(function(acc, m) { acc[m.violation_type] = (acc[m.violation_type] || 0) + 1; return acc; }, {}))
                    .sort(function(a, b) { return b[1] - a[1]; }).map(function([type, count]) {
                      var s = VIOLATION_STYLE[type] || VIOLATION_STYLE.safe;
                      return (
                        <div key={type} className="flex items-center gap-3">
                          <span className="capitalize text-xs w-24" style={{ color: 'rgba(255,255,255,0.5)', ...T }}>{type.replace('_', ' ')}</span>
                          <div className="flex-1 rounded-full h-1.5 overflow-hidden" style={{ background: 'rgba(255,255,255,0.06)' }}>
                            <div className="h-full rounded-full" style={{ width: ((count / moderations.length) * 100) + '%', background: s.color }} />
                          </div>
                          <span className="text-xs font-black" style={{ color: s.color, ...T }}>{count}</span>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            <div className="rounded-2xl p-5" style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid rgba(212,175,55,0.1)' }}>
              <p className="font-black text-sm text-white mb-1" style={T}>AI Performance</p>
              <p className="text-[11px] mb-4" style={{ color: 'rgba(255,255,255,0.35)' }}>Scan accuracy and review metrics</p>
              {moderations.length === 0 ? (
                <p className="text-xs" style={{ color: 'rgba(255,255,255,0.3)' }}>No data yet. Run a scan first.</p>
              ) : (
                <div className="space-y-4">
                  {[
                    { label: 'Average Confidence', value: moderations.reduce(function(acc, m) { return acc + (m.ai_confidence || 0); }, 0) / moderations.length * 100, color: GOLD },
                    { label: 'Review Rate', value: stats.violations > 0 ? (reviewed.length / stats.violations) * 100 : 0, color: '#4A8A7A' },
                    { label: 'Violation Rate', value: (stats.violations / stats.total) * 100, color: '#C0392B' },
                  ].map(function({ label, value, color }) { return (
                    <div key={label}>
                      <div className="flex justify-between text-xs mb-1.5">
                        <span style={{ color: 'rgba(255,255,255,0.5)', ...T }}>{label}</span>
                        <span className="font-black" style={{ color, ...T }}>{value.toFixed(1)}%</span>
                      </div>
                      <div className="rounded-full h-1.5 overflow-hidden" style={{ background: 'rgba(255,255,255,0.06)' }}>
                        <div className="h-full rounded-full" style={{ width: Math.min(value, 100) + '%', background: color }} />
                      </div>
                    </div>
                  ); })}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="mt-6 space-y-4 px-4 pb-6">
          <AIModeration roomId={activeRoomId} isHost={true} />
          <HostAlertCenter roomId={activeRoomId} />
          <ReportModal isOpen={false} onClose={function() {}} contentId={null} contentType="message" />
          <ModerationAppealPanel flagId={null} messageId={null} roomId={activeRoomId} onClose={function() {}} />
          <ReportsManager communityId={userCommunityId} userId={(user && user.id)} />
          <AnnouncementScheduler communityId={userCommunityId} userId={(user && user.id)} />
          <SpotlightBanner communityId={userCommunityId} isAdmin={false} />
        </div>

        <div style={{ display:'flex', flexDirection:'column', gap:12, padding:'0 16px 24px' }}>
          <OnlineUsersGrid compact maxVisible={10} />
          <StreamHealthDashboard roomId={activeRoomId} isHost={true} />
          <EngagementBadgesDisplay roomId={activeRoomId} userId={(user && user.id)} creatorId={(user && user.id)} />
          <AnnouncementPanel communityId={userCommunityId} userId={(user && user.id)} />
        </div>
      </div>
      <SwanAIRecommendations roomId={activeRoomId} currentLayout="moderation" viewerCount={0} />
      <MilestoneAlerts userId={(user && user.id)} roomId={activeRoomId} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(user && user.id) && <ShopDashboard creatorId={user.id} />}
      <SwanyBotWidget />
      <CollaborationMatcher />
      <ContentRecommendations />
      <CreatorBridge user={user || null} />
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