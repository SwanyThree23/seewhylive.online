// Display helpers for "While you're live" destinations (/api/live-destinations).
// Green only when confirmed sending; amber while reconnecting.

export var STATE = {
  starting: { color: 'rgba(128,128,128,0.8)', label: 'Connecting…' },
  live: { color: '#6DBF7E', label: 'Sending' },
  reconnecting: { color: '#E8A33A', label: 'Reconnecting…' },
  stopped: { color: 'rgba(128,128,128,0.6)', label: 'Stopped' }
};

export function stateView(r) {
  var s = STATE[r && r.state] || STATE.starting;
  var note = '';
  if (r && r.state === 'stopped' && r.stoppedReason === 'gave-up') note = 'It kept dropping. Check the key, then try again.';
  else if (r && r.restarts > 0 && r.state !== 'stopped') note = r.restarts + (r.restarts === 1 ? ' restart' : ' restarts');
  return { color: s.color, label: s.label, note: note };
}

export function orientationLabel(r) {
  if (!r || r.orientation !== 'portrait') return '16:9';
  return r.portraitMode === 'crop' ? '9:16 crop' : '9:16';
}

// Saved destinations that can be added now: has a usable key and isn't
// already running from this room.
export function addable(saved, running) {
  var busy = {};
  (running || []).forEach(function (r) { if (r.destId && r.state !== 'stopped') busy[r.destId] = 1; });
  return (saved || []).filter(function (d) { return d.has_key && d.key_ok !== false && !busy[d.id]; });
}

// Vertical platforms default to 9:16.
export function defaultOrientation(platform) {
  return /tiktok|instagram|shorts/i.test(String(platform || '')) ? 'portrait' : 'landscape';
}

export function isRoomId(id) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id || ''));
}
