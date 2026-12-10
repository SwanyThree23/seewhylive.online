'use strict';
// No anonymous viewers or panel guests: everyone in a room has a display name.
// The embedded player is exempt because it never joins a room (WHEP/HLS only).
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var dn = require('../lib/displayName');

test('real names pass', function() {
  ['Swany', 'Big Mike', 'Al', 'Guesthouse Gary', 'Viewer of Note', 'J-Rock 23'].forEach(function(n) {
    assert.ok(dn.isRealName(n), n);
  });
});

test('empty and placeholder names are refused', function() {
  [undefined, null, '', ' ', 'A', 'Guest', 'guest4821', 'Guest_12', 'Viewer', 'viewer-9', 'anon', 'Anonymous', 'user 7', 'undefined', 'null', '🛡 ', '\u0000\u0001'].forEach(function(n) {
    assert.ok(!dn.isRealName(n), String(n));
  });
});

test('clean trims, strips control chars and reserved prefixes, caps at 32', function() {
  assert.strictEqual(dn.clean('  Bob\u0007 '), 'Bob');
  assert.strictEqual(dn.clean('🛡 Mod'), 'Mod');
  assert.strictEqual(dn.clean('x'.repeat(40)).length, 32);
});

var INDEX = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');

test('join-room refuses viewers and guests without a name (hosts/mods exempt)', function() {
  var i = INDEX.indexOf('No anonymous viewers or panel guests');
  assert.ok(i > 0);
  var block = INDEX.slice(i, i + 500);
  assert.match(block, /\['host', 'cohost', 'owner', 'admin'\]\.indexOf\(role\) < 0 && !displayName\.isRealName\(data\.username\)/);
  assert.match(block, /nameRequired: true/);
  // the check runs before the socket joins the room
  assert.ok(i < INDEX.indexOf('socket.join(roomId);', INDEX.indexOf("socket.on('join-room'")));
});

test('renaming to a placeholder is refused', function() {
  var i = INDEX.indexOf("socket.on('update-username'");
  assert.match(INDEX.slice(i, i + 1200), /!displayName\.isRealName\(newName\)[\s\S]*username-rejected/);
});

test('the client mirrors the rule and has no "join anonymously" button', function() {
  var fe = path.join(__dirname, '..', '..', 'frontend', 'src');
  var app = fs.readFileSync(path.join(fe, 'App.jsx'), 'utf8');
  assert.ok(!/Join anonymously/i.test(app));
  assert.match(app, /ack && ack\.nameRequired/);
  var clientRe = fs.readFileSync(path.join(fe, 'displayName.js'), 'utf8').match(/PLACEHOLDER = (\/.*\/i);/)[1];
  var serverRe = fs.readFileSync(path.join(__dirname, '..', 'lib', 'displayName.js'), 'utf8').match(/PLACEHOLDER = (\/.*\/i);/)[1];
  assert.strictEqual(clientRe, serverRe);
  var panel = fs.readFileSync(path.join(fe, 'pages', 'PanelStandalonePage.jsx'), 'utf8');
  assert.ok(!/useState\('Viewer'\)/.test(panel));
});

test('the embedded player never joins a room, so it needs no name', function() {
  var player = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'embed', 'player.js'), 'utf8');
  assert.ok(!/join-room/.test(player));
});
