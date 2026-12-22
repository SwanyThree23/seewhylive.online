import React, { useState, useEffect, useRef } from 'react';
import AvatarPortrait from './AvatarPortrait.jsx';

var SEASON = 2026;
var WEEK   = 8;

var RANKINGS = [];

var REGION_COLORS = {
  West:      'var(--gold)',
  Southwest: '#12897C',
  Southeast: 'var(--gold)',
  Northeast: 'var(--gold)',
  Midwest:   'var(--gold)',
};

var MEDALS = { 1: '🥇', 2: '🥈', 3: '🥉' };
var REGIONS = ['All', 'West', 'Southwest', 'Southeast', 'Northeast', 'Midwest'];
var VIEWS = ['RANKINGS', 'SCHEDULE', 'STATS'];

var SCHEDULE = [];

function getEmojiForAbbr(abbr, rankingsList) {
  var i;
  for (i = 0; i < rankingsList.length; i++) {
    if (rankingsList[i].state_abbr === abbr) {
      return rankingsList[i].state_emoji;
    }
  }
  return '';
}

export default function StateRankingsTab({ isLive, addToast }) {
  var [region,     setRegion]     = useState('All');
  var [expanded,   setExpanded]   = useState(null);
  var [view,       setView]       = useState('RANKINGS');
  var [myState,    setMyState]    = useState(function() {
    try { return localStorage.getItem('sw_my_state') || null; } catch(e) { return null; }
  });
  var [shareCopied, setShareCopied] = useState(false);
  var [reminders,   setReminders]   = useState(function() {
    try { return JSON.parse(localStorage.getItem('sw_match_reminders') || '{}'); } catch(e) { return {}; }
  });

  var toggleReminder = function(match) {
    var key = match.home + '_' + match.away + '_' + match.date.replace(/\s+/g, '');
    setReminders(function(prev) {
      var next = Object.assign({}, prev);
      if (next[key]) {
        delete next[key];
        try { localStorage.setItem('sw_match_reminders', JSON.stringify(next)); } catch(_) {}
        if (addToast) addToast('🕕 Reminder removed', 'info');
      } else {
        next[key] = true;
        try { localStorage.setItem('sw_match_reminders', JSON.stringify(next)); } catch(_) {}
        if (addToast) addToast('🔔 Reminder set for ' + match.home + ' vs ' + match.away + ' \xB7 ' + match.date, 'success');
      }
      return next;
    });
  };

  useEffect(function() {
    try { if (myState) { localStorage.setItem('sw_my_state', myState); } else { localStorage.removeItem('sw_my_state'); } } catch(e) {}
  }, [myState]);

  var shareRankings = function() {
    var lines = ['🏅 STATE RANKINGS — Week ' + WEEK + ' Season ' + SEASON];
    for (var i = 0; i < rankings.length && i < 8; i++) {
      var r = rankings[i];
      var wins = WEEK - r.losses;
      lines.push('#' + r.rank + ' ' + r.state_emoji + ' ' + r.state_name + ' · ' + r.points + ' pts · ' + wins + '-' + r.losses);
    }
    lines.push('via seewhylive.online');
    var text = lines.join('\n');
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(function() {
        setShareCopied(true);
        setTimeout(function() { setShareCopied(false); }, 2000);
      }).catch(function() {});
    }
    if (addToast) addToast('Rankings copied to clipboard!', 'success');
  }

  var [rankings, setRankings] = useState(RANKINGS.map(function(r) {
    return {
      rank:       r.rank,
      rank_prev:  r.rank_prev,
      change:     r.change,
      state_name: r.state_name,
      state_abbr: r.state_abbr,
      state_emoji: r.state_emoji,
      region:     r.region,
      points:     r.points,
      losses:     r.losses,
      streak:     r.streak,
      tiles_diff: r.tiles_diff,
    };
  }));

  useEffect(function() {
    fetch('/api/state-rankings')
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (!d || !Array.isArray(d.rankings) || d.rankings.length === 0) return;
        var mapped = d.rankings.map(function(r) {
          return {
            rank:        r.rank_num,
            rank_prev:   r.rank_prev,
            change:      r.change_val,
            state_name:  r.state_name,
            state_abbr:  r.state_abbr,
            state_emoji: r.state_emoji,
            region:      r.region,
            points:      r.points,
            losses:      r.losses,
            streak:      r.streak,
            tiles_diff:  r.tiles_diff,
          };
        });
        setRankings(mapped);
      })
      .catch(function() {});
  }, []);


  // --- RANKINGS view helpers ---
  var visible = rankings.filter(function(r) {
    return region === 'All' || r.region === region;
  });

  // --- STATS view helpers ---
  var totalMatches = WEEK * 4;
  var pointsSum = 0;
  var j;
  for (j = 0; j < rankings.length; j++) {
    pointsSum = pointsSum + rankings[j].points;
  }
  var avgPoints    = rankings.length > 0 ? Math.floor(pointsSum / rankings.length) : 0;
  var pointsLeader = rankings.length > 0 ? rankings[0].state_name : '—';
  var maxPts       = rankings.length > 0 ? rankings[0].points : 1;
  var i;
  for (i = 1; i < rankings.length; i++) {
    if (rankings[i].points > maxPts) { maxPts = rankings[i].points; }
  }

  return (
    <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: 430 }}>

      {/* Tab switcher — appears at very top */}
      <div style={{ display: 'flex', gap: 4, background: 'rgba(var(--surf-rgb),.9)', border: '1px solid var(--dim)', borderRadius: 10, padding: 4 }}>
        {VIEWS.map(function(v) {
          var active = view === v;
          return (
            <button
              key={v}
              onClick={function() { setView(v); }}
              style={{
                flex: 1,
                background:   active ? 'rgba(var(--gold-rgb),.18)' : 'transparent',
                border:       active ? '1px solid rgba(var(--gold-rgb),.45)' : '1px solid transparent',
                borderRadius: 7,
                padding:      '6px 4px',
                color:        active ? 'var(--gold)' : 'var(--muted)',
                fontFamily:   "'Barlow Condensed',sans-serif",
                fontWeight:   700,
                fontSize:     11,
                letterSpacing: 1.5,
                cursor:       'pointer',
              }}
            >
              {v}
            </button>
          );
        })}
      </div>

      {/* ===== RANKINGS VIEW ===== */}
      {view === 'RANKINGS' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>

          {/* Header */}
          <div style={{ background: 'linear-gradient(135deg,rgba(var(--gold-rgb),.12),rgba(128,0,32,.1))', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 10, padding: '12px 14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
              <div>
                <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 16, color: 'var(--gold-ink)', letterSpacing: 1.5 }}>🏅 STATE RANKINGS</div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', marginTop: 2 }}>Season {SEASON} · Week {WEEK} · National Domino Federation</div>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                <button onClick={shareRankings} style={{ background: shareCopied ? 'rgba(var(--gold-rgb),.18)' : 'rgba(var(--gold-rgb),.1)', border: '1px solid ' + (shareCopied ? 'rgba(var(--gold-rgb),.4)' : 'rgba(var(--gold-rgb),.3)'), borderRadius: 6, padding: '4px 10px', color: shareCopied ? 'var(--gold)' : 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, cursor: 'pointer', letterSpacing: 1 }}>
                  {shareCopied ? '✓ COPIED' : '📤 SHARE'}
                </button>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 22, color: 'var(--gold-ink)', lineHeight: 1 }}>{rankings.length}</div>
                  <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)' }}>STATES RANKED</div>
                </div>
              </div>
            </div>

            {/* Top-3 portrait podium */}
            {rankings.length > 0 && (
              <div>
                {/* #1 Hero Card */}
                <div style={{
                  background: 'linear-gradient(160deg,rgba(var(--gold-rgb),.18),rgba(var(--bg-rgb),.97))',
                  border: '2px solid rgba(var(--gold-rgb),.55)',
                  borderRadius: 12,
                  padding: '16px 14px',
                  textAlign: 'center',
                  marginBottom: 8,
                  position: 'relative',
                  overflow: 'hidden',
                }}>
                  <div style={{ position: 'absolute', top: -40, left: '50%', transform: 'translateX(-50%)', width: 180, height: 180, background: 'radial-gradient(circle,rgba(var(--gold-rgb),.2),transparent 65%)', pointerEvents: 'none' }} />
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--gold-ink)', letterSpacing: 1.5, marginBottom: 10 }}>🥇 NATIONAL LEADER</div>
                  <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}>
                    <AvatarPortrait username={rankings[0].state_name} size={72} rank={1} />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 4 }}>
                    <span style={{ fontSize: 22 }}>{rankings[0].state_emoji}</span>
                    <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 24, color: 'var(--text)', letterSpacing: 1.2 }}>{rankings[0].state_name}</div>
                  </div>
                  <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 36, color: 'var(--gold-ink)', lineHeight: 1, textShadow: '0 0 20px rgba(var(--gold-rgb),.5)' }}>{rankings[0].points}</div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', marginTop: 2 }}>POINTS · {WEEK - rankings[0].losses}W-{rankings[0].losses}L · {rankings[0].streak > 0 ? (rankings[0].streak + '-STREAK') : 'NO STREAK'}</div>
                </div>
                {/* #2 and #3 side by side */}
                {rankings.length >= 3 && (
                  <div style={{ display: 'flex', gap: 8, marginBottom: 0 }}>
                    {rankings.slice(1, 3).map(function(r) {
                      return (
                        <div key={r.rank} style={{
                          flex: 1,
                          background: 'rgba(var(--surf-rgb),.8)',
                          border: '1px solid rgba(var(--gold-rgb),.2)',
                          borderRadius: 10,
                          padding: '12px 8px',
                          textAlign: 'center',
                        }}>
                          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 8 }}>{MEDALS[r.rank]} #{r.rank}</div>
                          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}>
                            <AvatarPortrait username={r.state_name} size={52} rank={r.rank} />
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, marginBottom: 2 }}>
                            <span style={{ fontSize: 14 }}>{r.state_emoji}</span>
                            <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 16, color: 'var(--text)', letterSpacing: 1 }}>{r.state_abbr}</span>
                          </div>
                          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 24, color: 'var(--gold-ink)', lineHeight: 1 }}>{r.points}</div>
                          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6, color: 'var(--muted)', marginTop: 2 }}>{WEEK - r.losses}W-{r.losses}L</div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Region filter */}
          <div style={{ display: 'flex', gap: 4, overflowX: 'auto', paddingBottom: 2 }}>
            {REGIONS.map(function(reg) {
              var active = region === reg;
              var color  = reg === 'All' ? 'var(--gold)' : (REGION_COLORS[reg] || 'var(--muted)');
              return (
                <button key={reg} onClick={function() { setRegion(reg); }}
                  style={{ background: active ? 'color-mix(in srgb,' + color + ' 13%,transparent)' : 'rgba(var(--surf-rgb),.7)', border: '1px solid ' + (active ? 'color-mix(in srgb,' + color + ' 40%,transparent)' : 'var(--dim)'), borderRadius: 999, padding: '3px 10px', color: active ? color : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, cursor: 'pointer', flexShrink: 0, letterSpacing: 1 }}>
                  {reg.toUpperCase()}
                </button>
              );
            })}
          </div>

          {/* Column headers */}
          <div style={{ display: 'grid', gridTemplateColumns: '28px 36px 1fr 48px 44px 36px 32px', gap: 4, padding: '0 8px' }}>
            {['#', 'CHG', 'STATE', 'PTS', 'W-L', 'TILES', 'STK'].map(function(h, i) {
              return (
                <div key={h} style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', textAlign: i >= 3 ? 'center' : 'left' }}>{h}</div>
              );
            })}
          </div>

          {/* Rows */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {rankings.length === 0 && (
              <div style={{ textAlign: 'center', color: 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 14, padding: '32px 0' }}>
                No states ranked yet — standings will appear once the season begins.
              </div>
            )}
            {visible.map(function(r) {
              var rc    = REGION_COLORS[r.region] || 'var(--muted)';
              var wins  = WEEK - r.losses;
              var isTop = r.rank <= 3;
              var isExp = expanded === r.rank;
              var isMine = myState === r.state_abbr;

              return (
                <div key={r.state_abbr}>
                  <div
                    onClick={function() { setExpanded(isExp ? null : r.rank); }}
                    style={{ display: 'grid', gridTemplateColumns: '28px 36px 1fr 48px 44px 36px 32px', gap: 4, alignItems: 'center', background: isMine ? 'rgba(var(--gold-rgb),.07)' : isTop ? 'rgba(var(--gold-rgb),.07)' : 'rgba(var(--surf-rgb),.7)', border: '1px solid ' + (isMine ? 'rgba(var(--gold-rgb),.35)' : isTop ? 'rgba(var(--gold-rgb),.25)' : 'var(--dim)'), borderRadius: isExp ? '8px 8px 0 0' : 8, padding: '8px', cursor: 'pointer' }}>

                    {/* Rank */}
                    <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: isTop ? 16 : 13, color: isTop ? 'var(--gold)' : 'var(--muted)', textAlign: 'center', lineHeight: 1 }}>
                      {MEDALS[r.rank] || r.rank}
                    </div>

                    {/* Change */}
                    <div style={{ textAlign: 'center' }}>
                      {r.change > 0 && <span style={{ color: 'var(--gold-ink)', fontFamily: "'DM Mono',monospace", fontSize: 9, fontWeight: 700 }}>▲{r.change}</span>}
                      {r.change < 0 && <span style={{ color: '#FF1A3C', fontFamily: "'DM Mono',monospace", fontSize: 9, fontWeight: 700 }}>▼{Math.abs(r.change)}</span>}
                      {r.change === 0 && <span style={{ color: 'var(--muted)', fontFamily: "'DM Mono',monospace", fontSize: 9 }}>—</span>}
                    </div>

                    {/* State */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                      <span style={{ fontSize: 18, flexShrink: 0 }}>{r.state_emoji}</span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.state_name}</div>
                        <div style={{ background: 'color-mix(in srgb,' + rc + ' 9%,transparent)', border: '1px solid ' + 'color-mix(in srgb,' + rc + ' 20%,transparent)', borderRadius: 999, display: 'inline-block', padding: '0 5px', fontFamily: "'DM Mono',monospace", fontSize: 6.5, color: rc }}>{r.region}</div>
                      </div>
                    </div>

                    {/* Points */}
                    <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 15, color: isTop ? 'var(--gold)' : 'var(--text)', textAlign: 'center' }}>{r.points}</div>

                    {/* W-L */}
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, textAlign: 'center' }}>
                      <span style={{ color: 'var(--gold-ink)' }}>{wins}</span>
                      <span style={{ color: 'var(--muted)' }}>-</span>
                      <span style={{ color: r.losses > 0 ? '#FF6B81' : 'var(--muted)' }}>{r.losses}</span>
                    </div>

                    {/* Tiles diff */}
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: r.tiles_diff > 0 ? 'var(--gold)' : r.tiles_diff < 0 ? '#FF1A3C' : 'var(--muted)', textAlign: 'center', fontWeight: 700 }}>
                      {r.tiles_diff > 0 ? '+' : ''}{r.tiles_diff}
                    </div>

                    {/* Streak */}
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: r.streak > 0 ? 'var(--gold)' : 'var(--muted)', textAlign: 'center', fontWeight: r.streak > 0 ? 700 : 400 }}>
                      {r.streak > 0 ? 'W' + r.streak : '—'}
                    </div>
                  </div>

                  {/* Expanded detail */}
                  {isExp && (
                    <div style={{ background: 'rgba(var(--bg-rgb),.95)', border: '1px solid rgba(var(--gold-rgb),.2)', borderTop: 'none', borderRadius: '0 0 8px 8px', padding: '10px 14px' }}>
                      <div style={{ display: 'flex', gap: 20, marginBottom: 10 }}>
                        <div>
                          <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 2 }}>PREV RANK</div>
                          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, color: 'var(--text)' }}>#{r.rank_prev}</div>
                        </div>
                        <div>
                          <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 2 }}>WIN RATE</div>
                          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, color: 'var(--gold-ink)' }}>{Math.floor(wins / WEEK * 100)}%</div>
                        </div>
                        <div>
                          <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 2 }}>SEASON</div>
                          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, color: 'var(--text)' }}>{SEASON}</div>
                        </div>
                        <div>
                          <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 2 }}>WEEK</div>
                          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, color: 'var(--text)' }}>{WEEK}</div>
                        </div>
                      </div>
                      <button
                        onClick={function() { setMyState(isMine ? null : r.state_abbr); }}
                        style={{ background: isMine ? 'rgba(var(--gold-rgb),.15)' : 'rgba(var(--ink-rgb),.04)', border: '1px solid ' + (isMine ? 'rgba(var(--gold-rgb),.4)' : 'var(--dim)'), borderRadius: 6, padding: '4px 12px', color: isMine ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer', letterSpacing: 1 }}>
                        {isMine ? '✓ MY STATE' : '📍 SET AS MY STATE'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Legend */}
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', padding: '4px 2px', borderTop: '1px solid var(--dim)', paddingTop: 8 }}>
            {[['▲ moved up','var(--gold)'],['▼ moved down','#FF1A3C'],['— no change','var(--muted)'],['TILES = tile differential','var(--gold)'],['STK = win streak','var(--gold)']].map(function(item) {
              return <span key={item[0]} style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: item[1] }}>{item[0]}</span>;
            })}
          </div>

        </div>
      )}

      {/* ===== SCHEDULE VIEW ===== */}
      {view === 'SCHEDULE' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>

          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 15, color: 'var(--gold-ink)', letterSpacing: 1.5, paddingLeft: 2 }}>📅 UPCOMING MATCHUPS</div>

          {SCHEDULE.length === 0 && (
            <div style={{ textAlign: 'center', color: 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 14, padding: '32px 0' }}>
              No matches scheduled yet — check back when the season kicks off.
            </div>
          )}
          {SCHEDULE.map(function(match, idx) {
            var homeEmoji = getEmojiForAbbr(match.home, rankings);
            var awayEmoji = getEmojiForAbbr(match.away, rankings);
            return (
              <div
                key={idx}
                style={{ background: 'rgba(var(--surf-rgb),.85)', border: '1px solid var(--dim)', borderRadius: 10, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}
              >
                {/* Teams */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 22 }}>{homeEmoji}</span>
                    <div>
                      <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 16, color: 'var(--text)' }}>{match.home}</div>
                      <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)' }}>HOME</div>
                    </div>
                  </div>

                  <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, color: 'var(--gold-ink)', letterSpacing: 1.2 }}>VS</div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexDirection: 'row-reverse' }}>
                    <span style={{ fontSize: 22 }}>{awayEmoji}</span>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 16, color: 'var(--text)' }}>{match.away}</div>
                      <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)' }}>AWAY</div>
                    </div>
                  </div>
                </div>

                {/* Date / time / venue */}
                <div style={{ borderTop: '1px solid var(--dim)', paddingTop: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                  <div>
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--gold-ink)', fontWeight: 700 }}>{match.date} · {match.time}</div>
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)', marginTop: 2 }}>{match.venue}</div>
                  </div>
                  <button
                    onClick={function() { toggleReminder(match); }}
                    style={{ background: (function() { var k = match.home + '_' + match.away + '_' + match.date.replace(/\s+/g, ''); return reminders[k] ? 'rgba(var(--gold-rgb),.22)' : 'rgba(var(--gold-rgb),.12)'; })(), border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 6, padding: '5px 10px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, letterSpacing: 1, cursor: 'pointer', flexShrink: 0 }}
                  >
                    {(function() { var k = match.home + '_' + match.away + '_' + match.date.replace(/\s+/g, ''); return reminders[k] ? '✓ REMINDER SET' : '🔔 SET REMINDER'; })()}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ===== STATS VIEW ===== */}
      {view === 'STATS' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 15, color: 'var(--gold-ink)', letterSpacing: 1.5, paddingLeft: 2 }}>📊 SEASON STATS</div>

          {/* Summary grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>

            <div style={{ background: 'rgba(var(--surf-rgb),.85)', border: '1px solid var(--dim)', borderRadius: 9, padding: '10px 12px' }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 3 }}>TOTAL STATES</div>
              <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 28, color: 'var(--gold-ink)', lineHeight: 1 }}>8</div>
            </div>

            <div style={{ background: 'rgba(var(--surf-rgb),.85)', border: '1px solid var(--dim)', borderRadius: 9, padding: '10px 12px' }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 3 }}>MATCHES PLAYED</div>
              <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 28, color: 'var(--text)', lineHeight: 1 }}>{totalMatches}</div>
            </div>

            <div style={{ background: 'rgba(var(--surf-rgb),.85)', border: '1px solid var(--dim)', borderRadius: 9, padding: '10px 12px' }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 3 }}>AVG POINTS</div>
              <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 28, color: 'var(--gold-ink)', lineHeight: 1 }}>{avgPoints}</div>
            </div>

            <div style={{ background: 'rgba(var(--surf-rgb),.85)', border: '1px solid var(--dim)', borderRadius: 9, padding: '10px 12px' }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 3 }}>POINTS LEADER</div>
              <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 16, color: 'var(--gold-ink)', lineHeight: 1.1, marginTop: 2 }}>{pointsLeader}</div>
            </div>

          </div>

          {/* Mini bar chart */}
          <div style={{ background: 'rgba(var(--surf-rgb),.85)', border: '1px solid var(--dim)', borderRadius: 10, padding: '12px 14px' }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 12, letterSpacing: 1 }}>POINTS BY STATE</div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 80 }}>
              {rankings.map(function(r) {
                var barHeight = Math.floor((r.points / maxPts) * 72);
                var barColor  = REGION_COLORS[r.region] || 'var(--muted)';
                return (
                  <div key={r.state_abbr} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                    <div style={{ width: '100%', height: barHeight, background: 'color-mix(in srgb,' + barColor + ' 80%,transparent)', borderRadius: '3px 3px 0 0', minHeight: 4 }}></div>
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6.5, color: barColor, fontWeight: 700, textAlign: 'center' }}>{r.state_abbr}</div>
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6, color: 'var(--muted)', textAlign: 'center' }}>{r.points}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Region color legend */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '0 2px' }}>
            {Object.keys(REGION_COLORS).map(function(reg) {
              return (
                <div key={reg} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <div style={{ width: 8, height: 8, borderRadius: 2, background: REGION_COLORS[reg] }}></div>
                  <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)' }}>{reg}</span>
                </div>
              );
            })}
          </div>

        </div>
      )}

    </div>
  );
}
