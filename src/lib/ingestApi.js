// Shared client for SeeWhy's ingest API: RTMP key, WHIP publish, WHEP playback.
// Same base the rest of the app uses (Login, LiveRoom, GreenroomEnhanced…).
export var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
export var API_ORIGIN = API_BASE.replace(/\/api$/, '');

export function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

export function authHeaders() {
  return { Authorization: 'Bearer ' + getToken() };
}

// GET /api/ingest-credentials — the caller's own key (auto-created on first call).
export function fetchIngestCredentials() {
  return fetch(API_BASE + '/ingest-credentials', { headers: authHeaders() }).then(function (r) {
    if (!r.ok) throw new Error('ingest credentials: ' + r.status);
    return r.json();
  });
}

// WHIP = publish from OBS / ffmpeg, WHEP = low-latency playback for outside players.
// Both are deterministic per room, so any host can show them without a lookup.
export function whipUrl(roomId) {
  return API_ORIGIN + '/api/whip/' + encodeURIComponent(roomId);
}

export function whepUrl(roomId) {
  return API_ORIGIN + '/api/whep/' + encodeURIComponent(roomId);
}