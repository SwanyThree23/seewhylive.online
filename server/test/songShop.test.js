'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const shopLib = require('../lib/songShop');

const HOST = 'host-1';
function setup(over) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'songshop-'));
  const full = path.join(dir, 'full.mp3');
  fs.writeFileSync(full, 'FULL-SONG');
  const songs = { 'remix-1': { host: HOST, title: 'Night Drive', file: full } };
  const remix = { songFile(u, id) { const s = songs[id]; if (!s || s.host !== u) { const e = new Error('Song not found.'); e.status = 404; throw e; } return { title: s.title, file: s.file, kind: s.kind || 'song' }; } };
  const sessions = {};
  const created = [];
  const stripe = {
    accounts: { retrieve: async () => ({ charges_enabled: true }) },
    checkout: { sessions: {
      create: async (p) => { created.push(p); return { url: 'https://checkout.stripe.com/c/pay/cs_test_x' }; },
      retrieve: async (id) => { if (!sessions[id]) throw new Error('no such'); return sessions[id]; },
    } },
  };
  let t = 1e12;
  const shop = shopLib.create(Object.assign({
    db: new Database(':memory:'), remix, getStripe: () => stripe, dataDir: dir, origin: 'https://seewhylive.online', now: () => t,
    lookupCreator: async (id) => (id === HOST ? { name: 'Sam', acct: 'acct_1234567890AB' } : null),
    makePreview: async (src, dst) => fs.writeFileSync(dst, 'PREVIEW'),
  }, over || {}));
  return { shop, songs, sessions, created, dir, tick: (ms) => { t += ms; } };
}

test('price parsing keeps to $0.99–$50', () => {
  assert.strictEqual(shopLib.priceCents('1.29'), 129);
  assert.strictEqual(shopLib.priceCents('$50'), 5000);
  assert.strictEqual(shopLib.priceCents('0.5'), 0);
  assert.strictEqual(shopLib.priceCents('51'), 0);
  assert.strictEqual(shopLib.priceCents('abc'), 0);
});

test('listing needs the rights confirmation, a valid price and the owner', async () => {
  const { shop } = setup();
  await assert.rejects(shop.list(HOST, 'remix-1', { price: '1.29' }), /yours to sell/);
  await assert.rejects(shop.list(HOST, 'remix-1', { price: '0.10', rights: true }), /\$0\.99 to \$50/);
  await assert.rejects(shop.list('someone-else', 'remix-1', { price: '1.29', rights: true }), /not found/i);
  const l = await shop.list(HOST, 'remix-1', { price: '1.29', rights: true });
  assert.strictEqual(l.priceCents, 129);
  assert.strictEqual(l.title, 'Night Drive');
  assert.match(l.url, /^https:\/\/seewhylive\.online\/song\.html\?id=[A-Za-z0-9_-]{12}$/);
  const again = await shop.list(HOST, 'remix-1', { price: '2', rights: true });
  assert.strictEqual(again.id, l.id, 'relisting keeps the link');
  assert.strictEqual(again.priceCents, 200);
});

test('public info and preview; the full file is never public', async () => {
  const { shop } = setup();
  const l = await shop.list(HOST, 'remix-1', { price: '1.29', rights: true });
  const info = await shop.publicInfo(l.id);
  assert.deepStrictEqual(info, { id: l.id, title: 'Night Drive', priceCents: 129, story: '', creatorName: 'Sam', open: true, kind: 'song', series: '', episode: 0, free: false, more: [] });
  assert.strictEqual(fs.readFileSync(shop.previewPath(l.id), 'utf8'), 'PREVIEW');
  shop.unlist(HOST, 'remix-1');
  await assert.rejects(shop.publicInfo(l.id), /isn.t for sale/);
  assert.throws(() => shop.previewPath(l.id), /No preview/);
  await assert.rejects(shop.publicInfo('../../etc/pa'), /isn.t for sale/);
});

test('checkout is a destination charge with the 90/10 split', async () => {
  const { shop, created } = setup();
  const l = await shop.list(HOST, 'remix-1', { price: '1.29', rights: true });
  const r = await shop.checkout(l.id);
  assert.match(r.url, /^https:\/\/checkout\.stripe\.com\//);
  const p = created[0];
  assert.strictEqual(p.line_items[0].price_data.unit_amount, 129);
  assert.strictEqual(p.payment_intent_data.application_fee_amount, 13);
  assert.strictEqual(p.payment_intent_data.transfer_data.destination, 'acct_1234567890AB');
  assert.deepStrictEqual([p.metadata.type, p.metadata.listingId, p.metadata.creatorId, p.metadata.creatorCents, p.metadata.platformCents], ['song', l.id, HOST, '116', '13']);
  assert.strictEqual(p.success_url, 'https://seewhylive.online/song.html?id=' + l.id + '&song_session={CHECKOUT_SESSION_ID}');
});

test('checkout refuses when the creator cannot take payments', async () => {
  const { shop } = setup({ lookupCreator: async () => ({ name: 'Sam', acct: '' }) });
  const l = await shop.list(HOST, 'remix-1', { price: '1.29', rights: true });
  await assert.rejects(shop.checkout(l.id), /can.t take payments/);
});

test('download: only a paid session for this song, 5 times within 30 days', async () => {
  const { shop, sessions, tick } = setup();
  const l = await shop.list(HOST, 'remix-1', { price: '1.29', rights: true });
  sessions.cs_test_unpaid0000 = { id: 'cs_test_unpaid0000', payment_status: 'unpaid', metadata: { type: 'song', listingId: l.id } };
  sessions.cs_test_othersong0 = { id: 'cs_test_othersong0', payment_status: 'paid', metadata: { type: 'song', listingId: 'zzzzzzzzzzzz' } };
  sessions.cs_test_tipjar0000 = { id: 'cs_test_tipjar0000', payment_status: 'paid', metadata: { type: 'tipjar', listingId: l.id } };
  sessions.cs_test_paid000000 = { id: 'cs_test_paid000000', payment_status: 'paid', metadata: { type: 'song', listingId: l.id } };
  await assert.rejects(shop.download(l.id, 'bad'), /Bad download link/);
  await assert.rejects(shop.download(l.id, 'cs_test_missing000'), /isn.t paid/);
  await assert.rejects(shop.download(l.id, 'cs_test_unpaid0000'), /isn.t paid/);
  await assert.rejects(shop.download(l.id, 'cs_test_othersong0'), /isn.t paid/);
  await assert.rejects(shop.download(l.id, 'cs_test_tipjar0000'), /isn.t paid/);
  for (let i = 0; i < shopLib.DOWNLOADS; i++) {
    const d = await shop.download(l.id, 'cs_test_paid000000');
    assert.strictEqual(fs.readFileSync(d.file, 'utf8'), 'FULL-SONG');
    assert.strictEqual(d.name, 'Night Drive');
  }
  await assert.rejects(shop.download(l.id, 'cs_test_paid000000'), /used 5 times/);
  sessions.cs_test_paid111111 = { id: 'cs_test_paid111111', payment_status: 'paid', metadata: { type: 'song', listingId: l.id } };
  await shop.download(l.id, 'cs_test_paid111111');
  tick(31 * 86400000);
  await assert.rejects(shop.download(l.id, 'cs_test_paid111111'), /expired/);
});

test('a deleted song or account takes the page down; purge removes previews', async () => {
  const { shop, songs } = setup();
  const l = await shop.list(HOST, 'remix-1', { price: '1.29', rights: true });
  const prev = shop.previewPath(l.id);
  delete songs['remix-1'];
  await assert.rejects(shop.publicInfo(l.id), /isn.t for sale/);
  assert.strictEqual(shop.purgeUser(HOST), 1);
  assert.strictEqual(fs.existsSync(prev), false);
  assert.strictEqual(shop.byRemix(HOST, 'remix-1'), null);
});

test('recordSale counts sales', async () => {
  const { shop } = setup();
  const l = await shop.list(HOST, 'remix-1', { price: '1.29', rights: true });
  shop.recordSale(l.id); shop.recordSale(l.id);
  assert.strictEqual(shop.byRemix(HOST, 'remix-1').sales, 2);
});

test('real FFmpeg preview: 30 seconds from a longer song', { skip: !require('child_process').spawnSync('ffmpeg', ['-version']).stdout }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'songprev-'));
  const src = path.join(dir, 'src.mp3'), dst = path.join(dir, 'p.mp3');
  require('child_process').spawnSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=50', '-b:a', '128k', src]);
  await shopLib.ffmpegPreview(src, dst);
  const probe = require('child_process').spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', dst]).stdout.toString();
  const secs = Number(probe);
  assert.ok(secs > 29 && secs < 31, 'preview is ~30s, got ' + secs);
});

test('wiring: routes, webhook, account purge, static page', () => {
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /app\.use\('\/api\/songs', require\('\.\/routes\/songShop'\)\(songShop\)\)/);
  assert.match(idx, /songShop\.purgeUser\(uid\)/);
  assert.match(idx, /stripeModule\.onSongSale\(/);
  const st = fs.readFileSync(path.join(__dirname, '..', 'stripe.js'), 'utf8');
  assert.match(st, /sessionType === 'song'/);
  assert.match(st, /recordEarning\(sg\.creatorId, null, 'song'/);
  assert.ok(fs.existsSync(path.join(__dirname, '..', '..', 'frontend', 'song.html')));
  assert.match(fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'vite.config.js'), 'utf8'), /song: resolve\(__dirname, 'song\.html'\)/);
});

test('song stories and the public music shelf', async () => {
  const { shop, songs } = setup();
  songs['remix-2'] = { host: HOST, title: 'Second', file: songs['remix-1'].file };
  songs['remix-3'] = { host: 'other-host', title: 'Not mine', file: songs['remix-1'].file };
  const a = await shop.list(HOST, 'remix-1', { price: '1.29', rights: true, story: 'Wrote this\r\non a night drive.\n\n\n\nTrue story.\u0007' });
  assert.strictEqual(a.story, 'Wrote this\non a night drive.\n\nTrue story.');
  await shop.list(HOST, 'remix-2', { price: '2', rights: true, story: 'x'.repeat(900) });
  await shop.list('other-host', 'remix-3', { price: '2', rights: true });
  assert.strictEqual(shop.byRemix(HOST, 'remix-2').story.length, 600);
  assert.strictEqual((await shop.publicInfo(a.id)).story, a.story);
  let shelf = shop.byHost(HOST);
  assert.deepStrictEqual(shelf.map((s) => s.title).sort(), ['Night Drive', 'Second']);
  assert.ok(shelf.every((s) => /^https:\/\/seewhylive\.online\/song\.html\?id=/.test(s.url) && !('remixId' in s)), 'public fields only');
  shop.unlist(HOST, 'remix-2');
  delete songs['remix-1'];
  assert.deepStrictEqual(shop.byHost(HOST), [], 'unlisted and deleted songs leave the shelf');
  assert.deepStrictEqual(shop.byHost("x' OR 1=1 --"), []);
});

test('mini drama episodes: series, episode order, free episodes, songs never free', async () => {
  const { shop, songs } = setup();
  const f = songs['remix-1'].file;
  const ownFile = (host, title, kind) => ({ host, title, file: f, kind });
  songs['d1'] = ownFile(HOST, 'The Pilot', 'drama');
  songs['d2'] = ownFile(HOST, 'The Twist', 'drama');
  songs['d3'] = ownFile(HOST, 'Same Number', 'drama');
  await assert.rejects(shop.list(HOST, 'remix-1', { free: true, rights: true }), /price/, 'a song cannot be free');
  await assert.rejects(shop.list(HOST, 'd1', { free: true, rights: true, episode: 1 }), /series/);
  await assert.rejects(shop.list(HOST, 'd1', { free: true, rights: true, series: 'Night Shift', episode: 0 }), /episode number/);
  const e1 = await shop.list(HOST, 'd1', { free: true, rights: true, series: 'Night Shift', episode: 1 });
  const e2 = await shop.list(HOST, 'd2', { price: '0.99', rights: true, series: 'Night Shift', episode: 2 });
  await assert.rejects(shop.list(HOST, 'd3', { price: '0.99', rights: true, series: 'Night Shift', episode: 2 }), (e) => e.status === 409);
  assert.deepStrictEqual([e1.kind, e1.free, e1.priceCents, e1.episode], ['drama', true, 0, 1]);
  assert.deepStrictEqual([e2.free, e2.priceCents], [false, 99]);
  const info = await shop.publicInfo(e2.id);
  assert.strictEqual(info.series, 'Night Shift');
  assert.deepStrictEqual(info.episodes.map((x) => [x.episode, x.free, x.current]), [[1, true, false], [2, false, true]]);
  // free: listen and download without paying; no checkout
  assert.strictEqual(shop.freeListen(e1.id), f);
  assert.throws(() => shop.freeListen(e2.id), /Not a free episode/);
  assert.strictEqual((await shop.download(e1.id, undefined)).file, f);
  await assert.rejects(shop.checkout(e1.id), /free/);
  await assert.rejects(shop.download(e2.id, undefined), /Bad download link/, 'paid episodes still need a paid session');
  assert.strictEqual((await shop.publicInfo(e1.id)).open, true);
});

test('buyer receipt: download link for that session, escaped, from the listing', async () => {
  const { shop } = setup();
  const l = await shop.list(HOST, 'remix-1', { price: '1.29', rights: true, title: 'Night <Drive>' });
  const m = await shop.receipt(l.id, 'cs_test_abcdefghij123', 129);
  assert.strictEqual(m.subject, 'Your song: Night <Drive>');
  assert.ok(m.html.includes('Night &lt;Drive&gt;') && !m.html.includes('<Drive>'));
  assert.ok(m.html.includes('https://seewhylive.online/song.html?id=' + l.id + '&amp;song_session=cs_test_abcdefghij123'));
  assert.ok(m.html.includes('$1.29') && m.html.includes('5 downloads within 30 days'));
  assert.strictEqual(await shop.receipt(l.id, 'not-a-session', 129), null);
  assert.strictEqual(await shop.receipt('nope', 'cs_test_abcdefghij123', 129), null);
});

test('wiring: the sale hook gets the buyer email for the receipt, and it is never logged', () => {
  const st = fs.readFileSync(path.join(__dirname, '..', 'stripe.js'), 'utf8');
  assert.match(st, /buyerEmail: \(session\.customer_details && session\.customer_details\.email\)/);
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  const hook = idx.slice(idx.indexOf('stripeModule.onSongSale('), idx.indexOf('var TIPJAR_HTML'));
  assert.match(hook, /songShop\.receipt\(s\.listingId, s\.sessionId, s\.amountCents\)/);
  assert.match(hook, /notifications\.sendEmail\(s\.buyerEmail/);
  assert.doesNotMatch(hook, /logger\.\w+\([^)]*buyerEmail/);
});

test('receipt says episode for a mini drama', async () => {
  const { shop, songs } = setup();
  songs['d9'] = { host: HOST, title: 'Pilot', file: songs['remix-1'].file, kind: 'drama' };
  const e = await shop.list(HOST, 'd9', { price: '0.99', rights: true, series: 'Night Shift', episode: 1 });
  const m = await shop.receipt(e.id, 'cs_test_abcdefghij123', 99);
  assert.strictEqual(m.subject, 'Your episode: Pilot');
  assert.ok(m.html.includes('you bought an episode on SeeWhy LIVE'));
  const song = await shop.receipt((await shop.list(HOST, 'remix-1', { price: '1.29', rights: true })).id, 'cs_test_abcdefghij123', 129);
  assert.ok(song.subject.startsWith('Your song: ') && song.html.includes('you bought a song on'));
});
