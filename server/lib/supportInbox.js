'use strict';
// Support inbox: a signed-in person writes to the team and reads replies in
// the app. Only their user id and display name are kept with a message,
// never an email address. Site operators read and answer in Admin.

var TOPICS = {
  account: 'Account or sign-in',
  payments: 'Payments or refunds',
  streaming: 'Going live or streaming',
  bug: 'Something is broken',
  privacy: 'Privacy or my data',
  other: 'Something else',
};
var SUBJECT_MAX = 120, BODY_MAX = 2000, OPEN_MAX = 5, PER_DAY = 10;

function clean(s, max) {
  return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
}

function init(db, opts) {
  var now = (opts && opts.now) || function () { return Date.now(); };
  db.exec(
    'CREATE TABLE IF NOT EXISTS support_tickets (' +
    '  id          INTEGER PRIMARY KEY AUTOINCREMENT,' +
    '  user_id     TEXT NOT NULL,' +
    '  user_name   TEXT,' +
    '  topic       TEXT NOT NULL,' +
    '  subject     TEXT NOT NULL,' +
    "  status      TEXT NOT NULL DEFAULT 'open'," + // open | answered | closed
    '  created_at  INTEGER NOT NULL,' +
    '  updated_at  INTEGER NOT NULL,' +
    '  unread_user INTEGER NOT NULL DEFAULT 0' +
    ');' +
    'CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON support_tickets(user_id, updated_at);' +
    'CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON support_tickets(status, updated_at);' +
    'CREATE TABLE IF NOT EXISTS support_messages (' +
    '  id         INTEGER PRIMARY KEY AUTOINCREMENT,' +
    '  ticket_id  INTEGER NOT NULL,' +
    "  author     TEXT NOT NULL," + // user | team
    '  body       TEXT NOT NULL,' +
    '  created_at INTEGER NOT NULL' +
    ');' +
    'CREATE INDEX IF NOT EXISTS idx_support_messages_ticket ON support_messages(ticket_id, id);'
  );
  // unread_team: the person wrote something the team hasn't opened yet (Admin inbox badge).
  if (!db.prepare('PRAGMA table_info(support_tickets)').all().some(function (c) { return c.name === 'unread_team'; })) {
    db.exec('ALTER TABLE support_tickets ADD COLUMN unread_team INTEGER NOT NULL DEFAULT 1');
    // Existing tickets: new for the team only if the person wrote last and it isn't closed.
    db.exec("UPDATE support_tickets SET unread_team = CASE WHEN status != 'closed' AND (SELECT author FROM support_messages m WHERE m.ticket_id = support_tickets.id ORDER BY m.id DESC LIMIT 1) = 'user' THEN 1 ELSE 0 END");
  }
  // team_name: which team member wrote a team reply (shown to admins only).
  if (!db.prepare('PRAGMA table_info(support_messages)').all().some(function (c) { return c.name === 'team_name'; })) {
    db.exec('ALTER TABLE support_messages ADD COLUMN team_name TEXT');
  }
  var q = {
    open: db.prepare("SELECT COUNT(*) AS n FROM support_tickets WHERE user_id = ? AND status != 'closed'"),
    today: db.prepare("SELECT COUNT(*) AS n FROM support_messages m JOIN support_tickets t ON t.id = m.ticket_id WHERE t.user_id = ? AND m.author = 'user' AND m.created_at > ?"),
    insT: db.prepare('INSERT INTO support_tickets (user_id, user_name, topic, subject, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?)'),
    insM: db.prepare('INSERT INTO support_messages (ticket_id, author, body, created_at) VALUES (?,?,?,?)'),
    insTeam: db.prepare("INSERT INTO support_messages (ticket_id, author, body, created_at, team_name) VALUES (?,'team',?,?,?)"),
    msgsTeam: db.prepare('SELECT author, body, created_at, team_name FROM support_messages WHERE ticket_id = ? ORDER BY id ASC'),
    get: db.prepare('SELECT * FROM support_tickets WHERE id = ?'),
    msgs: db.prepare('SELECT author, body, created_at FROM support_messages WHERE ticket_id = ? ORDER BY id ASC'),
    mine: db.prepare('SELECT id, topic, subject, status, created_at, updated_at, unread_user FROM support_tickets WHERE user_id = ? ORDER BY updated_at DESC LIMIT 50'),
    all: db.prepare('SELECT id, user_name, topic, subject, status, created_at, updated_at, unread_team FROM support_tickets WHERE status = ? ORDER BY updated_at ASC LIMIT ?'),
    last: db.prepare('SELECT author, body, created_at FROM support_messages WHERE ticket_id = ? ORDER BY id DESC LIMIT 1'),
    teamSeen: db.prepare('UPDATE support_tickets SET unread_team = 0 WHERE id = ?'),
    teamNew: db.prepare('UPDATE support_tickets SET unread_team = 1 WHERE id = ?'),
    unreadTeam: db.prepare("SELECT COUNT(*) AS n FROM support_tickets WHERE unread_team = 1 AND status != 'closed'"),
    counts: db.prepare('SELECT status, COUNT(*) AS n FROM support_tickets GROUP BY status'),
    touch: db.prepare('UPDATE support_tickets SET status = ?, updated_at = ?, unread_user = ? WHERE id = ?'),
    seen: db.prepare('UPDATE support_tickets SET unread_user = 0 WHERE id = ? AND user_id = ?'),
  };
  var DAY = 86400000;

  function limited(userId) { return q.today.get(userId, now() - DAY).n >= PER_DAY; }

  function create(user, input) {
    var b = input || {};
    var topic = TOPICS[b.topic] ? b.topic : 'other';
    var subject = clean(b.subject, SUBJECT_MAX), body = clean(b.body, BODY_MAX);
    if (!user || !user.id) return { ok: false, reason: 'sign_in' };
    if (subject.length < 3) return { ok: false, reason: 'subject' };
    if (body.length < 10) return { ok: false, reason: 'body' };
    if (q.open.get(String(user.id)).n >= OPEN_MAX) return { ok: false, reason: 'too_many_open' };
    if (limited(String(user.id))) return { ok: false, reason: 'rate_limited' };
    var t = now();
    var id = Number(q.insT.run(String(user.id), clean(user.name, 40) || null, topic, subject, 'open', t, t).lastInsertRowid);
    q.insM.run(id, 'user', body, t);
    return { ok: true, id: id, topicLabel: TOPICS[topic] };
  }

  function view(ticket) {
    return { id: ticket.id, topic: ticket.topic, topicLabel: TOPICS[ticket.topic] || ticket.topic, subject: ticket.subject, status: ticket.status,
      createdAt: ticket.created_at, updatedAt: ticket.updated_at, messages: q.msgs.all(ticket.id) };
  }

  function mine(userId) {
    return q.mine.all(String(userId)).map(function (t) { return Object.assign({}, t, { topicLabel: TOPICS[t.topic] || t.topic, unread: !!t.unread_user, unread_user: undefined }); });
  }

  function readMine(userId, id) {
    var t = q.get.get(Number(id));
    if (!t || t.user_id !== String(userId)) return null; // someone else's: same as missing
    q.seen.run(t.id, String(userId));
    return view(t);
  }

  function replyAsUser(userId, id, body) {
    var t = q.get.get(Number(id));
    if (!t || t.user_id !== String(userId)) return { ok: false, reason: 'not_found' };
    var text = clean(body, BODY_MAX);
    if (text.length < 2) return { ok: false, reason: 'body' };
    if (limited(String(userId))) return { ok: false, reason: 'rate_limited' };
    var n = now();
    q.insM.run(t.id, 'user', text, n);
    q.touch.run('open', n, 0, t.id); // a reply reopens a closed ticket
    q.teamNew.run(t.id);
    return { ok: true };
  }

  function list(status, limit) {
    var st = ['open', 'answered', 'closed'].indexOf(status) >= 0 ? status : 'open';
    return q.all.all(st, Math.max(1, Math.min(200, Number(limit) || 50))).map(function (t) {
      var l = q.last.get(t.id);
      return Object.assign({}, t, { topicLabel: TOPICS[t.topic] || t.topic, unread: !!t.unread_team, unread_team: undefined,
        last: l ? { author: l.author, body: l.body.length > 160 ? l.body.slice(0, 157) + '…' : l.body, at: l.created_at } : null });
    });
  }

  // Admin view of a thread: also says which team member wrote each team reply.
  function readAny(id) {
    var t = q.get.get(Number(id));
    if (!t) return null;
    q.teamSeen.run(t.id);
    var msgs = q.msgsTeam.all(t.id).map(function (m) { return { author: m.author, body: m.body, created_at: m.created_at, by: m.author === 'team' ? (m.team_name || null) : null }; });
    return Object.assign(view(t), { userName: t.user_name || null, messages: msgs });
  }
  function unreadForTeam() { return q.unreadTeam.get().n; }

  function replyAsTeam(id, body, close, byName) {
    var t = q.get.get(Number(id));
    if (!t) return { ok: false, reason: 'not_found' };
    var text = clean(body, BODY_MAX), n = now();
    if (text.length >= 2) q.insTeam.run(t.id, text, n, byName ? clean(byName, 40) : null);
    else if (!close) return { ok: false, reason: 'body' };
    q.touch.run(close ? 'closed' : 'answered', n, text.length >= 2 ? 1 : t.unread_user, t.id);
    q.teamSeen.run(t.id);
    return { ok: true };
  }

  function counts() {
    var out = { open: 0, answered: 0, closed: 0 };
    q.counts.all().forEach(function (r) { out[r.status] = r.n; });
    return out;
  }

  // Account deletion: their messages and the team's replies go.
  var qDelM = db.prepare('DELETE FROM support_messages WHERE ticket_id IN (SELECT id FROM support_tickets WHERE user_id = ?)');
  var qDelT = db.prepare('DELETE FROM support_tickets WHERE user_id = ?');
  function purgeUser(userId) { qDelM.run(String(userId)); return qDelT.run(String(userId)).changes; }

  return { purgeUser: purgeUser, create: create, mine: mine, readMine: readMine, replyAsUser: replyAsUser, list: list, readAny: readAny, replyAsTeam: replyAsTeam, counts: counts, unreadForTeam: unreadForTeam };
}

// Alert text for a new message, or null while throttled (one per 10 minutes;
// the next one counts the ones held back). Topic only: never who or what.
var ALERT_GAP = 600000;
function alertFor(state, topicLabel, nowMs) {
  if (nowMs - state.at < ALERT_GAP) { state.held++; return null; }
  var more = state.held; state.held = 0; state.at = nowMs;
  return '📮 New support message' + (topicLabel ? ' (' + topicLabel + ')' : '') + (more ? ', plus ' + more + ' more since the last alert' : '') + '. Open Admin → Support inbox on SeeWhy LIVE.';
}

module.exports = { alertFor: alertFor, init: init, TOPICS: TOPICS, SUBJECT_MAX: SUBJECT_MAX, BODY_MAX: BODY_MAX, OPEN_MAX: OPEN_MAX };
