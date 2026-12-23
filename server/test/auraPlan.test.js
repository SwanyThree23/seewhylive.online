'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const billingLib = require('../lib/billing');

test('the AI co-host is a Pro and Studio feature', () => {
  const P = billingLib.PLANS;
  assert.strictEqual(P.free.features.aiCohost, false);
  assert.strictEqual(P.creator.features.aiCohost, false);
  assert.strictEqual(P.pro.features.aiCohost, true);
  assert.strictEqual(P.studio.features.aiCohost, true);
});

test('aiCohost follows plan enforcement like every other feature', () => {
  const prev = process.env.PLAN_ENFORCEMENT;
  try {
    process.env.PLAN_ENFORCEMENT = 'on';
    const on = billingLib.create({ db: new Database(':memory:') });
    assert.strictEqual(on.can('nobody', 'aiCohost'), false, 'a free host gets no AI co-host');
    delete process.env.PLAN_ENFORCEMENT;
    const off = billingLib.create({ db: new Database(':memory:') });
    assert.strictEqual(off.can('nobody', 'aiCohost'), true, 'nothing is taken away until enforcement is on');
  } finally {
    if (prev === undefined) delete process.env.PLAN_ENFORCEMENT; else process.env.PLAN_ENFORCEMENT = prev;
  }
});

test('index.js gates every AURA line on a live room and the plan', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.js'), 'utf8');
  const fn = src.slice(src.indexOf('function autoAura('), src.indexOf('function checkHostAlerts('));
  assert.match(fn, /!_ar\.isLive && !\(opts && opts\.atEnd\)/);
  assert.match(fn, /billing\.can\(_arHost, 'aiCohost'\)/);
  assert.match(src, /aura\.triggerStreamEnd\(roomId, peak, _endRevenue, cb, k\)/, 'the recap names the earnings');
  const manual = src.slice(src.indexOf("socket.on('aura-trigger'"), src.indexOf("socket.on('mute-user'"));
  assert.doesNotMatch(manual, /io\.to\(sId\)\.emit\('aura-message'/, 'the manual button goes through the same gate');
});
