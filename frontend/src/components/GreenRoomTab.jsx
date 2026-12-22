import React, { useState, useEffect, useRef } from 'react';
import AvatarPortrait from './AvatarPortrait.jsx';
import { inviteLink } from '../roomInvite.js';
import StageEmptyCard from './StageEmptyCard.jsx';
import { guestLinksText, linkCount } from '../guestLinks.js';

var CREATOR  = 0.90;
var PLATFORM = 0.10;

var ROLE_COLORS = {
  host:    'var(--gold)',
  cohost:  'var(--gold)',
  'co-host': 'var(--gold)',
  guest:   'var(--gold)',
  viewer:  'rgba(93,99,112,.5)'
};
var ROLE_BG = {
  host:    'rgba(var(--gold-rgb),.18)',
  cohost:  'rgba(var(--gold-rgb),.15)',
  'co-host': 'rgba(var(--gold-rgb),.15)',
  guest:   'rgba(18,137,124,.15)',
  viewer:  'rgba(var(--surf-rgb),.6)'
};

function RoleBadge({ role }) {
  var r  = role || 'viewer';
  var rc = ROLE_COLORS[r] || ROLE_COLORS.viewer;
  var bg = ROLE_BG[r]     || ROLE_BG.viewer;
  return (
    <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: rc, background: bg, border: '1px solid ' + 'color-mix(in srgb,' + rc + ' 27%,transparent)', borderRadius: 3, padding: '1px 5px', letterSpacing: 1, textTransform: 'uppercase', flexShrink: 0 }}>
      {r}
    </span>
  );
}

export default function GreenRoomTab({ guests, addToast, socket, roomId, userId, role, isLive }) {
  var [section,        setSection]        = useState('roster');
  var [banned,         setBanned]         = useState([]);
  var [newBan,         setNewBan]         = useState('');
  var [handQueue,      setHandQueue]      = useState([]);
  var [stageList,      setStageList]      = useState([userId || '']);
  var [showNotes,      setShowNotes]      = useState('');
  var [segments,       setSegments]       = useState([]);
  var [newSegTime,     setNewSegTime]     = useState('');
  var [newSegTitle,    setNewSegTitle]    = useState('');
  var [audioOnly,      setAudioOnly]      = useState(false);
  var [privateRoom,    setPrivateRoom]    = useState(false);
  var [showOnAir,      setShowOnAir]      = useState(false); // silent stage preview
  var [paywallOn,      setPaywallOn]      = useState(false);
  var [paywallCents,   setPaywallCents]   = useState(500);
  var [paywallInput,   setPaywallInput]   = useState('5.00');
  var [streamTitle,    setStreamTitle]    = useState('');
  var [streamCategory, setStreamCategory] = useState('Domino');
  var [streamDesc,     setStreamDesc]     = useState('');
  var [cohostToken,    setCohostToken]    = useState('');
  var [cohostLinks,    setCohostLinks]    = useState([]);
  var [linksLoading,   setLinksLoading]   = useState(false);
  var [modRules,       setModRules]       = useState({
    spamBurst:   true,
    toxicity:    true,
    linkBlocking: true,
    allCaps:     false,
  });
  var [lockStage,      setLockStage]      = useState(false);

  var isHost = role === 'host' || role === 'cohost';

  var roster = (guests && guests.length > 0) ? guests : [];

  useEffect(function() {
    if (!socket) return;

    var onHandRaise = function(data) {
      if (!data || !data.guestId) return;
      setHandQueue(function(q) {
        var already = false;
        for (var i = 0; i < q.length; i++) { if (q[i].guestId === data.guestId) { already = true; break; } }
        if (already) return q;
        return q.concat([{ guestId: data.guestId, username: data.username || data.guestId, ts: data.ts || Math.floor(Date.now() / 1000) }]);
      });
    }

    var onStageInvite = function(data) {
      if (!data || !data.guestId) return;
      setStageList(function(s) {
        if (s.indexOf(data.guestId) >= 0) return s;
        return s.concat([data.guestId]);
      });
      setHandQueue(function(q) { return q.filter(function(x) { return x.guestId !== data.guestId; }); });
    }

    var onStageRemove = function(data) {
      if (!data || !data.guestId) return;
      setStageList(function(s) { return s.filter(function(x) { return x !== data.guestId; }); });
    }

    var onGuestMuted = function(data) {
      if (!data || !data.guestId) return;
      // Reflect mute badge in local state (guests state is owned by App)
    }

    var onGuestUnmuted = function(data) {
      if (!data || !data.guestId) return;
    }

    var onGuestKicked = function(data) {
      if (!data || !data.guestId) return;
      setStageList(function(s) { return s.filter(function(x) { return x !== data.guestId; }); });
      setHandQueue(function(q) { return q.filter(function(x) { return x.guestId !== data.guestId; }); });
    }

    var onStageLock = function(data) {
      if (data && typeof data.locked === 'boolean') setLockStage(data.locked);
    }

    var onMuteAll = function() {
      // reflect in local state if needed (mute badge on self handled by parent)
    }

    socket.on('hand-raise',       onHandRaise);
    socket.on('stage-invite',     onStageInvite);
    socket.on('stage-remove',     onStageRemove);
    socket.on('guest-muted',      onGuestMuted);
    socket.on('guest-unmuted',    onGuestUnmuted);
    socket.on('guest-kicked',     onGuestKicked);
    socket.on('stage-lock-update', onStageLock);
    socket.on('mute-all',          onMuteAll);

    return function() {
      socket.off('hand-raise',       onHandRaise);
      socket.off('stage-invite',     onStageInvite);
      socket.off('stage-remove',     onStageRemove);
      socket.off('guest-muted',      onGuestMuted);
      socket.off('guest-unmuted',    onGuestUnmuted);
      socket.off('guest-kicked',     onGuestKicked);
      socket.off('stage-lock-update', onStageLock);
      socket.off('mute-all',          onMuteAll);
    };
  }, [socket]);

  var muteAll = function() {
    if (!socket || !isHost) return;
    socket.emit('mute-all', { roomId: roomId });
    if (addToast) addToast('All participants muted', 'info');
  }

  var toggleLockStage = function() {
    if (!socket || !isHost) return;
    var next = !lockStage;
    setLockStage(next);
    socket.emit('lock-stage', { roomId: roomId, locked: next });
    if (addToast) addToast(next ? '🔒 Stage locked — no new invites' : '🔓 Stage unlocked', 'info');
  }

  var muteGuest = function(gid) {
    if (!socket || !isHost) return;
    socket.emit('mute-guest', { roomId: roomId, guestId: gid });
    if (addToast) addToast('Guest muted', 'info');
  }

  var unmuteGuest = function(gid) {
    if (!socket || !isHost) return;
    socket.emit('unmute-guest', { roomId: roomId, guestId: gid });
    if (addToast) addToast('Guest unmuted', 'info');
  }

  var kickGuest = function(gid, name) {
    if (!socket || !isHost) return;
    socket.emit('kick-guest', { roomId: roomId, guestId: gid });
    if (addToast) addToast('Kicked: ' + (name || gid), 'info');
  }

  var promoteGuest = function(gid, newRole) {
    if (!socket || !isHost) return;
    socket.emit('promote-guest', { roomId: roomId, guestId: gid, role: newRole });
    if (addToast) addToast('Role → ' + newRole, 'info');
  }

  var inviteToStage = function(gid) {
    if (!socket) return;
    if (stageList.length >= 6) { if (addToast) addToast('Stage full — max 6 participants', 'error'); return; }
    socket.emit('stage-invite', { roomId: roomId, guestId: gid });
    setHandQueue(function(q) { return q.filter(function(x) { return x.guestId !== gid; }); });
  }

  var removeFromStage = function(gid) {
    if (!socket) return;
    socket.emit('stage-remove', { roomId: roomId, guestId: gid });
  }

  var addBan = function() {
    var u = newBan.trim();
    if (!u) return;
    for (var i = 0; i < banned.length; i++) { if (banned[i] === u) return; }
    setBanned(function(p) { return p.concat([u]); });
    setNewBan('');
    if (socket) socket.emit('ban-user', { roomId: roomId, targetUser: u });
    if (addToast) addToast('Banned: ' + u, 'info');
  }

  var removeBan = function(u) {
    setBanned(function(p) { return p.filter(function(x) { return x !== u; }); });
    if (socket) socket.emit('unban-user', { roomId: roomId, username: u });
    if (addToast) addToast('Unbanned: ' + u, 'info');
  }

  var toggleModRule = function(key) {
    var next = Object.assign({}, modRules);
    next[key] = !modRules[key];
    setModRules(next);
    if (socket) socket.emit('mod-rules', { roomId: roomId, rules: next });
    if (addToast) addToast('Mod rule ' + key + (next[key] ? ' ON' : ' OFF'), 'info');
  }

  var addSegment = function() {
    if (!newSegTitle.trim()) return;
    var seg = { id: 'sg' + Date.now(), time: newSegTime.trim() || '?', title: newSegTitle.trim(), done: false };
    setSegments(function(p) { return p.concat([seg]); });
    setNewSegTime('');
    setNewSegTitle('');
    if (addToast) addToast('Segment added: ' + seg.title, 'success');
  }

  var toggleSegDone = function(id) {
    setSegments(function(p) {
      return p.map(function(s) { return s.id === id ? Object.assign({}, s, { done: !s.done }) : s; });
    });
  }

  var removeSegment = function(id) {
    setSegments(function(p) { return p.filter(function(s) { return s.id !== id; }); });
  }

  var toggleAudioOnly = function() {
    var next = !audioOnly;
    setAudioOnly(next);
    if (socket) socket.emit('room-audio-only', { roomId: roomId, enabled: next });
    if (addToast) addToast(next ? '🎙️ Audio-only mode ON — video feeds hidden' : '📹 Video restored', next ? 'info' : 'success');
  }

  var [inviteKey, setInviteKey] = useState('');
  // The current invite key when the room is already locked (e.g. after a reload).
  useEffect(function() {
    if (!socket || !privateRoom || inviteKey) return;
    socket.emit('room-invite-get', {}, function(r) { if (r && r.inviteKey) setInviteKey(r.inviteKey); });
  }, [socket, privateRoom]); // eslint-disable-line react-hooks/exhaustive-deps
  var togglePrivateRoom = function() {
    var next = !privateRoom;
    setPrivateRoom(next);
    if (!next) setInviteKey('');
    if (socket) socket.emit('room-private', { roomId: roomId, enabled: next }, function(r) { if (r && r.inviteKey) setInviteKey(r.inviteKey); });
    if (addToast) addToast(next ? '🔒 Room locked — new viewers need your invite link' : '🔓 Room unlocked — public access', next ? 'info' : 'success');
  }

  var togglePaywall = function() {
    var next = !paywallOn;
    setPaywallOn(next);
    if (socket) socket.emit('room-paywall', { roomId: roomId, enabled: next, amountCents: paywallCents });
    if (addToast) addToast(next ? '💰 Paywall ON — $' + (Math.floor(paywallCents) / 100).toFixed(2) + ' entry' : '🚪 Paywall removed', next ? 'info' : 'success');
  }

  var savePaywallAmount = function() {
    var parsed = parseFloat(paywallInput);
    if (isNaN(parsed) || parsed < 0) { if (addToast) addToast('Invalid amount', 'error'); return; }
    var cents = Math.floor(parsed * 100);
    setPaywallCents(cents);
    setPaywallInput((Math.floor(cents) / 100).toFixed(2));
    if (paywallOn && socket) socket.emit('room-paywall', { roomId: roomId, enabled: true, amountCents: cents });
    if (addToast) addToast('Paywall price set: $' + (Math.floor(cents) / 100).toFixed(2), 'success');
  }

  var CATS = ['Domino', 'Tournament', 'Podcast', 'Watch Party', 'Music', 'Talk'];

  var saveStreamInfo = function() {
    if (socket) socket.emit('stream-info', { roomId: roomId, title: streamTitle.trim(), category: streamCategory, desc: streamDesc.trim() });
    if (addToast) addToast('Stream info saved', 'success');
  }

  var fetchCohostLinks = function() {
    if (!roomId) return;
    var tok = localStorage.getItem('sw_token') || '';
    setLinksLoading(true);
    fetch('/api/invites/streams/' + roomId + '/links', {
      headers: tok ? { 'Authorization': 'Bearer ' + tok } : {},
    })
      .then(function(r) { return r.json(); })
      .then(function(data) {
        setLinksLoading(false);
        if (Array.isArray(data)) setCohostLinks(data);
      })
      .catch(function() { setLinksLoading(false); });
  }

  var genCohostLink = function() {
    if (!roomId) return;
    var tok = localStorage.getItem('sw_token') || '';
    fetch('/api/invites/streams/' + roomId + '/links', {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { 'Authorization': 'Bearer ' + tok } : {}),
      body: JSON.stringify({ role: 'cohost', maxUses: 1 }),
    })
      .then(function(r) { return r.json(); })
      .then(function(data) {
        if (!data || !data.token) { if (addToast) addToast('Failed to generate link', 'error'); return; }
        setCohostToken(data.token);
        var link = 'https://seewhylive.online/join/' + roomId + '?role=cohost&token=' + data.token;
        if (navigator.clipboard) { navigator.clipboard.writeText(link).catch(function() {}); }
        if (addToast) addToast('Co-host link copied', 'success');
        fetchCohostLinks();
      })
      .catch(function() { if (addToast) addToast('Failed to generate link', 'error'); });
  }

  var revokeCohostLink = function(linkId) {
    if (!linkId) return;
    var tok = localStorage.getItem('sw_token') || '';
    fetch('/api/invites/links/' + linkId + '/revoke', {
      method: 'POST',
      headers: tok ? { 'Authorization': 'Bearer ' + tok } : {},
    })
      .then(function() {
        setCohostLinks(function(prev) { return prev.filter(function(l) { return l.id !== linkId; }); });
        if (addToast) addToast('Invite link revoked', 'info');
      })
      .catch(function() { if (addToast) addToast('Failed to revoke link', 'error'); });
  }

  useEffect(function() {
    if (section === 'info' && isHost && roomId) fetchCohostLinks();
  }, [section]);

  var SECTIONS = [
    { id: 'roster',   label: '👥 ROSTER'   },
    { id: 'stage',    label: '🎭 STAGE'    },
    { id: 'guard',    label: '🛡 GUARD'    },
    { id: 'ban',      label: '🚫 BAN'      },
    { id: 'notes',    label: '📋 NOTES'    },
    { id: 'info',     label: '📝 INFO'     },
    { id: 'settings', label: '⚙️ ROOM'     },
  ];

  return (
    <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: 450 }}>

      {/* Status badges row */}
      {(audioOnly || privateRoom || paywallOn) && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {audioOnly && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(18,137,124,.12)', border: '1px solid rgba(18,137,124,.3)', borderRadius: 999, padding: '3px 10px' }}>
              <span style={{ fontSize: 10 }}>🎙️</span>
              <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, color: 'var(--gold-ink)', letterSpacing: 1 }}>AUDIO ONLY</span>
            </div>
          )}
          {privateRoom && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(var(--gold-rgb),.12)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 999, padding: '3px 10px' }}>
              <span style={{ fontSize: 10 }}>🔒</span>
              <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, color: 'var(--gold-ink)', letterSpacing: 1 }}>PRIVATE</span>
            </div>
          )}
          {paywallOn && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(var(--gold-rgb),.1)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 999, padding: '3px 10px' }}>
              <span style={{ fontSize: 10 }}>💰</span>
              <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, color: 'var(--gold-ink)', letterSpacing: 1 }}>${(Math.floor(paywallCents) / 100).toFixed(2)} ENTRY</span>
            </div>
          )}
        </div>
      )}

      {/* Sub-nav */}
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        {SECTIONS.map(function(t) {
          var active = section === t.id;
          var badge  = t.id === 'stage' && handQueue.length > 0;
          var dotOn  = t.id === 'settings' && (audioOnly || privateRoom || paywallOn);
          return (
            <button
              key={t.id}
              onClick={function() { setSection(t.id); }}
              style={{ flex: 1, minWidth: 0, position: 'relative', background: active ? 'rgba(128,0,32,.3)' : 'rgba(var(--surf-rgb),.7)', border: '1px solid ' + (active ? '#C01838' : 'var(--dim)'), borderRadius: 6, padding: '7px 0', color: active ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer' }}>
              {t.label}
              {badge && (
                <span style={{ position: 'absolute', top: -5, right: -5, width: 15, height: 15, borderRadius: '50%', background: '#FF1A3C', color: '#fff', fontFamily: "'DM Mono',monospace", fontSize: 7, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--bg)' }}>
                  {handQueue.length}
                </span>
              )}
              {dotOn && !badge && (
                <span style={{ position: 'absolute', top: -4, right: -4, width: 8, height: 8, borderRadius: '50%', background: 'var(--gold)', border: '1px solid var(--bg)' }} />
              )}
            </button>
          );
        })}
      </div>

      {/* On air now: the stage display, silent and small, so guests waiting
          backstage see exactly what viewers see. Opt-in (it's a live video). */}
      <div data-testid="greenroom-onair" style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: "'DM Mono',monospace", fontSize: 8, letterSpacing: 1.2, color: isLive ? '#C8243A' : 'var(--muted)' }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: isLive ? '#E0243A' : 'var(--dim)' }} />
            {isLive ? 'ON AIR NOW' : 'OFF AIR'}
          </span>
          <span style={{ flex: 1 }} />
          <button data-testid="greenroom-onair-toggle" aria-expanded={showOnAir} onClick={function() { setShowOnAir(function(v) { return !v; }); }}
            style={{ minHeight: 30, padding: '0 12px', borderRadius: 15, border: '1px solid rgba(var(--gold-rgb),.35)', background: showOnAir ? 'rgba(var(--gold-rgb),.15)' : 'transparent', color: 'var(--gold-ink)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
            {showOnAir ? 'Hide preview' : 'Watch what’s on air'}
          </button>
        </div>
        {showOnAir && (
          <div style={{ marginTop: 8 }}>
            <div style={{ position: 'relative', width: '100%', aspectRatio: '16 / 9', borderRadius: 8, overflow: 'hidden', background: '#000' }}>
              <iframe data-testid="greenroom-onair-frame" title="What's on air (muted)"
                src={'/?view=stage&muted=1' + (roomId && roomId !== '6990f5f2-4823-453e-a1fc-dc9d00000000' ? '&room=' + encodeURIComponent(roomId) : '')}
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }} />
            </div>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', marginTop: 4 }}>Muted, so it won’t echo into your mic.</div>
          </div>
        )}
      </div>

      {/* ── ROSTER ─────────────────────────────────────────────────────────── */}
      {section === 'roster' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>

          {/* Stats bar */}
          <div style={{ display: 'flex', gap: 6 }}>
            {[
              [roster.length,    'ONLINE',    'var(--gold)', 'rgba(var(--gold-rgb),.08)', 'rgba(var(--gold-rgb),.25)'],
              [stageList.length, 'ON STAGE',  'var(--gold)', 'rgba(var(--gold-rgb),.08)', 'rgba(var(--gold-rgb),.25)'],
              [handQueue.length, 'HANDS UP',  '#FF6B81', 'rgba(255,26,60,.08)', 'rgba(255,26,60,.25)'],
            ].map(function(row) {
              return (
                <div key={row[1]} style={{ flex: 1, background: row[3], border: '1px solid ' + row[4], borderRadius: 8, padding: '8px 4px', textAlign: 'center' }}>
                  <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 800, fontSize: 20, color: row[2], lineHeight: 1 }}>{row[0]}</div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', marginTop: 2 }}>{row[1]}</div>
                </div>
              );
            })}
          </div>

          {/* Guest rows */}
          {roster.map(function(g) {
            var id        = g.userId || g.guestId;
            var isMuted   = Boolean(g.remoteMuted);
            var isOnStage = stageList.indexOf(id) >= 0;
            var gRole     = g.role || 'viewer';
            var isSelf    = id === userId;
            return (
              <div key={id} style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (isOnStage ? 'rgba(var(--gold-rgb),.3)' : 'var(--dim)'), borderRadius: 10, padding: '10px 12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--gold)', boxShadow: '0 0 5px color-mix(in srgb,var(--gold) 53%,transparent)', flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                      <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 120 }}>
                        {g.username || id}
                      </span>
                      {isSelf && <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)' }}>(you)</span>}
                      {g.deviceCount > 1 && <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--gold-ink)', background: 'rgba(var(--gold-rgb),.12)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 3, padding: '1px 5px' }}>{'📱×' + g.deviceCount}</span>}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 3, flexWrap: 'wrap' }}>
                      <RoleBadge role={gRole} />
                      {isOnStage && (
                        <span style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--gold-ink)', background: 'rgba(var(--gold-rgb),.12)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 3, padding: '1px 5px' }}>STAGE</span>
                      )}
                      {isMuted && (
                        <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: '#FF6B81', background: 'rgba(255,26,60,.12)', borderRadius: 3, padding: '1px 5px' }}>🔇 MUTED</span>
                      )}
                    </div>
                  </div>

                  {/* Host action buttons */}
                  {isHost && !isSelf && (
                    <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
                      <button
                        onClick={function() { isMuted ? unmuteGuest(id) : muteGuest(id); }}
                        title={isMuted ? 'Unmute' : 'Mute'}
                        style={{ width: 44, height: 44, borderRadius: 8, background: isMuted ? 'rgba(var(--gold-rgb),.2)' : 'rgba(255,26,60,.12)', border: '1px solid ' + (isMuted ? 'rgba(var(--gold-rgb),.4)' : 'rgba(255,26,60,.3)'), color: isMuted ? 'var(--gold)' : '#FF6B81', fontSize: 11, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {isMuted ? '🔊' : '🔇'}
                      </button>
                      <button
                        onClick={function() { isOnStage ? removeFromStage(id) : inviteToStage(id); }}
                        title={isOnStage ? 'Remove from stage' : 'Add to stage'}
                        style={{ width: 44, height: 44, borderRadius: 8, background: isOnStage ? 'rgba(255,107,53,.15)' : 'rgba(18,137,124,.15)', border: '1px solid ' + (isOnStage ? 'rgba(255,107,53,.4)' : 'rgba(18,137,124,.4)'), color: isOnStage ? '#12897C' : 'var(--gold)', fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'monospace' }}>
                        {isOnStage ? '↓' : '↑'}
                      </button>
                      <button
                        onClick={function() { kickGuest(id, g.username); }}
                        title="Kick from room"
                        style={{ width: 44, height: 44, borderRadius: 8, background: 'rgba(255,26,60,.1)', border: '1px solid rgba(255,26,60,.3)', color: '#FF1A3C', fontSize: 10, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        ✕
                      </button>
                    </div>
                  )}
                </div>

                {/* Host: promote dropdown */}
                {isHost && !isSelf && gRole !== 'host' && (
                  <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--dim)', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', flexShrink: 0 }}>PROMOTE TO:</span>
                    {['cohost', 'guest', 'viewer'].map(function(r) {
                      var active = gRole === r;
                      return (
                        <button
                          key={r}
                          onClick={function() { if (!active) promoteGuest(id, r); }}
                          disabled={active}
                          style={{ padding: '3px 8px', background: active ? (ROLE_BG[r] || 'rgba(var(--surf-rgb),.6)') : 'rgba(var(--surf-rgb),.4)', border: '1px solid ' + (active ? 'color-mix(in srgb,' + (ROLE_COLORS[r] || 'var(--muted)') + ' 33%,transparent)' : 'var(--dim)'), borderRadius: 4, color: active ? (ROLE_COLORS[r] || 'var(--muted)') : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, cursor: active ? 'default' : 'pointer', opacity: active ? 1 : 0.7 }}>
                          {r.toUpperCase()}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ── STAGE ──────────────────────────────────────────────────────────── */}
      {section === 'stage' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>

          {/* Host stage controls */}
          {isHost && (
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                onClick={muteAll}
                style={{ flex: 1, background: 'rgba(255,26,60,.1)', border: '1px solid rgba(255,26,60,.3)', borderRadius: 8, padding: '8px 0', color: '#FF1A3C', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer', letterSpacing: 1 }}>
                🔇 MUTE ALL
              </button>
              <button
                onClick={toggleLockStage}
                style={{ flex: 1, background: lockStage ? 'rgba(var(--gold-rgb),.15)' : 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (lockStage ? 'rgba(var(--gold-rgb),.4)' : 'var(--dim)'), borderRadius: 8, padding: '8px 0', color: lockStage ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer', letterSpacing: 1 }}>
                {lockStage ? '🔒 LOCKED' : '🔓 LOCK STAGE'}
              </button>
            </div>
          )}

          {/* Current stage occupants */}
          <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (lockStage ? 'rgba(var(--gold-rgb),.2)' : 'var(--dim)'), borderRadius: 10, padding: '12px 14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--gold-ink)', letterSpacing: 1.2 }}>STAGE ROSTER</div>
                {lockStage && <span style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--gold-ink)', background: 'rgba(var(--gold-rgb),.1)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 3, padding: '1px 5px' }}>LOCKED</span>}
              </div>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--muted)' }}>{stageList.length} / 6</div>
            </div>
            {stageList.length === 0 ? (
              <StageEmptyCard compact link={privateRoom ? inviteLink(inviteKey) : ((typeof window !== 'undefined' ? window.location.origin : 'https://seewhylive.online') + (roomId && roomId !== '6990f5f2-4823-453e-a1fc-dc9d00000000' ? '/?room=' + encodeURIComponent(roomId) : '/'))} />
            ) : stageList.map(function(gid) {
              var g    = null;
              for (var i = 0; i < roster.length; i++) { if ((roster[i].userId || roster[i].guestId) === gid) { g = roster[i]; break; } }
              var name = g ? (g.username || gid) : gid;
              var isSelf = gid === userId;
              return (
                <div key={gid} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 0', borderBottom: '1px solid var(--dim)' }}>
                  <div style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--gold)', boxShadow: '0 0 5px color-mix(in srgb,var(--gold) 53%,transparent)', flexShrink: 0 }} />
                  <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, color: 'var(--text)', flex: 1 }}>{name}</span>
                  {g && <RoleBadge role={g.role || 'guest'} />}
                  {(isHost || isSelf) && gid !== userId && (
                    <button
                      onClick={function() { removeFromStage(gid); }}
                      style={{ background: 'rgba(255,26,60,.1)', border: '1px solid rgba(255,26,60,.3)', borderRadius: 5, padding: '3px 9px', color: '#FF6B81', fontFamily: "'DM Mono',monospace", fontSize: 8, cursor: 'pointer' }}>
                      REMOVE
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Hand raise queue */}
          <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (handQueue.length > 0 ? 'rgba(255,26,60,.3)' : 'var(--dim)'), borderRadius: 10, padding: '12px 14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: '#FF6B81', letterSpacing: 1.2 }}>✋ HAND RAISE QUEUE</div>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: handQueue.length > 0 ? '#FF1A3C' : 'var(--muted)' }}>{handQueue.length}</div>
            </div>
            {handQueue.length === 0 ? (
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--muted)', textAlign: 'center', padding: 8 }}>No one waiting.</div>
            ) : handQueue.map(function(hq) {
              return (
                <div key={hq.guestId} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0', borderBottom: '1px solid var(--dim)' }}>
                  <div style={{ flexShrink: 0, position: 'relative' }}>
                    <AvatarPortrait username={hq.username} size={36} />
                    <span style={{ position: 'absolute', top: -2, right: -2, fontSize: 10 }}>✋</span>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {hq.username}
                    </div>
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)' }}>
                      {hq.ts ? new Date(hq.ts * 1000).toLocaleTimeString() : 'now'}
                    </div>
                  </div>
                  {isHost && (
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        onClick={function() { inviteToStage(hq.guestId); }}
                        style={{ background: 'rgba(var(--gold-rgb),.15)', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 6, padding: '4px 10px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer' }}>
                        INVITE
                      </button>
                      <button
                        onClick={function() { setHandQueue(function(q) { return q.filter(function(x) { return x.guestId !== hq.guestId; }); }); }}
                        style={{ background: 'none', border: '1px solid var(--dim)', borderRadius: 6, padding: '4px 8px', color: 'var(--muted)', fontFamily: "'DM Mono',monospace", fontSize: 9, cursor: 'pointer' }}>
                        DENY
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Quick-invite from roster (host only) */}
          {isHost && roster.length > 0 && (
            <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '12px 14px' }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 8 }}>QUICK INVITE</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {roster.filter(function(g) {
                  var id = g.userId || g.guestId;
                  return id !== userId && stageList.indexOf(id) === -1;
                }).map(function(g) {
                  var id = g.userId || g.guestId;
                  return (
                    <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div style={{ flexShrink: 0 }}>
                        <AvatarPortrait username={g.username || id} size={32} />
                      </div>
                      <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: 'var(--text)', flex: 1 }}>{g.username || id}</span>
                      <button
                        onClick={function() { inviteToStage(id); }}
                        style={{ background: 'rgba(18,137,124,.15)', border: '1px solid rgba(18,137,124,.4)', borderRadius: 5, padding: '3px 10px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, cursor: 'pointer' }}>
                        + STAGE
                      </button>
                    </div>
                  );
                })}
                {roster.filter(function(g) {
                  var id = g.userId || g.guestId;
                  return id !== userId && stageList.indexOf(id) === -1;
                }).length === 0 && (
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--muted)', textAlign: 'center', padding: 4 }}>All guests are on stage.</div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── GUARD ──────────────────────────────────────────────────────────── */}
      {section === 'guard' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ background: 'rgba(var(--gold-rgb),.06)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 10, padding: '12px 14px' }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--gold-ink)', letterSpacing: 1.2, marginBottom: 12 }}>GUARDIAN AI THRESHOLDS</div>
            {[
              ['FLAG (review)',  50, 'var(--gold)'],
              ['MUTE (enforce)', 75, '#12897C'],
              ['BAN (enforce)',  95, '#FF1A3C'],
            ].map(function(row) {
              return (
                <div key={row[0]} style={{ marginBottom: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: 'var(--text)' }}>{row[0]}</span>
                    <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: row[2] }}>{row[1]}%</span>
                  </div>
                  <div style={{ background: 'var(--dim)', borderRadius: 3, height: 6, overflow: 'hidden' }}>
                    <div style={{ width: row[1] + '%', height: '100%', background: 'linear-gradient(90deg,var(--gold),' + row[2] + ')', borderRadius: 3 }} />
                  </div>
                </div>
              );
            })}
            <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              {[['12 LANGS', 'var(--gold)'], ['ACTIVE', 'var(--gold)'], ['claude-haiku', '#800020']].map(function(s) {
                return (
                  <span key={s[0]} style={{ background: 'color-mix(in srgb,' + s[1] + ' 9%,transparent)', border: '1px solid ' + 'color-mix(in srgb,' + s[1] + ' 27%,transparent)', borderRadius: 999, padding: '2px 8px', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, color: s[1] }}>
                    {s[0]}
                  </span>
                );
              })}
            </div>
          </div>

          <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '12px 14px' }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 10 }}>AUTO-MODERATION RULES</div>
            {[
              { key: 'spamBurst',    label: 'Spam burst (5 msg / 3s)' },
              { key: 'toxicity',     label: 'Toxicity filter'          },
              { key: 'linkBlocking', label: 'Link blocking'            },
              { key: 'allCaps',      label: 'All-caps throttle'        },
            ].map(function(row) {
              var on = Boolean(modRules[row.key]);
              return (
                <div key={row.key} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 0', borderBottom: '1px solid var(--dim)' }}>
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: on ? 'var(--gold)' : 'var(--muted)', flexShrink: 0 }} />
                  <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 600, fontSize: 12, color: 'var(--text)', flex: 1 }}>{row.label}</span>
                  <button
                    onClick={function() { toggleModRule(row.key); }}
                    style={{ background: on ? 'rgba(var(--gold-rgb),.15)' : 'rgba(var(--surf-rgb),.5)', border: '1px solid ' + (on ? 'rgba(var(--gold-rgb),.4)' : 'var(--dim)'), borderRadius: 5, padding: '3px 10px', color: on ? 'var(--gold)' : 'var(--muted)', fontFamily: "'DM Mono',monospace", fontWeight: 700, fontSize: 8, cursor: 'pointer', minWidth: 36 }}>
                    {on ? 'ON' : 'OFF'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── BAN ────────────────────────────────────────────────────────────── */}
      {section === 'ban' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              value={newBan}
              onChange={function(e) { setNewBan(e.target.value); }}
              onKeyDown={function(e) { if (e.key === 'Enter') addBan(); }}
              placeholder="Username to ban..."
              style={{ flex: 1, background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 8, padding: '8px 12px', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 12 }}
            />
            <button
              onClick={addBan}
              style={{ background: 'rgba(230,57,70,.15)', border: '1px solid rgba(230,57,70,.4)', borderRadius: 8, padding: '8px 16px', color: '#FF6B81', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
              BAN
            </button>
          </div>
          {banned.length === 0 && (
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--muted)', textAlign: 'center', padding: 16 }}>No banned users.</div>
          )}
          {banned.map(function(u) {
            return (
              <div key={u} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(var(--surf-rgb),.8)', border: '1px solid rgba(255,26,60,.2)', borderRadius: 8, padding: '10px 12px' }}>
                <span style={{ fontSize: 12, color: '#FF1A3C' }}>🚫</span>
                <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: 'var(--muted)', flex: 1 }}>{u}</span>
                <button
                  onClick={function() { removeBan(u); }}
                  style={{ background: 'none', border: '1px solid var(--dim)', borderRadius: 6, padding: '3px 8px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, cursor: 'pointer' }}>
                  UNBAN
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* ── NOTES ──────────────────────────────────────────────────────────── */}
      {section === 'notes' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>

          {/* Run of show segments */}
          <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '12px 14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--gold-ink)', letterSpacing: 1.2 }}>RUN OF SHOW</div>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--dim)' }}>
                {segments.filter(function(s) { return s.done; }).length}/{segments.length} done
              </div>
            </div>

            {segments.map(function(seg) {
              return (
                <div key={seg.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 0', borderBottom: '1px solid var(--surf)' }}>
                  <button onClick={function() { toggleSegDone(seg.id); }}
                    style={{ width: 18, height: 18, borderRadius: 4, background: seg.done ? 'rgba(var(--gold-rgb),.2)' : 'rgba(var(--surf-rgb),.8)', border: '2px solid ' + (seg.done ? 'var(--gold)' : 'var(--dim)'), flexShrink: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--gold)', fontSize: 10 }}>
                    {seg.done ? '✓' : ''}
                  </button>
                  <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--gold-ink)', width: 36, flexShrink: 0 }}>{seg.time}</span>
                  <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 600, fontSize: 12, color: seg.done ? 'var(--dim)' : 'var(--text)', flex: 1, textDecoration: seg.done ? 'line-through' : 'none' }}>
                    {seg.title}
                  </span>
                  <button onClick={function() { removeSegment(seg.id); }}
                    style={{ background: 'none', border: 'none', color: 'var(--dim)', fontSize: 11, cursor: 'pointer', flexShrink: 0, padding: '0 2px' }}>✕</button>
                </div>
              );
            })}

            <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
              <input value={newSegTime} onChange={function(e) { setNewSegTime(e.target.value); }} placeholder="0:00"
                style={{ width: 52, background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 6, padding: '6px 8px', color: 'var(--gold)', fontFamily: "'DM Mono',monospace", fontSize: 9, flexShrink: 0 }} />
              <input value={newSegTitle} onChange={function(e) { setNewSegTitle(e.target.value); }}
                onKeyDown={function(e) { if (e.key === 'Enter') addSegment(); }}
                placeholder="Segment title..."
                style={{ flex: 1, background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 6, padding: '6px 10px', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 11 }} />
              <button onClick={addSegment} style={{ background: 'rgba(var(--gold-rgb),.12)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 6, padding: '6px 12px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer', flexShrink: 0 }}>+</button>
            </div>
          </div>

          {/* Freeform show notes */}
          <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '12px 14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2 }}>SHOW NOTES</div>
              <button onClick={function() {
                if (navigator.clipboard) { navigator.clipboard.writeText(showNotes).catch(function() {}); }
                if (addToast) addToast('Notes copied', 'info');
              }}
                style={{ background: 'none', border: '1px solid var(--dim)', borderRadius: 5, padding: '2px 8px', color: 'var(--muted)', fontFamily: "'DM Mono',monospace", fontSize: 7.5, cursor: 'pointer' }}>
                📋 COPY
              </button>
            </div>
            <textarea
              value={showNotes}
              onChange={function(e) { setShowNotes(e.target.value); }}
              rows={8}
              style={{ width: '100%', background: 'rgba(var(--bg-rgb),.7)', border: '1px solid var(--dim)', borderRadius: 8, padding: '10px 12px', color: 'var(--text)', fontFamily: "'DM Mono',monospace", fontSize: 9, lineHeight: 1.6, resize: 'vertical', boxSizing: 'border-box' }}
            />
          </div>
        </div>
      )}

      {/* ── INFO ───────────────────────────────────────────────────────────── */}
      {section === 'info' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>

          {/* Stream metadata card */}
          <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '12px 14px' }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 10 }}>STREAM INFO</div>

            <div style={{ marginBottom: 10 }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 4 }}>TITLE</div>
              <input
                value={streamTitle}
                onChange={function(e) { setStreamTitle(e.target.value); }}
                onKeyDown={function(e) { if (e.key === 'Enter') saveStreamInfo(); }}
                disabled={!isHost}
                placeholder="Stream title..."
                style={{ width: '100%', background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 7, padding: '8px 11px', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 13, boxSizing: 'border-box', opacity: isHost ? 1 : 0.5 }}
              />
            </div>

            <div style={{ marginBottom: 10 }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 4 }}>CATEGORY</div>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {CATS.map(function(cat) {
                  var active = streamCategory === cat;
                  return (
                    <button
                      key={cat}
                      onClick={function() { if (isHost) setStreamCategory(cat); }}
                      disabled={!isHost}
                      style={{ background: active ? 'rgba(192,24,56,.3)' : 'rgba(var(--surf-rgb),.6)', border: '1px solid ' + (active ? '#C01838' : 'var(--dim)'), borderRadius: 6, padding: '5px 11px', color: active ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: isHost ? 'pointer' : 'default', opacity: isHost ? 1 : 0.5 }}>
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 4 }}>DESCRIPTION</div>
              <textarea
                value={streamDesc}
                onChange={function(e) { setStreamDesc(e.target.value); }}
                disabled={!isHost}
                rows={3}
                placeholder="Describe this stream for your audience..."
                style={{ width: '100%', background: 'rgba(var(--bg-rgb),.7)', border: '1px solid var(--dim)', borderRadius: 7, padding: '8px 11px', color: 'var(--text)', fontFamily: "'DM Mono',monospace", fontSize: 9, lineHeight: 1.6, resize: 'vertical', boxSizing: 'border-box', opacity: isHost ? 1 : 0.5 }}
              />
            </div>

            {isHost && (
              <button
                onClick={saveStreamInfo}
                style={{ width: '100%', background: 'rgba(128,0,32,.25)', border: '1px solid #C01838', borderRadius: 8, padding: '9px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, cursor: 'pointer', letterSpacing: 1 }}>
                SAVE STREAM INFO
              </button>
            )}
          </div>

          {/* Co-host invite link — host only */}
          {isHost && (
            <div style={{ background: 'rgba(var(--gold-rgb),.06)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 10, padding: '12px 14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--gold-ink)', letterSpacing: 1.2 }}>CO-HOST INVITE LINKS</div>
                <button
                  onClick={fetchCohostLinks}
                  style={{ background: 'none', border: '1px solid var(--dim)', borderRadius: 5, padding: '2px 8px', color: 'var(--muted)', fontFamily: "'DM Mono',monospace", fontSize: 7, cursor: 'pointer' }}>
                  {linksLoading ? '…' : '↻'}
                </button>
              </div>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', lineHeight: 1.5, marginBottom: 10 }}>
                Single-use links granting co-host privileges. Share privately.
              </div>
              {cohostToken ? (
                <div style={{ marginBottom: 10 }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <div style={{ flex: 1, fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--gold-ink)', background: 'rgba(var(--bg-rgb),.8)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 6, padding: '7px 10px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {'seewhylive.online/join/' + roomId + '?role=cohost&token=' + cohostToken}
                    </div>
                    <button
                      onClick={function() {
                        var link = 'https://seewhylive.online/join/' + roomId + '?role=cohost&token=' + cohostToken;
                        if (navigator.clipboard) { navigator.clipboard.writeText(link).catch(function() {}); }
                        if (addToast) addToast('Co-host link copied', 'success');
                      }}
                      style={{ background: 'rgba(var(--gold-rgb),.15)', border: '1px solid rgba(var(--gold-rgb),.35)', borderRadius: 6, padding: '6px 12px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer', flexShrink: 0 }}>
                      📋 COPY
                    </button>
                  </div>
                </div>
              ) : null}
              <button
                onClick={genCohostLink}
                style={{ width: '100%', background: 'rgba(var(--gold-rgb),.15)', border: '1px solid rgba(var(--gold-rgb),.35)', borderRadius: 8, padding: '9px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, cursor: 'pointer', letterSpacing: 1, marginBottom: cohostLinks.length > 0 ? 10 : 0 }}>
                🔗 GENERATE CO-HOST LINK
              </button>
              {cohostLinks.length > 0 && (
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                    <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1 }}>ACTIVE LINKS</div>
                    {(function() {
                      var bundle = { roomId: roomId, roomUrl: window.location.origin + (roomId && roomId !== '6990f5f2-4823-453e-a1fc-dc9d00000000' ? '/?room=' + encodeURIComponent(roomId) : '/'), inviteUrl: privateRoom ? inviteLink(inviteKey) : '', cohostTokens: cohostLinks.filter(function(l) { return !l.revoked_at; }).map(function(l) { return l.token; }) };
                      return (
                        <button data-testid="greenroom-copy-all"
                          onClick={function() { if (navigator.clipboard) navigator.clipboard.writeText(guestLinksText(bundle)).catch(function() {}); if (addToast) addToast('Copied ' + linkCount(bundle) + ' guest links', 'success'); }}
                          style={{ background: 'rgba(var(--gold-rgb),.12)', border: '1px solid rgba(var(--gold-rgb),.35)', borderRadius: 5, padding: '3px 8px', color: 'var(--gold-ink)', fontFamily: "'DM Mono',monospace", fontSize: 8, cursor: 'pointer' }}>
                          📋 COPY ALL
                        </button>
                      );
                    })()}
                  </div>
                  {cohostLinks.filter(function(l) { return !l.revoked_at; }).map(function(l) {
                    var link = 'https://seewhylive.online/join/' + roomId + '?role=cohost&token=' + l.token;
                    return (
                      <div key={l.id} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                        <div style={{ flex: 1, fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--gold-ink)', background: 'rgba(var(--bg-rgb),.8)', border: '1px solid rgba(var(--gold-rgb),.15)', borderRadius: 5, padding: '5px 8px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {link}
                        </div>
                        <button
                          onClick={function() { if (navigator.clipboard) { navigator.clipboard.writeText(link).catch(function() {}); } if (addToast) addToast('Copied', 'success'); }}
                          style={{ background: 'rgba(var(--gold-rgb),.1)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 5, padding: '4px 8px', color: 'var(--gold)', fontFamily: "'DM Mono',monospace", fontSize: 7, cursor: 'pointer', flexShrink: 0 }}>
                          📋
                        </button>
                        <button
                          onClick={function() { revokeCohostLink(l.id); }}
                          style={{ background: 'rgba(255,26,60,.08)', border: '1px solid rgba(255,26,60,.25)', borderRadius: 5, padding: '4px 8px', color: '#FF6B81', fontFamily: "'DM Mono',monospace", fontSize: 7, cursor: 'pointer', flexShrink: 0 }}>
                          ✕
                        </button>
                      </div>
                    );
                  })}
                  {cohostLinks.filter(function(l) { return !l.revoked_at; }).length === 0 && (
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', textAlign: 'center', padding: 6 }}>No active links.</div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Live preview card */}
          <div style={{ background: 'rgba(var(--surf-rgb),.5)', border: '1px solid var(--dim)', borderRadius: 10, padding: '12px 14px' }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 8 }}>LIVE PREVIEW</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 6 }}>
              {isLive && (
                <span style={{ background: '#C01838', borderRadius: 4, padding: '2px 7px', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, color: '#fff', letterSpacing: 1 }}>● LIVE</span>
              )}
              <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 15, color: 'var(--text)' }}>{streamTitle || 'Untitled stream'}</span>
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <span style={{ background: 'rgba(128,0,32,.2)', border: '1px solid rgba(192,24,56,.3)', borderRadius: 4, padding: '2px 8px', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, color: 'var(--gold)' }}>{streamCategory}</span>
            </div>
            {streamDesc ? (
              <div style={{ marginTop: 8, fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', lineHeight: 1.5 }}>{streamDesc}</div>
            ) : null}
          </div>

        </div>
      )}

      {/* ── SETTINGS ───────────────────────────────────────────────────────── */}
      {section === 'settings' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>

          <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: -4 }}>ROOM MODE CONTROLS</div>

          {/* Audio-Only Toggle */}
          <div style={{ background: audioOnly ? 'rgba(18,137,124,.08)' : 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (audioOnly ? 'rgba(18,137,124,.4)' : 'var(--dim)'), borderRadius: 12, padding: '14px 16px', transition: 'border-color .2s' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <span style={{ fontSize: 16 }}>🎙️</span>
                  <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 15, color: audioOnly ? 'var(--gold)' : 'var(--text)' }}>Audio-Only Mode</span>
                </div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', lineHeight: 1.5 }}>
                  {audioOnly
                    ? 'All cameras off — waveform / avatar indicators only. Saves bandwidth and battery.'
                    : 'Enable to hide all video feeds. Great for podcast-style streams or low-bandwidth sessions.'}
                </div>
              </div>
              <button
                onClick={toggleAudioOnly}
                style={{ flexShrink: 0, width: 52, height: 28, borderRadius: 14, background: audioOnly ? 'var(--gold)' : 'var(--dim)', border: '2px solid ' + (audioOnly ? 'var(--gold)' : 'var(--dim)'), position: 'relative', cursor: 'pointer', transition: 'background .2s' }}>
                <div style={{ position: 'absolute', top: 3, left: audioOnly ? 26 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left .2s' }} />
              </button>
            </div>
            {audioOnly && (
              <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid rgba(18,137,124,.2)', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {['🎵 Chill stream', '🎙️ Talk show', '📻 Radio vibe', '🎧 DJ session'].map(function(tag) {
                  return (
                    <span key={tag} style={{ background: 'rgba(18,137,124,.12)', border: '1px solid rgba(18,137,124,.25)', borderRadius: 999, padding: '2px 8px', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--gold)' }}>
                      {tag}
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          {/* Private Room Toggle */}
          <div style={{ background: privateRoom ? 'rgba(var(--gold-rgb),.06)' : 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (privateRoom ? 'rgba(var(--gold-rgb),.4)' : 'var(--dim)'), borderRadius: 12, padding: '14px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <span style={{ fontSize: 16 }}>{privateRoom ? '🔒' : '🔓'}</span>
                  <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 15, color: privateRoom ? 'var(--gold)' : 'var(--text)' }}>Private Room</span>
                </div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', lineHeight: 1.5 }}>
                  {privateRoom
                    ? 'Invite-only. New viewers need your invite link; everyone already here can stay.'
                    : 'Currently public — anyone can discover and join your stream. Lock for invite-only.'}
                </div>
              </div>
              <button
                onClick={togglePrivateRoom}
                style={{ flexShrink: 0, width: 52, height: 28, borderRadius: 14, background: privateRoom ? 'var(--gold)' : 'var(--dim)', border: '2px solid ' + (privateRoom ? 'var(--gold)' : 'var(--dim)'), position: 'relative', cursor: 'pointer', transition: 'background .2s' }}>
                <div style={{ position: 'absolute', top: 3, left: privateRoom ? 26 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left .2s' }} />
              </button>
            </div>
            {privateRoom && (
              <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid rgba(var(--gold-rgb),.2)' }}>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--gold-ink)', marginBottom: 6 }}>INVITE LINK</div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <div style={{ flex: 1, fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--gold-ink)', background: 'rgba(var(--bg-rgb),.8)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 6, padding: '7px 10px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {inviteLink(inviteKey) || 'Getting your invite link…'}
                  </div>
                  <button
                    onClick={function() {
                      var link = inviteLink(inviteKey);
                      if (!link) return;
                      if (navigator.clipboard) { navigator.clipboard.writeText(link).catch(function() {}); }
                      if (addToast) addToast('Invite link copied — anyone with it can join', 'success');
                    }}
                    style={{ background: 'rgba(var(--gold-rgb),.15)', border: '1px solid rgba(var(--gold-rgb),.35)', borderRadius: 6, padding: '6px 12px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer', flexShrink: 0 }}>
                    📋 COPY
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Paywall Toggle */}
          <div style={{ background: paywallOn ? 'rgba(var(--gold-rgb),.06)' : 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (paywallOn ? 'rgba(var(--gold-rgb),.4)' : 'var(--dim)'), borderRadius: 12, padding: '14px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <span style={{ fontSize: 16 }}>💰</span>
                  <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 15, color: paywallOn ? 'var(--gold)' : 'var(--text)' }}>Paid Entry (Paywall)</span>
                </div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', lineHeight: 1.5 }}>
                  {paywallOn
                    ? 'Viewers pay $' + (Math.floor(paywallCents) / 100).toFixed(2) + ' to enter. You keep 90% — platform takes 10%.'
                    : 'Charge a ticket price to enter your room. You set the amount.'}
                </div>
              </div>
              <button
                onClick={togglePaywall}
                style={{ flexShrink: 0, width: 64, height: 40, borderRadius: 20, background: paywallOn ? 'var(--gold)' : 'var(--dim)', border: '2px solid ' + (paywallOn ? 'var(--gold)' : 'var(--dim)'), position: 'relative', cursor: 'pointer', transition: 'background .2s' }}>
                <div style={{ position: 'absolute', top: 3, left: paywallOn ? 27 : 3, width: 34, height: 34, borderRadius: '50%', background: '#fff', transition: 'left .2s' }} />
              </button>
            </div>
            <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid ' + (paywallOn ? 'rgba(var(--gold-rgb),.2)' : 'var(--surf)') }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 6 }}>ENTRY PRICE</div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', background: 'rgba(var(--bg-rgb),.8)', border: '1px solid ' + (paywallOn ? 'rgba(var(--gold-rgb),.3)' : 'var(--dim)'), borderRadius: 8, padding: '0 10px', flex: 1 }}>
                  <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 14, color: paywallOn ? 'var(--gold)' : 'var(--muted)', marginRight: 4 }}>$</span>
                  <input
                    value={paywallInput}
                    onChange={function(e) { setPaywallInput(e.target.value); }}
                    onBlur={savePaywallAmount}
                    onKeyDown={function(e) { if (e.key === 'Enter') { e.target.blur(); } }}
                    style={{ background: 'none', border: 'none', outline: 'none', color: 'var(--text)', fontFamily: "'DM Mono',monospace", fontSize: 12, width: '100%', padding: '9px 0' }}
                  />
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  {[1, 2, 5, 10].map(function(amt) {
                    var active = Math.floor(paywallCents) === amt * 100;
                    return (
                      <button
                        key={amt}
                        onClick={function() {
                          setPaywallCents(amt * 100);
                          setPaywallInput(amt.toFixed(2));
                          if (paywallOn && socket) socket.emit('room-paywall', { roomId: roomId, enabled: true, amountCents: amt * 100 });
                        }}
                        style={{ background: active ? 'rgba(var(--gold-rgb),.2)' : 'rgba(var(--surf-rgb),.6)', border: '1px solid ' + (active ? 'rgba(var(--gold-rgb),.4)' : 'var(--dim)'), borderRadius: 8, padding: '12px 14px', minHeight: 44, color: active ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
                        ${amt}
                      </button>
                    );
                  })}
                </div>
              </div>
              {paywallOn && (
                <div style={{ marginTop: 8, display: 'flex', justifyContent: 'space-between', fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)' }}>
                  <span>You receive: <span style={{ color: 'var(--gold-ink)' }}>${(Math.floor(paywallCents * CREATOR) / 100).toFixed(2)}</span></span>
                  <span>Platform: <span style={{ color: 'var(--muted)' }}>${((paywallCents - Math.floor(paywallCents * CREATOR)) / 100).toFixed(2)}</span></span>
                </div>
              )}
            </div>
          </div>

          {/* Host-only note */}
          {!isHost && (
            <div style={{ background: 'rgba(255,26,60,.05)', border: '1px solid rgba(255,26,60,.2)', borderRadius: 8, padding: '10px 12px', fontFamily: "'DM Mono',monospace", fontSize: 8, color: '#FF6B81', textAlign: 'center' }}>
              ⚠️ Only the host can change room settings
            </div>
          )}

        </div>
      )}
    </div>
  );
}
