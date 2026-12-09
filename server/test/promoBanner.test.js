'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var pb = require('../lib/promoBanner');

var NOW = 1800000000;

test('validate requires text and a future endsAt within 90 days', function() {
  assert.ok(pb.validate({}, NOW).error);
  assert.ok(pb.validate({ text: 'Hi', endsAt: NOW - 1 }, NOW).error);
  assert.ok(pb.validate({ text: 'Hi', endsAt: NOW + 91 * 86400 }, NOW).error);
  var ok = pb.validate({ text: '  Win a shoutout  ', endsAt: NOW + 3600 }, NOW).banner;
  assert.deepStrictEqual(ok, { text: 'Win a shoutout', link: '', endsAt: NOW + 3600, drawAt: NOW + 3600, closedText: 'Entries closed' });
});

test('validate rejects drawAt before endsAt and unsafe links', function() {
  assert.ok(pb.validate({ text: 'x', endsAt: NOW + 100, drawAt: NOW + 50 }, NOW).error);
  ['javascript:alert(1)', 'http://x.com', '//evil.com', 'data:text/html,x'].forEach(function(l) {
    assert.ok(pb.validate({ text: 'x', endsAt: NOW + 100, link: l }, NOW).error, l);
  });
  assert.strictEqual(pb.validate({ text: 'x', endsAt: NOW + 100, link: '/?tab=discover' }, NOW).banner.link, '/?tab=discover');
  assert.strictEqual(pb.validate({ text: 'x', endsAt: NOW + 100, link: 'https://seewhylive.online/rules' }, NOW).banner.link, 'https://seewhylive.online/rules');
});

test('publicView phases: open, closed, hidden, inactive', function() {
  var row = { active: 1, text: 'Win', link: '', closed_text: 'Entries closed', ends_at: NOW + 10, draw_at: NOW + 20 };
  assert.deepStrictEqual(pb.publicView(row, NOW), { phase: 'open', text: 'Win', link: '', endsAt: NOW + 10 });
  assert.deepStrictEqual(pb.publicView(row, NOW + 15), { phase: 'closed', text: 'Entries closed', link: '', drawAt: NOW + 20 });
  assert.strictEqual(pb.publicView(row, NOW + 20), null);
  assert.strictEqual(pb.publicView(Object.assign({}, row, { active: 0 }), NOW), null);
  assert.strictEqual(pb.publicView(null, NOW), null);
});

test('index.js: write routes are admin/owner only', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  ['put', 'delete'].forEach(function(m) {
    var r = src.slice(src.indexOf("app." + m + "('/api/promo-banner'"));
    r = r.slice(0, r.indexOf('\n});'));
    assert.match(r, /requireAuth/);
    assert.match(r, /req\.user\.role !== 'admin' && req\.user\.role !== 'owner'\) return res\.status\(403\)/);
  });
});
