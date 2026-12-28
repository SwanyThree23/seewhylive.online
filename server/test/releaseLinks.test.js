'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const rl = require('../lib/releaseLinks');
const page = require('../lib/releasePage');

test('only real music-service links are accepted', () => {
  assert.strictEqual(rl.serviceUrl('spotify', 'open.spotify.com/track/abc123'), 'https://open.spotify.com/track/abc123');
  assert.strictEqual(rl.serviceUrl('apple', 'https://music.apple.com/us/album/x/1?i=2'), 'https://music.apple.com/us/album/x/1?i=2');
  assert.strictEqual(rl.serviceUrl('bandcamp', 'https://myband.bandcamp.com/track/song'), 'https://myband.bandcamp.com/track/song');
  for (const [s, u] of [['spotify', 'https://open.spotify.com.evil.com/track/x'], ['spotify', 'https://evil.com/open.spotify.com'], ['spotify', 'https://user:pw@open.spotify.com/x'],
    ['apple', 'javascript:alert(1)'], ['bandcamp', 'https://evil.com.bandcamp.com.attacker.io/'], ['bandcamp', 'https://a.b.bandcamp.com/'], ['nope', 'https://open.spotify.com/x'], ['youtube', 'https://youtube.com:8443/x']]) {
    assert.strictEqual(rl.serviceUrl(s, u), null, s + ' ' + u);
  }
});

test('cost per tap against the 15-30 cent guide', () => {
  assert.strictEqual(rl.costPerTap(0, 10), null);
  assert.deepStrictEqual(rl.costPerTap(500, 25), { cents: 20, verdict: 'good' });
  assert.deepStrictEqual(rl.costPerTap(1000, 20), { cents: 50, verdict: 'watch' });
  assert.deepStrictEqual(rl.costPerTap(1000, 10), { cents: 100, verdict: 'pause' });
});

function svc() { let t = Date.parse('2026-12-01T10:00:00Z'); const s = rl.create({ db: new Database(':memory:'), now: () => t }); s.tick = (ms) => { t += ms; }; return s; }

test('pages: create, check, own-only edit/delete', () => {
  const s = svc();
  assert.match(s.createPage('c1', { title: '', links: {} }).error, /title/);
  assert.match(s.createPage('c1', { title: 'Song', links: { spotify: 'https://evil.com' } }).error, /Spotify/);
  assert.match(s.createPage('c1', { title: 'Song', links: {} }).error, /at least one/);
  assert.match(s.createPage('c1', { title: 'Song', links: { spotify: 'open.spotify.com/track/1' }, pixelId: 'abc' }).error, /Pixel/);
  assert.match(s.createPage('c1', { title: 'Song', links: { spotify: 'open.spotify.com/track/1' }, cover: 'http://x.com/a.jpg' }).error, /https/);
  const p = s.createPage('c1', { title: 'Eleven Seconds', artist: 'Hana', links: { spotify: 'open.spotify.com/track/1', apple: 'music.apple.com/us/song/2' }, pixelId: '123456789012345', slug: 'eleven-seconds' }).page;
  assert.strictEqual(p.slug, 'eleven-seconds');
  assert.match(s.createPage('c2', { title: 'x', links: { spotify: 'open.spotify.com/track/1' }, slug: 'eleven-seconds' }).error, /taken/);
  assert.match(s.createPage('c1', { title: 'Song!', links: { spotify: 'open.spotify.com/track/1' } }).page.slug, /^song-[0-9a-f]{4}$/);
  assert.strictEqual(s.updatePage('c2', p.id, { title: 'hacked' }).ok, false, 'not yours');
  assert.strictEqual(s.updatePage('c1', p.id, { title: 'Eleven Seconds (Live)' }).page.title, 'Eleven Seconds (Live)');
  assert.strictEqual(s.deletePage('c2', p.id), false);
  assert.strictEqual(s.deletePage('c1', p.id), true);
  assert.strictEqual(s.bySlug('eleven-seconds'), null);
});

test('counting: views and taps by ad, bots and repeats skipped, cost per tap per campaign', () => {
  const s = svc();
  const p = s.createPage('c1', { title: 'Song', links: { spotify: 'open.spotify.com/track/1', apple: 'music.apple.com/us/song/2' } }).page;
  const ad = { source: 'facebook', campaign: 'Clip A' };
  for (let i = 0; i < 10; i++) s.count(p, 'view', '', { ip: '10.0.0.' + i, ua: 'Mozilla/5.0 iPhone' }, ad);
  for (let i = 0; i < 4; i++) s.count(p, 'tap', 'spotify', { ip: '10.0.0.' + i, ua: 'Mozilla/5.0 iPhone' }, ad);
  s.count(p, 'tap', 'apple', { ip: '10.0.0.9', ua: 'Mozilla/5.0' }, ad);
  assert.strictEqual(s.count(p, 'tap', 'spotify', { ip: '10.0.0.0', ua: 'Mozilla/5.0 iPhone' }, ad), false, 'same person again within 30 min');
  assert.strictEqual(s.count(p, 'view', '', { ip: '9.9.9.9', ua: 'facebookexternalhit/1.1' }, ad), false, 'Meta\'s link-preview bot');
  s.count(p, 'view', '', { ip: '8.8.8.8', ua: 'Mozilla/5.0' }, {});
  s.tick(31 * 60 * 1000);
  assert.strictEqual(s.count(p, 'tap', 'spotify', { ip: '10.0.0.0', ua: 'Mozilla/5.0 iPhone' }, ad), true, 'counted again after 30 min');
  assert.ok(s.setSpend('c1', p.id, 'Clip A', '1.20').ok);
  assert.strictEqual(s.setSpend('c2', p.id, 'Clip A', '1').ok, false);
  const st = s.stats(p, 30);
  assert.strictEqual(st.views, 11); assert.strictEqual(st.taps, 6);
  assert.deepStrictEqual(st.services.map((x) => [x.service, x.taps]), [['spotify', 5], ['apple', 1]]);
  const a = st.campaigns.find((c) => c.campaign === 'clip-a');
  assert.deepStrictEqual([a.source, a.views, a.taps, a.tapRate], ['facebook', 10, 6, 60]);
  assert.ok(st.campaigns.some((c) => c.source === 'direct' && c.views === 1));
  assert.deepStrictEqual(st.spend, [{ campaign: 'clip-a', dollars: 1.2, taps: 6, costPerTap: { cents: 20, verdict: 'good' } }]);
});

test('destination is tagged; the public page is escaped and the pixel is optional', () => {
  const s = svc();
  const p = s.createPage('c1', { title: '<script>x</script>', artist: '"Hana"', links: { spotify: 'open.spotify.com/track/1' } }).page;
  assert.strictEqual(s.destination(p, 'spotify', { campaign: 'Clip A' }), 'https://open.spotify.com/track/1?utm_source=seewhylive&utm_medium=release-link&utm_campaign=clip-a');
  assert.strictEqual(s.destination(p, 'apple', {}), null);
  const html = page.render(p, { services: { spotify: 'Spotify' }, src: { source: 'fb', campaign: 'a b' }, nonce: 'N', origin: 'https://seewhylive.online' });
  assert.ok(!html.includes('<script>x'), 'title escaped');
  assert.ok(html.includes('href="/l/' + p.slug + '/go/spotify?s=fb&amp;c=a%20b"') || html.includes('href="/l/' + p.slug + '/go/spotify?s=fb&c=a%20b"'));
  assert.ok(!html.includes('fbevents.js'), 'no pixel unless set');
  assert.ok(!/ style="/.test(html), 'no inline style attributes (strict CSP)');
  const withPixel = page.render(Object.assign({}, p, { pixelId: '123456789012345' }), { services: {}, nonce: 'N' });
  assert.ok(withPixel.includes('fbq("init","123456789012345")') && withPixel.includes('StreamingClick') && withPixel.includes('uses Meta Pixel'));
  assert.ok(page.csp('N', false).includes("script-src 'nonce-N';"));
  assert.ok(page.csp('N', true).includes('https://connect.facebook.net'));
});

test('release links reach the server today (site page forwards /l/ to /api/l/) and via nginx later', () => {
  const fs = require('fs'), path = require('path');
  const root = path.join(__dirname, '..', '..');
  const html = fs.readFileSync(path.join(root, 'frontend', 'index.html'), 'utf8');
  const m = /var m = (\/\^.*\$\/)\.exec\(location\.pathname\)/.exec(html);
  assert.ok(m, 'forward script present');
  const re = eval(m[1]); // the regex literal from the page
  assert.ok(re.test('/l/eleven-seconds') && re.test('/l/eleven-seconds/') && re.test('/l/song-ab12/go/spotify'));
  assert.ok(!re.test('/live') && !re.test('/l/') && !re.test('/l/x') && !re.test('/l/Bad_Name') && !re.test('/l/a/go/../x'));
  const srv = fs.readFileSync(path.join(root, 'server', 'index.js'), 'utf8');
  assert.match(srv, /app\.get\(\['\/l\/:slug', '\/api\/l\/:slug'\]/);
  assert.match(srv, /app\.get\(\['\/l\/:slug\/go\/:service', '\/api\/l\/:slug\/go\/:service'\]/);
  const ngx = fs.readFileSync(path.join(root, 'nginx', 'nginx.conf'), 'utf8');
  assert.match(ngx, /location \/l\/ \{\n\s+proxy_pass\s+http:\/\/backend;/);
  const p = page.render({ slug: 'abc-123', title: 't', links: { spotify: 'https://open.spotify.com/x' } }, { services: {}, nonce: 'N', base: '/api/l/' });
  assert.ok(p.includes('href="/api/l/abc-123/go/spotify"'), 'buttons stay on the address the page came from');
});
