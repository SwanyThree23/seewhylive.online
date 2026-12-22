import React, { useState, useEffect, useRef } from 'react';
import AvatarPortrait from './AvatarPortrait.jsx';
import SelectSheet from './SelectSheet.jsx';

// ─── Earth Tone Palette ───────────────────────────────────────────────────────
var BG     = 'var(--bg)';
var SURF   = 'var(--surf)';
var CARD   = 'var(--card)';
var CARD2  = 'var(--card2)';
var DIM    = 'var(--dim)';

var ROUND_KEYS   = ['qf', 'sf', 'fn'];
var ROUND_LABELS = { qf: 'QUARTERFINALS', sf: 'SEMIFINALS', fn: 'THE FINALS' };
var ROUND_SHORT  = { qf: 'QF', sf: 'SF', fn: 'FINALS' };

var INIT_QF = [
  { id: 1, p1: 'TBD', p2: 'TBD', score: '—', status: 'NEXT', winner: null },
  { id: 2, p1: 'TBD', p2: 'TBD', score: '—', status: 'NEXT', winner: null },
  { id: 3, p1: 'TBD', p2: 'TBD', score: '—', status: 'NEXT', winner: null },
  { id: 4, p1: 'TBD', p2: 'TBD', score: '—', status: 'NEXT', winner: null },
];
var INIT_SF = [
  { id: 5, p1: 'TBD', p2: 'TBD', score: '—', status: 'NEXT', winner: null },
  { id: 6, p1: 'TBD', p2: 'TBD', score: '—', status: 'NEXT', winner: null },
];
var INIT_FN = [
  { id: 7, p1: 'TBD', p2: 'TBD', score: '—', status: 'NEXT', winner: null },
];

var LEADERBOARD = [];

var PLAYER_STATS = [];

var STATUS_COLORS = { LIVE: '#FF1A3C', NEXT: '#12897C', DONE: 'var(--muted)' };

var PRIZE_POOL = [
  { place: 1,    label: '1ST',         prize: 50000, color: 'var(--gold-ink)', icon: '&#x1F947;' },
  { place: 2,    label: '2ND',         prize: 25000, color: '#C0C0C0', icon: '&#x1F948;' },
  { place: 3,    label: '3RD',         prize: 10000, color: '#cd7f32', icon: '&#x1F949;' },
  { place: '4',  label: '4TH',         prize: 5000,  color: 'var(--muted)', icon: '4️⃣' },
  { place: '5-8',label: '5TH-8TH',     prize: 1000,  color: 'var(--dim)', icon: '&#x1F396;' },
];
var PRIZE_TOTAL = PRIZE_POOL.reduce(function(s, p) { return s + (p.place === '5-8' ? p.prize * 4 : p.prize); }, 0);

function cloneMatches(arr) {
  return arr.map(function(b) { return Object.assign({}, b); });
}

function BracketCell(props) {
  var match   = props.match;
  var isFinal = props.isFinal;
  if (!match) return null;
  var sc = STATUS_COLORS[match.status] || 'var(--muted)';
  var bc = match.status === 'LIVE' ? 'rgba(255,26,60,.45)' : isFinal ? 'rgba(var(--gold-rgb),.4)' : 'rgba(var(--ink-rgb),.07)';
  var p1c = match.winner === match.p1 ? 'var(--gold)' : match.p1 === 'TBD' ? 'var(--dim)' : 'var(--text)';
  var p2c = match.winner === match.p2 ? 'var(--gold)' : match.p2 === 'TBD' ? 'var(--dim)' : 'var(--text)';
  return (
    <div style={{ background: isFinal ? 'rgba(128,0,32,.2)' : 'rgba(var(--surf-rgb),.95)', border: '1px solid ' + bc, borderRadius: 7, padding: '7px 8px', boxShadow: match.status === 'LIVE' ? '0 0 10px rgba(255,26,60,.15)' : 'none', minHeight: 60 }}>
      {isFinal && (
        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6, color: 'var(--gold-ink)', letterSpacing: 1.2, marginBottom: 3, textAlign: 'center' }}>&#x1F3C6; FINAL</div>
      )}
      <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, color: p1c, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{match.p1}</div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '3px 0', gap: 4 }}>
        <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 12, color: sc, letterSpacing: 1 }}>{match.score}</span>
        {match.status === 'LIVE' && <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#FF1A3C', display: 'inline-block', boxShadow: '0 0 4px #FF1A3C' }} />}
      </div>
      <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, color: p2c, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{match.p2}</div>
      {match.winner && (
        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6, color: 'var(--gold-ink)', marginTop: 3 }}>&#x1F3C6; {match.winner}</div>
      )}
    </div>
  );
}

export default function WashingtonClassicTab({ addToast, isLive, socket, roomId, role }) {
  var [qf,         setQf]         = useState(cloneMatches(INIT_QF));
  var [sf,         setSf]         = useState(cloneMatches(INIT_SF));
  var [finals,     setFinals]     = useState(cloneMatches(INIT_FN));
  var [view,       setView]       = useState('brackets');
  var [round,      setRound]      = useState('qf');
  var [activeId,   setActiveId]   = useState(null);
  var [s1,         setS1]         = useState(0);
  var [s2,         setS2]         = useState(0);
  var [autoScore,    setAutoScore]    = useState(false);
  var [liveScores,   setLiveScores]   = useState(null);
  var [possession,   setPossession]   = useState(0);
  var [bracketMode,  setBracketMode]  = useState('list');
  var [editMode,     setEditMode]     = useState(false);
  var [editScores,   setEditScores]   = useState({});  // matchId -> { score, status, winner }
  var autoRef          = useRef(null);
  var pendingToastRef  = useRef([]);
  var addToastRef      = useRef(addToast);
  addToastRef.current  = addToast;

  // ── Socket: real-time bracket updates ─────────────────────────────────────
  useEffect(function() {
    if (!socket) return;
    var onBracketUpdate = function(data) {
      if (data.round === 'qf') setQf(function(prev) { return prev.map(function(m) { return m.id === data.matchId ? Object.assign({}, m, { score: data.score, status: data.status, winner: data.winner || m.winner }) : m; }); });
      if (data.round === 'sf') setSf(function(prev) { return prev.map(function(m) { return m.id === data.matchId ? Object.assign({}, m, { score: data.score, status: data.status, winner: data.winner || m.winner }) : m; }); });
      if (data.round === 'fn') setFinals(function(prev) { return prev.map(function(m) { return m.id === data.matchId ? Object.assign({}, m, { score: data.score, status: data.status, winner: data.winner || m.winner }) : m; }); });
    }
    socket.on('bracket-update', onBracketUpdate);
    return function() { socket.off('bracket-update', onBracketUpdate); };
  }, [socket]);

  var isHost = role === 'host' || role === 'cohost';

  var getEditVal = function(matchId, key, fallback) {
    return editScores[matchId] && editScores[matchId][key] !== undefined ? editScores[matchId][key] : fallback;
  }

  var setEditVal = function(matchId, key, val) {
    setEditScores(function(prev) {
      var entry = Object.assign({}, prev[matchId] || {});
      entry[key] = val;
      var next = Object.assign({}, prev);
      next[matchId] = entry;
      return next;
    });
  }

  var saveEditedMatch = function(rk, match) {
    var newScore  = getEditVal(match.id, 'score',  match.score);
    var newStatus = getEditVal(match.id, 'status', match.status);
    var newWinner = getEditVal(match.id, 'winner', match.winner);
    if (socket && roomId) {
      socket.emit('bracket-update', { roomId: roomId, round: rk, matchId: match.id, score: newScore, status: newStatus, winner: newWinner });
    }
    // Local update too
    if (rk === 'qf') setQf(function(prev) { return prev.map(function(m) { return m.id === match.id ? Object.assign({}, m, { score: newScore, status: newStatus, winner: newWinner || m.winner }) : m; }); });
    if (rk === 'sf') setSf(function(prev) { return prev.map(function(m) { return m.id === match.id ? Object.assign({}, m, { score: newScore, status: newStatus, winner: newWinner || m.winner }) : m; }); });
    if (rk === 'fn') setFinals(function(prev) { return prev.map(function(m) { return m.id === match.id ? Object.assign({}, m, { score: newScore, status: newStatus, winner: newWinner || m.winner }) : m; }); });
    if (addToast) addToast('Score updated!', 'success');
  }

  useEffect(function() {
    if (!autoScore) {
      if (autoRef.current) { clearInterval(autoRef.current); autoRef.current = null; }
      return;
    }
    autoRef.current = setInterval(function() {
      pendingToastRef.current = [];
      setQf(function(prev) {
        return prev.map(function(b) {
          if (b.status !== 'LIVE') return b;
          var parts = (b.score === '—' ? '0-0' : b.score).split('-');
          var a = parseInt(parts[0]) || 0;
          var bv = parseInt(parts[1]) || 0;
          if (Math.random() > 0.5) { a++; } else { bv++; }
          var newScore = a + '-' + bv;
          var newStatus = (a >= 5 || bv >= 5) ? 'DONE' : 'LIVE';
          var winner = newStatus === 'DONE' ? (a >= 5 ? b.p1 : b.p2) : null;
          if (winner && pendingToastRef.current.indexOf(winner) < 0) {
            pendingToastRef.current.push(winner);
          }
          return Object.assign({}, b, { score: newScore, status: newStatus, winner: winner });
        });
      });
      pendingToastRef.current.forEach(function(w) {
        if (addToastRef.current) addToastRef.current(w + ' wins the match! &#x1F3C6;', 'success');
      });
    }, 1800);
    return function() { if (autoRef.current) clearInterval(autoRef.current); };
  }, [autoScore]);

  // Seed liveScores from current LIVE match state (no auto-increment)
  useEffect(function() {
    if (!isLive) {
      setLiveScores(null);
      setPossession(0);
      return;
    }
    setLiveScores(function(prev) {
      if (prev) return prev;
      var liveMatch = null;
      for (var i = 0; i < qf.length; i++) {
        if (qf[i].status === 'LIVE') { liveMatch = qf[i]; break; }
      }
      if (!liveMatch) return { p1score: 0, p2score: 0, matchId: null };
      var parts = (liveMatch.score === '—' ? '0-0' : liveMatch.score).split('-');
      return { p1score: parseInt(parts[0]) || 0, p2score: parseInt(parts[1]) || 0, matchId: liveMatch.id };
    });
  }, [isLive]);

  var getRound = function(r) { return r === 'qf' ? qf : r === 'sf' ? sf : finals; }

  var setRoundUpdater = function(r, updater) {
    if (r === 'qf') setQf(updater);
    else if (r === 'sf') setSf(updater);
    else setFinals(updater);
  }

  var openScore = function(b) {
    if (b.status === 'DONE') return;
    setActiveId(b.id);
    var parts = (b.score || '').split('-');
    setS1(parseInt(parts[0]) || 0);
    setS2(parseInt(parts[1]) || 0);
  }

  var completeMatch = function(b) {
    var winner = s1 > s2 ? b.p1 : b.p2;
    setRoundUpdater(round, function(prev) {
      return prev.map(function(x) {
        return x.id === b.id ? Object.assign({}, x, { score: s1 + '-' + s2, status: 'DONE', winner: winner }) : x;
      });
    });
    if (addToast) addToast(winner + ' advances! &#x1F3C6;', 'success');
    setActiveId(null);
    setS1(0);
    setS2(0);
  }

  var [bracketCopied, setBracketCopied] = useState(false);

  var shareBracket = function() {
    var lines = ['🏆 WASHINGTON CLASSIC — Bracket Update'];
    var allMatches = qf.concat(sf).concat(finals);
    for (var i = 0; i < allMatches.length; i++) {
      var m = allMatches[i];
      var statusStr = m.status === 'LIVE' ? '🔴 LIVE' : m.status === 'DONE' ? '✓ DONE' : '⏳ NEXT';
      lines.push(statusStr + ' · ' + m.p1 + ' vs ' + m.p2 + ' · ' + m.score + (m.winner ? ' · Winner: ' + m.winner : ''));
    }
    if (champion) lines.push('🏆 CHAMPION: ' + champion);
    lines.push('Watch live at seewhylive.online');
    var text = lines.join('\n');
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(function() {
        setBracketCopied(true);
        setTimeout(function() { setBracketCopied(false); }, 2000);
      }).catch(function() {});
    }
    if (addToast) addToast('Bracket copied to clipboard!', 'success');
  }

  var brackets = getRound(round);
  var champion = finals[0] && finals[0].status === 'DONE' ? finals[0].winner : null;

  // Find the LIVE match for live score overlay
  var liveMatchForOverlay = null;
  for (var mi = 0; mi < qf.length; mi++) {
    if (qf[mi].status === 'LIVE') { liveMatchForOverlay = qf[mi]; break; }
  }

  return (
    <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: 430 }}>

      {/* Header */}
      <div style={{ background: 'rgba(128,0,32,.12)', border: '1px solid rgba(128,0,32,.35)', borderRadius: 10, padding: '10px 14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 14, color: 'var(--gold-ink)', letterSpacing: 1.5 }}>&#x1F3B2; WASHINGTON CLASSIC</div>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)' }}>Live domino tournament scoring \xB7 Des Moines, WA</div>
          </div>
          <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
            {isHost && (
              <button onClick={function() { setEditMode(function(v) { return !v; }); }}
                style={{ background: editMode ? 'rgba(18,137,124,.2)' : 'rgba(var(--gold-rgb),.1)', border: '1px solid ' + (editMode ? 'rgba(18,137,124,.5)' : 'rgba(var(--gold-rgb),.3)'), borderRadius: 6, padding: '5px 10px', color: editMode ? '#12897C' : 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, cursor: 'pointer', letterSpacing: 1 }}>
                {editMode ? '✓ DONE' : '📝 EDIT'}
              </button>
            )}
            <button onClick={shareBracket} style={{ background: bracketCopied ? 'rgba(18,137,124,.15)' : 'rgba(var(--gold-rgb),.1)', border: '1px solid ' + (bracketCopied ? 'rgba(18,137,124,.4)' : 'rgba(var(--gold-rgb),.3)'), borderRadius: 6, padding: '5px 10px', color: bracketCopied ? '#12897C' : 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, cursor: 'pointer', letterSpacing: 1 }}>
              {bracketCopied ? '✓ COPIED' : '📤 SHARE'}
            </button>
          </div>
        </div>
        {champion && (
          <div style={{ marginTop: 7, padding: '4px 10px', background: 'rgba(var(--gold-rgb),.15)', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 6, fontFamily: "'Bebas Neue',sans-serif", fontSize: 13, color: 'var(--gold)', textAlign: 'center', letterSpacing: 1.2 }}>
            &#x1F3C6; CHAMPION: {champion}
          </div>
        )}
      </div>

      {/* Live score panel — shown when isLive and there is a LIVE match */}
      {isLive && liveMatchForOverlay && liveScores && (
        <div style={{ background: 'rgba(255,26,60,.08)', border: '1px solid rgba(255,26,60,.4)', borderRadius: 10, padding: '12px 14px', boxShadow: '0 0 18px rgba(255,26,60,.15)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#FF1A3C', boxShadow: '0 0 6px #FF1A3C' }} />
              <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 900, fontSize: 11, color: '#FF1A3C', letterSpacing: 1.2 }}>LIVE SCORE</span>
            </div>
            <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)' }}>auto-updating</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ textAlign: 'center', flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <AvatarPortrait username={liveMatchForOverlay.p1} size={44} isLive={true} />
              <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: 'var(--text)' }}>{liveMatchForOverlay.p1}</div>
              <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 36, color: 'var(--gold-ink)', lineHeight: 1 }}>{liveScores.p1score}</div>
              {possession === 0 && (
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: '#12897C' }}>&#x25B6; POSSESSION</div>
              )}
            </div>
            <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, color: 'var(--muted)', padding: '0 10px' }}>VS</div>
            <div style={{ textAlign: 'center', flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <AvatarPortrait username={liveMatchForOverlay.p2} size={44} isLive={true} />
              <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: 'var(--text)' }}>{liveMatchForOverlay.p2}</div>
              <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 36, color: 'var(--gold-ink)', lineHeight: 1 }}>{liveScores.p2score}</div>
              {possession === 1 && (
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: '#12897C' }}>&#x25B6; POSSESSION</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Auto-score toggle */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(var(--surf-rgb),.6)', border: '1px solid var(--dim)', borderRadius: 8, padding: '7px 12px' }}>
        <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', letterSpacing: 1 }}>&#x26A1; LIVE AUTO-SCORING</span>
        <button onClick={function() { setAutoScore(function(v) { return !v; }); }}
          style={{ background: autoScore ? 'rgba(255,26,60,.2)' : 'rgba(var(--gold-rgb),.1)', border: '1px solid ' + (autoScore ? 'rgba(255,26,60,.5)' : 'rgba(var(--gold-rgb),.3)'), borderRadius: 999, padding: '3px 14px', color: autoScore ? '#FF6B81' : 'var(--gold)', fontFamily: "'DM Mono',monospace", fontSize: 8, cursor: 'pointer', letterSpacing: 1 }}>
          {autoScore ? '&#x23F9; STOP' : '&#x25B6; START'}
        </button>
      </div>

      {/* View toggle */}
      <div style={{ display: 'flex', gap: 4 }}>
        {[['brackets', '&#x1F3C6; BRACKETS'], ['board', '&#x1F4CB; STANDINGS'], ['stats', '&#x1F4CA; STATS'], ['prizes', '&#x1F4B0; PRIZES']].map(function(t) {
          var isActive = view === t[0];
          return (
            <button key={t[0]} onClick={function() { setView(t[0]); }}
              style={{ flex: 1, padding: '8px 0', background: isActive ? 'rgba(128,0,32,.3)' : 'rgba(var(--surf-rgb),.7)', border: '1px solid ' + (isActive ? 'color-mix(in srgb,var(--gold) 27%,transparent)' : 'var(--card)'), borderRadius: 8, color: isActive ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer' }}>
              {t[1]}
            </button>
          );
        })}
      </div>

      {/* ── BRACKETS ── */}
      {view === 'brackets' && (
        <div>
          {/* Round selector */}
          <div style={{ display: 'flex', gap: 3, background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 8, padding: 3, marginBottom: 8 }}>
            {ROUND_KEYS.map(function(rk) {
              var isActive = round === rk;
              var matches  = getRound(rk);
              var done = matches.filter(function(m) { return m.status === 'DONE'; }).length;
              return (
                <button key={rk} onClick={function() { setRound(rk); setActiveId(null); }}
                  style={{ flex: 1, padding: '6px 4px', background: isActive ? 'rgba(var(--gold-rgb),.12)' : 'transparent', border: 'none', borderRadius: 6, color: isActive ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, cursor: 'pointer', letterSpacing: 1, textAlign: 'center' }}>
                  <div>{ROUND_SHORT[rk]}</div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6.5, color: 'var(--dim)' }}>{done}/{matches.length}</div>
                </button>
              );
            })}
          </div>

          {/* List / Tree mode toggle */}
          <div style={{ display: 'flex', gap: 3, marginBottom: 8, background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 7, padding: 3 }}>
            {[['list', '&#x2630; LIST'], ['tree', '&#x1F333; FULL BRACKET']].map(function(m) {
              var active = bracketMode === m[0];
              return (
                <button key={m[0]} onClick={function() { setBracketMode(m[0]); }}
                  style={{ flex: 1, padding: '5px', background: active ? 'rgba(var(--gold-rgb),.12)' : 'transparent', border: 'none', borderRadius: 5, color: active ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer', letterSpacing: 1 }}>
                  {m[1]}
                </button>
              );
            })}
          </div>

          {/* ── VISUAL BRACKET TREE ── */}
          {bracketMode === 'tree' && (
            <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', marginBottom: 4 }}>
              <div style={{ display: 'flex', alignItems: 'stretch', minWidth: 360, height: 330 }}>

                {/* QF column — 4 matches spread vertically */}
                <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-around', width: 108, flexShrink: 0, gap: 6 }}>
                  {qf.map(function(m) { return <BracketCell key={m.id} match={m} />; })}
                </div>

                {/* QF → SF connector */}
                <div style={{ display: 'flex', flexDirection: 'column', width: 16, flexShrink: 0 }}>
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                    <div style={{ flex: 1, borderRight: '1px solid rgba(var(--gold-rgb),.25)', borderBottom: '1px solid rgba(var(--gold-rgb),.25)', borderBottomRightRadius: 3 }} />
                    <div style={{ flex: 1, borderRight: '1px solid rgba(var(--gold-rgb),.25)', borderTop: '1px solid rgba(var(--gold-rgb),.25)', borderTopRightRadius: 3 }} />
                  </div>
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                    <div style={{ flex: 1, borderRight: '1px solid rgba(var(--gold-rgb),.25)', borderBottom: '1px solid rgba(var(--gold-rgb),.25)', borderBottomRightRadius: 3 }} />
                    <div style={{ flex: 1, borderRight: '1px solid rgba(var(--gold-rgb),.25)', borderTop: '1px solid rgba(var(--gold-rgb),.25)', borderTopRightRadius: 3 }} />
                  </div>
                </div>

                {/* SF column — 2 matches centered in each QF-pair half */}
                <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-around', width: 108, flexShrink: 0, gap: 6 }}>
                  {sf.map(function(m) { return <BracketCell key={m.id} match={m} />; })}
                </div>

                {/* SF → Finals connector */}
                <div style={{ display: 'flex', flexDirection: 'column', width: 16, flexShrink: 0 }}>
                  <div style={{ flex: 1, borderRight: '1px solid rgba(var(--gold-rgb),.4)', borderBottom: '1px solid rgba(var(--gold-rgb),.4)', borderBottomRightRadius: 3 }} />
                  <div style={{ flex: 1, borderRight: '1px solid rgba(var(--gold-rgb),.4)', borderTop: '1px solid rgba(var(--gold-rgb),.4)', borderTopRightRadius: 3 }} />
                </div>

                {/* Finals — centered vertically */}
                <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', flex: 1 }}>
                  <BracketCell match={finals[0]} isFinal={true} />
                </div>
              </div>

              {/* Round labels below */}
              <div style={{ display: 'flex', marginTop: 6, gap: 0 }}>
                <div style={{ width: 108, textAlign: 'center', fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1, flexShrink: 0 }}>QF</div>
                <div style={{ width: 16, flexShrink: 0 }} />
                <div style={{ width: 108, textAlign: 'center', fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1, flexShrink: 0 }}>SEMI</div>
                <div style={{ width: 16, flexShrink: 0 }} />
                <div style={{ flex: 1, textAlign: 'center', fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--gold-ink)', letterSpacing: 1 }}>FINALS</div>
              </div>
            </div>
          )}

          {/* ── MATCH LIST ── */}
          {bracketMode === 'list' && (
            <div>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)', letterSpacing: 1.5, textAlign: 'center', marginBottom: 8 }}>{ROUND_LABELS[round]}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {brackets.map(function(b) {
              var sc = STATUS_COLORS[b.status] || 'var(--muted)';
              var isActiveMatch = activeId === b.id;
              var isTbd = b.p1 === 'TBD' || b.p2 === 'TBD';
              var isLiveMatch = b.status === 'LIVE';
              var showLiveOverlay = isLive && isLiveMatch && liveScores;
              var displayP1Score = showLiveOverlay ? (liveScores.p1score || 0) : null;
              var displayP2Score = showLiveOverlay ? (liveScores.p2score || 0) : null;
              return (
                <div key={b.id} style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (isLiveMatch && isLive ? 'rgba(255,26,60,.4)' : b.status === 'LIVE' ? 'rgba(255,26,60,.4)' : 'var(--card)'), borderRadius: 10, padding: '10px 12px', boxShadow: isLiveMatch && isLive ? '0 0 12px rgba(255,26,60,.1)' : 'none' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: isActiveMatch ? 10 : 0 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 14, color: b.winner === b.p1 ? 'var(--gold)' : isTbd ? 'var(--dim)' : 'var(--text)' }}>{b.p1}</span>
                        {showLiveOverlay ? (
                          <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 16, color: 'var(--gold-ink)', letterSpacing: 1.2, minWidth: 50, textAlign: 'center' }}>
                            {displayP1Score} - {displayP2Score}
                          </span>
                        ) : (
                          <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 16, color: sc, letterSpacing: 1.2, minWidth: 34, textAlign: 'center' }}>{b.score}</span>
                        )}
                        <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 14, color: b.winner === b.p2 ? 'var(--gold)' : isTbd ? 'var(--dim)' : 'var(--text)' }}>{b.p2}</span>
                      </div>
                      {showLiveOverlay && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 3 }}>
                          <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#FF1A3C', boxShadow: '0 0 5px #FF1A3C' }} />
                          <span style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: '#FF6B81', letterSpacing: 1 }}>LIVE SCORE</span>
                          <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', marginLeft: 6 }}>
                            {possession === 0 ? b.p1 : b.p2} &#x25B6; POSSESSION
                          </span>
                        </div>
                      )}
                      {b.winner && (
                        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--gold-ink)', marginTop: 3 }}>&#x1F3C6; {b.winner} advances</div>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 5, flexShrink: 0, alignItems: 'center' }}>
                      <span style={{ background: 'color-mix(in srgb,' + sc + ' 9%,transparent)', border: '1px solid ' + 'color-mix(in srgb,' + sc + ' 27%,transparent)', borderRadius: 999, padding: '2px 7px', fontFamily: "'DM Mono',monospace", fontSize: 7, color: sc, letterSpacing: 1 }}>{b.status}</span>
                      {b.status !== 'DONE' && !isTbd && (
                        <button onClick={function() { openScore(b); }}
                          style={{ background: 'rgba(var(--gold-rgb),.1)', border: '1px solid rgba(var(--gold-rgb),.35)', borderRadius: 6, padding: '4px 8px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, cursor: 'pointer' }}>
                          SCORE
                        </button>
                      )}
                    </div>
                  </div>
                  {isActiveMatch && (
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                        <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)' }}>{b.p1}</span>
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button onClick={function() { setS1(function(n) { return Math.max(0, n - 1); }); }} style={{ background: 'var(--card)', border: '1px solid var(--card)', borderRadius: 4, width: 24, height: 24, color: 'var(--text)', fontSize: 14, cursor: 'pointer' }}>−</button>
                          <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 22, color: 'var(--text)', minWidth: 20, textAlign: 'center' }}>{s1}</span>
                          <button onClick={function() { setS1(function(n) { return n + 1; }); }} style={{ background: '#800020', border: '1px solid #C01838', borderRadius: 4, width: 24, height: 24, color: 'var(--gold)', fontSize: 14, cursor: 'pointer' }}>+</button>
                        </div>
                      </div>
                      <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, color: 'var(--muted)' }}>VS</span>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                        <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)' }}>{b.p2}</span>
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button onClick={function() { setS2(function(n) { return Math.max(0, n - 1); }); }} style={{ background: 'var(--card)', border: '1px solid var(--card)', borderRadius: 4, width: 24, height: 24, color: 'var(--text)', fontSize: 14, cursor: 'pointer' }}>−</button>
                          <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 22, color: 'var(--text)', minWidth: 20, textAlign: 'center' }}>{s2}</span>
                          <button onClick={function() { setS2(function(n) { return n + 1; }); }} style={{ background: '#800020', border: '1px solid #C01838', borderRadius: 4, width: 24, height: 24, color: 'var(--gold)', fontSize: 14, cursor: 'pointer' }}>+</button>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 5, marginLeft: 'auto' }}>
                        <button onClick={function() { setActiveId(null); }} style={{ background: 'none', border: '1px solid var(--card)', borderRadius: 6, padding: '5px 10px', color: 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer' }}>CANCEL</button>
                        <button onClick={function() { completeMatch(b); }} style={{ background: 'linear-gradient(135deg,#800020,#C01838)', border: 'none', borderRadius: 6, padding: '5px 12px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer' }}>FINALIZE</button>
                      </div>
                    </div>
                  )}
                  {editMode && isHost && (
                    <div style={{ marginTop: 8, padding: '8px', background: 'rgba(18,137,124,.06)', border: '1px solid rgba(18,137,124,.2)', borderRadius: 7, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6.5, color: '#12897C', letterSpacing: 1 }}>📝 EDIT SCORE</div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        <input
                          value={getEditVal(b.id, 'score', b.score)}
                          onChange={function(e) { setEditVal(b.id, 'score', e.target.value); }}
                          placeholder="e.g. 3-2"
                          style={{ background: 'var(--card)', border: '1px solid rgba(18,137,124,.35)', borderRadius: 5, padding: '4px 7px', color: 'var(--text)', fontFamily: "'DM Mono',monospace", fontSize: 9, width: 60, outline: 'none' }}
                        />
                        <SelectSheet
                    value={getEditVal(b.id, 'status', b.status)}
                    options={[{ value: 'NEXT', label: 'NEXT' }, { value: 'LIVE', label: 'LIVE' }, { value: 'DONE', label: 'DONE' }]}
                    onChange={function(v) { setEditVal(b.id, 'status', v); }}
                    style={{ background: 'var(--card)', border: '1px solid rgba(18,137,124,.35)', borderRadius: 5, minHeight: 32 }}
                  />
                        <input
                          value={getEditVal(b.id, 'winner', b.winner || '')}
                          onChange={function(e) { setEditVal(b.id, 'winner', e.target.value); }}
                          placeholder="Winner name"
                          style={{ background: 'var(--card)', border: '1px solid rgba(18,137,124,.35)', borderRadius: 5, padding: '4px 7px', color: 'var(--text)', fontFamily: "'DM Mono',monospace", fontSize: 9, width: 90, outline: 'none' }}
                        />
                        <button onClick={function() { saveEditedMatch(round, b); }}
                          style={{ background: 'rgba(18,137,124,.2)', border: '1px solid rgba(18,137,124,.4)', borderRadius: 5, padding: '4px 10px', color: '#12897C', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, cursor: 'pointer', letterSpacing: 1 }}>
                          SAVE
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── STANDINGS ── */}
      {view === 'board' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', gap: 10, padding: '0 12px' }}>
            <div style={{ width: 24, flexShrink: 0 }} />
            <div style={{ width: 18, flexShrink: 0 }} />
            <div style={{ flex: 1 }} />
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6.5, color: 'var(--dim)', width: 24, textAlign: 'center' }}>W</div>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6.5, color: 'var(--dim)', width: 24, textAlign: 'center' }}>L</div>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--dim)', width: 30, textAlign: 'right' }}>PTS</div>
          </div>
          {LEADERBOARD.length === 0 && (
            <div style={{ color: 'rgba(var(--ink-rgb),0.4)', fontSize: 11, fontStyle: 'italic', textAlign: 'center', padding: '16px 0' }}>Standings will appear once the tournament begins.</div>
          )}
          {LEADERBOARD.map(function(p, i) {
            return (
              <div key={p.name} style={{ background: i === 0 ? 'rgba(var(--gold-rgb),.1)' : 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (i === 0 ? 'color-mix(in srgb,var(--gold) 27%,transparent)' : 'var(--card)'), borderRadius: 10, padding: '9px 12px', display: 'flex', alignItems: 'center', gap: 10, boxShadow: i === 0 ? '0 0 12px rgba(var(--gold-rgb),.15)' : 'none' }}>
                <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 16, color: i === 0 ? 'var(--gold)' : i === 1 ? '#C0C0C0' : i === 2 ? '#cd7f32' : 'var(--muted)', width: 18, textAlign: 'center', flexShrink: 0 }}>{i + 1}</div>
                <div style={{ flexShrink: 0 }}>
                  <AvatarPortrait username={p.name} size={36} rank={i < 3 ? i + 1 : undefined} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, color: p.color, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</div>
                  {p.streak > 0 && <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6.5, color: 'var(--gold-ink)' }}>{p.streak}&#x1F525; streak</div>}
                </div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: 'var(--gold-ink)', width: 24, textAlign: 'center', flexShrink: 0 }}>{p.w}</div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: '#FF4060', width: 24, textAlign: 'center', flexShrink: 0 }}>{p.l}</div>
                <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, color: 'var(--text)', width: 30, textAlign: 'right', flexShrink: 0 }}>{p.pts}</div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── PRIZES ── */}
      {view === 'prizes' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ background: 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 10, padding: '12px 14px', textAlign: 'center' }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--gold-ink)', letterSpacing: 1.5, marginBottom: 4 }}>TOTAL PRIZE POOL</div>
            <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 36, color: 'var(--gold-ink)', lineHeight: 1 }}>
              ${(PRIZE_TOTAL / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', marginTop: 4 }}>Washington Classic 2025 \xB7 Des Moines, WA</div>
          </div>

          {PRIZE_POOL.map(function(p) {
            var pct = Math.floor((p.prize / PRIZE_TOTAL) * 100);
            return (
              <div key={p.label} style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (p.place === 1 ? 'color-mix(in srgb,var(--gold) 27%,transparent)' : 'var(--card)'), borderRadius: 10, padding: '10px 14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                  <span style={{ fontSize: 18, flexShrink: 0 }}>{p.icon}</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 900, fontSize: 14, color: p.color }}>{p.label} PLACE</div>
                    {p.place === '5-8' && <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)' }}>\xD74 players</div>}
                  </div>
                  <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 22, color: p.color }}>${(p.prize / 100).toFixed(2)}</div>
                </div>
                <div style={{ height: 4, background: 'var(--card)', borderRadius: 2, overflow: 'hidden' }}>
                  <div style={{ width: pct + '%', height: '100%', background: 'linear-gradient(90deg,' + 'color-mix(in srgb,' + p.color + ' 40%,transparent),' + p.color + ')', borderRadius: 2 }} />
                </div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6.5, color: 'var(--dim)', textAlign: 'right', marginTop: 3 }}>{pct}% of pool</div>
              </div>
            );
          })}

          <div style={{ background: 'rgba(128,0,32,.08)', border: '1px solid rgba(128,0,32,.25)', borderRadius: 10, padding: '10px 14px' }}>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', letterSpacing: 1.5 }}>Prizes paid via SeeWhy LIVE Stripe Connect. 90% to winner wallet, 10% platform fee per split rules.</div>
          </div>
        </div>
      )}

      {/* ── STATS ── */}
      {view === 'stats' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2, textAlign: 'center' }}>TOP 5 — SESSION STATS</div>
          {PLAYER_STATS.length === 0 && (
            <div style={{ color: 'rgba(var(--ink-rgb),0.4)', fontSize: 11, fontStyle: 'italic', textAlign: 'center', padding: '16px 0' }}>Player stats will appear once the tournament begins.</div>
          )}
          {PLAYER_STATS.map(function(p, i) {
            var winBarW = Math.floor(p.winPct);
            return (
              <div key={p.name} style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (i === 0 ? 'color-mix(in srgb,' + p.color + ' 33%,transparent)' : 'var(--card)'), borderRadius: 10, padding: '10px 12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 16, color: i === 0 ? 'var(--gold)' : 'var(--muted)', width: 18, flexShrink: 0 }}>{i + 1}</div>
                  <div style={{ flexShrink: 0 }}>
                    <AvatarPortrait username={p.name} size={36} rank={i < 3 ? i + 1 : undefined} />
                  </div>
                  <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 14, color: p.color, flex: 1 }}>{p.name}</div>
                  <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, color: p.color, lineHeight: 1 }}>
                    {p.pts}<span style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginLeft: 3 }}>PTS</span>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 5, marginBottom: 8 }}>
                  {[['AVG SCORE', p.avgScore], ['HIGH GAME', p.highGame], ['DOMINOES', p.dominoes]].map(function(stat) {
                    return (
                      <div key={stat[0]} style={{ background: 'rgba(var(--bg-rgb),.5)', borderRadius: 6, padding: '5px 6px', textAlign: 'center' }}>
                        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6, color: 'var(--muted)', letterSpacing: 1, marginBottom: 2 }}>{stat[0]}</div>
                        <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 16, color: 'var(--text)', lineHeight: 1 }}>{stat[1]}</div>
                      </div>
                    );
                  })}
                </div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                    <span style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)' }}>WIN RATE</span>
                    <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 12, color: p.color }}>{p.winPct}%</span>
                  </div>
                  <div style={{ height: 4, background: 'var(--card)', borderRadius: 2, overflow: 'hidden' }}>
                    <div style={{ width: winBarW + '%', height: '100%', background: 'linear-gradient(90deg,' + 'color-mix(in srgb,' + p.color + ' 40%,transparent),' + p.color + ')', borderRadius: 2 }} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
