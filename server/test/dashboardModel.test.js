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
    assert.deepStrictEqual(ids, ['overview', 'live', 'plan', 'team', 'settings'], role);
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

test('live control layout: saved per workspace, unknown cards ignored, bad data safe', async () => {
  const { readLayout, toggleCard, visibleCards, layoutKey, CARDS } = await load();
  assert.strictEqual(layoutKey('my-show'), 'seewhy.dash.layout.my-show');
  assert.deepStrictEqual(readLayout(null), { hidden: [] });
  assert.deepStrictEqual(readLayout('not json'), { hidden: [] });
  assert.deepStrictEqual(readLayout('{"hidden":["viewers","bogus"]}'), { hidden: ['viewers'] });
  let l = toggleCard({ hidden: [] }, 'viewers');
  assert.deepStrictEqual(visibleCards(l).map((c) => c.id), ['status', 'actions', 'destinations', 'activity']);
  l = toggleCard(l, 'viewers');
  assert.strictEqual(visibleCards(l).length, CARDS.length);
  const row = CARDS.slice(0, 4).reduce((n, c) => n + c.span, 0);
  assert.strictEqual(row, 24, 'the first four cards fill two rows of 12');
});

test('activity text and durations', async () => {
  const { activityText, fmtDuration } = await load();
  assert.strictEqual(activityText({ action: 'member.role_changed', display_name: 'Sam', old_value: { role: 'viewer' }, new_value: { role: 'editor' } }), 'Sam changed a member from Viewer to Editor');
  assert.strictEqual(activityText({ action: 'invite.created', username: 'sam', new_value: { role: 'moderator' } }), 'sam invited someone as Moderator', 'email hidden for non-admins');
  assert.strictEqual(activityText({ action: 'destination.stopped', display_name: 'Ed', old_value: { label: 'YouTube' } }), 'Ed stopped streaming to YouTube');
  assert.strictEqual(activityText({ action: 'workspace.settings_updated', display_name: 'A', new_value: { name: 'x', brand_colors: {} } }), 'A updated the name, the brand color');
  assert.strictEqual(activityText({ action: 'odd.thing' }), 'Someone · odd thing');
  // every action the server records has a sentence
  const fs = require('fs');
  const src = ['../lib/workspaces.js', '../routes/workspaces.js', '../index.js'].map((f) => fs.readFileSync(path.join(__dirname, f), 'utf8')).join('\n');
  const actions = new Set(src.split('\n').filter((l) => /\b(audit|_auditTeamMod)\(/.test(l)).flatMap((l) => [...l.matchAll(/'([a-z_]+\.[a-z_]+)'/g)].map((m) => m[1])));
  assert.ok(actions.size >= 14, 'found ' + actions.size);
  for (const a of actions) assert.ok(!activityText({ action: a }).includes(' · '), a + ' has a sentence');
  assert.strictEqual(fmtDuration(65), '1:05');
  assert.strictEqual(fmtDuration(3605), '1:00:05');
  assert.strictEqual(fmtDuration(-3), '0:00');
});

test('content plan: today, calendar grid, stage steps, dates', async () => {
  const m = await load();
  const CP = require('../lib/contentPlan');
  assert.deepStrictEqual(m.STAGES, CP.STAGES, 'stages match the server');
  assert.deepStrictEqual(m.KINDS, CP.KINDS, 'kinds match the server');
  assert.strictEqual(m.stageStep('idea', -1), null);
  assert.strictEqual(m.stageStep('review', 1), 'approved');
  assert.strictEqual(m.stageStep('published', 1), null);
  const now = new Date(2026, 11, 14, 15, 0).getTime();
  const day = (d) => new Date(2026, 11, d, 12).getTime();
  const items = [
    { id: 'late', stage: 'edit', due_at: day(12) },
    { id: 'done-late', stage: 'published', due_at: day(10) },
    { id: 'today', stage: 'shoot', due_at: day(14), assignee_id: 'me' },
    { id: 'soon', stage: 'review', due_at: day(18) },
    { id: 'far', stage: 'idea', due_at: day(30) },
    { id: 'undated', stage: 'review', due_at: null, assignee_id: 'me' },
  ];
  const t = m.planToday(items, now, 'me');
  assert.deepStrictEqual(t.overdue.map((i) => i.id), ['late'], 'published work is never overdue');
  assert.deepStrictEqual(t.today.map((i) => i.id), ['today']);
  assert.deepStrictEqual(t.week.map((i) => i.id), ['soon']);
  assert.deepStrictEqual(t.review.map((i) => i.id), ['soon', 'undated']);
  assert.deepStrictEqual(t.mine.map((i) => i.id), ['today', 'undated']);
  assert.ok(m.isOverdue(items[0], now) && !m.isOverdue(items[2], now));
  assert.strictEqual(m.msToDate(m.dateToMs('2026-03-08')), '2026-03-08', 'round-trips across a DST change');
  assert.strictEqual(m.dateToMs(''), null);
  assert.strictEqual(m.dateToMs('2026-3-8'), null);
  const g = m.monthGrid(2026, 11, items);
  assert.ok(g.length >= 5 && g.length <= 6);
  assert.strictEqual(new Date(g[0][0].ms).getDay(), 1, 'weeks start on Monday');
  const cell = g.flat().find((c) => c.inMonth && new Date(c.ms).getDate() === 14);
  assert.deepStrictEqual(cell.items.map((i) => i.id), ['today']);
  assert.strictEqual(g.flat().filter((c) => c.inMonth).length, 31);
  assert.strictEqual(m.checklistText([{ done: true }, { done: false }]), '1/2');
  assert.strictEqual(m.checklistText([]), '');
  assert.strictEqual(m.activityText({ action: 'content.item_moved', display_name: 'Ed', new_value: { title: 'Q&A', stage: 'review' } }), 'Ed moved “Q&A” to In review');
});

test('goals: status against even pace, money in dollars on screen', async () => {
  const m = await load();
  assert.deepStrictEqual(m.GOAL_METRICS, require('../lib/workspaceGoals').METRICS, 'metrics match the server');
  assert.strictEqual(m.goalStatus(5, 0, 0.5), null);
  assert.deepStrictEqual(m.goalStatus(10, 8, 0.3), { pct: 100, state: 'done', text: 'Reached' });
  assert.strictEqual(m.goalStatus(4, 8, 0.5).state, 'on_track');
  assert.strictEqual(m.goalStatus(0, 8, 0.03).state, 'on_track', 'day one is not behind');
  const b = m.goalStatus(2, 8, 0.5);
  assert.deepStrictEqual([b.state, b.pct, b.left], ['behind', 25, 6]);
  assert.strictEqual(m.goalStatus(2, 8, 1).state, 'missed');
  assert.deepStrictEqual(m.goalsFromForm({ broadcasts: '8', earningsCents: '12.5', follows: '' }), { broadcasts: 8, earningsCents: 1250, follows: null });
  assert.strictEqual(m.fmtGoal('earningsCents', 50000), '$500');
  assert.strictEqual(m.activityText({ action: 'workspace.goals_updated', display_name: 'Ed' }), 'Ed updated the monthly goals');
});
