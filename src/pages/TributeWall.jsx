import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import { base44 } from '@/api/base44Client';
import SpotlightBanner from '../components/community/SpotlightBanner';
import DiscussionFeed from '../components/community/DiscussionFeed';
import GoldenWall from '../components/live/GoldenWall';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import AnnouncementFeed from '../components/community/AnnouncementFeed';
import ShareToSocial from '../components/social/ShareToSocial';
import ContentRecommendations from '../components/social/ContentRecommendations';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import EngagementBadgesDisplay from '../components/live/EngagementBadgesDisplay';
import ChallengeLeaderboard from '../components/community/ChallengeLeaderboard';

import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import CreatorBridge from '../components/social/CreatorBridge';
import StreamGoals from '../components/live/StreamGoals';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import HostAlertCenter from '../components/live/HostAlertCenter';
import ViewerCount from '../components/live/ViewerCount';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var BG      = '#080B18';
var BG2     = '#0D1022';
var BG3     = '#13182C';
var GOLD    = '#D4AF37';
var CRIMSON = '#800020';
var PURPLE  = '#800020';
var PURPLE_L= '#C9A84C';
var T       = { fontFamily: 'Barlow Condensed, sans-serif' };

var GLOBAL_CSS = `
@keyframes glowTribute{0%,100%{box-shadow:0 0 8px #80002044;}50%{box-shadow:0 0 28px #80002099;}}
@keyframes pulse{0%,100%{opacity:1;}50%{opacity:.4;}}
.glow-tribute{animation:glowTribute 2.5s ease infinite;}
`;

function GCard({ children, style, tribute }) {
  return (
    <div className={tribute ? 'glow-tribute' : ''}
      style={{
        borderRadius: 14, padding: 16,
        background: BG3,
        border: `1px solid ${tribute ? PURPLE + '55' : 'rgba(212,175,55,0.1)'}`,
        ...style,
      }}>
      {children}
    </div>
  );
}

function Tag({ label, color }) {
  return (
    <span style={{
      background: (color || GOLD) + '22', color: color || GOLD,
      border: `1px solid ${(color || GOLD)}44`,
      borderRadius: 999, padding: '2px 9px',
      fontSize: 10, fontWeight: 700, letterSpacing: 0.8,
      whiteSpace: 'nowrap', ...T,
    }}>{label}</span>
  );
}

function Btn({ label, icon, onClick, variant = 'gold', size = 'md', disabled, style }) {
  var variants = {
    gold:    `linear-gradient(135deg,${GOLD},#8A6F2E)`,
    ghost:   'transparent',
    ruby:    `linear-gradient(135deg,${CRIMSON},#B22340)`,
    tribute: `linear-gradient(135deg,${PURPLE},${PURPLE_L})`,
  };
  var textColors = { gold: '#07050A', ghost: GOLD, ruby: '#fff', tribute: '#fff' };
  var pads = { sm: '6px 12px', md: '10px 18px', lg: '14px 28px' };
  var fonts = { sm: 11, md: 13, lg: 15 };
  return (
    <button onClick={onClick} disabled={disabled} style={{
      background: variants[variant] || variants.gold,
      color: textColors[variant] || '#fff',
      border: variant === 'ghost' ? `1px solid ${GOLD}66` : 'none',
      borderRadius: 999, padding: pads[size] || pads.md,
      fontSize: fonts[size] || 13, ...T, fontWeight: 700,
      cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1,
      transition: 'all .15s', letterSpacing: 0.5,
      ...(style || {}),
    }}>
      {icon && <span style={{ marginRight: label ? 5 : 0 }}>{icon}</span>}
      {label}
    </button>
  );
}

var LEGENDS = [];

var INIT_MESSAGES = [];

export default function TributeWall() {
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

  var [selected, setSelected] = useState(null);
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, activeRoomId);

  var [tributeMsg, setTributeMsg] = useState('');
  var [messages, setMessages] = useState(INIT_MESSAGES);
  var [aiWriting, setAiWriting] = useState(false);
  var [eventOpen, setEventOpen] = useState(false);
  var [nominateName, setNominateName] = useState('');
  var [nominateState, setNominateState] = useState('');
  var [nominateBio, setNominateBio] = useState('');
  var [nominateOpen, setNominateOpen] = useState(false);
  var [submitted, setSubmitted] = useState(false);

  async function aiWriteTribute() {
    if (!selected || aiWriting) return;
    setAiWriting(true);
    try {
      var _tribR = await fetch(API_BASE + '/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ message: 'Write a heartfelt tribute message for a fallen domino legend named ' + (selected && selected.name) + '. 2-3 sentences, respectful and celebratory of their legacy.', system: 'You are TributeWall AI for SeeWhy LIVE. Write only the tribute text, no preamble.' }) }).then(function(r) { return r.ok ? r.json() : {}; });
      setTributeMsg(_tribR.text || '');
    } catch {
      setTributeMsg(`${selected.name}, your legacy lives in every domino game played in your honor. Thank you for building this culture. Rest easy, Legend. 🙏`);
    }
    setAiWriting(false);
  }

  function postTribute() {
    if (!tributeMsg.trim() || !selected) return;
    var now = new Date().toLocaleDateString();
    setMessages(function(m) { return [...m, { legendId: selected.id, author: 'You', msg: tributeMsg, time: now }]; });
    setTributeMsg('');
  }

  function submitNomination() {
    if (!nominateName.trim()) return;
    setSubmitted(true);
    setTimeout(function() { setNominateOpen(false); setSubmitted(false); setNominateName(''); setNominateState(''); setNominateBio(''); }, 2200);
  }

  var EVENT_DETAILS = [
    { l: 'EVENT DATE', v: 'July 4, 2026' },
    { l: 'PRIZE POOL', v: '$2,500' },
    { l: 'MEMORIAL FUND', v: '5% of All Entry' },
    { l: 'FORMAT', v: 'State vs State' },
    { l: 'SPLIT', v: '85 / 10 / 5' },
    { l: 'PLATFORM', v: 'SeeWhy LIVE' },
  ];

  return (
    <>
      <style>{GLOBAL_CSS}</style>
      <div style={{ minHeight: '100vh', background: BG, padding: '16px 16px 96px' }}>
        <a href="/Leaderboard" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none', color: 'rgba(255,255,255,0.35)', fontSize: 12, fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, letterSpacing: '0.06em', marginBottom: 12 }} aria-label="Back to Leaderboard">← Leaderboard</a>

        {/* Hero */}
        <div className="glow-tribute" style={{
          background: `linear-gradient(135deg,${PURPLE}22,${BG3})`,
          border: `1px solid ${PURPLE}77`, borderRadius: 16, padding: 20,
          textAlign: 'center', marginBottom: 20,
        }}>
          <div style={{ fontSize: 44, marginBottom: 6 }}>🕊️</div>
          <div style={{ fontFamily: "'Bebas Neue', 'Barlow Condensed', sans-serif", fontSize: 30, color: PURPLE_L, letterSpacing: 4, lineHeight: 1 }}>
            IN LOVING MEMORY
          </div>
          <div style={{ ...T, fontSize: 13, color: 'rgba(255,255,255,0.45)', marginTop: 6, lineHeight: 1.6, fontStyle: 'italic' }}>
            Honoring the legends who built domino culture — their legacy lives in every game
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 14, flexWrap: 'wrap' }}>
            <Btn label="TRIBUTE GAMING EVENT" variant="tribute" size="sm" onClick={function() { return setEventOpen(function(v) { return !v; }); }} />
            <Btn label="+ NOMINATE A LEGEND" variant="ghost" size="sm" onClick={function() { return setNominateOpen(function(v) { return !v; }); }} />
          </div>
        </div>

        {/* Event details */}
        {eventOpen && (
          <GCard tribute style={{ marginBottom: 14 }}>
            <div style={{ ...T, fontSize: 16, fontWeight: 900, color: PURPLE_L, marginBottom: 10, letterSpacing: 1 }}>
              🎯 TRIBUTE SOCIAL GAMING EVENT
            </div>
            <div style={{ ...T, fontSize: 13, color: 'rgba(255,255,255,0.6)', lineHeight: 1.7, marginBottom: 14 }}>
              Play in honor of our fallen legends. All entry fees are split 85/10/5 — creator, platform, and 5% directly to the memorial community fund.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
              {EVENT_DETAILS.map(function({ l, v }) { return (
                <div key={l} style={{ background: BG2, borderRadius: 8, padding: 10 }}>
                  <div style={{ ...T, fontSize: 9, color: 'rgba(255,255,255,0.35)', letterSpacing: 1, marginBottom: 3 }}>{l}</div>
                  <div style={{ fontFamily: "'Bebas Neue', 'Barlow Condensed', sans-serif", fontSize: 15, color: PURPLE_L }}>{v}</div>
                </div>
              ); })}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <Link to="/StateVsState" style={{ textDecoration: 'none', flex: 1 }}>
                <Btn label="REGISTER TEAM" variant="tribute" size="sm" style={{ width: '100%' }} />
              </Link>
              <Btn label="SHARE" variant="ghost" size="sm" onClick={function() { try { navigator.share({ title: 'SeeWhy LIVE Tribute Gaming Event', url: window.location.href }); } catch(_) { navigator.clipboard.writeText(window.location.href).catch(function() {}); } }} />
              <Btn label="DONATE" variant="ghost" size="sm" onClick={function() { return window.open('https://seewhy.live/donate', '_blank', 'noopener,noreferrer'); }} />
            </div>
          </GCard>
        )}

        {/* Nominate form */}
        {nominateOpen && (
          <GCard style={{ marginBottom: 14, border: `1px solid ${GOLD}33` }}>
            <div style={{ ...T, fontSize: 15, fontWeight: 900, color: GOLD, marginBottom: 12 }}>+ NOMINATE A LEGEND</div>
            {submitted ? (
              <div style={{ textAlign: 'center', padding: '20px 0' }}>
                <div style={{ fontSize: 32, marginBottom: 8 }}>✅</div>
                <div style={{ ...T, color: GOLD, fontSize: 15 }}>Nomination submitted. Thank you for honoring their legacy.</div>
              </div>
            ) : (
              <>
                <input value={nominateName} onChange={function(e) { return setNominateName(e.target.value); }} placeholder="Full name"
                  style={{ width: '100%', background: BG2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '10px 12px', color: '#fff', ...T, fontSize: 13, outline: 'none', marginBottom: 8, boxSizing: 'border-box' }} />
                <input value={nominateState} onChange={function(e) { return setNominateState(e.target.value); }} placeholder="State / Region"
                  style={{ width: '100%', background: BG2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '10px 12px', color: '#fff', ...T, fontSize: 13, outline: 'none', marginBottom: 8, boxSizing: 'border-box' }} />
                <textarea value={nominateBio} onChange={function(e) { return setNominateBio(e.target.value); }} placeholder="Tell us about their legacy..."
                  rows={3} style={{ width: '100%', background: BG2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '10px 12px', color: '#fff', ...T, fontSize: 13, outline: 'none', resize: 'vertical', boxSizing: 'border-box', marginBottom: 10 }} />
                <div style={{ display: 'flex', gap: 6 }}>
                  <Btn label="SUBMIT NOMINATION" variant="gold" size="sm" style={{ flex: 1 }} onClick={submitNomination} disabled={!nominateName.trim()} />
                  <Btn label="CANCEL" variant="ghost" size="sm" onClick={function() { return setNominateOpen(false); }} />
                </div>
              </>
            )}
          </GCard>
        )}

        {/* Section label */}
        <div style={{ ...T, fontSize: 10, color: 'rgba(255,255,255,0.25)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 12 }}>
          Honoured Legends · {LEGENDS.length}
        </div>

        {/* Legend cards */}
        {LEGENDS.length === 0 && (
          <div style={{ textAlign: 'center', color: 'rgba(255,255,255,0.3)', fontSize: 13, padding: '32px 0', ...T }}>
            No legends added yet — nominations will appear here once approved.
          </div>
        )}
        {LEGENDS.map(function(leg) {
          var isOpen = selected && selected.id === leg.id;
          return (
            <div key={leg.id} style={{ marginBottom: 12, cursor: 'pointer' }}
              onClick={function() { return setSelected(isOpen ? null : leg); }}>
              <div style={{
                borderRadius: 14, padding: 16,
                background: BG3,
                border: `1px solid ${isOpen ? leg.color + '88' : leg.color + '33'}`,
                transition: 'border-color .2s',
              }}>
                {/* Header row */}
                <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
                  <div style={{
                    width: 60, height: 60, borderRadius: '50%', flexShrink: 0,
                    background: `radial-gradient(circle,${leg.color}55,${BG3})`,
                    border: `2px solid ${leg.color}88`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28,
                  }}>{leg.photo}</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontFamily: "'Bebas Neue', 'Barlow Condensed', sans-serif", fontSize: 18, color: '#fff', letterSpacing: 1 }}>
                      {leg.name}
                    </div>
                    <div style={{ ...T, fontSize: 11, color: 'rgba(255,255,255,0.4)', marginTop: 2, fontFamily: 'Space Mono, monospace' }}>
                      {leg.years} · {leg.state}
                    </div>
                    <div style={{ ...T, fontSize: 12, color: 'rgba(255,255,255,0.6)', marginTop: 6, lineHeight: 1.6 }}>
                      {leg.bio}
                    </div>
                  </div>
                  <div style={{ color: isOpen ? leg.color : 'rgba(255,255,255,0.2)', fontSize: 18, transition: 'all .2s', transform: isOpen ? 'rotate(180deg)' : 'none' }}>
                    ▾
                  </div>
                </div>

                {/* Expanded section */}
                {isOpen && (
                  <div style={{ marginTop: 14, borderTop: `1px solid ${leg.color}44`, paddingTop: 14 }}
                    onClick={function(e) { return e.stopPropagation(); }}>
                    <div style={{ ...T, fontSize: 10, color: 'rgba(255,255,255,0.3)', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 8 }}>
                      Achievements
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 16 }}>
                      {leg.achievements.map(function(a) { return <Tag key={a} label={a} color={leg.color} />; })}
                    </div>

                    <div style={{ ...T, fontSize: 10, color: 'rgba(255,255,255,0.3)', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 8 }}>
                      Community Tributes
                    </div>
                    {messages.filter(function(m) { return m.legendId === leg.id; }).map(function(m, i) { return (
                      <div key={i} style={{ background: BG2, borderRadius: 8, padding: '10px 12px', marginBottom: 6 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                          <span style={{ ...T, fontSize: 12, color: leg.color, fontWeight: 700 }}>{m.author}</span>
                          <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.25)', fontFamily: 'Space Mono, monospace' }}>{m.time}</span>
                        </div>
                        <div style={{ ...T, fontSize: 13, color: 'rgba(255,255,255,0.7)', lineHeight: 1.5 }}>{m.msg}</div>
                      </div>
                    ); })}

                    <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
                      <input value={tributeMsg} onChange={function(e) { return setTributeMsg(e.target.value); }}
                        placeholder="Leave a tribute message..."
                        style={{
                          flex: 1, minWidth: 160, background: BG2, border: `1px solid ${leg.color}55`,
                          borderRadius: 999, padding: '8px 14px', color: '#fff', ...T, fontSize: 12, outline: 'none',
                        }} />
                      <Btn
                        label={aiWriting ? '✨ Writing…' : '✨ AI Write'}
                        variant="ghost"
                        size="sm"
                        onClick={aiWriteTribute}
                        disabled={aiWriting}
                        style={{ borderColor: PURPLE + '88', color: PURPLE_L, background: PURPLE + '14' }}
                      />
                      <Btn label="POST" variant="tribute" size="sm" onClick={postTribute} disabled={!tributeMsg.trim()} />
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        <SpotlightBanner communityId={userCommunityId} isAdmin={false} />
        <DiscussionFeed communityId="tribute-wall" />
        <GoldenWall roomId={activeRoomId} isExpanded={false} />
        <MilestoneAlerts creatorId={(user && user.id)} />
        <AnnouncementFeed communityId={userCommunityId} />
        <ShareToSocial content={{ url: window.location.href, title: 'Tribute Wall — SeeWhy LIVE' }} />
        <ContentRecommendations />

        {/* Bottom note */}
        <div style={{ ...T, fontSize: 11, color: 'rgba(255,255,255,0.2)', textAlign: 'center', marginTop: 8 }}>
          🕊️ Their legacy lives in every game played on SeeWhy LIVE
        </div>

        <div style={{ display:'flex', flexDirection:'column', gap:12, padding:'0 16px 24px' }}>
          <OnlineUsersGrid compact maxVisible={10} />
          <CollaborationMatcher />
          <EngagementBadgesDisplay roomId={activeRoomId} userId={(user && user.id)} creatorId={(user && user.id)} />
          <ChallengeLeaderboard challengeId={null} />
        </div>

      </div>
      <SwanAIRecommendations roomId={null} currentLayout="default" viewerCount={0} />
      <MilestoneAlerts userId={(user && user.id) || null} roomId={activeRoomId} />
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
    </>
  );
}
