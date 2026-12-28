'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const tg = require('../lib/telegramBot');

function rig(opts) {
  opts = opts || {};
  const calls = []; let t = 1_000_000;
  const fetch = async (url, init) => {
    const method = url.split('/').pop(); const body = JSON.parse(init.body);
    calls.push({ url, method, body });
    if (method === 'getChatMember') return { status: 200, json: async () => ({ ok: true, result: { status: opts.memberStatus || 'administrator' } }) };
    if (method === 'sendMessage' && (opts.blocked || []).includes(String(body.chat_id))) return { status: 403, json: async () => ({ ok: false, description: 'Forbidden: bot was blocked by the user' }) };
    if (method === 'getMe') return { status: 200, json: async () => ({ ok: true, result: { username: 'SeeWhyTestBot' } }) };
    return { status: 200, json: async () => ({ ok: true, result: {} }) };
  };
  const bot = tg.create({ db: new Database(':memory:'), env: { TELEGRAM_BOT_TOKEN: opts.noToken ? '' : '123:SECRET-TOKEN', TELEGRAM_BOT_USERNAME: opts.noToken ? '' : 'SeeWhyTestBot' }, fetch, now: () => t, secret: 's', nameOf: async () => 'Hana' });
  return { bot, calls, tick: (ms) => { t += ms; }, sent: () => calls.filter((c) => c.method === 'sendMessage') };
}
const groupMsg = (text, from) => ({ message: { message_id: 5, chat: { id: -100, type: 'supergroup', title: 'Hana fans' }, from: { id: from || 42 }, text } });

test('not configured: nothing is sent', async () => {
  const { bot, calls } = rig({ noToken: true });
  assert.strictEqual(bot.configured(), false);
  assert.deepStrictEqual(await bot.announce('c1', { hostName: 'Hana', url: 'https://x' }), { skipped: 'not_configured' });
  assert.strictEqual(calls.length, 0);
});

test('webhook secret check', () => {
  const { bot } = rig();
  assert.ok(bot.verify(bot.webhookSecret()));
  assert.ok(!bot.verify('nope')); assert.ok(!bot.verify(''));
});

test('creator connects a group with a one-time code (admins only)', async () => {
  const { bot, sent } = rig();
  const c = bot.newCode('creator-1');
  assert.match(c.groupUrl, /^https:\/\/t\.me\/SeeWhyTestBot\?startgroup=[A-Za-z0-9]{10}$/);
  await bot.handleUpdate(groupMsg('/connect@SeeWhyTestBot ' + c.code));
  assert.deepStrictEqual(bot.chats('creator-1').map((x) => [x.id, x.title, x.kind]), [['-100', 'Hana fans', 'group']]);
  assert.match(sent().pop().body.text, /Connected/);
  await bot.handleUpdate(groupMsg('/connect ' + c.code));
  assert.match(sent().pop().body.text, /expired/, 'a code works once');
  await bot.handleUpdate(groupMsg('/connect@OtherBot ' + bot.newCode('creator-1').code));
  assert.strictEqual(bot.chats('creator-1').length, 1, 'commands for other bots are ignored');
});

test('a non-admin can\'t connect a group', async () => {
  const { bot, sent } = rig({ memberStatus: 'member' });
  await bot.handleUpdate(groupMsg('/connect ' + bot.newCode('creator-1').code));
  assert.strictEqual(bot.chats('creator-1').length, 0);
  assert.match(sent().pop().body.text, /Only an admin/);
});

test('channels: /connect post is accepted and removed; expired codes refused', async () => {
  const { bot, calls, tick } = rig();
  const code = bot.newCode('c2').code;
  tick(31 * 60 * 1000);
  await bot.handleUpdate({ channel_post: { message_id: 9, chat: { id: -200, type: 'channel', title: 'Hana news' }, text: '/connect ' + code } });
  assert.strictEqual(bot.chats('c2').length, 0, 'expired');
  await bot.handleUpdate({ channel_post: { message_id: 10, chat: { id: -200, type: 'channel', title: 'Hana news' }, text: '/connect ' + bot.newCode('c2').code } });
  assert.strictEqual(bot.chats('c2')[0].kind, 'channel');
  assert.ok(calls.some((c) => c.method === 'deleteMessage' && c.body.message_id === 10));
});

test('fans: /start f_<creator> subscribes, /stop stops, alerts go out with a Watch button', async () => {
  const { bot, sent, tick } = rig({ blocked: ['777'] });
  assert.strictEqual(bot.fanUrl('c3'), 'https://t.me/SeeWhyTestBot?start=f_c3');
  assert.strictEqual(bot.fanUrl('bad id!'), null);
  const priv = (id, text) => ({ message: { chat: { id, type: 'private' }, from: { id }, text } });
  await bot.handleUpdate(priv(555, '/start f_c3'));
  assert.match(sent().pop().body.text, /when Hana goes live/);
  await bot.handleUpdate(priv(777, '/start f_c3'));
  await bot.handleUpdate(priv(888, '/start f_c3'));
  assert.strictEqual(bot.fanCount('c3'), 3);
  await bot.handleUpdate(priv(888, '/stop'));
  assert.strictEqual(bot.fanCount('c3'), 2);
  const before = sent().length;
  const r = await bot.announce('c3', { hostName: 'Hana', title: 'Late night <b>jam</b>', url: 'https://seewhylive.online/?room=r1' });
  assert.deepStrictEqual(r, { sent: 1, failed: 1 });
  const alert = sent().slice(before).find((c) => String(c.body.chat_id) === '555').body;
  assert.match(alert.text, /Hana is live on SeeWhy LIVE\n\nLate night <b>jam<\/b>/);
  assert.strictEqual(alert.parse_mode, undefined, 'plain text: titles can\'t inject formatting');
  assert.deepStrictEqual(alert.reply_markup.inline_keyboard[0][0], { text: '▶ Watch live', url: 'https://seewhylive.online/?room=r1' });
  assert.strictEqual(bot.fanCount('c3'), 1, 'a fan who blocked the bot is removed');
  assert.deepStrictEqual(await bot.announce('c3', { url: 'https://x' }), { skipped: 'cooldown' });
  tick(tg.ANNOUNCE_COOLDOWN_MS + 1);
  assert.strictEqual((await bot.announce('c3', { url: 'https://x' })).sent, 1);
});

test('removing the bot from a chat forgets it; token never in messages', async () => {
  const { bot, calls } = rig();
  await bot.handleUpdate(groupMsg('/connect ' + bot.newCode('c4').code));
  await bot.handleUpdate({ my_chat_member: { chat: { id: -100, type: 'supergroup' }, new_chat_member: { status: 'kicked' } } });
  assert.strictEqual(bot.chats('c4').length, 0);
  assert.ok(calls.every((c) => !JSON.stringify(c.body).includes('SECRET-TOKEN')));
  assert.strictEqual(bot.chats('c4').length, 0);
});
