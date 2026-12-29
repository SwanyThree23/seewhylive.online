'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const ap = require('../lib/autopilot');
const apAi = require('../lib/autopilotAi');

function rig(opts) {
  opts = opts || {};
  let t = 1000000;
  const ran = [];
  const plan = { ok: opts.plan !== false };
  const eng = ap.create({ db: new Database(':memory:'), now: () => t, canUse: () => plan.ok, logger: { warn() {} },
    run: (roomId, creatorId, a, ctx) => { if (a.type === 'telegram' && opts.tgFail) throw new Error('No Telegram channel'); ran.push([a.type, a.text ? ap.fill(a.text, ctx) : a.prompt || a.linkId || '']); return { said: a.type }; } });
  return { eng, ran, plan, tick: (ms) => { t += ms; }, flush: () => new Promise((r) => setImmediate(r)) };
}

test('rules are checked before saving', () => {
  const c = ap.cleanRule;
  assert.match(c({ trigger: { type: 'nope' }, action: { type: 'chat', text: 'x' } }).error, /when/);
  assert.match(c({ trigger: { type: 'every', minutes: 1 }, action: { type: 'chat', text: 'x' } }).error, /5 to 120/);
  assert.match(c({ trigger: { type: 'live_start' }, action: { type: 'chat', text: '' } }).error, /message/);
  assert.match(c({ trigger: { type: 'live_start' }, action: { type: 'pin_link', url: 'javascript:alert(1)' } }).error, /https/);
  assert.match(c({ trigger: { type: 'live_start' }, action: { type: 'offer', text: 'x', code: 'bad code', minutes: 5 } }).error, /code/);
  assert.match(c({ trigger: { type: 'live_end' }, action: { type: 'offer', text: 'x', minutes: 5 } }).error, /After the show ends/);
  assert.deepStrictEqual(c({ trigger: { type: 'keyword', word: '#Merch' }, action: { type: 'chat', text: 'hi' } }).trigger, { type: 'keyword', word: 'merch' });
  assert.strictEqual(ap.fill('Hi {name}, welcome to {title}! {secret}', { name: 'Ana', title: 'Jam' }), 'Hi Ana, welcome to Jam! {secret}');
  assert.strictEqual(ap.fill('Hi {name}', {}), 'Hi everyone');
  assert.strictEqual(ap.fill('Welcome to {title}!', { title: '' }), 'Welcome to the show!');
  assert.strictEqual(ap.names(['A', 'B', 'C']), 'A, B and C');
  assert.strictEqual(ap.names(['A', 'B', 'C', 'D', 'E', 'F', 'G']), 'A, B, C, D, E and 2 more');
});

test('owner-only rules, 20 at most, templates are valid', () => {
  const { eng } = rig();
  const r = eng.add('h1', { trigger: { type: 'live_start' }, action: { type: 'chat', text: 'We are live!' } }).rule;
  assert.strictEqual(eng.update('h2', r.id, { enabled: false }).ok, false, 'not yours');
  assert.strictEqual(eng.remove('h2', r.id), false);
  assert.strictEqual(eng.update('h1', r.id, { enabled: false }).rule.enabled, false);
  for (let i = 0; i < 19; i++) eng.add('h1', { trigger: { type: 'live_start' }, action: { type: 'chat', text: 'x' + i } });
  assert.match(eng.add('h1', { trigger: { type: 'live_start' }, action: { type: 'chat', text: 'one too many' } }).error, /Up to 20/);
  ap.TEMPLATES.forEach((t) => t.rules.forEach((x) => assert.ok(!ap.cleanRule(x).error, t.id + ': ' + ap.cleanRule(x).error)));
});

test('a show: go live, greet (batched), keyword, gift, milestone, every N minutes, end', async () => {
  const { eng, ran, tick, flush } = rig();
  const add = (trigger, action) => eng.add('h1', { trigger, action });
  add({ type: 'live_start' }, { type: 'chat', text: 'Live: {title}' });
  add({ type: 'viewer_join' }, { type: 'chat', text: 'Welcome {name}!' });
  add({ type: 'keyword', word: 'merch' }, { type: 'chat', text: 'Merch is pinned above, {name}' });
  add({ type: 'gift', minCents: 100 }, { type: 'chat', text: 'Thanks {name}!' });
  add({ type: 'viewers_reach', count: 3 }, { type: 'chat', text: '{viewers} here!' });
  add({ type: 'every', minutes: 10 }, { type: 'chat', text: 'Follow reminder' });
  add({ type: 'live_end' }, { type: 'telegram', text: 'Thanks for watching {title}' });
  eng.onJoin('room', { userId: 'u0', name: 'Early' }, 1); // before going live: nothing
  eng.onLive('room', { creatorId: 'h1', hostName: 'Hana', title: 'Friday jam' });
  await flush();
  eng.onJoin('room', { userId: 'h1', name: 'Hana' }, 1);  // the host isn't greeted
  eng.onJoin('room', { userId: 'u1', name: 'Ana' }, 2);
  eng.onJoin('room', { userId: 'u2', name: 'Bo' }, 3);     // within 15 s: waits, and the milestone fires
  eng.onJoin('room', { userId: 'u1', name: 'Ana' }, 3);    // rejoin: not greeted twice
  tick(16000); eng.tick(); await flush();
  eng.onChat('room', { userId: 'u2', name: 'Bo', text: 'is there MERCH?' });
  eng.onChat('room', { userId: 'u2', name: 'Bo', text: 'merch merch' });   // 30 s wait between firings
  eng.onChat('room', { userId: 'u2', name: 'Bo', text: 'merchandise' });   // whole word only
  eng.onGift('room', { name: 'Cy', valueCents: 50 });                      // under the minimum
  eng.onGift('room', { name: 'Cy', valueCents: 500 });
  tick(10 * 60000); eng.tick(); await flush();
  await eng.onEnd('room');
  assert.deepStrictEqual(ran, [
    ['chat', 'Live: Friday jam'],
    ['chat', 'Welcome Ana!'],
    ['chat', '3 here!'],
    ['chat', 'Welcome Bo!'],
    ['chat', 'Merch is pinned above, Bo'],
    ['chat', 'Thanks Cy!'],
    ['chat', 'Follow reminder'],
    ['telegram', 'Thanks for watching Friday jam'],
  ]);
  assert.strictEqual(eng.showState('room').on, false, 'show over');
  const log = eng.recent('h1');
  assert.strictEqual(log.length, 8);
  assert.ok(log.every((x) => x.ok));
});

test('limits: plan checked at every firing, pause, 40 an hour, 3 Telegram posts a show, failures logged', async () => {
  const { eng, ran, plan, tick, flush } = rig();
  eng.add('h1', { trigger: { type: 'keyword', word: 'hi' }, action: { type: 'chat', text: 'hello' } });
  eng.add('h1', { trigger: { type: 'keyword', word: 'tg' }, action: { type: 'telegram', text: 'post' } });
  eng.onLive('r', { creatorId: 'h1', title: 't' });
  eng.pause('r', true); eng.onChat('r', { userId: 'u', text: 'hi' }); await flush();
  assert.strictEqual(ran.length, 0, 'paused');
  eng.pause('r', false);
  plan.ok = false; eng.onChat('r', { userId: 'u', text: 'hi' }); await flush();
  assert.strictEqual(ran.length, 0, 'plan lapsed');
  plan.ok = true;
  for (let i = 0; i < 6; i++) { eng.onChat('r', { userId: 'u', text: 'tg' }); tick(31000); await flush(); }
  assert.strictEqual(ran.filter((x) => x[0] === 'telegram').length, 3, 'three Telegram posts a show');
  for (let i = 0; i < 60; i++) { eng.onChat('r', { userId: 'u', text: 'hi' }); tick(31000); await flush(); }
  const lastHour = ran.length;
  assert.ok(lastHour <= ap.HOURLY_CAP + 3, 'capped per hour: ' + lastHour);
  assert.ok(eng.recent('h1').some((x) => /40 actions/.test(x.said)), 'the cap is explained in the log');
  const f = rig({ tgFail: true });
  f.eng.add('h1', { trigger: { type: 'live_start' }, action: { type: 'telegram', text: 'x' } });
  f.eng.onLive('r', { creatorId: 'h1' }); await f.flush();
  assert.match(f.eng.recent('h1')[0].said, /Didn’t work: No Telegram channel/);
});

test('free plan: the show does not start Autopilot', async () => {
  const { eng, ran, flush } = rig({ plan: false });
  eng.add('h1', { trigger: { type: 'live_start' }, action: { type: 'chat', text: 'x' } });
  eng.onLive('r', { creatorId: 'h1' }); await flush();
  assert.deepStrictEqual(ran, []);
  assert.strictEqual(eng.showState('r').on, false);
});

test('AI: drafts are cleaned rules, paid models only, messages have no links', async () => {
  const calls = [];
  const llm = { messages: { create: (p) => { calls.push(p); return Promise.resolve({ content: [{ text: p.max_tokens > 200
    ? '```json\n{"rules":[{"name":"Hi","trigger":{"type":"viewer_join"},"action":{"type":"chat","text":"Welcome {name}!"}},{"trigger":{"type":"every","minutes":1},"action":{"type":"chat","text":"too often"}},{"trigger":{"type":"live_start"},"action":{"type":"pin_link","url":"javascript:x"}}]}\n```'
    : '"Who\u2019s ready for the chorus? 🎶 https://evil.example"' }] }); } } };
  const prev = process.env.OPENROUTER_API_KEY; process.env.OPENROUTER_API_KEY = 'set-for-test';
  try {
    const ai = apAi.create({ llm, keyFor: () => null });
    const d = await ai.draft('welcome everyone who joins and remind them to follow');
    assert.deepStrictEqual(d.rules, [{ name: 'Hi', trigger: { type: 'viewer_join' }, action: { type: 'chat', text: 'Welcome {name}!' } }]);
    assert.strictEqual(d.skipped, 2, 'bad rules are dropped, not saved');
    const line = await ai.write('r', 'Ask about {title}', { title: 'Friday jam', host: 'Hana' });
    assert.strictEqual(line, 'Who’s ready for the chorus? 🎶');
    assert.ok(calls.every((c) => c.allowFree === false), 'never a free model');
    assert.ok(calls[1].messages[0].content.includes('Friday jam'));
    await assert.rejects(ai.draft('hi'), /bit more/);
    delete process.env.OPENROUTER_API_KEY;
    await assert.rejects(apAi.create({ llm, keyFor: () => null }).write('r', 'x', {}), /isn’t set up/);
    const lent = []; const ai2 = apAi.create({ llm, keyFor: () => ({ key: 'lent', loanId: 'L1' }), used: (id, ok) => lent.push([id, ok]) });
    await ai2.write('r', 'x', {});
    assert.strictEqual(calls[calls.length - 1].apiKey, 'lent');
    assert.deepStrictEqual(lent, [['L1', true]], 'lent-key use is counted');
  } finally { if (prev === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = prev; }
});

test('round 2: "into the show" fires once, languages and new actions are checked', async () => {
  const c = ap.cleanRule;
  assert.match(c({ trigger: { type: 'after', minutes: 0 }, action: { type: 'chat', text: 'x' } }).error, /1 to 240/);
  assert.deepStrictEqual(c({ trigger: { type: 'live_start' }, action: { type: 'chat', text: 'Hi', langs: ['es', 'xx', 'es', 'fr'] } }).action, { type: 'chat', text: 'Hi', langs: ['es', 'fr'] });
  assert.match(c({ trigger: { type: 'live_start' }, action: { type: 'chat', text: 'Hi', langs: ['es', 'fr', 'ar', 'ru', 'de'] } }).error, /Up to 4/);
  assert.match(c({ trigger: { type: 'live_start' }, action: { type: 'open_page', url: 'http://plain.example' } }).error, /https/);
  assert.ok(!c({ trigger: { type: 'every', minutes: 10 }, action: { type: 'shuffle_tables' } }).error);
  assert.match(c({ trigger: { type: 'live_end' }, action: { type: 'open_page', url: 'https://a.example' } }).error, /After the show ends/);
  const { eng, ran, tick, flush } = rig();
  eng.add('h1', { trigger: { type: 'after', minutes: 30 }, action: { type: 'chat', text: 'Half an hour in!' } });
  eng.onLive('r', { creatorId: 'h1' });
  tick(29 * 60000); eng.tick(); await flush();
  assert.deepStrictEqual(ran, []);
  tick(61000); eng.tick(); await flush();
  tick(60 * 60000); eng.tick(); await flush();
  assert.deepStrictEqual(ran, [['chat', 'Half an hour in!']], 'once per show');
});

test('AI translate: only asked languages, tidied, paid models', async () => {
  const calls = [];
  const llm = { messages: { create: (p) => { calls.push(p); return Promise.resolve({ content: [{ text: '{"es":"¡Bienvenida Ana! 👋","fr":"Bienvenue Ana ! https://x.example","de":"not asked"}' }] }); } } };
  const prev = process.env.OPENROUTER_API_KEY; process.env.OPENROUTER_API_KEY = 'set-for-test';
  try {
    const out = await apAi.create({ llm, keyFor: () => null }).translate('r', 'Welcome Ana! 👋', ['es', 'fr']);
    assert.deepStrictEqual(out, { es: '¡Bienvenida Ana! 👋', fr: 'Bienvenue Ana !' });
    assert.strictEqual(calls[0].allowFree, false);
    assert.match(calls[0].messages[0].content, /es = Spanish, fr = French/);
  } finally { if (prev === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = prev; }
});

test('speak: checked, the main language is never repeated, not after the show', () => {
  const c = ap.cleanRule;
  assert.deepStrictEqual(c({ trigger: { type: 'live_start' }, action: { type: 'speak', text: ' Hola {name} ', lang: 'es', langs: ['es', 'en'] } }).action, { type: 'speak', text: 'Hola {name}', lang: 'es', langs: ['en'] });
  assert.strictEqual(c({ trigger: { type: 'live_start' }, action: { type: 'speak', text: 'Hi', lang: 'klingon' } }).action.lang, 'en');
  assert.match(c({ trigger: { type: 'live_start' }, action: { type: 'speak', text: '' } }).error, /say/);
  assert.match(c({ trigger: { type: 'live_end' }, action: { type: 'speak', text: 'Bye' } }).error, /After the show ends/);
});

test('before a scheduled show: Telegram only, once per show date, daily cap, survives restarts, plan checked', async () => {
  const c = ap.cleanRule;
  assert.match(c({ trigger: { type: 'before_show', minutes: 60 }, action: { type: 'chat', text: 'x' } }).error, /Telegram/);
  assert.match(c({ trigger: { type: 'before_show', minutes: 2 }, action: { type: 'telegram', text: 'x' } }).error, /5 minutes/);
  const Database = require('better-sqlite3'); const db = new Database(':memory:');
  let t = 1000 * 1000000; const posts = []; const plan = { ok: true };
  const shows = [{ id: 's1', title: 'Friday jam', at: t / 1000 + 3600, creatorId: 'h1' }, { id: 'other', title: 'Not mine', at: t / 1000 + 600, creatorId: 'h2' }];
  const mk = () => ap.create({ db, now: () => t, canUse: () => plan.ok, logger: { warn() {} }, upcoming: (a, b) => shows.filter((s) => s.at >= a && s.at <= b), hostName: () => 'Hana',
    run: (roomId, cid, a, ctx) => { posts.push([roomId, cid, ap.fill(a.text, ctx)]); return { said: 'Telegram' }; } });
  let eng = mk();
  eng.add('h1', { trigger: { type: 'before_show', minutes: 15 }, action: { type: 'telegram', text: '⏰ {title} starts {when} with {host}' } });
  await eng.platformTick();
  assert.deepStrictEqual(posts, [], 'an hour before: too early');
  t += 46 * 60000; await eng.platformTick();
  assert.deepStrictEqual(posts, [[null, 'h1', '⏰ Friday jam starts in 14 min with Hana']]);
  eng = mk(); t += 60000; await eng.platformTick();
  assert.strictEqual(posts.length, 1, 'not again after a restart');
  shows[0].at += 7 * 86400; t += 7 * 86400000; await eng.platformTick();
  assert.strictEqual(posts.length, 2, 'the next week’s show is a new date');
  plan.ok = false; shows.push({ id: 's2', title: 'Late', at: t / 1000 + 300, creatorId: 'h1' }); await eng.platformTick();
  assert.strictEqual(posts.length, 2, 'plan lapsed');
  plan.ok = true;
  for (let i = 0; i < 8; i++) shows.push({ id: 'm' + i, title: 'Show ' + i, at: t / 1000 + 600, creatorId: 'h1' });
  await eng.platformTick();
  assert.ok(posts.length <= 2 + 6, 'six a day at most: ' + posts.length);
  assert.ok(eng.recent('h1').some((x) => /6 posts today/.test(x.said)));
});

test('before a scheduled show: a rule whose moment has passed is skipped, not sent late', async () => {
  const Database = require('better-sqlite3'); const db = new Database(':memory:');
  const t = 5e12; const posts = [];
  const eng = ap.create({ db, now: () => t, canUse: () => true, logger: { warn() {} }, upcoming: () => [{ id: 's', title: 'Soon', at: t / 1000 + 600, creatorId: 'h1' }],
    run: (r, c, a, ctx) => { posts.push(ap.fill(a.text, ctx)); return {}; } });
  eng.add('h1', { trigger: { type: 'before_show', minutes: 1440 }, action: { type: 'telegram', text: 'Tomorrow: {title}' } });
  eng.add('h1', { trigger: { type: 'before_show', minutes: 15 }, action: { type: 'telegram', text: '{title} {when}' } });
  await eng.platformTick(); await eng.platformTick();
  assert.deepStrictEqual(posts, ['Soon in 10 min']);
});

test('my replay is up: Telegram only, once per replay, with its link', async () => {
  assert.match(ap.cleanRule({ trigger: { type: 'replay_ready' }, action: { type: 'chat', text: 'x' } }).error, /replay/);
  const Database = require('better-sqlite3'); const db = new Database(':memory:');
  const t = 6e12; const posts = []; let reps = [];
  const eng = ap.create({ db, now: () => t, canUse: () => true, logger: { warn() {} }, upcoming: () => [], newReplays: () => reps, hostName: () => 'Hana',
    run: (r, c, a, ctx) => { posts.push([c, ap.fill(a.text, ctx), ctx.url]); return {}; } });
  eng.add('h1', { trigger: { type: 'replay_ready' }, action: { type: 'telegram', text: 'Missed {title}? by {host}' } });
  await eng.platformTick();
  reps = [{ id: 'r1', title: 'Friday jam', creatorId: 'h1', url: 'https://x.example/replay.html?id=r1' }, { id: 'r2', title: 'Not mine', creatorId: 'h2', url: 'u' }];
  await eng.platformTick(); await eng.platformTick();
  assert.deepStrictEqual(posts, [['h1', 'Missed Friday jam? by Hana', 'https://x.example/replay.html?id=r1']]);
});

test('private reply: everyone who says the word gets it once, only with person triggers, own hourly limit', async () => {
  const c = ap.cleanRule;
  assert.match(c({ trigger: { type: 'live_start' }, action: { type: 'whisper', text: 'hi' } }).error, /one person/);
  assert.match(c({ trigger: { type: 'keyword', word: 'link' }, action: { type: 'whisper', text: '' } }).error, /private message/);
  assert.match(c({ trigger: { type: 'keyword', word: 'link' }, action: { type: 'whisper', text: 'x', url: 'http://x.y' } }).error, /https/);
  const sent = [];
  let t = 1000000;
  const eng = ap.create({ db: new Database(':memory:'), now: () => t, canUse: () => true, logger: { warn() {} },
    run: (roomId, creatorId, a, ctx) => { sent.push([a.type, ctx.toUserId || null, ap.fill(a.text, ctx), a.url || null]); return { said: a.type }; } });
  eng.add('h1', { trigger: { type: 'keyword', word: 'link' }, action: { type: 'whisper', text: 'Here you go {name}', url: 'https://shop.example/x' } });
  eng.add('h1', { trigger: { type: 'viewer_join' }, action: { type: 'whisper', text: 'Welcome {name}, this is just for you' } });
  eng.onLive('r1', { creatorId: 'h1', hostName: 'Hana', title: 'Jam' });
  eng.onChat('r1', { userId: 'u1', name: 'Ana', text: 'LINK please' });
  eng.onChat('r1', { userId: 'u2', name: 'Bo', text: 'link' });       // same second: still gets it
  eng.onChat('r1', { userId: 'u1', name: 'Ana', text: 'link link' }); // already got it
  eng.onChat('r1', { userId: 'h1', name: 'Hana', text: 'link' });     // the host never triggers
  eng.onJoin('r1', { userId: 'u3', name: 'Cy' }, 3);
  await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual(sent, [
    ['whisper', 'u1', 'Here you go Ana', 'https://shop.example/x'],
    ['whisper', 'u2', 'Here you go Bo', 'https://shop.example/x'],
    ['whisper', 'u3', 'Welcome Cy, this is just for you', null]]);
  // Whispers don't use up the room's 40 public actions an hour.
  for (let i = 0; i < 60; i++) eng.onChat('r1', { userId: 'x' + i, name: 'X', text: 'link' });
  await new Promise((r) => setImmediate(r));
  assert.strictEqual(sent.length, 63);
});
