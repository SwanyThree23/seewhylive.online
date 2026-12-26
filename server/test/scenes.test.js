'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const url = require('url');
const roomState = require('../lib/roomState');

const SRC = path.join(__dirname, '..', '..', 'frontend', 'src');
const load = () => import(url.pathToFileURL(path.join(SRC, 'scenes.js')).href);
const HOST = { role: 'host', name: 'Ana' };

test('patchMany writes every key or none', () => {
  const rs = roomState.create();
  const ok = rs.patchMany('r', [{ key: 'layout', value: 'split' }, { key: 'brb', value: { msg: 'back soon' } }, { key: 'chyron', value: null }], HOST, 1000);
  assert.strictEqual(ok.ok, true);
  assert.deepStrictEqual(ok.entries.map((e) => e.key), ['layout', 'brb', 'chyron']);
  assert.strictEqual(rs.get('r', 'layout').value, 'split');
  assert.deepStrictEqual(rs.get('r', 'brb').value, { msg: 'back soon' });

  const v = rs.snapshot('r').v;
  const bad = rs.patchMany('r', [{ key: 'layout', value: 'grid' }, { key: 'layout2', value: 1 }], HOST);
  assert.strictEqual(bad.ok, false);
  assert.strictEqual(rs.get('r', 'layout').value, 'split', 'nothing written');
  assert.strictEqual(rs.patchMany('r', [{ key: 'layout', value: 'diagonal' }], HOST).error, 'invalid');
  assert.strictEqual(rs.patchMany('r', [{ key: 'layout', value: 'grid' }, { key: 'layout', value: 'split' }], HOST).error, 'duplicate-key');
  assert.strictEqual(rs.patchMany('r', [{ key: 'layout', value: 'grid' }], { role: 'viewer' }).error, 'forbidden');
  assert.strictEqual(rs.patchMany('r', [], HOST).error, 'bad-request');
  assert.strictEqual(rs.patchMany('r', new Array(9).fill({ key: 'layout', value: 'grid' }), HOST).error, 'bad-request');
  assert.strictEqual(rs.snapshot('r').v, v, 'refused batches do not bump the version');
});

test('starter scenes, sanitize, describe', async () => {
  const m = await load();
  const st = m.starterScenes('Friday Q&A', 'Ana');
  assert.deepStrictEqual(st.map((s) => s.name), ['Intro', 'Conversation', 'Interview', 'Be right back', 'Outro']);
  assert.deepStrictEqual(st[0].lowerThird, { text: 'Friday Q&A', subtitle: 'Ana' });
  const s = m.sanitizeScene({ id: 'bad id!', name: '  x\u0000y ', layout: 'diagonal', lowerThird: { text: '' }, ticker: '  ', brb: {} });
  assert.match(s.id, /^sc_/);
  assert.strictEqual(s.name, 'x y');
  assert.strictEqual(s.layout, 'grid');
  assert.strictEqual(s.lowerThird, null);
  assert.strictEqual(s.ticker, null);
  assert.deepStrictEqual(s.brb, { msg: '' });
  assert.strictEqual(m.describe(st[3]), 'Spotlight · BRB screen');
  assert.strictEqual(m.sanitizeScene(null), null);
});

test('a scene applied through room state is then the one on air', async () => {
  const m = await load();
  const rs = roomState.create();
  rs.patch('r', 'chyron', { text: 'old', color: '#112233', type: 'news' }, undefined, HOST);
  const intro = m.starterScenes('Show', 'Ana')[0];
  const before = rs.snapshot('r').keys;
  const changes = m.sceneChanges(intro, before);
  assert.deepStrictEqual(changes.map((c) => c.key), ['layout', 'chyron', 'ticker', 'brb']);
  assert.strictEqual(changes[1].value.color, '#112233', 'keeps the current lower-third style');
  assert.ok(rs.patchMany('r', changes, HOST).ok);
  const keys = rs.snapshot('r').keys;
  assert.ok(m.sceneMatches(intro, keys, 'featured'));
  assert.ok(!m.sceneMatches(intro, keys, 'grid'));
  const others = m.starterScenes('Show', 'Ana').slice(1);
  for (const o of others) assert.ok(!m.sceneMatches(o, keys, 'featured'), o.name + ' is not on air');
  // capture round-trips
  const cap = m.captureScene(keys, 'featured', 'Copy');
  assert.ok(m.sceneMatches(cap, keys, 'featured'));
});

test('wiring: socket batch, client patchMany, scenes strip for host/co-host', () => {
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /socket\.on\('state:patch-many'/);
  assert.match(idx, /roomState\.patchMany\(roomId, data\.changes/);
  const sync = fs.readFileSync(path.join(SRC, 'roomSync.js'), 'utf8');
  assert.match(sync, /emit\('state:patch-many', \{ changes: changes \}/);
  const room = fs.readFileSync(path.join(SRC, 'components', 'LiveRoomPage.jsx'), 'utf8');
  assert.match(room, /\(role === 'host' \|\| role === 'cohost'\) && roomSync\.ready (?:&& !simpleView )?&& \(\s*<ScenesBar/);
  assert.match(room, /roomSync\.patchMany\(sceneChanges\(scene, roomSync\.keys\)\)/);
});
