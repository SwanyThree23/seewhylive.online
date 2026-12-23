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
