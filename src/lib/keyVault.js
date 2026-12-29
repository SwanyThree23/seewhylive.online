// Stream keys for guest destinations live in the server's encrypted vault
// (server/routes.js /api/vault/*), never in Base44 records. The server only
// trusts its own sign-in, so get a media token first; without one, saving
// fails and the caller must say so instead of pretending the key was kept.
import { API_BASE, ensureMediaToken, authHeaders } from '@/lib/ingestApi';

export var VAULT_SENTINEL = '***vault***';

async function post(path, body) {
  await ensureMediaToken();
  var r = await fetch(API_BASE + path, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()), body: JSON.stringify(body) });
  return r.ok;
}

export async function saveKeyToVault(destId, plainKey) {
  try { return await post('/vault/save-key', { dest_id: destId, plain_key: plainKey }); } catch (e) { return false; }
}

export async function deleteKeyFromVault(destId) {
  try { await post('/vault/delete-key', { dest_id: destId }); } catch (e) { /* non-critical */ }
}

// A quick local sanity check (no network): stream keys are one token, no spaces.
export function looksLikeKey(k) {
  var s = String(k || '').trim();
  return s.length >= 8 && !/\s/.test(s);
}
