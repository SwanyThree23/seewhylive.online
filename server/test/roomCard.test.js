'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const rc = require('../lib/roomCard');

const JPEG = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 0x10, 0x4A, 0x46]), Buffer.alloc(100, 1)]);
const base = { roomId: 'r1', siteName: 'SeeWhy LIVE', defaultImage: 'https://site.test/og/room.png', roomUrl: 'https://site.test/?room=r1', cardUrl: 'https://site.test/api/r/r1' };
const meta = (html, prop) => { const m = new RegExp('<meta (?:property|name)="' + prop + '" content="([^"]*)"').exec(html); return m && m[1]; };

test('live room card: host, title, host picture, big-image card, sends people on', () => {
  const c = rc.create({ db: new Database(':memory:') });
  const html = c.page(Object.assign({}, base, { live: true, title: 'Friday Dominoes', hostName: 'Hana', pictureUrl: 'https://site.test/api/r/r1/picture?v=abc' }));
  assert.strictEqual(meta(html, 'og:title'), '🔴 Hana is live: Friday Dominoes');
  assert.strictEqual(meta(html, 'og:image'), 'https://site.test/api/r/r1/picture?v=abc');
  assert.strictEqual(meta(html, 'twitter:card'), 'summary_large_image');
  assert.match(html, /location\.replace\("https:\/\/site\.test\/\?room=r1"\)/);
  assert.match(html, /http-equiv="refresh" content="0;url=https:\/\/site\.test\/\?room=r1"/);
});

test('no picture picked: the default card picture', () => {
  const c = rc.create({ db: new Database(':memory:') });
  assert.strictEqual(meta(c.page(Object.assign({}, base, { live: false, hostName: 'Hana' })), 'og:image'), base.defaultImage);
  assert.match(meta(c.page(Object.assign({}, base, { live: false, hostName: 'Hana' })), 'og:title'), /Hana’s live room on SeeWhy LIVE/);
});

test('private room: no title, no host, no host picture', () => {
  const c = rc.create({ db: new Database(':memory:') });
  const html = c.page(Object.assign({}, base, { private: true, live: true, title: 'Secret plans', hostName: 'Hana', pictureUrl: 'https://site.test/p.jpg' }));
  assert.ok(!/Secret plans|Hana|p\.jpg/.test(html));
  assert.strictEqual(meta(html, 'og:image'), base.defaultImage);
});

test('a hostile title can\'t break out of the page', () => {
  const c = rc.create({ db: new Database(':memory:') });
  const html = c.page(Object.assign({}, base, { live: true, title: '"><script>alert(1)</script>', hostName: '</title><img src=x onerror=alert(1)>' }));
  assert.ok(!/<script>alert|<img src=x/.test(html));
  const evil = c.page(Object.assign({}, base, { roomUrl: 'https://site.test/?room=</script><script>alert(1)//' }));
  assert.ok(!/<\/script><script>alert/.test(evil.split('<script>location')[1] || ''));
});

test('link pictures: JPEG/PNG only, 2 MB max, one per host, removable', () => {
  const c = rc.create({ db: new Database(':memory:') });
  assert.strictEqual(c.setPicture('u1', Buffer.from('<svg/>')).ok, false);
  assert.strictEqual(c.setPicture('u1', Buffer.concat([JPEG, Buffer.alloc(c.MAX_BYTES)])).ok, false);
  const a = c.setPicture('u1', JPEG);
  assert.ok(a.ok); assert.match(a.etag, /^[a-f0-9]{16}$/);
  assert.strictEqual(c.picture('u1').mime, 'image/jpeg');
  assert.strictEqual(c.picture('u2'), null, 'another host has none of theirs');
  assert.strictEqual(c.clearPicture('u2'), false);
  assert.ok(c.picture('u1'));
  assert.strictEqual(c.clearPicture('u1'), true);
  assert.strictEqual(c.picture('u1'), null);
});
