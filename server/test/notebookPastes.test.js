'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const lib = require('../lib/showRemix');

const HOST = 'aaaaaaaa-0000-4000-8000-000000000001';
const OTHER = 'bbbbbbbb-0000-4000-8000-000000000002';
const T0 = 1700000000000;
const speech = (n) => Array.from({ length: n }, (_, i) => ({ ts: T0 + i * 15000, text: 'we talked about beats and the drop number ' + i }));

function setup() {
  process.env.OPENROUTER_API_KEY = 'test';
  const db = new Database(':memory:');
  let t = T0 + 3600000;
  const llm = { messages: { create: async () => ({ content: [{ text: 'Title: Drop\nStyle: house\n[Verse 1]\nWe built a beat' }] }) } };
  const remix = lib.create({ db, llm, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'nbp-')), now: () => t });
  const nb = require('../lib/showNotebook').create({ db, remix });
  const show = remix.saveShow({ roomId: 'r1', hostUserId: HOST, title: 'Beat night', startedAt: T0, lines: speech(10) });
  return { db, remix, nb, show, tick: (ms) => { t += ms; } };
}

test('keep pastes: notes pasted into a notebook are kept; same text once; newest first; owner only', () => {
  const s = setup();
  const n = s.nb.create(HOST, { title: 'Season one' });
  s.nb.addNote(HOST, n.id, { title: 'Plan', body: 'Next week we try a faster tempo with a guest singer.' });
  s.tick(1000);
  const p2 = s.nb.savePaste(HOST, { title: 'Sponsor read', body: 'Thanks to our sponsor for supporting the show tonight.' });
  let list = s.nb.listPastes(HOST);
  assert.deepStrictEqual(list.map((p) => p.title), ['Sponsor read', 'Plan']);
  assert.strictEqual(list[1].sourceLabel, 'Pasted');
  s.tick(1000);
  s.nb.savePaste(HOST, { title: 'Sponsor read v2', body: 'Thanks to our sponsor for supporting the show tonight.' });
  list = s.nb.listPastes(HOST);
  assert.strictEqual(list.length, 2, 'same text kept once');
  assert.strictEqual(list[0].title, 'Sponsor read v2');
  assert.throws(() => s.nb.savePaste(HOST, { body: 'hi' }), /few words/);
  assert.deepStrictEqual(s.nb.listPastes(OTHER), []);
  assert.throws(() => s.nb.removePaste(OTHER, p2.id), /not found/);
  s.nb.removePaste(HOST, p2.id);
  assert.strictEqual(s.nb.listPastes(HOST).length, 1);
});

test('paste from room: saved with its room and label', () => {
  const s = setup();
  const p = s.nb.savePaste(HOST, { title: 'Chat · Beat night', body: 'Ana: love this drop\nBen: play it again', source: 'room', roomId: 'room-123' });
  assert.strictEqual(p.source, 'room');
  assert.strictEqual(p.sourceLabel, 'From a room');
  assert.strictEqual(p.roomId, 'room-123');
  assert.strictEqual(s.nb.savePaste(HOST, { body: 'one two three four', source: 'nope' }).source, 'paste', 'unknown source: a plain paste');
});

test('export to notebook: a show, a Remix Studio result or a paste; into a new or existing notebook', async () => {
  const s = setup();
  const r1 = s.nb.exportTo(HOST, { newTitle: 'From the show', showId: s.show });
  assert.strictEqual(r1.created, true);
  assert.deepStrictEqual(r1.notebook.sources.map((x) => [x.kind, x.title]), [['show', 'Beat night']]);
  const song = await s.remix.remix(HOST, s.show, 'song');
  const r2 = s.nb.exportTo(HOST, { notebookId: r1.notebook.id, remixId: song.id });
  assert.strictEqual(r2.created, false);
  assert.deepStrictEqual(r2.notebook.sources.map((x) => x.title), ['Beat night', 'Song · Beat night']);
  const p = s.nb.savePaste(HOST, { title: 'Chat', body: 'Ana: love this drop so much', source: 'room' });
  const r3 = s.nb.exportTo(HOST, { notebookId: r1.notebook.id, pasteId: p.id });
  assert.strictEqual(r3.notebook.sources[2].title, 'Chat');
  assert.strictEqual(s.nb.listPastes(HOST).length, 1, 'exporting a paste or a result does not make another paste');
  assert.throws(() => s.nb.exportTo(HOST, { showId: s.show }), /Pick a notebook/);
  assert.throws(() => s.nb.exportTo(OTHER, { notebookId: r1.notebook.id, pasteId: p.id }), /not found/i);
  assert.throws(() => s.nb.exportTo(OTHER, { newTitle: 'Mine', remixId: song.id }), /not found/i);
  assert.throws(() => s.nb.exportTo(HOST, { notebookId: r1.notebook.id }), /Nothing to add/);
});

test('account deletion removes pastes', () => {
  const s = setup();
  s.nb.savePaste(HOST, { body: 'one two three four five' });
  s.nb.purgeUser(HOST);
  assert.strictEqual(s.db.prepare('SELECT COUNT(*) AS n FROM notebook_pastes').get().n, 0);
});

test('wiring: paste and export routes come before the catch-all show routes', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'routes', 'showRemix.js'), 'utf8');
  const catchAll = src.indexOf("router.get('/:id'");
  ["router.get('/pastes'", "router.post('/pastes'", "router.delete('/pastes/:pid'", "router.post('/to-notebook'"].forEach((r) => {
    const i = src.indexOf(r); assert.ok(i > 0 && i < catchAll, r);
  });
});
