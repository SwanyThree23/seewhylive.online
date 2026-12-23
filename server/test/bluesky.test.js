'use strict';

const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const express = require('express');
const http = require('http');
const jwt = require('jsonwebtoken');

process.env.VAULT_SECRET = process.env.VAULT_SECRET || 'ab'.repeat(32);
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const vault = require('../vault');
const bsky = require('../lib/bluesky');

// Built at run time: a made-up app password, never a real one.
const APP_PW = ['k3', 'q7', 'z2', 'w9'].map((x) => x.repeat(2)).join('-');

function fakeBluesky() {
  const calls = [];
  async function f(url, init) {
    const nsid = url.split('/xrpc/')[1];
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ nsid, body, auth: init.headers.Authorization || '' });
    const ok = (data) => ({ ok: true, status: 200, json: async () => data });
    if (nsid === 'com.atproto.server.createSession') {
      if (body.password !== APP_PW) return { ok: false, status: 401, json: async () => ({ error: 'AuthenticationRequired' }) };
      return ok({ did: 'did:plc:abc123', handle: 'maya.bsky.social', accessJwt: 'access-1' });
    }
    if (nsid === 'com.atproto.repo.createRecord') return ok({ uri: 'at://did:plc:abc123/app.bsky.feed.post/3kxyz', cid: 'c' });
    return { ok: false, status: 404, json: async () => ({}) };
  }
  f.calls = calls;
  return f;
}

function make(opts) {
  const db = new Database(':memory:');
  const fetch = fakeBluesky();
  let t = 1_000_000;
  const b = bsky.create({ db, vault, fetch, appUrl: 'https://seewhylive.online', now: () => t, ...(opts || {}) });
  return { db, fetch, b, tick: (ms) => { t += ms; } };
}

test('buildPost keeps posts within 300 graphemes, link last, marked and carded', () => {
  const url = 'https://seewhylive.online/?room=r1';
  const long = 'é'.repeat(1000);
  const rec = bsky.buildPost({ text: long, url, title: 'Friday show', now: '2026-01-01T00:00:00Z' });
  const g = Array.from(new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(rec.text));
  assert.ok(g.length <= 300, 'length ' + g.length);
  assert.ok(rec.text.endsWith('…\n' + url));
  const bytes = Buffer.from(rec.text, 'utf8');
  const f = rec.facets[0].index;
  assert.strictEqual(bytes.subarray(f.byteStart, f.byteEnd).toString('utf8'), url);
  assert.strictEqual(rec.embed.external.uri, url);
  assert.strictEqual(rec.embed.external.title, 'Friday show');
  const short = bsky.buildPost({ text: 'Hi there  ', url });
  assert.strictEqual(short.text, 'Hi there\n' + url);
  const plain = bsky.buildPost({ text: 'no link' });
  assert.strictEqual(plain.text, 'no link');
  assert.strictEqual(plain.facets, undefined);
});

test('only app passwords and real handles are accepted', async () => {
  assert.strictEqual(bsky.cleanIdentifier('@Maya.bsky.social'), 'maya.bsky.social');
  assert.strictEqual(bsky.cleanIdentifier('maya'), null);
  assert.strictEqual(bsky.cleanAppPassword(APP_PW.toUpperCase()), APP_PW);
  assert.strictEqual(bsky.cleanAppPassword('too-short'), null);
  const { b, fetch } = make();
  await assert.rejects(b.link('u1', 'maya.bsky.social', 'not-an-app-password'), /app password/);
  assert.strictEqual(fetch.calls.length, 0, 'an account password never leaves the server');
  await assert.rejects(b.link('u1', 'maya.bsky.social', APP_PW.split('').reverse().join('')), /did not accept/);
});

test('link stores the app password encrypted and never returns it', async () => {
  const { b, db } = make();
  const st = await b.link('u1', 'maya.bsky.social', APP_PW);
  assert.deepStrictEqual(st, { linked: true, handle: 'maya.bsky.social', autoPost: false, needsRelink: false });
  const row = db.prepare('SELECT * FROM bluesky_links').get();
  assert.ok(!JSON.stringify(row).includes(APP_PW), 'not stored in plain text');
  assert.strictEqual(vault.decrypt(row.app_password_enc), APP_PW);
  assert.ok(!JSON.stringify(b.status('u1')).includes(APP_PW));
  assert.deepStrictEqual(b.unlink('u1'), { linked: false });
  assert.deepStrictEqual(b.status('u1'), { linked: false });
});

test('post links back only to this site and returns the post URL', async () => {
  const { b, fetch } = make();
  await assert.rejects(b.post('u1', { text: 'hi' }), /Link a Bluesky account/);
  await b.link('u1', 'maya.bsky.social', APP_PW);
  await assert.rejects(b.post('u1', { text: 'hi', url: 'https://evil.example/x' }), /only link to your SeeWhy/);
  await assert.rejects(b.post('u1', { text: 'hi', url: 'https://seewhylive.online.evil.example/' }), /only link/);
  const out = await b.post('u1', { text: 'Going live soon', url: 'https://maya.seewhylive.online/?room=r9' });
  assert.strictEqual(out.posted, true);
  assert.strictEqual(out.url, 'https://bsky.app/profile/maya.bsky.social/post/3kxyz');
  assert.match(out.id, /^[A-Za-z0-9_-]{8}$/);
  const rec = fetch.calls.find((c) => c.nsid === 'com.atproto.repo.createRecord');
  assert.strictEqual(rec.auth, 'Bearer access-1');
  assert.strictEqual(rec.body.repo, 'did:plc:abc123');
  assert.strictEqual(rec.body.record.$type, 'app.bsky.feed.post');
});

test('auto-post on going live: only when on, at most once per 10 minutes, never throws', async () => {
  const { b, fetch, tick } = make();
  assert.strictEqual(await b.onLiveStart('u1', { title: 'x', url: 'https://seewhylive.online/?room=r' }), null);
  await b.link('u1', 'maya.bsky.social', APP_PW);
  assert.strictEqual(await b.onLiveStart('u1', { title: 'x', url: 'https://seewhylive.online/?room=r' }), null, 'off by default');
  b.setAutoPost('u1', true);
  const first = await b.onLiveStart('u1', { title: 'Friday jam', url: 'https://seewhylive.online/?room=r' });
  assert.ok(first && first.posted);
  const rec = fetch.calls.filter((c) => c.nsid === 'com.atproto.repo.createRecord').pop();
  assert.ok(rec.body.record.text.startsWith('🔴 Live now: Friday jam'));
  tick(5 * 60 * 1000);
  assert.strictEqual(await b.onLiveStart('u1', { title: 'again', url: 'https://seewhylive.online/?room=r' }), null);
  tick(6 * 60 * 1000);
  assert.ok((await b.onLiveStart('u1', { title: 'later', url: 'https://seewhylive.online/?room=r' })).posted);
  // A revoked app password marks the link for relinking instead of throwing.
  const { b: b2, db: db2 } = make();
  await b2.link('u2', 'maya.bsky.social', APP_PW);
  b2.setAutoPost('u2', true);
  db2.prepare('UPDATE bluesky_links SET app_password_enc = ?').run(vault.encrypt(APP_PW.split('').reverse().join('')));
  assert.strictEqual(await b2.onLiveStart('u2', { title: 't', url: 'https://seewhylive.online/' }), null);
  assert.strictEqual(b2.status('u2').needsRelink, true);
});

test('routes: sign-in required, password never echoed, errors are plain words', async () => {
  const { b } = make();
  const app = express();
  app.use(express.json());
  app.use('/api/bluesky', require('../routes/bluesky')(b));
  const server = http.createServer(app).listen(0);
  const base = 'http://127.0.0.1:' + server.address().port + '/api/bluesky';
  const tok = jwt.sign({ userId: 'u7', role: 'standard' }, process.env.JWT_SECRET);
  const H = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok };
  try {
    assert.strictEqual((await fetch(base)).status, 401);
    let r = await fetch(base + '/link', { method: 'POST', headers: H, body: JSON.stringify({ handle: 'maya.bsky.social', appPassword: APP_PW }) });
    const txt = await r.text();
    assert.strictEqual(r.status, 200);
    assert.ok(!txt.includes(APP_PW));
    assert.strictEqual(r.headers.get('cache-control'), 'no-store');
    r = await fetch(base + '/settings', { method: 'PATCH', headers: H, body: JSON.stringify({ autoPost: true }) });
    assert.strictEqual((await r.json()).autoPost, true);
    r = await fetch(base + '/post', { method: 'POST', headers: H, body: JSON.stringify({ text: 'hi', url: 'https://bad.example' }) });
    assert.strictEqual(r.status, 400);
    assert.match((await r.json()).error, /only link/);
  } finally { server.close(); }
});
