'use strict';
const test = require('node:test');
const assert = require('node:assert');

test('room check: verdicts, overall result and the results text', async () => {
  const rc = await import('../../frontend/src/roomCheck.js');
  const v = (o) => rc.tileVerdict(Object.assign({ name: 'B', frames0: 10, frames1: 30, time0: 1, time1: 2, width: 640, hasAudio: true, audioLive: true, level: 0.2 }, o));
  assert.deepStrictEqual(v({}), { name: 'B', own: false, picture: 'ok', sound: 'ok' });
  assert.strictEqual(v({ frames1: 10, time1: 1.1 }).picture, 'frozen');
  assert.strictEqual(v({ width: 0, frames1: 10, time1: 1 }).picture, 'none');
  assert.strictEqual(v({ camOff: true }).picture, 'off');
  assert.strictEqual(v({ frames0: 0, frames1: 0, time1: 2 }).picture, 'ok', 'time moving counts when frame counts are unavailable');
  assert.strictEqual(v({ level: 0 }).sound, 'quiet');
  assert.strictEqual(v({ audioLive: false }).sound, 'none');
  assert.strictEqual(v({ hasAudio: false }).sound, 'none');

  assert.deepStrictEqual(rc.overall([{ own: true, picture: 'ok' }]), { pass: null, text: 'No other cameras yet' });
  assert.strictEqual(rc.overall([{ picture: 'ok' }, { picture: 'off' }]).text, 'All 1 camera coming through');
  const bad = rc.overall([{ picture: 'ok' }, { picture: 'frozen' }, { picture: 'none' }]);
  assert.strictEqual(bad.pass, false); assert.strictEqual(bad.text, '2 of 3 cameras not coming through');

  const txt = rc.resultsText({ when: '27 Dec 2026, 14:05 GMT', commit: 'abc1234', turn: true, device: 'Safari 18 on iPhone', network: 'mobile data', role: 'viewer', direct: true, summary: 'All 2 cameras coming through',
    tiles: [{ name: 'Ann', own: true, picture: 'off' }, { name: 'Bo', picture: 'ok', sound: 'ok', secs: 3 }, { name: 'Cy', picture: 'frozen', sound: 'quiet' }] });
  assert.match(txt, /^SeeWhy room check · 27 Dec 2026/);
  assert.match(txt, /This device: Safari 18 on iPhone · mobile data · viewer · DIRECT mode/);
  assert.match(txt, /- Bo: moving picture after 3 s, sound/);
  assert.match(txt, /- Cy: FROZEN, connected, quiet/);
  assert.doesNotMatch(txt, /key|http/i, 'no keys or links');

  assert.strictEqual(rc.deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'), 'Safari 18 on iPhone');
  assert.strictEqual(rc.deviceLabel('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'), 'Chrome 131 on Android');
  assert.strictEqual(rc.deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0'), 'Edge 131 on Windows');
  assert.strictEqual(rc.deviceLabel('Mozilla/5.0 (Macintosh; Intel Mac OS X 14.1; rv:133.0) Gecko/20100101 Firefox/133.0'), 'Firefox 133 on Mac');
});

test('room check: relayed or direct connection, in the card and the results text', async () => {
  const rc = await import('../../frontend/src/roomCheck.js');
  assert.strictEqual(rc.routeLabel({ route: 'relay', protocol: 'udp', rttMs: 42 }), 'relayed through TURN (UDP) \u00b7 42 ms');
  assert.strictEqual(rc.routeLabel({ route: 'direct', protocol: 'udp', rttMs: null }), 'direct (UDP)');
  assert.strictEqual(rc.routeLabel({ route: 'unknown' }), '');
  assert.strictEqual(rc.routeLabel(null), '');
  const base = { when: 'now', commit: 'abc1234', device: 'd', network: 'Wi-Fi', role: 'guest', summary: 'ok', tiles: [] };
  const txt = rc.resultsText(Object.assign({ route: { receive: { route: 'relay', protocol: 'tcp', rttMs: 90 }, send: { route: 'direct', rttMs: 20 } } }, base));
  assert.match(txt, /^Connection: receiving relayed through TURN \(TCP\) · 90 ms \/ sending direct · 20 ms$/m);
  assert.ok(!/Connection:/.test(rc.resultsText(base)), 'no line when the route is unknown');
  const fs = require('fs'); const path = require('path');
  const w = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'webrtc.js'), 'utf8');
  const fn = w.slice(w.indexOf('async _routeOf('), w.indexOf('async connectionRoute()'));
  assert.ok(!/\.address\b|\.ip\b|\.port\b/.test(fn), 'reads candidate types only, never addresses');
});
