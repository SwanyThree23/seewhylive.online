import React, { useState, useEffect, useRef } from 'react';
import AvatarPortrait from './AvatarPortrait.jsx';

function _authHeaders(extra) {
  var tok = localStorage.getItem('sw_token') || '';
  var h = tok ? { 'Authorization': 'Bearer ' + tok } : {};
  return Object.assign(h, extra || {});
}

var DEFAULT_BANNED = ['spam', 'scam', 'hate', 'slur', 'flood', 'bot', 'phishing'];

var RULE_PRESETS = [
  { id: 'caps',    label: 'ALL CAPS FLOOD',   desc: 'Block msgs >80% uppercase',        enabled: true,  sev: 'HIGH' },
  { id: 'repeat',  label: 'REPEAT CHARS',      desc: 'Block msgs with 5+ same chars',    enabled: true,  sev: 'MED'  },
  { id: 'links',   label: 'EXTERNAL LINKS',    desc: 'Strip http/https links from chat', enabled: false, sev: 'HIGH' },
  { id: 'emoji',   label: 'EMOJI SPAM',        desc: 'Limit >10 emojis per message',     enabled: true,  sev: 'LOW'  },
  { id: 'slow',    label: 'SLOW MODE (10s)',   desc: 'Rate-limit msgs per user',         enabled: false, sev: 'MED'  },
  { id: 'newacct', label: 'NEW ACCOUNTS',      desc: 'Hold msgs from accts <7 days',    enabled: false, sev: 'LOW'  },
];

var SEV_COLORS = { HIGH: '#FF1A3C', MED: 'var(--gold)', LOW: 'var(--muted)' };

var ACTION_COLORS = { blocked: '#FF1A3C', stripped: 'var(--gold)', held: 'var(--gold)', passed: 'var(--gold)' };

var VIEWS = [
  { id: 'rules',   label: 'RULES'   },
  { id: 'flags',   label: 'FLAGGED' },
  { id: 'words',   label: 'WORDS'   },
  { id: 'banned',  label: 'BANNED'  },
  { id: 'log',     label: 'LOG'     },
];

export default function GuardianTab({ addToast, isLive, chat, socket, roomId }) {
  var [view, setView]           = useState('rules');
  var [rules, setRules]         = useState(function() {
    try { var s = localStorage.getItem('sw_guardian_rules'); if (s) return JSON.parse(s); } catch(e) {}
    return RULE_PRESETS;
  });
  var [flags, setFlags]         = useState([]);
  var [banned, setBanned]       = useState(function() {
    try { var s = localStorage.getItem('sw_guardian_banned'); if (s) return JSON.parse(s); } catch(e) {}
    return DEFAULT_BANNED;
  });
  var [wordMeta, setWordMeta]   = useState({});
  var [newWord, setNewWord]     = useState('');
  var [guardLog, setGuardLog]   = useState([]);
  var [guardOn, setGuardOn]     = useState(true);
  var [blocked, setBlocked]     = useState(0);
  var [allowed, setAllowed]     = useState(0);
  var [bannedUsers, setBannedUsers] = useState([]);
  var [shadowBanned, setShadowBanned] = useState({});
  var [subscriberOnly, setSubscriberOnly] = useState(false);
  var logRef = useRef(null);
  var lockdownFiredRef = useRef(false);
  var addToastRef      = useRef(addToast);
  addToastRef.current  = addToast;

  var total = blocked + allowed;
  var blockRate = total > 0 ? Math.floor((blocked / total) * 100) : 0;

  // Real-time unban + remote mod-rules sync
  useEffect(function() {
    if (!socket) return;
    var onUserUnbanned = function(data) {
      if (!data || !data.username) return;
      setBannedUsers(function(prev) { return prev.filter(function(u) { return u !== data.username; }); });
      if (addToastRef.current) addToastRef.current('✅ ' + data.username + ' unbanned', 'success');
    }
    var onModRulesUpdated = function(data) {
      if (!data || !Array.isArray(data.rules)) return;
      setRules(function(prev) {
        return prev.map(function(r) {
          var updated = data.rules.find(function(u) { return u.id === r.id; });
          return updated ? Object.assign({}, r, { enabled: updated.enabled }) : r;
        });
      });
    }
    socket.on('user-unbanned',   onUserUnbanned);
    socket.on('mod-rules-updated', onModRulesUpdated);
    return function() {
      socket.off('user-unbanned',   onUserUnbanned);
      socket.off('mod-rules-updated', onModRulesUpdated);
    };
  }, [socket]);

  useEffect(function() {
    try { localStorage.setItem('sw_guardian_rules', JSON.stringify(rules)); } catch(e) {}
    if (socket && roomId) {
      socket.emit('mod-rules', { roomId: roomId, rules: rules });
      var slowRule = rules.find(function(r) { return r.id === 'slow'; });
      if (slowRule) {
        socket.emit('set-slow-mode', { roomId: roomId, seconds: slowRule.enabled ? 10 : 0 });
      }
    }
  }, [rules]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(function() {
    try { localStorage.setItem('sw_guardian_banned', JSON.stringify(banned)); } catch(e) {}
  }, [banned]);

  useEffect(function() {
    if (!roomId) return;
    fetch('/api/moderation/word-filters?creatorId=' + roomId, { headers: _authHeaders() })
      .then(function(r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function(data) {
        if (data && Array.isArray(data.filters)) {
          var apiWords = data.filters.map(function(f) { return f.word; });
          var meta = {};
          data.filters.forEach(function(f) { meta[f.word] = f.id; });
          setWordMeta(meta);
          setBanned(function(prev) {
            var merged = prev.slice();
            apiWords.forEach(function(w) {
              if (merged.indexOf(w) === -1) merged.push(w);
            });
            return merged;
          });
        }
      })
      .catch(function() { if (addToast) addToast('Failed to load word filters', 'error'); });
  }, [roomId]);


  useEffect(function() {
    if (!guardOn || !isLive) { lockdownFiredRef.current = false; return; }
    if (blockRate < 10) { lockdownFiredRef.current = false; return; }
    if (blockRate >= 15 && !lockdownFiredRef.current) {
      lockdownFiredRef.current = true;
      setRules(function(prev) {
        return prev.map(function(r) {
          return r.id === 'slow' ? Object.assign({}, r, { enabled: true }) : r;
        });
      });
      if (addToastRef.current) addToastRef.current('LOCKDOWN: Slow Mode auto-enabled (block rate ' + blockRate + '%)', 'error');
    }
  }, [blockRate, guardOn, isLive]);

  var lastChatLen = useRef(0);
  useEffect(function() {
    if (!guardOn || !chat || chat.length === 0) { lastChatLen.current = 0; return; }
    var newMsgs = chat.slice(lastChatLen.current);
    lastChatLen.current = chat.length;
    if (newMsgs.length === 0) return;
    newMsgs.forEach(function(msg) {
      if (msg.isSystem) return;
      var rawText = msg.text || msg.message || '';
      var text    = rawText.toLowerCase();
      var user    = msg.username || msg.userId || 'unknown';

      var violation = null;

      var matchedBan = banned.find(function(b) { return text.indexOf(b.toLowerCase()) !== -1; });
      if (matchedBan) {
        violation = { reason: 'Banned word: ' + matchedBan, action: 'BLOCKED', ruleId: 'banned' };
      }

      if (!violation) {
        var capsRule = rules.find(function(r) { return r.id === 'caps' && r.enabled; });
        if (capsRule && rawText.length >= 8) {
          var upperCount = (rawText.match(/[A-Z]/g) || []).length;
          var letterCount = (rawText.match(/[A-Za-z]/g) || []).length;
          if (letterCount > 0 && (upperCount / letterCount) > 0.8) {
            violation = { reason: 'ALL CAPS FLOOD', action: 'BLOCKED', ruleId: 'caps' };
          }
        }
      }

      if (!violation) {
        var emojiRule = rules.find(function(r) { return r.id === 'emoji' && r.enabled; });
        if (emojiRule) {
          var emojiMatches = rawText.match(/\p{Emoji}/gu) || [];
          if (emojiMatches.length > 10) {
            violation = { reason: 'EMOJI SPAM (' + emojiMatches.length + ')', action: 'BLOCKED', ruleId: 'emoji' };
          }
        }
      }

      if (!violation) {
        var repeatRule = rules.find(function(r) { return r.id === 'repeat' && r.enabled; });
        if (repeatRule && /(.)\1{4,}/.test(rawText)) {
          violation = { reason: 'REPEAT CHARS', action: 'BLOCKED', ruleId: 'repeat' };
        }
      }

      var now = new Date();
      var ts = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0') + ':' + String(now.getSeconds()).padStart(2, '0');

      if (violation) {
        setGuardLog(function(prev) { return [ts + '  ' + violation.action + '  ' + user + ' — ' + violation.reason].concat(prev.slice(0, 29)); });
        setBlocked(function(n) { return n + 1; });
        setFlags(function(prev) { return [{ id: 'live_' + Date.now(), user: user, msg: rawText.slice(0, 80), rule: violation.reason, ts: ts, action: violation.action.toLowerCase() }].concat(prev.slice(0, 19)); });
        if (socket && roomId && violation.ruleId !== 'emoji') {
          socket.emit('mute-user', { roomId: roomId, targetUser: user, reason: violation.reason });
        }
        if (addToastRef.current) addToastRef.current('Guardian: ' + violation.action + ' — ' + user + ' (' + violation.reason + ')', 'error');
      } else {
        setAllowed(function(n) { return n + 1; });
      }
    });
  }, [chat, guardOn, banned, rules, socket, roomId]);

  var toggleRule = function(id) {
    setRules(function(prev) {
      return prev.map(function(r) {
        return r.id === id ? Object.assign({}, r, { enabled: !r.enabled }) : r;
      });
    });
    addToast('Rule updated', 'success');
  }

  var dismissFlag = function(id) {
    setFlags(function(prev) { return prev.filter(function(f) { return f.id !== id; }); });
    addToast('Flag dismissed', 'success');
  }

  var banUserFromFlag = function(f) {
    setBannedUsers(function(prev) {
      return prev.concat([{ username: f.user, userId: f.userId || f.user, reason: f.reason || f.rule || 'Banned by creator', ts: f.ts }]);
    });
    setFlags(function(prev) { return prev.filter(function(x) { return x.id !== f.id; }); });
    if (addToast) addToast('User ' + f.user + ' banned', 'error');
    if (socket && roomId) {
      socket.emit('ban-user', { roomId: roomId, userId: f.userId || f.user });
    }
    fetch('/api/moderation/ban', {
      method: 'POST',
      headers: _authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        creatorId: roomId,
        bannedUserId: f.userId || f.user,
        bannedUsername: f.user,
        reason: f.reason || f.rule || 'Banned by creator'
      })
    }).then(function(r) {
      if (!r.ok && addToast) addToast('Ban not saved to server — will not persist after reconnect', 'error');
    }).catch(function() {
      if (addToast) addToast('Ban not saved to server — will not persist after reconnect', 'error');
    });
  }

  var banUser = function(user) {
    addToast(user + ' banned', 'error');
    setFlags(function(prev) { return prev.filter(function(f) { return f.user !== user; }); });
  }

  var shadowBanUser = function(userId, username) {
    setShadowBanned(function(prev) {
      var next = Object.assign({}, prev);
      next[userId] = true;
      return next;
    });
    if (addToast) addToast(username + ' shadow banned', 'success');
    fetch('/api/moderation/shadow-ban', {
      method: 'POST',
      headers: _authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ userId: userId, reason: 'Shadow banned by creator' })
    }).then(function(r) {
      if (!r.ok && addToast) addToast('Shadow ban not saved to server — will not persist after reconnect', 'error');
    }).catch(function() {
      if (addToast) addToast('Shadow ban not saved to server — will not persist after reconnect', 'error');
    });
  }

  var addWord = function() {
    var w = newWord.trim().toLowerCase();
    if (!w || banned.indexOf(w) !== -1) return;
    setBanned(function(prev) { return prev.concat([w]); });
    setNewWord('');
    if (roomId) {
      fetch('/api/moderation/word-filters', {
        method: 'POST',
        headers: _authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ word: w, creatorId: roomId })
      })
        .then(function(r) {
          if (!r.ok) return r.json().then(function(d) { throw new Error((d && d.error) || 'Save failed'); });
          return r.json();
        })
        .then(function(data) {
          if (data && data.filter && data.filter.id) {
            setWordMeta(function(prev) {
              var next = Object.assign({}, prev);
              next[w] = data.filter.id;
              return next;
            });
          }
          if (addToast) addToast('"' + w + '" added to ban list', 'success');
        })
        .catch(function(err) {
          setBanned(function(prev) { return prev.filter(function(x) { return x !== w; }); });
          if (addToast) addToast((err && err.message) ? err.message : 'Failed to add word filter', 'error');
        });
    } else {
      if (addToast) addToast('"' + w + '" added to ban list', 'success');
    }
  }

  var removeWord = function(w) {
    var wordId = wordMeta[w];
    setBanned(function(prev) { return prev.filter(function(x) { return x !== w; }); });
    addToast('"' + w + '" removed', 'success');
    if (wordId) {
      fetch('/api/moderation/word-filters/' + wordId, { method: 'DELETE', headers: _authHeaders() }).catch(function() { if (addToast) addToast('Failed to remove word filter', 'error'); });
    }
  }

  var toggleSubscriberOnly = function() {
    var next = !subscriberOnly;
    setSubscriberOnly(next);
    fetch('/api/moderation/subscriber-only', {
      method: 'POST',
      headers: _authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ roomId: roomId, enabled: next })
    }).catch(function() { if (addToast) addToast('Failed to update subscriber-only mode', 'error'); });
    if (socket && roomId) {
      socket.emit('subscriber-only-changed', { roomId: roomId, enabled: next });
    }
    if (addToast) addToast('Subscriber-only mode ' + (next ? 'enabled' : 'disabled'), 'success');
  }

  return (
    <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: 430 }}>

      {/* MODERATION STATS PANEL */}
      <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid rgba(var(--ink-rgb),.07)', borderRadius: 10, padding: '10px 14px' }}>
        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)', letterSpacing: 2, marginBottom: 8 }}>MODERATION STATS</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          {[
            ['MESSAGES SCANNED', String(allowed + blocked), 'var(--text)'],
            ['BLOCKED',          String(blocked),           '#FF1A3C'],
            ['BLOCK RATE',       blockRate + '%',           'var(--gold)'],
            ['WORD FILTERS',     String(banned.length),     'var(--gold)'],
          ].map(function(row) {
            return (
              <div key={row[0]} style={{ background: 'rgba(var(--bg-rgb),.6)', border: '1px solid rgba(var(--ink-rgb),.05)', borderRadius: 6, padding: '6px 10px' }}>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6.5, color: 'var(--muted)', marginBottom: 2 }}>{row[0]}</div>
                <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 16, color: row[2] }}>{row[1]}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* SUBSCRIBER-ONLY MODE */}
      <div style={{ background: subscriberOnly ? 'rgba(var(--gold-rgb),.1)' : 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (subscriberOnly ? 'rgba(var(--gold-rgb),.4)' : 'rgba(var(--ink-rgb),.07)'), borderRadius: 10, padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: subscriberOnly ? 'var(--gold)' : 'var(--text)' }}>SUBSCRIBER-ONLY CHAT</div>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)', marginTop: 2 }}>Only active subscribers can chat</div>
        </div>
        <button
          onClick={toggleSubscriberOnly}
          style={{ background: subscriberOnly ? 'rgba(var(--gold-rgb),.25)' : 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (subscriberOnly ? 'var(--gold)' : 'var(--dim)'), borderRadius: 20, padding: '5px 14px', color: subscriberOnly ? 'var(--gold)' : 'var(--muted)', fontFamily: "'DM Mono',monospace", fontSize: 9, cursor: 'pointer', flexShrink: 0 }}>
          {subscriberOnly ? 'ON' : 'OFF'}
        </button>
      </div>

      {/* Header */}
      <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 10, height: 10, borderRadius: '50%', background: guardOn ? 'var(--gold)' : 'var(--muted)', boxShadow: guardOn ? '0 0 8px var(--gold)' : 'none' }} />
          <div>
            <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 14, color: 'var(--text)' }}>GUARDIAN AI</div>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)' }}>{guardOn ? 'ACTIVE — monitoring chat' : 'PAUSED'}</div>
          </div>
        </div>
        <button
          onClick={function() { setGuardOn(function(v) { return !v; }); addToast('Guardian ' + (guardOn ? 'paused' : 'activated'), guardOn ? 'error' : 'success'); }}
          style={{ background: guardOn ? 'rgba(var(--gold-rgb),.15)' : 'rgba(var(--gold-rgb),.1)', border: '1px solid ' + (guardOn ? 'color-mix(in srgb,var(--gold) 27%,transparent)' : 'color-mix(in srgb,var(--gold) 27%,transparent)'), borderRadius: 6, padding: '5px 12px', color: guardOn ? 'var(--gold)' : 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer' }}>
          {guardOn ? 'PAUSE' : 'ACTIVATE'}
        </button>
      </div>

      {/* Lockdown alert */}
      {guardOn && isLive && blockRate >= 15 && (
        <div style={{ background: 'rgba(255,26,60,.12)', border: '1px solid rgba(255,26,60,.4)', borderRadius: 8, padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 13, color: '#FF1A3C', letterSpacing: 1 }}>&#x26A0; LOCKDOWN</span>
          <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: '#FF6B81' }}>High block rate — Slow Mode auto-enabled</span>
        </div>
      )}

      {/* Stats row */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
        {[
          ['ALLOWED',   String(allowed),    'var(--gold)'],
          ['BLOCKED',   String(blocked),    '#FF1A3C'],
          ['BLOCK RATE', blockRate + '%',   'var(--gold)'],
        ].map(function(row) {
          return (
            <div key={row[0]} style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 8, padding: '8px 10px', textAlign: 'center' }}>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', marginBottom: 3 }}>{row[0]}</div>
              <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 18, color: row[2] }}>{row[1]}</div>
            </div>
          );
        })}
      </div>

      {/* View tabs */}
      <div style={{ display: 'flex', background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 8, overflow: 'hidden' }}>
        {VIEWS.map(function(v) {
          var active = view === v.id;
          return (
            <button
              key={v.id}
              onClick={function() { setView(v.id); }}
              style={{ flex: 1, padding: '7px 0', background: active ? 'rgba(128,0,32,.3)' : 'transparent', border: 'none', borderBottom: active ? '2px solid var(--gold)' : '2px solid transparent', color: active ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer', position: 'relative' }}>
              {v.label}
              {v.id === 'flags' && flags.length > 0 && (
                <span style={{ position: 'absolute', top: 2, right: 6, background: '#FF1A3C', borderRadius: 999, width: 14, height: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'DM Mono',monospace", fontSize: 7, color: '#fff', fontWeight: 700 }}>{flags.length}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* RULES view */}
      {view === 'rules' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rules.map(function(r) {
            return (
              <div key={r.id} style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (r.enabled ? 'color-mix(in srgb,var(--gold) 13%,transparent)' : 'var(--dim)'), borderRadius: 8, padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, color: r.enabled ? 'var(--text)' : 'var(--muted)' }}>{r.label}</div>
                    <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 6.5, color: SEV_COLORS[r.sev], background: 'color-mix(in srgb,' + SEV_COLORS[r.sev] + ' 9%,transparent)', border: '1px solid ' + 'color-mix(in srgb,' + SEV_COLORS[r.sev] + ' 27%,transparent)', borderRadius: 3, padding: '1px 4px', letterSpacing: 0.5 }}>{r.sev}</span>
                  </div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)' }}>{r.desc}</div>
                </div>
                <button
                  onClick={function() { toggleRule(r.id); }}
                  style={{ background: r.enabled ? 'rgba(var(--gold-rgb),.2)' : 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (r.enabled ? 'var(--gold)' : 'var(--dim)'), borderRadius: 20, padding: '4px 10px', color: r.enabled ? 'var(--gold)' : 'var(--muted)', fontFamily: "'DM Mono',monospace", fontSize: 9, cursor: 'pointer', flexShrink: 0 }}>
                  {r.enabled ? 'ON' : 'OFF'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* FLAGGED view */}
      {view === 'flags' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {flags.length === 0 && (
            <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 8, padding: '16px', textAlign: 'center', fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--muted)' }}>No flagged messages</div>
          )}
          {flags.map(function(f) {
            return (
              <div key={f.id} style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + ('color-mix(in srgb,' + (ACTION_COLORS[f.action] || 'var(--dim)') + ' 20%,transparent)'), borderRadius: 8, padding: '8px 12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <AvatarPortrait username={f.user} size={30} />
                    <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, color: 'var(--text)' }}>{f.user}</div>
                  </div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: ACTION_COLORS[f.action] || 'var(--muted)', background: ('color-mix(in srgb,' + (ACTION_COLORS[f.action] || 'var(--muted)') + ' 13%,transparent)'), borderRadius: 4, padding: '2px 6px' }}>{f.action ? f.action.toUpperCase() : 'FLAGGED'}</div>
                </div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', marginBottom: 4, wordBreak: 'break-word' }}>{f.msg || f.text}</div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)' }}>{(f.rule || f.reason || '') + ' · ' + f.ts}</div>
                  <div style={{ display: 'flex', gap: 5 }}>
                    <button onClick={function() { dismissFlag(f.id); }} style={{ background: 'rgba(var(--gold-rgb),.1)', border: '1px solid color-mix(in srgb,var(--gold) 27%,transparent)', borderRadius: 4, padding: '3px 8px', color: 'var(--gold)', fontFamily: "'DM Mono',monospace", fontSize: 8, cursor: 'pointer' }}>DISMISS</button>
                    <button onClick={function() { banUserFromFlag(f); }} style={{ background: 'rgba(255,26,60,.1)', border: '1px solid #FF1A3C44', borderRadius: 4, padding: '3px 8px', color: '#FF1A3C', fontFamily: "'DM Mono',monospace", fontSize: 8, cursor: 'pointer' }}>BAN USER</button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* WORDS view */}
      {view === 'words' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              value={newWord}
              onChange={function(e) { setNewWord(e.target.value); }}
              onKeyDown={function(e) { if (e.key === 'Enter') addWord(); }}
              placeholder="add banned word..."
              style={{ flex: 1, background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 6, padding: '7px 10px', fontFamily: "'DM Mono',monospace", fontSize: 10, color: 'var(--text)', outline: 'none' }}
            />
            <button
              onClick={addWord}
              style={{ background: 'rgba(128,0,32,.3)', border: '1px solid color-mix(in srgb,var(--gold) 27%,transparent)', borderRadius: 6, padding: '7px 12px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer' }}>
              ADD
            </button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {banned.map(function(w) {
              return (
                <div key={w} style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(255,26,60,.1)', border: '1px solid #FF1A3C33', borderRadius: 20, padding: '3px 8px' }}>
                  <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: '#FF6B81' }}>{w}</span>
                  <button onClick={function() { removeWord(w); }} style={{ background: 'none', border: 'none', color: '#FF1A3C', fontSize: 10, cursor: 'pointer', padding: 0, lineHeight: 1 }}>x</button>
                </div>
              );
            })}
          </div>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)' }}>{banned.length + ' words in ban list · case-insensitive match'}</div>
        </div>
      )}

      {/* BANNED USERS view */}
      {view === 'banned' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {bannedUsers.length === 0 && (
            <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 8, padding: '16px', textAlign: 'center', fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--muted)' }}>No banned users</div>
          )}
          {bannedUsers.map(function(u) {
            var isShadow = shadowBanned[u.userId];
            return (
              <div key={u.userId} style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid rgba(255,26,60,.2)', borderRadius: 8, padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                  <AvatarPortrait username={u.username} size={34} />
                  <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                    <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: 'var(--text)' }}>{u.username}</span>
                    {isShadow && <span style={{ fontSize: 12 }}>&#x1F47B;</span>}
                    {isShadow && <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 6.5, color: 'var(--gold-ink)', background: 'rgba(var(--gold-rgb),.15)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 3, padding: '1px 4px' }}>SHADOW</span>}
                    {!isShadow && <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 6.5, color: '#FF1A3C', background: 'rgba(255,26,60,.12)', border: '1px solid rgba(255,26,60,.3)', borderRadius: 3, padding: '1px 4px' }}>BANNED</span>}
                  </div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)' }}>{u.reason + ' · ' + (u.ts || '')}</div>
                  </div>
                </div>
                {!isShadow && (
                  <button
                    onClick={function() { shadowBanUser(u.userId, u.username); }}
                    style={{ background: 'rgba(var(--gold-rgb),.1)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 5, padding: '4px 9px', color: 'var(--gold)', fontFamily: "'DM Mono',monospace", fontSize: 8, cursor: 'pointer', flexShrink: 0 }}>
                    SHADOW BAN
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* LOG view */}
      {view === 'log' && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: -6 }}>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)', letterSpacing: 2 }}>{'GUARDIAN LOG · ' + guardLog.length + ' ENTRIES'}</div>
          <button onClick={function() { setGuardLog([]); }}
            style={{ background: 'rgba(255,26,60,.08)', border: '1px solid rgba(255,26,60,.2)', borderRadius: 5, padding: '3px 8px', color: '#FF6B6B', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, cursor: 'pointer', letterSpacing: 1 }}>
            &#x1F5D1; CLEAR
          </button>
        </div>
      )}
      {view === 'log' && (
        <div style={{ background: 'rgba(var(--bg-rgb),.9)', border: '1px solid var(--dim)', borderRadius: 8, padding: '10px 12px', maxHeight: 260, overflowY: 'auto' }} ref={logRef}>
          {guardLog.map(function(entry, i) {
            var action = entry.indexOf('BLOCKED') !== -1 ? 'BLOCKED' : entry.indexOf('STRIPPED') !== -1 ? 'STRIPPED' : entry.indexOf('HELD') !== -1 ? 'HELD' : 'PASSED';
            var color = ACTION_COLORS[action.toLowerCase()] || 'var(--muted)';
            return (
              <div key={entry + ':' + i} style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: color, marginBottom: 4, lineHeight: 1.6 }}>
                {entry}
              </div>
            );
          })}
        </div>
      )}

    </div>
  );
}
