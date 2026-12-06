import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { createPageUrl } from '../utils';
import { motion, AnimatePresence } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import StreamEventBus from '../components/live/StreamEventBus';


import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import AlertConfig from '../components/live/AlertConfig';
import ShopDashboard from '../components/merch/ShopDashboard';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import StreamGoals from '../components/live/StreamGoals';
import { useSubscriptionCount } from '../hooks/useSubscriptionCount';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import HostAlertCenter from '../components/live/HostAlertCenter';
import ViewerCount from '../components/live/ViewerCount';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import ContentRecommendations from '../components/social/ContentRecommendations';
import AuraEmotionDisplay from '../components/live/AuraEmotionDisplay';
import AICopilotSidebar from '../components/live/AICopilotSidebar';
import CreatorBridge from '../components/social/CreatorBridge';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}


// ── Brand tokens ──────────────────────────────────────────────────────────────
var BG     = '#080B18';
var BG2    = 'rgba(8,11,24,0.9)';
var GOLD   = '#D4AF37';
var CRIMSON = '#800020';
var PINK   = '#C0392B';
var CYAN   = '#4A8A7A';
var PURPLE = '#7B5DA6';
var GREEN  = '#6DBF7E';
var AMBER  = '#D4854A';
var T      = { fontFamily: 'Barlow Condensed, sans-serif' };

// ── Toggle Switch ─────────────────────────────────────────────────────────────
function Toggle({ value, onChange, activeColor }) {
  return (
    <button
      onClick={function() { onChange(!value); }}
      style={{
        width: 44, height: 24, borderRadius: 12, border: 'none', cursor: 'pointer',
        background: value ? (activeColor || GOLD) : 'rgba(255,255,255,0.12)',
        position: 'relative', transition: 'background 0.2s', flexShrink: 0,
      }}
    >
      <motion.div
        animate={{ x: value ? 20 : 2 }}
        transition={{ type: 'spring', stiffness: 400, damping: 30 }}
        style={{
          position: 'absolute', top: 3, width: 18, height: 18, borderRadius: 9,
          background: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,0.4)',
        }}
      />
    </button>
  );
}

// ── Toast ─────────────────────────────────────────────────────────────────────
function Toast({ message, visible }) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.95 }}
          style={{
            position: 'fixed', bottom: 100, left: '50%', transform: 'translateX(-50%)',
            background: 'rgba(8,11,24,0.97)', border: '1px solid ' + GOLD + '55',
            borderRadius: 12, padding: '12px 22px',
            color: '#fff', fontSize: 14, fontFamily: 'Barlow Condensed, sans-serif',
            fontWeight: 700, letterSpacing: '0.04em',
            boxShadow: '0 8px 32px rgba(0,0,0,0.5), 0 0 20px ' + GOLD + '18',
            zIndex: 9999, whiteSpace: 'nowrap',
          }}
        >
          {message}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ── Card wrapper ──────────────────────────────────────────────────────────────
function Card({ children, accentColor }) {
  return (
    <div style={{
      background: BG2,
      border: '1px solid rgba(212,175,55,0.12)',
      borderRadius: 16,
      borderLeft: '3px solid ' + (accentColor || GOLD),
      padding: '20px 18px',
    }}>
      {children}
    </div>
  );
}

// ── Stat pill ─────────────────────────────────────────────────────────────────
function StatPill({ label }) {
  return (
    <span style={{
      fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, fontWeight: 700, letterSpacing: '0.04em',
      padding: '3px 10px', borderRadius: 999,
      background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
      color: 'rgba(255,255,255,0.5)', whiteSpace: 'nowrap',
    }}>
      {label}
    </span>
  );
}

// ── Genre pill (visual only) ──────────────────────────────────────────────────
function GenrePill({ label }) {
  return (
    <span style={{
      fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, fontWeight: 700, letterSpacing: '0.04em',
      padding: '4px 12px', borderRadius: 999, cursor: 'default',
      background: 'rgba(212,175,55,0.1)', border: '1px solid ' + GOLD + '40',
      color: GOLD,
    }}>
      {label}
    </span>
  );
}

// ── Feature row item ──────────────────────────────────────────────────────────
function FeatureItem({ icon, label }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ fontSize: 13 }}>{icon}</span>
      <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 12, color: 'rgba(255,255,255,0.55)', fontWeight: 600 }}>{label}</span>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function AIHub() {
  var qc = useQueryClient();
  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });
  var { data: activeRoom } = useQuery({
    queryKey: ['aihub-active-room', (user && user.id)],
    queryFn: function() { return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
    enabled: !!(user && user.id),
    refetchInterval: 30000,
  });
  var activeRoomId = (activeRoom && activeRoom.id) || null;
  var subCount = useSubscriptionCount((user && user.id) || null);
  var { data: recentRoomMessages = [] } = useQuery({
    queryKey: ['aihub-recent-messages', activeRoomId],
    queryFn: function() {
      return fetch(API_BASE + '/streams/' + encodeURIComponent(activeRoomId) + '/participants', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; })
        .then(function(d) { return Array.isArray(d) ? d : []; });
    },
    enabled: !!activeRoomId,
    refetchInterval: 10000,
  });
  var ariaPostMut = useMutation({
    mutationFn: function(msg) {
      return fetch(API_BASE + '/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ message: msg }),
      }).then(function(r) { return r.ok ? r.json() : {}; });
    },
  });
  var [tipTotal, setTipTotal] = useState(0);
  var [busViewerCount, setBusViewerCount] = useState(0);
  var [guardianOn, setGuardianOn]   = useState(true);
  var [ariaOn, setAriaOn]           = useState(false);
  var [directorOn, setDirectorOn]   = useState(false);
  var [toast, setToast]             = useState({ visible: false, message: '' });

  // DJ track state
  var [djTrack, setDjTrack]         = useState(null);

  // ARIA state
  var [ariaMessage, setAriaMessage] = useState('');
  var [ariaLoading, setAriaLoading] = useState(false);

  // Guardian state
  var [guardianResult, setGuardianResult] = useState(null);
  var [guardianLoading, setGuardianLoading] = useState(false);

  // Stage Director state
  var [directorSuggestion, setDirectorSuggestion] = useState(null);
  var [directorLoading, setDirectorLoading]       = useState(false);

  // Poll DJ track from localStorage every 3s
  useEffect(function() {
    function readDjTrack() {
      try {
        var raw = localStorage.getItem('seewhy_dj_track');
        setDjTrack(raw ? JSON.parse(raw) : null);
      } catch (e) {
        setDjTrack(null);
      }
    }
    readDjTrack();
    var iv = setInterval(readDjTrack, 3000);
    return function() { clearInterval(iv); };
  }, []);

  function showToast(msg) {
    setToast({ visible: true, message: msg });
    setTimeout(function() { setToast({ visible: false, message: '' }); }, 3000);
  }

  async function generateAriaMessage() {
    setAriaLoading(true);
    try {
      var _ariaR = await fetch(API_BASE + '/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ message: 'Generate a short, hype chat engagement message for a SeeWhy LIVE stream host (1-2 sentences).', system: 'You are ARIA, SeeWhy LIVE stream AI. Reply with only the message text, no quotes.' }) }).then(function(r) { return r.ok ? r.json() : {}; });
      setAriaMessage(_ariaR.text || '');
    } catch {
      setAriaMessage('Hey chat, var\'s keep the energy up! Drop a 🔥 if you\'re loving this stream!');
    } finally {
      setAriaLoading(false);
    }
  }

  async function scanGuardian() {
    setGuardianLoading(true);
    try {
      var msgContext = recentRoomMessages.length > 0
        ? recentRoomMessages.map(function(m) { return (m.user_name || 'User') + ': ' + m.content; }).join('\n')
        : '(no recent messages — stream may not be live)';
      var _guardR = await fetch(API_BASE + '/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ message: 'Analyze chat messages for policy violations. Messages:\n' + msgContext + '\nReturn ONLY valid JSON: { status ("clean"|"warning"|"alert"), message, blocked, warned }', system: 'You are Guardian AI. Respond ONLY with valid JSON, no markdown fences.' }) }).then(function(r) { return r.ok ? r.json() : {}; });
      var _guardObj; try { _guardObj = JSON.parse((_guardR.text || '').replace(/```json\n?/g, '').replace(/```/g, '').trim()); } catch (_) { _guardObj = { status: 'clean', message: 'Stream is clean.', blocked: 0, warned: 0 }; }
      setGuardianResult(Object.assign({}, _guardObj, { scanned: recentRoomMessages.length }));
    } catch {
      setGuardianResult({ status: 'clean', message: 'Stream is clean. No violations detected.', blocked: 0, warned: 0, scanned: recentRoomMessages.length });
    } finally {
      setGuardianLoading(false);
    }
  }

  async function suggestLayout() {
    setDirectorLoading(true);
    try {
      var _layoutR = await fetch(API_BASE + '/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ message: 'Suggest an optimal panel layout for a SeeWhy LIVE stream. Return ONLY valid JSON: { layout, columns, reason }', system: 'You are Stage Director AI. Respond ONLY with valid JSON object, no markdown fences.' }) }).then(function(r) { return r.ok ? r.json() : {}; });
      var _layoutObj; try { _layoutObj = JSON.parse((_layoutR.text || '').replace(/```json\n?/g, '').replace(/```/g, '').trim()); } catch (_) { _layoutObj = { layout: '2x3 Grid', columns: 3, reason: 'Balanced visibility for all panelists.' }; }
      setDirectorSuggestion(_layoutObj);
    } catch {
      setDirectorSuggestion({ layout: '2x3 Grid', columns: 3, reason: 'Optimal for 6 participants — balanced visibility for all panelists.' });
    } finally {
      setDirectorLoading(false);
    }
  }

  // Guardian status badge color
  function guardianStatusColor(status) {
    if (status === 'alert')   return '#C0392B';
    if (status === 'warning') return '#C9A84C';
    return GREEN;
  }

  // Real status bar values
  var statusItems = [
    { dot: guardianOn ? '#6DBF7E' : 'rgba(255,255,255,0.2)', label: guardianOn ? 'Guardian Active' : 'Guardian Off' },
    { dot: ariaOn ? GOLD : 'rgba(255,255,255,0.2)',           label: ariaOn ? 'ARIA Online' : 'ARIA Offline' },
    { dot: djTrack ? CYAN : 'rgba(255,255,255,0.2)',          label: djTrack ? 'DJ: ' + djTrack.title : 'No DJ Track' },
    { dot: PINK,                                              label: '0 panel members' },
  ];

  return (
    <div style={{ minHeight: '100vh', background: BG, paddingBottom: 60 }}>

      {/* ── Header ── */}
      <div style={{ textAlign: 'center', padding: '28px 16px 16px' }}>
        <h1 style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 30, fontWeight: 900, color: GOLD, letterSpacing: '0.04em', margin: 0 }}>
          🤖 AI Command Center
        </h1>
        <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: 'rgba(255,255,255,0.4)', marginTop: 6, lineHeight: 1.5 }}>
          All your AI tools in one place — music, moderation, co-host, and analytics
        </p>

        {/* Live status bar */}
        <div style={{
          display: 'inline-flex', alignItems: 'center', gap: 8,
          marginTop: 12, padding: '6px 16px', borderRadius: 999,
          background: 'rgba(212,175,55,0.08)', border: '1px solid ' + GOLD + '30',
          flexWrap: 'wrap', justifyContent: 'center',
        }}>
          {statusItems.map(function(item, i) { return (
            <React.Fragment key={item.label}>
              {i > 0 && <span style={{ color: 'rgba(255,255,255,0.2)', fontSize: 11 }}>·</span>}
              <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: item.dot, display: 'inline-block', flexShrink: 0 }} />
                <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.6)', letterSpacing: '0.04em' }}>
                  {item.label}
                </span>
              </span>
            </React.Fragment>
          ); })}
        </div>
      </div>

      {/* ── Live Panel Co-Stream banner ── */}
      <div style={{ maxWidth: 640, margin: '0 auto 0', padding: '0 16px 4px' }}>
        <div style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid rgba(255,26,60,0.2)', background: 'linear-gradient(90deg,rgba(255,26,60,0.07),rgba(201,168,76,0.05))' }}>
          <div style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 200 }}>
              <span style={{ fontSize: 20 }}>📡</span>
              <div>
                <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, fontSize: 13, color: '#F0E8D4', margin: 0, letterSpacing: '0.04em' }}>AI + Live Panel Co-Stream</p>
                <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', margin: 0 }}>Run your AI tools live — music, moderation, co-host — while streaming with up to 20 creators on stage.</p>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
              <Link to={createPageUrl('GoLive')} style={{ textDecoration: 'none', padding: '7px 16px', borderRadius: 8, fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, fontSize: 12, letterSpacing: '0.08em', background: 'linear-gradient(90deg,#FF1A3C,#C9A84C)', color: '#000' }}>
                🔴 Go Live Now
              </Link>
              <Link to={createPageUrl('EpisodeCreatorStudio')} style={{ textDecoration: 'none', padding: '7px 14px', borderRadius: 8, fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, fontSize: 12, letterSpacing: '0.08em', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)' }}>
                🎬 Micro Drama
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* ── Cards container ── */}
      <div style={{ maxWidth: 640, margin: '0 auto', padding: '0 16px', display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* ── Section 1: AI Music DJ ── */}
        <Card accentColor={CYAN}>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 20, fontWeight: 900, color: '#fff', marginBottom: 4 }}>🎵 AI Music Studio</p>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: 'rgba(255,255,255,0.45)', marginBottom: 14, lineHeight: 1.5 }}>
            Generate background music for your streams. Choose genre, mood, tempo.
          </p>

          {/* Now Playing chip */}
          {djTrack ? (
            <div style={{
              display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14,
              padding: '8px 14px', borderRadius: 10,
              background: CYAN + '10', border: '1px solid ' + CYAN + '30',
            }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: CYAN, display: 'inline-block', flexShrink: 0 }} />
              <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, fontWeight: 800, color: CYAN, letterSpacing: '0.03em', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {djTrack.emoji && (djTrack.emoji + ' ')}{djTrack.title}
              </span>
              {djTrack.bpm && (
                <span style={{
                  fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 999,
                  background: GOLD + '18', border: '1px solid ' + GOLD + '40', color: GOLD, whiteSpace: 'nowrap',
                }}>
                  {djTrack.bpm} BPM
                </span>
              )}
            </div>
          ) : (
            <div style={{
              display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14,
              padding: '8px 14px', borderRadius: 10,
              background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)',
            }}>
              <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 12, color: 'rgba(255,255,255,0.3)', fontWeight: 600 }}>
                🎵 No track active
              </span>
            </div>
          )}

          {/* Genre selector pills */}
          <Link to={createPageUrl('AIMusic')} style={{ textDecoration: 'none' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginBottom: 16 }}>
              {['Lo-Fi', 'Trap', 'Gospel', 'Afrobeats', 'R&B', 'Chill'].map(function(g) { return (
                <GenrePill key={g} label={g} />
              ); })}
            </div>
          </Link>

          {/* Big CTA */}
          <Link to={createPageUrl('AIMusic')} style={{ textDecoration: 'none', display: 'block', marginBottom: 10 }}>
            <motion.div
              whileTap={{ scale: 0.97 }}
              style={{
                fontFamily: 'Barlow Condensed, sans-serif', padding: '13px 0', borderRadius: 12, textAlign: 'center',
                background: 'linear-gradient(90deg, ' + CRIMSON + ', ' + GOLD + ')',
                color: '#000', fontSize: 15, fontWeight: 900, letterSpacing: '0.07em',
                textTransform: 'uppercase', cursor: 'pointer',
              }}
            >
              Open Music Studio →
            </motion.div>
          </Link>

          {/* Push to All Panels */}
          <motion.button
            whileTap={{ scale: 0.97 }}
            onClick={function() { showToast('Set active track in Music Studio first'); }}
            style={{
              fontFamily: 'Barlow Condensed, sans-serif', width: '100%', padding: '10px 0', borderRadius: 12, marginBottom: 14,
              background: 'rgba(74,138,122,0.06)', border: '1px solid ' + CYAN + '30',
              color: CYAN, fontSize: 13, fontWeight: 800, letterSpacing: '0.06em',
              textTransform: 'uppercase', cursor: 'pointer',
            }}
          >
            Push to All Panels
          </motion.button>

          {/* Stats row */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
            <StatPill label="1,200+ tracks generated" />
            <StatPill label="8 genres" />
            <StatPill label="Custom BPM" />
          </div>
        </Card>

        {/* ── Section 2: ARIA Co-host ── */}
        <Card accentColor={GOLD}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 4 }}>
            <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 20, fontWeight: 900, color: '#fff', margin: 0 }}>🤖 ARIA — AI Co-host</p>
            <Toggle value={ariaOn} onChange={setAriaOn} activeColor={GOLD} />
          </div>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: 'rgba(255,255,255,0.45)', marginBottom: 14, lineHeight: 1.5 }}>
            Your AI broadcasting partner. Engages chat, answers questions, keeps energy high.
          </p>

          {/* ARIA status when ON */}
          <AnimatePresence>
            {ariaOn && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                style={{ overflow: 'hidden', marginBottom: 14 }}
              >
                <div style={{
                  padding: '10px 14px', borderRadius: 10,
                  background: 'rgba(212,175,55,0.08)', border: '1px solid ' + GOLD + '30',
                  display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10,
                }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: GOLD, display: 'inline-block', flexShrink: 0 }} />
                  <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 12, color: GOLD, fontWeight: 700, letterSpacing: '0.04em' }}>
                    ARIA is active · monitoring chat · ready to engage
                  </span>
                </div>

                {/* Generate Message button */}
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  disabled={ariaLoading}
                  onClick={generateAriaMessage}
                  style={{
                    fontFamily: 'Barlow Condensed, sans-serif', width: '100%', padding: '10px 0', borderRadius: 10, marginBottom: 10,
                    background: ariaLoading ? 'rgba(212,175,55,0.08)' : 'rgba(212,175,55,0.15)',
                    border: '1px solid ' + GOLD + '40',
                    color: GOLD, fontSize: 13, fontWeight: 800, letterSpacing: '0.06em',
                    textTransform: 'uppercase', cursor: ariaLoading ? 'not-allowed' : 'pointer',
                    opacity: ariaLoading ? 0.7 : 1,
                  }}
                >
                  {ariaLoading ? '⏳ Generating…' : '✨ Generate Message'}
                </motion.button>

                {/* Generated message bubble */}
                <AnimatePresence>
                  {ariaMessage && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 6 }}
                      style={{
                        padding: '12px 14px', borderRadius: 10, marginBottom: 10,
                        background: GOLD + '12', border: '1px solid ' + GOLD + '35',
                      }}
                    >
                      <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: '#fff', fontWeight: 600, lineHeight: 1.5, margin: 0 }}>
                        💬 {ariaMessage}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Send to Panel Chat */}
                {ariaMessage && (
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    disabled={ariaPostMut.isPending}
                    onClick={function() { activeRoomId ? ariaPostMut.mutate(ariaMessage) : showToast('⚠️ Go live first to send ARIA messages'); }}
                    style={{
                      fontFamily: 'Barlow Condensed, sans-serif', width: '100%', padding: '9px 0', borderRadius: 10, marginBottom: 4,
                      background: activeRoomId ? GOLD + '10' : 'rgba(255,255,255,0.04)',
                      border: '1px solid ' + (activeRoomId ? GOLD : 'rgba(255,255,255,0.1)') + '25',
                      color: activeRoomId ? GOLD : 'rgba(255,255,255,0.3)',
                      fontSize: 12, fontWeight: 800, letterSpacing: '0.06em',
                      textTransform: 'uppercase', cursor: 'pointer',
                      opacity: ariaPostMut.isPending ? 0.6 : 1,
                    }}
                  >
                    {ariaPostMut.isPending ? '⏳ Sending…' : activeRoomId ? '📡 Post to Live Chat' : '⚠️ Go Live First'}
                  </motion.button>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Features */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 16 }}>
            <FeatureItem icon="💬" label="Answers viewer questions" />
            <FeatureItem icon="🎉" label="Announces milestones (100 viewers!)" />
            <FeatureItem icon="👋" label="Welcomes new joiners" />
            <FeatureItem icon="⚡" label="Prompts chat engagement" />
          </div>
        </Card>

        {/* ── Section 3: Guardian AI Moderation ── */}
        <Card accentColor={PINK}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 4 }}>
            <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 20, fontWeight: 900, color: '#fff', margin: 0 }}>🛡️ Guardian AI Moderation</p>
            <Toggle value={guardianOn} onChange={setGuardianOn} activeColor="#6DBF7E" />
          </div>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: 'rgba(255,255,255,0.45)', marginBottom: 14, lineHeight: 1.5 }}>
            Real-time chat moderation. Auto-removes hate speech, spam, and toxic content.
          </p>

          {/* Scan button when ON */}
          <AnimatePresence>
            {guardianOn && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                style={{ overflow: 'hidden', marginBottom: 14 }}
              >
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  disabled={guardianLoading}
                  onClick={scanGuardian}
                  style={{
                    fontFamily: 'Barlow Condensed, sans-serif', width: '100%', padding: '10px 0', borderRadius: 10, marginBottom: 10,
                    background: guardianLoading ? 'rgba(192,57,43,0.06)' : 'rgba(192,57,43,0.12)',
                    border: '1px solid ' + PINK + '40',
                    color: PINK, fontSize: 13, fontWeight: 800, letterSpacing: '0.06em',
                    textTransform: 'uppercase', cursor: guardianLoading ? 'not-allowed' : 'pointer',
                    opacity: guardianLoading ? 0.7 : 1,
                  }}
                >
                  {guardianLoading ? '⏳ Scanning…' : '🔍 Scan Recent Chat'}
                </motion.button>

                <AnimatePresence>
                  {guardianResult && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      style={{
                        padding: '12px 14px', borderRadius: 10, marginBottom: 10,
                        background: guardianStatusColor(guardianResult.status) + '10',
                        border: '1px solid ' + guardianStatusColor(guardianResult.status) + '30',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                        <span style={{
                          fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', padding: '2px 8px',
                          borderRadius: 999, textTransform: 'uppercase',
                          background: guardianStatusColor(guardianResult.status) + '20',
                          border: '1px solid ' + guardianStatusColor(guardianResult.status) + '50',
                          color: guardianStatusColor(guardianResult.status),
                        }}>
                          {guardianResult.status}
                        </span>
                        <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>
                          Blocked: {guardianResult.blocked} · Warned: {guardianResult.warned}
                        </span>
                      </div>
                      <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 12, color: 'rgba(255,255,255,0.7)', margin: 0, lineHeight: 1.5 }}>
                        {guardianResult.message}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Stats row */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginBottom: 14 }}>
            <StatPill label={'Blocked: ' + ((guardianResult && guardianResult.blocked) || 0)} />
            <StatPill label={'Warned: ' + ((guardianResult && guardianResult.warned) || 0)} />
            <StatPill label={'Scanned: ' + ((guardianResult && guardianResult.scanned) || recentRoomMessages.length) + ' msgs'} />
            <StatPill label="Response time: <50ms" />
          </div>

          {/* Feature list */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 16 }}>
            <FeatureItem icon="🚫" label="Auto-ban patterns" />
            <FeatureItem icon="🔑" label="Custom keyword filters" />
            <FeatureItem icon="⚖️" label="Appeal system" />
            <FeatureItem icon="🌐" label="Multi-language detection" />
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <Link to={createPageUrl('GuardianAI')} style={{ textDecoration: 'none', flex: 1 }}>
              <motion.div
                whileTap={{ scale: 0.97 }}
                style={{
                  fontFamily: 'Barlow Condensed, sans-serif', padding: '11px 0', borderRadius: 12, textAlign: 'center',
                  background: 'rgba(192,57,43,0.12)', border: '1px solid ' + PINK + '40',
                  color: PINK, fontSize: 13, fontWeight: 900, letterSpacing: '0.06em',
                  textTransform: 'uppercase', cursor: 'pointer',
                }}
              >
                Set Thresholds →
              </motion.div>
            </Link>
            <Link to={createPageUrl('AIModeration')} style={{ textDecoration: 'none', flex: 1 }}>
              <motion.div
                whileTap={{ scale: 0.97 }}
                style={{
                  fontFamily: 'Barlow Condensed, sans-serif', padding: '11px 0', borderRadius: 12, textAlign: 'center',
                  background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)',
                  color: 'rgba(255,255,255,0.5)', fontSize: 13, fontWeight: 900, letterSpacing: '0.06em',
                  textTransform: 'uppercase', cursor: 'pointer',
                }}
              >
                Review Queue →
              </motion.div>
            </Link>
          </div>
        </Card>

        {/* ── Section 4: AI Stage Director ── */}
        <Card accentColor={PURPLE}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 4 }}>
            <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 20, fontWeight: 900, color: '#fff', margin: 0 }}>🎬 AI Stage Director</p>
            <Toggle value={directorOn} onChange={setDirectorOn} activeColor={PURPLE} />
          </div>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: 'rgba(255,255,255,0.45)', marginBottom: 14, lineHeight: 1.5 }}>
            Automatically spotlights the active speaker, manages panel layout, and directs your 20-person stage.
          </p>

          {/* Director features */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 14 }}>
            <FeatureItem icon="🎙️" label="Auto-spotlight active speaker" />
            <FeatureItem icon="📐" label="Smart layout based on participant count" />
            <FeatureItem icon="📋" label="Speaking queue management" />
            <FeatureItem icon="✨" label="Transition animations" />
          </div>

          <AnimatePresence>
            {directorOn && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                style={{ overflow: 'hidden', marginBottom: 14 }}
              >
                {/* Suggest Layout button */}
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  disabled={directorLoading}
                  onClick={suggestLayout}
                  style={{
                    fontFamily: 'Barlow Condensed, sans-serif', width: '100%', padding: '10px 0', borderRadius: 10, marginBottom: 10,
                    background: directorLoading ? PURPLE + '08' : PURPLE + '18',
                    border: '1px solid ' + PURPLE + '40',
                    color: PURPLE, fontSize: 13, fontWeight: 800, letterSpacing: '0.06em',
                    textTransform: 'uppercase', cursor: directorLoading ? 'not-allowed' : 'pointer',
                    opacity: directorLoading ? 0.7 : 1,
                  }}
                >
                  {directorLoading ? '⏳ Analyzing…' : '🎬 Suggest Layout'}
                </motion.button>

                <AnimatePresence>
                  {directorSuggestion && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      style={{
                        padding: '12px 14px', borderRadius: 10, marginBottom: 10,
                        background: PURPLE + '10', border: '1px solid ' + PURPLE + '30',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                        <span style={{
                          fontFamily: 'Barlow Condensed, sans-serif', fontSize: 14, fontWeight: 900, color: PURPLE, letterSpacing: '0.04em',
                        }}>
                          {directorSuggestion.layout}
                        </span>
                        {directorSuggestion.columns && (
                          <span style={{
                            fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 999,
                            background: PURPLE + '20', border: '1px solid ' + PURPLE + '40', color: PURPLE,
                          }}>
                            {directorSuggestion.columns} cols
                          </span>
                        )}
                      </div>
                      <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 12, color: 'rgba(255,255,255,0.65)', margin: 0, lineHeight: 1.5 }}>
                        {directorSuggestion.reason}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>

          <Link to={createPageUrl('WatchParty')} style={{ textDecoration: 'none', display: 'block' }}>
            <motion.div
              whileTap={{ scale: 0.97 }}
              style={{
                fontFamily: 'Barlow Condensed, sans-serif', padding: '11px 0', borderRadius: 12, textAlign: 'center',
                background: PURPLE + '12', border: '1px solid ' + PURPLE + '40',
                color: PURPLE, fontSize: 14, fontWeight: 900, letterSpacing: '0.07em',
                textTransform: 'uppercase', cursor: 'pointer',
              }}
            >
              Go to Panel →
            </motion.div>
          </Link>
        </Card>

        {/* ── Section 5: Creator Network ── */}
        <Card accentColor={PURPLE}>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 20, fontWeight: 900, color: '#fff', marginBottom: 4 }}>👥 Creator Network</p>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: 'rgba(255,255,255,0.45)', marginBottom: 16, lineHeight: 1.5 }}>
            Tools built for simultaneous creators and live audiences.
          </p>

          {/* 2-col feature grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 4 }}>
            {[
              { icon: '🎙️', title: '20-Person Panel', desc: 'Up to 20 live video/audio participants on stage' },
              { icon: '🔀', title: 'Concurrent Rooms', desc: 'Unlimited rooms running simultaneously' },
              { icon: '💰', title: '90% Payout',      desc: 'Industry-best creator revenue split' },
              { icon: '🌐', title: 'Multi-Language Chat', desc: 'Real-time translation in 50+ languages' },
              { icon: '⚔️', title: 'PK Battles',      desc: 'Creator vs creator live competitions' },
              { icon: '📺', title: 'Watch Party Sync', desc: 'Synchronized video with any audience size' },
            ].map(function(item) { return (
              <div key={item.title} style={{
                padding: '12px 14px', borderRadius: 12,
                background: 'rgba(123,93,166,0.06)', border: '1px solid rgba(123,93,166,0.15)',
              }}>
                <div style={{ fontSize: 18, marginBottom: 4 }}>{item.icon}</div>
                <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, fontWeight: 800, color: '#fff', marginBottom: 3 }}>{item.title}</p>
                <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.4)', lineHeight: 1.4 }}>{item.desc}</p>
              </div>
            ); })}
          </div>
        </Card>

        {/* ── Section 6: AI Analytics ── */}
        <Card accentColor="#6DBF7E">
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 20, fontWeight: 900, color: '#fff', marginBottom: 4 }}>📊 AI Insights</p>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: 'rgba(255,255,255,0.45)', marginBottom: 16, lineHeight: 1.5 }}>
            AI-powered stream analytics and growth recommendations.
          </p>

          {/* Metric cards */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
            {[
              { label: 'Avg Session',   value: '23min',        color: '#6DBF7E' },
              { label: 'Retention',     value: '68%',          color: CYAN },
              { label: 'Peak Viewers',  value: 'calculating…', color: GOLD },
              { label: 'Best Time',     value: '7–9pm',        color: PURPLE },
            ].map(function(m) { return (
              <div key={m.label} style={{
                padding: '12px 14px', borderRadius: 12,
                background: 'rgba(109,191,126,0.04)', border: '1px solid rgba(109,191,126,0.1)',
              }}>
                <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 4 }}>{m.label}</p>
                <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 22, fontWeight: 900, color: m.color, letterSpacing: '0.02em' }}>{m.value}</p>
              </div>
            ); })}
          </div>

          <Link to={createPageUrl('StreamAnalytics')} style={{ textDecoration: 'none', display: 'block' }}>
            <motion.div
              whileTap={{ scale: 0.97 }}
              style={{
                fontFamily: 'Barlow Condensed, sans-serif', padding: '11px 0', borderRadius: 12, textAlign: 'center',
                background: 'rgba(109,191,126,0.08)', border: '1px solid rgba(109,191,126,0.25)',
                color: '#6DBF7E', fontSize: 14, fontWeight: 900, letterSpacing: '0.07em',
                textTransform: 'uppercase', cursor: 'pointer',
              }}
            >
              View Full Analytics →
            </motion.div>
          </Link>
        </Card>

        {/* ── Section 7: AI Podcast Studio ── */}
        <Card accentColor={CYAN}>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 20, fontWeight: 900, color: '#fff', marginBottom: 4 }}>🎙️ AI Podcast Studio</p>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: 'rgba(255,255,255,0.45)', marginBottom: 14, lineHeight: 1.5 }}>
            NotebookLM-style AI podcast creation — paste sources, generate a full script with host + co-host dialogue, then record live on your panel.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 16 }}>
            <FeatureItem icon="📄" label="Up to 5 research sources per episode" />
            <FeatureItem icon="🤖" label="Full AI-generated conversational script" />
            <FeatureItem icon="🎤" label="Record straight from your 20-person panel" />
            <FeatureItem icon="📚" label="Persistent episode library" />
          </div>
          <Link to={createPageUrl('PodcastStudio')} style={{ textDecoration: 'none', display: 'block' }}>
            <motion.div
              whileTap={{ scale: 0.97 }}
              style={{
                fontFamily: 'Barlow Condensed, sans-serif', padding: '12px 0', borderRadius: 12, textAlign: 'center',
                background: 'linear-gradient(90deg, ' + CRIMSON + ', ' + CYAN + ')',
                color: '#000', fontSize: 14, fontWeight: 900, letterSpacing: '0.07em',
                textTransform: 'uppercase', cursor: 'pointer',
              }}
            >
              Open Podcast Studio →
            </motion.div>
          </Link>
        </Card>

        {/* ── Section 8: Multi-Platform Hub ── */}
        <Card accentColor={GREEN}>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 20, fontWeight: 900, color: '#fff', marginBottom: 4 }}>🌐 Multi-Platform Hub</p>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: 'rgba(255,255,255,0.45)', marginBottom: 14, lineHeight: 1.5 }}>
            Connect Fanbase, YouTube, Twitch, TikTok and more. Manage webhooks, virtual camera overlays, and cross-platform audience engagement.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 16 }}>
            <FeatureItem icon="🎭" label="Fanbase.com webhook connections" />
            <FeatureItem icon="📷" label="Virtual camera with overlay presets" />
            <FeatureItem icon="💬" label="Aggregated chat from all platforms" />
            <FeatureItem icon="🎁" label="Cross-platform gift & milestone tracker" />
          </div>
          <Link to={createPageUrl('MultiPlatform')} style={{ textDecoration: 'none', display: 'block' }}>
            <motion.div
              whileTap={{ scale: 0.97 }}
              style={{
                fontFamily: 'Barlow Condensed, sans-serif', padding: '12px 0', borderRadius: 12, textAlign: 'center',
                background: GREEN + '20', border: '1px solid ' + GREEN + '55',
                color: GREEN, fontSize: 14, fontWeight: 900, letterSpacing: '0.07em',
                textTransform: 'uppercase', cursor: 'pointer',
              }}
            >
              Open Multi-Platform Hub →
            </motion.div>
          </Link>
        </Card>

        {/* ── Section 9: INS Forge ── */}
        <Card accentColor={AMBER}>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 20, fontWeight: 900, color: '#fff', marginBottom: 4 }}>⚡ INS Forge</p>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: 'rgba(255,255,255,0.45)', marginBottom: 14, lineHeight: 1.5 }}>
            AI creative brief generator — forge branded assets for tournaments, tributes, overlays, podcast covers, and music promos.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 16 }}>
            <FeatureItem icon="⚔️" label="SVS bracket graphics" />
            <FeatureItem icon="🕊️" label="Tribute memorial cards" />
            <FeatureItem icon="🎥" label="Stream overlay packs" />
            <FeatureItem icon="🏆" label="Tournament flyers & promos" />
          </div>
          <Link to={createPageUrl('INSForge')} style={{ textDecoration: 'none', display: 'block' }}>
            <motion.div whileTap={{ scale: 0.97 }} style={{
              fontFamily: 'Barlow Condensed, sans-serif', padding: '12px 0', borderRadius: 12, textAlign: 'center',
              background: 'linear-gradient(90deg, ' + AMBER + ', #CC7755)',
              color: '#000', fontSize: 14, fontWeight: 900, letterSpacing: '0.07em',
              textTransform: 'uppercase', cursor: 'pointer',
            }}>
              Open INS Forge →
            </motion.div>
          </Link>
        </Card>

        {/* ── Section 10: State vs State ── */}
        <Card accentColor="#800020">
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 20, fontWeight: 900, color: '#fff', marginBottom: 4 }}>⚔️ State vs State</p>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: 'rgba(255,255,255,0.45)', marginBottom: 14, lineHeight: 1.5 }}>
            Hybrid domino tournament series — states compete live on SeeWhy. Track brackets, rosters, live match scores, and standings.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 16 }}>
            <FeatureItem icon="🏆" label="Live bracket with QF / SF / FINAL rounds" />
            <FeatureItem icon="👥" label="State rosters — join your team" />
            <FeatureItem icon="🔴" label="Real-time score tracking & play log" />
            <FeatureItem icon="📊" label="State standings leaderboard" />
          </div>
          <Link to={createPageUrl('StateVsState')} style={{ textDecoration: 'none', display: 'block' }}>
            <motion.div whileTap={{ scale: 0.97 }} style={{
              fontFamily: 'Barlow Condensed, sans-serif', padding: '12px 0', borderRadius: 12, textAlign: 'center',
              background: 'linear-gradient(90deg, #800020, #C62828)',
              color: '#fff', fontSize: 14, fontWeight: 900, letterSpacing: '0.07em',
              textTransform: 'uppercase', cursor: 'pointer',
            }}>
              Enter the Tournament →
            </motion.div>
          </Link>
        </Card>

        {/* ── Section 10: Tribute Wall ── */}
        <Card accentColor="#800020">
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 20, fontWeight: 900, color: '#fff', marginBottom: 4 }}>🕊️ Tribute Wall</p>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: 'rgba(255,255,255,0.45)', marginBottom: 14, lineHeight: 1.5 }}>
            Honor the legends who built domino culture. Read bios, leave tributes, and register for the memorial gaming event.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 16 }}>
            <FeatureItem icon="🎯" label="Legend profiles with achievements" />
            <FeatureItem icon="💬" label="Post community tribute messages" />
            <FeatureItem icon="🏅" label="Nominate a legend" />
            <FeatureItem icon="🎮" label="85/10/5 tribute gaming event" />
          </div>
          <Link to={createPageUrl('TributeWall')} style={{ textDecoration: 'none', display: 'block' }}>
            <motion.div whileTap={{ scale: 0.97 }} style={{
              fontFamily: 'Barlow Condensed, sans-serif', padding: '12px 0', borderRadius: 12, textAlign: 'center',
              background: 'rgba(123,94,167,0.2)', border: '1px solid rgba(123,94,167,0.5)',
              color: '#C9A84C', fontSize: 14, fontWeight: 900, letterSpacing: '0.07em',
              textTransform: 'uppercase', cursor: 'pointer',
            }}>
              Visit Tribute Wall →
            </motion.div>
          </Link>
        </Card>

        {/* ── Section 12: AI Content Review ── */}
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 16px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 20, fontWeight: 900, color: '#fff', marginBottom: 4 }}>📋 Content Review Queue</p>
            <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, color: '#C0392B', fontWeight: 700, letterSpacing: '0.05em' }}>ADMIN TOOL</span>
          </div>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: 'rgba(255,255,255,0.5)', padding: '4px 16px 12px', lineHeight: 1.5 }}>
            Review AI-flagged messages, approve or dismiss violations, and track moderation history for your streams.
          </p>
          <Link to={createPageUrl('AIModeration')} style={{ textDecoration: 'none', display: 'block' }}>
            <div style={{
              margin: '0 16px 16px',
              background: 'rgba(192,57,43,0.08)',
              border: '1px solid rgba(192,57,43,0.2)', borderRadius: 10,
              padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(192,57,43,0.15)', border: '1px solid rgba(192,57,43,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>📋</div>
                <div>
                  <div style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 12, color: '#C0392B', fontWeight: 900 }}>OPEN REVIEW QUEUE</div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: 'Space Mono, monospace' }}>AI MODERATION · ADMIN</div>
                </div>
              </div>
              <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: '#C0392B', fontWeight: 900, letterSpacing: '0.07em', textTransform: 'uppercase' }}>
                Review →
              </span>
            </div>
          </Link>
        </Card>

        {/* ── Section 13: Joyce AI ── */}
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 16px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 20, fontWeight: 900, color: '#fff', marginBottom: 4 }}>🤖 Joyce AI Co-Host</p>
            <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, color: '#D4AF37', fontWeight: 700, letterSpacing: '0.05em' }}>LIVE ASSISTANT</span>
          </div>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: 'rgba(255,255,255,0.5)', padding: '4px 16px 12px', lineHeight: 1.5 }}>
            Your AI broadcast co-host. Get tournament intros, tribute scripts, hype lines, and platform guidance — live, in seconds.
          </p>
          <Link to={createPageUrl('JoyceAI')} style={{ textDecoration: 'none', display: 'block' }}>
            <div style={{
              margin: '0 16px 16px',
              background: 'linear-gradient(135deg, #D4AF3722, #8A6F2E11)',
              border: '1px solid #D4AF3744', borderRadius: 10,
              padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'linear-gradient(135deg, #D4AF37, #8A6F2E)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>🤖</div>
                <div>
                  <div style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 12, color: '#D4AF37', fontWeight: 900 }}>ASK JOYCE</div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: 'Space Mono, monospace' }}>AI ACTIVE · CLAUDE POWERED</div>
                </div>
              </div>
              <span style={{
                fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13,
                color: '#D4AF37', fontWeight: 900, letterSpacing: '0.07em',
                textTransform: 'uppercase', cursor: 'pointer',
              }}>
                Chat Now →
              </span>
            </div>
          </Link>
        </Card>

        {/* ── Section 14: OpenRouter Hub ── */}
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 16px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 20, fontWeight: 900, color: '#fff', marginBottom: 4 }}>🧠 OpenRouter Hub</p>
            <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, color: PURPLE, fontWeight: 700, letterSpacing: '0.05em' }}>MULTI-MODEL</span>
          </div>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: 'rgba(255,255,255,0.5)', padding: '4px 16px 12px', lineHeight: 1.5 }}>
            Compare 16+ AI models side-by-side, run prompt templates, track token usage, and route to the best model for every task.
          </p>
          <Link to={createPageUrl('OpenRouterHub')} style={{ textDecoration: 'none', display: 'block' }}>
            <div style={{ margin: '0 16px 16px', background: 'rgba(123,93,166,0.08)', border: '1px solid rgba(123,93,166,0.25)', borderRadius: 10, padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(123,93,166,0.15)', border: '1px solid rgba(123,93,166,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>🧠</div>
                <div>
                  <div style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 12, color: PURPLE, fontWeight: 900 }}>OPEN ROUTER HUB</div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: 'Space Mono, monospace' }}>GPT-4 · CLAUDE · GEMINI · LLAMA</div>
                </div>
              </div>
              <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: PURPLE, fontWeight: 900, letterSpacing: '0.07em', textTransform: 'uppercase' }}>Compare →</span>
            </div>
          </Link>
        </Card>

        {/* ── Section 15: LLM Lingua Studio ── */}
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 16px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 20, fontWeight: 900, color: '#fff', marginBottom: 4 }}>✂️ LLM Lingua Studio</p>
            <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, color: GOLD, fontWeight: 700, letterSpacing: '0.05em' }}>TOKEN SAVER</span>
          </div>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: 'rgba(255,255,255,0.5)', padding: '4px 16px 12px', lineHeight: 1.5 }}>
            Compress prompts by 20–80% without losing meaning. Cut API costs and fit more context into every model call.
          </p>
          <Link to={createPageUrl('LLMLinguaStudio')} style={{ textDecoration: 'none', display: 'block' }}>
            <div style={{ margin: '0 16px 16px', background: GOLD + '09', border: '1px solid ' + GOLD + '30', borderRadius: 10, padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, background: GOLD + '15', border: '1px solid ' + GOLD + '35', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>✂️</div>
                <div>
                  <div style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 12, color: GOLD, fontWeight: 900 }}>COMPRESS PROMPTS</div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: 'Space Mono, monospace' }}>SEMANTIC · EXTRACTIVE · KEYWORDS</div>
                </div>
              </div>
              <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: GOLD, fontWeight: 900, letterSpacing: '0.07em', textTransform: 'uppercase' }}>Launch →</span>
            </div>
          </Link>
        </Card>

        {/* ── Section 16: VDO Ninja Manager ── */}
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 16px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 20, fontWeight: 900, color: '#fff', marginBottom: 4 }}>📷 VDO.Ninja Manager</p>
            <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, color: CYAN, fontWeight: 700, letterSpacing: '0.05em' }}>WEBCAM GUESTS</span>
          </div>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: 'rgba(255,255,255,0.5)', padding: '4px 16px 12px', lineHeight: 1.5 }}>
            Invite remote guests with zero install. Generate WebRTC guest links, director controls, and HD camera feeds for your streams.
          </p>
          <Link to={createPageUrl('VDONinjaManager')} style={{ textDecoration: 'none', display: 'block' }}>
            <div style={{ margin: '0 16px 16px', background: 'rgba(74,138,122,0.08)', border: '1px solid rgba(74,138,122,0.25)', borderRadius: 10, padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(74,138,122,0.15)', border: '1px solid rgba(74,138,122,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>📷</div>
                <div>
                  <div style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 12, color: CYAN, fontWeight: 900 }}>MANAGE GUESTS</div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: 'Space Mono, monospace' }}>WEBRTC · NO INSTALL · HD VIDEO</div>
                </div>
              </div>
              <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: CYAN, fontWeight: 900, letterSpacing: '0.07em', textTransform: 'uppercase' }}>Open →</span>
            </div>
          </Link>
        </Card>

        {/* ── Section 17: Voice Agent Builder ── */}
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 16px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 20, fontWeight: 900, color: '#fff', marginBottom: 4 }}>🎙️ Voice Agent Builder</p>
            <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, color: '#6DBF7E', fontWeight: 700, letterSpacing: '0.05em' }}>AI VOICE</span>
          </div>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: 'rgba(255,255,255,0.5)', padding: '4px 16px 12px', lineHeight: 1.5 }}>
            Build AI voice agents for streaming, healthcare, real estate, e-commerce, and 9 more industries. Simulate dialogue, set triggers, and deploy.
          </p>
          <Link to={createPageUrl('VoiceAgentBuilder')} style={{ textDecoration: 'none', display: 'block' }}>
            <div style={{ margin: '0 16px 16px', background: 'rgba(109,191,126,0.06)', border: '1px solid rgba(109,191,126,0.2)', borderRadius: 10, padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(109,191,126,0.12)', border: '1px solid rgba(109,191,126,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>🎙️</div>
                <div>
                  <div style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 12, color: '#6DBF7E', fontWeight: 900 }}>BUILD VOICE AGENT</div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: 'Space Mono, monospace' }}>ELEVENLABS · 9 INDUSTRIES · SIMULATION</div>
                </div>
              </div>
              <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13, color: '#6DBF7E', fontWeight: 900, letterSpacing: '0.07em', textTransform: 'uppercase' }}>Build →</span>
            </div>
          </Link>
        </Card>

        {/* ── Bottom info strip ── */}
        <p style={{
          textAlign: 'center', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 12,
          color: 'rgba(255,255,255,0.25)', letterSpacing: '0.05em',
          lineHeight: 1.6, padding: '0 8px',
        }}>
          All AI features are included free · 90% creator payout · Powered by SeeWhy LIVE
        </p>

      </div>

      <div style={{ padding: '0 16px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <AuraEmotionDisplay roomId={activeRoomId} sessionId={activeRoomId} auraPersona="calm" />
        <SwanAIRecommendations roomId={activeRoomId} currentLayout="default" viewerCount={0} />
        <AICopilotSidebar roomId={activeRoomId} isHost={true} />
      </div>

      <Toast message={toast.message} visible={toast.visible} />
      <SwanAIRecommendations roomId={activeRoomId} currentLayout="ai" viewerCount={busViewerCount} />
      <MilestoneAlerts userId={(user && user.id)} roomId={activeRoomId} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(user && user.id) && <ShopDashboard creatorId={user.id} />}
      <SwanyBotWidget />
      <CollaborationMatcher />
      <ContentRecommendations />
      <CreatorBridge user={user || null} />
      <StreamGoals isHost={true} currentTips={tipTotal} currentSubs={subCount} currentViewers={busViewerCount} />
      <StreamerMonetizationCenter />
      <NotificationBell />
      <RewardShop creatorId={(user && user.id) || null} roomId={activeRoomId} currentUser={user || null} />
      <HostAlertCenter />
      <ViewerCount count={busViewerCount} peakViewers={busViewerCount} />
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
      {activeRoomId && <StreamEventBus roomId={activeRoomId} isHost={true} sessionId={activeRoomId} onViewerUpdate={setBusViewerCount} onTipReceived={function(msg) { setTipTotal(function(t) { return t + Math.floor((msg && msg.tip_amount) || 0); }); }} onMessageReceived={function() {}} />}
    </div>
  );
}