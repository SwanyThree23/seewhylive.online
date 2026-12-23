'use strict';
// Bluesky posts: pictures, scheduling, reach, counted links.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

process.env.VAULT_SECRET = process.env.VAULT_SECRET || 'ab'.repeat(32);
const vault = require('../vault');
const bsky = require('../lib/bluesky');
const APP_PW = ['k3', 'q7', 'z2', 'w9'].map((x) => x.repeat(2)).join('-');

// A tiny JPEG: SOI, APP0 (JFIF), APP1 (Exif with "GPS"), COM, DQT, SOS + data, EOI.
function seg(marker, payload) { const b = Buffer.alloc(4); b[0] = 0xFF; b[1] = marker; b.writeUInt16BE(payload.length + 2, 2); return Buffer.concat([b, payload]); }
const JPEG = Buffer.concat([
  Buffer.from([0xFF, 0xD8]),
  seg(0xE0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'binary')),
  seg(0xE1, Buffer.from('Exif\0\0GPS-LAT-51.5-LON-0.12', 'binary')),
  seg(0xFE, Buffer.from('a comment', 'binary')),
  seg(0xDB, Buffer.alloc(65, 1)),
  Buffer.from([0xFF, 0xDA, 0x00, 0x08, 1, 2, 3, 4, 5, 6, 0xAB, 0xCD, 0xEF, 0xFF, 0xD9]),
]);

function fake() {
  const calls = [];
  let fail = null;
  async function f(url, init) {
    init = init || {};
    const nsid = url.split('/xrpc/')[1].split('?')[0];
    calls.push({ nsid, url, init });
    const ok = (data) => ({ ok: true, status: 200, json: async () => data });
    if (fail && nsid === 'com.atproto.repo.createRecord') return { ok: false, status: fail, json: async () => ({}) };
    if (nsid === 'com.atproto.server.createSession') return ok({ did: 'did:plc:abc123', handle: 'maya.bsky.social', accessJwt: 'access-1' });
    if (nsid === 'com.atproto.repo.uploadBlob') return ok({ blob: { $type: 'blob', ref: { $link: 'bafy' }, mimeType: 'image/jpeg', size: init.body.length } });
    if (nsid === 'com.atproto.repo.createRecord') return ok({ uri: 'at://did:plc:abc123/app.bsky.feed.post/3k' + calls.length, cid: 'c' });
    if (nsid === 'app.bsky.feed.getPosts') {
      const uris = new URL(url).searchParams.getAll('uris');
      return ok({ posts: uris.map((u) => ({ uri: u, likeCount: 7, repostCount: 2, replyCount: 1, quoteCount: 0 })) });
    }
    return { ok: false, status: 404, json: async () => ({}) };
  }
  f.calls = calls;
  f.failWith = (s) => { fail = s; };
  return f;
}

async function make() {
  const db = new Database(':memory:');
  const fetch = fake();
  let t = 1_700_000_000_000;
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bsky-'));
  const b = bsky.create({ db, vault, fetch, dataDir, appUrl: 'https://seewhylive.online', now: () => t });
  await b.link('u1', 'maya.bsky.social', APP_PW);
  return { db, fetch, b, dataDir, tick: (ms) => { t += ms; }, now: () => t };
}

test('cleanJpeg drops EXIF and comments, keeps the picture', () => {
  const out = bsky.cleanJpeg(JPEG);
  assert.ok(out);
  assert.ok(!out.includes(Buffer.from('GPS')), 'location gone');
  assert.ok(!out.includes(Buffer.from('a comment')));
  assert.ok(out.includes(Buffer.from('JFIF')), 'JFIF header kept');
  assert.deepStrictEqual([...out.subarray(-5)], [0xAB, 0xCD, 0xEF, 0xFF, 0xD9], 'image data untouched');
  assert.strictEqual(bsky.cleanJpeg(Buffer.from('\x89PNG\r\n', 'binary')), null);
  assert.strictEqual(bsky.cleanJpeg(Buffer.from([0xFF, 0xD8, 0x00])), null);
});

test('imageFrom: JPEG data URLs only, 1 MB max', () => {
  assert.ok(bsky.imageFrom('data:image/jpeg;base64,' + JPEG.toString('base64')));
  assert.throws(() => bsky.imageFrom('data:image/png;base64,' + JPEG.toString('base64')), /couldn.t be read/);
  assert.throws(() => bsky.imageFrom(Buffer.from('not a jpeg').toString('base64')), /must be JPEG/);
  assert.throws(() => bsky.imageFrom(Buffer.alloc(bsky.MAX_IMAGE_BYTES + 10, 0xFF).toString('base64')), /too big/);
});

test('a post with a picture uploads the cleaned JPEG and embeds it with alt text', async () => {
  const { b, fetch } = await make();
  const out = await b.post('u1', { text: 'Tonight!', url: 'https://seewhylive.online/?room=r1', image: JPEG.toString('base64'), alt: 'The stage' });
  const up = fetch.calls.find((c) => c.nsid === 'com.atproto.repo.uploadBlob');
  assert.strictEqual(up.init.headers['Content-Type'], 'image/jpeg');
  assert.ok(!up.init.body.includes(Buffer.from('GPS')), 'uploaded without EXIF');
  const rec = JSON.parse(fetch.calls.find((c) => c.nsid === 'com.atproto.repo.createRecord').init.body).record;
  assert.strictEqual(rec.embed.$type, 'app.bsky.embed.images');
  assert.strictEqual(rec.embed.images[0].alt, 'The stage');
  assert.ok(rec.text.endsWith('\nhttps://seewhylive.online/?room=r1'), 'link shown as written');
  assert.strictEqual(rec.facets[0].features[0].uri, 'https://seewhylive.online/api/go/' + out.id, 'goes through the counted link');
});

test('counted link: redirects only to the stored page, bots are not counted', async () => {
  const { b, fetch } = await make();
  const out = await b.post('u1', { text: 'x', url: 'https://seewhylive.online/?room=r2' });
  const rec = JSON.parse(fetch.calls.find((c) => c.nsid === 'com.atproto.repo.createRecord').init.body).record;
  assert.strictEqual(rec.embed.external.uri, 'https://seewhylive.online/api/go/' + out.id);
  assert.strictEqual(b.click(out.id, 'Mozilla/5.0 (iPhone)'), 'https://seewhylive.online/?room=r2');
  b.click(out.id, 'Mozilla/5.0 (Macintosh)');
  b.click(out.id, 'Bluesky Cardyb/1.1 (+https://bsky.app) preview bot');
  assert.strictEqual(b.click('../../x', 'Mozilla'), null);
  assert.strictEqual(b.click('zzzzzzzz', 'Mozilla'), null);
  const list = await b.posts('u1');
  assert.strictEqual(list[0].clicks, 2);
});

test('reach per post: Bluesky counts plus clicks, refreshed at most every 10 minutes', async () => {
  const { b, fetch, tick } = await make();
  const out = await b.post('u1', { text: 'hello', url: 'https://seewhylive.online/?room=r3', source: 'clip' });
  b.click(out.id, 'Mozilla/5.0');
  let list = await b.posts('u1');
  assert.deepStrictEqual([list[0].likes, list[0].reposts, list[0].replies, list[0].quotes, list[0].clicks, list[0].reach, list[0].source], [7, 2, 1, 0, 1, 11, 'clip']);
  const getPosts = () => fetch.calls.filter((c) => c.nsid === 'app.bsky.feed.getPosts').length;
  assert.strictEqual(getPosts(), 1);
  await b.posts('u1');
  assert.strictEqual(getPosts(), 1, 'cached');
  tick(11 * 60 * 1000);
  await b.posts('u1');
  assert.strictEqual(getPosts(), 2);
  assert.ok(fetch.calls.find((c) => c.nsid === 'app.bsky.feed.getPosts').url.startsWith('https://public.api.bsky.app/'), 'public counts, no sign-in');
});

test('scheduling: rules, posting when due, cancel', async () => {
  const { b, tick, now, fetch } = await make();
  assert.throws(() => b.schedule('u1', { text: 'x', runAt: now() + 1000 }), /at least a minute/);
  assert.throws(() => b.schedule('u1', { text: 'x', runAt: now() + 31 * 86400000 }), /30 days/);
  assert.throws(() => b.schedule('u1', { text: 'x', url: 'https://evil.example', runAt: now() + 120000 }), /only link/);
  assert.throws(() => b.schedule('u2', { text: 'x', runAt: now() + 120000 }), /Link a Bluesky/);
  const a = b.schedule('u1', { text: 'Show at 8', url: 'https://seewhylive.online/?room=r4', image: JPEG.toString('base64'), alt: 'poster', runAt: now() + 120000 });
  const c = b.schedule('u1', { text: 'never', runAt: now() + 180000 });
  assert.strictEqual(a.status, 'pending');
  assert.strictEqual(a.hasImage, true);
  assert.deepStrictEqual(b.cancel('u1', c.id), { cancelled: true });
  assert.throws(() => b.cancel('u1', c.id), /isn.t waiting/);
  assert.throws(() => b.cancel('u9', a.id), /isn.t waiting/, 'someone else cannot cancel');
  assert.strictEqual(await b.runDue(), 0, 'not due yet');
  tick(5 * 60 * 1000);
  assert.strictEqual(await b.runDue(), 1);
  const q = b.scheduled('u1');
  assert.strictEqual(q.find((x) => x.id === a.id).status, 'posted');
  assert.strictEqual(q.find((x) => x.id === c.id).status, 'cancelled');
  assert.strictEqual(fetch.calls.filter((x) => x.nsid === 'com.atproto.repo.uploadBlob').length, 1, 'picture went with it');
  const posts = await b.posts('u1');
  assert.strictEqual(posts[0].source, 'scheduled');
  assert.strictEqual(posts[0].hasImage, true);
  assert.strictEqual(await b.runDue(), 0, 'sent once');
});

test('scheduling: busy Bluesky retries twice, then fails with a reason; at most 20 waiting', async () => {
  const { b, tick, now, fetch } = await make();
  const a = b.schedule('u1', { text: 'retry me', runAt: now() + 61000 });
  fetch.failWith(429);
  tick(62000); await b.runDue();
  assert.strictEqual(b.scheduled('u1')[0].status, 'pending');
  tick(5 * 60000); await b.runDue();
  assert.strictEqual(b.scheduled('u1')[0].status, 'pending');
  tick(5 * 60000); await b.runDue();
  const f = b.scheduled('u1').find((x) => x.id === a.id);
  assert.strictEqual(f.status, 'failed');
  assert.match(f.error, /rate-limiting/);
  fetch.failWith(null);
  for (let i = 0; i < bsky.MAX_PENDING; i++) b.schedule('u1', { text: 'p' + i, runAt: now() + 3600000 });
  assert.throws(() => b.schedule('u1', { text: 'one more', runAt: now() + 3600000 }), /20 posts waiting/);
});

test('account purge removes link, posts, waiting posts and their pictures', async () => {
  const { b, now, dataDir } = await make();
  await b.post('u1', { text: 'x' });
  b.schedule('u1', { text: 'y', image: JPEG.toString('base64'), runAt: now() + 120000 });
  const dir = path.join(dataDir, 'bluesky-images');
  assert.strictEqual(fs.readdirSync(dir).length, 1);
  b.purgeUser('u1');
  assert.strictEqual(fs.readdirSync(dir).length, 0);
  assert.deepStrictEqual(b.status('u1'), { linked: false });
  assert.deepStrictEqual(await b.posts('u1'), []);
  assert.deepStrictEqual(b.scheduled('u1'), []);
});

test('wiring: counted link route, scheduler, account purge', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /app\.get\('\/api\/go\/:id'/);
  assert.match(src, /bluesky\.runDue\(\)/);
  assert.match(src, /bluesky\.purgeUser\(uid\)/);
  const r = fs.readFileSync(path.join(__dirname, '..', 'routes', 'bluesky.js'), 'utf8');
  for (const p of ["'/posts'", "'/schedule'", "'/scheduled'", "'/scheduled/:id'"]) assert.ok(r.includes(p), p);
});
