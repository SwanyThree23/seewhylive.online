'use strict';
// frontend/src/dashboard/model.js: routes, role-aware navigation and the team
// rules the UI uses to hide or disable controls. They must agree with the
// server's own rules (lib/workspaces.js), checked here against them.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const W = require('../lib/workspaces');
const load = () => import(pathToFileURL(path.join(__dirname, '../../frontend/src/dashboard/model.js')).href);

test('parsePath', async () => {
  const { parsePath, pathFor } = await load();
  assert.strictEqual(parsePath('/'), null);
  assert.deepStrictEqual(parsePath('/dashboard'), { view: 'home' });
  assert.deepStrictEqual(parsePath('/dashboard/'), { view: 'home' });
  assert.deepStrictEqual(parsePath('/dashboard/new'), { view: 'new' });
  assert.deepStrictEqual(parsePath('/dashboard/join'), { view: 'join' });
  assert.deepStrictEqual(parsePath('/dashboard/my-show'), { view: 'workspace', slug: 'my-show', section: 'overview' });
  assert.deepStrictEqual(parsePath('/dashboard/My-Show/team'), { view: 'workspace', slug: 'my-show', section: 'team' });
  assert.deepStrictEqual(parsePath('/dashboard/my-show/nope'), { view: 'notfound' });
  assert.deepStrictEqual(parsePath('/dashboard/-x-/team'), { view: 'notfound' });
  assert.deepStrictEqual(parsePath('/dashboard/a/b/c/d'), { view: 'notfound' });
  assert.strictEqual(pathFor('my-show'), '/dashboard/my-show');
  assert.strictEqual(pathFor('my-show', 'overview'), '/dashboard/my-show');
  assert.strictEqual(pathFor('my-show', 'team'), '/dashboard/my-show/team');
});

test('nav shows only sections the role can open', async () => {
  const { navFor, SECTIONS } = await load();
  for (const role of W.ROLES) {
    const ids = navFor(W.permissionsFor(role)).map((s) => s.id);
    assert.deepStrictEqual(ids, ['overview', 'team', 'settings'], role);
  }
  assert.deepStrictEqual(navFor([]), []);
  SECTIONS.forEach((s) => assert.ok(W.ACTIONS.includes(s.needs), s.id + ' needs a real server action'));
});

test('role dropdown and remove button agree with the server rules', async () => {
  const { assignableRoles, canRemove, invitableRoles } = await load();
  const me = 'me';
  for (const myRole of W.ROLES) {
    const perms = W.permissionsFor(myRole);
    for (const theirRole of W.ROLES) {
      for (const self of [false, true]) {
        if (self && theirRole !== myRole) continue;
        const member = { user_id: self ? me : 'them', role: theirRole };
        const ui = assignableRoles(myRole, me, member, perms);
        for (const to of W.INVITE_ROLES) {
          if (to === theirRole) continue;
          const server = W.roleChangeError(myRole, me, member, to) === null;
          assert.strictEqual(ui.includes(to), server, `${myRole} sets ${self ? 'self' : theirRole} to ${to}`);
        }
        assert.strictEqual(canRemove(me, member, perms), W.removeError(myRole, me, member) === null, `${myRole} removes ${self ? 'self' : theirRole}`);
      }
    }
    const inv = invitableRoles(perms);
    for (const r of W.INVITE_ROLES) {
      const server = W.can(myRole, 'members.invite') && (r !== 'admin' || W.can(myRole, 'members.manage_admins'));
      assert.strictEqual(inv.includes(r), server, `${myRole} invites ${r}`);
    }
  }
});

test('invite token comes only from the fragment', async () => {
  const { inviteTokenFrom } = await load();
  const t = 'A'.repeat(43);
  assert.strictEqual(inviteTokenFrom('#token=' + t), t);
  assert.strictEqual(inviteTokenFrom('#x=1&token=' + t), t);
  assert.strictEqual(inviteTokenFrom('#token=short'), null);
  assert.strictEqual(inviteTokenFrom('#token=' + t + '"><script>'), null);
  assert.strictEqual(inviteTokenFrom(''), null);
});

test('error text and live label', async () => {
  const { errorText, liveLabel } = await load();
  assert.match(errorText({ body: { error: 'only_owner_manages_admins' } }), /Only the owner/);
  assert.match(errorText({ message: 'slug_taken' }), /taken/);
  assert.strictEqual(errorText(new Error('weird')), 'Something went wrong. Try again.');
  assert.deepStrictEqual(liveLabel([]), { live: false, text: 'Offline' });
  assert.deepStrictEqual(liveLabel([{ watchingNow: 3 }]), { live: true, text: 'Live · 3 watching' });
  assert.deepStrictEqual(liveLabel([{ watchingNow: 3 }, { watchingNow: 2 }]), { live: true, text: 'Live ×2 · 5 watching' });
});

test('every server error code has friendly text', async () => {
  const { errorText } = await load();
  const fs = require('fs');
  const src = fs.readFileSync(path.join(__dirname, '../lib/workspaces.js'), 'utf8');
  const codes = new Set([...src.matchAll(/WsError\(\d+, '([a-z_]+)'\)/g)].map((m) => m[1]));
  assert.ok(codes.size > 10, 'found the codes');
  for (const c of codes) {
    if (['user_not_found', 'invalid_token', 'nothing_to_change', 'already_owner', 'owner_changed', 'not_a_member'].includes(c)) continue;
    assert.notStrictEqual(errorText({ message: c }), 'Something went wrong. Try again.', c);
  }
});
