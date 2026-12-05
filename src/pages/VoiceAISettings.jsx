import { useState, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import { base44 } from '@/api/base44Client';
import { motion } from 'framer-motion';
import AlertConfig from '../components/live/AlertConfig';
import AnnouncementFeed from '../components/community/AnnouncementFeed';
import ZEGOSettingsDrawer from '../components/live/ZEGOSettingsDrawer';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import AIStreamSummary from '../components/live/AIStreamSummary';
import AuraEmotionDisplay from '../components/live/AuraEmotionDisplay';
import ContentRecommendations from '../components/social/ContentRecommendations';
import AIPersonaCustomizer from '../components/live/AIPersonaCustomizer';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import CollaborationMatcher from '../components/social/CollaborationMatcher';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var BG    = '#080B18';
var BG2   = '#0D0A08';
var BG3   = '#13100A';
var GOLD  = '#D4AF37';
var GOLDD = '#8A6F2E';
var SLATE = '#2A2010';
var TEXT  = '#F0E8D4';
var TEXTD = '#C4B596';
var TEXTM = '#8A7A62';
var GREEN = '#6DBF7E';
var PILL  = 999;
var T     = { fontFamily: 'Barlow Condensed, sans-serif' };
var MONO  = { fontFamily: 'Space Mono, monospace' };

var LS_KEY = 'seewhy_voice_settings';
var DEFAULTS = { enabled: true, autoSpeak: true, voice: 'nova', volume: 0.8, speed: 1.0 };

var VOICES = [
  { id: 'nova',    label: 'Nova',    desc: 'Warm & clear — default' },
  { id: 'alloy',   label: 'Alloy',   desc: 'Neutral & balanced' },
  { id: 'echo',    label: 'Echo',    desc: 'Deep & resonant' },
  { id: 'shimmer', label: 'Shimmer', desc: 'Bright & expressive' },
  { id: 'fable',   label: 'Fable',   desc: 'Storyteller tone' },
  { id: 'onyx',    label: 'Onyx',    desc: 'Authoritative' },
];

function load() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(LS_KEY) || '{}') }; }
  catch { return { ...DEFAULTS }; }
}

function Toggle({ value, onChange }) {
  return (
    <button onClick={function() { return onChange(!value); }} style={{
      width: 48, height: 26, borderRadius: 13, border: 'none', cursor: 'pointer',
      background: value ? GOLD : 'rgba(255,255,255,0.12)',
      position: 'relative', transition: 'background 0.2s', flexShrink: 0,
    }}>
      <motion.div
        animate={{ x: value ? 23 : 3 }}
        transition={{ type: 'spring', stiffness: 500, damping: 35 }}
        style={{ position: 'absolute', top: 3, width: 20, height: 20, borderRadius: 10, background: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,0.4)' }}
      />
    </button>
  );
}

export default function VoiceAISettings() {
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
  var [vs, setVs] = useState(load);
  var [saved, setSaved] = useState(false);
  var [showZEGOSettings, setShowZEGOSettings] = useState(false);

  var update = useCallback(function(key, val) {
    setVs(function(prev) {
      var next = { ...prev, [key]: val };
      localStorage.setItem(LS_KEY, JSON.stringify(next));
      return next;
    });
    setSaved(true);
    setTimeout(function() { return setSaved(false); }, 1500);
  }, []);

  function testVoice() {
    fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: "SeeWhy LIVE — Voice AI ready. Let's go!", voice: vs.voice, speed: vs.speed }),
    }).then(function(r) { return r.blob(); }).then(function(b) {
      var a = new Audio(URL.createObjectURL(b));
      a.volume = vs.volume;
      a.play();
    }).catch(function() {});
  }

  return (
    <div style={{ minHeight: '100vh', background: BG, display: 'flex', flexDirection: 'column' }}>
      {/* Header */}
      <div style={{ padding: '16px 20px', background: BG2, borderBottom: `1px solid ${SLATE}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <a href="/AIHub" style={{ display: 'flex', alignItems: 'center', gap: 4, textDecoration: 'none', color: 'rgba(255,255,255,0.3)', fontSize: 11, ...T, fontWeight: 700, letterSpacing: '0.06em' }}>← AI Hub</a>
            <Link to={createPageUrl('BroadcastStudio')} style={{ textDecoration: 'none', color: 'rgba(212,175,55,0.5)', fontSize: 11, ...T, fontWeight: 700, letterSpacing: '0.06em' }}>Studio →</Link>
            <Link to={createPageUrl('Settings')} style={{ textDecoration: 'none', color: 'rgba(212,175,55,0.35)', fontSize: 11, ...T, fontWeight: 700, letterSpacing: '0.06em' }}>Settings →</Link>
          </div>
          <div style={{ width: 44, height: 44, borderRadius: '50%', background: `linear-gradient(135deg, ${GOLD}, ${GOLDD})`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>🔊</div>
          <div>
            <div style={{ ...T, fontSize: 20, fontWeight: 900, color: TEXT, letterSpacing: '0.06em', lineHeight: 1 }}>VOICE AI</div>
            <div style={{ ...MONO, fontSize: 9, color: TEXTM, letterSpacing: '0.1em', marginTop: 2 }}>SETTINGS · ALL AI PERSONAS</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {saved && (
            <span style={{ ...MONO, fontSize: 9, color: GREEN, letterSpacing: '0.08em' }}>✓ SAVED</span>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '4px 10px', borderRadius: PILL, background: vs.enabled ? 'rgba(109,191,126,0.12)' : 'rgba(255,255,255,0.05)', border: `1px solid ${vs.enabled ? 'rgba(109,191,126,0.3)' : 'rgba(255,255,255,0.1)'}` }}>
            <div style={{ width: 6, height: 6, borderRadius: '50%', background: vs.enabled ? GREEN : TEXTM }} />
            <span style={{ ...MONO, fontSize: 9, color: vs.enabled ? GREEN : TEXTM, fontWeight: 700 }}>{vs.enabled ? 'VOICE ON' : 'VOICE OFF'}</span>
          </div>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '16px', display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 480, width: '100%', margin: '0 auto' }}>

        {/* Enable / Auto-Speak toggles */}
        <div style={{ background: BG3, borderRadius: 16, border: `1px solid ${SLATE}`, padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ ...MONO, fontSize: 9, color: TEXTM, letterSpacing: '0.12em', marginBottom: -4 }}>CONTROLS</div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ ...T, fontSize: 15, fontWeight: 700, color: TEXT }}>Voice AI Enabled</div>
              <div style={{ ...MONO, fontSize: 10, color: TEXTM, marginTop: 2 }}>All AI personas speak out loud</div>
            </div>
            <Toggle value={vs.enabled} onChange={function(v) { return update('enabled', v); }} />
          </div>
          <div style={{ height: 1, background: `rgba(255,255,255,0.05)` }} />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ ...T, fontSize: 15, fontWeight: 700, color: TEXT }}>Auto-Speak Replies</div>
              <div style={{ ...MONO, fontSize: 10, color: TEXTM, marginTop: 2 }}>Speak every AI response automatically</div>
            </div>
            <Toggle value={vs.autoSpeak} onChange={function(v) { return update('autoSpeak', v); }} />
          </div>
        </div>

        {/* Voice selection */}
        <div style={{ background: BG3, borderRadius: 16, border: `1px solid ${SLATE}`, padding: '16px 18px' }}>
          <div style={{ ...MONO, fontSize: 9, color: TEXTM, letterSpacing: '0.12em', marginBottom: 12 }}>SELECT VOICE</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {VOICES.map(function(v) { return (
              <motion.button
                key={v.id}
                whileTap={{ scale: 0.97 }}
                onClick={function() { return update('voice', v.id); }}
                style={{
                  display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px',
                  borderRadius: 12, border: `1px solid ${vs.voice === v.id ? GOLD + '88' : 'rgba(255,255,255,0.07)'}`,
                  background: vs.voice === v.id ? `rgba(212,175,55,0.1)` : 'rgba(255,255,255,0.03)',
                  cursor: 'pointer', textAlign: 'left',
                }}
              >
                <div style={{ width: 16, height: 16, borderRadius: 8, border: `2px solid ${vs.voice === v.id ? GOLD : TEXTM}`, background: vs.voice === v.id ? GOLD : 'transparent', flexShrink: 0 }} />
                <div>
                  <div style={{ ...T, fontSize: 14, fontWeight: 900, color: vs.voice === v.id ? GOLD : TEXT, letterSpacing: '0.04em' }}>{v.label}</div>
                  <div style={{ ...MONO, fontSize: 10, color: TEXTM, marginTop: 1 }}>{v.desc}</div>
                </div>
              </motion.button>
            ); })}
          </div>
        </div>

        {/* Volume & Speed */}
        <div style={{ background: BG3, borderRadius: 16, border: `1px solid ${SLATE}`, padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ ...MONO, fontSize: 9, color: TEXTM, letterSpacing: '0.12em', marginBottom: -6 }}>VOLUME & SPEED</div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ ...T, fontSize: 14, fontWeight: 700, color: TEXT }}>Volume</span>
              <span style={{ ...MONO, fontSize: 12, color: GOLD }}>{Math.round(vs.volume * 100)}%</span>
            </div>
            <input
              type="range" min={0} max={1} step={0.05} value={vs.volume}
              onChange={function(e) { return update('volume', parseFloat(e.target.value)); }}
              style={{ width: '100%', accentColor: GOLD }}
            />
          </div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ ...T, fontSize: 14, fontWeight: 700, color: TEXT }}>Speed</span>
              <span style={{ ...MONO, fontSize: 12, color: GOLD }}>{vs.speed.toFixed(1)}x</span>
            </div>
            <input
              type="range" min={0.5} max={2.0} step={0.1} value={vs.speed}
              onChange={function(e) { return update('speed', parseFloat(e.target.value)); }}
              style={{ width: '100%', accentColor: GOLD }}
            />
          </div>
        </div>

        {/* Test Voice button */}
        <motion.button
          whileTap={{ scale: 0.96 }}
          onClick={testVoice}
          disabled={!vs.enabled}
          style={{
            width: '100%', padding: '14px 0', borderRadius: 12, border: 'none',
            background: vs.enabled ? `linear-gradient(135deg, ${GOLD}, ${GOLDD})` : SLATE,
            color: vs.enabled ? BG : TEXTM, cursor: vs.enabled ? 'pointer' : 'not-allowed',
            ...T, fontSize: 15, fontWeight: 900, letterSpacing: '0.08em', textTransform: 'uppercase',
          }}
        >
          🔊 Test Voice
        </motion.button>

        {/* Alert + feed integration */}
        <div style={{ marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <AlertConfig creatorId={(user && user.id)} />
          <AnnouncementFeed communityId={userCommunityId} />
        </div>

        {/* Cross-links */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingBottom: 16 }}>
          {[
            { to: createPageUrl('JoyceAI'),  label: '🤖 Joyce AI',  color: 'rgba(212,175,55,0.12)', border: 'rgba(212,175,55,0.25)', text: GOLD },
            { to: createPageUrl('AuraAI'),   label: '✨ Aura AI',   color: 'rgba(212,175,55,0.08)', border: 'rgba(212,175,55,0.2)',  text: GOLD },
            { to: createPageUrl('SwanyBotPage'), label: '🎮 SwanyBot', color: 'rgba(204,119,85,0.1)', border: 'rgba(204,119,85,0.25)', text: '#CC7755' },
          ].map(function(item) { return (
            <Link key={item.to} to={item.to} style={{ textDecoration: 'none' }}>
              <button style={{ ...T, padding: '7px 16px', borderRadius: PILL, border: `1px solid ${item.border}`, background: item.color, color: item.text, cursor: 'pointer', fontSize: 12, fontWeight: 900, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                {item.label}
              </button>
            </Link>
          ); })}
        </div>

        <div style={{ ...MONO, fontSize: 9, color: TEXTM, textAlign: 'center', paddingBottom: 24 }}>
          Voice settings apply to Joyce AI · Aura AI · SwanyBot · Guardian AI
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 20 }}>
          <ZEGOSettingsDrawer isOpen={showZEGOSettings} onClose={function() { return setShowZEGOSettings(false); }} roomId={activeRoomId} />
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
          <BackgroundCustomizer onBackgroundChange={function() {}} />
          <AIPersonaCustomizer roomId={activeRoomId} sessionId={activeRoomId} onCustomized={function() {}} />
          <AIStreamSummary roomId={activeRoomId} isHost={true} streamTitle="" viewerCount={0} elapsedSeconds={0} />
          <AuraEmotionDisplay roomId={activeRoomId} sessionId={activeRoomId} />
          <ContentRecommendations />
          <OnlineUsersGrid compact maxVisible={10} />
          <CollaborationMatcher />
        </div>
      </div>
    </div>
  );
}