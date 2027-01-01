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
  const calls = [];
  const db = new Database(':memory:');
  const llm = { messages: { create: async (p) => { calls.push(p); return { content: [{ text: 'The drop came in at [S1 00:30].' }] }; } } };
  let t = T0 + 3600000;
  const remix = lib.create({ db, llm, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'nbs-')), now: () => t });
  const nb = require('../lib/showNotebook').create({ db, remix });
  const a = remix.saveShow({ roomId: 'r1', hostUserId: HOST, title: 'Beat night', startedAt: T0, lines: speech(10) });
  return { db, remix, nb, a, calls, tick: (ms) => { t += ms; } };
}

test('export: every source as one document, with timestamps, notes and answered questions; owner only; no AI call', async () => {
  const s = setup();
  const n = s.nb.create(HOST, { title: 'Season one', showIds: [s.a] });
  s.nb.addNote(HOST, n.id, { title: 'Plan', body: 'Next week we try a faster tempo with a guest singer.' });
  await s.nb.question(HOST, n.id, 'When did the drop come in?');
  const calls = s.calls.length;
  const e = s.nb.exportText(HOST, n.id);
  assert.strictEqual(s.calls.length, calls, 'no AI call');
  assert.match(e.text, /^# Season one\n/);
  assert.match(e.text, /## S1 · Beat night \(live show transcript/);
  assert.match(e.text, /\[00:15\] we talked about beats and the drop number 1/);
  assert.match(e.text, /## S2 · Plan \(notes\)\n\nNext week we try/);
  assert.match(e.text, /\*\*Q: When did the drop come in\?\*\*\n\nThe drop came in at \[S1 00:30\]\./);
  assert.ok(e.words > 50);
  assert.throws(() => s.nb.exportText(OTHER, n.id), /not found/);
});

test('question list: save for later, asking keeps the answer, re-asking updates it, no duplicates, delete', async () => {
  const s = setup();
  const n = s.nb.create(HOST, { title: 'Season one', showIds: [s.a] });
  assert.throws(() => s.nb.saveQuestion(HOST, n.id, 'x'), /Type a question/);
  const saved = s.nb.saveQuestion(HOST, n.id, 'What did viewers ask most?');
  assert.strictEqual(s.calls.length, 0, 'saving does not use AI');
  assert.strictEqual(s.nb.saveQuestion(HOST, n.id, 'what did viewers ask most?').id, saved.id, 'same question: same entry');
  let q = s.nb.get(HOST, n.id).questions;
  assert.deepStrictEqual(q.map((x) => [x.question, x.answer]), [['What did viewers ask most?', null]]);
  await s.nb.question(HOST, n.id, 'What did viewers ask most?');
  q = s.nb.get(HOST, n.id).questions;
  assert.strictEqual(q.length, 1);
  assert.match(q[0].answer, /drop came in/);
  s.tick(1000);
  await s.nb.question(HOST, n.id, 'Which moment was best?');
  assert.strictEqual(s.nb.get(HOST, n.id).questions.length, 2);
  assert.strictEqual(s.nb.list(HOST)[0].questions, 2);
  assert.throws(() => s.nb.saveQuestion(OTHER, n.id, 'Sneaky question?'), /not found/);
  assert.strictEqual(s.nb.removeQuestion(HOST, n.id, saved.id).questions.length, 1);
  s.nb.remove(HOST, n.id);
  assert.strictEqual(s.db.prepare('SELECT COUNT(*) AS n FROM notebook_questions').get().n, 0, 'deleted with the notebook');
});

test('shelf: shelved notebooks come first, newest shelved first; off the shelf goes back; owner only; capped', () => {
  const s = setup();
  const a = s.nb.create(HOST, { title: 'A' }); s.tick(1000);
  const b = s.nb.create(HOST, { title: 'B' }); s.tick(1000);
  const c = s.nb.create(HOST, { title: 'C' }); s.tick(1000);
  assert.deepStrictEqual(s.nb.list(HOST).map((x) => x.title), ['C', 'B', 'A']);
  assert.ok(s.nb.shelve(HOST, a.id, true).shelvedAt);
  s.tick(1000); s.nb.shelve(HOST, b.id, true);
  assert.deepStrictEqual(s.nb.list(HOST).map((x) => x.title + (x.shelvedAt ? '*' : '')), ['B*', 'A*', 'C']);
  const first = s.nb.get(HOST, a.id).shelvedAt; s.tick(1000);
  assert.strictEqual(s.nb.shelve(HOST, a.id, true).shelvedAt, first, 'shelving again keeps its place');
  assert.strictEqual(s.nb.shelve(HOST, b.id, false).shelvedAt, null);
  assert.throws(() => s.nb.shelve(OTHER, a.id, true), /not found/);
  for (let i = 0; i < 11; i++) { const x = s.nb.create(HOST, { title: 'N' + i }); s.nb.shelve(HOST, x.id, true); }
  assert.throws(() => s.nb.shelve(HOST, c.id, true), /shelf holds 12/);
});

test('account deletion removes question lists too', async () => {
  const s = setup();
  const n = s.nb.create(HOST, { title: 'S', showIds: [s.a] });
  s.nb.saveQuestion(HOST, n.id, 'Saved for later?');
  s.nb.purgeUser(HOST);
  assert.strictEqual(s.db.prepare('SELECT COUNT(*) AS n FROM notebook_questions').get().n, 0);
});

test('wiring: shelf, export and question routes exist', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'routes', 'showRemix.js'), 'utf8');
  ['/notebooks/:nb/shelf', '/notebooks/:nb/export', '/notebooks/:nb/questions', '/notebooks/:nb/questions/:qid'].forEach((r) => assert.ok(src.indexOf("'" + r + "'") !== -1, r));
});

test('times count from the start of the show, whether the start was saved in seconds (older shows) or ms', () => {
  const s = setup();
  const lines = [{ ts: T0 + 5000, text: 'hello everyone welcome' }, { ts: T0 + 95000, text: 'now the drop' }];
  assert.strictEqual(lib.startMs({ started_at: T0 / 1000 }, lines), T0, 'seconds → ms');
  assert.strictEqual(lib.startMs({ started_at: T0 }, lines), T0);
  assert.strictEqual(lib.startMs({ started_at: null }, lines), T0 + 5000, 'no start: first line');
  assert.strictEqual(lib.startMs({ started_at: T0 + 60000 }, lines), T0 + 5000, 'never after the first line');
  // A show saved the way rooms do it (start in seconds) reads [00:05] and [01:35].
  const id = s.remix.saveShow({ roomId: 'r9', hostUserId: HOST, title: 'Secs', startedAt: Math.floor(T0 / 1000), lines: speech(10) });
  assert.strictEqual(s.db.prepare('SELECT started_at FROM show_transcripts WHERE id = ?').get(id).started_at, T0, 'stored in ms');
  const g = s.remix.get(HOST, id);
  assert.match(g.text, /^\[00:00\] we talked/);
  assert.match(g.text, /\[02:15\] we talked about beats and the drop number 9/);
  // An older row already stored in seconds reads right too.
  s.db.prepare('UPDATE show_transcripts SET started_at = ? WHERE id = ?').run(Math.floor(T0 / 1000), id);
  assert.match(s.remix.get(HOST, id).text, /\[02:15\] we talked about beats and the drop number 9/);
});
