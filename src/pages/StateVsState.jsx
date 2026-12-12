import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import LeaderboardPanel from '../components/live/LeaderboardPanel';
import PKBattleProgress from '../components/pk/PKBattleProgress';
import BattleMode from '../components/streaming/BattleMode';
import SocialLeaderboard from '../components/watchparty/SocialLeaderboard';
import GiftShopTray from '../components/live/GiftShopTray';
import BattleScoreboard from '../components/live/BattleScoreboard';
import TournamentBracket from '../components/pk/TournamentBracket';
import EngagementBadgesDisplay from '../components/live/EngagementBadgesDisplay';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import ContentRecommendations from '../components/social/ContentRecommendations';


import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}


var BG   = '#080B18';
var BG2  = '#0D1022';
var BG3  = '#13182C';
var GOLD = '#D4AF37';
var CRIMSON = '#800020';
var BLUE  = '#D4854A';
var RED2  = '#C62828';
var TEAL  = '#6DBF7E';
var CYAN  = '#D4AF37';
var T     = { fontFamily: 'Barlow Condensed, sans-serif' };

var SVS_BRACKET_ID = 'svs_bracket_v1';
var SVS_MATCH_ID   = 'svs_sf1_live';

var STATES_DATA = [
  { id: 'wa', name: 'Washington', abbr: 'WA', color: BLUE,        record: { w: 0, l: 0 }, pts: 0, players: [] },
  { id: 'ca', name: 'California', abbr: 'CA', color: '#6DBF7E',   record: { w: 0, l: 0 }, pts: 0, players: [] },
  { id: 'tx', name: 'Texas',      abbr: 'TX', color: '#B71C1C',   record: { w: 0, l: 0 }, pts: 0, players: [] },
  { id: 'fl', name: 'Florida',    abbr: 'FL', color: '#C0392B',   record: { w: 0, l: 0 }, pts: 0, players: [] },
  { id: 'ny', name: 'New York',   abbr: 'NY', color: '#D4AF37',   record: { w: 0, l: 0 }, pts: 0, players: [] },
  { id: 'ga', name: 'Georgia',    abbr: 'GA', color: '#CC7755',   record: { w: 0, l: 0 }, pts: 0, players: [] },
];

var BRACKET_MATCHES = [
  { id: 'qf1',   round: 'QF',    status: 'upcoming', teamA: 'wa',  teamB: 'ny',  scoreA: 0, scoreB: 0 },
  { id: 'qf2',   round: 'QF',    status: 'upcoming', teamA: 'fl',  teamB: 'ga',  scoreA: 0, scoreB: 0 },
  { id: 'qf3',   round: 'QF',    status: 'upcoming', teamA: 'ca',  teamB: 'tx',  scoreA: 0, scoreB: 0 },
  { id: 'sf1',   round: 'SF',    status: 'upcoming', teamA: null,  teamB: null,  scoreA: 0, scoreB: 0 },
  { id: 'sf2',   round: 'SF',    status: 'upcoming', teamA: null,  teamB: null,  scoreA: 0, scoreB: 0 },
  { id: 'final', round: 'FINAL', status: 'upcoming', teamA: null,  teamB: null,  scoreA: 0, scoreB: 0 },
];

var INITIAL_PLAYS = [];

function GCard({ children, style = {}, glow = false }) {
  return (
    <div className="sw-surface" style={{
      border: `1px solid ${glow ? 'rgba(212,175,55,0.5)' : 'rgba(255,255,255,0.09)'}`,
      padding: 14,
      boxShadow: glow
        ? '0 0 0 1px rgba(212,175,55,0.16), 0 10px 34px rgba(212,175,55,0.16), var(--sh-2)'
        : 'var(--sh-2)',
      transition: 'box-shadow 0.3s, border-color 0.3s',
      ...style,
    }}>
      {children}
    </div>
  );
}

function Tag({ label, color }) {
  return (
    <span style={{
      background: color + '22',
      color: color,
      border: `1px solid ${color}44`,
      borderRadius: 999,
      padding: '2px 9px',
      fontSize: 10,
      fontFamily: 'Barlow Condensed, sans-serif',
      fontWeight: 700,
      letterSpacing: '0.04em',
      textTransform: 'uppercase',
      whiteSpace: 'nowrap',
    }}>
      {label}
    </span>
  );
}

function Btn({ label, icon, onClick, variant = 'gold', size = 'md', disabled = false, style = {} }) {
  var base = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    border: 'none',
    borderRadius: 8,
    cursor: disabled ? 'not-allowed' : 'pointer',
    fontFamily: 'Barlow Condensed, sans-serif',
    fontWeight: 700,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    transition: 'opacity 0.2s, transform 0.15s',
    opacity: disabled ? 0.5 : 1,
    fontSize: size === 'sm' ? 11 : size === 'lg' ? 15 : 13,
    padding: size === 'sm' ? '5px 12px' : size === 'lg' ? '11px 24px' : '8px 16px',
  };
  var variants = {
    gold: { background: GOLD, color: '#000' },
    ghost: { background: 'transparent', color: GOLD, border: `1px solid ${GOLD}66` },
    ruby: { background: CRIMSON, color: '#fff' },
    state: { background: `linear-gradient(135deg, ${BLUE}, ${RED2})`, color: '#fff' },
  };
  return (
    <button
      onClick={disabled ? undefined : onClick}
      style={{ ...base, ...variants[variant], ...style }}
    >
      {icon && <span>{icon}</span>}
      {label}
    </button>
  );
}

function StateCircle({ stateId, size = 36 }) {
  var s = STATES_DATA.find(function(x) { return x.id === stateId; });
  if (!s) return (
    <div style={{
      width: size, height: size, borderRadius: '50%',
      background: BG3,
      border: '1px solid rgba(255,255,255,0.1)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: size * 0.28, fontFamily: 'Bebas Neue, Barlow Condensed, sans-serif',
      color: 'rgba(255,255,255,0.3)',
    }}>?</div>
  );
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%',
      background: s.color,
      border: `2px solid ${s.color}88`,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: size * 0.3, fontFamily: 'Bebas Neue, Barlow Condensed, sans-serif',
      color: '#fff',
      fontWeight: 700,
      flexShrink: 0,
    }}>
      {s.abbr}
    </div>
  );
}

function getState(id) {
  return STATES_DATA.find(function(x) { return x.id === id; }) || null;
}

function BracketView({ matches, wlMap = {} }) {
  var rounds = ['QF', 'SF', 'FINAL'];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {rounds.map(function(round) {
        var rMatches = matches.filter(function(m) { return m.round === round; });
        return (
          <div key={round}>
            <div style={{ ...T, fontSize: 11, fontWeight: 700, color: GOLD, letterSpacing: '0.12em', marginBottom: 8 }}>
              — {round} —
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {rMatches.map(function(m) {
                var isLive = m.status === 'live';
                var isDone = m.status === 'complete';
                var sA = getState(m.teamA);
                var sB = getState(m.teamB);
                return (
                  <GCard key={m.id} glow={isLive}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <Tag label={m.round} color={GOLD} />
                        {isLive && <Tag label="LIVE" color={RED2} />}
                        {isDone && <Tag label="COMPLETE" color={TEAL} />}
                        {!isLive && !isDone && <Tag label="UPCOMING" color="rgba(255,255,255,0.35)" />}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1 }}>
                        <StateCircle stateId={m.teamA} size={40} />
                        <div>
                          <div style={{ fontFamily: 'Bebas Neue, Barlow Condensed, sans-serif', fontSize: 18, color: '#fff', lineHeight: 1 }}>
                            {sA ? sA.name : 'TBD'}
                          </div>
                          {sA && <div style={{ ...T, fontSize: 10, color: 'rgba(255,255,255,0.45)' }}>{((wlMap[m.teamA] && wlMap[m.teamA].w) || sA.record.w)}W–{((wlMap[m.teamA] && wlMap[m.teamA].l) || sA.record.l)}L</div>}
                        </div>
                      </div>
                      <div style={{ textAlign: 'center', flexShrink: 0 }}>
                        <div style={{
                          fontFamily: 'Bebas Neue, Barlow Condensed, sans-serif',
                          fontSize: 32,
                          color: isLive ? GOLD : isDone ? '#fff' : 'rgba(255,255,255,0.2)',
                          letterSpacing: 2,
                          lineHeight: 1,
                        }}>
                          {isDone || isLive ? `${m.scoreA}–${m.scoreB}` : 'VS'}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, justifyContent: 'flex-end' }}>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontFamily: 'Bebas Neue, Barlow Condensed, sans-serif', fontSize: 18, color: '#fff', lineHeight: 1 }}>
                            {sB ? sB.name : 'TBD'}
                          </div>
                          {sB && <div style={{ ...T, fontSize: 10, color: 'rgba(255,255,255,0.45)' }}>{((wlMap[m.teamB] && wlMap[m.teamB].w) || sB.record.w)}W–{((wlMap[m.teamB] && wlMap[m.teamB].l) || sB.record.l)}L</div>}
                        </div>
                        <StateCircle stateId={m.teamB} size={40} />
                      </div>
                    </div>
                    {isLive && (
                      <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
                        <Link to="/Discover" style={{ textDecoration: 'none' }}>
                          <Btn label="WATCH NOW" variant="gold" size="sm" />
                        </Link>
                        <Link to="/WatchParty" style={{ textDecoration: 'none' }}>
                          <Btn label="WATCH PARTY" variant="ghost" size="sm" />
                        </Link>
                      </div>
                    )}
                  </GCard>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RostersView({ wlMap = {} }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {STATES_DATA.map(function(s) { return (
        <GCard key={s.id}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
            <StateCircle stateId={s.id} size={44} />
            <div>
              <div style={{ fontFamily: 'Bebas Neue, Barlow Condensed, sans-serif', fontSize: 20, color: '#fff', lineHeight: 1 }}>{s.name}</div>
              <div style={{ ...T, fontSize: 11, color: s.color, fontWeight: 700 }}>{((wlMap[s.id] && wlMap[s.id].w) || s.record.w)}W – {((wlMap[s.id] && wlMap[s.id].l) || s.record.l)}L · {s.pts} PTS</div>
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
            {s.players.map(function(p) { return (
              <span key={p} style={{
                background: s.color + '22',
                border: `1px solid ${s.color}44`,
                color: '#fff',
                borderRadius: 20,
                padding: '3px 10px',
                fontSize: 11,
                fontFamily: 'Barlow Condensed, sans-serif',
                fontWeight: 600,
              }}>{p}</span>
            ); })}
          </div>
          <Btn label="JOIN TEAM" variant="ghost" size="sm" />
        </GCard>
      ); })}
    </div>
  );
}

function LiveMatchView() {
  var qc = useQueryClient();
  var wa = getState('wa');
  var fl = getState('fl');

  var { data: matchRec } = useQuery({
    queryKey: ['svs-live-match'],
    queryFn: function() {
      return fetch(API_BASE + '/battles/active', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.battles ? d.battles : (d && d.battle ? [d.battle] : [])); });
    },
    select: function(data) { return data[0] || null; },
    refetchInterval: 15000,
  });

  useEffect(function() {
    var unsub = function() {};
    return unsub;
  }, [qc]);

  var scoreWa = (matchRec && matchRec.creator_tips) || 4;
  var scoreFl = (matchRec && matchRec.challenger_tips) || 3;

  var { data: playMsgs = [] } = useQuery({
    queryKey: ['svs-play-log', (matchRec && matchRec.id)],
    queryFn: function() {
      if (!matchRec || !matchRec.id) return [];
      return fetch(API_BASE + '/battles/' + encodeURIComponent(matchRec.id) + '/log?limit=50', {
        headers: { 'Authorization': 'Bearer ' + getToken() },
      }).then(function(r) { return r.ok ? r.json() : []; });
    },
    enabled: !!(matchRec && matchRec.id),
    refetchInterval: 20000,
  });

  useEffect(function() {
    var unsub = function() {};
    return unsub;
  }, [qc]);

  var addGameMut = useMutation({
    mutationFn: async function(side) {
      var newWa = scoreWa + (side === 'wa' ? 1 : 0);
      var newFl = scoreFl + (side === 'fl' ? 1 : 0);
      var payload = { creator_tips: newWa, challenger_tips: newFl, status: 'live' };
      if (matchRec) {
        return fetch(API_BASE + '/battles/' + encodeURIComponent(matchRec.id), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
          body: JSON.stringify(payload),
        }).then(function(r) { return r.ok ? r.json() : { ok: true }; });
      }
      return fetch(API_BASE + '/battles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify(Object.assign({ creator_name: wa && wa.name, challenger_name: fl && fl.name }, payload)),
      }).then(function(r) { return r.ok ? r.json() : { id: null }; });
    },
    onSuccess: function() { return qc.invalidateQueries({ queryKey: ['svs-live-match'] }); },
  });

  var addPlayMut = useMutation({
    mutationFn: function(msg) {
      if (!matchRec) return Promise.resolve({ id: null });
      return fetch(API_BASE + '/battles/' + encodeURIComponent(matchRec.id) + '/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ message: msg || '' }),
      }).then(function(r) { return r.ok ? r.json() : { id: null }; });
    },
    onSuccess: function() { return qc.invalidateQueries({ queryKey: ['svs-play-log'] }); },
  });

  var plays = playMsgs.length > 0
    ? playMsgs.map(function(p) {
        var m = p.content.match(/^(.*?)\s*\(\+(\d+)\)$/);
        return {
          id: p.id,
          time: new Date(p.created_at).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' }),
          player: p.user_name,
          action: m ? m[1] : p.content,
          pts: m ? parseInt(m[2]) : 1,
        };
      })
    : INITIAL_PLAYS;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <GCard glow>
        <div style={{ textAlign: 'center', marginBottom: 6 }}>
          <Tag label="SEMIFINAL · LIVE" color={RED2} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', gap: 8 }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, flex: 1 }}>
            <StateCircle stateId="wa" size={56} />
            <div style={{ fontFamily: 'Bebas Neue, Barlow Condensed, sans-serif', fontSize: 16, color: '#fff' }}>{wa.name}</div>
          </div>
          <div style={{ textAlign: 'center', flex: 1 }}>
            <div style={{
              fontFamily: 'Bebas Neue, Barlow Condensed, sans-serif',
              fontSize: 56, color: GOLD, lineHeight: 1, letterSpacing: 4,
            }}>
              {scoreWa}–{scoreFl}
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, flex: 1 }}>
            <StateCircle stateId="fl" size={56} />
            <div style={{ fontFamily: 'Bebas Neue, Barlow Condensed, sans-serif', fontSize: 16, color: '#fff' }}>{fl.name}</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 8 }}>
          <Btn label="+1 GAME WA" variant="state" size="sm" disabled={addGameMut.isPending} onClick={function() { return addGameMut.mutate('wa'); }} />
          <Btn label="+1 GAME FL" variant="ruby" size="sm" disabled={addGameMut.isPending} onClick={function() { return addGameMut.mutate('fl'); }} />
        </div>
      </GCard>
      <GCard>
        <div style={{ ...T, fontSize: 13, fontWeight: 700, color: GOLD, marginBottom: 10, letterSpacing: '0.06em' }}>LIVE PLAY LOG</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {plays.map(function(p, i) { return (
            <div key={p.id || i} style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '8px 10px', background: BG3, borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.05)',
            }}>
              <span style={{ ...T, fontSize: 11, color: TEAL, fontWeight: 700, minWidth: 38 }}>{p.time}</span>
              <span style={{ ...T, fontSize: 12, color: '#fff', fontWeight: 600, flex: 1 }}>{p.player}</span>
              <span style={{ ...T, fontSize: 11, color: 'rgba(255,255,255,0.5)', flex: 2 }}>{p.action}</span>
              <span style={{ ...T, fontSize: 12, color: GOLD, fontWeight: 700, minWidth: 28, textAlign: 'right' }}>+{p.pts}</span>
            </div>
          ); })}
        </div>
        <div style={{ marginTop: 12 }}>
          <Btn label="+ LOG PLAY" variant="ghost" size="sm" disabled={addPlayMut.isPending} onClick={function() { return addPlayMut.mutate(); }} />
        </div>
      </GCard>
    </div>
  );
}

function StandingsView({ wlMap = {} }) {
  var sorted = [...STATES_DATA].sort(function(a, b) { return b.pts - a.pts; });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {sorted.map(function(s, i) {
        var isFirst = i === 0;
        return (
          <div key={s.id} style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '12px 14px',
            background: isFirst ? `${GOLD}18` : BG2,
            border: `1px solid ${isFirst ? GOLD + '55' : 'rgba(212,175,55,0.1)'}`,
            borderRadius: 12,
          }}>
            <div style={{
              fontFamily: 'Bebas Neue, Barlow Condensed, sans-serif',
              fontSize: 22,
              color: isFirst ? GOLD : 'rgba(255,255,255,0.3)',
              minWidth: 28,
              textAlign: 'center',
            }}>
              {i + 1}
            </div>
            <StateCircle stateId={s.id} size={36} />
            <div style={{ flex: 1 }}>
              <div style={{ fontFamily: 'Bebas Neue, Barlow Condensed, sans-serif', fontSize: 17, color: '#fff', lineHeight: 1 }}>{s.name}</div>
              <div style={{ ...T, fontSize: 11, color: s.color, fontWeight: 700, marginTop: 2 }}>{((wlMap[s.id] && wlMap[s.id].w) || s.record.w)}W – {((wlMap[s.id] && wlMap[s.id].l) || s.record.l)}L</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontFamily: 'Bebas Neue, Barlow Condensed, sans-serif', fontSize: 20, color: isFirst ? GOLD : '#fff' }}>{s.pts}</div>
              <div style={{ ...T, fontSize: 10, color: 'rgba(255,255,255,0.35)' }}>PTS</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

var ROUND_RULES = [
  { rule: 'Win a round (opponent blocked)',   pts: '+1 Match Point' },
  { rule: 'Domino out (all tiles played)',    pts: '+2 Match Points' },
  { rule: 'Shut-out win (opponent scores 0)', pts: '+3 Match Points' },
  { rule: 'Tiebreaker',                       pts: 'Pip count differential' },
  { rule: 'Time violation (3rd offense)',     pts: '−1 Match Point' },
  { rule: 'Forfeit',                          pts: 'Opponent wins 3–0' },
];

function JudgesView() {
  var [rounds, setRounds] = useState([
    { round: 1, home: '', away: '', notes: '', locked: false },
    { round: 2, home: '', away: '', notes: '', locked: false },
    { round: 3, home: '', away: '', notes: '', locked: false },
    { round: 4, home: '', away: '', notes: '', locked: false },
    { round: 5, home: '', away: '', notes: '', locked: false },
  ]);
  var [ruling, setRuling] = useState('');
  var [rulingLog, setRulingLog] = useState([]);
  var [matchPaused, setMatchPaused] = useState(false);
  var [disputeOpen, setDisputeOpen] = useState(false);
  var [timerSecs, setTimerSecs] = useState(480);
  var [timerRunning, setTimerRunning] = useState(false);
  var [checkDone, setCheckDone] = useState(Array(6).fill(false));
  var [copiedRuling, setCopiedRuling] = useState(false);
  var intervalRef = useRef(null);

  useEffect(function() {
    if (timerRunning && timerSecs > 0) {
      intervalRef.current = setInterval(function() { return setTimerSecs(function(s) { return s - 1; }); }, 1000);
    } else {
      clearInterval(intervalRef.current);
      if (timerSecs === 0) setTimerRunning(false);
    }
    return function() { return clearInterval(intervalRef.current); };
  }, [timerRunning, timerSecs]);

  var timerColor = timerSecs <= 30 ? RED2 : timerSecs <= 60 ? GOLD : TEAL;
  var timerDisplay = `${Math.floor(timerSecs / 60)}:${String(timerSecs % 60).padStart(2, '0')}`;

  function lockRound(i) {
    var r = rounds[i];
    if (!r.home.trim() || !r.away.trim()) return;
    setRounds(function(prev) { return prev.map(function(x, idx) { return idx === i ? Object.assign({}, x, { locked: true }) : x; }); });
  }

  function broadcastRuling() {
    if (!ruling.trim()) return;
    setRulingLog(function(log) { return [{ text: ruling, ts: new Date().toLocaleTimeString() }, ...log]; });
    setRuling('');
  }

  function copyRuling(text) {
    navigator.clipboard.writeText(text).then(function() {
      setCopiedRuling(true);
      setTimeout(function() { return setCopiedRuling(false); }, 1500);
    });
  }

  var lockedCount = rounds.filter(function(r) { return r.locked; }).length;
  var homeTotal = rounds.filter(function(r) { return r.locked; }).reduce(function(s, r) { return s + (parseInt(r.home) || 0); }, 0);
  var awayTotal = rounds.filter(function(r) { return r.locked; }).reduce(function(s, r) { return s + (parseInt(r.away) || 0); }, 0);

  var preCheckSteps = [
    'Confirm judge credentials active (role = judge)',
    'Verify active match ID loaded in scorecard',
    'Sync with both state captains before tip-off',
    'Confirm stream overlay receiving judge:score events',
    'Guardian AI monitoring match chat',
    'Acknowledge match rules with both teams',
  ];

  var inputStyle = {
    width: '100%',
    background: BG3,
    border: `1px solid rgba(255,255,255,0.12)`,
    borderRadius: 8,
    padding: '8px 10px',
    color: '#fff',
    fontFamily: 'Barlow Condensed, sans-serif',
    fontSize: 13,
    outline: 'none',
    boxSizing: 'border-box',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

      {/* Timer + Match Control */}
      <GCard glow={matchPaused || timerRunning}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ ...T, fontSize: 10, color: GOLD, fontWeight: 700, letterSpacing: '0.12em', marginBottom: 4 }}>ROUND TIMER</div>
            <div style={{
              fontFamily: 'Bebas Neue, Barlow Condensed, sans-serif',
              fontSize: 48, lineHeight: 1,
              color: timerColor,
              letterSpacing: 2,
            }}>{timerDisplay}</div>
            {timerSecs <= 30 && timerSecs > 0 && (
              <div style={{ ...T, fontSize: 11, color: RED2, fontWeight: 700, animation: 'pulse 1s infinite' }}>⚠ TIME WARNING</div>
            )}
            {timerSecs === 0 && (
              <div style={{ ...T, fontSize: 11, color: RED2, fontWeight: 700 }}>⏱ TIME EXPIRED</div>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', gap: 6 }}>
              <Btn
                label={timerRunning ? '⏸ PAUSE' : '▶ START'}
                variant={timerRunning ? 'ruby' : 'gold'}
                size="sm"
                onClick={function() { return setTimerRunning(function(r) { return !r; }); }}
              />
              <Btn
                label="RESET"
                variant="ghost"
                size="sm"
                onClick={function() { setTimerRunning(false); setTimerSecs(480); }}
              />
            </div>
            <Btn
              label={matchPaused ? '▶ RESUME MATCH' : '⏸ PAUSE MATCH'}
              variant={matchPaused ? 'state' : 'ruby'}
              size="sm"
              onClick={function() { return setMatchPaused(function(p) { return !p; }); }}
            />
          </div>
        </div>
        {matchPaused && (
          <div style={{
            marginTop: 10, padding: '8px 12px',
            background: `${RED2}22`, border: `1px solid ${RED2}55`,
            borderRadius: 8, ...T, fontSize: 12, color: RED2, fontWeight: 700,
          }}>⏸ MATCH PAUSED — Visible on stream overlay</div>
        )}
        {disputeOpen && (
          <div style={{
            marginTop: 8, padding: '8px 12px',
            background: `${GOLD}18`, border: `1px solid ${GOLD}55`,
            borderRadius: 8, ...T, fontSize: 12, color: GOLD, fontWeight: 700,
          }}>⚖️ DISPUTE OPEN — Under review</div>
        )}
        <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
          <Btn
            label={disputeOpen ? '✓ RESOLVE DISPUTE' : '⚖️ OPEN DISPUTE'}
            variant={disputeOpen ? 'state' : 'ghost'}
            size="sm"
            onClick={function() { setDisputeOpen(function(d) { return !d; }); if (!matchPaused) setMatchPaused(true); }}
          />
        </div>
      </GCard>

      {/* Live Scoreboard */}
      <GCard>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <div style={{ ...T, fontSize: 13, fontWeight: 700, color: GOLD, letterSpacing: '0.08em' }}>DIGITAL SCORECARD</div>
          <div style={{ display: 'flex', gap: 6 }}>
            <div style={{ textAlign: 'center', padding: '4px 14px', background: `${BLUE}22`, border: `1px solid ${BLUE}44`, borderRadius: 8 }}>
              <div style={{ fontFamily: 'Bebas Neue, sans-serif', fontSize: 22, color: '#fff', lineHeight: 1 }}>{homeTotal}</div>
              <div style={{ ...T, fontSize: 9, color: 'rgba(255,255,255,0.5)' }}>WA</div>
            </div>
            <div style={{ textAlign: 'center', padding: '4px 14px', background: `${RED2}22`, border: `1px solid ${RED2}44`, borderRadius: 8 }}>
              <div style={{ fontFamily: 'Bebas Neue, sans-serif', fontSize: 22, color: '#fff', lineHeight: 1 }}>{awayTotal}</div>
              <div style={{ ...T, fontSize: 9, color: 'rgba(255,255,255,0.5)' }}>FL</div>
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {rounds.map(function(r, i) { return (
            <div key={i} style={{
              padding: '10px 12px',
              background: r.locked ? `${TEAL}0E` : BG3,
              border: `1px solid ${r.locked ? TEAL + '44' : 'rgba(255,255,255,0.07)'}`,
              borderRadius: 10,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: r.locked ? 0 : 8 }}>
                <span style={{ ...T, fontSize: 11, color: r.locked ? TEAL : 'rgba(255,255,255,0.5)', fontWeight: 700, minWidth: 50 }}>
                  RD {r.round} {r.locked ? '✓' : ''}
                </span>
                {r.locked ? (
                  <div style={{ display: 'flex', gap: 12, flex: 1 }}>
                    <span style={{ ...T, fontSize: 13, color: '#fff', fontWeight: 700 }}>WA: <span style={{ color: GOLD }}>{r.home}</span></span>
                    <span style={{ ...T, fontSize: 13, color: '#fff', fontWeight: 700 }}>FL: <span style={{ color: GOLD }}>{r.away}</span></span>
                    {r.notes && <span style={{ ...T, fontSize: 11, color: 'rgba(255,255,255,0.4)', fontStyle: 'italic', flex: 1 }}>{r.notes}</span>}
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: 6, flex: 1, flexWrap: 'wrap' }}>
                    <input
                      type="number" min="0" placeholder="WA pts"
                      value={r.home}
                      onChange={function(e) { return setRounds(function(prev) { return prev.map(function(x, idx) { return idx === i ? Object.assign({}, x, { home: e.target.value }) : x; }); }); }}
                      style={Object.assign({}, inputStyle, { width: 72 })}
                    />
                    <input
                      type="number" min="0" placeholder="FL pts"
                      value={r.away}
                      onChange={function(e) { return setRounds(function(prev) { return prev.map(function(x, idx) { return idx === i ? Object.assign({}, x, { away: e.target.value }) : x; }); }); }}
                      style={{ ...inputStyle, width: 72 }}
                    />
                    <input
                      placeholder="Notes (optional)"
                      value={r.notes}
                      onChange={function(e) { return setRounds(function(prev) { return prev.map(function(x, idx) { return idx === i ? Object.assign({}, x, { notes: e.target.value }) : x; }); }); }}
                      style={Object.assign({}, inputStyle, { flex: 1, minWidth: 100 })}
                    />
                    <Btn
                      label="LOCK"
                      variant="gold"
                      size="sm"
                      disabled={!r.home.trim() || !r.away.trim()}
                      onClick={function() { return lockRound(i); }}
                    />
                  </div>
                )}
              </div>
            </div>
          ); })}
        </div>
        <div style={{ ...T, fontSize: 11, color: 'rgba(255,255,255,0.3)', marginTop: 8 }}>
          {lockedCount}/5 rounds locked · Best of 5 · First to 3 wins
        </div>
      </GCard>

      {/* Official Ruling Broadcast */}
      <GCard>
        <div style={{ ...T, fontSize: 13, fontWeight: 700, color: GOLD, letterSpacing: '0.08em', marginBottom: 10 }}>
          📣 OFFICIAL RULING BROADCAST
        </div>
        <textarea
          value={ruling}
          onChange={function(e) { return setRuling(e.target.value); }}
          placeholder="Type an official ruling, foul call, or announcement to broadcast to all viewers…"
          rows={3}
          style={{ ...inputStyle, resize: 'vertical', marginBottom: 8 }}
        />
        <div style={{ display: 'flex', gap: 8 }}>
          <Btn
            label="📡 BROADCAST RULING"
            variant="ruby"
            size="sm"
            disabled={!ruling.trim()}
            onClick={broadcastRuling}
          />
        </div>
        {rulingLog.length > 0 && (
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ ...T, fontSize: 10, color: 'rgba(255,255,255,0.3)', fontWeight: 700, letterSpacing: '0.1em' }}>RULING LOG</div>
            {rulingLog.map(function(r, i) { return (
              <div key={i} style={{
                display: 'flex', alignItems: 'flex-start', gap: 8,
                padding: '8px 10px',
                background: `${CRIMSON}18`, border: `1px solid ${CRIMSON}44`,
                borderRadius: 8,
              }}>
                <span style={{ ...T, fontSize: 10, color: GOLD, minWidth: 50, flexShrink: 0 }}>{r.ts}</span>
                <span style={{ ...T, fontSize: 12, color: '#fff', flex: 1 }}>{r.text}</span>
                <button
                  onClick={function() { return copyRuling(r.text); }}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', ...T, fontSize: 10, color: copiedRuling ? TEAL : 'rgba(255,255,255,0.3)', flexShrink: 0 }}
                >
                  {copiedRuling ? '✓' : '📋'}
                </button>
              </div>
            ); })}
          </div>
        )}
      </GCard>

      {/* SVS Scoring Rules Quick Ref */}
      <GCard>
        <div style={{ ...T, fontSize: 13, fontWeight: 700, color: GOLD, letterSpacing: '0.08em', marginBottom: 10 }}>
          ⚖️ SCORING RULES — QUICK REF
        </div>
        {ROUND_RULES.map(function(r) { return (
          <div key={r.rule} style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '7px 0', borderBottom: '1px solid rgba(255,255,255,0.05)',
          }}>
            <span style={{ ...T, fontSize: 12, color: 'rgba(255,255,255,0.65)' }}>{r.rule}</span>
            <span style={{ ...T, fontSize: 12, color: GOLD, fontWeight: 700 }}>{r.pts}</span>
          </div>
        ); })}
        <Link to="/StreamRefDash" style={{ textDecoration: 'none' }}>
          <div style={{ ...T, fontSize: 11, color: CYAN, marginTop: 10, textAlign: 'right', fontWeight: 700 }}>
            Full Judges Reference → StreamRefDash ⚖️
          </div>
        </Link>
      </GCard>

      {/* Pre-Match Checklist */}
      <GCard>
        <div style={{ ...T, fontSize: 13, fontWeight: 700, color: GOLD, letterSpacing: '0.08em', marginBottom: 8 }}>
          ✅ PRE-MATCH JUDGE CHECKLIST
        </div>
        {preCheckSteps.map(function(step, i) { return (
          <div
            key={i}
            onClick={function() { return setCheckDone(function(d) { return d.map(function(v, j) { return j === i ? !v : v; }); }); }}
            style={{
              display: 'flex', alignItems: 'flex-start', gap: 10,
              padding: '8px 4px', cursor: 'pointer',
              borderBottom: '1px solid rgba(255,255,255,0.04)',
              opacity: checkDone[i] ? 0.45 : 1,
            }}
          >
            <span style={{ ...T, fontSize: 14, color: checkDone[i] ? TEAL : 'rgba(255,255,255,0.25)', marginTop: 1, flexShrink: 0 }}>
              {checkDone[i] ? '✓' : '○'}
            </span>
            <span style={{
              ...T, fontSize: 12, color: '#fff',
              textDecoration: checkDone[i] ? 'line-through' : 'none',
            }}>{step}</span>
          </div>
        ); })}
        <div style={{ ...T, fontSize: 11, color: GOLD, marginTop: 8 }}>
          {checkDone.filter(Boolean).length} / {preCheckSteps.length} complete
        </div>
      </GCard>

    </div>
  );
}

var TABS = ['BRACKET', 'ROSTERS', 'LIVE MATCH', 'STANDINGS', 'JUDGES'];

export default function StateVsState() {
  var qc = useQueryClient();
  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); }});
  var [tab, setTab] = useState('BRACKET');
  var roomId = new URLSearchParams(window.location.search).get('room_id');

  var { data: bracketRecords = [] } = useQuery({
    queryKey: ['svs-bracket-records'],
    queryFn: function() {
      return fetch(API_BASE + '/battles/active', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.battles ? d.battles : (d && d.battle ? [d.battle] : [])); });
    },
    refetchInterval: 30000,
  });

  useEffect(function() {
    var unsub = function() {};
    return unsub;
  }, [qc]);

  var matches = useMemo(function() {
    if (!bracketRecords.length) return BRACKET_MATCHES;
    var map = {};
    bracketRecords.forEach(function(r) { map[`${r.creator_name}:${r.challenger_name}`] = r; });
    return BRACKET_MATCHES.map(function(m) {
      var hit = map[`${m.teamA}:${m.teamB}`];
      if (!hit) return m;
      return {
        ...m,
        scoreA: hit.creator_tips || m.scoreA,
        scoreB: hit.challenger_tips || m.scoreB,
        status: hit.status === 'ended' ? 'complete' : hit.status === 'live' ? 'live' : m.status,
      };
    });
  }, [bracketRecords]);

  var wlMap = useMemo(function() {
    if (!bracketRecords.length) {
      var fallback = {};
      STATES_DATA.forEach(function(s) { fallback[s.id] = { ...s.record }; });
      return fallback;
    }
    var map = {};
    STATES_DATA.forEach(function(s) { map[s.id] = { w: 0, l: 0 }; });
    matches.filter(function(m) { return m.status === 'complete'; }).forEach(function(m) {
      var aWon = m.scoreA > m.scoreB;
      if (map[m.teamA] !== undefined) map[m.teamA][aWon ? 'w' : 'l']++;
      if (map[m.teamB] !== undefined) map[m.teamB][aWon ? 'l' : 'w']++;
    });
    return map;
  }, [matches, bracketRecords.length]);

  var { data: svsBattles = [] } = useQuery({
    queryKey: ['svsActiveBattles'],
    queryFn: function() {
      return fetch(API_BASE + '/battles/active', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.battles ? d.battles : (d && d.battle ? [d.battle] : [])); });
    },
    refetchInterval: 15000,
  });
  var activeBattle = svsBattles[0] || null;

  return (
    <div style={{ minHeight: '100vh', background: 'transparent', padding: '16px 16px 96px', fontFamily: 'Barlow Condensed, sans-serif' }}>
      <a href="/Leaderboard" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none', color: 'rgba(255,255,255,0.35)', fontSize: 12, fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, letterSpacing: '0.06em', marginBottom: 12 }} aria-label="Back to Leaderboard">← Leaderboard</a>
      <div style={{
        background: `linear-gradient(160deg, #10142A 0%, #0A0D1C 58%, #240016 190%)`,
        borderRadius: 16,
        padding: '20px 16px',
        marginBottom: 18,
        border: `1px solid rgba(212,175,55,0.24)`,
        boxShadow: 'var(--sh-3), inset 0 1px 0 rgba(255,255,255,0.07)',
        position: 'relative',
        overflow: 'hidden',
      }}>
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
          background: 'linear-gradient(135deg, rgba(128,0,32,0.12) 0%, rgba(198,40,40,0.12) 100%)',
          pointerEvents: 'none',
        }} />
        <div style={{ position: 'relative' }}>
          <div style={{
            fontFamily: 'Bebas Neue, Barlow Condensed, sans-serif',
            fontSize: 32,
            color: GOLD,
            lineHeight: 1,
            letterSpacing: 3,
          }}>
            STATE VS STATE
          </div>
          <div style={{ ...T, fontSize: 13, color: 'rgba(255,255,255,0.55)', fontWeight: 600, letterSpacing: '0.1em', marginTop: 2, marginBottom: 12 }}>
            HYBRID DOMINO TOURNAMENT SERIES
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <Tag label="LIVE ON SEEWHY" color={RED2} />
            <Tag label="7 ROCK · 5/150 · DBL ELIM" color={GOLD} />
            <Tag label="90/10 CREATOR SPLIT" color={TEAL} />
            <Tag label="ALL STATES WELCOME" color={CYAN} />
          </div>
        </div>
      </div>

      <div style={{
        position: 'sticky',
        top: 'calc(56px + env(safe-area-inset-top, 0px))',
        zIndex: 30,
        display: 'flex',
        gap: 8,
        overflowX: 'auto',
        marginBottom: 18,
        padding: '10px 0 8px',
        marginTop: -10,
        scrollbarWidth: 'none',
        background: 'linear-gradient(180deg, rgba(20,24,44,0.94) 72%, rgba(20,24,44,0))',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
      }}>
        {TABS.map(function(t) {
          var active = tab === t;
          return (
            <button
              key={t}
              onClick={function() { return setTab(t); }}
              style={{
                background: active ? GOLD : BG3,
                color: active ? '#000' : 'rgba(255,255,255,0.6)',
                border: `1px solid ${active ? GOLD : 'rgba(255,255,255,0.1)'}`,
                borderRadius: 999,
                boxShadow: active ? '0 4px 18px rgba(212,175,55,0.35)' : 'none',
                padding: '7px 16px',
                fontFamily: 'Barlow Condensed, sans-serif',
                fontWeight: 700,
                fontSize: 12,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'background 0.2s, color 0.2s',
                flexShrink: 0,
              }}
            >
              {t}
            </button>
          );
        })}
      </div>

      {tab === 'BRACKET' && <BracketView matches={matches} wlMap={wlMap} />}
      {tab === 'ROSTERS' && <RostersView wlMap={wlMap} />}
      {tab === 'LIVE MATCH' && <LiveMatchView />}
      {tab === 'STANDINGS' && <StandingsView wlMap={wlMap} />}
      {tab === 'JUDGES' && <JudgesView />}

      <div style={{ marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <LeaderboardPanel roomId={roomId} />
        <PKBattleProgress battleId={(activeBattle && activeBattle.id) || null} />
      </div>

      {/* Cross-navigation footer */}
      <div style={{ padding: '16px 16px 32px', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {[
          { to: '/SwanyBotPage',    label: '🤖 SwanyBot AI',  bg: 'rgba(212,175,55,0.08)',  border: 'rgba(212,175,55,0.2)',  color: '#D4AF37' },
          { to: '/Leaderboard',     label: '👑 Elite League', bg: 'rgba(212,175,55,0.08)',  border: 'rgba(212,175,55,0.2)',  color: '#D4AF37' },
          { to: '/PKBattleManager', label: '🥊 PK Battle',    bg: 'rgba(192,57,43,0.1)',    border: 'rgba(192,57,43,0.25)', color: '#C0392B' },
          { to: '/PKBattleArena',   label: '⚔️ Battle Arena', bg: 'rgba(192,57,43,0.08)',   border: 'rgba(192,57,43,0.2)',  color: '#C0392B' },
          { to: '/TributeWall',     label: '🕊️ Tribute Wall', bg: 'rgba(139,111,71,0.1)',   border: 'rgba(139,111,71,0.25)',color: '#8B6F47' },
        ].map(function(item) {
          return (
            <Link key={item.to} to={item.to} style={{ textDecoration: 'none' }}>
              <button style={{
                padding: '8px 16px', borderRadius: 999, border: `1px solid ${item.border}`,
                background: item.bg, color: item.color, cursor: 'pointer',
                fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900,
                fontSize: 12, letterSpacing: '0.06em', textTransform: 'uppercase',
              }}>{item.label}</button>
            </Link>
          );
        })}
      </div>

      <div style={{ padding: '0 16px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <BattleMode roomId={roomId} hostId={(user && user.id)} isHost={true} />
        <SocialLeaderboard roomId={roomId} />
        <GiftShopTray roomId={roomId} currentUser={user} />
        <BattleScoreboard roomId={roomId} />
        <TournamentBracket />
        <EngagementBadgesDisplay roomId={roomId} userId={(user && user.id)} creatorId={(user && user.id)} />
        <OnlineUsersGrid compact maxVisible={10} />
        <ContentRecommendations />
        <MilestoneAlerts userId={(user && user.id)} roomId={roomId} />
        <SwanAIRecommendations roomId={roomId} currentLayout="default" viewerCount={0} />
      </div>
    </div>
  );
}