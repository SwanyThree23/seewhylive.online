import React, { useState, useEffect, useRef } from 'react';
import AvatarPortrait from './AvatarPortrait.jsx';

var ROUNDS = ['ROUND 1', 'ROUND 2', 'ROUND 3', 'SUDDEN DEATH'];

function pad2(n) { return n < 10 ? '0' + n : String(n); }
function fmtTime(s) { return pad2(Math.floor(s / 60)) + ':' + pad2(s % 60); }

export default function FadesTab({ socket, scores, guests, roomId, isLive, role, userId }) {
  var [activeRound,  setActiveRound]  = useState(0);
  var [fadeScores,   setFadeScores]   = useState({ team1: 0, team2: 0 });
  var [roundWinner,  setRoundWinner]  = useState(null);
  var [matchWinner,  setMatchWinner]  = useState(null);
  var [fadesActive,  setFadesActive]  = useState(false);
  var [team1,        setTeam1]        = useState([]);
  var [team2,        setTeam2]        = useState([]);
  var [roundSecs,    setRoundSecs]    = useState(0);
  var [roundHistory, setRoundHistory] = useState([]);
  var [view,         setView]         = useState('board');
  var tickRef = useRef(null);

  var [wagerTab,    setWagerTab]    = useState('wager');
  var [myWager,     setMyWager]     = useState(null);
  var [wagerGems,   setWagerGems]   = useState(50);
  var [allWagers,   setAllWagers]   = useState({ team1Gems: 0, team2Gems: 0 });
  var [wagerResult, setWagerResult] = useState(null);
  var [gemBalance,  setGemBalance]  = useState(0);

  var isHost = role === 'host' || role === 'cohost';

  useEffect(function() {
    var tok = '';
    try { tok = localStorage.getItem('sw_token') || ''; } catch(e) {}
    if (!tok) return;
    fetch('/api/fuel/balance', { headers: { 'Authorization': 'Bearer ' + tok } })
      .then(function(r) { return r.ok ? r.json() : null; })
      .then(function(d) { if (d && typeof d.balance === 'number') setGemBalance(d.balance); })
      .catch(function() {});
  }, []);

  useEffect(function() {
    if (scores) setFadeScores(scores);
  }, [scores]);

  useEffect(function() {
    if (!socket) return;
    var onFades = function(data) {
      if (!data) return;
      if (data.scores) setFadeScores(data.scores);
      if (data.roundWinner) setRoundWinner(data.roundWinner);
      if (data.matchWinner) { setMatchWinner(data.matchWinner); setFadesActive(false); }
      if (data.type === 'fades-start') { setFadesActive(true); setMatchWinner(null); setRoundWinner(null); }
      if (data.type === 'fades-end') setFadesActive(false);
      if (data.team1) setTeam1(data.team1);
      if (data.team2) setTeam2(data.team2);
    }
    socket.on('fades-event', onFades);
    return function() { socket.off('fades-event', onFades); };
  }, [socket]);

  useEffect(function() {
    if (tickRef.current) clearInterval(tickRef.current);
    if (!fadesActive) return;
    tickRef.current = setInterval(function() {
      setRoundSecs(function(n) { return n + 1; });
    }, 1000);
    return function() { clearInterval(tickRef.current); };
  }, [fadesActive]);

  useEffect(function() {
    if (!matchWinner || !myWager) return;
    var wonTeam = matchWinner === 'ALPHA' ? 'team1' : 'team2';
    if (myWager.team === wonTeam) {
      var totalW = allWagers.team1Gems + allWagers.team2Gems;
      var odds = myWager.team === 'team1' ? totalW / allWagers.team1Gems : totalW / allWagers.team2Gems;
      var payout = Math.floor(myWager.gems * odds);
      setGemBalance(function(b) { return b + payout; });
      setWagerResult('won');
    } else {
      setWagerResult('lost');
    }
  }, [matchWinner]);


  var startFades = function() {
    if (!socket) return;
    var t1 = team1.length > 0 ? team1 : (guests || []).slice(0, Math.floor((guests || []).length / 2));
    var t2 = team2.length > 0 ? team2 : (guests || []).slice(Math.floor((guests || []).length / 2));
    if (t1.length === 0 && t2.length === 0) { t1 = []; t2 = []; }
    setTeam1(t1);
    setTeam2(t2);
    setFadeScores({ team1: 0, team2: 0 });
    setRoundSecs(0);
    setRoundWinner(null);
    setMatchWinner(null);
    setFadesActive(true);
    socket.emit('fades-event', { roomId: roomId, type: 'fades-start', scores: { team1: 0, team2: 0 }, team1: t1, team2: t2 });
  }

  var scorePoint = function(teamKey) {
    if (!socket || !fadesActive) return;
    var next = { team1: fadeScores.team1, team2: fadeScores.team2 };
    next[teamKey] = next[teamKey] + 1;
    setFadeScores(next);
    socket.emit('fades-event', { roomId: roomId, type: 'score', scores: next });
  }

  var deductPoint = function(teamKey) {
    if (!socket || !fadesActive) return;
    var next = { team1: fadeScores.team1, team2: fadeScores.team2 };
    next[teamKey] = Math.max(0, next[teamKey] - 1);
    setFadeScores(next);
    socket.emit('fades-event', { roomId: roomId, type: 'score', scores: next });
  }

  var endRound = function() {
    var winner = fadeScores.team1 > fadeScores.team2 ? 'ALPHA' : fadeScores.team2 > fadeScores.team1 ? 'OMEGA' : 'TIE';
    setRoundWinner(winner);
    setRoundHistory(function(h) {
      return h.concat([{ round: ROUNDS[activeRound], winner: winner, scores: { team1: fadeScores.team1, team2: fadeScores.team2 } }]);
    });
    if (socket) socket.emit('fades-event', { roomId: roomId, type: 'round-end', roundWinner: winner, scores: fadeScores });
    if (activeRound < ROUNDS.length - 1) setActiveRound(function(r) { return r + 1; });
  }

  var endMatch = function() {
    if (tickRef.current) clearInterval(tickRef.current);
    var winner = fadeScores.team1 > fadeScores.team2 ? 'ALPHA' : fadeScores.team2 > fadeScores.team1 ? 'OMEGA' : 'TIE';
    setMatchWinner(winner);
    setFadesActive(false);
    if (socket) socket.emit('fades-event', { roomId: roomId, type: 'fades-end', scores: fadeScores, matchWinner: winner });
  }

  var assignGuest = function(guest, team) {
    var gid = guest.guestId || guest.userId;
    setTeam1(function(t) { return t.filter(function(g) { return (g.guestId || g.userId) !== gid; }); });
    setTeam2(function(t) { return t.filter(function(g) { return (g.guestId || g.userId) !== gid; }); });
    if (team === 1) setTeam1(function(t) { return t.concat([guest]); });
    if (team === 2) setTeam2(function(t) { return t.concat([guest]); });
  }

  var t1Score = fadeScores.team1;
  var t2Score = fadeScores.team2;
  var totalPts = t1Score + t2Score;
  var t1Pct = totalPts > 0 ? Math.floor((t1Score / totalPts) * 100) : 50;

  var VIEWS = [['board', '🎲 BOARD'], ['roster', '👥 ROSTER'], ['history', '📜 HISTORY'], ['wager', '💰 WAGER']];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', background: 'var(--bg)' }}>
      {/* Scanline overlay */}
      <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 0, backgroundImage: 'repeating-linear-gradient(0deg,transparent,transparent 3px,rgba(0,0,0,.06) 3px,rgba(0,0,0,.06) 4px)' }} />

      <div style={{ flex: 1, overflowY: 'auto', padding: '12px', display: 'flex', flexDirection: 'column', gap: 10, position: 'relative', zIndex: 1 }}>

        {/* FADES header */}
        <div style={{ background: 'linear-gradient(135deg,rgba(0,255,255,.06),rgba(255,0,64,.06))', border: '1px solid rgba(0,255,255,.2)', borderRadius: 12, padding: '14px', textAlign: 'center' }}>
          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 28, letterSpacing: 10, background: 'linear-gradient(90deg,#00FFFF,#FF0040)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', lineHeight: 1 }}>⚡ FADES</div>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)', letterSpacing: 1.5, marginTop: 2 }}>ONLINE CORRUPTION BATTLE SYSTEM · v33</div>
          {fadesActive && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 8 }}>
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#FF0040', boxShadow: '0 0 10px #FF0040' }} />
              <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 12, color: '#FF0040', letterSpacing: 2 }}>LIVE BATTLE</span>
              <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: '#00FFFF', letterSpacing: 1.2 }}>{fmtTime(roundSecs)}</span>
            </div>
          )}
          {matchWinner && (
            <div style={{ marginTop: 8, fontFamily: "'Bebas Neue',sans-serif", fontSize: 16, color: 'var(--gold-ink)', letterSpacing: 2 }}>🏆 {matchWinner} WINS THE MATCH</div>
          )}
        </div>

        {/* Round pills */}
        <div style={{ display: 'flex', gap: 4 }}>
          {ROUNDS.map(function(r, i) {
            var active = activeRound === i;
            var done   = roundHistory.some(function(h) { return h.round === r; });
            return (
              <button key={r} onClick={function() { setActiveRound(i); }}
                style={{ flex: 1, padding: '7px 0', background: active ? 'rgba(0,255,255,.12)' : done ? 'rgba(255,0,64,.06)' : 'rgba(var(--surf-rgb),.7)', border: '1px solid ' + (active ? 'rgba(0,255,255,.45)' : done ? 'rgba(255,0,64,.3)' : 'var(--dim)'), borderRadius: 6, color: active ? '#00FFFF' : done ? '#FF6B81' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer', letterSpacing: 1 }}>
                {i === 3 ? 'S/D' : 'R' + (i + 1)}{done ? '✓' : ''}
              </button>
            );
          })}
        </div>

        {/* View switcher */}
        <div style={{ display: 'flex', gap: 4, background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 8, padding: 3 }}>
          {VIEWS.map(function(v) {
            var active = view === v[0];
            return (
              <button key={v[0]} onClick={function() { setView(v[0]); }}
                style={{ flex: 1, padding: '7px 0', background: active ? 'rgba(255,0,64,.12)' : 'transparent', border: 'none', borderRadius: 6, color: active ? '#FF6B81' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer', letterSpacing: 1 }}>
                {v[1]}
              </button>
            );
          })}
        </div>

        {/* ── BOARD VIEW ── */}
        {view === 'board' && (
          <>
            {/* Score card */}
            <div style={{ background: 'rgba(var(--bg-rgb),.95)', border: '1px solid var(--dim)', borderRadius: 14, padding: '16px 14px' }}>
              <div style={{ display: 'flex', alignItems: 'center' }}>

                {/* Alpha */}
                <div style={{ flex: 1, textAlign: 'center' }}>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: '#00FFFF', letterSpacing: 2, marginBottom: 6 }}>◈ ALPHA</div>
                  <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 72, color: '#00FFFF', lineHeight: 0.85, textShadow: '0 0 30px rgba(0,255,255,.45)' }}>{t1Score}</div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', marginTop: 6 }}>{team1.length} players</div>
                </div>

                {/* VS */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '0 14px' }}>
                  <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, color: 'var(--dim)', letterSpacing: 1.5 }}>VS</div>
                  <div style={{ width: 1, height: 50, background: 'linear-gradient(180deg,transparent,var(--dim),transparent)' }} />
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', letterSpacing: 1 }}>{ROUNDS[activeRound]}</div>
                </div>

                {/* Omega */}
                <div style={{ flex: 1, textAlign: 'center' }}>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: '#FF0040', letterSpacing: 2, marginBottom: 6 }}>◈ OMEGA</div>
                  <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 72, color: '#FF0040', lineHeight: 0.85, textShadow: '0 0 30px rgba(255,0,64,.45)' }}>{t2Score}</div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', marginTop: 6 }}>{team2.length} players</div>
                </div>
              </div>

              {/* Progress bar */}
              <div style={{ height: 6, borderRadius: 3, overflow: 'hidden', display: 'flex', marginTop: 14 }}>
                <div style={{ width: t1Pct + '%', background: 'linear-gradient(90deg,rgba(0,255,255,.4),#00FFFF)', transition: 'width .4s ease' }} />
                <div style={{ flex: 1, background: 'linear-gradient(90deg,#FF0040,rgba(255,0,64,.4))', transition: 'flex .4s ease' }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
                <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: '#00FFFF' }}>α {t1Pct}%</span>
                <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: '#FF0040' }}>{100 - t1Pct}% ω</span>
              </div>
            </div>

            {/* Score controls — host only */}
            {isHost && (
              <div style={{ display: 'flex', gap: 8 }}>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <button onClick={function() { scorePoint('team1'); }} disabled={!fadesActive}
                    style={{ padding: '13px', background: fadesActive ? 'rgba(0,255,255,.14)' : 'rgba(var(--surf-rgb),.4)', border: '1px solid ' + (fadesActive ? 'rgba(0,255,255,.4)' : 'var(--dim)'), borderRadius: 9, color: fadesActive ? '#00FFFF' : 'var(--dim)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, cursor: fadesActive ? 'pointer' : 'not-allowed', letterSpacing: 1.2, textShadow: fadesActive ? '0 0 14px rgba(0,255,255,.6)' : 'none' }}>
                    +1 ALPHA
                  </button>
                  <button onClick={function() { deductPoint('team1'); }} disabled={!fadesActive || t1Score === 0}
                    style={{ padding: '5px', background: 'transparent', border: '1px solid var(--dim)', borderRadius: 6, color: 'var(--dim)', fontFamily: "'DM Mono',monospace", fontSize: 9, cursor: fadesActive && t1Score > 0 ? 'pointer' : 'not-allowed', opacity: fadesActive && t1Score > 0 ? 0.7 : 0.2 }}>
                    −1
                  </button>
                </div>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <button onClick={function() { scorePoint('team2'); }} disabled={!fadesActive}
                    style={{ padding: '13px', background: fadesActive ? 'rgba(255,0,64,.14)' : 'rgba(var(--surf-rgb),.4)', border: '1px solid ' + (fadesActive ? 'rgba(255,0,64,.4)' : 'var(--dim)'), borderRadius: 9, color: fadesActive ? '#FF0040' : 'var(--dim)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, cursor: fadesActive ? 'pointer' : 'not-allowed', letterSpacing: 1.2, textShadow: fadesActive ? '0 0 14px rgba(255,0,64,.6)' : 'none' }}>
                    +1 OMEGA
                  </button>
                  <button onClick={function() { deductPoint('team2'); }} disabled={!fadesActive || t2Score === 0}
                    style={{ padding: '5px', background: 'transparent', border: '1px solid var(--dim)', borderRadius: 6, color: 'var(--dim)', fontFamily: "'DM Mono',monospace", fontSize: 9, cursor: fadesActive && t2Score > 0 ? 'pointer' : 'not-allowed', opacity: fadesActive && t2Score > 0 ? 0.7 : 0.2 }}>
                    −1
                  </button>
                </div>
              </div>
            )}

            {/* Round winner banner */}
            {roundWinner && !matchWinner && (
              <div style={{ background: 'linear-gradient(135deg,rgba(var(--gold-rgb),.15),rgba(128,0,32,.12))', border: '1px solid rgba(var(--gold-rgb),.45)', borderRadius: 10, padding: '12px', textAlign: 'center' }}>
                <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 16, color: 'var(--gold-ink)', letterSpacing: 2 }}>🏆 {roundWinner} WINS THE ROUND</div>
              </div>
            )}

            {/* Match controls — host only */}
            {isHost && (
              <div style={{ display: 'flex', gap: 8 }}>
                {!fadesActive ? (
                  <button onClick={startFades}
                    style={{ flex: 1, padding: '12px', background: 'linear-gradient(135deg,rgba(0,255,255,.15),rgba(255,0,64,.15))', border: '1px solid rgba(0,255,255,.4)', borderRadius: 10, color: '#00FFFF', fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, cursor: 'pointer', letterSpacing: 1.5, textShadow: '0 0 14px rgba(0,255,255,.7)' }}>
                    ⚡ INITIATE FADES
                  </button>
                ) : (
                  <>
                    <button onClick={endRound}
                      style={{ flex: 1, padding: '10px', background: 'rgba(var(--gold-rgb),.1)', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 8, color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, cursor: 'pointer', letterSpacing: 1 }}>
                      END ROUND
                    </button>
                    <button onClick={endMatch}
                      style={{ flex: 1, padding: '10px', background: 'rgba(255,26,60,.08)', border: '1px solid rgba(255,26,60,.3)', borderRadius: 8, color: '#FF6B81', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, cursor: 'pointer', letterSpacing: 1 }}>
                      END MATCH
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Team player list */}
            {(team1.length > 0 || team2.length > 0) && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: '#00FFFF', letterSpacing: 1.2, marginBottom: 6, textAlign: 'center' }}>◈ ALPHA</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {team1.slice(0, 5).map(function(g) {
                      return (
                        <div key={g.guestId || g.userId} style={{ background: 'rgba(0,255,255,.05)', border: '1px solid rgba(0,255,255,.15)', borderRadius: 7, padding: '6px 8px', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <AvatarPortrait username={g.username || 'Player'} size={22} />
                          <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 11, color: '#00FFFF', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.username || 'Player'}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: '#FF0040', letterSpacing: 1.2, marginBottom: 6, textAlign: 'center' }}>◈ OMEGA</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {team2.slice(0, 5).map(function(g) {
                      return (
                        <div key={g.guestId || g.userId} style={{ background: 'rgba(255,0,64,.05)', border: '1px solid rgba(255,0,64,.15)', borderRadius: 7, padding: '6px 8px', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <AvatarPortrait username={g.username || 'Player'} size={22} />
                          <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 11, color: '#FF0040', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.username || 'Player'}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* ── ROSTER VIEW ── */}
        {view === 'roster' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)', letterSpacing: 1, marginBottom: 2 }}>
              {isHost ? 'Tap α / ω to assign guests to teams' : 'Current team assignments'}
            </div>

            {(guests || []).length === 0 && (
              <div style={{ textAlign: 'center', padding: 28, fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--dim)' }}>No guests in room</div>
            )}

            {(guests || []).map(function(g) {
              var gid = g.guestId || g.userId;
              var inAlpha = team1.some(function(t) { return (t.guestId || t.userId) === gid; });
              var inOmega = team2.some(function(t) { return (t.guestId || t.userId) === gid; });
              var borderCol = inAlpha ? 'rgba(0,255,255,.3)' : inOmega ? 'rgba(255,0,64,.3)' : 'var(--dim)';
              var bgCol     = inAlpha ? 'rgba(0,255,255,.05)' : inOmega ? 'rgba(255,0,64,.05)' : 'rgba(var(--surf-rgb),.7)';
              return (
                <div key={gid} style={{ background: bgCol, border: '1px solid ' + borderCol, borderRadius: 9, padding: '9px 12px', display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 30, height: 30, borderRadius: 7, background: inAlpha ? 'rgba(0,255,255,.15)' : inOmega ? 'rgba(255,0,64,.15)' : 'rgba(var(--surf-rgb),.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, flexShrink: 0 }}>🎲</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, color: inAlpha ? '#00FFFF' : inOmega ? '#FF0040' : 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.username || 'Guest'}</div>
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: inAlpha ? '#00FFFF' : inOmega ? '#FF0040' : 'var(--muted)', letterSpacing: 1 }}>
                      {inAlpha ? '◈ ALPHA' : inOmega ? '◈ OMEGA' : 'UNASSIGNED'}
                    </div>
                  </div>
                  {isHost && (
                    <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                      <button onClick={function() { assignGuest(g, inAlpha ? 0 : 1); }}
                        style={{ background: inAlpha ? 'rgba(0,255,255,.25)' : 'rgba(0,255,255,.07)', border: '1px solid rgba(0,255,255,.3)', borderRadius: 5, padding: '4px 9px', color: '#00FFFF', fontFamily: "'DM Mono',monospace", fontSize: 9, cursor: 'pointer', fontWeight: 700 }}>
                        {inAlpha ? '✓α' : 'α'}
                      </button>
                      <button onClick={function() { assignGuest(g, inOmega ? 0 : 2); }}
                        style={{ background: inOmega ? 'rgba(255,0,64,.25)' : 'rgba(255,0,64,.07)', border: '1px solid rgba(255,0,64,.3)', borderRadius: 5, padding: '4px 9px', color: '#FF0040', fontFamily: "'DM Mono',monospace", fontSize: 9, cursor: 'pointer', fontWeight: 700 }}>
                        {inOmega ? '✓ω' : 'ω'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ── HISTORY VIEW ── */}
        {view === 'history' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {roundHistory.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 32, fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--dim)' }}>No rounds played yet</div>
            ) : (
              roundHistory.map(function(h, i) {
                return (
                  <div key={i} style={{ background: 'rgba(var(--surf-rgb),.7)', border: '1px solid var(--dim)', borderRadius: 9, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ background: 'rgba(var(--gold-rgb),.1)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 5, padding: '2px 7px', fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--gold)', flexShrink: 0 }}>{h.round}</div>
                    <div style={{ flex: 1, fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, color: h.winner === 'ALPHA' ? '#00FFFF' : h.winner === 'OMEGA' ? '#FF0040' : 'var(--gold)' }}>🏆 {h.winner}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, color: '#00FFFF', lineHeight: 1 }}>{h.scores.team1}</span>
                      <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--dim)' }}>—</span>
                      <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, color: '#FF0040', lineHeight: 1 }}>{h.scores.team2}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ── WAGER VIEW ── */}
        {view === 'wager' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>

            {/* Odds header */}
            <div style={{ background: 'rgba(var(--bg-rgb),.95)', border: '1px solid var(--dim)', borderRadius: 14, padding: '14px' }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.5, textAlign: 'center', marginBottom: 12 }}>LIVE WAGER ODDS</div>
              <div style={{ display: 'flex', gap: 8 }}>
                {(function() {
                  var totalW = allWagers.team1Gems + allWagers.team2Gems;
                  var t1Pct = Math.floor((allWagers.team1Gems / totalW) * 100);
                  var t2Pct = 100 - t1Pct;
                  return (
                    <>
                      <div style={{ flex: 1, background: 'rgba(0,255,255,.07)', border: '1px solid rgba(0,255,255,.25)', borderRadius: 10, padding: '12px 10px', textAlign: 'center' }}>
                        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: '#00FFFF', letterSpacing: 1.5, marginBottom: 6 }}>◈ ALPHA</div>
                        <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 28, color: '#00FFFF', lineHeight: 1, textShadow: '0 0 16px rgba(0,255,255,.5)' }}>💎 {allWagers.team1Gems}</div>
                        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: '#00FFFF', marginTop: 4, opacity: 0.8 }}>{t1Pct}% of pool</div>
                      </div>
                      <div style={{ flex: 1, background: 'rgba(255,0,64,.07)', border: '1px solid rgba(255,0,64,.25)', borderRadius: 10, padding: '12px 10px', textAlign: 'center' }}>
                        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: '#FF0040', letterSpacing: 1.5, marginBottom: 6 }}>◈ OMEGA</div>
                        <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 28, color: '#FF0040', lineHeight: 1, textShadow: '0 0 16px rgba(255,0,64,.5)' }}>💎 {allWagers.team2Gems}</div>
                        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: '#FF0040', marginTop: 4, opacity: 0.8 }}>{t2Pct}% of pool</div>
                      </div>
                    </>
                  );
                })()}
              </div>
              <div style={{ height: 5, borderRadius: 3, overflow: 'hidden', display: 'flex', marginTop: 12 }}>
                {(function() {
                  var totalW = allWagers.team1Gems + allWagers.team2Gems;
                  var t1Pct = Math.floor((allWagers.team1Gems / totalW) * 100);
                  return (
                    <>
                      <div style={{ width: t1Pct + '%', background: 'linear-gradient(90deg,rgba(0,255,255,.4),#00FFFF)', transition: 'width .6s ease' }} />
                      <div style={{ flex: 1, background: 'linear-gradient(90deg,#FF0040,rgba(255,0,64,.4))', transition: 'flex .6s ease' }} />
                    </>
                  );
                })()}
              </div>
            </div>

            {/* Win/loss result banner */}
            {wagerResult === 'won' && (
              <div style={{ background: 'rgba(var(--gold-rgb),.15)', border: '1px solid rgba(var(--gold-rgb),.5)', borderRadius: 10, padding: '14px', textAlign: 'center' }}>
                <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 22, color: 'var(--gold-ink)', letterSpacing: 6, textShadow: '0 0 20px rgba(var(--gold-rgb),.6)' }}>🏆 YOU WON!</div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--gold-ink)', marginTop: 4 }}>Gems added to your balance</div>
              </div>
            )}
            {wagerResult === 'lost' && (
              <div style={{ background: 'rgba(255,26,60,.12)', border: '1px solid rgba(255,26,60,.4)', borderRadius: 10, padding: '14px', textAlign: 'center' }}>
                <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 22, color: '#FF1A3C', letterSpacing: 6, textShadow: '0 0 20px rgba(255,26,60,.5)' }}>💀 YOU LOST</div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: '#FF6B81', marginTop: 4 }}>Better luck next time</div>
              </div>
            )}

            {/* My wager status */}
            {myWager && !wagerResult && (
              <div style={{ background: myWager.team === 'team1' ? 'rgba(0,255,255,.07)' : 'rgba(255,0,64,.07)', border: '1px solid ' + (myWager.team === 'team1' ? 'rgba(0,255,255,.3)' : 'rgba(255,0,64,.3)'), borderRadius: 10, padding: '12px', textAlign: 'center' }}>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 4 }}>YOUR ACTIVE WAGER</div>
                <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, color: myWager.team === 'team1' ? '#00FFFF' : '#FF0040', letterSpacing: 1.5 }}>
                  💎 {myWager.gems} ON {myWager.team === 'team1' ? 'ALPHA' : 'OMEGA'}
                </div>
                {(function() {
                  var totalW = allWagers.team1Gems + allWagers.team2Gems;
                  var odds = myWager.team === 'team1' ? totalW / allWagers.team1Gems : totalW / allWagers.team2Gems;
                  var payout = Math.floor(myWager.gems * odds);
                  return (
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--gold-ink)', marginTop: 6 }}>
                      Est. payout if win: 💎 {payout} gems ({odds.toFixed(2)}x)
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Gem balance & amount selector */}
            <div style={{ background: 'rgba(var(--bg-rgb),.95)', border: '1px solid var(--dim)', borderRadius: 12, padding: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2 }}>WAGER AMOUNT</div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--gold-ink)' }}>💎 {gemBalance} balance</div>
              </div>
              <div style={{ display: 'flex', gap: 5 }}>
                {[10, 25, 50, 100, 250].map(function(amt) {
                  var isSelected = wagerGems === amt;
                  var canAfford = gemBalance >= amt;
                  return (
                    <button key={amt} onClick={function() { if (!myWager) setWagerGems(amt); }}
                      disabled={!!myWager || !canAfford}
                      style={{ flex: 1, padding: '8px 0', background: isSelected ? 'rgba(var(--gold-rgb),.2)' : 'rgba(var(--surf-rgb),.7)', border: '1px solid ' + (isSelected ? 'rgba(var(--gold-rgb),.6)' : 'var(--dim)'), borderRadius: 7, color: isSelected ? 'var(--gold)' : canAfford ? 'var(--muted)' : 'var(--dim)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 13, cursor: myWager || !canAfford ? 'not-allowed' : 'pointer', opacity: canAfford ? 1 : 0.4 }}>
                      {amt}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* BACK ALPHA / BACK OMEGA buttons */}
            {(function() {
              var canWager = fadesActive && !myWager && gemBalance >= wagerGems;
              return (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    disabled={!canWager}
                    onClick={function() {
                      if (!canWager) return;
                      setMyWager({ team: 'team1', gems: wagerGems });
                      setGemBalance(function(b) { return b - wagerGems; });
                      setAllWagers(function(prev) {
                        var next = Object.assign({}, prev);
                        next.team1Gems = prev.team1Gems + wagerGems;
                        return next;
                      });
                    }}
                    style={{ flex: 1, padding: '13px 8px', background: canWager ? 'rgba(0,255,255,.14)' : 'rgba(var(--surf-rgb),.4)', border: '1px solid ' + (canWager ? 'rgba(0,255,255,.45)' : 'var(--dim)'), borderRadius: 10, color: canWager ? '#00FFFF' : 'var(--dim)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 16, cursor: canWager ? 'pointer' : 'not-allowed', letterSpacing: 1.2, textShadow: canWager ? '0 0 14px rgba(0,255,255,.5)' : 'none' }}>
                    💎 BACK ALPHA
                  </button>
                  <button
                    disabled={!canWager}
                    onClick={function() {
                      if (!canWager) return;
                      setMyWager({ team: 'team2', gems: wagerGems });
                      setGemBalance(function(b) { return b - wagerGems; });
                      setAllWagers(function(prev) {
                        var next = Object.assign({}, prev);
                        next.team2Gems = prev.team2Gems + wagerGems;
                        return next;
                      });
                    }}
                    style={{ flex: 1, padding: '13px 8px', background: canWager ? 'rgba(255,0,64,.14)' : 'rgba(var(--surf-rgb),.4)', border: '1px solid ' + (canWager ? 'rgba(255,0,64,.45)' : 'var(--dim)'), borderRadius: 10, color: canWager ? '#FF0040' : 'var(--dim)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 16, cursor: canWager ? 'pointer' : 'not-allowed', letterSpacing: 1.2, textShadow: canWager ? '0 0 14px rgba(255,0,64,.5)' : 'none' }}>
                    💎 BACK OMEGA
                  </button>
                </div>
              );
            })()}

            {/* Status hint */}
            {!fadesActive && !myWager && (
              <div style={{ textAlign: 'center', fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--dim)', padding: '6px 0' }}>
                Wagering opens when a match is live
              </div>
            )}

          </div>
        )}

      </div>
    </div>
  );
}
