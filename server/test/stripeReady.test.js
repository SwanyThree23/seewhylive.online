'use strict';
// Paid entry needs a Stripe account that can take charges, and payments to an
// account that can't yet say so plainly.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../index.js'), 'utf8');

test('room-paywall waits for _hostStripeReady before turning on', () => {
  const i = src.indexOf("socket.on('room-paywall'");
  const body = src.slice(i, src.indexOf('socket.on(', i + 10));
  assert.match(body, /_hostStripeReady\(roomId\)\.then/);
  assert.match(body, /Finish your Stripe setup/);
});

test('_hostStripeReady asks Stripe whether the account can charge', () => {
  const fn = src.slice(src.indexOf('function _hostStripeReady'), src.indexOf('var _STRIPE_NOT_READY'));
  assert.match(fn, /connectAccount\.status\(hostId\)/);
  assert.match(fn, /st\.chargesEnabled/);
});

test('payment failures from an unready account get the plain message', () => {
  const m = src.slice(src.indexOf('function _payFailMessage'), src.indexOf('function _ppvUnlocked'));
  // eslint-disable-next-line no-new-func
  const _STRIPE_NOT_READY = 'NOT READY';
  const fn = new Function('_STRIPE_NOT_READY', m + '; return _payFailMessage;')(_STRIPE_NOT_READY);
  assert.strictEqual(fn(new Error('Your destination account needs to have at least one of the following capabilities enabled: transfers'), 'x'), 'NOT READY');
  assert.strictEqual(fn(new Error('card declined'), 'fallback'), 'fallback');
  assert.strictEqual((src.match(/emit\('[a-z-]+-error', \{ message: _payFailMessage\(err, /g) || []).length, 4);
});
