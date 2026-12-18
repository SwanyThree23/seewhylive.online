// Multi-device room sync (Phase 2): versioned room state with optimistic
// updates + rollback, presence roster, device / view detection.
// Server side: server/lib/roomState.js, server/lib/presenceRoster.js.
import { useState, useEffect, useRef, useCallback } from 'react';

var VIEWS = { stage: 1, control: 1 };

export function getViewMode() {
  try {
    var v = String(new URLSearchParams(window.location.search).get('view') || '').toLowerCase();
    return VIEWS[v] ? v : 'participant';
  } catch (e) { return 'participant'; }
}

export function isPairScreen() {
  try { return new URLSearchParams(window.location.search).has('pair'); } catch (e) { return false; }
}

export function detectDevice(viewMode) {
  var ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  if (/SMART-TV|SmartTV|Tizen|Web0S|webOS|AFT[A-Z]|CrKey|BRAVIA|GoogleTV|Android TV|HbbTV/i.test(ua)) return 'tv';
  if (viewMode === 'stage') return 'tv';
  var w = typeof window !== 'undefined' ? window.innerWidth : 1280;
  var touch = typeof window !== 'undefined' && ('ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0);
  if (touch && w < 600) return 'phone';
  if (touch && w < 1100) return 'tablet';
  return 'desktop';
}

export var DEVICE_ICON = { phone: '📱', tablet: '📲', desktop: '💻', tv: '📺' };

var ACTIVITY_TEXT = {
  'editing:chyron': 'editing the lower third',
  'editing:ticker': 'editing the ticker',
  'editing:brb': 'setting BRB',
  'editing:goal': 'editing the goal',
  'editing:layout': 'changing the layout',
  'editing:pinned': 'pinning a guest',
  'editing:stageLocked': 'locking the stage',
  'editing:poll': 'writing a poll',
  'managing:queue': 'managing the stage queue',
  'typing': 'typing'
};
export function activityText(a) { return ACTIVITY_TEXT[a] || ''; }

// Ask until the socket has joined the room (state:get answers not-in-room before then).
function askWhenJoined(socket, event, onAnswer) {
  var tries = 0, timer = null, dead = false;
  var go = function() {
    if (dead || !socket) return;
    socket.timeout(5000).emit(event, null, function(err, res) {
      if (dead) return;
      if (!err && res && res.ok !== false) { onAnswer(res); return; }
      tries += 1;
      if (tries < 12) timer = setTimeout(go, Math.min(500 * tries, 3000));
    });
  };
  go();
  return function() { dead = true; if (timer) clearTimeout(timer); };
}

// useRoomState(socket) → { keys, ready, patch(key, value) → Promise<{ok, error}> , pending }
// patch() applies locally at once; a refused or conflicting ack rolls back to
// the server's value and resolves { ok:false, error }.
export function useRoomState(socket) {
  var [keys, setKeys] = useState({});
  var [ready, setReady] = useState(false);
  var [pending, setPending] = useState({});
  var keysRef = useRef({});
  keysRef.current = keys;

  useEffect(function() {
    if (!socket) return;
    var stopAsk = null;
    var load = function() {
      if (stopAsk) stopAsk();
      stopAsk = askWhenJoined(socket, 'state:get', function(res) {
        setKeys(res.keys || {});
        setReady(true);
      });
    };
    var onChanged = function(msg) {
      if (!msg || !msg.key || !msg.entry) return;
      setKeys(function(prev) {
        var cur = prev[msg.key];
        if (cur && cur.v > msg.entry.v) return prev;
        var next = Object.assign({}, prev);
        next[msg.key] = msg.entry;
        return next;
      });
    };
    load();
    socket.on('state:changed', onChanged);
    socket.on('connect', load);
    return function() {
      if (stopAsk) stopAsk();
      socket.off('state:changed', onChanged);
      socket.off('connect', load);
    };
  }, [socket]);

  var patch = useCallback(function(key, value) {
    return new Promise(function(resolve) {
      if (!socket) { resolve({ ok: false, error: 'offline' }); return; }
      var before = keysRef.current[key] || { value: null, v: 0 };
      // Optimistic: show it now, mark as pending.
      setKeys(function(prev) {
        var next = Object.assign({}, prev);
        next[key] = Object.assign({}, before, { value: value });
        return next;
      });
      setPending(function(p) { var n = Object.assign({}, p); n[key] = true; return n; });
      socket.timeout(6000).emit('state:patch', { key: key, value: value, baseV: before.v }, function(err, res) {
        setPending(function(p) { var n = Object.assign({}, p); delete n[key]; return n; });
        if (!err && res && res.ok) {
          setKeys(function(prev) {
            var cur = prev[key];
            if (cur && cur.v > res.entry.v) return prev;
            var next = Object.assign({}, prev);
            next[key] = res.entry;
            return next;
          });
          resolve({ ok: true });
          return;
        }
        // Roll back to the server's value (or what we had).
        var server = res && res.entry ? res.entry : before;
        setKeys(function(prev) {
          var next = Object.assign({}, prev);
          next[key] = server;
          return next;
        });
        resolve({ ok: false, error: err ? 'timeout' : ((res && res.error) || 'failed'), entry: server });
      });
    });
  }, [socket]);

  // patchMany([{ key, value }]) — a scene switch: optimistic for every key,
  // all or nothing on the server, rolled back together if refused.
  var patchMany = useCallback(function(changes) {
    return new Promise(function(resolve) {
      if (!socket) { resolve({ ok: false, error: 'offline' }); return; }
      var before = {};
      changes.forEach(function(c) { before[c.key] = keysRef.current[c.key] || { value: null, v: 0 }; });
      setKeys(function(prev) {
        var next = Object.assign({}, prev);
        changes.forEach(function(c) { next[c.key] = Object.assign({}, before[c.key], { value: c.value }); });
        return next;
      });
      socket.timeout(6000).emit('state:patch-many', { changes: changes }, function(err, res) {
        if (!err && res && res.ok) {
          setKeys(function(prev) {
            var next = Object.assign({}, prev);
            (res.entries || []).forEach(function(e) {
              var cur = prev[e.key];
              if (!cur || !(cur.v > e.entry.v)) next[e.key] = e.entry;
            });
            return next;
          });
          resolve({ ok: true });
          return;
        }
        setKeys(function(prev) {
          var next = Object.assign({}, prev);
          Object.keys(before).forEach(function(k) { next[k] = before[k]; });
          return next;
        });
        resolve({ ok: false, error: err ? 'timeout' : ((res && res.error) || 'failed') });
      });
    });
  }, [socket]);

  return { keys: keys, ready: ready, pending: pending, patch: patch, patchMany: patchMany };
}

// usePresence(socket, view) → { users, setActivity(act|null), myActivity }
export function usePresence(socket, view) {
  var [users, setUsers] = useState([]);
  var [myActivity, setMyActivity] = useState(null);
  var [myKey, setMyKey] = useState(null);
  var deviceRef = useRef(detectDevice(view));
  var actRef = useRef(null);
  var timerRef = useRef(null);

  var send = useCallback(function() {
    if (!socket) return;
    socket.emit('presence:update', { device: deviceRef.current, view: view, activity: actRef.current });
  }, [socket, view]);

  useEffect(function() {
    if (!socket) return;
    var onRoster = function(msg) { if (msg && Array.isArray(msg.users)) setUsers(msg.users); };
    var stopAsk = null;
    var hello = function() {
      if (stopAsk) stopAsk();
      // Announce once joined, then take the roster.
      stopAsk = askWhenJoined(socket, 'state:get', function() {
        send();
        socket.timeout(5000).emit('presence:get', null, function(err, res) {
          if (err) return;
          onRoster(res);
          if (res && res.myKey) setMyKey(res.myKey);
        });
      });
    };
    hello();
    socket.on('presence:roster', onRoster);
    socket.on('connect', hello);
    return function() {
      if (stopAsk) stopAsk();
      socket.off('presence:roster', onRoster);
      socket.off('connect', hello);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [socket, send]);

  // Coalesce rapid changes (focus/blur bursts) into one update.
  var setActivity = useCallback(function(act) {
    if (actRef.current === act) return;
    actRef.current = act;
    setMyActivity(act);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(send, 450);
  }, [send]);

  // Keep an active "editing" badge alive while the field stays focused.
  useEffect(function() {
    var iv = setInterval(function() { if (actRef.current) send(); }, 5000);
    return function() { clearInterval(iv); };
  }, [send]);

  // Ask one connection (mine elsewhere, or a guest's as crew) to turn its mic off.
  var muteDevice = useCallback(function(targetUserId, key) {
    return new Promise(function(resolve) {
      if (!socket) { resolve({ ok: false, error: 'Not connected' }); return; }
      socket.timeout(5000).emit('presence:mute-device', { userId: targetUserId, key: key }, function(err, res) {
        resolve(err ? { ok: false, error: 'No answer' } : (res || { ok: false }));
      });
    });
  }, [socket]);

  return { users: users, setActivity: setActivity, myActivity: myActivity, myKey: myKey, muteDevice: muteDevice };
}

var DEVICE_NAME = { phone: 'phone', tablet: 'tablet', desktop: 'computer', tv: 'TV' };

// "Domi is editing the lower third…". My own account shows up too when the
// edit happens on my OTHER device ("Your phone is editing…"); the device that
// is doing the editing doesn't badge itself.
export function editingBadges(users, myUserId, myActivity) {
  var out = [];
  (users || []).forEach(function(u) {
    if (!u.activity || u.activity === 'typing') return; // typing shows as a dot on the chip
    var t = activityText(u.activity);
    if (!t) return;
    var mine = String(u.userId) === String(myUserId);
    if (mine && myActivity && myActivity === u.activity) return;
    var name = mine ? 'Your ' + (DEVICE_NAME[u.activityDevice] || 'other device') : u.name;
    out.push({ userId: u.userId, name: name, text: t, activity: u.activity, mine: mine });
  });
  return out;
}
