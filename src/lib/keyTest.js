// "Test my key" (POST /api/ingest-credentials/test) and the studio ↔ RTMP-tab
// cross-link. The server checks the key the same way a real publish is
// checked and pings the RTMP port; it never echoes the key back.
// frontend/src/keyTest.js mirrors keyTestView for the live-room RTMP tab.

// The live-room app (mediasoup frontend) is served from the media server's
// origin; ?tab=fanout opens its RTMP tab.
export function rtmpTabUrl(apiOrigin) {
  return String(apiOrigin || '').replace(/\/+$/, '') + '/?tab=fanout';
}

// result: the endpoint's JSON, or { error, status } for a failed call.
// Returns { tone: 'idle'|'testing'|'ok'|'warn'|'bad', text }.
// Green ('ok') only when the key is accepted AND the server answered.
export function keyTestView(result, testing) {
  if (testing) return { tone: 'testing', text: 'Testing…' };
  if (!result) return { tone: 'idle', text: '' };
  if (result.error) {
    if (result.status === 429) return { tone: 'warn', text: result.error };
    return { tone: 'warn', text: "Couldn't reach SeeWhy to test. Check your connection and try again." };
  }
  if (!result.key_ok) return { tone: 'bad', text: result.message || "That key won't work." };
  if (!result.server_up) return { tone: 'warn', text: "Your key is right, but the ingest server didn't answer. Try again in a minute." };
  return { tone: 'ok', text: 'Key works' + (typeof result.server_ms === 'number' ? ' · server answered in ' + result.server_ms + ' ms' : '') };
}

export var TONE_COLOR = { idle: 'rgba(255,255,255,0.5)', testing: 'rgba(255,255,255,0.6)', ok: '#6DBF7E', warn: '#E8A33A', bad: '#FF6B81' };

// fetchImpl(url, init) → Response. Never throws: failures come back as { error }.
export function testIngestKey(apiBase, headers, streamKey, fetchImpl) {
  var f = fetchImpl || fetch;
  return f(String(apiBase).replace(/\/+$/, '') + '/ingest-credentials/test', {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}),
    body: JSON.stringify({ stream_key: streamKey || '' }),
    cache: 'no-store'
  }).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (d) {
      if (!r.ok) return { error: (d && d.error) || 'Test failed', status: r.status };
      return d;
    });
  }).catch(function () { return { error: 'network', status: 0 }; });
}
