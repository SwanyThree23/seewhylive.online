'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const m = require('../lib/messengers');

test('WhatsApp links: only a Channel or a group invite', () => {
  assert.strictEqual(m.cleanWhatsApp('https://whatsapp.com/channel/0029VaABCDEFGHIJKLMNOP12'), 'https://whatsapp.com/channel/0029VaABCDEFGHIJKLMNOP12');
  assert.strictEqual(m.cleanWhatsApp('www.whatsapp.com/channel/0029VaABCDEFGHIJ/'), 'https://whatsapp.com/channel/0029VaABCDEFGHIJ');
  assert.strictEqual(m.cleanWhatsApp('https://chat.whatsapp.com/AbCdEfGhIjKlMnOp'), 'https://chat.whatsapp.com/AbCdEfGhIjKlMnOp');
  assert.strictEqual(m.cleanWhatsApp(''), null);
  for (const bad of ['https://wa.me/15551234567', 'https://whatsapp.com.evil.com/channel/0029VaABCDEFGHIJ', 'https://evil.com/chat.whatsapp.com/AbCdEfGhIjKl', 'javascript:alert(1)', 'https://u:p@chat.whatsapp.com/AbCdEfGhIjKlMnOp', 'https://chat.whatsapp.com/short', 'https://whatsapp.com/channel/0029Va<script>']) {
    assert.strictEqual(m.cleanWhatsApp(bad), false, bad);
  }
});

test('Telegram links: channels, groups, invites, @name', () => {
  assert.strictEqual(m.cleanTelegram('@seewhylive'), 'https://t.me/seewhylive');
  assert.strictEqual(m.cleanTelegram('t.me/SeeWhyFans/'), 'https://t.me/SeeWhyFans');
  assert.strictEqual(m.cleanTelegram('https://telegram.me/joinchat/AbCdEfGhIjKl'), 'https://t.me/+AbCdEfGhIjKl');
  assert.strictEqual(m.cleanTelegram('https://t.me/+AbCdEfGhIjKl_9'), 'https://t.me/+AbCdEfGhIjKl_9');
  for (const bad of ['https://t.me.evil.com/abcde', 'https://evil.com/t.me/abcde', 'https://t.me/ab', 'https://t.me/abcde/123', 'tg://resolve?domain=abc', '@ab']) {
    assert.strictEqual(m.cleanTelegram(bad), false, bad);
  }
});

test('saving: keep, change, clear', () => {
  const svc = m.create({ db: new Database(':memory:') });
  assert.deepStrictEqual(svc.get('c1'), { whatsapp: null, telegram: null });
  assert.ok(svc.save('c1', { telegram: '@seewhylive' }).ok);
  assert.ok(svc.save('c1', { whatsapp: 'chat.whatsapp.com/AbCdEfGhIjKlMnOp' }).ok);
  assert.deepStrictEqual(svc.get('c1'), { whatsapp: 'https://chat.whatsapp.com/AbCdEfGhIjKlMnOp', telegram: 'https://t.me/seewhylive' });
  const bad = svc.save('c1', { whatsapp: 'https://evil.com' });
  assert.strictEqual(bad.ok, false); assert.strictEqual(bad.field, 'whatsapp');
  assert.strictEqual(svc.get('c1').whatsapp, 'https://chat.whatsapp.com/AbCdEfGhIjKlMnOp', 'a bad link changes nothing');
  svc.save('c1', { whatsapp: '', telegram: '' });
  assert.deepStrictEqual(svc.get('c1'), { whatsapp: null, telegram: null });
});
