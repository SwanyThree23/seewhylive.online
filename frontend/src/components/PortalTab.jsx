import React, { useState, useEffect, useRef } from 'react';
import AvatarPortrait from './AvatarPortrait.jsx';

var GOLD_H  = 'var(--gold-hi)';
var BURG    = '#800020';
var BURG_H  = '#C01838';
var TEAL_H  = 'var(--gold)';
var MUTED   = 'var(--muted)';
var TEXT    = 'var(--text)';
var BG1     = 'var(--bg)';
var FAINT   = 'var(--surf)';
var BORDER  = 'rgba(var(--ink-rgb),.07)';
var GLASS   = 'rgba(var(--bg-rgb),.75)';
var fD      = "'Bebas Neue',sans-serif";
var fU      = "'Barlow Condensed',sans-serif";
var fM      = "'DM Mono',monospace";

function fmtN(n) {
  return n >= 1000 ? (n / 1000).toFixed(1) + 'k' : '' + n;
}

var PORTAL_CHANNELS = [
  {
    id: 'pc1',
    name: 'AIverse Podcast',
    avatar: '🎙',
    color: '#800020',
    tag: 'TECH · CULTURE',
    live: false,
    viewers: 0,
    host: 'SeeWhy LIVE',
    latestEp: 'Ep.48 — AI in the Creator Economy',
    schedule: 'Sundays 7PM ET',
    desc: 'Where AI meets culture.'
  },
  {
    id: 'pc2',
    name: 'Memoirs of a Shy Girl',
    avatar: '💜',
    color: '#FF2D78',
    tag: 'TALK · EMPOWERMENT',
    live: false,
    viewers: 0,
    host: 'Joyce Moore',
    latestEp: 'Season 3 Ep.12 — Finding Your Voice',
    schedule: 'Tuesdays 6PM ET',
    desc: 'Authentic storytelling, empowerment, and community.'
  },
  {
    id: 'pc3',
    name: 'Domino Entertainment',
    avatar: '🎲',
    color: '#C01838',
    tag: 'GAMING · SPORTS',
    live: false,
    viewers: 0,
    host: 'SeeWhy LIVE',
    latestEp: 'Washington Classic Rd.2',
    schedule: 'Weekends LIVE',
    desc: 'Official Domino Entertainment channel.'
  },
  {
    id: 'pc4',
    name: 'DrMuk Hip Hop Biochemistry',
    avatar: '🔬',
    color: '#F59E0B',
    tag: 'STEM · HIP HOP',
    live: false,
    viewers: 0,
    host: 'Dr. Muk',
    latestEp: 'Ep.22 — DNA Replication in 16 Bars',
    schedule: 'Wednesdays 8PM ET',
    desc: 'STEM × Hip Hop.'
  },
  {
    id: 'pc5',
    name: 'Washington Classic VOD',
    avatar: '🏆',
    color: '#FFD700',
    tag: 'TOURNAMENT · VOD',
    live: false,
    viewers: 0,
    host: 'Cali Bones × Domino Entertainment',
    latestEp: 'Full Replay: Round 1 — All Matches',
    schedule: 'On demand',
    desc: 'Full replays of the Washington Classic Domino Tournament.'
  }
];

export default function PortalTab({ addToast, isLive, socket, roomId }) {
  var [active, setActive] = useState(null);
  var [layout, setLayout] = useState('grid');
  var [channels, setChannels] = useState(PORTAL_CHANNELS.map(function(ch) { return Object.assign({}, ch); }));

  useEffect(function() {
    var mounted = true;
    var doFetch = function() {
      fetch('/api/discover/live')
        .then(function(r) { return r.json(); })
        .then(function(d) {
          if (!mounted || !d || !Array.isArray(d.streams)) return;
          setChannels(function(prev) {
            return prev.map(function(ch) {
              var match = d.streams.find(function(s) {
                return s.creatorUsername && ch.host && ch.host.toLowerCase().indexOf(s.creatorUsername.toLowerCase()) !== -1;
              });
              if (!match) {
                // Not live right now (or the show ended): back to the channel's own card.
                var base = PORTAL_CHANNELS.find(function(c) { return c.id === ch.id; }) || ch;
                return ch.live ? Object.assign({}, ch, { live: false, viewers: 0, latestEp: base.latestEp, roomId: null }) : ch;
              }
              if (match) {
                return Object.assign({}, ch, { live: true, viewers: match.viewerCount || 0, latestEp: match.title || ch.latestEp, roomId: match.id || match.roomId || null, hostUserId: match.hostUserId || null, hostUsername: match.creatorUsername || null });
              }
            });
          });
        })
        .catch(function() {});
    };
    doFetch();
    var id = setInterval(doFetch, 30000);
    return function() { mounted = false; clearInterval(id); };
  }, []);

  // The open channel follows the list, so its LIVE badge and viewers stay current.
  useEffect(function() {
    if (!active) return;
    var cur = channels.find(function(ch) { return ch.id === active.id; });
    if (cur && (cur.live !== active.live || cur.viewers !== active.viewers || cur.latestEp !== active.latestEp)) setActive(cur);
  }, [channels]);

  var openChannel = function(ch) {
    setActive(ch);
    addToast(ch.avatar + ' Opening ' + ch.name + ' portal...', 'info');
  }

  var handleFeature = function() {
    if (socket && roomId) {
      socket.emit('portal-share', { roomId: roomId, channelName: active.name });
    }
    addToast('📺 Featuring ' + active.name + ' in your stream chat!', 'success');
  }

  var handleFollow = function() {
    var tok = '';
    try { tok = localStorage.getItem('sw_token') || ''; } catch(e) {}
    if (active.hostUserId && tok) {
      // Say so at once; take it back if the server refuses.
      addToast(active.avatar + ' Following @' + (active.hostUsername || active.host) + '!', 'success');
      if (socket && active.hostUsername) {
        socket.emit('follow-creator', { username: active.hostUsername });
      }
      var who = active.hostUsername || active.host;
      fetch('/api/follows/' + encodeURIComponent(active.hostUserId), {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + tok }
      }).then(function(r) {
        if (!r.ok) addToast('Could not follow @' + who + ' — try again', 'error');
      }, function() { addToast('Could not follow @' + who + ' — check your connection', 'error'); });
    } else {
      addToast(active.avatar + ' Following ' + active.name + '!', 'success');
    }
  }

  var handleShare = function() {
    if (socket && roomId) {
      socket.emit('portal-share', { roomId: roomId, channelName: active.name });
    }
    addToast('📤 Shared ' + active.name + ' to chat!', 'info');
  }

  if (active) {
    var others = channels.filter(function(ch) { return ch.id !== active.id; }).slice(0, 3);
    var activeViewers = (channels.find(function(ch) { return ch.id === active.id; }) || active).viewers;

    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflowY: 'auto', background: BG1 }}>

        {/* Header bar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderBottom: '1px solid ' + BORDER, background: GLASS, flexShrink: 0 }}>
          <button
            onClick={function() { setActive(null); }}
            style={{ background: 'rgba(var(--ink-rgb),.06)', border: '1px solid ' + BORDER, borderRadius: 7, padding: '6px 12px', color: TEXT, fontFamily: fU, fontWeight: 700, fontSize: 12, cursor: 'pointer', letterSpacing: 1 }}>
            ← BACK
          </button>
          <div style={{ flex: 1, fontFamily: fD, fontSize: 18, color: TEXT, letterSpacing: 1.2 }}>{active.avatar} {active.name}</div>
          <button
            onClick={handleFeature}
            style={{ background: 'linear-gradient(135deg,' + BURG + ',' + BURG_H + ')', border: 'none', borderRadius: 8, padding: '7px 18px', color: GOLD_H, fontFamily: fU, fontWeight: 700, fontSize: 13, cursor: 'pointer', letterSpacing: 1 }}>
            📺 FEATURE
          </button>
        </div>

        {/* Simulated embed area */}
        <div style={{ height: 200, background: 'radial-gradient(ellipse at center, ' + 'color-mix(in srgb,' + active.color + ' 13%,transparent) 0%, var(--bg) 70%)', border: '1px solid ' + 'color-mix(in srgb,' + active.color + ' 27%,transparent)', margin: '14px 14px 0 14px', borderRadius: 12, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, position: 'relative', flexShrink: 0 }}>
          <AvatarPortrait username={active.name} size={64} isLive={active.live} />
          <div style={{ fontFamily: fD, fontSize: 15, color: TEXT, letterSpacing: 1.2, textAlign: 'center', padding: '0 20px' }}>{active.latestEp}</div>
          {active.live && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(192,24,56,.18)', border: '1px solid rgba(192,24,56,.5)', borderRadius: 999, padding: '4px 12px' }}>
              <div style={{ width: 7, height: 7, borderRadius: '50%', background: BURG_H, boxShadow: '0 0 8px ' + BURG_H }} />
              <span style={{ fontFamily: fU, fontWeight: 700, fontSize: 11, color: '#FF6680', letterSpacing: 1.2 }}>LIVE · {fmtN(activeViewers)} viewers</span>
            </div>
          )}
          <div style={{ position: 'absolute', inset: 0, borderRadius: 12, background: 'repeating-linear-gradient(0deg,rgba(0,0,0,.04) 0px,rgba(0,0,0,.04) 1px,transparent 1px,transparent 4px)', pointerEvents: 'none' }} />
        </div>

        {/* Channel info card */}
        <div style={{ margin: '12px 14px 0 14px', background: FAINT, border: '1px solid ' + BORDER, borderRadius: 10, padding: '14px 16px' }}>
          <div style={{ fontFamily: fM, fontSize: 11, color: MUTED, marginBottom: 6 }}>{active.desc}</div>
          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', marginTop: 8 }}>
            <div>
              <div style={{ fontFamily: fM, fontSize: 8, color: MUTED, letterSpacing: 1, marginBottom: 4 }}>HOST</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <AvatarPortrait username={active.host} size={24} />
                <div style={{ fontFamily: fU, fontWeight: 700, fontSize: 12, color: TEXT }}>{active.host}</div>
              </div>
            </div>
            <div>
              <div style={{ fontFamily: fM, fontSize: 8, color: MUTED, letterSpacing: 1, marginBottom: 2 }}>SCHEDULE</div>
              <div style={{ fontFamily: fU, fontWeight: 700, fontSize: 12, color: 'var(--gold-ink)' }}>{active.schedule}</div>
            </div>
          </div>
        </div>

        {/* Action buttons */}
        <div style={{ display: 'flex', gap: 10, margin: '12px 14px 0 14px' }}>
          <button
            onClick={handleFollow}
            style={{ flex: 1, background: 'linear-gradient(135deg,' + 'color-mix(in srgb,' + active.color + ' 80%,transparent),' + 'color-mix(in srgb,' + active.color + ' 53%,transparent))', border: '1px solid ' + 'color-mix(in srgb,' + active.color + ' 40%,transparent)', borderRadius: 9, padding: '11px 0', color: '#fff', fontFamily: fU, fontWeight: 700, fontSize: 14, cursor: 'pointer', letterSpacing: 1 }}>
            ❤️ FOLLOW
          </button>
          <button
            onClick={handleShare}
            style={{ flex: 1, background: 'rgba(var(--ink-rgb),.05)', border: '1px solid ' + BORDER, borderRadius: 9, padding: '11px 0', color: TEXT, fontFamily: fU, fontWeight: 700, fontSize: 14, cursor: 'pointer', letterSpacing: 1 }}>
            📤 SHARE TO CHAT
          </button>
        </div>
        {active.live && active.roomId && (
          <div style={{ margin: '8px 14px 0 14px' }}>
            <button
              onClick={function() { window.location.href = window.location.origin + '?room=' + encodeURIComponent(active.roomId); }}
              style={{ width: '100%', background: 'linear-gradient(135deg,rgba(192,24,56,.3),rgba(192,24,56,.15))', border: '1px solid rgba(192,24,56,.55)', borderRadius: 9, padding: '11px 0', color: '#FF6680', fontFamily: fU, fontWeight: 700, fontSize: 14, cursor: 'pointer', letterSpacing: 1.2, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#C01838', display: 'inline-block', flexShrink: 0 }} />
              JOIN LIVE
            </button>
          </div>
        )}

        {/* Other channels */}
        <div style={{ margin: '18px 14px 0 14px', flexShrink: 0 }}>
          <div style={{ fontFamily: fD, fontSize: 13, color: MUTED, letterSpacing: 1.5, marginBottom: 10 }}>MORE PARTNER CHANNELS</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {others.map(function(ch) {
              return (
                <div
                  key={ch.id}
                  onClick={function() { openChannel(ch); }}
                  style={{ display: 'flex', alignItems: 'center', gap: 12, background: FAINT, border: '1px solid ' + BORDER, borderRadius: 9, padding: '10px 14px', cursor: 'pointer' }}>
                  <AvatarPortrait username={ch.name} size={36} isLive={ch.live} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontFamily: fU, fontWeight: 700, fontSize: 13, color: TEXT, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{ch.name}</div>
                    <div style={{ fontFamily: fM, fontSize: 8, color: MUTED }}>{ch.tag}</div>
                  </div>
                  {ch.live && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(192,24,56,.18)', border: '1px solid rgba(192,24,56,.4)', borderRadius: 999, padding: '3px 8px', flexShrink: 0 }}>
                      <div style={{ width: 5, height: 5, borderRadius: '50%', background: BURG_H }} />
                      <span style={{ fontFamily: fU, fontWeight: 700, fontSize: 9, color: '#FF6680', letterSpacing: 1 }}>LIVE</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div style={{ height: 20 }} />
      </div>
    );
  }

  /* ── Grid / List view ── */
  var totalLive = channels.filter(function(ch) { return ch.live; }).reduce(function(sum, ch) { return sum + ch.viewers; }, 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: BG1, overflow: 'hidden' }}>

      {/* Top bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', borderBottom: '1px solid ' + BORDER, flexShrink: 0 }}>
        <div>
          <div style={{ fontFamily: fD, fontSize: 20, color: TEXT, letterSpacing: 1.5 }}>PARTNER PORTAL</div>
          <div style={{ fontFamily: fM, fontSize: 9, color: MUTED, marginTop: 1 }}>Embed & feature Techmunity partner channels</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div style={{ background: 'rgba(192,24,56,.15)', border: '1px solid rgba(192,24,56,.4)', borderRadius: 999, padding: '4px 10px', fontFamily: fU, fontWeight: 700, fontSize: 10, color: '#FF6680' }}>
            {'👁 ' + totalLive + ' live'}
          </div>
          <button
            onClick={function() { setLayout('grid'); }}
            style={{ background: layout === 'grid' ? 'rgba(232,196,106,.12)' : 'rgba(var(--ink-rgb),.04)', border: '1px solid ' + (layout === 'grid' ? 'rgba(232,196,106,.4)' : BORDER), borderRadius: 7, padding: '6px 12px', color: layout === 'grid' ? GOLD_H : MUTED, fontFamily: fU, fontWeight: 700, fontSize: 11, cursor: 'pointer', letterSpacing: 1 }}>
            ⊞ GRID
          </button>
          <button
            onClick={function() { setLayout('list'); }}
            style={{ background: layout === 'list' ? 'rgba(232,196,106,.12)' : 'rgba(var(--ink-rgb),.04)', border: '1px solid ' + (layout === 'list' ? 'rgba(232,196,106,.4)' : BORDER), borderRadius: 7, padding: '6px 12px', color: layout === 'list' ? GOLD_H : MUTED, fontFamily: fU, fontWeight: 700, fontSize: 11, cursor: 'pointer', letterSpacing: 1 }}>
            ≡ LIST
          </button>
        </div>
      </div>

      {/* Channels */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '14px' }}>
        {layout === 'grid' ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {channels.map(function(ch) {
              return (
                <div
                  key={ch.id}
                  onClick={function() { openChannel(ch); }}
                  style={{ background: FAINT, border: '1px solid ' + BORDER, borderRadius: 12, padding: '14px 12px', cursor: 'pointer', position: 'relative', overflow: 'hidden' }}>
                  <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, background: 'linear-gradient(90deg,' + ch.color + ',' + 'color-mix(in srgb,' + ch.color + ' 27%,transparent))' }} />
                  <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}>
                    <AvatarPortrait username={ch.name} size={48} isLive={ch.live} />
                  </div>
                  <div style={{ fontFamily: fU, fontWeight: 700, fontSize: 13, color: TEXT, textAlign: 'center', lineHeight: 1.2, marginBottom: 4 }}>{ch.name}</div>
                  <div style={{ fontFamily: fM, fontSize: 8, color: MUTED, textAlign: 'center', marginBottom: 8 }}>{ch.tag}</div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                    {ch.live ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(192,24,56,.18)', border: '1px solid rgba(192,24,56,.5)', borderRadius: 999, padding: '3px 8px' }}>
                        <div style={{ width: 5, height: 5, borderRadius: '50%', background: BURG_H, boxShadow: '0 0 6px ' + BURG_H }} />
                        <span style={{ fontFamily: fU, fontWeight: 700, fontSize: 9, color: '#FF6680', letterSpacing: 1 }}>LIVE</span>
                      </div>
                    ) : (
                      <span style={{ fontFamily: fM, fontSize: 8, color: MUTED }}>offline</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {channels.map(function(ch) {
              return (
                <div
                  key={ch.id}
                  onClick={function() { openChannel(ch); }}
                  style={{ display: 'flex', alignItems: 'center', gap: 14, background: FAINT, border: '1px solid ' + BORDER, borderRadius: 11, padding: '12px 16px', cursor: 'pointer', position: 'relative', overflow: 'hidden' }}>
                  <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, background: ch.color }} />
                  <AvatarPortrait username={ch.name} size={44} isLive={ch.live} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontFamily: fU, fontWeight: 700, fontSize: 14, color: TEXT }}>{ch.name}</div>
                    <div style={{ fontFamily: fM, fontSize: 8, color: MUTED, marginTop: 1 }}>{ch.tag}</div>
                    <div style={{ fontFamily: fM, fontSize: 8, color: MUTED, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{ch.latestEp}</div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 5, flexShrink: 0 }}>
                    {ch.live ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(192,24,56,.18)', border: '1px solid rgba(192,24,56,.5)', borderRadius: 999, padding: '3px 8px' }}>
                        <div style={{ width: 5, height: 5, borderRadius: '50%', background: BURG_H, boxShadow: '0 0 6px ' + BURG_H }} />
                        <span style={{ fontFamily: fU, fontWeight: 700, fontSize: 9, color: '#FF6680', letterSpacing: 1 }}>LIVE · {fmtN(ch.viewers)}</span>
                      </div>
                    ) : (
                      <span style={{ fontFamily: fM, fontSize: 8, color: MUTED }}>offline</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
