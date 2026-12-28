'use strict';
const test = require('node:test');
const assert = require('node:assert');
const rl = require('../lib/roomLinks');

test('room links: only safe web links, shown with their real domain', () => {
  assert.deepStrictEqual(rl.clean('https://www.Example.com/slides?x=1'), { url: 'https://www.example.com/slides?x=1', host: 'example.com' });
  assert.strictEqual(rl.clean('docs.google.com/form').url, 'https://docs.google.com/form', 'https:// added');
  for (const bad of ['javascript:alert(1)', 'data:text/html,hi', 'file:///etc/passwd', 'ftp://x.com/a', 'https://user:pw@bank.com', 'https://bank.com@evil.com/', 'https://localhost/', 'https://exa mple.com', '', 'https://a.com/' + 'x'.repeat(600)]) {
    assert.ok(rl.clean(bad).error, 'refused: ' + bad.slice(0, 40));
  }
});

test('room links: add, limits, duplicates, remove, forget', () => {
  const R = 'room-' + Date.now();
  assert.strictEqual(rl.add(R, '', 'https://shop.example.com').links[0].title, 'shop.example.com', 'title defaults to the domain');
  const t = rl.add(R, '  My\nslides  ', 'https://slides.example.com').links[1];
  assert.strictEqual(t.title, 'My slides');
  assert.match(rl.add(R, 'again', 'https://slides.example.com').error, /already/);
  rl.add(R, 'c', 'https://c.example.com'); rl.add(R, 'd', 'https://d.example.com'); rl.add(R, 'e', 'https://e.example.com');
  assert.match(rl.add(R, 'f', 'https://f.example.com').error, /Up to 5/);
  assert.strictEqual(rl.add(R, 'x'.repeat(100), 'nope').ok, false);
  assert.ok(rl.remove(R, t.id).ok); assert.strictEqual(rl.list(R).length, 4);
  assert.strictEqual(rl.remove(R, 'missing').ok, false);
  rl.forget(R); assert.deepStrictEqual(rl.list(R), []);
  assert.strictEqual(rl.add(R, 'x'.repeat(100), 'https://long.example.com').links[0].title.length, rl.TITLE_MAX);
  rl.forget(R);
});
