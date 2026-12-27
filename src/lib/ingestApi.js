// Shared client for SeeWhy's ingest API: RTMP key, WHIP publish, WHEP playback.
import { base44 } from '@/api/base44Client';
// Same base the rest of the app uses (Login, LiveRoom, GreenroomEnhanced…).
export var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
export var API_ORIGIN = API_BASE.replace(/\/api$/, '');

var MEDIA_TOKEN_KEY = 'sw_media_token';

export function getToken() {
  return localStorage.getItem(MEDIA_TOKEN_KEY) || localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

// The media server trusts only its own JWT, so a Base44 session (Google, Apple
// or platform email sign-in) has no media token and every media call 401'd.
// This trades the platform session for one via the mediaToken function.
var pendingMediaToken = null;

export function ensureMediaToken() {
  var cached = localStorage.getItem(MEDIA_TOKEN_KEY);
  if (cached) return Promise.resolve(cached);
  if (pendingMediaToken) return pendingMediaToken;
  pendingMediaToken = base44.functions.invoke('mediaToken', {})
    .then(function (r) {
      var token = (r && r.data && r.data.token) || '';
      if (token) localStorage.setItem(MEDIA_TOKEN_KEY, token);
      return token;
    })
    .catch(function () { return ''; })
    .then(function (token) {
      pendingMediaToken = null;
      return token;
    });
  return pendingMediaToken;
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

// The same, made sure of a Bearer token first: a Google, Apple or email
// sign-in has no media token until ensureMediaToken trades for one. A stale
// token (401) is dropped and traded once more.
export function loadIngestCredentials() {
  return ensureMediaToken().then(function () {
    return fetch(API_BASE + '/ingest-credentials', { headers: authHeaders() });
  }).then(function (r) {
    if (r.status !== 401) return r;
    localStorage.removeItem(MEDIA_TOKEN_KEY);
    return ensureMediaToken().then(function () { return fetch(API_BASE + '/ingest-credentials', { headers: authHeaders() }); });
  }).then(function (r) {
    if (r.status === 401) throw Object.assign(new Error('signed out'), { code: 401 });
    if (!r.ok) throw new Error('ingest credentials: ' + r.status);
    return r.json();
  });
}

export { whepRoom } from './whepRoom.js';

// WHIP = publish from OBS / ffmpeg, WHEP = low-latency playback for outside players.
// Both are deterministic per room, so any host can show them without a lookup.
export function whipUrl(roomId) {
  return API_ORIGIN + '/api/whip/' + encodeURIComponent(roomId);
}

export function whepUrl(roomId) {
  return API_ORIGIN + '/api/whep/' + encodeURIComponent(roomId);
}