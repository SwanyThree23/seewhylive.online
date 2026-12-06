import React, { useReducer, useEffect, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Swords, MapPin, Plus } from 'lucide-react';
import BattleScoreboard from '../components/live/BattleScoreboard';
import BattleMode from '../components/streaming/BattleMode';
import EngagementBadgesDisplay from '../components/live/EngagementBadgesDisplay';
import SocialLeaderboard from '../components/watchparty/SocialLeaderboard';
import TournamentBracket from '../components/pk/TournamentBracket';
import PKBattleProgress from '../components/pk/PKBattleProgress';
import GiftShopTray from '../components/live/GiftShopTray';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import ContentRecommendations from '../components/social/ContentRecommendations';
import ShareToSocial from '../components/social/ShareToSocial';
import CollaborationMatcher from '../components/social/CollaborationMatcher';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var VENUE = "Jamar's Sports Bar & Grill, Des Moines, WA";
var FORMAT = '7 Rock / 5-150 / Double Elimination';

var HISTORY = [];

var INIT_BRACKET = {
  quarterfinals: [
    { id: 'qf1', stateA: 'Washington', stateB: 'Nevada',   scoreA: 0, scoreB: 0, winner: null, live: false },
    { id: 'qf2', stateA: 'California', stateB: 'Arizona',  scoreA: 0, scoreB: 0, winner: null, live: false },
    { id: 'qf3', stateA: 'Oregon',     stateB: 'Utah',     scoreA: 0, scoreB: 0, winner: null, live: false },
    { id: 'qf4', stateA: 'Texas',      stateB: 'Colorado', scoreA: 0, scoreB: 0, winner: null, live: false },
  ],
  semifinals: [
    { id: 'sf1', stateA: 'TBD', stateB: 'TBD', scoreA: 0, scoreB: 0, winner: null, live: false },
    { id: 'sf2', stateA: 'TBD', stateB: 'TBD', scoreA: 0, scoreB: 0, winner: null, live: false },
  ],
  finals: [
    { id: 'f1', stateA: 'TBD', stateB: 'TBD', scoreA: 0, scoreB: 0, winner: null, live: false },
  ],
};

var STATE_ROSTERS = {};

var ROLE_COLORS = { CAPTAIN: '#d4af37', ANCHOR: '#C0392B', PLAYER: '#D4854A' };

var initState = {
  tab: 'bracket',
  bracket: INIT_BRACKET,
  activeMatch: 'qf1',
  matchLog: [],
  selectedState: 'Washington',
};

function reducer(state, action) {
  switch (action.type) {
    case 'SET_TAB':     return { ...state, tab: action.payload };
    case 'SET_ACTIVE':  return { ...state, activeMatch: action.payload };
    case 'SET_STATE':   return { ...state, selectedState: action.payload };
    case 'SET_BRACKET': return { ...state, bracket: action.payload };
    case 'SCORE': {
      var rounds = ['quarterfinals', 'semifinals', 'finals'];
      var newBracket = JSON.parse(JSON.stringify(state.bracket));
      var newLog = [...state.matchLog];
      for (var round of rounds) {
        var idx = newBracket[round].findIndex(function(m) { return m.id === action.matchId; });
        if (idx !== -1) {
          var match = newBracket[round][idx];
          if (action.side === 'A') match.scoreA += 1;
          else match.scoreB += 1;
          newLog.unshift({
            id: Date.now(),
            text: action.side === 'A' ? match.stateA + ' scores!' : match.stateB + ' scores!',
            scoreA: match.scoreA,
            scoreB: match.scoreB,
            ts: new Date().toLocaleTimeString(),
          });
          if (match.scoreA >= 7) match.winner = 'A';
          if (match.scoreB >= 7) match.winner = 'B';
          break;
        }
      }
      return { ...state, bracket: newBracket, matchLog: newLog };
    }
    default: return state;
  }
}

function StateFlag({ state: st }) {
  var colors = { Washington: '#4A90D9', California: '#C4170C', Oregon: '#2E8B57', Nevada: '#C9A832', Arizona: '#8B0000', Utah: '#990000', Texas: '#BF0A30', Colorado: '#002868' };
  return <div style={{ width: 12, height: 12, borderRadius: 3, background: colors[st] || '#666', flexShrink: 0 }} />;
}

function MatchCard({ match, active, onClick }) {
  var hasWinner = match.winner !== null;
  return (
    <div
      onClick={function() { return !match.winner && onClick(match.id); }}
      style={{
        background: match.live ? 'rgba(220,38,38,0.1)' : 'rgba(255,255,255,0.03)',
        border: match.live ? '1px solid rgba(220,38,38,0.4)' : active ? '1px solid rgba(212,175,55,0.4)' : '1px solid rgba(255,255,255,0.08)',
        borderRadius: 10, padding: '10px 12px', cursor: match.winner ? 'default' : 'pointer', transition: 'all 0.15s', minWidth: 160,
      }}
    >
      {match.live && (
        <div style={{ fontSize: 9, fontWeight: 900, color: '#ef4444', fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.15em', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 4 }}>
          <div style={{ width: 5, height: 5, borderRadius: '50%', background: '#ef4444' }} /> LIVE
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 4 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <StateFlag state={match.stateA} />
          <span style={{ fontSize: 12, fontWeight: match.winner === 'A' ? 900 : 700, color: match.winner === 'A' ? '#d4af37' : match.winner === 'B' ? 'rgba(255,255,255,0.3)' : '#fff', fontFamily: 'Barlow Condensed, sans-serif' }}>{match.stateA}</span>
        </div>
        <span style={{ fontSize: 16, fontWeight: 900, color: match.winner === 'A' ? '#d4af37' : '#D4854A', fontFamily: 'Barlow Condensed, sans-serif', lineHeight: 1 }}>{match.scoreA}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <StateFlag state={match.stateB} />
          <span style={{ fontSize: 12, fontWeight: match.winner === 'B' ? 900 : 700, color: match.winner === 'B' ? '#d4af37' : match.winner === 'A' ? 'rgba(255,255,255,0.3)' : '#fff', fontFamily: 'Barlow Condensed, sans-serif' }}>{match.stateB}</span>
        </div>
        <span style={{ fontSize: 16, fontWeight: 900, color: match.winner === 'B' ? '#d4af37' : '#ef4444', fontFamily: 'Barlow Condensed, sans-serif', lineHeight: 1 }}>{match.scoreB}</span>
      </div>
      {match.winner && (
        <div style={{ marginTop: 6, fontSize: 10, color: '#d4af37', fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, textAlign: 'center' }}>
          🏆 {match.winner === 'A' ? match.stateA : match.stateB} WINS
        </div>
      )}
    </div>
  );
}

function findActiveMatch(bracket, id) {
  for (var round of ['quarterfinals', 'semifinals', 'finals']) {
    var m = bracket[round].find(function(x) { return x.id === id; });
    if (m) return m;
  }
  return null;
}

// SVS_BRACKET_ID — a stable pseudo-room-id used to store the bracket in PKBattle
var SVS_BRACKET_ID = 'svs_arena_bracket_v1';

export default function SVSArena() {
  var qc = useQueryClient();
  var [state, dispatch] = useReducer(reducer, initState);
  var activeMatch = findActiveMatch(state.bracket, state.activeMatch);
  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); }});

  // ── Fetch persisted bracket from DB ──────────────────────────────────────
  // We store each match as a PKBattle record whose creator_name = stateA,
  // challenger_name = stateB, and creator_tips/challenger_tips hold the score.
  var { data: dbMatches = [], refetch: refetchBracket } = useQuery({
    queryKey: ['svsBracket'],
    queryFn:  function() {
      return fetch(API_BASE + '/battles/active', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.battles ? d.battles : (d && d.battle ? [d.battle] : [])); });
    },
    refetchInterval: 30000,
  });

  useEffect(function() {
    var unsub = function() {};
    return unsub;
  }, [refetchBracket]);

  // Merge DB scores into local bracket on first load and on refetch
  useEffect(function() {
    if (!dbMatches.length) return;
    // Build a map: "stateA:stateB" → { scoreA, scoreB, winner, dbId }
    var map = {};
    dbMatches.forEach(function(m) {
      var key = `${m.creator_name}:${m.challenger_name}`;
      map[key] = {
        scoreA: m.creator_tips    || 0,
        scoreB: m.challenger_tips || 0,
        winner: m.status === 'ended' ? (m.creator_tips >= m.challenger_tips ? 'A' : 'B') : null,
        dbId:   m.id,
      };
    });

    var hydrated = JSON.parse(JSON.stringify(INIT_BRACKET));
    ['quarterfinals', 'semifinals', 'finals'].forEach(function(round) {
      hydrated[round].forEach(function(match) {
        var hit = map[`${match.stateA}:${match.stateB}`];
        if (hit) {
          match.scoreA  = hit.scoreA;
          match.scoreB  = hit.scoreB;
          match.winner  = hit.winner;
          match._dbId   = hit.dbId;
        }
      });
    });
    dispatch({ type: 'SET_BRACKET', payload: hydrated });
  }, [dbMatches]);

  // ── Persist score to DB when SCORE action fires ───────────────────────────
  var scoreMutation = useMutation({
    mutationFn: async function({ match, newScoreA, newScoreB, hasWinner }) {
      var existing = dbMatches.find(
        function(m) { return m.creator_name === match.stateA && m.challenger_name === match.stateB; }
      );
      var payload = {
        creator_tips:    newScoreA,
        challenger_tips: newScoreB,
        status: hasWinner ? 'ended' : 'active',
      };
      if (existing) {
        return fetch(API_BASE + '/battles/' + encodeURIComponent(existing.id), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
          body: JSON.stringify(payload),
        }).then(function(r) { return r.ok ? r.json() : { ok: true }; });
      }
      return fetch(API_BASE + '/battles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify(Object.assign({ creator_name: match.stateA, challenger_name: match.stateB }, payload)),
      }).then(function(r) { return r.ok ? r.json() : { id: null }; });
    },
    onSuccess: function() { return qc.invalidateQueries(['svsBracket']); },
  });

  // Wrap dispatch to intercept SCORE actions
  var dispatchWithSync = useCallback(function(action) {
    dispatch(action);
    if (action.type !== 'SCORE') return;

    // Find current match to compute new scores
    var match = findActiveMatch(state.bracket, action.matchId);
    if (!match) return;
    var newScoreA = match.scoreA + (action.side === 'A' ? 1 : 0);
    var newScoreB = match.scoreB + (action.side === 'B' ? 1 : 0);
    var hasWinner = newScoreA >= 7 || newScoreB >= 7;
    scoreMutation.mutate({ match, newScoreA, newScoreB, hasWinner });
  }, [state.bracket, scoreMutation]);

  var { data: rawBattles = [] } = useQuery({
    queryKey: ['svsLiveBattles'],
    queryFn: function() {
      return fetch(API_BASE + '/battles/active', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.battles ? d.battles : (d && d.battle ? [d.battle] : [])); });
    },
    refetchInterval: 15000,
  });
  var liveBattles = rawBattles;

  return (
    <div style={{ minHeight: '100vh', background: '#07050A', color: '#fff', fontFamily: 'Rajdhani, sans-serif' }}>
      {/* Header */}
      <div style={{ background: 'rgba(0,0,0,0.65)', borderBottom: '1px solid rgba(212,175,55,0.15)', padding: '14px 20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ width: 36, height: 36, borderRadius: 10, background: 'linear-gradient(135deg, #800020, #d4af37)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Swords size={18} color="#fff" />
          </div>
          <div>
            <div style={{ fontSize: 18, fontWeight: 900, color: '#d4af37', fontFamily: 'Barlow Condensed, sans-serif' }}>STATE VS STATE ARENA</div>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif' }}>Washington Classic 2026 · {FORMAT}</div>
          </div>
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif' }}>
            <MapPin size={12} /> {VENUE}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid rgba(255,255,255,0.08)', background: 'rgba(0,0,0,0.3)', padding: '0 16px' }}>
        {['bracket', 'scoring', 'rosters', 'history'].map(function(tab) { return (
          <button key={tab} onClick={function() { return dispatch({ type: 'SET_TAB', payload: tab }); }}
            style={{ padding: '11px 16px', background: 'none', border: 'none', borderBottom: state.tab === tab ? '2px solid #d4af37' : '2px solid transparent', color: state.tab === tab ? '#d4af37' : 'rgba(255,255,255,0.4)', fontSize: 13, fontWeight: 900, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
            {tab === 'bracket' ? '🏆 Bracket' : tab === 'scoring' ? '⚡ Live Scoring' : tab === 'rosters' ? '👥 Rosters' : '📜 History'}
          </button>
        ); })}
      </div>

      <div style={{ maxWidth: 1000, margin: '0 auto', padding: '20px 16px' }}>

        {/* BRACKET */}
        {state.tab === 'bracket' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            {[
              { label: 'QUARTERFINALS', key: 'quarterfinals' },
              { label: 'SEMIFINALS', key: 'semifinals' },
              { label: 'FINALS', key: 'finals' },
            ].map(function(round) { return (
              <div key={round.key}>
                <div style={{ fontSize: 11, fontWeight: 700, color: round.key === 'finals' ? '#d4af37' : 'rgba(255,255,255,0.4)', letterSpacing: '0.15em', marginBottom: 10, fontFamily: 'Barlow Condensed, sans-serif' }}>{round.label}</div>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  {state.bracket[round.key].map(function(match) { return (
                    <MatchCard key={match.id} match={match} active={state.activeMatch === match.id} onClick={function(id) { return dispatch({ type: 'SET_ACTIVE', payload: id }); }} />
                  ); })}
                </div>
              </div>
            ); })}
          </div>
        )}

        {/* SCORING */}
        {state.tab === 'scoring' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 280px', gap: 20 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Match selector */}
              <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 14 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.4)', letterSpacing: '0.12em', marginBottom: 10, fontFamily: 'Barlow Condensed, sans-serif' }}>SELECT MATCH</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {[...state.bracket.quarterfinals, ...state.bracket.semifinals, ...state.bracket.finals].map(function(m) { return (
                    <button key={m.id} onClick={function() { return dispatch({ type: 'SET_ACTIVE', payload: m.id }); }}
                      style={{ padding: '5px 12px', borderRadius: 8, border: state.activeMatch === m.id ? '1px solid #d4af37' : '1px solid rgba(255,255,255,0.1)', background: state.activeMatch === m.id ? 'rgba(212,175,55,0.12)' : 'rgba(255,255,255,0.04)', color: state.activeMatch === m.id ? '#d4af37' : 'rgba(255,255,255,0.5)', fontSize: 11, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700 }}>
                      {m.stateA} vs {m.stateB}
                    </button>
                  ); })}
                </div>
              </div>

              {/* Live scoreboard */}
              {activeMatch && !activeMatch.winner && (
                <div style={{ background: 'rgba(220,38,38,0.06)', border: '1px solid rgba(220,38,38,0.2)', borderRadius: 14, padding: 24 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20 }}>
                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#ef4444' }} />
                    <span style={{ fontSize: 12, fontWeight: 900, color: '#ef4444', fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.1em' }}>LIVE SCORING · {FORMAT}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-around', gap: 20 }}>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)', fontFamily: 'Barlow Condensed, sans-serif', marginBottom: 8 }}>{activeMatch.stateA}</div>
                      <div style={{ fontSize: 72, fontWeight: 900, color: '#4A90D9', fontFamily: 'Barlow Condensed, sans-serif', lineHeight: 1 }}>{activeMatch.scoreA}</div>
                      <button onClick={function() { return dispatchWithSync({ type: 'SCORE', matchId: activeMatch.id, side: 'A' }); }}
                        style={{ marginTop: 12, padding: '10px 24px', background: 'rgba(74,144,217,0.2)', border: '1px solid rgba(74,144,217,0.4)', borderRadius: 8, color: '#4A90D9', fontWeight: 900, fontSize: 15, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Plus size={14} /> +1 POINT
                      </button>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                      <Swords size={24} color="#d4af37" />
                      <span style={{ fontSize: 11, color: '#d4af37', fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700 }}>VS</span>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)', fontFamily: 'Barlow Condensed, sans-serif', marginBottom: 8 }}>{activeMatch.stateB}</div>
                      <div style={{ fontSize: 72, fontWeight: 900, color: '#C4170C', fontFamily: 'Barlow Condensed, sans-serif', lineHeight: 1 }}>{activeMatch.scoreB}</div>
                      <button onClick={function() { return dispatchWithSync({ type: 'SCORE', matchId: activeMatch.id, side: 'B' }); }}
                        style={{ marginTop: 12, padding: '10px 24px', background: 'rgba(196,23,12,0.2)', border: '1px solid rgba(196,23,12,0.4)', borderRadius: 8, color: '#ef4444', fontWeight: 900, fontSize: 15, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Plus size={14} /> +1 POINT
                      </button>
                    </div>
                  </div>
                  <div style={{ marginTop: 16, textAlign: 'center', fontSize: 12, color: 'rgba(255,255,255,0.3)', fontFamily: 'Barlow Condensed, sans-serif' }}>First to 7 wins · {FORMAT}</div>
                </div>
              )}
              {activeMatch && activeMatch.winner && (
                <div style={{ textAlign: 'center', padding: 32, background: 'rgba(212,175,55,0.08)', border: '1px solid rgba(212,175,55,0.25)', borderRadius: 14 }}>
                  <div style={{ fontSize: 48, marginBottom: 8 }}>🏆</div>
                  <div style={{ fontSize: 28, fontWeight: 900, color: '#d4af37', fontFamily: 'Barlow Condensed, sans-serif' }}>{activeMatch.winner === 'A' ? activeMatch.stateA : activeMatch.stateB} WINS!</div>
                  <div style={{ fontSize: 18, color: 'rgba(255,255,255,0.5)', fontFamily: 'Barlow Condensed, sans-serif', marginTop: 4 }}>Final: {activeMatch.scoreA} — {activeMatch.scoreB}</div>
                </div>
              )}
            </div>

            {/* Match log */}
            <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', maxHeight: 420, overflow: 'hidden' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.4)', letterSpacing: '0.12em', marginBottom: 10, fontFamily: 'Barlow Condensed, sans-serif', flexShrink: 0 }}>MATCH LOG</div>
              <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {state.matchLog.length === 0 ? (
                  <div style={{ textAlign: 'center', color: 'rgba(255,255,255,0.2)', fontSize: 12, marginTop: 20, fontFamily: 'Barlow Condensed, sans-serif' }}>No events yet</div>
                ) : state.matchLog.map(function(log) { return (
                  <div key={log.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                    <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)', fontFamily: 'Barlow Condensed, sans-serif', flexShrink: 0 }}>{log.ts}</span>
                    <span style={{ fontSize: 12, color: '#fff', flex: 1 }}>{log.text}</span>
                    <span style={{ fontSize: 11, color: '#d4af37', fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, flexShrink: 0 }}>{log.scoreA}—{log.scoreB}</span>
                  </div>
                ); })}
              </div>
            </div>
          </div>
        )}

        {/* ROSTERS */}
        {state.tab === 'rosters' && (
          <div>
            <div style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13, fontStyle: 'italic', textAlign: 'center', padding: '24px 0' }}>
              No rosters yet. Players join from active state vs state events.
            </div>
          </div>
        )}

        {/* HISTORY */}
        {state.tab === 'history' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ fontSize: 13, fontWeight: 900, color: '#d4af37', fontFamily: 'Barlow Condensed, sans-serif', marginBottom: 4 }}>WASHINGTON CLASSIC CHAMPIONS</div>
            {HISTORY.length === 0 && (
              <div style={{ textAlign: 'center', color: 'rgba(255,255,255,0.3)', fontSize: 13, padding: '24px 0', fontFamily: 'Barlow Condensed, sans-serif' }}>
                No championship history yet — results will be recorded here after each season.
              </div>
            )}
            {HISTORY.map(function(h) { return (
              <div key={h.year} style={{ background: 'rgba(212,175,55,0.06)', border: '1px solid rgba(212,175,55,0.2)', borderRadius: 14, padding: '20px 24px', display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
                <div style={{ textAlign: 'center', minWidth: 60 }}>
                  <div style={{ fontSize: 28, fontWeight: 900, color: '#d4af37', fontFamily: 'Barlow Condensed, sans-serif', lineHeight: 1 }}>{h.year}</div>
                  <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.1em' }}>SEASON</div>
                </div>
                <div style={{ fontSize: 28, fontWeight: 900, color: '#fff', fontFamily: 'Barlow Condensed, sans-serif', flex: 1 }}>
                  🏆 {h.champion}
                </div>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 22, fontWeight: 900, color: '#6DBF7E', fontFamily: 'Barlow Condensed, sans-serif' }}>{h.score}</div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif' }}>vs {h.opponent}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 18, fontWeight: 900, color: '#C0392B', fontFamily: 'Barlow Condensed, sans-serif' }}>{h.peak_viewers.toLocaleString()}</div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif' }}>PEAK VIEWERS</div>
                </div>
              </div>
            ); })}
          </div>
        )}
      </div>
      <div style={{ maxWidth: 480, margin: '0 auto', paddingBottom: 32 }}>
        <BattleScoreboard roomId={(liveBattles[0] && liveBattles[0].id) || null} />
        <BattleMode roomId={(liveBattles[0] && liveBattles[0].id) || null} isHost={false} hostName={null} participants={[]} />
        <EngagementBadgesDisplay roomId={(liveBattles[0] && liveBattles[0].id) || null} userId={(user && user.id)} creatorId={(user && user.id)} />
        <SocialLeaderboard roomId={(liveBattles[0] && liveBattles[0].id) || null} />
        <TournamentBracket />
        <PKBattleProgress battleId={null} />
        <GiftShopTray roomId={(liveBattles[0] && liveBattles[0].id) || null} currentUser={user} />
        <OnlineUsersGrid compact maxVisible={10} />
        <ContentRecommendations />
        <ShareToSocial content={{ title: 'SeeWhy LIVE', url: window.location.href }} />
        <CollaborationMatcher />
      </div>
    </div>
  );
}