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


var INVITE_TYPES  = ['LIVE COLLAB', 'PODCAST GUEST', 'WATCH PARTY', 'MUSIC SESSION', 'TOURNAMENT MATCH'];
var SPLIT_OPTIONS = ['50/50', '60/40', '70/30', 'host', 'guest'];

var CANNED_LINES = [
  'Great chemistry! Keep it going 🔥',
  'Should we do a giveaway?',
  'Chat is loving this collab!',
  'Let\'s plug each other\'s channels',
  'This is going viral 📈'
];

var TabBtn = function(props) {
  return (
    <button
      onClick={props.onSelect}
      style={{
        flex: 1,
        background: 'none',
        border: 'none',
        borderBottom: '2px solid ' + (props.active ? GOLD_H : 'transparent'),
        padding: '11px 0 9px 0',
        color: props.active ? GOLD_H : MUTED,
        fontFamily: fU,
        fontWeight: 700,
        fontSize: 13,
        letterSpacing: 1,
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        transition: 'color .15s'
      }}>
      {props.label}
      {props.badge > 0 && (
        <span style={{ background: BURG_H, color: '#fff', fontFamily: fM, fontSize: 8, fontWeight: 700, borderRadius: 999, padding: '1px 6px', minWidth: 16, textAlign: 'center' }}>
          {props.badge}
        </span>
      )}
    </button>
  );
}

export default function CollabTab({ addToast, isLive, userId, username, socket, roomId }) {
  var [requests,          setRequests]          = useState([]);
  var [section,           setSection]           = useState('requests');
  var [inviteMsg,         setInviteMsg]         = useState('');
  var [inviteType,        setInviteType]        = useState('LIVE COLLAB');
  var [inviteSplit,       setInviteSplit]       = useState('50/50');
  var [inviteTarget,      setInviteTarget]      = useState('');
  var [chatMsgs,          setChatMsgs]          = useState({});
  var [chatInputs,        setChatInputs]        = useState({});
  var [suggestedCreators, setSuggestedCreators] = useState([]);
  var [creatorQuery,      setCreatorQuery]      = useState('');

  var chatBoxRefs     = useRef({});
  var addToastRef     = useRef(addToast);
  addToastRef.current = addToast;

  /* ── Incoming collab-message / collab-request / collab-accept from socket ── */
  useEffect(function() {
    if (!socket) return;

    var onCollabMsg = function(data) {
      if (!data || !data.collabId) return;
      var ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setChatMsgs(function(prev) {
        var arr = (prev[data.collabId] || []).concat([{ from: data.from, text: data.text, ts: ts }]);
        var next = Object.assign({}, prev);
        next[data.collabId] = arr;
        return next;
      });
    }

    var onCollabRequest = function(data) {
      if (!data || !data.from) return;
      // Ignore echoes of our own requests
      if (username && data.from === username) return;
      var ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      var newReq = {
        id: 'live-' + (data.from || '') + '-' + data.ts,
        from: data.from,
        flag: '🌐',
        color: 'var(--gold-ink)',
        type: data.type || 'LIVE COLLAB',
        msg: data.message || '',
        time: ts,
        status: 'pending',
        split: data.split || '50/50',
      };
      setRequests(function(prev) {
        if (prev.some(function(r) { return r.id === newReq.id; })) return prev;
        return [newReq].concat(prev);
      });
      if (addToastRef.current) addToastRef.current('📩 Collab request from ' + data.from + '!', 'info');
    }

    var onCollabAccept = function(data) {
      if (!data) return;
      if (data.collabId) {
        setRequests(function(prev) {
          return prev.map(function(r) {
            return r.id === data.collabId ? Object.assign({}, r, { status: 'accepted' }) : r;
          });
        });
      }
      if (addToastRef.current) addToastRef.current('🤝 ' + (data.partner || data.from || 'Creator') + ' accepted collab!', 'success');
    }

    socket.on('collab-message', onCollabMsg);
    socket.on('collab-request', onCollabRequest);
    socket.on('collab-accept',  onCollabAccept);
    return function() {
      socket.off('collab-message', onCollabMsg);
      socket.off('collab-request', onCollabRequest);
      socket.off('collab-accept',  onCollabAccept);
    };
  }, [socket, username]);

  /* ── Load suggested creators on mount ── */
  useEffect(function() {
    fetch('/api/users/creators')
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (d && Array.isArray(d.creators)) setSuggestedCreators(d.creators);
      })
      .catch(function() {});
  }, []);

  /* ── Search creators by query (debounced) ── */
  var searchTimerRef = useRef(null);
  useEffect(function() {
    var q = creatorQuery.trim();
    if (!q || q.length < 2) return;
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(function() {
      fetch('/api/users/search?q=' + encodeURIComponent(q))
        .then(function(r) { return r.json(); })
        .then(function(d) {
          if (d && Array.isArray(d.users)) {
            setSuggestedCreators(d.users.map(function(u) {
              return { id: u.id, displayName: u.displayName, avatarUrl: u.avatarUrl, streamCount: 0 };
            }));
          }
        })
        .catch(function() {});
    }, 300);
    return function() { if (searchTimerRef.current) clearTimeout(searchTimerRef.current); };
  }, [creatorQuery]);

  /* ── Auto-scroll on new messages ── */
  useEffect(function() {
    var ids = Object.keys(chatBoxRefs.current);
    for (var i = 0; i < ids.length; i++) {
      var el = chatBoxRefs.current[ids[i]];
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    }
  }, [chatMsgs]);


  var sendChat = function(collabId, fromName) {
    var inputText = chatInputs[collabId] || '';
    if (!inputText) return;
    var ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    var msg = { from: 'you', text: inputText, ts: ts };
    setChatMsgs(function(prev) {
      var arr = (prev[collabId] || []).concat([msg]);
      var next = Object.assign({}, prev);
      next[collabId] = arr;
      return next;
    });
    setChatInputs(function(prev) {
      var next = Object.assign({}, prev);
      next[collabId] = '';
      return next;
    });
    if (socket && roomId) {
      socket.emit('collab-message', { roomId: roomId, collabId: collabId, fromUser: username || 'Host', toCreator: fromName || '', text: inputText });
    }
  }

  var acceptRequest = function(id) {
    var req = null;
    for (var i = 0; i < requests.length; i++) {
      if (requests[i].id === id) { req = requests[i]; break; }
    }
    setRequests(function(prev) {
      return prev.map(function(r) {
        if (r.id !== id) return r;
        return Object.assign({}, r, { status: 'accepted' });
      });
    });
    if (req) {
      addToast('🤝 Collab accepted with ' + req.from + '!', 'success');
      if (socket && roomId) {
        socket.emit('collab-accept', { roomId: roomId, fromUser: username || 'Host', collabId: id, partner: req.from });
      }
    }
  }

  var declineRequest = function(id) {
    setRequests(function(prev) {
      return prev.filter(function(r) { return r.id !== id; });
    });
  }

  var handleDecline = function(id) {
    declineRequest(id);
    addToast('👋 Collab declined', 'info');
  }

  var sendInvite = function(creator) {
    var target = creator ? (creator.displayName || creator.n) : inviteTarget.trim();
    if (!target) { addToast('Enter a creator username to invite', 'error'); return; }
    if (!inviteMsg) { addToast('Add an invite message first', 'error'); return; }
    if (socket && roomId) {
      socket.emit('collab-request', { roomId: roomId, fromUser: username || 'Host', toCreator: target, type: inviteType, message: inviteMsg, split: inviteSplit });
    }
    addToast('📨 Collab invite sent to ' + target + '!', 'success');
    setInviteMsg('');
    if (!creator) setInviteTarget('');
  }

  var activeCollabs = requests.filter(function(r) { return r.status === 'accepted'; });

  var pendingCount = requests.filter(function(r) { return r.status === 'pending'; }).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: BG1, overflow: 'hidden' }}>

      {/* Header */}
      <div style={{ padding: '12px 14px 0 14px', flexShrink: 0 }}>
        <div style={{ fontFamily: fD, fontSize: 20, color: TEXT, letterSpacing: 1.5 }}>COLLAB HUB</div>
        <div style={{ fontFamily: fM, fontSize: 9, color: MUTED, marginTop: 1, marginBottom: 12 }}>Creator-to-creator collaboration system</div>

        {/* Tab bar */}
        <div style={{ display: 'flex', borderBottom: '1px solid ' + BORDER }}>
          <TabBtn id="requests" label="REQUESTS" badge={pendingCount} active={section === 'requests'} onSelect={function() { setSection('requests'); }} />
          <TabBtn id="discover" label="DISCOVER" badge={0} active={section === 'discover'} onSelect={function() { setSection('discover'); }} />
          <TabBtn id="active"   label="ACTIVE"   badge={activeCollabs.length} active={section === 'active'} onSelect={function() { setSection('active'); }} />
        </div>
      </div>

      {/* Body */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '14px' }}>

        {/* ── REQUESTS tab ── */}
        {section === 'requests' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {requests.length === 0 && (
              <div style={{ textAlign: 'center', padding: '40px 20px', fontFamily: fM, fontSize: 11, color: MUTED }}>
                No collab requests at this time.
              </div>
            )}
            {requests.map(function(req) {
              var isPending = req.status === 'pending';
              return (
                <div
                  key={req.id}
                  style={{ background: FAINT, border: '1px solid ' + (isPending ? 'color-mix(in srgb,' + req.color + ' 27%,transparent)' : 'rgba(var(--gold-rgb),.2)'), borderRadius: 12, overflow: 'hidden' }}>

                  {/* Top accent bar */}
                  <div style={{ height: 3, background: 'linear-gradient(90deg,' + req.color + ',' + 'color-mix(in srgb,' + req.color + ' 27%,transparent))' }} />

                  <div style={{ padding: '14px 16px' }}>
                    {/* From row */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                      <div style={{ flexShrink: 0 }}>
                        <AvatarPortrait username={req.from} size={38} isLive={req.status === 'accepted'} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontFamily: fU, fontWeight: 700, fontSize: 14, color: TEXT }}>{req.from}</div>
                        <div style={{ fontFamily: fM, fontSize: 8, color: req.color, letterSpacing: 1 }}>{req.type}</div>
                      </div>
                      <div style={{ fontFamily: fM, fontSize: 8, color: MUTED, flexShrink: 0 }}>{req.time}</div>
                    </div>

                    {/* Message */}
                    <div style={{ fontFamily: fM, fontSize: 10, color: TEXT, background: 'rgba(var(--ink-rgb),.04)', border: '1px solid ' + BORDER, borderRadius: 7, padding: '9px 12px', marginBottom: 10, lineHeight: 1.5 }}>
                      "{req.msg}"
                    </div>

                    {/* Split badge */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: isPending ? 12 : 0 }}>
                      <span style={{ fontFamily: fM, fontSize: 8, color: MUTED, letterSpacing: 1 }}>SPLIT:</span>
                      <span style={{ fontFamily: fU, fontWeight: 700, fontSize: 11, color: GOLD_H, background: 'rgba(232,196,106,.1)', border: '1px solid rgba(232,196,106,.3)', borderRadius: 5, padding: '2px 8px' }}>
                        {req.split}
                      </span>
                    </div>

                    {/* Actions */}
                    {isPending ? (
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          onClick={function() { acceptRequest(req.id); }}
                          style={{ flex: 1, background: 'linear-gradient(135deg,rgba(var(--gold-rgb),.18),rgba(var(--gold-rgb),.08))', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 8, padding: '9px 0', color: 'var(--gold-ink)', fontFamily: fU, fontWeight: 700, fontSize: 13, cursor: 'pointer', letterSpacing: 1 }}>
                          ✓ ACCEPT
                        </button>
                        <button
                          onClick={function() { handleDecline(req.id); }}
                          style={{ flex: 1, background: 'rgba(var(--ink-rgb),.04)', border: '1px solid ' + BORDER, borderRadius: 8, padding: '9px 0', color: MUTED, fontFamily: fU, fontWeight: 700, fontSize: 13, cursor: 'pointer', letterSpacing: 1 }}>
                          ✕ DECLINE
                        </button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 8, padding: '9px 14px' }}>
                        <div style={{ width: 7, height: 7, borderRadius: '50%', background: TEAL_H, boxShadow: '0 0 6px ' + TEAL_H }} />
                        <span style={{ fontFamily: fU, fontWeight: 700, fontSize: 12, color: 'var(--gold-ink)', letterSpacing: 1 }}>
                          COLLAB ACTIVE — {req.split} SPLIT
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── DISCOVER tab ── */}
        {section === 'discover' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

            {/* Config panel */}
            <div style={{ background: FAINT, border: '1px solid ' + BORDER, borderRadius: 12, padding: '14px 16px' }}>
              <div style={{ fontFamily: fD, fontSize: 13, color: MUTED, letterSpacing: 1.5, marginBottom: 10 }}>COLLAB TYPE</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
                {INVITE_TYPES.map(function(t) {
                  var isActive = inviteType === t;
                  return (
                    <button
                      key={t}
                      onClick={function() { setInviteType(t); }}
                      style={{ background: isActive ? 'rgba(232,196,106,.14)' : 'rgba(var(--ink-rgb),.04)', border: '1px solid ' + (isActive ? 'rgba(232,196,106,.5)' : BORDER), borderRadius: 7, padding: '6px 12px', color: isActive ? GOLD_H : MUTED, fontFamily: fU, fontWeight: 700, fontSize: 11, cursor: 'pointer', letterSpacing: 1 }}>
                      {t}
                    </button>
                  );
                })}
              </div>

              <div style={{ fontFamily: fD, fontSize: 13, color: MUTED, letterSpacing: 1.5, marginBottom: 10 }}>REVENUE SPLIT</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
                {SPLIT_OPTIONS.map(function(s) {
                  var isActive = inviteSplit === s;
                  return (
                    <button
                      key={s}
                      onClick={function() { setInviteSplit(s); }}
                      style={{ background: isActive ? 'rgba(var(--gold-rgb),.12)' : 'rgba(var(--ink-rgb),.04)', border: '1px solid ' + (isActive ? 'rgba(var(--gold-rgb),.4)' : BORDER), borderRadius: 7, padding: '6px 12px', color: isActive ? TEAL_H : MUTED, fontFamily: fU, fontWeight: 700, fontSize: 11, cursor: 'pointer', letterSpacing: 1 }}>
                      {s}
                    </button>
                  );
                })}
              </div>

              <div style={{ fontFamily: fD, fontSize: 13, color: MUTED, letterSpacing: 1.5, marginBottom: 8 }}>INVITE MESSAGE</div>
              <textarea
                value={inviteMsg}
                onChange={function(e) { setInviteMsg(e.target.value); }}
                placeholder="Write a short message to the creator..."
                rows={3}
                style={{ width: '100%', background: 'rgba(var(--ink-rgb),.04)', border: '1px solid ' + BORDER, borderRadius: 8, padding: '10px 12px', color: TEXT, fontFamily: fM, fontSize: 11, resize: 'none', outline: 'none', boxSizing: 'border-box', lineHeight: 1.5 }}
              />
            </div>

            {/* Direct invite by username */}
            <div style={{ background: FAINT, border: '1px solid ' + BORDER, borderRadius: 12, padding: '14px 16px' }}>
              <div style={{ fontFamily: fD, fontSize: 13, color: MUTED, letterSpacing: 1.5, marginBottom: 10 }}>DIRECT INVITE</div>
              <div style={{ fontFamily: fM, fontSize: 9, color: MUTED, marginBottom: 10, lineHeight: 1.5 }}>
                Know the creator's username? Send them a collab invite directly.
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  value={inviteTarget}
                  onChange={function(e) { setInviteTarget(e.target.value); }}
                  onKeyDown={function(e) { if (e.key === 'Enter') sendInvite(null); }}
                  placeholder="@username"
                  style={{ flex: 1, background: 'rgba(var(--ink-rgb),.04)', border: '1px solid ' + BORDER, borderRadius: 8, padding: '9px 12px', color: TEXT, fontFamily: fM, fontSize: 11, outline: 'none' }}
                />
                <button
                  onClick={function() { sendInvite(null); }}
                  style={{ background: (inviteTarget.trim() && inviteMsg) ? 'linear-gradient(135deg,' + BURG + ',' + BURG_H + ')' : 'rgba(var(--ink-rgb),.04)', border: '1px solid ' + ((inviteTarget.trim() && inviteMsg) ? 'color-mix(in srgb,' + BURG_H + ' 53%,transparent)' : BORDER), borderRadius: 8, padding: '9px 16px', color: (inviteTarget.trim() && inviteMsg) ? GOLD_H : MUTED, fontFamily: fU, fontWeight: 700, fontSize: 12, cursor: (inviteTarget.trim() && inviteMsg) ? 'pointer' : 'default', letterSpacing: 1, flexShrink: 0 }}>
                  SEND
                </button>
              </div>
            </div>

            {/* Creator search + list */}
            <div style={{ fontFamily: fD, fontSize: 13, color: MUTED, letterSpacing: 1.5, marginBottom: 8 }}>SUGGESTED CREATORS</div>
            <input
              value={creatorQuery}
              onChange={function(e) { setCreatorQuery(e.target.value); }}
              placeholder="Search creators by name..."
              style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(var(--ink-rgb),.04)', border: '1px solid ' + BORDER, borderRadius: 8, padding: '8px 12px', color: TEXT, fontFamily: fM, fontSize: 11, outline: 'none', marginBottom: 10 }}
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {suggestedCreators.length === 0 && (
                <div style={{ textAlign: 'center', padding: '14px 12px', color: MUTED, fontFamily: fM, fontSize: 10 }}>No creators found</div>
              )}
              {suggestedCreators.map(function(creator) {
                return (
                  <div
                    key={creator.id}
                    style={{ display: 'flex', alignItems: 'center', gap: 12, background: FAINT, border: '1px solid ' + BORDER, borderRadius: 11, padding: '12px 14px', overflow: 'hidden' }}>
                    <div style={{ flexShrink: 0 }}>
                      <AvatarPortrait username={creator.displayName || creator.n || ''} size={40} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontFamily: fU, fontWeight: 700, fontSize: 14, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{creator.displayName || creator.n || 'Creator'}</div>
                      {creator.streamCount > 0 && (
                        <div style={{ fontFamily: fM, fontSize: 9, color: MUTED, marginTop: 2 }}>{creator.streamCount} stream{creator.streamCount !== 1 ? 's' : ''}</div>
                      )}
                    </div>
                    <button
                      onClick={function() { sendInvite(creator); }}
                      style={{ background: inviteMsg ? 'linear-gradient(135deg,' + BURG + ',' + BURG_H + ')' : 'rgba(var(--ink-rgb),.05)', border: '1px solid ' + (inviteMsg ? 'color-mix(in srgb,' + BURG_H + ' 53%,transparent)' : BORDER), borderRadius: 8, padding: '8px 14px', color: inviteMsg ? GOLD_H : MUTED, fontFamily: fU, fontWeight: 700, fontSize: 11, cursor: inviteMsg ? 'pointer' : 'default', letterSpacing: 1, flexShrink: 0 }}>
                      INVITE
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── ACTIVE tab ── */}
        {section === 'active' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {activeCollabs.length === 0 && (
              <div style={{ textAlign: 'center', padding: '48px 20px' }}>
                <div style={{ fontSize: 36, marginBottom: 12 }}>🤝</div>
                <div style={{ fontFamily: fU, fontWeight: 700, fontSize: 15, color: MUTED, letterSpacing: 1, marginBottom: 6 }}>No active collabs</div>
                <div style={{ fontFamily: fM, fontSize: 10, color: MUTED }}>Accept a request or send an invite!</div>
              </div>
            )}
            {activeCollabs.map(function(req) {
              var msgs = chatMsgs[req.id] || [];
              var inputVal = chatInputs[req.id] || '';
              return (
                <div
                  key={req.id}
                  style={{ background: FAINT, border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 12, overflow: 'hidden' }}>

                  <div style={{ height: 3, background: 'linear-gradient(90deg,' + TEAL_H + ',rgba(var(--gold-rgb),.2))' }} />

                  <div style={{ padding: '14px 16px' }}>
                    {/* Header row */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                      <div style={{ flexShrink: 0 }}>
                        <AvatarPortrait username={req.from} size={40} isLive={true} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontFamily: fU, fontWeight: 700, fontSize: 14, color: TEXT }}>{req.from}</div>
                        <div style={{ fontFamily: fM, fontSize: 8, color: req.color, letterSpacing: 1 }}>{req.type}</div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 999, padding: '3px 10px', flexShrink: 0 }}>
                        <div style={{ width: 6, height: 6, borderRadius: '50%', background: TEAL_H, boxShadow: '0 0 6px ' + TEAL_H }} />
                        <span style={{ fontFamily: fU, fontWeight: 700, fontSize: 9, color: 'var(--gold-ink)', letterSpacing: 1 }}>ACTIVE</span>
                      </div>
                    </div>

                    {/* Split info */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                      <span style={{ fontFamily: fM, fontSize: 8, color: MUTED, letterSpacing: 1 }}>SPLIT:</span>
                      <span style={{ fontFamily: fU, fontWeight: 700, fontSize: 11, color: GOLD_H, background: 'rgba(232,196,106,.1)', border: '1px solid rgba(232,196,106,.3)', borderRadius: 5, padding: '2px 8px' }}>
                        {req.split}
                      </span>
                    </div>

                    {/* Message */}
                    <div style={{ fontFamily: fM, fontSize: 10, color: TEXT, background: 'rgba(var(--ink-rgb),.04)', border: '1px solid ' + BORDER, borderRadius: 7, padding: '9px 12px', marginBottom: 12, lineHeight: 1.5 }}>
                      "{req.msg}"
                    </div>

                    {/* Action buttons */}
                    <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                      <button
                        onClick={function() {
                          var shareUrl = window.location.origin + (roomId ? '?room=' + encodeURIComponent(roomId) : '');
                          if (navigator.clipboard) {
                            navigator.clipboard.writeText(shareUrl).catch(function() {});
                          }
                          if (socket && roomId) {
                            socket.emit('collab-message', { roomId: roomId, collabId: req.id, fromUser: username || 'Host', toCreator: req.from, text: '🔗 Tune in: ' + shareUrl });
                          }
                          addToast('📡 Stream link copied & shared to collab!', 'success');
                        }}
                        style={{ flex: 1, background: 'linear-gradient(135deg,rgba(var(--gold-rgb),.16),rgba(var(--gold-rgb),.07))', border: '1px solid rgba(var(--gold-rgb),.35)', borderRadius: 8, padding: '9px 0', color: 'var(--gold-ink)', fontFamily: fU, fontWeight: 700, fontSize: 13, cursor: 'pointer', letterSpacing: 1 }}>
                        📡 SHARE STREAM
                      </button>
                      <button
                        onClick={function() { declineRequest(req.id); addToast('👋 Collab ended', 'info'); }}
                        style={{ flex: 1, background: 'rgba(var(--ink-rgb),.04)', border: '1px solid ' + BORDER, borderRadius: 8, padding: '9px 0', color: MUTED, fontFamily: fU, fontWeight: 700, fontSize: 13, cursor: 'pointer', letterSpacing: 1 }}>
                        ✕ END COLLAB
                      </button>
                    </div>

                    {/* Mini chat panel */}
                    <div
                      ref={function(el) { chatBoxRefs.current[req.id] = el; }}
                      style={{ maxHeight: 120, overflowY: 'auto', background: 'rgba(var(--bg-rgb),.7)', border: '1px solid rgba(var(--gold-rgb),.12)', borderRadius: 8, padding: 8, marginBottom: 8 }}>
                      {msgs.length === 0 && (
                        <div style={{ fontFamily: fM, fontSize: 9, color: MUTED, textAlign: 'center', padding: '8px 0' }}>
                          No messages yet — say hi!
                        </div>
                      )}
                      {msgs.map(function(m, idx) {
                        var fromColor = m.from === 'you' ? TEAL_H : req.color;
                        return (
                          <div key={(m.ts || '') + ':' + (m.from || '') + ':' + idx} style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 5, lineHeight: 1.4 }}>
                            <span style={{ fontFamily: fM, fontSize: 8, color: MUTED, flexShrink: 0 }}>{m.ts}</span>
                            <span style={{ fontFamily: fU, fontWeight: 700, fontSize: 11, color: fromColor, flexShrink: 0 }}>{m.from}</span>
                            <span style={{ fontFamily: fM, fontSize: 10, color: TEXT }}>{m.text}</span>
                          </div>
                        );
                      })}
                    </div>

                    {/* Chat input row */}
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type="text"
                        value={inputVal}
                        onChange={function(e) {
                          var val = e.target.value;
                          setChatInputs(function(prev) {
                            var next = Object.assign({}, prev);
                            next[req.id] = val;
                            return next;
                          });
                        }}
                        onKeyDown={function(e) {
                          if (e.key === 'Enter') { sendChat(req.id, req.from); }
                        }}
                        placeholder={'Message ' + req.from + '…'}
                        style={{ flex: 1, background: 'rgba(var(--ink-rgb),.05)', border: '1px solid rgba(var(--gold-rgb),.18)', borderRadius: 7, padding: '7px 10px', color: TEXT, fontFamily: fM, fontSize: 10, outline: 'none' }}
                      />
                      <button
                        onClick={function() { sendChat(req.id, req.from); }}
                        style={{ background: 'linear-gradient(135deg,rgba(var(--gold-rgb),.22),rgba(var(--gold-rgb),.10))', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 7, padding: '7px 13px', color: 'var(--gold-ink)', fontFamily: fU, fontWeight: 700, fontSize: 11, cursor: 'pointer', letterSpacing: 1, flexShrink: 0 }}>
                        SEND
                      </button>
                    </div>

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
