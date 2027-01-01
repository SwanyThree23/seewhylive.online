'use strict';
// Monetize → Tiers shows the real plans screen (server prices, fixed 10% fee,
// real checkout), not a copy with made-up falling fees. The Music studio has no
// fake level meter.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const C = path.join(__dirname, '..', '..', 'frontend', 'src', 'components');

test('Monetize tiers use the real plans screen; no invented fee steps', () => {
  const m = fs.readFileSync(path.join(C, 'MonetizeTab.jsx'), 'utf8');
  assert.match(m, /import\('\.\/growth\/PlansTab\.jsx'\)/);
  assert.match(m, /<PlansTab addToast=\{addToast\} \/>/);
  ["'8%'", "'6%'", "'5%'", 'SAAS_TIERS', 'Contact support to upgrade'].forEach((s) => assert.ok(!m.includes(s), s));
  assert.strictEqual(require('../lib/billing').PLATFORM_FEE, 0.10);
});

test('Music studio: no random "waveform"', () => {
  const s = fs.readFileSync(path.join(C, 'MusicStudioTab.jsx'), 'utf8');
  assert.ok(!/setWaveform/.test(s));
  assert.match(s, /data-testid="music-onair"/);
});
