'use strict';

var Database = require('better-sqlite3');
var { v4: uuidv4 } = require('uuid');

var DB_PATH = process.env.DB_PATH || '/opt/seewhy/data/seewhy.db';

var db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');

db.exec(
  'CREATE TABLE IF NOT EXISTS creator_bans (' +
  '  id TEXT PRIMARY KEY,' +
  '  creator_id TEXT NOT NULL,' +
  '  banned_user_id TEXT NOT NULL,' +
  '  banned_username TEXT NOT NULL,' +
  '  reason TEXT,' +
  '  created_at INTEGER NOT NULL,' +
  '  UNIQUE(creator_id, banned_user_id)' +
  ');'
);

db.exec(
  'CREATE TABLE IF NOT EXISTS word_filters (' +
  '  id TEXT PRIMARY KEY,' +
  '  creator_id TEXT NOT NULL,' +
  '  word TEXT NOT NULL,' +
  '  created_at INTEGER NOT NULL,' +
  '  UNIQUE(creator_id, word)' +
  ');'
);

db.exec(
  'CREATE TABLE IF NOT EXISTS subscriber_only_rooms (' +
  '  room_id TEXT PRIMARY KEY,' +
  '  creator_id TEXT NOT NULL,' +
  '  enabled INTEGER NOT NULL DEFAULT 0,' +
  '  created_at INTEGER NOT NULL' +
  ');'
);

db.exec(
  'CREATE TABLE IF NOT EXISTS subscriptions (' +
  '  id TEXT PRIMARY KEY,' +
  '  subscriber_id TEXT NOT NULL,' +
  '  creator_id TEXT NOT NULL,' +
  '  tier TEXT NOT NULL CHECK(tier IN (\'fan\',\'supporter\',\'ride_or_die\')),' +
  '  amount_cents INTEGER NOT NULL,' +
  '  status TEXT NOT NULL DEFAULT \'active\',' +
  '  stripe_subscription_id TEXT UNIQUE,' +
  '  current_period_end INTEGER,' +
  '  created_at INTEGER NOT NULL,' +
  '  updated_at INTEGER NOT NULL' +
  ');'
);

// A fan who cancels keeps their subscription until the paid period ends.
try { db.exec('ALTER TABLE subscriptions ADD COLUMN cancel_at_period_end INTEGER NOT NULL DEFAULT 0'); } catch (e) { /* already there */ }

db.exec(
  'CREATE TABLE IF NOT EXISTS shadow_bans (' +
  '  user_id TEXT NOT NULL,' +
  '  tenant_id TEXT NOT NULL DEFAULT \'\',' +
  '  reason TEXT,' +
  '  banned_by TEXT,' +
  '  created_at INTEGER NOT NULL,' +
  '  PRIMARY KEY (user_id, tenant_id)' +
  ');'
);

// Migrate existing rows: add tenant_id column if missing (idempotent)
try {
  db.exec('ALTER TABLE shadow_bans ADD COLUMN tenant_id TEXT NOT NULL DEFAULT \'\'');
  // After adding column the PK is still user_id; recreate with composite PK requires
  // a full table rebuild — instead we rely on the unique index below.
} catch (e) { /* column already exists */ }
try {
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS shadow_bans_user_tenant ON shadow_bans (user_id, tenant_id)');
} catch (e) { /* already exists */ }

var stmtInsertBan = db.prepare(
  'INSERT OR REPLACE INTO creator_bans (id, creator_id, banned_user_id, banned_username, reason, created_at)' +
  ' VALUES (?, ?, ?, ?, ?, ?)'
);

var stmtDeleteBan = db.prepare(
  'DELETE FROM creator_bans WHERE creator_id = ? AND banned_user_id = ?'
);

var stmtIsBanned = db.prepare(
  'SELECT 1 FROM creator_bans WHERE creator_id = ? AND banned_user_id = ? LIMIT 1'
);

var stmtGetBanned = db.prepare(
  'SELECT * FROM creator_bans WHERE creator_id = ? ORDER BY created_at DESC'
);

var stmtInsertWord = db.prepare(
  'INSERT OR REPLACE INTO word_filters (id, creator_id, word, created_at) VALUES (?, ?, ?, ?)'
);

var stmtDeleteWord = db.prepare(
  'DELETE FROM word_filters WHERE creator_id = ? AND word = ?'
);

var stmtDeleteWordById = db.prepare(
  'DELETE FROM word_filters WHERE creator_id = ? AND id = ?'
);

var stmtGetWords = db.prepare(
  'SELECT id, word FROM word_filters WHERE creator_id = ?'
);

var stmtUpsertRoom = db.prepare(
  'INSERT INTO subscriber_only_rooms (room_id, creator_id, enabled, created_at)' +
  ' VALUES (?, ?, ?, ?)' +
  ' ON CONFLICT(room_id) DO UPDATE SET enabled = excluded.enabled'
);

var stmtIsSubscriberOnly = db.prepare(
  'SELECT enabled FROM subscriber_only_rooms WHERE room_id = ? LIMIT 1'
);

var stmtIsSubscribed = db.prepare(
  'SELECT 1 FROM subscriptions WHERE subscriber_id = ? AND creator_id = ? AND status = \'active\' LIMIT 1'
);

var stmtInsertShadowBan = db.prepare(
  'INSERT INTO shadow_bans (user_id, tenant_id, reason, banned_by, created_at) VALUES (?, ?, ?, ?, ?)' +
  ' ON CONFLICT(user_id, tenant_id) DO UPDATE SET reason = excluded.reason, banned_by = excluded.banned_by, created_at = excluded.created_at'
);

var stmtIsShadowBanned = db.prepare(
  'SELECT 1 FROM shadow_bans WHERE user_id = ? AND tenant_id = ? LIMIT 1'
);

var stmtGetShadowBans = db.prepare(
  'SELECT * FROM shadow_bans WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 500'
);

var stmtInsertSubscription = db.prepare(
  'INSERT INTO subscriptions (id, subscriber_id, creator_id, tier, amount_cents, status, stripe_subscription_id, current_period_end, created_at, updated_at)' +
  ' VALUES (?, ?, ?, ?, ?, \'active\', ?, NULL, ?, ?)'
);

var stmtGetSubscribers = db.prepare(
  'SELECT * FROM subscriptions WHERE creator_id = ? AND status = \'active\' ORDER BY created_at DESC'
);

function banUser(creatorId, bannedUserId, bannedUsername, reason) {
  var id = uuidv4();
  var now = Date.now();
  stmtInsertBan.run(id, creatorId, bannedUserId, bannedUsername, reason || null, now);
  return { id: id, creatorId: creatorId, bannedUserId: bannedUserId };
}

function unbanUser(creatorId, bannedUserId) {
  stmtDeleteBan.run(creatorId, bannedUserId);
}

function isUserBanned(creatorId, userId) {
  var row = stmtIsBanned.get(creatorId, userId);
  return !!row;
}

function getBannedUsers(creatorId) {
  return stmtGetBanned.all(creatorId);
}

function addWordFilter(creatorId, word) {
  var normalised = String(word || '').trim().toLowerCase();
  if (!normalised || normalised.length > 100) {
    throw new Error('addWordFilter: word must be 1–100 characters');
  }
  var id = uuidv4();
  var now = Date.now();
  stmtInsertWord.run(id, creatorId, normalised, now);
  return { id: id, word: normalised };
}

function removeWordFilter(creatorId, word) {
  stmtDeleteWord.run(creatorId, word.toLowerCase());
}

function removeWordFilterById(creatorId, id) {
  stmtDeleteWordById.run(creatorId, id);
}

function getWordFilters(creatorId) {
  return stmtGetWords.all(creatorId);
}

function containsBannedWord(creatorId, messageText) {
  var words = stmtGetWords.all(creatorId);
  var lower = messageText.toLowerCase();
  for (var i = 0; i < words.length; i++) {
    if (lower.indexOf(words[i].word) !== -1) {
      return { blocked: true, matchedWord: words[i].word };
    }
  }
  return { blocked: false, matchedWord: null };
}

function setSubscriberOnly(roomId, creatorId, enabled) {
  var now = Date.now();
  stmtUpsertRoom.run(roomId, creatorId, enabled ? 1 : 0, now);
}

function isSubscriberOnly(roomId) {
  var row = stmtIsSubscriberOnly.get(roomId);
  if (!row) return false;
  return row.enabled === 1;
}

function isSubscribed(subscriberId, creatorId) {
  var row = stmtIsSubscribed.get(subscriberId, creatorId);
  return !!row;
}

function shadowBanUser(userId, tenantId, reason, bannedBy) {
  var now = Date.now();
  stmtInsertShadowBan.run(userId, tenantId || '', reason || null, bannedBy || null, now);
}

function isShadowBanned(userId, tenantId) {
  var row = stmtIsShadowBanned.get(userId, tenantId || '');
  return !!row;
}

function getShadowBans(tenantId) {
  return stmtGetShadowBans.all(tenantId || '');
}

function addSubscription(id, subscriberId, creatorId, tier, amountCents, stripeSubId) {
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    throw new Error('addSubscription: invalid amountCents ' + amountCents);
  }
  var now = Date.now();
  stmtInsertSubscription.run(id, subscriberId, creatorId, tier, amountCents, stripeSubId || null, now, now);
}

function getSubscribers(creatorId) {
  return stmtGetSubscribers.all(creatorId);
}

// A creator subscription follows its Stripe subscription. Access stays while
// it is active, trialing or past_due (Stripe is still retrying the card);
// it ends when cancelled, unpaid, expired or paused. 'incomplete' (checkout
// not finished) changes nothing.
var stmtSetSubscriptionStatus = db.prepare(
  'UPDATE subscriptions SET status = ?, current_period_end = COALESCE(?, current_period_end), ' +
  'cancel_at_period_end = COALESCE(?, cancel_at_period_end), updated_at = ? WHERE stripe_subscription_id = ?'
);

function subscriptionStatusFor(stripeStatus, deleted) {
  if (deleted) return 'cancelled';
  switch (String(stripeStatus || '')) {
    case 'active': case 'trialing': case 'past_due': return 'active';
    case 'canceled': return 'cancelled';
    case 'unpaid': case 'incomplete_expired': case 'paused': return 'ended';
    default: return null; // incomplete / unknown: leave as is
  }
}

function syncStripeSubscription(sub, deleted) {
  if (!sub || !sub.id) return 0;
  var status = subscriptionStatusFor(sub.status, deleted);
  if (!status) return 0;
  var item = sub.items && sub.items.data && sub.items.data[0];
  var periodEnd = sub.current_period_end || (item && item.current_period_end) || null;
  var cape = typeof sub.cancel_at_period_end === 'boolean' ? (sub.cancel_at_period_end ? 1 : 0) : null;
  return stmtSetSubscriptionStatus.run(status, periodEnd ? periodEnd * 1000 : null, cape, Date.now(), String(sub.id)).changes;
}

module.exports = {
  banUser: banUser,
  unbanUser: unbanUser,
  isUserBanned: isUserBanned,
  getBannedUsers: getBannedUsers,
  addWordFilter: addWordFilter,
  removeWordFilter: removeWordFilter,
  removeWordFilterById: removeWordFilterById,
  getWordFilters: getWordFilters,
  containsBannedWord: containsBannedWord,
  setSubscriberOnly: setSubscriberOnly,
  isSubscriberOnly: isSubscriberOnly,
  isSubscribed: isSubscribed,
  shadowBanUser: shadowBanUser,
  isShadowBanned: isShadowBanned,
  getShadowBans: getShadowBans,
  addSubscription: addSubscription,
  getSubscribers: getSubscribers,
  syncStripeSubscription: syncStripeSubscription,
  subscriptionStatusFor: subscriptionStatusFor
};
