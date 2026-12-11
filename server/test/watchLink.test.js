'use strict';
// src/lib/watchLink.js: the helpers behind the viewer-link share row.
var test = require('node:test');
var assert = require('node:assert');
var path = require('path');
var url = require('url');

var modP = import(url.pathToFileURL(path.join(__dirname, '..', '..', 'src', 'lib', 'watchLink.js')).href);

test('expiry choices map to token hours; never is the plain link', async function() {
  var m = await modP;
  assert.deepStrictEqual(m.EXPIRY_OPTIONS.map(function(o) { return o.id; }), ['24h', '7d', 'never']);
  assert.strictEqual(m.expiryHours('24h'), 24);
  assert.strictEqual(m.expiryHours('7d'), 168);
  assert.strictEqual(m.expiryHours('never'), null);
  assert.strictEqual(m.expiryHours('bogus'), null);
  // The server clamps hours to 1..720 (POST /api/embed/token).
  m.EXPIRY_OPTIONS.forEach(function(o) { if (o.hours) assert.ok(o.hours >= 1 && o.hours <= 720); });
});

test('iframe snippet: responsive, fullscreen-capable, attributes escaped', async function() {
  var m = await modP;
  var s = m.iframeSnippet('https://seewhylive.online/embed/abc?t=x.y&autoplay=0', 'Sam "live" <show>');
  assert.match(s, /^<iframe src="https:\/\/seewhylive\.online\/embed\/abc\?t=x\.y&amp;autoplay=0"/);
  assert.match(s, /title="Sam &quot;live&quot; &lt;show&gt;"/);
  assert.match(s, /aspect-ratio:16\/9/);
  assert.match(s, /allowfullscreen><\/iframe>$/);
  assert.match(m.iframeSnippet('https://x/embed/a'), /title="SeeWhy LIVE stream"/);
});

test('QR file name is short and safe', async function() {
  var m = await modP;
  assert.strictEqual(m.qrFileName('6990f5f2-4823-453e-a1fc-dc9d00000001'), 'seewhy-live-6990f5f2-qr.png');
  assert.strictEqual(m.qrFileName('../../etc'), 'seewhy-live-etc-qr.png');
  assert.strictEqual(m.qrFileName(''), 'seewhy-live-stream-qr.png');
});

test('expiry note only for links that expire', async function() {
  var m = await modP;
  assert.strictEqual(m.expiryNote(null), '');
  assert.match(m.expiryNote(Date.UTC(2026, 11, 12, 10, 15), 'en-US'), /^Expires Dec 12/);
});
