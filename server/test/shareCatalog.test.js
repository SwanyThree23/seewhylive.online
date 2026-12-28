'use strict';
// The one list of share places (frontend/src/shareCatalog.js, copied to
// src/lib/shareCatalog.js for the second app).
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var url = require('url');
var ROOT = path.join(__dirname, '..', '..');
var catP = import(url.pathToFileURL(path.join(ROOT, 'frontend', 'src', 'shareCatalog.js')).href);
var U = 'https://seewhylive.online/?room=abc&x=1';
var ctx = { url: U, text: 'Sam is live: Q&A #1', message: 'Sam is live: Q&A #1. Join me: ' + U };

test('both apps use the same file', function() {
  assert.strictEqual(fs.readFileSync(path.join(ROOT, 'src', 'lib', 'shareCatalog.js'), 'utf8'), fs.readFileSync(path.join(ROOT, 'frontend', 'src', 'shareCatalog.js'), 'utf8'),
    'copy frontend/src/shareCatalog.js to src/lib/shareCatalog.js');
});

test('Signal, X, Telegram, WhatsApp and more, each with the right link', async function() {
  var c = await catP;
  var t = c.buildShareTargets(ctx), by = {};
  t.forEach(function(x) { by[x.id] = x; });
  assert.deepStrictEqual(t.filter(function(x) { return x.primary; }).map(function(x) { return x.label; }), ['X', 'WhatsApp', 'Telegram', 'Signal', 'Facebook', 'Messenger']);
  var E = encodeURIComponent;
  assert.strictEqual(by.facebook.href, 'https://www.facebook.com/sharer/sharer.php?u=' + E(U));
  assert.strictEqual(by.threads.href, 'https://www.threads.net/intent/post?text=' + E(ctx.message));
  assert.strictEqual(by.bluesky.href, 'https://bsky.app/intent/compose?text=' + E(ctx.message));
  assert.strictEqual(by.reddit.href, 'https://www.reddit.com/submit?url=' + E(U) + '&title=' + E(ctx.text));
  assert.strictEqual(by.linkedin.href, 'https://www.linkedin.com/sharing/share-offsite/?url=' + E(U));
  assert.strictEqual(by.line.href, 'https://social-plugins.line.me/lineit/share?url=' + E(U) + '&text=' + E(ctx.text));
  assert.strictEqual(by.email.href, 'mailto:?subject=' + E(ctx.text) + '&body=' + E(ctx.message));
  assert.strictEqual(by.messenger.app, 'fb-messenger://share/?link=' + E(U));
  assert.strictEqual(by.viber.app, 'viber://forward?text=' + E(ctx.message));
  assert.strictEqual(by.sms.app, 'sms:?&body=' + E(ctx.message));
  assert.strictEqual(by.signal.copy, ctx.message);
  assert.ok(!by.signal.href && !by.signal.app, 'Signal has no public share link: share sheet or copy');
  // every link is https, mailto, or an app link we name here; nothing is double-encoded
  t.forEach(function(x) {
    [x.href, x.app, x.site].filter(Boolean).forEach(function(h) { assert.match(h, /^(https:\/\/|mailto:|fb-messenger:\/\/|viber:\/\/|sms:)/, x.id); assert.ok(!/%25/.test(h), x.id + ' double-encoded'); });
  });
  assert.strictEqual(new Set(t.map(function(x) { return x.id; })).size, t.length, 'ids are unique');
});

test('what a tap does on a phone and on a computer', async function() {
  var c = await catP;
  var by = {}; c.buildShareTargets(ctx).forEach(function(x) { by[x.id] = x; });
  var phone = { canNativeShare: true, isPhone: true }, desk = { canNativeShare: false, isPhone: false };
  var act = function(id, o) { return c.targetAction(by[id], o); };
  assert.deepStrictEqual([act('x', phone), act('x', desk)], ['open', 'open']);
  assert.deepStrictEqual([act('email', phone), act('email', desk)], ['go', 'go'], 'mail opens the mail app in the same tab');
  assert.deepStrictEqual([act('signal', phone), act('signal', desk)], ['native', 'copy'], 'Signal: phone share sheet, else copy');
  assert.strictEqual(act('signal', { canNativeShare: false, isPhone: true }), 'copy', 'old phone browser without a share sheet');
  assert.deepStrictEqual([act('messenger', phone), act('messenger', desk)], ['go', 'copy-open'], 'Messenger app on phones, messenger.com on computers');
  assert.deepStrictEqual([act('viber', phone), act('viber', desk)], ['go', 'copy']);
  assert.deepStrictEqual([act('instagram', phone), act('instagram', desk)], ['native', 'copy-open']);
  assert.strictEqual(act('dm', phone), 'copy');
  assert.ok(c.visibleTargets(c.buildShareTargets(ctx), { isPhone: false }).every(function(x) { return x.id !== 'sms'; }), 'no text message on computers');
  assert.ok(c.visibleTargets(c.buildShareTargets(ctx), { isPhone: true }).some(function(x) { return x.id === 'sms'; }));
  assert.strictEqual(c.copiedNote(by.signal), '✓ Copied. Paste it in a Signal chat');
  assert.strictEqual(c.copiedNote(by.instagram), '✓ Copied. Paste it in Instagram');
  assert.strictEqual(c.copiedNote(by.dm), '✓ Caption copied');
});

test('both share rows show the main apps first and a More apps toggle', function() {
  var sheet = fs.readFileSync(path.join(ROOT, 'frontend/src/components/share/ShareSheet.jsx'), 'utf8');
  var host = fs.readFileSync(path.join(ROOT, 'src/components/live/WatchLinkShare.jsx'), 'utf8');
  assert.match(sheet, /data-testid="viewer-share-more-apps"/);
  assert.match(host, /data-testid="share-more-apps"/);
  [sheet, host].forEach(function(s) { assert.match(s, /act === 'go'/); assert.match(s, /copiedNote\(t\)/); assert.match(s, /visibleTargets\(/); });
});
