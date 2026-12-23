'use strict';
process.env.LOG_DIR = process.env.LOG_DIR || require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'seewhy-test-logs-'));
// Fixes from the live end-to-end audit (OBS ingest, bridge, Guest Destinations).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');

test('tenant: bare IP hosts (MediaMTX callbacks on 127.0.0.1) resolve to the default tenant', () => {
  const { subdomainFromHost } = require('../middleware/resolveTenant');
  assert.strictEqual(subdomainFromHost('127.0.0.1'), 'app');
  assert.strictEqual(subdomainFromHost('127.0.0.1:3001'), 'app');
  assert.strictEqual(subdomainFromHost('10.0.0.12'), 'app');
  assert.strictEqual(subdomainFromHost('[::1]'), 'app');
  assert.strictEqual(subdomainFromHost('::1'), 'app');
  assert.strictEqual(subdomainFromHost('localhost:4321'), 'app');
  // Platform hosts are the main site; a creator subdomain is still its own.
  assert.strictEqual(subdomainFromHost('api.seewhylive.online'), 'app');
  assert.strictEqual(subdomainFromHost('media.seewhylive.online'), 'app');
  assert.strictEqual(subdomainFromHost('www.seewhylive.online'), 'app');
  assert.strictEqual(subdomainFromHost('API.seewhylive.online:443'), 'app');
  assert.strictEqual(subdomainFromHost('domino.seewhylive.online'), 'domino');
  assert.strictEqual(subdomainFromHost('acme.seewhylive.online'), 'acme', 'real subdomains unchanged');
  assert.strictEqual(subdomainFromHost('www.seewhylive.online'), 'app');
  assert.strictEqual(subdomainFromHost('seewhylive.online'), 'app');
  assert.strictEqual(subdomainFromHost('127.example.com'), '127', 'only full IPs are special');
});

test('ingestStatus.refresh keeps long OBS sessions connected and clears missed disconnects', async () => {
  const st = require('../lib/ingestStatus');
  st._reset();
  let t = 1000000; st._setNow(() => t);
  st.mark('room-a', true, 'encoder'); st.mark('room-b', true, 'encoder'); st.mark('room-c', false, 'encoder');
  t += 60000; // past STALE_MS with no hook
  assert.strictEqual(st.read('room-a').connected, false, 'stale without a refresh');
  let calls = 0;
  const r = await st.refresh(async () => { calls++; return { ok: true, paths: [{ name: 'live/room-a', ready: true }, { name: 'live/room-c', ready: true }] }; });
  assert.deepStrictEqual(r, { checked: 2, live: 1 });
  assert.strictEqual(st.read('room-a').connected, true);
  assert.strictEqual(st.read('room-a').since, 1000000, 'since is kept');
  assert.strictEqual(st.read('room-b').connected, false, 'gone from MediaMTX → disconnected');
  assert.strictEqual(st.read('room-c').connected, false, 'rooms no hook marked are never turned on');
  // MediaMTX unreachable: nothing changes
  st.mark('room-b', true, 'encoder');
  assert.deepStrictEqual(await st.refresh(async () => ({ ok: false, reason: 'unreachable' })), { checked: 0, error: 'unreachable' });
  assert.strictEqual(st.read('room-b').connected, true);
  // nothing watched: MediaMTX is not asked
  st._reset(); calls = 0;
  await st.refresh(async () => { calls++; return { ok: true, paths: [] }; });
  assert.strictEqual(calls, 0);
  st._setNow(null); st._reset();
});

test('procKill: SIGTERM, then SIGKILL if FFmpeg ignores it', async () => {
  const { stop } = require('../lib/procKill');
  const sent = [];
  const stuck = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null, kill(sig) { sent.push(sig); } });
  assert.strictEqual(stop(stuck, 20), true);
  await new Promise((r) => setTimeout(r, 40));
  assert.deepStrictEqual(sent, ['SIGTERM', 'SIGKILL']);

  const sent2 = [];
  const polite = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null, kill(sig) { sent2.push(sig); if (sig === 'SIGTERM') { this.signalCode = 'SIGTERM'; this.emit('exit', null, 'SIGTERM'); } } });
  stop(polite, 20);
  await new Promise((r) => setTimeout(r, 40));
  assert.deepStrictEqual(sent2, ['SIGTERM'], 'no SIGKILL when it exits');
  assert.strictEqual(stop({ exitCode: 0, signalCode: null, kill() { throw new Error('should not'); } }), false);
  assert.strictEqual(stop(null), false);
});

test('wiring: co-stream accepts an OBS program feed; FFmpeg children stop for good; bridge keeps asking for keyframes', () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const idx = read('index.js');
  assert.match(idx, /function _programFeedOn\(roomId\) \{\s*return bridge\.isBridged\(roomId\) \|\| require\('\.\/lib\/ingestStatus'\)\.read\(roomId\)\.connected;/);
  assert.match(idx, /if \(!_programFeedOn\(roomId\)\) return done\(\{ ok: false, error: 'no-program-feed' \}\)/);
  assert.match(idx, /ingestStatus'\)\.refresh\(/);
  const br = read('mediasoup-rtmp-bridge.js');
  assert.match(br, /procKill'\)\.stop\(bridge\.ffmpegProcess\)/);
  assert.match(br, /KEYFRAME_EVERY_MS = 2000/);
  assert.match(br, /KEYFRAME_FOR_MS = 30000/);
  assert.match(read('lib/guestFanout.js'), /procKill'\)\.stop\(p\)/);
  assert.match(read('lib/liveRelays.js'), /procKill'\)\.stop\(r\.proc\)/);
  assert.match(read('rtmpFanoutRoutes.js'), /procKill'\)\.stop\(entry\.process\)/);
  const sheet = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'CoStreamSheet.jsx'), 'utf8');
  assert.match(sheet, /programSource === 'encoder'/);
});
