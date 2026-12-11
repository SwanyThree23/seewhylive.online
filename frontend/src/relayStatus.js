// Platform relay (YouTube, Twitch… restream) status messages for the crew.
// One message per state, saying what is true now (docs/DESIGN_SPEC_LIVE.md):
//   ok → (restarted) recovering → (recovered) ok      "Reconnecting…" / "Back on…"
//   any → (failed) stopped → (started again) ok         "stopped…" / "Back on…"
// The state is module-level so the room page and the Multistream tab agree
// even when the host switches tab mid-recovery.

export var MESSAGES = {
  recovering: 'Platform stream dropped. Reconnecting…',
  back: 'Back on your platforms',
  stopped: 'Your platform stream stopped. It restarts when your camera is back; if it doesn\'t, check your stream keys.',
};

var state = 'ok';
var listeners = new Set();

// The readiness light for platform badges (docs/DESIGN_SPEC_LIVE.md).
export var RELAY_LIGHT = {
  ok: { color: '#6DBF7E', label: 'sending' },
  recovering: { color: '#D4854A', label: 'reconnecting' },
  stopped: { color: 'rgba(128,128,128,0.7)', label: 'stopped' },
};

function setState(next) {
  if (next === state) return;
  state = next;
  listeners.forEach(function(cb) { try { cb(state); } catch (e) { /* ignore */ } });
}

// Re-render on state changes (e.g. to colour the platform badges).
export function onRelayState(cb) {
  listeners.add(cb);
  return function() { listeners.delete(cb); };
}

export function resetRelayStatus() { setState('ok'); }
export function relayState() { return state; }

// Returns { text, type } to show, or null for "nothing to say".
export function relayEvent(event) {
  if (event === 'fanout-restarted') {
    if (state === 'recovering') return null;
    setState('recovering');
    return { text: MESSAGES.recovering, type: 'info' };
  }
  if (event === 'fanout-recovered') {
    if (state !== 'recovering') return null;
    setState('ok');
    return { text: MESSAGES.back, type: 'success' };
  }
  if (event === 'fanout-failed') {
    if (state === 'stopped') return null;
    setState('stopped');
    return { text: MESSAGES.stopped, type: 'error' };
  }
  if (event === 'fanout-started') {
    var was = state;
    setState('ok');
    return was === 'stopped' ? { text: MESSAGES.back, type: 'success' } : null;
  }
  if (event === 'fanout-stopped') { setState('ok'); return null; }
  return null;
}

// Subscribe a component: shows the messages through addToast. Returns unsubscribe.
export function watchRelay(socket, addToast) {
  var names = ['fanout-restarted', 'fanout-recovered', 'fanout-failed', 'fanout-started', 'fanout-stopped'];
  var handlers = names.map(function(name) {
    var h = function() {
      var m = relayEvent(name);
      if (m && addToast) addToast(m.text, m.type);
    };
    socket.on(name, h);
    return h;
  });
  return function() { names.forEach(function(name, i) { socket.off(name, handlers[i]); }); };
}
