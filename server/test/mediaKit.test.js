'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const url = require('url');
const Database = require('better-sqlite3');
const bs = require('../lib/broadcastStats');

test('summary: a creator\'s last 30 days across broadcasts', () => {
  let t = 10_000_000;
  const s = bs.create({ db: new Database(':memory:'), now: () => t });
  s.start('r1', { hostId: 'h' });
  s.join('r1', 'a', { userKey: 'u:a', src: 'newsletter', device: 'mobile' });
  s.join('r1', 'b', { userKey: 'u:b', src: 'direct', device: 'desktop' });
  s.chat('r1', 'u:a'); s.chat('r1', 'u:a'); s.follow('r1', 'u:a');
  t += 3_600_000; s.tick(() => ({ kbps: 3000, score: 9 })); s.end('r1');
  s.start('r2', { hostId: 'h' });
  s.join('r2', 'c', { userKey: 'u:c', src: 'newsletter', device: 'mobile' });
  t += 1_800_000; s.end('r2');
  s.start('r3', { hostId: 'someone-else' }); s.end('r3');
  const a = s.summary('h', 0);
  assert.strictEqual(a.broadcasts, 2);
  assert.strictEqual(a.hoursStreamed, 1.5);
  assert.strictEqual(a.watchHours, 2.5);
  assert.strictEqual(a.viewers, 3);
  assert.strictEqual(a.avgPeak, 2);
  assert.strictEqual(a.bestPeak, 2);
  assert.strictEqual(a.avgWatchSec, 3000);
  assert.strictEqual(a.chatPer100, 66.7);
  assert.strictEqual(a.follows, 1);
  assert.strictEqual(a.healthPct, 100);
  assert.deepStrictEqual(a.sources, [{ name: 'newsletter', visits: 2 }, { name: 'direct', visits: 1 }]);
  assert.strictEqual(s.summary('h', t + 1).broadcasts, 0, 'window excludes older broadcasts');
  assert.strictEqual(s.summary('nobody', 0).viewers, 0);
});

test('media kit tiles and share lines', async () => {
  const m = await import(url.pathToFileURL(path.join(__dirname, '..', '..', 'src', 'lib', 'mediaKit.js')).href);
  assert.deepStrictEqual(m.audienceTiles(null), []);
  const tiles = m.audienceTiles({ broadcasts: 12, hoursStreamed: 18.5, watchHours: 2400, viewers: 9100, avgWatchSec: 960, avgPeak: 310, bestPeak: 880, chatPer100: 42.5, chatMessages: 3868, follows: 140 });
  assert.deepStrictEqual(tiles.map((x) => x.value), ['12', '2,400', '9,100', '16m 00s', '310', '42.5', '140']);
  assert.strictEqual(tiles[0].sub, '18.5 hours live');
  assert.strictEqual(tiles[4].sub, 'best: 880');
  const sh = m.audienceShares({ sources: [{ name: 'direct', visits: 3 }, { name: 't.co', visits: 1 }], devices: [{ name: 'tv', visits: 1 }] });
  assert.strictEqual(m.shareLine(sh.sources), 'Direct link 75%  ·  X / Twitter 25%');
  assert.deepStrictEqual(sh.devices, [{ name: 'TV', pct: 100 }]);
});

test('wiring: kit reads the right analytics period and the 30-day audience', () => {
  const kit = fs.readFileSync(path.join(__dirname, '..', 'routes', 'sponsorKit.js'), 'utf8');
  assert.match(kit, /getCreatorAnalytics\(userId, 'month', tenantId\)/);
  assert.ok(!/'30d'/.test(kit.replace(/\/\/.*$/gm, '')), 'no invalid period left');
  assert.match(kit, /bs\.summary\(userId, Date\.now\(\) - AUDIENCE_DAYS \* 86400000\)/);
  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(idx, /app\.locals\.broadcastStats = broadcastStats/);
  const page = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'pages', 'SponsorMediaKit.jsx'), 'utf8');
  assert.match(page, /audienceTiles\(audience\)/);
  assert.match(page, /'LAST ' \+ audienceDays \+ ' DAYS'/);
  assert.match(page, /break-inside: avoid/);
  assert.match(page, /className="mk-root"/);
  assert.match(page, /Revenue summary: for the creator only[^\n]*\n\s*<div className="print-hide"/);
  assert.ok(page.includes("doc.rect(0, 0, W, H, 'F')"), 'PDF page painted dark first');
});
