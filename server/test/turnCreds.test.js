'use strict';
process.env.LOG_DIR = process.env.LOG_DIR || require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'seewhy-test-logs-'));
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const t = require('../lib/turnCreds');

test('turnCreds: coturn shared-secret format (HMAC-SHA1), 12 h, both URLs', () => {
  const now = Date.UTC(2026, 11, 18);
  const c = t.credentials({ TURN_SECRET: 's3cret', TURN_URL: 'turn:turn.example.com:3478', TURNS_URL: 'turns:turn.example.com:443?transport=tcp' }, 'user-1', { now });
  const s = c.iceServers[0];
  assert.strictEqual(s.username, (now / 1000 + 12 * 3600) + ':user-1');
  assert.strictEqual(s.credential, crypto.createHmac('sha1', 's3cret').update(s.username).digest('base64'));
  assert.deepStrictEqual(s.urls, ['turn:turn.example.com:3478', 'turns:turn.example.com:443?transport=tcp']);
  assert.strictEqual(c.expiresAt, now + 12 * 3600 * 1000);
});

test('turnCreds: not configured → null; one URL is enough; junk URLs and ids are dropped', () => {
  assert.strictEqual(t.credentials({ TURN_URL: 'turn:x:3478' }, 'u'), null);
  assert.strictEqual(t.credentials({ TURN_SECRET: 's' }, 'u'), null);
  assert.strictEqual(t.credentials({ TURN_SECRET: 's', TURN_URL: 'http://nope' }, 'u'), null);
  const c = t.credentials({ TURN_SECRET: 's', TURNS_URL: 'turns:t:443' }, 'a:b c/d', { now: 0 });
  assert.deepStrictEqual(c.iceServers[0].urls, ['turns:t:443']);
  assert.strictEqual(c.iceServers[0].username, (12 * 3600) + ':abcd');
  assert.match(t.credentials({ TURN_SECRET: 's', TURN_URL: 'turn:t' }, '', { now: 0 }).iceServers[0].username, /:guest$/);
});

test('turnCreds: wired for sockets (signed-out viewers too) and the media transports', async () => {
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /socket\.on\('turn-credentials'/);
  assert.doesNotMatch(idx, /createHmac\('sha256', process\.env\.TURN_SECRET\)/, 'coturn rejects SHA256');
  const w = await import(pathToFileURL(path.join(__dirname, '../../frontend/src/webrtc.js')).href).catch(() => null);
  const src = fs.readFileSync(path.join(__dirname, '../../frontend/src/webrtc.js'), 'utf8');
  assert.match(src, /createSendTransport\(withIce\(params, this\._ice\)\)/);
  assert.match(src, /createRecvTransport\(withIce\(params, this\._ice\)\)/);
  if (w && w.withIce) {
    assert.deepStrictEqual(w.withIce({ id: 1 }, null), { id: 1 });
    assert.deepStrictEqual(w.withIce({ id: 1 }, [{ urls: ['turn:x'] }]), { id: 1, iceServers: [{ urls: ['turn:x'] }] });
  }
});

test('hosted TURN: fixed username + credential when there is no shared secret', () => {
  const { credentials } = require('../lib/turnCreds');
  const env = { TURN_URL: 'turn:relay.example.net:80', TURNS_URL: 'turns:relay.example.net:443', TURN_USERNAME: 'u1', TURN_CREDENTIAL: 'p1' };
  const c = credentials(env, 'x', { now: 1000 });
  assert.deepStrictEqual(c.iceServers, [{ urls: ['turn:relay.example.net:80', 'turns:relay.example.net:443'], username: 'u1', credential: 'p1' }]);
  assert.ok(c.expiresAt > 1000);
  // The shared secret wins when both are set.
  const s = credentials(Object.assign({ TURN_SECRET: 'a-long-shared-secret' }, env), 'x');
  assert.notStrictEqual(s.iceServers[0].username, 'u1');
  // Half-configured: nothing.
  assert.strictEqual(credentials({ TURN_URL: env.TURN_URL, TURN_USERNAME: 'u1' }, 'x'), null);
  assert.strictEqual(credentials({ TURN_USERNAME: 'u1', TURN_CREDENTIAL: 'p1' }, 'x'), null);
});

test('setup check accepts hosted TURN credentials', () => {
  const setup = require('../lib/setupStatus');
  const fn = setup.compute || setup.status || setup.check || setup;
  const run = (env) => JSON.stringify(typeof fn === 'function' ? fn(env) : null);
  assert.ok(run({ TURN_URL: 'turn:relay.example.net:80' }) !== run({ TURN_URL: 'turn:relay.example.net:80', TURN_USERNAME: 'u1', TURN_CREDENTIAL: 'p1' }));
});
