'use strict';
// frontend/src/templates.js: kits point at real tools, focus mode never empties a menu.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const fe = (p) => import(pathToFileURL(path.join(__dirname, '..', '..', 'frontend', 'src', p)).href);

test('kits: every tool is a real tab, every kit fills a show and a newsletter', async () => {
  const t = await fe('templates.js');
  const n = await fe('design/navGroups.js');
  const ids = new Set(n.NAV_GROUPS.flatMap((g) => g.tabs.map((x) => x.id)));
  assert.ok(ids.has('templates'));
  for (const k of t.KITS) {
    for (const id of k.tools) assert.ok(ids.has(id), k.id + ' → ' + id);
    assert.ok(k.show.title && k.show.desc && ['weekly', 'none'].includes(k.show.recur), k.id);
    assert.ok(k.newsletter.subject && k.newsletter.body.includes('[your name]') && k.post, k.id);
  }
  assert.strictEqual(new Set(t.TEXT.map((x) => x.id)).size, t.TEXT.length);
});

test('focus mode keeps Templates and the open tab, and falls back to all tools', async () => {
  const t = await fe('templates.js');
  const tabs = [{ id: 'room' }, { id: 'templates' }, { id: 'brand' }, { id: 'music' }];
  const f = { kit: 'x', label: 'X', tools: ['room'] };
  assert.deepStrictEqual(t.focusFilter(tabs, f, 'brand').map((x) => x.id), ['room', 'templates', 'brand']);
  assert.deepStrictEqual(t.focusFilter([{ id: 'a' }, { id: 'b' }], f).map((x) => x.id), ['a', 'b']);
  assert.strictEqual(t.focusFilter(tabs, null), tabs);
});

test('text helpers: subject line split, name filled in', async () => {
  const t = await fe('templates.js');
  assert.deepStrictEqual(t.splitSubject('Subject: Hi there\n\nBody'), { subject: 'Hi there', body: 'Body' });
  assert.deepStrictEqual(t.splitSubject('No subject'), { subject: '', body: 'No subject' });
  assert.strictEqual(t.fillName('Bye, [your name]', 'Dee'), 'Bye, Dee');
  assert.strictEqual(t.fillName('Bye, [your name]', ''), 'Bye, [your name]');
});

test('inline pickers: Newsletter, Schedule and the song/episode story box use them', () => {
  const fs = require('fs');
  const c = (f) => fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', f), 'utf8');
  assert.match(c('NewsletterTab.jsx'), /<TemplatePicker use="newsletter"/);
  assert.match(c('ScheduleTab.jsx'), /<TemplatePicker use="schedule"/);
  assert.match(c('RemixStudioTab.jsx'), /<TemplatePicker use="story" kind=\{props\.kind\}/);
  assert.match(c('TemplatePicker.jsx'), /window\.confirm\('Replace what you/);
});

test('room poll and head-to-head templates fit the room limits and are wired in', async () => {
  const fs = require('fs');
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'templates.js'), 'utf8');
  const mod = await import('data:text/javascript,' + encodeURIComponent(src));
  const kits = mod.KITS.map(k => k.id).concat('any');
  assert.ok(mod.POLLS.length >= 12 && mod.VERSUS.length >= 4);
  mod.POLLS.forEach(p => {
    assert.ok(kits.includes(p.kit), p.id);
    assert.ok(p.q.length <= 200 && p.opts.length >= 2 && p.opts.length <= 4, p.id);
    p.opts.forEach(o => assert.ok(o.length <= 80));
  });
  mod.VERSUS.forEach(v => assert.ok(kits.includes(v.kit) && v.sec >= 10 && v.sec <= 300, v.id));
  assert.deepStrictEqual(new Set(mod.POLLS.map(p => p.id)).size, mod.POLLS.length);
  assert.strictEqual(mod.forKit(mod.POLLS, 'music')[0].kit, 'music');
  const room = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'LiveRoomPage.jsx'), 'utf8');
  assert.match(room, /<PollStarters onPick=\{setPollDraft\} \/>/);
  assert.match(room, /<VersusStarters onPick=\{setVsDraft\} \/>/);
});
