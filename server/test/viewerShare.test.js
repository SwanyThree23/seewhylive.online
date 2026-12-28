'use strict';
// Viewer-room share sheet (frontend/src/viewerShare.js + share/ShareSheet.jsx):
// QR plus the same X / Instagram / TikTok / DM targets as the host's row.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var url = require('url');

var ROOT = path.join(__dirname, '..', '..');
var modP = import(url.pathToFileURL(path.join(ROOT, 'frontend', 'src', 'viewerShare.js')).href);
var hostP = import(url.pathToFileURL(path.join(ROOT, 'src', 'lib', 'watchLink.js')).href);
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }

var U = 'https://seewhylive.online/?room=abc';

test('same targets, same order as the host Go Live row', async function() {
  var m = await modP;
  var h = await hostP;
  var ids = function(list) { return list.map(function(t) { return t.id + ':' + t.label + ':' + (t.site || ''); }); };
  assert.deepStrictEqual(ids(m.viewerShareTargets(U, 'Show', 'Sam')), ids(h.shareTargets(U, 'Show')));
});

test('worded for a viewer, a known host, or the host themself', async function() {
  var m = await modP;
  assert.strictEqual(m.viewerShareMessage(U, 'Late show', 'Sam'), 'Sam is live on SeeWhy LIVE: Late show. Join me: ' + U);
  assert.strictEqual(m.viewerShareMessage(U, '', ''), "I'm watching live on SeeWhy LIVE. Join me: " + U);
  assert.strictEqual(m.viewerShareMessage(U, 'Q&A', 'Sam', true), "I'm live on SeeWhy LIVE: Q&A. Watch here: " + U);
  var x = m.viewerShareTargets(U, 'Q&A #1', 'Sam')[0];
  assert.strictEqual(x.href, 'https://x.com/intent/post?text=' + encodeURIComponent('Sam is live on SeeWhy LIVE: Q&A #1') + '&url=' + encodeURIComponent(U));
});

test('tap behaviour: intent, phone share sheet, or copy (+ open site)', async function() {
  var m = await modP;
  var list = m.viewerShareTargets(U, '', '');
  var by = function(id) { return list.find(function(x) { return x.id === id; }); };
  var t = [by('x'), by('whatsapp'), by('instagram'), by('tiktok'), by('dm')];
  assert.strictEqual(m.targetAction(by('telegram'), { canNativeShare: true, isPhone: true }), 'open', 'Telegram is a t.me/share link');
  assert.strictEqual(by('telegram').href, 'https://t.me/share/url?url=' + encodeURIComponent(U) + '&text=' + encodeURIComponent("I'm watching live on SeeWhy LIVE"));
  var phone = { canNativeShare: true, isPhone: true };
  var desk = { canNativeShare: false, isPhone: false };
  assert.strictEqual(m.targetAction(t[0], phone), 'open');
  assert.strictEqual(m.targetAction(t[1], phone), 'open', 'WhatsApp is a wa.me link');
  assert.strictEqual(t[1].href, 'https://wa.me/?text=' + encodeURIComponent(m.viewerShareMessage(U, '', '')));
  assert.strictEqual(m.targetAction(t[2], phone), 'native');
  assert.strictEqual(m.targetAction(t[2], desk), 'copy-open');
  assert.strictEqual(m.targetAction(t[2], { canNativeShare: true, isPhone: false }), 'copy-open');
  assert.strictEqual(m.targetAction(t[4], phone), 'copy');
  assert.strictEqual(m.isPhoneUA('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)'), true);
  assert.strictEqual(m.isPhoneUA('Mozilla/5.0 (Windows NT 10.0)'), false);
  assert.strictEqual(m.roomQrFileName('a1b2-c3/../x'), 'seewhy-room-a1b2-c3x-qr.png');
  assert.strictEqual(m.roomQrFileName(''), 'seewhy-room-room-qr.png');
});

test('sheet: local QR, save PNG, targets, copy link; the stage SHARE button opens it', function() {
  var sheet = read('frontend/src/components/share/ShareSheet.jsx');
  assert.match(sheet, /import \{ QRCodeCanvas \} from 'qrcode\.react'/);
  assert.match(sheet, /data-testid="viewer-share-save-qr"/);
  assert.match(sheet, /viewerShareTargets\(shareUrl, title, props\.hostName, props\.isHost\)/);
  assert.match(sheet, /data-testid="viewer-share-copy"/);
  assert.match(sheet, /role="dialog"/);
  // No old deep links that open blank pages (instagram://, snapchat scan).
  assert.doesNotMatch(sheet, /instagram:\/\/|snapchat/);
  var room = read('frontend/src/components/LiveRoomPage.jsx');
  assert.match(room, /var shareRoomLink = function\(\) \{\s*setShowShareSheet\(true\);\s*\};/);
  assert.match(room, /isHost=\{role === 'host' \|\| role === 'cohost'\}/);
  assert.ok(JSON.parse(read('frontend/package.json')).dependencies['qrcode.react']);
});
