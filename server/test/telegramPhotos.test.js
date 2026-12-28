'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const tg = require('../lib/telegramBot');
const autopilot = require('../lib/autopilot');

const JPEG = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 0x10, 0x4A, 0x46]), Buffer.alloc(200, 7)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), Buffer.alloc(200, 3)]);

// fail: (method, chatId, attempt) -> { status, body } | null
function rig(fail) {
  const calls = []; const waits = []; let t = 1_000_000; const tries = {};
  const fetch = async (url, init) => {
    const method = url.split('/').pop();
    let chatId; let form = null; let body = null;
    if (init.body instanceof FormData) { form = init.body; chatId = form.get('chat_id'); } else { body = JSON.parse(init.body); chatId = String(body.chat_id); }
    const k = method + ':' + chatId; tries[k] = (tries[k] || 0) + 1;
    calls.push({ method, chatId, form, body });
    const f = fail && fail(method, chatId, tries[k]);
    if (f) return { status: f.status, json: async () => f.body };
    return { status: 200, json: async () => ({ ok: true, result: {} }) };
  };
  const db = new Database(':memory:');
  const bot = tg.create({ db, env: { TELEGRAM_BOT_TOKEN: '123:SECRET', TELEGRAM_BOT_USERNAME: 'SeeWhyTestBot' }, fetch, now: () => t++, secret: 's', wait: async (ms) => { waits.push(ms); } });
  return { bot, db, calls, waits };
}
function link(r, creator, id) { r.db.prepare('INSERT INTO tg_creator_chats (creator_id, chat_id, title, kind, linked_at) VALUES (?, ?, ?, ?, ?)').run(creator, id, 'Fans', 'channel', 1); }

test('photo type comes from the file itself', () => {
  assert.strictEqual(tg.photoMime(JPEG), 'image/jpeg');
  assert.strictEqual(tg.photoMime(PNG), 'image/png');
  assert.strictEqual(tg.photoMime(Buffer.from('<svg onload=alert(1)></svg>')), null);
  assert.strictEqual(tg.photoMime(Buffer.from('GIF89a......')), null);
});

test('photos are the host\'s own: others can\'t read or delete them', () => {
  const r = rig();
  const s = r.bot.savePhoto('host-a', JPEG);
  assert.ok(s.ok); assert.match(s.id, /^[a-f0-9]{16}$/);
  assert.strictEqual(r.bot.getPhoto('host-a', s.id).mime, 'image/jpeg');
  assert.strictEqual(r.bot.getPhoto('host-b', s.id), null, 'another user gets nothing');
  assert.strictEqual(r.bot.deletePhoto('host-b', s.id), false);
  assert.ok(r.bot.getPhoto('host-a', s.id), 'still there after the other user tried');
  assert.strictEqual(r.bot.getPhoto('host-a', "' OR 1=1 --"), null);
  assert.strictEqual(r.bot.deletePhoto('host-a', s.id), true);
  assert.strictEqual(r.bot.getPhoto('host-a', s.id), null);
});

test('rejects non-photos and photos over 2 MB; keeps the newest 12', () => {
  const r = rig();
  assert.deepStrictEqual(r.bot.savePhoto('h', Buffer.from('hello world, not a photo')), { ok: false, error: 'Pick a JPEG or PNG photo' });
  assert.strictEqual(r.bot.savePhoto('h', Buffer.concat([JPEG, Buffer.alloc(tg.PHOTO_MAX_BYTES)])).ok, false);
  const ids = [];
  for (let i = 0; i < tg.PHOTOS_PER_CREATOR + 3; i++) ids.push(r.bot.savePhoto('h', i % 2 ? PNG : JPEG).id);
  assert.strictEqual(r.db.prepare('SELECT COUNT(*) n FROM tg_photos WHERE creator_id = ?').get('h').n, tg.PHOTOS_PER_CREATOR);
  assert.strictEqual(r.bot.getPhoto('h', ids[0]), null, 'oldest dropped');
  assert.ok(r.bot.getPhoto('h', ids[ids.length - 1]), 'newest kept');
});

test('a post with a photo goes out as sendPhoto with the caption and Watch button', async () => {
  const r = rig();
  link(r, 'h', '-1001');
  const p = r.bot.getPhoto('h', r.bot.savePhoto('h', PNG).id);
  const res = await r.bot.announce('h', { url: 'https://seewhylive.online/?room=abc' }, { force: true, chatsOnly: true, text: '🔴 Live now', photo: p });
  assert.deepStrictEqual(res, { sent: 1, failed: 0 });
  const c = r.calls[0];
  assert.strictEqual(c.method, 'sendPhoto');
  assert.strictEqual(c.form.get('caption'), '🔴 Live now');
  assert.strictEqual(JSON.parse(c.form.get('reply_markup')).inline_keyboard[0][0].url, 'https://seewhylive.online/?room=abc');
  const file = c.form.get('photo');
  assert.strictEqual(file.type, 'image/png');
  assert.ok(Buffer.from(await file.arrayBuffer()).equals(PNG));
  await r.bot.announce('h', { url: 'https://x.test' }, { force: true, chatsOnly: true, text: 'plain' });
  assert.strictEqual(r.calls[1].method, 'sendMessage', 'no photo: a plain message as before');
});

test('retries when Telegram says "too many requests", waiting as long as it asks', async () => {
  const r = rig((m, chat, n) => (n === 1 ? { status: 429, body: { ok: false, description: 'Too Many Requests', parameters: { retry_after: 4 } } } : null));
  link(r, 'h', '-1');
  const res = await r.bot.announce('h', { url: 'https://x.test' }, { force: true, chatsOnly: true, text: 'hi' });
  assert.deepStrictEqual(res, { sent: 1, failed: 0 });
  assert.deepStrictEqual(r.waits, [4000]);
});

test('retries a brief error on Telegram\'s side, then gives up after 3 tries', async () => {
  const r = rig(() => ({ status: 502, body: { ok: false, description: 'Bad Gateway' } }));
  link(r, 'h', '-1');
  const res = await r.bot.announce('h', { url: 'https://x.test' }, { force: true, chatsOnly: true, text: 'hi' });
  assert.deepStrictEqual(res, { sent: 0, failed: 1 });
  assert.strictEqual(r.calls.length, 3);
  assert.ok(r.bot.chats('h').length === 1, 'a server error doesn\'t unlink the chat');
});

test('never retries a blocked bot or a removed chat', async () => {
  const r = rig((m, chat) => (chat === '-2' ? { status: 403, body: { ok: false, description: 'Forbidden: bot was kicked' } } : null));
  link(r, 'h', '-1'); link(r, 'h', '-2');
  const res = await r.bot.announce('h', { url: 'https://x.test' }, { force: true, chatsOnly: true, text: 'hi' });
  assert.deepStrictEqual(res, { sent: 1, failed: 1 });
  assert.strictEqual(r.calls.filter((c) => c.chatId === '-2').length, 1);
  assert.deepStrictEqual(r.waits, []);
});

test('account delete removes the host\'s photos and chats only', () => {
  const r = rig();
  r.bot.savePhoto('h', JPEG); r.bot.savePhoto('other', JPEG); link(r, 'h', '-1'); link(r, 'other', '-9');
  r.bot.purgeUser('h');
  assert.strictEqual(r.db.prepare('SELECT COUNT(*) n FROM tg_photos WHERE creator_id = ?').get('h').n, 0);
  assert.strictEqual(r.bot.chats('h').length, 0);
  assert.strictEqual(r.db.prepare('SELECT COUNT(*) n FROM tg_photos WHERE creator_id = ?').get('other').n, 1);
  assert.strictEqual(r.bot.chats('other').length, 1);
});

test('Autopilot rule: a photo id must be a real id shape', () => {
  const v = autopilot.cleanRule;
  const ok = v({ trigger: { type: 'live_start' }, action: { type: 'telegram', text: 'Live!', photoId: 'a1b2c3d4e5f60718' } });
  assert.strictEqual(ok.action.photoId, 'a1b2c3d4e5f60718');
  assert.ok(v({ trigger: { type: 'live_start' }, action: { type: 'telegram', text: 'Live!', photoId: '../../etc/passwd' } }).error);
  assert.strictEqual(v({ trigger: { type: 'live_start' }, action: { type: 'telegram', text: 'Live!' } }).action.photoId, undefined);
});
