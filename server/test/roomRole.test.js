'use strict';
// A login's account role is not a role in someone else's room.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { decide } = require('../lib/roomRole');

const U = '22222222-2222-4222-8222-222222222222';
const room = (cohosts) => ({ cohostIds: new Set(cohosts || []) });
const signed = (accountRole, claimed, extra) => decide(Object.assign({ accountRole, claimed, signedIn: true, userId: U, room: room() }, extra));

test('customer workspace owners, invited hosts and cohosts get no powers in other rooms', () => {
  assert.strictEqual(signed('owner', undefined), 'viewer');
  assert.strictEqual(signed('owner', 'cohost'), 'viewer', 'cannot claim cohost');
  assert.strictEqual(signed('cohost', undefined), 'viewer');
  assert.strictEqual(signed('cohost', 'cohost'), 'viewer');
  assert.strictEqual(signed('host', undefined), 'viewer', 'a host account watching someone else');
  assert.strictEqual(signed('host', 'viewer'), 'viewer');
  assert.strictEqual(signed('owner', 'admin'), 'viewer', 'cannot claim admin');
});

test('claims for this visit', () => {
  assert.strictEqual(signed('standard', 'host'), 'host', 'checked against the room owner by join-room');
  assert.strictEqual(signed('owner', 'host'), 'host');
  assert.strictEqual(signed('standard', 'guest'), 'guest', 'stage queue applies in join-room');
  assert.strictEqual(signed('standard', 'viewer'), 'viewer');
  assert.strictEqual(signed('standard', undefined), 'standard', 'unchanged for ordinary accounts');
  assert.strictEqual(signed('standard', 'cohost'), 'standard');
});

test('cohost only when this room’s host made you one', () => {
  assert.strictEqual(signed('standard', 'cohost', { room: room([U]) }), 'cohost');
  assert.strictEqual(signed('cohost', 'cohost', { room: room([U]) }), 'cohost');
  assert.strictEqual(signed('standard', 'cohost', { room: room(['someone-else']) }), 'standard');
  assert.strictEqual(signed('standard', 'cohost', { room: null }), 'standard');
});

test('cohost through the room’s workspace (editor or above, checked by join-room)', () => {
  assert.strictEqual(signed('standard', 'cohost', { room: room([]), teamCohost: true }), 'cohost');
  assert.strictEqual(signed('standard', 'cohost', { room: null, teamCohost: true }), 'cohost', 'room not in memory yet');
  assert.strictEqual(signed('standard', 'host', { teamCohost: true }), 'host', 'only changes cohost claims');
  assert.strictEqual(signed('standard', 'cohost', { room: room([]), teamCohost: false }), 'standard');
  assert.strictEqual(decide({ accountRole: 'viewer', signedIn: false, claimed: 'cohost', teamCohost: true }), 'viewer', 'never for anonymous');
});

test('site operators and co-stream guests', () => {
  assert.strictEqual(decide({ accountRole: 'admin', operator: true, signedIn: true }), 'admin');
  assert.strictEqual(decide({ accountRole: 'owner', operator: true, signedIn: true }), 'owner');
  assert.strictEqual(decide({ accountRole: 'guest', signedIn: true, claimed: 'host' }), 'guest');
  assert.strictEqual(decide({ accountRole: 'viewer', signedIn: false, claimed: 'host' }), 'viewer', 'anonymous cannot claim');
});

test('index.js: join-room uses it; promotion records co-hosts; sockets check the workspace', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.match(src, /var role = require\('\.\/lib\/roomRole'\)\.decide\(\{/);
  assert.match(src, /_acctRole === 'owner' && requireAuth\.isSiteOperator\(\{ user: \{ role: 'owner' \}, tenantId: socket\.data\.tenantId \}\)/);
  assert.match(src, /if \(newRole === 'cohost'\) room\.cohostIds\.add\(guestId\); else room\.cohostIds\.delete\(guestId\);/);
  assert.match(src, /decoded\.tenantId !== socket\.data\.tenantId\) \{\n\s+return next\(new Error\('token not valid for this dashboard'\)\);/);
  assert.match(src, /_upgradeDecoded\.tenantId !== socket\.data\.tenantId\) throw/);
  assert.doesNotMatch(src, /_elevatedJwt/);
  assert.match(src, /var _pwStaged = role === 'guest' && \(\n\s+_operator \|\| _acctRole === 'guest' \|\|/, 'paywall: no free entry for host/owner accounts');
});

test('a token upgrade in join-room never sets the room role', () => {
  // An anonymous socket in room A sent join-room with an "owner" token and a
  // bad roomId: the upgrade set role = 'owner', the join failed, and the
  // socket kept host controls over room A.
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  const start = src.indexOf('var _upgradeDecoded = jwt.verify(');
  assert.ok(start > 0, 'upgrade block found');
  const block = src.slice(start, src.indexOf('} catch (_upgradeErr)', start));
  assert.doesNotMatch(block, /socket\.data\.role\s*=/);
  // The only place a room is set is where its role is set.
  const roomSets = src.match(/socket\.data\.roomId\s*=[^=]/g) || [];
  assert.strictEqual(roomSets.length, 1);
  assert.match(src, /socket\.data\.roomId\s*=\s*roomId;\s*\n\s*socket\.data\.guestId\s*=\s*guestId;\s*\n\s*socket\.data\.username\s*=\s*username;\s*\n\s*socket\.data\.role\s*=\s*role;/);
});

test('producer: same check as co-host, flagged only when granted', () => {
  const { producer } = require('../lib/roomRole');
  assert.strictEqual(signed('standard', 'producer', { room: room([]), teamCohost: true }), 'cohost');
  assert.strictEqual(signed('standard', 'producer', { room: room([U]) }), 'cohost');
  assert.strictEqual(signed('standard', 'producer', { room: room([]) }), 'standard', 'not on the team: no powers');
  assert.strictEqual(signed('owner', 'producer', { room: room([]) }), 'viewer');
  assert.strictEqual(decide({ accountRole: 'standard', claimed: 'producer', signedIn: false, teamCohost: true }), 'standard');
  assert.strictEqual(producer('producer', 'cohost'), true);
  assert.strictEqual(producer('PRODUCER', 'cohost'), true);
  assert.strictEqual(producer('producer', 'standard'), false);
  assert.strictEqual(producer('cohost', 'cohost'), false);
});
