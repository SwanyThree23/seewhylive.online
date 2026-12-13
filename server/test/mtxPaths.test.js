'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { listPaths } = require('../lib/mtxPaths');

const reply = (status, body) => async () => ({ ok: status < 400, status, json: async () => body });

test('listPaths returns only safe fields, never query strings or addresses', async () => {
  const body = { items: [{ name: 'live/abc', ready: true, readyTime: '2026-12-13T20:00:00Z', query: 'key=SECRET', source: { type: 'rtmpConn', id: 'conn-1', remoteAddr: '9.9.9.9:5555' },
    tracks: ['H264', 'MPEG-4 Audio'], readers: [{ type: 'hlsMuxer', id: 'x' }, { type: 'webRTCSession', id: 'y' }], bytesReceived: 1234, bytesSent: 99 }, { name: 'live/idle', ready: false }] };
  const r = await listPaths({ fetch: reply(200, body) });
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(r.paths[0], { name: 'live/abc', ready: true, readyTime: '2026-12-13T20:00:00Z', source: 'rtmpConn', tracks: ['H264', 'MPEG-4 Audio'], readers: 2, bytesReceived: 1234, bytesSent: 99 });
  assert.strictEqual(r.paths[1].ready, false);
  assert.ok(!JSON.stringify(r).includes('SECRET') && !JSON.stringify(r).includes('9.9.9.9') && !JSON.stringify(r).includes('conn-1'));
});

test('listPaths reports API errors and unreachable servers without throwing', async () => {
  assert.deepStrictEqual(await listPaths({ fetch: reply(401, {}) }), { ok: false, reason: 'api-401' });
  assert.deepStrictEqual(await listPaths({ fetch: async () => { throw new Error('ECONNREFUSED'); } }), { ok: false, reason: 'unreachable' });
  const slow = (url, o) => new Promise((_, rej) => o.signal.addEventListener('abort', () => { const e = new Error('aborted'); e.name = 'AbortError'; rej(e); }));
  assert.deepStrictEqual(await listPaths({ fetch: slow, timeoutMs: 20 }), { ok: false, reason: 'timeout' });
});
