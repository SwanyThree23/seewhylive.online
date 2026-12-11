// The readiness light (docs/DESIGN_SPEC_LIVE.md, "The hook"): one dot that
// answers "am I on air?" the same way everywhere.
//   off      grey   nothing is publishing
//   pending  amber  connecting, checking, or recovering from a drop
//   on       green  the server has confirmed the encoder is publishing
// Green appears only on the server's word; a drop shows amber for a while
// before going grey, so a blip doesn't look like the stream ended.

export var RECONNECT_GRACE_MS = 30000;

export var READINESS_COLORS = {
  off: 'rgba(255,255,255,0.3)',
  pending: '#D4854A',
  on: '#6DBF7E',
};

// status: the /api/ingest-status reply ({ connected, stale }) or null if it
//   could not be fetched. lastOnAt: when we last saw it connected (ms) or 0.
export function readiness(status, lastOnAt, now) {
  if (!status) return { state: 'pending', label: 'CHECKING…' };
  if (status.connected) return { state: 'on', label: 'ON AIR' };
  if (status.stale) return { state: 'pending', label: 'CHECKING…' };
  if (lastOnAt && now - lastOnAt < RECONNECT_GRACE_MS) return { state: 'pending', label: 'RECONNECTING…' };
  return { state: 'off', label: 'WAITING FOR OBS' };
}
