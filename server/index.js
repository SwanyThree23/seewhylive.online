'use strict';
require('dotenv').config({ path: require('path').join(__dirname, '.env'), override: true });
const battleRoutes = require('./routes/battles');
const rewardsRoutes = require('./routes/rewards');
const publicPreviewRoutes = require('./routes/publicPreview');
const guestRoutes = require('./routes/guests');
const inviteRoutes = require('./routes/invites');
const panelRoomRoutes = require('./routes/panelRooms');
const challengeRoutes = require('./routes/challenges');
const vodRoutes   = require('./routes/vod');
const mediaRoutes = require('./routes/media');
const soundsRoutes = require('./routes/sounds');
const directPayRoutes = require('./routes/directPay');
const leaderboardRoutes = require('./routes/leaderboard');
const loginRoutes = require('./routes/login');
const musicVideoRoutes = require('./routes/musicVideo');
const { registerBattleHandlers } = require('./socket/battleHandlers');
const { registerPanelHandlers } = require('./socket/panelHandlers');
const requireAuth = require('./middleware/auth');
var _isAccount = requireAuth.isAccount; // creator actions on their own things (account roles are viewer/standard)
const loyaltyService = require('./services/loyaltyService');
const resolveTenant = require('./middleware/resolveTenant');
const resolveTenantForSocket = resolveTenant.forSocket;
const tenantSignupRoutes = require('./routes/tenantSignup');
const tenantRoutes = require('./routes/tenants');
const agencyRoutes = require('./routes/agency');
const sponsorKitRoutes = require('./routes/sponsorKit');
const newsletterRoutes = require('./routes/newsletters');
const rtmpDestinationsRoutes = require('./routes/rtmpDestinations');
const contentLibraryRoutes = require('./routes/contentLibrary');

/**
 * index.js - SeeWhy LIVE v33.0 main server entry point
 * Express + Socket.io + mediasoup SFU + Stripe + SwanyBot
 */

var express       = require('express');
var { createServer } = require('http');
var { Server }    = require('socket.io');
var helmet        = require('helmet');
var cors          = require('cors');
var { rateLimit } = require('express-rate-limit');
var jwt           = require('jsonwebtoken');
var { v4: uuidv4 } = require('uuid');
var crypto        = require('crypto');
var fs            = require('fs');
var path          = require('path');
var Database      = require('better-sqlite3');
var winston       = require('winston');
require('winston-daily-rotate-file');
var os = require('os');

// ─── Logger (must be before any module that calls logger.warn/error at load time) ───
var logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console({ format: winston.format.simple() }),
    new winston.transports.DailyRotateFile({
      dirname:       '/var/log/seewhy',
      filename:      'seewhy-%DATE%.log',
      datePattern:   'YYYY-MM-DD',
      maxFiles:      '14d',
      maxSize:       '100m',
      zippedArchive: true
    })
  ]
});

var webpush = null;
try {
  webpush = require('web-push');
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    webpush.setVapidDetails('mailto:admin@seewhylive.online', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  } else {
    webpush = null;
  }
} catch(wpErr) {
  logger.warn('[push] web-push not loaded: ' + wpErr.message);
}

// Before anything can start FFmpeg: kill children a crashed run left behind,
// and make sure ours die with this process.
var childReaper  = require('./lib/childReaper');
childReaper.install(logger);

var pgDb         = require('./db');
var fanNudge     = require('./lib/fanNudge');
var fanNudgeLimiter = fanNudge.createLimiter();
var mediasoup    = require('./mediasoup');
var rtmp         = require('./rtmp');
var bridge       = require('./mediasoup-rtmp-bridge');
var vault        = require('./vault');
var stripeModule = require('./stripe');
var merchCart    = require('./lib/merchCart');
var SwanyBot     = require('./swanybot');
var moderation   = null;
try { moderation = require('./moderation'); } catch (e) { logger.warn('[index] moderation module unavailable: ' + e.message); }
var ttsRouter    = require('./tts');
var translation  = require('./translation');
var aura         = require('./aura');
var whisper      = require('./whisper');
var analytics    = require('./analytics');

// ─── Revenue split constants (immutable) ─────────────────────────────────
var CREATOR_SPLIT = 0.90;

// ─── Database ─────────────────────────────────────────────────────────────
var DB_PATH = process.env.DB_PATH || '/opt/seewhy/data/seewhy.db';
var db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('wal_autocheckpoint = 200');
db.pragma('foreign_keys = ON');

// Key activity (Admin -> Server keys): one row per call to OpenRouter, OpenAI,
// ElevenLabs or Resend. Result and timing only, never keys or content.
var keyActivity = require('./lib/keyActivity').create({ db: db });
keyActivity.install({ global: globalThis, https: require('https') });

db.exec(`
  CREATE TABLE IF NOT EXISTS rooms (
    room_id     TEXT    PRIMARY KEY,
    host_id     TEXT    NOT NULL,
    created_at  INTEGER,
    ended_at    INTEGER
  );

  CREATE TABLE IF NOT EXISTS stream_keys (
    guest_id      TEXT    NOT NULL,
    dest_id       TEXT    NOT NULL,
    encrypted_key TEXT    NOT NULL,
    created_at    INTEGER NOT NULL,
    PRIMARY KEY (guest_id, dest_id)
  );

  CREATE TABLE IF NOT EXISTS ppv_unlocks (
    id                TEXT    PRIMARY KEY,
    room_id           TEXT    NOT NULL,
    viewer_id         TEXT    NOT NULL,
    payment_intent_id TEXT    NOT NULL UNIQUE,
    amount_cents      INTEGER NOT NULL,
    creator_cents     INTEGER NOT NULL,
    platform_cents    INTEGER NOT NULL,
    status            TEXT    NOT NULL DEFAULT 'pending',
    created_at        INTEGER NOT NULL,
    completed_at      INTEGER
  );

  CREATE TABLE IF NOT EXISTS chat_history (
    id          TEXT    PRIMARY KEY,
    room_id     TEXT    NOT NULL,
    user_id     TEXT    NOT NULL,
    username    TEXT    NOT NULL,
    message     TEXT    NOT NULL,
    translated  TEXT,
    lang        TEXT,
    ts          INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS gifts (
    id              TEXT    PRIMARY KEY,
    room_id         TEXT    NOT NULL,
    from_user       TEXT    NOT NULL,
    emoji           TEXT,
    name            TEXT,
    value_cents     INTEGER NOT NULL,
    creator_cents   INTEGER NOT NULL,
    platform_cents  INTEGER NOT NULL,
    ts              INTEGER NOT NULL,
    to_guest_id     TEXT
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id            TEXT    PRIMARY KEY,
    user_id       TEXT,
    action        TEXT    NOT NULL,
    resource_type TEXT,
    resource_id   TEXT,
    metadata      TEXT,
    ip_address    TEXT,
    created_at    INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_profiles (
    user_id              TEXT    PRIMARY KEY,
    username             TEXT    UNIQUE,
    display_name         TEXT,
    bio                  TEXT,
    avatar_emoji         TEXT    DEFAULT '🎭',
    tier                 TEXT    DEFAULT 'free',
    stripe_account_id    TEXT,
    follower_count       INTEGER DEFAULT 0,
    total_earnings_cents INTEGER DEFAULT 0,
    created_at           INTEGER NOT NULL,
    updated_at           INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS creator_tiers (
    id          TEXT    PRIMARY KEY,
    creator_id  TEXT    NOT NULL,
    tier_name   TEXT    NOT NULL CHECK(tier_name IN ('fan','supporter','ride_or_die')),
    amount_cents INTEGER NOT NULL,
    description TEXT,
    perks       TEXT,
    is_active   INTEGER NOT NULL DEFAULT 1,
    created_at  INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS gift_types (
    id          TEXT    PRIMARY KEY,
    name        TEXT    NOT NULL,
    icon        TEXT    NOT NULL,
    amount_cents INTEGER NOT NULL,
    aura_message TEXT,
    sort_order  INTEGER DEFAULT 0,
    is_active   INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS clip_markers (
    id         TEXT    PRIMARY KEY,
    room_id    TEXT    NOT NULL,
    ts         INTEGER NOT NULL,
    label      TEXT,
    marked_by  TEXT
  );

  CREATE TABLE IF NOT EXISTS super_chats (
    id              TEXT    PRIMARY KEY,
    room_id         TEXT    NOT NULL,
    user_id         TEXT    NOT NULL,
    username        TEXT    NOT NULL,
    message         TEXT    NOT NULL,
    amount_cents    INTEGER NOT NULL,
    creator_cents   INTEGER NOT NULL,
    platform_cents  INTEGER NOT NULL,
    tier_color      TEXT    NOT NULL DEFAULT '#C9A84C',
    ts              INTEGER NOT NULL
  );
`);
db.prepare('CREATE INDEX IF NOT EXISTS idx_rooms_host ON rooms(host_id)').run();
db.prepare('CREATE INDEX IF NOT EXISTS idx_chat_history_room ON chat_history(room_id)').run();
db.exec(`CREATE TABLE IF NOT EXISTS room_settings (
  room_id               TEXT    PRIMARY KEY,
  host_id               TEXT    NOT NULL,
  chat_permission       TEXT    NOT NULL DEFAULT 'everyone',
  raise_hand_permission TEXT    NOT NULL DEFAULT 'everyone',
  screen_share_permission TEXT  NOT NULL DEFAULT 'everyone',
  studio_mode           INTEGER NOT NULL DEFAULT 0,
  vs_callouts           INTEGER NOT NULL DEFAULT 1,
  show_level_ups        INTEGER NOT NULL DEFAULT 1,
  replay_enabled        INTEGER NOT NULL DEFAULT 0,
  updated_at            INTEGER NOT NULL
)`);
db.prepare('CREATE INDEX IF NOT EXISTS idx_room_settings_host ON room_settings(host_id)').run();
// Add backdrop_theme column if it doesn't exist yet (safe on existing DB)
try { db.exec("ALTER TABLE room_settings ADD COLUMN backdrop_theme TEXT NOT NULL DEFAULT 'default'"); } catch (_) {}
db.prepare('CREATE INDEX IF NOT EXISTS idx_gifts_room ON gifts(room_id)').run();
db.prepare('CREATE INDEX IF NOT EXISTS idx_clip_markers_room ON clip_markers(room_id)').run();
db.prepare('CREATE INDEX IF NOT EXISTS idx_super_chats_room ON super_chats(room_id)').run();

db.exec(`CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  endpoint TEXT UNIQUE NOT NULL,
  username TEXT,
  p256dh TEXT,
  auth TEXT,
  user_id TEXT,
  device_name TEXT,
  device_id TEXT,
  created_at INTEGER DEFAULT (strftime('%s','now'))
)`);
try { db.exec('ALTER TABLE push_subscriptions ADD COLUMN user_id TEXT'); } catch(_) {}
try { db.exec('ALTER TABLE push_subscriptions ADD COLUMN device_name TEXT'); } catch(_) {}
try { db.exec('ALTER TABLE push_subscriptions ADD COLUMN device_id TEXT'); } catch(_) {}
db.prepare('CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions(user_id)').run();
db.prepare('CREATE INDEX IF NOT EXISTS idx_push_subs_device ON push_subscriptions(device_id)').run();

// Initialise vault with same db (vault.initDb() will open its own handle to the same file)
vault.initDb();

// Ensure clips output directory exists (needed by FFmpeg clip-render handler)
var _CLIP_DIR = process.env.CLIP_DIR || '/opt/seewhy/clips';
try { require('fs').mkdirSync(_CLIP_DIR, { recursive: true }); } catch (_) {}
// Who rendered each clip: GET /api/clips/download/:clipId serves it to them or the room's host.
db.exec('CREATE TABLE IF NOT EXISTS clip_renders (clip_id TEXT PRIMARY KEY, room_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at INTEGER NOT NULL)');

// Add to_guest_id to gifts for existing DBs created before this column existed
try { db.exec('ALTER TABLE gifts ADD COLUMN to_guest_id TEXT'); } catch(_) {}
// Add play_type to gift_types for power play identification
try { db.exec('ALTER TABLE gift_types ADD COLUMN play_type TEXT'); } catch(_) {}

// Power pass table
db.exec(`CREATE TABLE IF NOT EXISTS power_passes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL DEFAULT 'purchase',
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
)`);
db.prepare('CREATE INDEX IF NOT EXISTS idx_power_passes_user ON power_passes(user_id)').run();

// FUEL currency tables
db.exec(`CREATE TABLE IF NOT EXISTS fuel_balances (
  user_id    TEXT    PRIMARY KEY,
  balance    INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
)`);
db.exec(`CREATE TABLE IF NOT EXISTS fuel_transactions (
  id         TEXT    PRIMARY KEY,
  user_id    TEXT    NOT NULL,
  amount     INTEGER NOT NULL,
  type       TEXT    NOT NULL,
  ref_id     TEXT,
  created_at INTEGER NOT NULL
)`);
db.prepare('CREATE INDEX IF NOT EXISTS idx_fuel_tx_user ON fuel_transactions(user_id)').run();
db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_fuel_tx_ref ON fuel_transactions(type, ref_id) WHERE ref_id IS NOT NULL').run();
try { db.exec('ALTER TABLE fuel_balances ADD COLUMN last_daily_bonus INTEGER NOT NULL DEFAULT 0'); } catch(_) {}

// Referral program tables
db.exec(`CREATE TABLE IF NOT EXISTS referrals (
  id           TEXT PRIMARY KEY,
  referrer_id  TEXT NOT NULL,
  referred_id  TEXT,
  code         TEXT NOT NULL UNIQUE,
  status       TEXT NOT NULL DEFAULT 'pending',
  lives_count  INTEGER NOT NULL DEFAULT 0,
  unlocked_at  INTEGER,
  expires_at   INTEGER,
  created_at   INTEGER NOT NULL
)`);
db.prepare('CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals(referrer_id)').run();
db.exec(`CREATE TABLE IF NOT EXISTS referral_earnings (
  id            TEXT PRIMARY KEY,
  referral_id   TEXT NOT NULL,
  referrer_id   TEXT NOT NULL,
  referred_id   TEXT NOT NULL,
  source_cents  INTEGER NOT NULL,
  bonus_cents   INTEGER NOT NULL,
  source_type   TEXT NOT NULL,
  created_at    INTEGER NOT NULL
)`);
db.prepare('CREATE INDEX IF NOT EXISTS idx_ref_earnings_referrer ON referral_earnings(referrer_id)').run();
// Universal blocks table
db.exec(`CREATE TABLE IF NOT EXISTS user_blocks (
  blocker_id  TEXT NOT NULL,
  blocked_id  TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id)
)`);
db.prepare('CREATE INDEX IF NOT EXISTS idx_user_blocks_blocker ON user_blocks(blocker_id)').run();

db.exec(`CREATE TABLE IF NOT EXISTS stream_reactions (
  id          TEXT PRIMARY KEY,
  room_id     TEXT NOT NULL,
  host_id     TEXT NOT NULL,
  emoji       TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  ts          INTEGER NOT NULL
)`);
try { db.exec('CREATE INDEX IF NOT EXISTS idx_sr_host ON stream_reactions(host_id, ts)'); } catch(_) {}

// Micro Drama series & episodes tables
db.exec(`CREATE TABLE IF NOT EXISTS ep_series (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL,
  title       TEXT NOT NULL DEFAULT 'Untitled Series',
  emoji       TEXT NOT NULL DEFAULT '🎬',
  genre       TEXT NOT NULL DEFAULT 'Drama',
  color       TEXT NOT NULL DEFAULT '#7B2D8B',
  description TEXT NOT NULL DEFAULT '',
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
)`);
db.prepare('CREATE INDEX IF NOT EXISTS idx_ep_series_user ON ep_series(user_id)').run();
db.exec(`CREATE TABLE IF NOT EXISTS ep_episodes (
  id               TEXT PRIMARY KEY,
  series_id        TEXT NOT NULL,
  user_id          TEXT NOT NULL,
  season           INTEGER NOT NULL DEFAULT 1,
  ep_number        INTEGER NOT NULL DEFAULT 1,
  title            TEXT NOT NULL DEFAULT 'Untitled Episode',
  script           TEXT NOT NULL DEFAULT '',
  thumbnail_emoji  TEXT NOT NULL DEFAULT '🎬',
  duration_estimate TEXT NOT NULL DEFAULT '10 min',
  locked           INTEGER NOT NULL DEFAULT 0,
  status           TEXT NOT NULL DEFAULT 'draft',
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  FOREIGN KEY (series_id) REFERENCES ep_series(id)
)`);
db.prepare('CREATE INDEX IF NOT EXISTS idx_ep_episodes_series ON ep_episodes(series_id)').run();
db.prepare('CREATE INDEX IF NOT EXISTS idx_ep_episodes_user ON ep_episodes(user_id)').run();
// Twist polls: the episode's owner asks "what happens next?", signed-in viewers vote.
db.exec(`CREATE TABLE IF NOT EXISTS ep_twist_polls (
  episode_id TEXT PRIMARY KEY,
  owner_id   TEXT NOT NULL,
  question   TEXT NOT NULL DEFAULT '',
  options    TEXT NOT NULL DEFAULT '[]',
  winner_id  TEXT,
  open       INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
)`);
db.exec(`CREATE TABLE IF NOT EXISTS ep_twist_votes (
  episode_id TEXT NOT NULL,
  voter_id   TEXT NOT NULL,
  option_id  TEXT NOT NULL,
  at         INTEGER NOT NULL,
  PRIMARY KEY (episode_id, voter_id)
)`);

// State rankings table (National Domino Federation leaderboard)
db.exec(`CREATE TABLE IF NOT EXISTS state_rankings (
  state_abbr  TEXT PRIMARY KEY,
  state_name  TEXT NOT NULL,
  state_emoji TEXT NOT NULL DEFAULT '',
  region      TEXT NOT NULL DEFAULT 'West',
  rank_num    INTEGER NOT NULL DEFAULT 99,
  rank_prev   INTEGER NOT NULL DEFAULT 99,
  change_val  INTEGER NOT NULL DEFAULT 0,
  points      INTEGER NOT NULL DEFAULT 0,
  losses      INTEGER NOT NULL DEFAULT 0,
  streak      INTEGER NOT NULL DEFAULT 0,
  tiles_diff  INTEGER NOT NULL DEFAULT 0,
  updated_at  INTEGER NOT NULL DEFAULT 0
)`);
(function() {
  var cnt = db.prepare('SELECT COUNT(*) as c FROM state_rankings').get().c;
  if (cnt === 0) {
    var defaults = [
      { a:'WA', n:'Washington',     e:'🌲', r:'West',      rk:1, rp:1, ch:0,  p:240, l:0, s:8, t:42  },
      { a:'CA', n:'California',     e:'🐻', r:'West',      rk:2, rp:2, ch:0,  p:210, l:1, s:5, t:31  },
      { a:'TX', n:'Texas',          e:'⭐', r:'Southwest', rk:3, rp:4, ch:1,  p:180, l:2, s:3, t:18  },
      { a:'GA', n:'Georgia',        e:'🍑', r:'Southeast', rk:4, rp:3, ch:-1, p:178, l:2, s:2, t:16  },
      { a:'NY', n:'New York',       e:'🗽', r:'Northeast', rk:5, rp:6, ch:1,  p:150, l:3, s:1, t:8   },
      { a:'FL', n:'Florida',        e:'🌴', r:'Southeast', rk:6, rp:5, ch:-1, p:148, l:3, s:0, t:5   },
      { a:'IL', n:'Illinois',       e:'🏙', r:'Midwest',   rk:7, rp:7, ch:0,  p:120, l:4, s:0, t:-8  },
      { a:'NC', n:'North Carolina', e:'🌸', r:'Southeast', rk:8, rp:8, ch:0,  p:118, l:4, s:0, t:-14 },
    ];
    var ins = db.prepare('INSERT INTO state_rankings (state_abbr,state_name,state_emoji,region,rank_num,rank_prev,change_val,points,losses,streak,tiles_diff,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
    var now = Math.floor(Date.now() / 1000);
    defaults.forEach(function(d) {
      ins.run(d.a, d.n, d.e, d.r, d.rk, d.rp, d.ch, d.p, d.l, d.s, d.t, now);
    });
  }
})();

try { db.exec('ALTER TABLE user_profiles ADD COLUMN referral_code TEXT'); } catch(_) {}
try { db.exec('ALTER TABLE user_profiles ADD COLUMN referred_by TEXT'); } catch(_) {}
try { db.exec('ALTER TABLE user_profiles ADD COLUMN pro_until INTEGER DEFAULT 0'); } catch(_) {}

// DM / Message Requests tables
db.exec(`CREATE TABLE IF NOT EXISTS dm_threads (
  id          TEXT PRIMARY KEY,
  user_a      TEXT NOT NULL,
  user_b      TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  UNIQUE(user_a, user_b)
)`);
db.exec(`CREATE TABLE IF NOT EXISTS dm_messages (
  id          TEXT PRIMARY KEY,
  thread_id   TEXT NOT NULL,
  sender_id   TEXT NOT NULL,
  body        TEXT NOT NULL,
  type        TEXT NOT NULL DEFAULT 'text',
  created_at  INTEGER NOT NULL
)`);
db.prepare('CREATE INDEX IF NOT EXISTS idx_dm_messages_thread ON dm_messages(thread_id)').run();
db.exec(`CREATE TABLE IF NOT EXISTS dm_requests (
  id           TEXT PRIMARY KEY,
  from_user    TEXT NOT NULL,
  to_user      TEXT NOT NULL,
  body         TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending',
  created_at   INTEGER NOT NULL,
  UNIQUE(from_user, to_user)
)`);
// Requests are addressed by username, which can change hands: the ids pin
// them to the two accounts that were involved when the request was sent.
try { db.exec('ALTER TABLE dm_requests ADD COLUMN from_id TEXT'); } catch(_) {}
try { db.exec('ALTER TABLE dm_requests ADD COLUMN to_id TEXT'); } catch(_) {}
try { db.exec('ALTER TABLE user_profiles ADD COLUMN dm_privacy TEXT DEFAULT \'everyone\''); } catch(_) {}
try { db.exec('ALTER TABLE user_profiles ADD COLUMN notify_new_stream INTEGER NOT NULL DEFAULT 1'); } catch(_) {}
try { db.exec('ALTER TABLE user_profiles ADD COLUMN notify_tip INTEGER NOT NULL DEFAULT 1'); } catch(_) {}
try { db.exec('ALTER TABLE user_profiles ADD COLUMN notify_subscriber INTEGER NOT NULL DEFAULT 1'); } catch(_) {}
try { db.exec('ALTER TABLE user_profiles ADD COLUMN notify_email_digest INTEGER NOT NULL DEFAULT 0'); } catch(_) {}

// Community posts (creator announcements)
db.exec(`CREATE TABLE IF NOT EXISTS community_posts (
  id          TEXT PRIMARY KEY,
  room_id     TEXT NOT NULL,
  author_id   TEXT NOT NULL,
  author_name TEXT NOT NULL,
  body        TEXT NOT NULL,
  created_at  INTEGER NOT NULL
)`);
db.prepare('CREATE INDEX IF NOT EXISTS idx_community_posts_room ON community_posts(room_id, created_at)').run();

// Ended rooms whose chat may be shown as a public "conversation continues" thread.
// A room that was ever private, paid or subscriber-only stays private
// (was_private is sticky; see _markRoomGated).
db.exec(`CREATE TABLE IF NOT EXISTS room_threads (
  room_id     TEXT PRIMARY KEY,
  host_name   TEXT NOT NULL DEFAULT '',
  title       TEXT NOT NULL DEFAULT '',
  ended_at    INTEGER NOT NULL,
  was_private INTEGER NOT NULL DEFAULT 0
)`);

// User notifications
db.exec(`CREATE TABLE IF NOT EXISTS user_notifications (
  id         TEXT    PRIMARY KEY,
  user_id    TEXT    NOT NULL,
  type       TEXT    NOT NULL DEFAULT 'info',
  title      TEXT    NOT NULL,
  body       TEXT,
  link       TEXT,
  is_read    INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
)`);
db.prepare('CREATE INDEX IF NOT EXISTS idx_user_notifications_user ON user_notifications(user_id, created_at)').run();

// Seed gift types if none exist
var giftCount = db.prepare('SELECT COUNT(*) as c FROM gift_types').get();
if (giftCount.c === 0) {
  var giftInsert = db.prepare('INSERT OR IGNORE INTO gift_types (id, name, icon, amount_cents, aura_message, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)');
  var seedGifts = [
    [uuidv4(), 'Rose',    '🌹',  99,   'Someone sent a Rose!',    1],
    [uuidv4(), 'Domino',  '🀱', 199,   'A Domino just dropped!',  2],
    [uuidv4(), 'Fire',    '🔥', 299,   'FIRE IN THE CHAT!',       3],
    [uuidv4(), 'Crown',   '👑', 499,   'Royalty in the building!',4],
    [uuidv4(), 'Diamond', '💎', 999,   'DIAMOND TIER!',           5],
    [uuidv4(), 'Trophy',  '🏆', 1999,  'CHAMPION STATUS!',        6]
  ];
  var seedTxn = db.transaction(function(gifts) {
    gifts.forEach(function(g) {
      giftInsert.run(g[0], g[1], g[2], g[3], g[4], g[5]);
    });
  });
  seedTxn(seedGifts);
}

// Seed power play gift types (INSERT OR IGNORE — safe to re-run)
db.exec(`CREATE TABLE IF NOT EXISTS power_play_gifts (id TEXT PRIMARY KEY)`);

// ─── Keyless ingest credentials ──────────────────────────────────────────────
db.exec(`CREATE TABLE IF NOT EXISTS ingest_credentials (
  user_id    TEXT PRIMARY KEY,
  stream_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  rotated_at INTEGER
)`);
db.prepare('CREATE INDEX IF NOT EXISTS idx_ingest_cred_key ON ingest_credentials(stream_key)').run();
var _ppGiftStmt = db.prepare('INSERT OR IGNORE INTO gift_types (id, name, icon, amount_cents, aura_message, sort_order, is_active, play_type) VALUES (?, ?, ?, ?, ?, ?, 1, ?)');
var _ppSeeds = [
  ['pp_tomato',   'Tomato Splat', '🍅',  99,  'Splat!',            20, 'tomato'],
  ['pp_egg',      'Egg Splat',    '🥚',  99,  'Egg!',              21, 'egg'],
  ['pp_airhorn',  'Airhorn',      '📣', 149,  'AIRHORN!',          22, 'airhorn'],
  ['pp_crown',    'Power Crown',  '🌟', 299,  'Crowned!',          23, 'crown'],
  ['pp_helium',   'Helium',       '🎈', 199,  'Helium voice!',     24, 'helium'],
  ['pp_shield',   'Shield',       '🛡', 299,  'Shielded!',         25, 'shield'],
  ['pp_freeze',   'Freeze',       '🥶', 399,  'Frozen!',           26, 'freeze'],
  ['pp_jail',     'Jail',         '⛓', 499,  'Jailed!',           27, 'jail'],
  ['pp_hot_seat', 'Hot Seat',     '🔥', 499,  'Hot Seat!',         28, 'hot_seat'],
  ['pp_eject',    'Eject',        '🚀', 999,  'Ejected!',          29, 'eject'],
];
var _ppSeedTxn = db.transaction(function(rows) {
  rows.forEach(function(r) { _ppGiftStmt.run(r[0], r[1], r[2], r[3], r[4], r[5], r[6]); });
});
_ppSeedTxn(_ppSeeds);

// ─── Express app ──────────────────────────────────────────────────────────
var app    = express();
var server = createServer(app);
app.set('trust proxy', 1);
app.locals.db = db;
app.use(require('express').static(require('path').join(__dirname, '..', 'frontend', 'dist')));
// Stripe webhook needs raw body - register BEFORE express.json()
app.post(
  '/api/stripe/webhook',
  express.raw({ type: 'application/json' }),
  function(req, res) {
    var sig = req.headers['stripe-signature'];
    if (!sig) {
      res.status(400).json({ error: 'Missing stripe-signature header' });
      return;
    }
    stripeModule.handleStripeWebhook(req.body, sig)
      .then(function(result) {
        res.json(result);
      })
      .catch(function(err) {
        logger.error('[webhook] ' + err.message);
        res.status(400).json({ error: 'Webhook processing failed' });
      });
  }
);

app.use(helmet());
var _corsOrigins = (process.env.FRONTEND_ORIGIN || 'https://seewhylive.online').split(',').map(function(s) { return s.trim(); });
var _corsOrigin  = _corsOrigins.length === 1 ? _corsOrigins[0] : _corsOrigins;
// WHIP/WHEP (lib/whip.js) are public protocol endpoints that outside players
// and encoders call from any origin, and they must read the Location header.
// Everything else keeps the site allowlist.
var _whipCors = cors({ origin: true, methods: ['POST', 'PATCH', 'DELETE', 'OPTIONS'], allowedHeaders: ['Authorization', 'Content-Type', 'If-Match'], exposedHeaders: ['Location', 'ETag', 'Link'], maxAge: 600 });
var _siteCors = cors({ origin: _corsOrigin });
app.use(function(req, res, next) {
  if (/^\/api\/(whip|whep)\//.test(req.path) && !/^\/api\/whip\/info\//.test(req.path)) return _whipCors(req, res, next);
  return _siteCors(req, res, next);
});
app.use(resolveTenant);

// Responses that carry stream/ingest keys must never sit in a browser or proxy
// cache. Targeted (not all of /api): replay and media routes rely on caching.
var NO_STORE_RE = require('./lib/noStore').NO_STORE_RE;
app.use(function(req, res, next) {
  if (NO_STORE_RE.test(req.path)) res.set('Cache-Control', 'no-store');
  next();
});

/* Global rate limit — generous for a live streaming app */
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  // /api/hls/authorize is nginx's auth_request subrequest: every viewer's
  // playlist and segment fetch arrives from 127.0.0.1.
  // /api/embed/seen is a 20 s heartbeat per viewer: a crowd on one venue's
  // wifi shares an IP (bounded in lib/linkViewers.js instead).
  skip: function(req) { return req.path === '/api/health' || req.path === '/api/hls/authorize' || req.path.startsWith('/socket.io') ||
    /^\/api\/embed\/seen\/[A-Za-z0-9_-]+$/.test(req.path) ||
    /^\/api\/chat-bridge\/[A-Za-z0-9_-]+\/ingest$/.test(req.path); } // relays post per message; own limiter below

}));

/* AI endpoint — tighter limit to protect Anthropic API key costs */
var aiRateLimit = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many AI requests — please wait before trying again.' }
});
/* Aura and translate endpoints also invoke external AI APIs — apply same limit */
var aiCostRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many requests — please wait before trying again.' }
});
app.use('/api/ai', aiRateLimit);
app.use('/api/aura', aiCostRateLimit);
app.use('/api/translate', aiCostRateLimit);
app.use('/api/summarize-chat', aiCostRateLimit);
var stripeOnboardRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  keyGenerator: function(req) { return (req.user && req.user.id) || req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many onboard requests — please try again later.' }
});
var turnCredentialsRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  keyGenerator: function(req) { return (req.user && req.user.id) || req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many TURN credential requests — please wait.' }
});
var ppvRateLimit = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 10,
  keyGenerator: function(req) { return (req.user && req.user.id) || req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many payment requests — please wait before trying again.' }
});
var fuelRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  keyGenerator: function(req) { return (req.user && req.user.id) || req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many FUEL requests — please wait before trying again.' }
});
var referralRegisterLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  keyGenerator: function(req) { return (req.user && req.user.id) || req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many referral attempts — please wait before trying again.' }
});
var followRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  keyGenerator: function(req) { return (req.user && req.user.id) || req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many follow requests — please wait.' }
});
var dmRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  keyGenerator: function(req) { return (req.user && req.user.id) || req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many DM requests — please wait.' }
});
// NOTE: stripeOnboardRateLimit is applied on the route itself (after requireAuth)
// so req.user.id is available for per-user keying.
app.use(express.json({
  limit: '2mb',
  // Keep the exact bytes for webhooks that sign the raw body.
  verify: function(req, res, buf) {
    if (req.originalUrl && req.originalUrl.indexOf('/api/integrations/chatter') === 0) req.rawBody = buf;
  }
}));

// Light-weight per-path call counter + ring-buffer call log (in-memory, resets on restart)
var _apiCallCounts = {};
var _callLogBuf    = [];
var _callLogMax    = 60;
app.use('/api/', function(req, res, next) {
  if (req.path === '/health' || req.path === '/mcp/stats' || req.path === '/mcp/call-log') { next(); return; }
  var key = req.method + ' ' + req.path
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '/:id')
    .replace(/\/[0-9]+(?=\/|$)/g, '/:id')
    .split('?')[0];
  _apiCallCounts[key] = (_apiCallCounts[key] || 0) + 1;
  var _start = Date.now();
  res.on('finish', function() {
    var ms  = Date.now() - _start;
    var ts  = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
    _callLogBuf.push(ts + '  ' + key + '  → ' + res.statusCode + ' (' + ms + 'ms)');
    if (_callLogBuf.length > _callLogMax) _callLogBuf.shift();
  });
  next();
});
app.use('/api/battles', battleRoutes);
app.use('/api/rewards', rewardsRoutes);
const usersRoutes = require('./routes/users');
app.use('/api/users', usersRoutes);
const activeRoomsRoutes = require('./routes/activeRooms');
app.use('/api/active-rooms', activeRoomsRoutes);
app.use('/api/guests', guestRoutes);
app.use('/api/guest-auth', require('./routes/guestAuth'));
app.use('/api/rtmp', require('./rtmpFanoutRoutes'));
app.use('/api/live-destinations', require('./liveRelayRoutes'));
var bluesky = require('./lib/bluesky').create({
  db: db, vault: vault, logger: logger, dataDir: path.dirname(DB_PATH),
  onScheduledPosted: function(userId, out) { io.to('user:' + userId).emit('notification', { type: 'social', message: '🦋 Your scheduled Bluesky post went out', ts: Date.now() }); },
  appUrl: (process.env.PUBLIC_APP_URL || (process.env.FRONTEND_ORIGIN || 'https://seewhylive.online').split(',')[0].trim()).replace(/\/+$/, ''),
});
app.use('/api/bluesky', require('./routes/bluesky')(bluesky));
// A Bluesky post's link: counts the click (reach), then goes to the page.
// Only links this site made, to this site (lib/bluesky.js click()).
app.get('/api/go/:id', function(req, res) {
  var to = null;
  try { to = bluesky.click(req.params.id, req.get('user-agent')); } catch (e) { to = null; }
  res.set('Cache-Control', 'no-store');
  if (!to) return res.redirect(302, '/');
  res.redirect(302, to);
});
// Scheduled Bluesky posts go out from here.
setInterval(function() {
  bluesky.runDue().then(function(n) { if (n) logger.info('[bluesky] sent ' + n + ' scheduled post(s)'); }).catch(function(e) { logger.warn('[bluesky] scheduler: ' + e.message); });
}, 30000).unref();

// Remix Studio: saved show transcripts → podcast, song, drama, notes, posts.
function _remixTts(text, voice) {
  return new Promise(function(resolve, reject) {
    var body = JSON.stringify({ model: process.env.TTS_MODEL || 'tts-1', input: text, voice: voice, response_format: 'mp3' });
    var r = require('https').request({ hostname: 'api.openai.com', path: '/v1/audio/speech', method: 'POST',
      headers: { 'Authorization': 'Bearer ' + process.env.OPENAI_API_KEY, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } },
      function(res) {
        var chunks = [];
        res.on('data', function(c) { chunks.push(c); });
        res.on('end', function() {
          if (res.statusCode !== 200) { var e = new Error('The voice service refused (' + res.statusCode + ').'); e.status = 502; return reject(e); }
          resolve(Buffer.concat(chunks));
        });
      });
    r.setTimeout(60000, function() { r.destroy(new Error('voice timeout')); });
    r.on('error', function(e) { var x = new Error('The voice service did not answer.'); x.status = 502; reject(x); });
    r.end(body);
  });
}
// Song audio via the ElevenLabs music API (official; prompt → MP3 bytes).
function _remixMusic(prompt, lengthMs) {
  return fetch('https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128', {
    method: 'POST',
    headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: prompt, music_length_ms: lengthMs, model_id: process.env.ELEVENLABS_MUSIC_MODEL || 'music_v1' }),
    signal: AbortSignal.timeout(240000),
  }).then(function(res) {
    if (!res.ok) {
      return res.text().then(function(t) {
        logger.warn('[remix] music service ' + res.status + ': ' + String(t).slice(0, 200));
        var e = new Error(res.status === 422 || res.status === 400 ? 'The music service turned down these lyrics. Try making the song again.' : 'The music service refused (' + res.status + ').');
        e.status = 502; throw e;
      });
    }
    return res.arrayBuffer().then(function(b) { return Buffer.from(b); });
  }, function() { var e = new Error('The music service did not answer. Try again.'); e.status = 502; throw e; });
}
var showRemix = require('./lib/showRemix').create({
  db: db, llm: require('./llm').getClient(), logger: logger,
  dataDir: require('path').dirname(DB_PATH),
  // The creator's own OpenRouter key (Settings → AI keys), billed to them.
  ownKey: function(u) { return aiKeys.own(u, 'openrouter'); },
  // Getters: a key saved in Admin -> Server keys switches these on without a restart.
  get tts() { return process.env.OPENAI_API_KEY ? _remixTts : null; },
  get music() { return process.env.ELEVENLABS_API_KEY ? _remixMusic : null; },
  // Auto-remix only for plans with AI remixes.
  canAuto: function(u) { try { return !billing || billing.can(u, 'aiRemix'); } catch (e) { return false; } },
  onPurge: function(u) { try { showNotebook.purgeUser(u); } catch (e) { logger.warn('[account-delete] notebooks: ' + e.message); } },
});
// Show notebooks: several shows and notes as one notebook (lib/showNotebook.js).
var showNotebook = require('./lib/showNotebook').create({ db: db, remix: showRemix, logger: logger });
// Story bible (Mini drama / Comic storyboard series): same cast, voices and places every episode.
var storyBible = require('./lib/storyBible').create({ db: db, remix: showRemix });
showRemix.setBible(storyBible);
// Notebook voices and videos (lib/notebookMedia.js): ElevenLabs, HeyGen avatars, and free
// options (the creator's own open-source voice server, speaker-card videos made with ffmpeg).
// Keys: the creator's own, or one a crew member lent to a show they're hosting live.
var notebookMedia = null; // created after aiKeys (below)
// "Always on for my shows" for the whole-stage AI transcript (Remix Studio setting).
app.get('/api/me/stage-transcript', requireAuth, function(req, res) {
  res.set('Cache-Control', 'no-store');
  res.json({ always: stageTxPref.get(String((req.user && (req.user.userId || req.user.id)) || '')) });
});
app.put('/api/me/stage-transcript', requireAuth, express.json(), function(req, res) {
  var uid = String((req.user && (req.user.userId || req.user.id)) || '');
  if (!uid || uid === 'anon') return res.status(401).json({ error: 'Sign in first.' });
  res.json({ always: stageTxPref.set(uid, !!(req.body && req.body.always === true)) });
});
// Premium comic pictures (lib/comicArt.js): OpenAI Images with the server's OPENAI_API_KEY.
function _comicDraw(prompt) {
  return fetch('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + process.env.OPENAI_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: process.env.COMIC_IMAGE_MODEL || 'gpt-image-1', prompt: prompt, size: '1024x1024', quality: process.env.COMIC_IMAGE_QUALITY || 'medium', n: 1 }),
    signal: AbortSignal.timeout(150000),
  }).then(function(res) {
    return res.json().catch(function() { return {}; }).then(function(j) {
      if (!res.ok) { var e = new Error('picture service ' + res.status + ((j.error && j.error.code) ? ' ' + String(j.error.code).slice(0, 40) : '')); e.status = 502; throw e; }
      var b64 = j.data && j.data[0] && j.data[0].b64_json;
      if (!b64) { var e2 = new Error('picture service sent no image'); e2.status = 502; throw e2; }
      return Buffer.from(b64, 'base64');
    });
  });
}
var comicArt = require('./lib/comicArt').create({
  db: db, remix: showRemix, bible: storyBible, logger: logger, dir: path.join(require('path').dirname(DB_PATH), 'comic-art'),
  get draw() { return process.env.OPENAI_API_KEY ? _comicDraw : null; },
  // Always the real plan (pictures cost money), even with plan enforcement off.
  // An admin can give an account Pro or Studio from the admin plans page.
  perDay: function(u) {
    try { return require('./lib/billing').PLANS[billing.planFor(u).plan].limits.comicsPerDay || 0; } catch (e) { return 0; }
  },
});
// 🌙 Video maker (lib/videoPlan.js, lib/videoRender.js): plan, then make the MP4 in the background.
var videoPlans = require('./lib/videoPlan').create({ db: db, remix: showRemix });
var videoRender = require('./lib/videoRender').create({
  db: db, plans: videoPlans, remix: showRemix, logger: logger, dir: path.join(require('path').dirname(DB_PATH), 'video-maker'),
  get tts() { return process.env.OPENAI_API_KEY ? _remixTts : null; },
  get draw() { return process.env.OPENAI_API_KEY ? _comicDraw : null; },
  // AI pictures cost money: always the real plan, like comic pictures.
  picturesPerDay: function(u) { try { return require('./lib/billing').PLANS[billing.planFor(u).plan].limits.comicsPerDay || 0; } catch (e) { return 0; } },
  songPath: function(u, songId) { try { return showRemix.audioPath(u, songId); } catch (e) { return null; } },
});
// Notebook media links (lib/notebookMedia.js): unguessable, short-lived. "line" lets HeyGen fetch
// a line's audio from our voices; "play" is a finished video shown in a room's watch party.
var _nbmLimit = rateLimit({ windowMs: 60 * 1000, max: 240, standardHeaders: true, legacyHeaders: false });
app.get('/api/nbmedia/line/:t.mp3', _nbmLimit, function(req, res) {
  var f = notebookMedia && notebookMedia.lineFile(req.params.t);
  if (!f) return res.status(404).end();
  res.set('Cache-Control', 'private, no-store'); res.type('audio/mpeg').sendFile(f);
});
app.get('/api/nbmedia/play/:t.mp4', _nbmLimit, function(req, res) {
  var f = notebookMedia && notebookMedia.shared(req.params.t, '.mp4');
  if (!f) return res.status(404).end();
  res.set('Cache-Control', 'private, no-store'); res.set('X-Robots-Tag', 'noindex'); res.type('video/mp4').sendFile(f);
});
app.get('/api/nbmedia/play/:t.mp3', _nbmLimit, function(req, res) {
  var f = notebookMedia && notebookMedia.shared(req.params.t, '.mp3');
  if (!f) return res.status(404).end();
  res.set('Cache-Control', 'private, no-store'); res.set('X-Robots-Tag', 'noindex'); res.type('audio/mpeg').sendFile(f);
});
app.use('/api/remix', require('./routes/showRemix')(showRemix, { billing: function() { return billing; }, notebook: showNotebook, bible: storyBible, media: new Proxy({}, { get: function(_, k) { return notebookMedia ? notebookMedia[k] : undefined; } }), comic: comicArt, video: videoPlans, render: videoRender }));
// Encoder (OBS) shows have no browser doing speech recognition: transcribe
// their feed on the server instead (lib/ingestTranscriber.js), unless the
// host's browser is already sending lines. Needs OPENAI_API_KEY; set
// TRANSCRIBE_OBS=off to switch it off.
var _hostCaptionAt = new Map(); // roomId → last line from the host's browser
// Everyone in the room is told, once, that what's said is being transcribed
// for the host (like the REC notice): guests' voices can be in the transcript.
function _markTranscribing(roomId) {
  var room = rooms.get(roomId);
  if (!room || room.transcribing) return;
  room.transcribing = true;
  io.to(roomId).emit('transcribing', { on: true });
}
// Deleting an account also deletes what only this server holds for it:
// saved show transcripts, everything made from them (audio files included)
// and the Bluesky link. Runs after the account itself is marked deleted.
app.delete('/api/users/me', requireAuth, function(req, res, next) {
  var uid = String((req.user && (req.user.userId || req.user.id)) || '');
  res.on('finish', function() {
    if (res.statusCode !== 200 || !uid || uid === 'anon') return;
    try { storyBible.purgeUser(uid); } catch (e) { logger.warn('[account-delete] story bible: ' + e.message); }
    try { notebookMedia && notebookMedia.purgeUser(uid); } catch (e) { logger.warn('[account-delete] notebook media: ' + e.message); }
    try { var n = showRemix.purgeUser(uid); if (n) logger.info('[account-delete] removed ' + n + ' saved show(s)'); } catch (e) { logger.warn('[account-delete] remix purge: ' + e.message); }
    try { videoRender.purgeUser(uid); } catch (e) { logger.warn('[account-delete] video purge: ' + e.message); }
    try { bluesky.purgeUser(uid); } catch (e) { logger.warn('[account-delete] bluesky: ' + e.message); }
    try { stageTxPref.purgeUser(uid); } catch (e) { logger.warn('[account-delete] stage transcript: ' + e.message); }
    try { telegram.purgeUser(uid); } catch (e) { logger.warn('[account-delete] telegram: ' + e.message); }
    try { roomCard.purgeUser(uid); } catch (e) { logger.warn('[account-delete] link picture: ' + e.message); }
    try { chatPhotos.purgeUser(uid); } catch (e) { logger.warn('[account-delete] chat photos: ' + e.message); }
    try { songShop.purgeUser(uid); } catch (e) { logger.warn('[account-delete] song shop: ' + e.message); }
    try { replayShop.purgeUser(uid); } catch (e) { logger.warn('[account-delete] replay shop: ' + e.message); }
    try { channelLend.purgeUser(uid); aiKeys.purgeUser(uid); } catch (e) { logger.warn('[account-delete] channel loans: ' + e.message); }
    try { viewerSources.purgeUser(uid); } catch (e) { logger.warn('[account-delete] viewer sources: ' + e.message); }
    try { fanCodes.purgeUser(uid); } catch (e) { logger.warn('[account-delete] fan codes: ' + e.message); }
    try { giftCards.purgeUser(uid); } catch (e) { logger.warn('[account-delete] gift cards: ' + e.message); }
    try { comicArt.purgeUser(uid); } catch (e) { logger.warn('[account-delete] comic art: ' + e.message); }
    try { supportInbox.purgeUser(uid); } catch (e) { logger.warn('[account-delete] support: ' + e.message); }
    try { aiClipStyles.purgeUser(uid); } catch (e) { logger.warn('[account-delete] ai clips: ' + e.message); }
    try { newsletter.purgeUser(uid); } catch (e) { logger.warn('[account-delete] newsletter: ' + e.message); }
  });
  next();
});
var ingestTranscriber = require('./lib/ingestTranscriber').create({
  spawn: function(cmd, args, o) { return childReaper.spawn(cmd, args, o); },
  inputUrl: function(roomId) { return 'rtmp://127.0.0.1:1935/live/' + roomId; },
  transcribe: function(file, roomId) {
    var lent = aiKeys.keyFor(roomId, 'openai', 'captions');
    return require('./lib/ingestTranscriber').openaiTranscribe(file, lent ? lent.key : undefined).then(function(t) {
      if (lent) _aiUsed(lent.loanId, true, null, 'captions');
      return t;
    }, function(e) { if (lent) _aiUsed(lent.loanId, false, e && e.status, 'captions'); throw e; });
  },
  onText: function(roomId, text, ts) {
    if (!rooms.has(roomId)) return; // the show already ended and was saved
    _markTranscribing(roomId);
    // Caption lines hold up to 300 characters: split a 30-second piece by sentence.
    var parts = String(text).match(/[^.!?]+[.!?]*\s*/g) || [String(text)];
    var cur = '';
    var lines = [];
    parts.forEach(function(p) { if ((cur + p).length > 280 && cur) { lines.push(cur); cur = ''; } cur += p; });
    if (cur.trim()) lines.push(cur);
    lines.forEach(function(l) { captionLog.add(roomId, { text: l.slice(0, 300), silent: true, ts: ts }); });
  },
  logger: logger,
});
setInterval(function() {
  if (process.env.TRANSCRIBE_OBS === 'off') return ingestTranscriber.sync([]);
  var want = [];
  var t = Date.now();
  rooms.forEach(function(room, id) {
    if (!room || !room.isLive) return;
    var ing = require('./lib/ingestStatus').read(id);
    if (!ing.connected || ing.stale || ing.source !== 'encoder') return;
    if (t - (_hostCaptionAt.get(id) || 0) < 120000) return; // browser is transcribing
    if (!process.env.OPENAI_API_KEY && !aiKeys.keyFor(id, 'openai', 'captions')) return; // no server key, none lent
    want.push(id);
  });
  ingestTranscriber.sync(want);
}, 15000).unref();

// Whole-stage AI transcript (lib/stageTranscriber.js). With the host's
// "AI transcript" on, everyone on stage who tapped Allow is transcribed on the
// server, each line labelled with their name, for Remix Studio (podcasts,
// songs, mini dramas) and notebooks. Consent is per person per room, kept
// here and enforced here: no Allow, no tap. Saying no later stops it at once
// and removes that person's lines from the show's transcript.
var stageTxPref = require('./lib/stageTxPref').create({ db: db });
function _stageTxOk(room) { if (!room.transcribeOk) room.transcribeOk = new Map(); return room.transcribeOk; }
function _stageTxState(room, guestId) {
  var names = [];
  _stageTxOk(room).forEach(function(name) { names.push(name); });
  return { on: !!room.stageTranscribe, allowed: names.slice(0, 12), mine: guestId ? _stageTxOk(room).has(String(guestId)) : false, always: guestId ? stageTxPref.get(guestId) : false };
}
function _emitStageTx(roomId) {
  var room = rooms.get(roomId);
  if (!room) return;
  io.in(roomId).fetchSockets().then(function(socks) {
    socks.forEach(function(sk) { sk.emit('stage-transcribe', _stageTxState(room, sk.data && sk.data.guestId)); });
  }).catch(function() {});
}
var stageTranscriber = require('./lib/stageTranscriber').create({
  mediasoup: mediasoup,
  rtp: bridge.rtp,
  spawn: function(cmd, args, o) { return childReaper.spawn(cmd, args, o); },
  transcribe: function(file, roomId) {
    var lent = aiKeys.keyFor(roomId, 'openai', 'captions');
    return require('./lib/ingestTranscriber').openaiTranscribe(file, lent ? lent.key : undefined).then(function(t) {
      if (lent) aiKeys.used(lent.loanId, true);
      return t;
    }, function(e) { if (lent) aiKeys.used(lent.loanId, false, e && e.status); throw e; });
  },
  onText: function(roomId, speakerId, name, text, ts) {
    var room = rooms.get(roomId);
    // Checked again here: consent withdrawn while a piece was being read.
    if (!room || !room.stageTranscribe || !_stageTxOk(room).has(String(speakerId))) return;
    _markTranscribing(roomId);
    var label = String(name || 'Guest').replace(/[:\n]/g, ' ').slice(0, 40) + ': ';
    var parts = String(text).match(/[^.!?]+[.!?]*\s*/g) || [String(text)];
    var cur = '';
    var lines = [];
    parts.forEach(function(p) { if ((label + cur + p).length > 290 && cur) { lines.push(cur); cur = ''; } cur += p; });
    if (cur.trim()) lines.push(cur);
    lines.forEach(function(l) { captionLog.add(roomId, { text: (label + l.trim()).slice(0, 300), silent: true, ts: ts, speaker: String(speakerId) }); });
  },
  logger: logger,
});
setInterval(function() {
  var want = [];
  var t = Date.now();
  rooms.forEach(function(room, id) {
    // "Always on for my shows": start it by itself once per show, unless the
    // host already switched it (off stays off for this show).
    if (room && room.guests && room.stageTranscribe === undefined && aiKeys.available(id, 'openai', 'captions')) {
      room.guests.forEach(function(g) {
        if (room.stageTranscribe !== undefined || !g || g.role !== 'host' || !g.guestId || !stageTxPref.get(g.guestId)) return;
        room.stageTranscribe = true;
        _stageTxOk(room).set(String(g.guestId), String(g.username || 'Host').slice(0, 40));
        logger.info('[stage-transcribe] on (always on)', { roomId: id });
        _emitStageTx(id);
      });
    }
    if (!room || !room.stageTranscribe || !room.guests) return;
    if (!aiKeys.available(id, 'openai', 'captions')) return;
    var ok = _stageTxOk(room);
    var seen = {};
    room.guests.forEach(function(g) {
      var gid = g && g.guestId ? String(g.guestId) : '';
      if (!gid || seen[gid] || !ok.has(gid)) return;
      if (g.role !== 'host' && g.role !== 'owner' && g.role !== 'cohost' && g.role !== 'guest') return;
      // The host's own browser already transcribes them: don't do it twice.
      if ((g.role === 'host' || g.role === 'owner') && t - (_hostCaptionAt.get(id) || 0) < 120000) return;
      seen[gid] = 1;
      want.push({ roomId: id, speakerId: gid, name: g.username || 'Guest' });
    });
  });
  stageTranscriber.sync(want);
}, 10000).unref();
// When a live room ends, keep its transcript for the host (Remix Studio).
function _saveShowTranscript(roomId, room) {
  try {
    if (!room || !room.hostUserId || !room.liveStartedAt) return;
    var h = captionLog.history(roomId, { all: true });
    var id = showRemix.saveShow({ roomId: roomId, hostUserId: room.hostUserId, title: room.streamTitle, startedAt: room.liveStartedAt, lang: h.lang, lines: h.lines });
    if (id) logger.info('[remix] saved transcript ' + id.slice(0, 8) + ' for room ' + roomId.slice(0, 8));
    // Tell the host's open screens it's ready, so they can turn it into a podcast, song or drama.
    if (id) {
      var words = h.lines.reduce(function(n, l) { return n + String((l && l.text) || '').split(/\s+/).filter(Boolean).length; }, 0);
      var autoKinds = []; try { autoKinds = showRemix.getAuto(room.hostUserId).kinds || []; } catch (e) {}
      io.to('user:' + room.hostUserId).emit('remix:show-ready', { id: id, title: room.streamTitle || '', words: words, auto: autoKinds });
    }
  } catch (e) { logger.warn('[remix] could not save transcript: ' + e.message); }
}
app.use('/api/ai-backgrounds', require('./aiBackgroundRoutes'));
app.use('/api/invites', inviteRoutes);
app.use('/api/rooms', panelRoomRoutes);
var _panelTips = require('./routes/panelTips');
_panelTips.attach(app);
app.use('/api/panel-tips', _panelTips);
app.use('/api/challenges', challengeRoutes);
app.use('/api/vod', vodRoutes);
// Replay discussion (routes/replayThread.js): comments under a finished stream's replay.
app.use('/api/replays', require('./routes/replayThread')({
  thread: require('./lib/replayThread').create({ db: db }),
  lookupVod: vodRoutes.lookupVod,
  usernameOf: function(userId) {
    return pgDb.query('SELECT username FROM users WHERE id::text = $1 AND deleted_at IS NULL', [String(userId)])
      .then(function(r) { return r.rows[0] ? require('./lib/displayName').clean(r.rows[0].username) : null; });
  },
}));
app.use('/api/media', mediaRoutes);
app.use('/api/sounds', soundsRoutes);
app.use('/api/creator/direct-pay', directPayRoutes);
app.use('/api/music-video', musicVideoRoutes);
app.use('/api/episodes', require('./routes/episodes'));
// GET /api/leaderboard?roomId=<id>  — room-specific gift leaderboard (SQLite)
// Must be registered before the router so it intercepts the root path.
var _LB_ROOM_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
app.get('/api/leaderboard', requireAuth, function(req, res) {
  try {
    var roomId = typeof req.query.roomId === 'string' ? req.query.roomId.trim() : '';
    if (!roomId) {
      if (req.user.role !== 'admin') return res.status(400).json({ error: 'roomId required' });
      var allRows = db.prepare(
        'SELECT from_user AS username, SUM(value_cents) AS total_cents, SUM(creator_cents) AS creator_cents, COUNT(*) AS gift_count FROM gifts GROUP BY from_user ORDER BY total_cents DESC LIMIT 20'
      ).all();
      return res.json({ leaderboard: allRows.map(function(r) {
        return { username: r.username || 'Anonymous', total_cents: Math.floor(r.total_cents || 0), creator_cents: Math.floor(r.creator_cents || 0), gift_count: r.gift_count || 0 };
      }) });
    }
    if (!_LB_ROOM_UUID_RE.test(roomId)) return res.status(400).json({ error: 'invalid roomId' });
    var rows = db.prepare(
      'SELECT from_user AS username, SUM(value_cents) AS total_cents, SUM(creator_cents) AS creator_cents, COUNT(*) AS gift_count ' +
      'FROM gifts WHERE room_id = ? GROUP BY from_user ORDER BY total_cents DESC LIMIT 20'
    ).all(roomId);
    return res.json({ leaderboard: rows.map(function(r) {
      return { username: r.username || 'Anonymous', total_cents: Math.floor(r.total_cents || 0), creator_cents: Math.floor(r.creator_cents || 0), gift_count: r.gift_count || 0 };
    }) });
  } catch (e) {
    logger.error('[leaderboard-room] ' + e.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
});
app.use('/api/leaderboard', leaderboardRoutes);
app.use('/api/tenant-signup', tenantSignupRoutes);
app.use('/api/tenant', tenantRoutes);
app.use('/api/agency', agencyRoutes);
app.use('/api/sponsor-kit', sponsorKitRoutes);
app.use('/api/newsletters', newsletterRoutes);
app.use('/api/rtmp/destinations', rtmpDestinationsRoutes);
app.use('/api/content-library', contentLibraryRoutes);
var _workspaceService = require('./lib/workspaces').create({
  store: require('./lib/workspaceStore').create({ db: pgDb }),
  logger: logger,
  appUrl: process.env.PUBLIC_APP_URL || (process.env.FRONTEND_ORIGIN || 'https://seewhylive.online').split(',')[0].trim(),
});
app.locals.workspaces = _workspaceService;
var _workspaceRoutes = require('./routes/workspaces').create({ service: _workspaceService, getData: function() { return app.locals.workspaceData || null; }, getRelays: function() { return app.locals.liveRelays || null; }, getPlan: function() { return app.locals.contentPlan || null; }, getGoals: function() { return app.locals.workspaceGoals || null; } });
app.use('/api/workspaces', _workspaceRoutes.list);
app.use('/api/w', _workspaceRoutes.one);
app.use('/api', loginRoutes);
app.use('/', publicPreviewRoutes);

var n8nRouter = require('./n8nWebhooks');
app.use('/api/n8n', n8nRouter);

var outboundWebhooksRouter = require('./routes/outboundWebhooks');
app.use('/api/outbound-webhooks', outboundWebhooksRouter);
var chatterWebhookRouter = require('./routes/chatterWebhook');
chatterWebhookRouter.setRoomHostLookup(function(roomId) {
  var row = db.prepare('SELECT host_id FROM rooms WHERE room_id = ?').get(roomId);
  return row ? row.host_id : null;
});
app.use('/api/integrations/chatter', chatterWebhookRouter);
var webhookService = require('./services/webhookService');
var webhooks       = require('./lib/webhooks');

// ─── Socket.io ────────────────────────────────────────────────────────────
var io = new Server(server, {
  cors: {
    origin: _corsOrigin,
    methods: ['GET', 'POST']
  },
  pingTimeout:        45000,
  pingInterval:       20000,
  maxHttpBufferSize:  1e6,
  connectionStateRecovery: {
    maxDisconnectionDuration: 120000,
    skipMiddlewares: false
  }
});

// Make io accessible to routes mounted via app.use (e.g. on_done RTMP webhook)
app.set('io', io);

// ─── SwanyBot instance ────────────────────────────────────────────────────
var swanybot = new SwanyBot(io);
swanybot.crewEmit = function(roomId, ev, payload) { emitToCrew(roomId, ev, payload); };

// Wire SwanyBot poll/clip EventEmitter events (after io and polls are defined)
swanybot.on('poll-request', function(roomId, data) {
  var id   = uuidv4();
  var opts = data.options.map(function(t) { return { text: t, votes: new Set() }; });
  var poll = { id: id, question: data.question, options: opts, createdAt: Date.now(), active: true };
  polls.set(roomId, poll);
  io.to(roomId).emit('poll-update', serializePoll(poll));
  io.to(roomId).emit('bot-log', { event: 'poll_created', message: 'Poll: ' + data.question, ts: Date.now() });
  poll.autoEndT = setTimeout(function() {
    if (polls.get(roomId) !== poll) return;
    poll.active = false;
    io.to(roomId).emit('poll-update', serializePoll(poll));
    setTimeout(function() { if (polls.get(roomId) === poll) polls.delete(roomId); }, 5000);
  }, 120000);
});

swanybot.on('poll-end-request', function(roomId) {
  var poll = polls.get(roomId);
  if (!poll || !poll.active) return;
  poll.active = false;
  if (poll.autoEndT) clearTimeout(poll.autoEndT);
  io.to(roomId).emit('poll-update', serializePoll(poll));
  setTimeout(function() { if (polls.get(roomId) === poll) polls.delete(roomId); }, 5000);
});

swanybot.on('poll-vote-cmd', function(roomId, socketId, optIdx) {
  var poll = polls.get(roomId);
  if (!poll || !poll.active) return;
  if (optIdx < 0 || optIdx >= poll.options.length) return;
  poll.options.forEach(function(o) { o.votes.delete(socketId); });
  poll.options[optIdx].votes.add(socketId);
  io.to(roomId).emit('poll-update', serializePoll(poll));
});

// ─── Room state ───────────────────────────────────────────────────────────
// roomId → { viewers: Set<socketId>, guests: Map<socketId, {guestId, username, role}>,
//            hostSocketId: string|null, hostUserId: string|null,
//            watchParty: { videoId, url, playing, position, ts } | null,
//            presence: Map<socketId, lastSeenTs> }
var rooms = new Map();

// Per-room tracking for AURA auto-triggers
var peakViewers    = new Map();  // roomId → peak viewer count this session
var milestonesSeen = new Map();  // roomId → Set of milestone numbers already fired
var sessionRevenue = new Map();  // roomId → cumulative gift cents this session
var polls               = new Map();  // roomId → { id, question, options:[{text,votes:Set}], createdAt, autoEndT, active }
var qaQueues            = new Map();  // roomId → Map<id, { id, username, text, upvotes, ts }>
var vsPolls             = new Map();  // roomId → { id, sideA, sideB, votesA:Set, votesB:Set, active, createdAt, autoEndT }
var judgeRosters        = new Map();  // roomId → Map<userId, { userId, username, scores:[] }>
var chatReactions       = new Map();  // roomId → Map<msgId, Map<emoji, Set<socketId>>>
var viewerReactThrottle = new Map();  // socketId → lastReactTs ms (2s per-socket throttle)
var sendGiftThrottle    = new Map();  // socketId → lastGiftTs ms (1s throttle)
var qaQuestionThrottle  = new Map();  // socketId → lastQuestionTs ms (3s throttle)
var loveThrottle        = new Map();  // socketId → lastLoveTs ms (1s throttle)
var audioChunkThrottle  = new Map();  // socketId → lastChunkTs ms (500ms throttle)
var collabThrottle      = new Map();  // socketId → lastCollabTs ms (2s throttle)
var superChatThrottle   = new Map();  // socketId → lastSuperChatTs ms (2s throttle)
var subscribeThrottle   = new Map();  // userId → lastSubscribeTs ms (60s throttle)
var merchOrderThrottle      = new Map();  // socketId → lastMerchOrderTs ms (2s throttle)
var updateUsernameThrottle  = new Map();  // userId → lastUpdateTs ms (2s throttle)
var handRaiseThrottle       = new Map();  // userId → lastHandRaiseTs ms (500ms throttle)
var speakingThrottle        = new Map();  // userId → lastSpeakingTs ms (250ms throttle)
var watchHeartbeatThrottle  = new Map();  // userId → lastAwardTs ms (25s throttle for watch-time points)
var pinChatThrottle         = new Map();  // socketId → lastPinTs ms (3s throttle)
var producerOwners      = new Map();  // producerId → guestId (ownership for close/pause/resume)
var chatMsgThrottle     = new Map();  // socketId → lastChatTs ms (500ms throttle)
var slowModeSeconds     = new Map();  // roomId → seconds (0 = off)
var chatPaused          = new Set();  // roomIds where only the crew can chat (⏸ Pause chat)
var slowModeUserTs      = new Map();  // roomId+':'+userId → last message timestamp ms
var pinnedMessages      = new Map();  // roomId → { id, username, message, ts } | undefined
var streamGoals         = new Map();  // roomId → { type, target, label } | undefined
var chyronThrottle      = new Map();  // socketId → lastChyronTs ms (500ms throttle)
var clipRenderJobs      = new Map();  // userId → active FFmpeg child process
var overlayThrottle     = new Map();  // socketId → lastOverlayTs ms (500ms throttle)
var bracketThrottle     = new Map();  // socketId → lastBracketTs ms (500ms throttle)
var triviaStartThrottle = new Map();  // socketId → lastTriviaStartTs ms (2000ms throttle)
var chyrons             = new Map();  // roomId → chyron data object | undefined
var overlays            = new Map();  // roomId → overlay config object | undefined
var subOnlyRooms        = new Set();  // roomIds where subscriber-only mode is active
var roomAudioOnly       = new Map();  // roomId → true when audio-only mode is active
var roomPrivateMap      = new Map();  // roomId → true when room is private
// Private ("locked") rooms: new people need the room's invite key; anyone who
// was already in the room keeps their way back in. lib/roomInvite.js.
var roomInvite          = require('./lib/roomInvite').create();
// Knocks, the guest list and tile names (lib/roomDoor.js).
var roomDoor            = require('./lib/roomDoor').create();
var showPlan            = require('./lib/showPlan').create();
var _knockSockets       = new Map();  // roomId + ':' + userId -> socket id of the person knocking
function _crewEmit(roomId, ev, payload) {
  var sids = io.sockets.adapter.rooms.get(roomId);
  if (sids) sids.forEach(function(sid) { var s = io.sockets.sockets.get(sid); if (s && s.data && (s.data.role === 'host' || s.data.role === 'cohost')) s.emit(ev, payload); });
}
function _doorState(roomId) { return { waiting: roomDoor.waiting(roomId), guests: roomDoor.guestList(roomId) }; }
function _sendDoor(roomId) { _crewEmit(roomId, 'room-door', _doorState(roomId)); }
// Role-change log for the crew's audit strip (lib/roleAudit.js).
var roleAudit           = require('./lib/roleAudit').create();
var CREW_ROLES = { host: 1, cohost: 1, owner: 1, admin: 1 };
function _auditName(roomId, userId) {
  var room = rooms.get(roomId), n = null;
  if (room && room.guests) room.guests.forEach(function(g) { if (!n && g.guestId === userId && g.username) n = g.username; });
  if (!n) io.sockets.sockets.forEach(function(s) { if (!n && s.data && s.data.roomId === roomId && s.data.userId === userId && s.data.username) n = s.data.username; });
  return n;
}
function _auditRole(roomId, actorSocket, targetId, from, to) {
  var e = roleAudit.record(roomId, {
    actorId: actorSocket && actorSocket.data ? actorSocket.data.userId : null,
    actorName: actorSocket && actorSocket.data ? actorSocket.data.username : null,
    targetId: targetId, targetName: _auditName(roomId, targetId), from: from, to: to
  });
  if (!e) return;
  var sids = io.sockets.adapter.rooms.get(roomId);
  if (sids) sids.forEach(function(sid) { var s = io.sockets.sockets.get(sid); if (s && CREW_ROLES[s.data.role]) s.emit('role-audit', e); });
}
var liveSyncState       = new Map();  // roomId → { enabled, delayMs } when host has toggled livesync
var roomPaywallMap      = new Map();  // roomId → { amountCents } when paywall is active
var pkBattleState       = new Map();  // roomId → { challenger, defender, duration, startTs, challengerVotes, defenderVotes }
var screenShareState    = new Map();  // roomId → { userId, username } when screen sharing is active
var brbState            = new Map();  // roomId → { msg, ts } when room is in BRB mode
var tickerState         = new Map();  // roomId → { text } when scrolling ticker is active
var sentimentState      = new Map();  // roomId → { question, yesCount, noCount, endTs, voters } while poll is active
var spotlightState      = new Map();  // roomId → { guestId, username } when spotlight is active
var roomTimerState      = new Map();  // roomId → { seconds, startTs } when countdown timer is running
var roomRaisedHands     = new Map();  // roomId → Map<guestId, { username, ts }> for raised hands
var stageQueue = require('./lib/stageQueue');
var displayName = require('./lib/displayName');
var ageAssurance = require('./lib/ageAssurance');
var ages = ageAssurance.create({ db: db });
var safetyLib = require('./lib/safety');
var safety = safetyLib.create({ db: db });
function _safetyAudit(actor, action, target, roomId, detail) { safety.audit(actor, action, target, roomId, detail); }
// Take someone out of a room for safety: their sockets get a reason and are
// disconnected (the normal disconnect path closes their media). Rejoining
// goes through the age / ban checks again.
function _safetyRemove(roomId, userId, reason) {
  io.sockets.sockets.forEach(function(s) {
    if (s.data.userId === userId && (!roomId || s.data.roomId === roomId)) {
      s.emit('removed-for-safety', { reason: reason });
      setTimeout(function() { try { s.disconnect(true); } catch (e) {} }, 300);
    }
  });
}
app.locals.ageAssurance = ages;
// Why someone may not go on camera / hold room powers, or null when they may.
function _broadcastBlock(userId) {
  if (!userId || String(userId).startsWith('anon')) return 'account_required';
  var st = ages.status(userId);
  if (!st.onFile) return 'dob_required';
  if (st.flaggedMinor) return 'flagged_minor';
  if (st.age < ageAssurance.BROADCAST_AGE) return 'under_21';
  if (st.requireId && !st.verified) return 'id_required';
  return null;
}
function _clientIp(socketOrReq) {
  var h = (socketOrReq.handshake ? socketOrReq.handshake.headers : socketOrReq.headers) || {};
  var xf = String(h['x-forwarded-for'] || '').split(',')[0].trim();
  return xf || (socketOrReq.handshake ? socketOrReq.handshake.address : socketOrReq.ip) || '';
}
var hostControls = require('./lib/hostControls');
// Seats held for on-stage people whose connection dropped (lib/reconnectGrace.js).
var reconnectGrace = require('./lib/reconnectGrace').create({
  graceMs: parseInt(process.env.RECONNECT_GRACE_MS, 10) || 30000,
  onExpire: function(roomId, room, userId) {
    logger.info('[reconnect] seat released after grace', { roomId: roomId, userId: userId });
    if (rooms.get(roomId) !== room) return;
    emitRoster(roomId, room);
    _dropRoomIfEmpty(roomId, room);
  }
});
var backstage = require('./lib/backstage');
var chatReply = require('./lib/chatReply');
var roomAvatar = require('./lib/roomAvatar');
var nextShow = require('./lib/nextShow');
var audioStage = require('./lib/audioStage');
var liveCards = require('./lib/liveCards');
var netStats     = require('./lib/netStats');
// ── Phase 2 multi-device sync: versioned room state, presence roster, TV pairing ──
var roomState      = require('./lib/roomState').create();
var presence       = require('./lib/presenceRoster').create();
var presenceTimeline = require('./lib/presenceTimeline').create();
// Lounge tables (lib/loungeTables.js): breakout groups inside a room.
var lounge = require('./lib/loungeTables').create();

// Followers-only rooms (lib/followersGate.js): between open and invite-only.
var followersGate = require('./lib/followersGate').create({
  load: function(hostId) {
    return pgDb.query('SELECT follower_id::text AS id FROM follows WHERE following_id::text = $1 LIMIT 100000', [String(hostId)])
      .then(function(r) { return (r.rows || []).map(function(x) { return x.id; }); });
  },
});

// "Followed by the stage" (lib/stageFollows.js): audience members someone on
// stage follows are listed first. Only the set of ids is sent, not who
// follows whom.
var stageFollows = require('./lib/stageFollows').create({
  query: function(stageIds, audienceIds) {
    return pgDb.query(
      'SELECT DISTINCT following_id::text AS id FROM follows WHERE follower_id::text = ANY($1) AND following_id::text = ANY($2) LIMIT 500',
      [stageIds, audienceIds]
    ).then(function(r) { return (r.rows || []).map(function(x) { return x.id; }); });
  },
});
function _loungeAlive(roomId) {
  return function(sid) { var sk = io.sockets.sockets.get(sid); return !!(sk && sk.data && sk.data.roomId === roomId); };
}
function _loungeChannel(roomId, tableId) { return 'lounge:' + roomId + ':' + tableId; }
function _loungePush(roomId) { io.to(roomId).emit('lounge:update', lounge.list(roomId, _loungeAlive(roomId))); }
// ⏱ Mix the tables: move each socket to its new table's channel and tell it.
function _loungeShuffle(roomId) {
  var r = lounge.shuffle(roomId, _loungeAlive(roomId));
  if (!r.ok) return r;
  r.moves.forEach(function(m) {
    var sk = io.sockets.sockets.get(m.sid);
    if (!sk) return;
    sk.leave(_loungeChannel(roomId, m.from));
    sk.join(_loungeChannel(roomId, m.to));
    sk.emit('lounge:moved', { tableId: m.to, history: lounge.history(roomId, m.sid) });
  });
  _loungePush(roomId);
  return r;
}
// ⏱ Rounds: one timer per room; at the end, shuffle (if asked) and start the next.
var _loungeTimers = new Map();
function _loungeStopRound(roomId) {
  var t = _loungeTimers.get(roomId);
  if (t) clearTimeout(t);
  _loungeTimers.delete(roomId);
  lounge.clearRound(roomId);
}
function _loungeArm(roomId) {
  var rd = lounge.roundOf(roomId);
  if (!rd) return;
  var old = _loungeTimers.get(roomId); if (old) clearTimeout(old);
  _loungeTimers.set(roomId, setTimeout(function() {
    _loungeTimers.delete(roomId);
    var cur = lounge.roundOf(roomId);
    if (!cur || !rooms.has(roomId)) { lounge.clearRound(roomId); return; }
    var mixed = cur.shuffle && cur.n < cur.of ? _loungeShuffle(roomId) : null;
    var last = cur.n >= cur.of;
    io.to(roomId).emit('lounge:round-end', { n: cur.n, of: cur.of, last: last, moved: mixed && mixed.ok ? mixed.moves.length : 0 });
    if (last) lounge.clearRound(roomId);
    else { lounge.setRound(roomId, { minutes: cur.minutes, rounds: cur.of, shuffle: cur.shuffle, n: cur.n + 1 }); _loungeArm(roomId); }
    _loungePush(roomId);
  }, Math.max(0, rd.endsAt - Date.now())));
}
setInterval(function() { presenceTimeline.sweep(); }, 10 * 60 * 1000).unref();
var displayPairing = require('./lib/displayPairing').init(db);
var statePatchThrottle = new Map();   // socketId → last patch ts
var pairClaimLimit     = new Map();   // ip → { n, since }
var _rosterTimers      = new Map();   // roomId → pending coalesced broadcast

// ── Phase 3: Guest Destinations (co-streaming) + program feed ─────────────
var HOST_ROLES = { host: 1, owner: 1, admin: 1, cohost: 1 };
var guestFanout = require('./lib/guestFanout').create({
  spawn: function(cmd, args) { return childReaper.spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] }); },
  db: db,
  logger: logger,
  inputUrl: function(roomId) { return 'rtmp://127.0.0.1:1935/live/' + roomId; },
  onUpdate: function(roomId, userId) { emitCoStream(roomId, userId); }
});
// Channel lending (lib/channelLend.js): hosts, co-hosts and room/panel admins
// lend their own saved channels to the show. Keys stay in each lender's vault.
function _roomTitleOf(roomId) {
  var r = rooms.get(roomId); if (!r) return null;
  if (r.streamTitle) return r.streamTitle;
  var hs = r.hostSocketId && io.sockets.sockets.get(r.hostSocketId);
  return hs && hs.data.username ? hs.data.username + '’s show' : null;
}
var channelLend = require('./lib/channelLend').create({ db: db, roomTitle: function(id) { return _roomTitleOf(id); } });
var lendThrottle = new Map();          // socketId → last lend action ts
// A loan's channel, from the lender's own vault: { ok, resolved } or { ok:false, error }.
async function _loanDest(lenderId, platform) {
  var stored = null;
  try { stored = vault.getDecryptedKey(lenderId, 'costream:' + platform); } catch (e) { stored = null; }
  if (!stored) return { ok: false, error: 'no-saved-key' };
  var dest = { platform: platform };
  if (platform === 'custom') {
    try { var sj = JSON.parse(stored); dest.rtmpUrl = sj.url; dest.streamKey = sj.key; } catch (e) { return { ok: false, error: 'no-saved-key' }; }
  } else dest.streamKey = stored;
  var r = guestFanout.resolveDest(dest, { allowHosts: COSTREAM_TEST_HOSTS });
  if (!r.ok) return { ok: false, error: r.error };
  if (r.host && COSTREAM_TEST_HOSTS.indexOf(r.host) === -1 && !(await require('./lib/guestFanout').isPublicHost(r.host))) return { ok: false, error: 'bad-url' };
  return { ok: true, resolved: { platform: platform, url: r.url, ingest: null, label: r.label, sealed: true } };
}
// Crew of a room, by socket (lenders and managers of loans).
function _roomCrew(roomId) {
  var out = [];
  io.sockets.sockets.forEach(function(s) { if (s.data.roomId === roomId && HOST_ROLES[s.data.role]) out.push(s); });
  return out;
}
// Each crew member gets the room's loans; the lender's own rows say "yours".
function emitLoans(roomId) {
  var loans = channelLend.forRoom(roomId).map(function(l) {
    var sess = guestFanout.list(roomId, 'loan:' + l.id)[0];
    return Object.assign(l, { sending: sess ? { status: sess.status, liveAt: sess.liveAt, restarts: sess.restarts } : null });
  });
  _roomCrew(roomId).forEach(function(s) {
    s.emit('lend:room', { roomId: roomId, loans: loans.map(function(l) { return Object.assign({}, l, { mine: String(s.data.userId) === l.lenderId, lenderId: undefined }); }) });
  });
}
// Keep every approved loan of a live room sending. Called on changes and every 10 s.
var _loanBusy = new Set();
async function syncLoans(roomId) {
  if (_loanBusy.has(roomId)) return;
  var room = rooms.get(roomId);
  if (!room || !room.isLive || !_programFeedOn(roomId) || roomState.get(roomId, 'coStream').value === false) return;
  _loanBusy.add(roomId);
  try {
    var changed = false;
    var list = channelLend.approved(roomId);
    for (var i = 0; i < list.length; i++) {
      var l = list[i];
      var sess = guestFanout.list(roomId, 'loan:' + l.id)[0];
      if (sess && sess.status === 'failed') { channelLend.fail(l.id, sess.lastError ? 'the channel refused the stream' : null); guestFanout.stop(roomId, 'loan:' + l.id, null, 'failed'); changed = true; continue; }
      if (sess) continue;
      var d = await _loanDest(l.lender_id, l.platform);
      if (!d.ok) { channelLend.fail(l.id, d.error === 'no-saved-key' ? 'saved key missing' : 'saved key no longer valid'); changed = true; continue; }
      if (!rooms.has(roomId) || !rooms.get(roomId).isLive) break;
      var res = guestFanout.start(roomId, 'loan:' + l.id, l.lender_name, [d.resolved]);
      if (!res.ok) { channelLend.fail(l.id, res.error === 'room-limit' ? 'room is at its co-stream limit' : res.error); }
      else channelLend.note(l.id, 'sending');
      changed = true;
    }
    if (changed) emitLoans(roomId);
  } catch (e) { logger.warn('[lend] sync: ' + e.message); }
  finally { _loanBusy.delete(roomId); }
}
setInterval(function() {
  try { channelLend.roomsWithApproved().forEach(function(r) { if (rooms.has(r)) syncLoans(r); }); } catch (e) { /* next time */ }
}, 10000).unref();
function _endLoan(roomId, loanId) { guestFanout.stop(roomId, 'loan:' + loanId, null, 'loan ended'); }
var costreamThrottle = new Map();      // socketId → last start ts
var costreamCheckThrottle = new Map(); // socketId → last pre-flight check ts
// Dev/E2E only: let a custom destination point at a local RTMP server.
var COSTREAM_TEST_HOSTS = process.env.NODE_ENV === 'production' ? [] :
  String(process.env.COSTREAM_ALLOW_HOSTS || '').split(',').map(function(h) { return h.trim(); }).filter(Boolean);
var _bridgeRefreshTimers = new Map();  // roomId → debounce timer

// The room's program feed is on the media server at live/<roomId> either from
// the in-app go-live bridge or from an outside encoder (OBS over RTMP). Guest
// Destinations re-push that feed, so either source works.
function _programFeedOn(roomId) {
  return bridge.isBridged(roomId) || require('./lib/ingestStatus').read(roomId).connected;
}
// Keep the RTMP-connected state true to MediaMTX during long OBS sessions
// (lib/ingestStatus.js refresh).
setInterval(function() {
  require('./lib/ingestStatus').refresh(function() { return require('./lib/mtxPaths').listPaths(); }, { always: rooms.size > 0 })
    .catch(function(e) { logger.warn('[ingest] refresh failed: ' + e.message); });
}, 15000).unref();

function emitCoStream(roomId, userId) {
  if (userId && String(userId).indexOf('loan:') === 0) { emitLoans(roomId); userId = null; }
  var all = guestFanout.list(roomId);
  if (userId) {
    io.to('user:' + userId).emit('costream:update', { roomId: roomId, sessions: all.filter(function(x) { return x.userId === userId; }) });
  }
  io.sockets.sockets.forEach(function(s) {
    // Hosts see each guest's channels and seal, not their ingest server (that's the guest's own).
    if (s.data.roomId === roomId && HOST_ROLES[s.data.role]) s.emit('costream:room', { roomId: roomId, sessions: all.map(function(x) { return String(s.data.userId) === x.userId ? x : Object.assign({}, x, { ingest: null }); }) });
  });
}

// Program feed = the host browser's composite of the whole stage (video grid
// + mixed audio), produced with appData.source 'program'. The RTMP bridge
// prefers it over the host's camera so platform fanouts AND every guest's
// destinations carry the full show.
function pickBridgeProducers(roomId, hostGuestId) {
  var all = mediasoup.getRoomProducers(roomId);
  // Only the broadcasting host's own composite counts (a co-host can't hijack it).
  var prog = all.filter(function(p) { return p.appData && p.appData.source === 'program' && p.guestId === hostGuestId; });
  var pv = prog.filter(function(p) { return p.kind === 'video'; })[0];
  var pa = prog.filter(function(p) { return p.kind === 'audio'; })[0];
  if (pv) return { audio: pa ? pa.producerId : null, video: pv.producerId, source: 'program' };
  var cam = all.filter(function(p) { return p.guestId === hostGuestId && !(p.appData && (p.appData.source === 'program' || p.appData.source === 'audio-stage')); });
  var camV = cam.filter(function(p) { return p.kind === 'video'; });
  var cv = camV.filter(function(p) { return !(p.appData && p.appData.source === 'screen'); })[0] || camV[0];
  var ca = cam.filter(function(p) { return p.kind === 'audio'; })[0];
  if (cv || ca) return { audio: ca ? ca.producerId : null, video: cv ? cv.producerId : null, source: 'camera' };
  // OBS-only show: the host publishes over WHIP and has no browser camera.
  var obs = all.filter(function(p) { return p.appData && p.appData.source === 'whip' && p.appData.ownerId === hostGuestId; });
  var ov = obs.filter(function(p) { return p.kind === 'video'; })[0];
  var oa = obs.filter(function(p) { return p.kind === 'audio'; })[0];
  if (!ov && !oa) return null;
  return { audio: oa ? oa.producerId : null, video: ov ? ov.producerId : null, source: 'whip' };
}

function refreshBridge(roomId) {
  if (_bridgeRefreshTimers.has(roomId)) clearTimeout(_bridgeRefreshTimers.get(roomId));
  _bridgeRefreshTimers.set(roomId, setTimeout(function() {
    _bridgeRefreshTimers.delete(roomId);
    var room = rooms.get(roomId);
    if (!room || !room.isLive) return;
    var want = pickBridgeProducers(roomId, room.hostGuestId || room.hostUserId);
    var cur = bridge.getProducerIds(roomId);
    if (want && cur && cur.audio === want.audio && cur.video === want.video) return;
    bridge.stopBridge(roomId).then(function() {
      if (!want || !rooms.has(roomId)) return;
      return bridge.startBridge(roomId, { audio: want.audio, video: want.video }).then(function() {
        room.programSource = want.source;
        // The host's feed is back: platform fan-outs that gave up meanwhile resume.
        if (rtmp.resumeFanout(roomId)) logger.info('[program] platform fan-out resumed', { roomId: roomId });
        io.sockets.sockets.forEach(function(s) {
          if (s.data.roomId === roomId && HOST_ROLES[s.data.role]) s.emit('program-feed', { source: want.source });
        });
      });
    }).catch(function(err) { logger.error('[program] bridge refresh failed: ' + err.message); });
  }, 800));
}

// Host media changed (re-publish, close, disconnect): re-point the bridge.
// Cheap when nothing changed — refreshBridge compares producer ids first.
function maybeRefreshForHost(roomId, guestId) {
  var room = roomId ? rooms.get(roomId) : null;
  if (room && room.isLive && guestId && guestId === (room.hostGuestId || room.hostUserId)) refreshBridge(roomId);
}

function withoutProgram(list) {
  // Audio Stage voices are heard through the stage tab, never as tiles.
  return list.filter(function(p) { return !(p.appData && (p.appData.source === 'program' || p.appData.source === 'audio-stage')); });
}

// Big rooms: things only the crew shows (presence bar, bot log) go to the
// crew's sockets, not to every viewer. With 2,000 viewers the full presence
// list to everyone was ~4M entries a second while people joined.
function _crewSockets(roomId) {
  var sids = io.sockets.adapter.rooms.get(roomId);
  var out = [];
  if (!sids) return out;
  sids.forEach(function(sid) {
    var s = io.sockets.sockets.get(sid);
    if (s && (HOST_ROLES[s.data.role] || s.data.role === 'producer')) out.push(sid);
  });
  return out;
}
function emitToCrew(roomId, ev, payload) {
  var sids = _crewSockets(roomId);
  if (sids.length) io.to(sids).emit(ev, payload);
}
function scheduleRoster(roomId) {
  if (!roomId || _rosterTimers.has(roomId)) return;
  _rosterTimers.set(roomId, setTimeout(function() {
    _rosterTimers.delete(roomId);
    // Viewers don't show it (they can still ask with presence:get).
    emitToCrew(roomId, 'presence:roster', { users: presence.roster(roomId), ts: Date.now() });
  }, 250));
}
// Viewer counts: at most one room-wide update per second, however fast people join.
var _countTimers = new Map();
function scheduleViewerCount(roomId) {
  if (!roomId || _countTimers.has(roomId)) return;
  _countTimers.set(roomId, setTimeout(function() {
    _countTimers.delete(roomId);
    var r = rooms.get(roomId);
    if (r) io.volatile.to(roomId).emit('viewer-count', { count: getViewerCount(r) });
  }, 1000));
}
setInterval(function() { presence.expiredRooms(Date.now()).forEach(scheduleRoster); }, 2000).unref();

// Legacy event write-through: old UI and new state stay in step.
function stateTouch(roomId, key, value, by) {
  var r = roomState.touch(roomId, key, value, by || null);
  if (r) io.to(roomId).emit('state:changed', { key: key, entry: r.entry, v: r.v });
}

// A successful state:patch also emits the legacy event so existing clients render it.
function applyLegacyState(roomId, key, value, socket) {
  var who = socket.data.username || 'Host';
  var ts = Math.floor(Date.now() / 1000);
  if (key === 'chyron') {
    if (value) {
      var c = { roomId: roomId, text: value.text, subtitle: value.subtitle, type: value.type, color: value.color };
      chyrons.set(roomId, c);
      io.to(roomId).emit('chyron-update', c);
    } else {
      chyrons.delete(roomId);
      io.to(roomId).emit('chyron-clear', { roomId: roomId, ts: ts });
    }
  } else if (key === 'ticker') {
    if (value) { tickerState.set(roomId, { text: value.text }); io.to(roomId).emit('ticker', { active: true, text: value.text, from: who }); }
    else { tickerState.delete(roomId); io.to(roomId).emit('ticker', { active: false }); }
  } else if (key === 'brb') {
    if (value) { brbState.set(roomId, { msg: value.msg, ts: ts }); io.to(roomId).emit('brb', { active: true, msg: value.msg, from: who, ts: ts }); }
    else { brbState.delete(roomId); io.to(roomId).emit('brb', { active: false }); }
  } else if (key === 'goal') {
    if (value) { streamGoals.set(roomId, value); io.to(roomId).emit('stream-goal-set', Object.assign({ roomId: roomId }, value)); }
    else { streamGoals.delete(roomId); io.to(roomId).emit('stream-goal-clear', { roomId: roomId }); }
  } else if (key === 'stageLocked') {
    var lr = getRoom(roomId);
    lr.stageLocked = value;
    io.to(roomId).emit('stage-lock-update', { locked: value });
  } else if (key === 'pinned') {
    if (value) {
      var pr = rooms.get(roomId);
      var pg = pr && pr.guests ? pr.guests.get(value) : null;
      var pname = pg && pg.username ? pg.username : '';
      spotlightState.set(roomId, { guestId: value, username: pname });
      io.to(roomId).emit('spotlight-guest', { guestId: value, username: pname });
    } else {
      spotlightState.delete(roomId);
      io.to(roomId).emit('spotlight-end');
    }
  }
  if (key === 'coStream' && value === false) guestFanout.stopRoom(roomId, 'turned off by host');
  // 'layout' has no legacy event: clients read it from state:changed.
}
// Close every producer a user has in a room (used when they leave the stage).
var panelMode = require('./lib/panelMode');
var _panelTimers = new Map(); // roomId -> question-seat timer
function _stageCount(room) { var ids = new Set(); room.guests.forEach(function(g) { ids.add(g.guestId); }); return ids.size; }
function _panelPush(roomId, room) { if (room) io.to(roomId).emit('panel-mode', panelMode.publicState(room, _stageCount(room))); }
// The question seat is over (time up, host ended it, or panel off): back to watching.
function _panelEndAsk(roomId, room, reason, userId) {
  var t = _panelTimers.get(roomId);
  if (t) { clearTimeout(t); _panelTimers.delete(roomId); }
  var a = panelMode.endAsk(room, userId);
  if (!a) return null;
  if (stageQueue.isOnStage(room, a.userId)) {
    backstage.forget(room, a.userId);
    stageQueue.demote(_stageCtx, roomId, room, a.userId);
    guestFanout.stop(roomId, a.userId, null, 'question time over');
  }
  io.to('user:' + a.userId).emit('panel-ask-ended', { reason: reason });
  _panelPush(roomId, room);
  return a;
}
var _stageCtx = { panelLimit: function(room) { return panelMode.limit(room); }, io: io, canBroadcast: function(u) { return !_broadcastBlock(u); }, stageLimit: function(room) { return room && room.hostUserId ? billing.limit(room.hostUserId, 'stageGuests') : Infinity; }, stageNote: function(room, n) { if (room && room.hostUserId) billing.note(room.hostUserId, 'stageGuests', n); }, addUserSocket: addUserSocket, buildGuestList: buildGuestList, closeProducersOf: function(u, r) { return _stageCloseProducers(u, r); }, emitRoster: emitRoster, emitAboutGuest: emitAboutGuest,
  // Joining on camera after the show ended: you get the stage again.
  afterPromote: function(roomId, room, userId) { if (!backstage.afterShow(room)) return; var mine = []; room.guests.forEach(function(g, sid) { if (g.guestId === userId) mine.push(sid); }); _sendStageTo(roomId, room, mine); } };
function _stageCloseProducers(userId, roomId) {
  var ids = mediasoup.getProducerIdsByGuest(userId, roomId) || [];
  ids.forEach(function(pid) { producerOwners.delete(pid); mediasoup.closeProducer(pid); });
  // Direct mode: their browser stops sending (p2p:stop) and watchers drop the tiles.
  var room = rooms.get(roomId);
  if (p2pRelay.isP2P(room) && room.userSockets && room.userSockets.get(userId)) {
    room.userSockets.get(userId).forEach(function(sid) {
      var f = p2pRelay.forgetSocket(room, sid);
      if (f.removed.length) io.to(sid).emit('p2p:stop');
      f.peers.forEach(function(peer) { io.to(peer).emit('p2p:peer-left', { peer: sid }); });
      ids = ids.concat(f.removed);
    });
  }
  return ids;
}
var pendingJoinRequests = new Map();  // roomId → Map<guestId, { username, ts }> for locked-stage join requests
var qaAnsweringState    = new Map();  // roomId → { id, username, text } when host is answering a Q&A question
var pkMatchmakeQueue    = new Map();  // type → [{ socketId, userId, username, roomId, ts }]
var pollVoteThrottle    = new Map();  // socketId → lastPollVoteTs ms (500ms throttle)
var vsVoteThrottle      = new Map();  // socketId → lastVsVoteTs ms (500ms throttle)
var qaUpvoteThrottle    = new Map();  // socketId → lastQaUpvoteTs ms (500ms throttle)
var judgeScoreThrottle  = new Map();  // userId → lastJudgeScoreTs ms (500ms throttle)
var pkVotes             = new Map();  // roomId → { voters: Map<userId, side>, challenger: 0, defender: 0 }
var roomAnalytics       = new Map();  // roomId → { viewerHistory:[], msgCounts:{}, sessionEarnings:0, peak:0 }
var activePolls         = new Map();  // roomId → { id, question, options, votes:{}, totalVotes, endsAt, timer }
var stageRooms          = new Map();  // roomId → { speakers:[], listeners:[] }
var loveCounts          = new Map();  // roomId → total love count
var loveEarnings        = new Map();  // roomId → { creator: microcents, platform: microcents }
var giftLeaderboards    = new Map();  // roomId → [{username, totalCents}] top 10
var triviaRooms         = new Map();  // roomId → { question, options:[{text}], answers:Map<socketId,idx>, correctIdx, timer, active }
var pollRooms           = new Map();  // roomId → { id, question, options:[string], votes:Map<optionStr,count>, voters:Set<userId>, endsAt, timer }
var viewerAlertSnapshot = new Map();  // roomId → { count, ts } — baseline for host-alert engagement checks
var shieldedGuests      = new Map();  // roomId+':'+guestId → expiresTs (unix sec)
var bracketUpdates         = new Map();  // roomId → Array<{round,matchId,score,status,winner}> (last 20)
var modRulesState          = new Map();  // roomId → { links, slow, ... } active guardian rules
var pendingPowerPlays      = new Map();  // playId → { data, socketId, approvalTimer }
var powerPlayThrottle      = new Map();  // userId → lastTs ms (2s throttle)
var captionLog = require('./lib/captionLog').create();
// AI keys the show's crew lent (lib/aiKeyLend.js): AURA and OBS captions use them first.
var aiKeys = require('./lib/aiKeyLend').create({ db: db, vault: vault, hostOf: function(roomId) { var r = rooms.get(roomId); return r ? r.hostUserId : null; }, roomTitle: function(id) { return _roomTitleOf(id); } });
// A use that reaches a lender's limit ends the loan: tell the crew.
function _aiUsed(loanId, ok, status, feature) {
  var r = aiKeys.used(loanId, ok, status, feature);
  if (r && r.ended) { try { _roomCrew(r.roomId).forEach(function(s) { s.emit('aikey:changed', { roomId: r.roomId }); }); } catch (e) { /* next refresh */ } }
}
notebookMedia = require('./lib/notebookMedia').create({
  db: db, notebook: showNotebook, remix: showRemix, aiKeys: aiKeys, vault: vault, logger: logger,
  dir: path.join(require('path').dirname(DB_PATH), 'notebook-media'),
  publicBase: process.env.PUBLIC_API_URL || (process.env.NODE_ENV === 'production' ? 'https://api.seewhylive.online' : ''),
  liveRoomsOf: function(u) { var out = []; rooms.forEach(function(r, id) { if (r && String(r.hostUserId || '') === u && r.isLive) out.push(id); }); return out; },
  resolveHost: function(h) { return require('dns').promises.lookup(h, { all: true }).then(function(a) { return a.map(function(x) { return x.address; }); }); },
});
aura.setKeyResolver(function(roomId) { return aiKeys.keyFor(roomId, 'openrouter', 'aura'); }, function(id, ok, status) { _aiUsed(id, ok, status, 'aura'); });
// AURA as a talking AI co-host: listens through captions, answers when asked.
var auraCohost = require('./lib/auraCohost').create({
  llm: require('./llm').getClient(),
  keyFor: function(roomId) { return aiKeys.keyFor(roomId, 'openrouter', 'cohost'); },
  used: function(loanId, ok, status) { _aiUsed(loanId, ok, status, 'cohost'); },
  emit: function(roomId, ev, payload) { io.to(roomId).emit(ev, payload); },
  logger: logger,
  // Its lines go in the room's transcript, marked as AI.
  onLine: function(roomId, text) { try { captionLog.add(roomId, { text: 'AURA (AI): ' + text, silent: true }); } catch (e) { /* ignore */ } }
});
// Per-broadcast analytics (lib/broadcastStats.js): one minute sample per live
// room, with the host's video bitrate and score from mediasoup.
var broadcastStats = require('./lib/broadcastStats').create({ db: db });
app.locals.broadcastStats = broadcastStats; // routes/sponsorKit.js (media kit audience)
// Stamps workspace_id on rooms, broadcasts and earnings (lib/workspaceData.js).
var workspaceData = require('./lib/workspaceData').create({ db: db, service: _workspaceService, broadcastStats: broadcastStats, logger: logger, isPgUp: pgDb.isPgUp });
app.locals.workspaceData = workspaceData;
app.locals.contentPlan = require('./lib/contentPlan').create({ db: db });
app.locals.workspaceGoals = require('./lib/workspaceGoals').create({ db: db });
if (process.env.NODE_ENV !== 'test') workspaceData.start();
var sponsorLinks = require('./lib/sponsorLinks').create({ db: db });
var _sponsorLinkRoutes = require('./sponsorLinkRoutes')(sponsorLinks, broadcastStats);
app.use('/api/sponsor-links', _sponsorLinkRoutes.manage);
app.use('/api/sponsor-live', _sponsorLinkRoutes.view);
app.use('/api/broadcast-stats', require('./broadcastStatsRoutes')(broadcastStats, function() { return app.locals.billing; }));
var _bsHealth = new Map(); // roomId → last { kbps, score }
setInterval(function() {
  broadcastStats.tick(function(roomId) { return _bsHealth.get(roomId) || null; });
  // Refresh health for the next tick: stats are async, the tick is not.
  rooms.forEach(function(r, roomId) {
    if (!broadcastStats.isLive(roomId) || !r.hostUserId) { _bsHealth.delete(roomId); return; }
    var pids = mediasoup.getProducerIdsByGuest(r.hostUserId, roomId).filter(function(pid) { var i = mediasoup.getProducerInfo(pid); return i && i.kind === 'video'; });
    Promise.all(pids.map(function(pid) { var p = mediasoup.getProducerObject(pid); return p ? p.getStats().catch(function() { return []; }) : []; }))
      .then(function(lists) { _bsHealth.set(roomId, require('./lib/broadcastStats').healthFromStats(lists)); })
      .catch(function() {});
  });
}, 60000).unref();

var captionTranslate = require('./lib/captionTranslate').create({
  translate: function(text, lang) { return translation.translateTo(text, lang); },
  available: function() { return !!process.env.DEEPL_API_KEY; }
});
var streamCaptionThrottle  = new Map();  // socketId → lastStreamCaptionTs ms (500ms throttle)
var soundFxThrottle        = new Map();  // socketId → lastSoundFxTs ms (500ms throttle)
var pkStartThrottle        = new Map();  // socketId → lastPkStartTs ms (2000ms throttle)
var watchPartyThrottle     = new Map();  // socketId → lastWatchPartyTs ms (250ms throttle)
var auraTriggerThrottle    = new Map();  // socketId → lastAuraTriggerTs ms (2000ms throttle)
var botMsgThrottle         = new Map();  // socketId → lastBotMsgTs ms (500ms throttle)
var streamInfoThrottle     = new Map();  // socketId → lastStreamInfoTs ms (1000ms throttle)
var analyticsPingThrottle  = new Map();  // userId   → lastAnalyticsPingTs ms (5000ms throttle)

// Prune stale throttle map entries every 5 minutes to prevent unbounded growth
// from unauthenticated connections (each reconnect gets a fresh anon key).
// 300 000 ms >> the longest throttle window (60 s) so live entries are unaffected.
var _THROTTLE_PRUNE_MS = 300000;
setInterval(function() {
  var _cut = Date.now() - _THROTTLE_PRUNE_MS;
  [viewerReactThrottle, sendGiftThrottle, qaQuestionThrottle, loveThrottle,
   audioChunkThrottle, collabThrottle, superChatThrottle, subscribeThrottle,
   merchOrderThrottle, updateUsernameThrottle, handRaiseThrottle, speakingThrottle,
   chatMsgThrottle, pollVoteThrottle, vsVoteThrottle, qaUpvoteThrottle,
   judgeScoreThrottle, slowModeUserTs, pinChatThrottle, watchHeartbeatThrottle,
   chyronThrottle, overlayThrottle, bracketThrottle, triviaStartThrottle,
   _aiChatThrottle, _translateThrottle, _summarizeThrottle, powerPlayThrottle,
   streamCaptionThrottle, soundFxThrottle, pkStartThrottle, watchPartyThrottle,
   auraTriggerThrottle, botMsgThrottle, streamInfoThrottle, analyticsPingThrottle].forEach(function(m) {
    m.forEach(function(ts, k) { if (ts < _cut) m.delete(k); });
  });
}, 5 * 60 * 1000).unref();

var REVENUE_MILESTONES_CENTS = [1000, 2500, 5000, 10000, 25000, 50000]; // $10,$25,$50,$100,$250,$500

function getAnalytics(roomId) {
  if (!roomAnalytics.has(roomId)) {
    roomAnalytics.set(roomId, { viewerHistory: [], msgCounts: {}, sessionEarnings: 0, peak: 0 });
  }
  return roomAnalytics.get(roomId);
}

function endTrivia(roomId) {
  var trivia = triviaRooms.get(roomId);
  if (!trivia) return;
  if (trivia.timer) { clearTimeout(trivia.timer); trivia.timer = null; }
  trivia.active = false;
  var tally = trivia.options.map(function(_, i) { return 0; });
  var correct = [];
  var wrong   = [];
  trivia.answers.forEach(function(entry) {
    if (entry.idx >= 0 && entry.idx < tally.length) tally[entry.idx]++;
    if (entry.idx === trivia.correctIdx) {
      correct.push(entry.username);
    } else {
      wrong.push(entry.username);
    }
  });
  var results = {
    roomId:     roomId,
    question:   trivia.question,
    options:    trivia.options.map(function(o, i) { return { text: o.text, votes: tally[i] }; }),
    correctIdx: trivia.correctIdx,
    correct:    correct.slice(0, 20),
    wrong:      wrong.slice(0, 20),
    total:      trivia.answers.size
  };
  io.to(roomId).emit('trivia-results', results);
  triviaRooms.delete(roomId);
}

// Helper: serialize a poll (Set<socketId> votes → plain counts)
function serializePoll(poll) {
  var total = 0;
  var opts = poll.options.map(function(o) {
    total += o.votes.size;
    return { text: o.text, votes: o.votes.size };
  });
  return { id: poll.id, question: poll.question, options: opts, totalVotes: total, active: poll.active, createdAt: poll.createdAt };
}

// Helper: serialize a VS poll
function serializeVs(vp) {
  var a = vp.votesA.size;
  var b = vp.votesB.size;
  var total = a + b;
  return {
    id: vp.id, sideA: vp.sideA, sideB: vp.sideB,
    votesA: a, votesB: b, totalVotes: total,
    pctA: total > 0 ? Math.floor(a / total * 100) : 50,
    pctB: total > 0 ? Math.floor(b / total * 100) : 50,
    active: vp.active, endsAt: vp.endsAt, createdAt: vp.createdAt
  };
}

// Helper: serialize judge roster for a room
function serializeJudges(roomId) {
  var roster = judgeRosters.get(roomId);
  if (!roster) return [];
  var out = [];
  roster.forEach(function(j) {
    var total = j.scores.reduce(function(s, x) { return s + x.score; }, 0);
    var avg   = j.scores.length > 0 ? total / j.scores.length : null;
    out.push({
      userId:     j.userId,
      username:   j.username,
      scoreCount: j.scores.length,
      avgScore:   avg !== null ? Math.round(avg * 10) / 10 : null,
      lastScore:  j.scores.length > 0 ? j.scores[j.scores.length - 1] : null
    });
  });
  return out;
}

function getJoinStateForRoom(roomId) {
  var state = { chatHistory: [], activePoll: null, activeVsPoll: null, judges: [], sessionRevenueCents: 0, giftLeaderboard: [], pinnedMessage: null, slowMode: 0 };
  try {
    var rows = db.prepare(
      'SELECT id, username, message, translated, lang, ts, reply_to, photo_id FROM chat_history WHERE room_id = ? ORDER BY ts DESC LIMIT 50'
    ).all(roomId);
    state.chatHistory = chatReply.attach(db, roomId, rows.reverse()).map(function(m) { return _chatPhotoHistoryRow(m, roomId); });
  } catch(e) { logger.warn('[getJoinState] chat: ' + e.message); }
  // Late joiners see the "transcribed for the host" notice too.
  var _tjRoom = rooms.get(roomId);
  state.transcribing = !!(_tjRoom && _tjRoom.transcribing);
  state.stageTranscribe = _tjRoom ? _stageTxState(_tjRoom, null) : { on: false, allowed: [], mine: false };
  var poll = polls.get(roomId);
  if (poll && poll.active) state.activePoll = serializePoll(poll);
  // Also seed the newer activePolls system (poll-create events)
  var activePoll2 = activePolls.get(roomId);
  if (activePoll2 && !state.activePoll) {
    var _ap2Counts = {};
    Object.keys(activePoll2.votes).forEach(function(k) { var o = activePoll2.votes[k]; _ap2Counts[o] = (_ap2Counts[o] || 0) + 1; });
    state.activePoll = { id: activePoll2.id, question: activePoll2.question, options: activePoll2.options, votes: _ap2Counts, totalVotes: activePoll2.totalVotes, endsAt: activePoll2.endsAt, active: true };
  }
  var vp = vsPolls.get(roomId);
  if (vp && vp.active) state.activeVsPoll = serializeVs(vp);
  state.judges = serializeJudges(roomId);
  state.sessionRevenueCents = sessionRevenue.get(roomId) || 0;
  state.giftLeaderboard = (giftLeaderboards.get(roomId) || []).slice(0, 10);
  state.pinnedMessage   = pinnedMessages.get(roomId) || null;
  state.slowMode        = slowModeSeconds.get(roomId) || 0;
  state.chatPaused      = chatPaused.has(roomId);
  state.roomLinks       = roomLinks.list(roomId);
  state.shop            = liveShop.view(roomId);
  // 💬 The host's WhatsApp / Telegram communities and Telegram alerts link.
  try { state.hostMessengers = _hostMessengers(_whipHostOf(roomId)); } catch (e) { state.hostMessengers = null; }
  state.streamGoal      = streamGoals.get(roomId) || null;
  var _isLiveRoom = rooms.get(roomId);
  state.isLive          = !!(_isLiveRoom && _isLiveRoom.isLive);
  state.liveStartedAt   = (state.isLive && _isLiveRoom.liveStartedAt) ? _isLiveRoom.liveStartedAt : 0;
  state.streamTitle     = (state.isLive && _isLiveRoom.streamTitle) ? _isLiveRoom.streamTitle : '';
  state.audioOnly       = roomAudioOnly.has(roomId);
  state.privateMode     = roomPrivateMap.has(roomId);
  state.followersOnly   = followersGate.isOn(roomId);
  state.subscriberOnly  = subOnlyRooms.has(roomId);
  var _qaMap = qaQueues.get(roomId);
  if (_qaMap && _qaMap.size > 0) {
    var _qaArr = [];
    _qaMap.forEach(function(item) { _qaArr.push({ id: item.id, username: item.username, text: item.text, upvotes: item.upvotes || 0 }); });
    _qaArr.sort(function(a, b) { return b.upvotes - a.upvotes; });
    state.qaQueue = _qaArr.slice(0, 100);
  }
  return state;
}

// Emit ephemeral room state (chyron, subscriber-only, active trivia) to a single joining socket
function seedEphemeralState(socketId, roomId) {
  var _pnRoom = rooms.get(roomId);
  if (panelMode.isOn(_pnRoom)) io.to(socketId).emit('panel-mode', panelMode.publicState(_pnRoom, _stageCount(_pnRoom)));
  var _chyron = chyrons.get(roomId);
  if (_chyron && _chyron.text) io.to(socketId).emit('chyron-update', _chyron);
  if (subOnlyRooms.has(roomId)) io.to(socketId).emit('subscriber-only-changed', { enabled: true, ts: Math.floor(Date.now() / 1000) });
  var _brb = brbState.get(roomId);
  if (_brb) io.to(socketId).emit('brb', { active: true, msg: _brb.msg, from: '', ts: _brb.ts });
  if (roomAudioOnly.has(roomId))  io.to(socketId).emit('room-audio-only', { enabled: true });
  if (roomPrivateMap.has(roomId)) io.to(socketId).emit('room-private',    { enabled: true });
  var _tl = roomDoor.labels(roomId);
  if (Object.keys(_tl).length) io.to(socketId).emit('tile-labels', _tl);
  if (followersGate.isOn(roomId)) io.to(socketId).emit('room-followers-only', { enabled: true });
  var _pw = roomPaywallMap.get(roomId);
  if (_pw) io.to(socketId).emit('room-paywall', { enabled: true, amountCents: _pw.amountCents });
  var _trivia = triviaRooms.get(roomId);
  if (_trivia && _trivia.active) {
    var _msRem = Math.max(0, (_trivia.durationMs || 20000) - (Date.now() - (_trivia.startTs || Date.now())));
    if (_msRem > 2000) {
      io.to(socketId).emit('trivia-question', {
        roomId:    roomId,
        question:  _trivia.question,
        options:   _trivia.options.map(function(o) { return { text: o.text }; }),
        durationMs: _msRem
      });
    }
  }
  var _activePoll = pollRooms.get(roomId);
  if (_activePoll && Date.now() < _activePoll.endsAt) {
    io.to(socketId).emit('poll-start', { id: _activePoll.id, question: _activePoll.question, options: _activePoll.options, votes: _activePoll.votes, endsAt: _activePoll.endsAt });
  }
  var _activeGoal = streamGoals.get(roomId);
  if (_activeGoal) {
    io.to(socketId).emit('stream-goal-set', { roomId: roomId, type: _activeGoal.type, target: _activeGoal.target, label: _activeGoal.label });
  }
  var _pk = pkBattleState.get(roomId);
  if (_pk) {
    var _pkElapsed = Date.now() - (_pk.startTs || Date.now());
    var _pkRemaining = Math.max(0, (_pk.duration || 300) - Math.floor(_pkElapsed / 1000));
    if (_pkRemaining > 5) {
      io.to(socketId).emit('pk-start', { challenger: _pk.challenger, defender: _pk.defender, duration: _pkRemaining });
      if (_pk.challengerVotes > 0 || _pk.defenderVotes > 0) {
        io.to(socketId).emit('pk-vote-update', { challengerVotes: _pk.challengerVotes, defenderVotes: _pk.defenderVotes });
      }
    }
  }
  var _ss = screenShareState.get(roomId);
  if (_ss) io.to(socketId).emit('screen-share-active', Object.assign({ roomId: roomId }, _ss));
  var _qaA = qaAnsweringState.get(roomId);
  if (_qaA) io.to(socketId).emit('qa-answering', _qaA);
  var _stage = stageRooms.get(roomId);
  if (_stage && (_stage.speakers.length > 0 || _stage.listeners.length > 0)) {
    io.to(socketId).emit('audio-stage-state', { speakers: _stage.speakers, listeners: _stage.listeners });
  }
  var _room = rooms.get(roomId);
  if (_room && (_room.streamTitle || _room.streamCategory)) {
    io.to(socketId).emit('stream-info', {
      title:    _room.streamTitle    || '',
      category: _room.streamCategory || '',
      desc:     '',
      ts:       Math.floor(Date.now() / 1000)
    });
  }
  if (_room && _room.watchParty) {
    io.to(socketId).emit('watch-party-started', { ts: Math.floor(Date.now() / 1000) });
    if (_room.watchParty.url || _room.watchParty.videoId) {
      io.to(socketId).emit('watch-party-url', { videoId: _room.watchParty.videoId || null, url: _room.watchParty.url || '', type: _room.watchParty.type || 'youtube', urlDomain: _room.watchParty.urlDomain || '' });
    }
    var _wpPos = _room.watchParty.position || 0;
    if (_room.watchParty.playing && _room.watchParty.ts) {
      _wpPos = Math.min(_wpPos + (Date.now() - _room.watchParty.ts) / 1000, 86400);
    }
    io.to(socketId).emit('watch-party-sync', { videoId: _room.watchParty.videoId || null, url: _room.watchParty.url || '', type: _room.watchParty.type || 'youtube', playing: !!_room.watchParty.playing, position: _wpPos, timestamp: Date.now() });
  }
  if (_room && _room.watchPartyBg) {
    io.to(socketId).emit('watch-party-bg-changed', { roomId: roomId, presetId: _room.watchPartyBg.presetId, customUrl: _room.watchPartyBg.customUrl || null });
  }
  if (_room && _room.panelBg) {
    io.to(socketId).emit('panel:stage_background_changed', { roomId: roomId, presetId: _room.panelBg.presetId, customUrl: _room.panelBg.customUrl || null });
  }
  var _loveTotal = loveCounts.get(roomId) || 0;
  if (_loveTotal > 0) io.to(socketId).emit('love-update', { roomId: roomId, total: _loveTotal });
  var _ls = liveSyncState.get(roomId);
  if (_ls && _ls.enabled) io.to(socketId).emit('livesync-state', { roomId: roomId, enabled: true, delayMs: _ls.delayMs || 0, viewerCount: 0 });
  var _ov = overlays.get(roomId);
  if (_ov) io.to(socketId).emit('overlay-update', { overlay: _ov });
  var _rxns = chatReactions.get(roomId);
  if (_rxns && _rxns.size > 0) {
    _rxns.forEach(function(msgRxns, msgId) {
      var serialized = {};
      msgRxns.forEach(function(set, em) { if (set.size > 0) serialized[em] = set.size; });
      if (Object.keys(serialized).length > 0) io.to(socketId).emit('chat-react-update', { msgId: msgId, reactions: serialized });
    });
  }
  // Seed new activePolls system to PollOverlay (poll-start for late joiners)
  var _ap2 = activePolls.get(roomId);
  if (_ap2) {
    var _ap2Counts = {};
    Object.keys(_ap2.votes).forEach(function(k) { var o = _ap2.votes[k]; _ap2Counts[o] = (_ap2Counts[o] || 0) + 1; });
    io.to(socketId).emit('poll-start', { id: _ap2.id, question: _ap2.question, options: _ap2.options, votes: _ap2Counts, totalVotes: _ap2.totalVotes, endsAt: _ap2.endsAt });
  }
  // Seed stage lock state
  if (_room && _room.stageLocked) io.to(socketId).emit('stage-lock-update', { locked: true });
  // Seed active stream goal so StreamGoalBar renders for late joiners
  var _goal = streamGoals.get(roomId);
  if (_goal && _goal.target > 0) {
    io.to(socketId).emit('stream-goal-set', { roomId: roomId, type: _goal.type, target: _goal.target, label: _goal.label || '' });
  }
  // Seed gift leaderboard so GiftLeaderboardOverlay renders for late joiners
  var _lb = giftLeaderboards.get(roomId);
  if (_lb && _lb.length > 0) {
    io.to(socketId).emit('gift-leaderboard', { roomId: roomId, leaders: _lb.slice(0, 10) });
  }
  // Seed active sentiment poll so late joiners can vote
  var _sent = sentimentState.get(roomId);
  if (_sent && Date.now() < _sent.endTs) {
    io.to(socketId).emit('sentiment-poll', { active: true, question: _sent.question, yesCount: _sent.yesCount, noCount: _sent.noCount, endTs: _sent.endTs });
  }
  // Seed ticker so late joiners see the scrolling banner
  var _ticker = tickerState.get(roomId);
  if (_ticker) io.to(socketId).emit('ticker', { active: true, text: _ticker.text, from: '' });
  // Seed spotlight so late joiners know which guest is spotlighted
  var _spot = spotlightState.get(roomId);
  if (_spot) io.to(socketId).emit('spotlight-guest', { guestId: _spot.guestId, username: _spot.username });
  // Seed raised hands so rejoining hosts/co-hosts regain the full queue
  var _rhMap = roomRaisedHands.get(roomId);
  if (_rhMap && _rhMap.size > 0) {
    _rhMap.forEach(function(info, guestId) { io.to(socketId).emit('hand-raise', { guestId: guestId, username: info.username, ts: info.ts }); });
  }
  // Seed pending stage-join-requests so rejoining hosts/co-hosts see the locked-stage queue
  var _pjrMap = pendingJoinRequests.get(roomId);
  if (_pjrMap && _pjrMap.size > 0) {
    _pjrMap.forEach(function(info, guestId) { io.to(socketId).emit('stage-join-requested', { guestId: guestId, username: info.username }); });
  }
  // Seed running countdown timer with time remaining so late joiners see it
  var _timer = roomTimerState.get(roomId);
  if (_timer) {
    var _elapsed = Math.floor((Date.now() - _timer.startTs) / 1000);
    var _remaining = _timer.seconds - _elapsed;
    if (_remaining > 0) {
      io.to(socketId).emit('room-timer', { active: true, seconds: _remaining });
    } else {
      roomTimerState.delete(roomId);
    }
  }
  // Seed bracket updates so late joiners see the current tournament state
  var _brUpdates = bracketUpdates.get(roomId);
  if (_brUpdates && _brUpdates.length > 0) {
    _brUpdates.forEach(function(u) { io.to(socketId).emit('bracket-update', Object.assign({}, u, { roomId: roomId })); });
  }
  // Seed current mod-rules so a rejoining host/cohost GuardianTab is in sync
  var _mr = modRulesState.get(roomId);
  if (_mr && Object.keys(_mr).length > 0) {
    io.to(socketId).emit('mod-rules-updated', { rules: _mr, ts: Math.floor(Date.now() / 1000) });
  }
  // Seed current slow-mode seconds so late joiners see the correct chat delay
  var _smSeed = slowModeSeconds.get(roomId) || 0;
  if (_smSeed > 0) io.to(socketId).emit('slow-mode-update', { seconds: _smSeed });
}


// Helper: auto-trigger AURA and broadcast to room
// AURA speaks only while the room is live (never to a replay or an empty,
// ended room; the end-of-stream recap passes atEnd) and only for hosts whose
// plan includes the AI co-host (Pro and Studio, once PLAN_ENFORCEMENT is on;
// until then everyone keeps it, as with every other plan feature).
function autoAura(roomId, triggerFn, opts) {
  var _ar = rooms.get(roomId);
  if (!_ar) return;
  if (!_ar.isLive && !(opts && opts.atEnd)) return;
  var _arHost = _ar.hostUserId;
  if (_arHost && !billing.can(_arHost, 'aiCohost')) return;
  // The host's chosen personality (keyed by the host, set in the AURA tab).
  var _arKey = _arHost ? 'user:' + _arHost : undefined;
  try {
    triggerFn(function(err, text) {
      if (err || !text) return;
      io.to(roomId).emit('aura-message', { text: text, mode: aura.getMode(_arKey), ts: Math.floor(Date.now() / 1000), auto: !(opts && opts.manual) });
    }, _arKey);
  } catch(e) {
    logger.warn('[autoAura] ' + e.message);
  }
}

// Emit engagement host-alerts (surge / drop) to the room host at most once per 60s.
function checkHostAlerts(roomId, viewerCount) {
  var room4 = rooms.get(roomId);
  if (!room4 || !room4.hostUserId) return;
  var snap = viewerAlertSnapshot.get(roomId);
  var now = Date.now();
  if (!snap) {
    viewerAlertSnapshot.set(roomId, { count: viewerCount, ts: now });
    return;
  }
  var elapsed = now - snap.ts;
  if (elapsed < 60000) return;
  var prev = snap.count;
  viewerAlertSnapshot.set(roomId, { count: viewerCount, ts: now });
  if (prev <= 0) return;
  var pct = Math.round((viewerCount - prev) / prev * 100);
  if (viewerCount >= prev * 1.5 && viewerCount >= 5) {
    io.to('user:' + room4.hostUserId).emit('host-alert', { type: 'engagement_surge', pct: pct, viewers: viewerCount });
  } else if (viewerCount <= prev * 0.6 && prev >= 10) {
    io.to('user:' + room4.hostUserId).emit('host-alert', { type: 'viewers_drop', current: viewerCount, previous: prev });
  }
}

// Rooms whose show has ended (END), until the host goes live again or the room
// closes. Kept outside the room object: end-broadcast drops that object, and
// the room is made again as soon as anyone still there acts.
var _showEndedRooms = new Set();
function getRoom(roomId) {
  if (!rooms.has(roomId)) {
    rooms.set(roomId, {
      showEnded:     _showEndedRooms.has(roomId),
      viewers:       new Set(),
      guests:        new Map(),
      hostSocketId:  null,       // primary (control) host socket
      hostSocketIds: new Set(),  // all currently-connected host sockets
      hostUserId:    null,
      watchParty:    null,
      presence:      new Map(),
      netStats:      new Map(),  // socketId → { userId, rttMs, joinMs, joinedAt, at } (host-only digest)
      userSockets:   new Map()   // userId → Set<socketId> — multi-device tracking
    });
  }
  return rooms.get(roomId);
}

// ── Multi-device helpers ───────────────────────────────────────────────────

function addUserSocket(room, userId, socketId) {
  if (!userId) return;
  if (!room.userSockets) room.userSockets = new Map();
  if (!room.userSockets.has(userId)) room.userSockets.set(userId, new Set());
  room.userSockets.get(userId).add(socketId);
  liveCards.noteVisitor(room, userId);
}

// Returns true when socketId was the last connection for this userId (user fully left).
function removeUserSocket(room, userId, socketId) {
  if (!userId || !room.userSockets) return true;
  var _us = room.userSockets.get(userId);
  if (!_us) return true;
  _us.delete(socketId);
  if (_us.size === 0) { room.userSockets.delete(userId); return true; }
  return false;
}

// Builds a deduplicated guest list; guests on multiple devices appear once with deviceCount.
function buildGuestList(room) {
  var _seen = new Map();
  room.guests.forEach(function(g) {
    if (_seen.has(g.guestId)) {
      _seen.get(g.guestId).deviceCount++;
    } else {
      var _ge = { guestId: g.guestId, username: g.username, role: g.role, deviceCount: 1, hostMuted: !!(room.hostMuted && room.hostMuted.has(g.guestId)), backstage: backstage.isBackstage(room, g.guestId), audioPro: !!(room.audioPro && room.audioPro.has(g.guestId)) };
      if (g.producer) _ge.producer = true;
      if (g.avatar) _ge.avatar = g.avatar;
      if (g.viz) _ge.viz = g.viz;
      _seen.set(g.guestId, _ge);
    }
  });
  // Dropped connections inside the reconnect grace keep their tile.
  reconnectGrace.list(room).forEach(function(r) {
    if (_seen.has(r.userId)) return;
    _seen.set(r.userId, { guestId: r.userId, username: r.username, role: r.role, deviceCount: 0, reconnecting: true, reconnectUntil: r.until, hostMuted: !!(room.hostMuted && room.hostMuted.has(r.userId)), backstage: backstage.isBackstage(room, r.userId) });
  });
  if (room.whipFeeds) {
    room.whipFeeds.forEach(function(f) {
      _seen.set(f.feedId, { guestId: f.feedId, username: f.label, role: 'guest', deviceCount: 1, source: 'whip', hostMuted: !!(room.hostMuted && room.hostMuted.has(f.feedId)) });
    });
  }
  return Array.from(_seen.values());
}

// The stage as the public sees it: no backstage guests, no producers.
function publicGuestList(room) {
  return buildGuestList(room).filter(function(g) { return !g.backstage && !g.producer; });
}
// Roster to every socket in the room; backstage guests and producers only
// reach those allowed to see them (host roles and other backstage guests).
// onlySid: just that socket (a viewer who joined: the cast didn't change).
function emitRoster(roomId, room, onlySid) {
  room = room || rooms.get(roomId);
  if (!room) return;
  if (!onlySid) {
    try { _replayOnAir(roomId, room); } catch (e) { logger.warn('[replayShop] on-air: ' + e.message); }
    if (panelMode.isOn(room)) _panelPush(roomId, room); // seat count follows who is on stage
  }
  var full = buildGuestList(room);
  if (!onlySid) room._rosterSig = JSON.stringify(full);
  var _anyProducer = full.some(function(g) { return g.producer; });
  if (!backstage.any(room) && !_anyProducer) { io.to(onlySid || roomId).emit('roster-update', { guests: full }); return; }
  var pub = full.filter(function(g) { return !g.backstage && !g.producer; });
  var sids = onlySid ? new Set([onlySid]) : io.sockets.adapter.rooms.get(roomId);
  if (!sids) return;
  sids.forEach(function(sid) {
    io.to(sid).emit('roster-update', { guests: backstage.inAudience(room, sid) ? full : pub });
  });
}
// Emit to the room, but only to sockets that may see this guest.
function emitAboutGuest(roomId, room, guestId, ev, payload) {
  if (!room || (!backstage.isBackstage(room, guestId) && !backstage.afterShow(room))) { io.to(roomId).emit(ev, payload); return; }
  var sids = io.sockets.adapter.rooms.get(roomId);
  if (!sids) return;
  sids.forEach(function(sid) { if (backstage.canReceive(room, sid, guestId)) io.to(sid).emit(ev, payload); });
}
// The stage's cameras and mics, announced to the given sockets (who could not
// receive them until now: GO LIVE again, or a viewer joining on camera after
// the show ended).
function _sendStageTo(roomId, room, sids) {
  if (!room || !sids.length) return;
  withoutProgram(mediasoup.getRoomProducers(roomId)).concat(p2pRelay.producers(room)).forEach(function(p) {
    var info = mediasoup.getProducerInfo(p.producerId) || {};
    var payload = { producerId: p.producerId, guestId: p.guestId, kind: p.kind || info.kind, appData: info.appData || p.appData || {} };
    sids.forEach(function(sid) { if (backstage.canReceive(room, sid, p.guestId) && p.producerId.indexOf('p2p:' + sid + ':') !== 0 && p.guestId !== (room.guests.get(sid) || {}).guestId) io.to(sid).emit('new-producer', payload); });
  });
}
function _viewerSids(roomId, room) {
  var out = []; var sids = io.sockets.adapter.rooms.get(roomId);
  if (sids) sids.forEach(function(sid) { if (!backstage.onStage(room, sid)) out.push(sid); });
  return out;
}
// END: viewers stop receiving the stage; people on camera keep it.
function _closeStageForViewers(roomId, room) {
  var viewers = _viewerSids(roomId, room);
  if (!viewers.length) return;
  var viewerTransports = new Set();
  viewers.forEach(function(sid) {
    var s = io.sockets.sockets.get(sid);
    ((s && s.data.ownedTransportIds) || []).forEach(function(t) { viewerTransports.add(t); });
  });
  withoutProgram(mediasoup.getRoomProducers(roomId)).forEach(function(p) {
    mediasoup.closeConsumersOfProducer(p.producerId, function(transportId) { return viewerTransports.has(transportId); });
    viewers.forEach(function(sid) { io.to(sid).emit('producer-closed', { producerId: p.producerId }); });
  });
  p2pRelay.producers(room).forEach(function(p) { viewers.forEach(function(sid) { io.to(sid).emit('producer-closed', { producerId: p.producerId }); }); });
  p2pRelay.dropSubscribers(room, viewers).forEach(function(c) {
    io.to(c.pubSid).emit('p2p:peer-left', { peer: c.subSid });
    io.to(c.subSid).emit('p2p:peer-left', { peer: c.pubSid });
  });
}

// Mix volumes go to host-role sockets only (their studio builds the program mix).
function _emitMixVolumes(roomId, room) {
  var payload = { volumes: hostControls.mixVolumes(room) };
  room.guests.forEach(function(g, sid) {
    if (hostControls.canControl(g.role)) io.to(sid).emit('mix-volumes', payload);
  });
}

// Every 5 s, send hosts/co-hosts each participant's latency and join time.
setInterval(function() {
  var _nsNow = Date.now();
  rooms.forEach(function(room, roomId) {
    if (!room.netStats || room.netStats.size === 0) return;
    var hostSids = [];
    room.guests.forEach(function(g, sid) {
      if (g.role === 'host' || g.role === 'cohost' || g.role === 'owner' || g.role === 'admin') hostSids.push(sid);
    });
    if (hostSids.length === 0) return;
    var stats = netStats.digest(room.netStats, _nsNow);
    hostSids.forEach(function(sid) { io.to(sid).emit('net-stats', { stats: stats, ts: _nsNow }); });
  });
}, 5000);

// Returns unique user count (deduplicates multi-device users).
function getViewerCount(room) {
  if (room.userSockets && room.userSockets.size > 0) return room.userSockets.size;
  return room.viewers.size + room.guests.size;
}

// ─── Live Home trending push — broadcast ranked room list every 30 s ─────
// Simple in-process rank: viewer count × 2 + guest count × 3 (no Redis required)
setInterval(function() {
  var ranked = [];
  rooms.forEach(function(room, roomId) {
    if (roomPrivateMap.has(roomId)) return;
    var uniqueUsers = getViewerCount(room);
    if (uniqueUsers === 0) return;
    var guests = room.guests.size;
    ranked.push({
      roomId:    roomId,
      viewers:   uniqueUsers,
      guests:    guests,
      score:     uniqueUsers * 2 + guests * 3,
    });
  });
  ranked.sort(function(a, b) { return b.score - a.score; });
  var top = ranked.slice(0, 20);
  if (top.length > 0) {
    io.emit('livehome:trending', { rooms: top, ts: Date.now() });
  }
}, 30000);

// ─── Presence cleanup — evict sockets unseen for >90s ─────────────────────
setInterval(function() {
  var now = Date.now();
  rooms.forEach(function(room, roomId) {
    room.presence.forEach(function(lastSeen, sid) {
      if (now - lastSeen > 90000) {
        room.presence.delete(sid);
        // Only clean up if the socket is not actually connected
        if (!io.sockets.sockets.has(sid)) {
          var _evSock = io.sockets.sockets.get(sid); // always null here, used for userId lookup
          var _evGuest = room.guests.get(sid);
          var _evUserId = (_evGuest && _evGuest.guestId) || sid;
          room.viewers.delete(sid);
          room.guests.delete(sid);
          removeUserSocket(room, _evUserId, sid);
        }
      }
    });
    // Emit refreshed viewer count after cleanup
    var count = getViewerCount(room);
    if (count >= 0) {
      io.volatile.to(roomId).emit('viewer-count', { count: count });
    }
  });
}, 60000);

// ─── REST API Routes ──────────────────────────────────────────────────────

var _isShuttingDown = false;

app.use('/api/tts', ttsRouter);

// The commit this process runs, so a deploy can check it actually landed.
// Error tracking on our own server (lib/errorTracker.js) and the public
// status page (lib/statusMonitor.js, /status).
var errorTracker = require('./lib/errorTracker').create({ db: db, logger: logger, release: (function() { try { return require('child_process').execSync('git rev-parse --short HEAD', { cwd: __dirname, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch (e) { return null; } })() });
var statusMonitor = require('./lib/statusMonitor').create({ db: db, checks: {
  db: function() {
    db.prepare('SELECT 1').get();
    return process.env.SUPABASE_DB_URL ? pgDb.isPgUp() : true;
  },
  video: function() { return mediasoup.getWorkerCount() > 0; },
  // OBS ingest: only where it's set up (MediaMTX's callback secret).
  obs: function() {
    if (!process.env.RTMP_CALLBACK_SECRET) return null;
    return require('./lib/mtxPaths').listPaths({ timeoutMs: 3000 }).then(function(r) { return !!r.ok; });
  }
} });
if (process.env.NODE_ENV !== 'test') statusMonitor.start();

var _RUNNING_COMMIT = (function() {
  try { return require('child_process').execFileSync('git', ['rev-parse', 'HEAD'], { cwd: __dirname, stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 }).toString().trim().slice(0, 40); }
  catch (e) { return ''; }
})();

// GET /api/health
// Public status (no secrets, no people counts). Cached briefly.
var _statusCache = null;
app.get('/api/status', function(req, res) {
  if (!_statusCache || Date.now() - _statusCache.at > 20000) _statusCache = { at: Date.now(), body: statusMonitor.publicStatus() };
  res.set('Cache-Control', 'public, max-age=20');
  res.set('Access-Control-Allow-Origin', '*');
  res.json(_statusCache.body);
});
// Past incidents (90 days) and monthly uptime for the status page's History.
var _statusHistCache = null;
app.get('/api/status/history', function(req, res) {
  if (!_statusHistCache || Date.now() - _statusHistCache.at > 60000) _statusHistCache = { at: Date.now(), body: statusMonitor.history() };
  res.set('Cache-Control', 'public, max-age=60');
  res.set('Access-Control-Allow-Origin', '*');
  res.json(_statusHistCache.body);
});
app.get('/status', function(req, res) {
  var f = path.join(__dirname, '..', 'frontend', 'dist', 'status.html');
  if (!fs.existsSync(f)) return res.status(503).type('text/plain').send('status page not built');
  res.set('Cache-Control', 'no-cache');
  res.sendFile(f);
});
// Errors from people's browsers (frontend/src/errorReporter.js). No sign-in
// needed (errors happen before it); small, scrubbed, rate-limited per IP.
var _clientErrAt = new Map();
app.post('/api/errors', express.json({ limit: '8kb' }), function(req, res) {
  var ip = String(req.ip || '');
  var t = Date.now();
  var b = _clientErrAt.get(ip);
  if (b && t - b.at < 60000) { if (++b.n > 10) return res.status(204).end(); } else _clientErrAt.set(ip, { at: t, n: 1 });
  if (_clientErrAt.size > 20000) _clientErrAt.clear();
  var d = req.body || {};
  if (typeof d.message !== 'string' || !d.message.trim()) return res.status(204).end();
  var signedIn = false;
  try { var h = String(req.headers.authorization || ''); if (h.indexOf('Bearer ') === 0) { jwt.verify(h.slice(7), process.env.JWT_SECRET, { algorithms: ['HS256'] }); signedIn = true; } } catch (e) { signedIn = false; }
  errorTracker.capture({ message: d.message, stack: typeof d.stack === 'string' ? d.stack : '', name: typeof d.kind === 'string' ? d.kind : 'Error' },
    { source: 'client', kind: typeof d.kind === 'string' ? d.kind : 'Error', where: typeof d.where === 'string' ? d.where : '', release: typeof d.release === 'string' ? d.release : '', ua: String(req.headers['user-agent'] || ''), signedIn: signedIn });
  res.status(204).end();
});
function _adminOnly(req, res) { if (req.user.role !== 'admin') { res.status(403).json({ error: 'Admin only' }); return false; } res.set('Cache-Control', 'no-store'); return true; }
app.get('/api/admin/errors', requireAuth, function(req, res) {
  if (!_adminOnly(req, res)) return;
  res.json({ errors: errorTracker.list({ fixed: req.query.fixed === '1', limit: 100 }), summary: errorTracker.summary() });
});
app.post('/api/admin/errors/:id/fixed', requireAuth, express.json(), function(req, res) {
  if (!_adminOnly(req, res)) return;
  if (!errorTracker.resolve(String(req.params.id), !(req.body && req.body.fixed === false))) return res.status(404).json({ error: 'Not found.' });
  res.json({ ok: true });
});
app.get('/api/admin/status/incidents', requireAuth, function(req, res) {
  if (!_adminOnly(req, res)) return;
  res.json({ incidents: statusMonitor.incidents(90), components: statusMonitor.COMPONENTS, states: statusMonitor.STATES });
});
app.post('/api/admin/status/incidents', requireAuth, express.json({ limit: '16kb' }), function(req, res) {
  if (!_adminOnly(req, res)) return;
  try { var i = statusMonitor.createIncident(req.body || {}); _statusCache = null; _statusHistCache = null; res.json({ ok: true, incident: i }); }
  catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : 'Couldn’t save that.' }); }
});
app.post('/api/admin/status/incidents/:id', requireAuth, express.json({ limit: '16kb' }), function(req, res) {
  if (!_adminOnly(req, res)) return;
  try { var i = statusMonitor.updateIncident(req.params.id, req.body || {}); _statusCache = null; _statusHistCache = null; res.json({ ok: true, incident: i }); }
  catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : 'Couldn’t save that.' }); }
});

app.get('/api/health', function(req, res) {
  var dbOk = true;
  try { db.prepare('SELECT 1').get(); } catch(e) { dbOk = false; }

  var guestCount = 0;
  var viewerCount = 0;
  rooms.forEach(function(room) {
    guestCount  += (room.guests  ? room.guests.size  : 0);
    viewerCount += (room.viewers ? room.viewers.size : 0);
  });

  var workerCount = mediasoup.getWorkerCount();

  var pgUp = pgDb.isPgUp();

  var loadAvg   = os.loadavg();
  var cpuCount  = os.cpus().length;
  var cpuPct    = Math.min(100, Math.round(loadAvg[0] / Math.max(cpuCount, 1) * 100));
  var memTotal  = os.totalmem();
  // Linux: "free" leaves out file cache the system hands back on demand, so
  // use MemAvailable (what programs can really still get) where it exists.
  var memFree   = _memAvailable() || os.freemem();
  var memUsed   = memTotal - memFree;
  var appMem    = process.memoryUsage();
  var memPct    = Math.round(memUsed / memTotal * 100);
  var uptimeSec = Math.floor(process.uptime());

  _checkSupabaseApi();
  res.json({
    status: (dbOk && pgUp ? 'ok' : 'degraded'),
    shuttingDown: _isShuttingDown,
    commit: _RUNNING_COMMIT || null,
    turn: !!require('./lib/turnCreds').credentials(process.env, 'health'),
    // Result of scripts/turn-setup.sh on the last deploy: one word from a fixed list.
    turnSetup: (function() {
      try {
        var w = require('fs').readFileSync(require('path').join(__dirname, '..', 'logs', 'turn-setup.status'), 'utf8').trim();
        return /^(ok|no-env|no-public-ip|no-secret|not-root|install-failed|secret-mismatch|dry-run|start-failed|not-listening)$/.test(w) ? w : null;
      } catch (e) { return null; }
    })(),
    // Result of scripts/ingest-setup.sh (MediaMTX's callback secret for OBS).
    ingestSetup: (function() {
      try {
        var w = require('fs').readFileSync(require('path').join(__dirname, '..', 'logs', 'ingest-setup.status'), 'utf8').trim();
        return /^(ok|no-env|no-secret|bad-secret|unmanaged|not-installed|not-root|write-failed|dry-run|restart-failed|start-failed)$/.test(w) ? w : null;
      } catch (e) { return null; }
    })(),
    // Result of scripts/host-guard.sh (swap, log rotation, journal cap).
    hostGuard: (function() {
      try {
        var w = require('fs').readFileSync(require('path').join(__dirname, '..', 'logs', 'host-guard.status'), 'utf8').trim();
        return /^(ok|low-disk|not-root|swap-failed|dry-run)$/.test(w) ? w : null;
      } catch (e) { return null; }
    })(),
    // Free space on the server's disk, in percent (null where unknown).
    // Whether Supabase accepts the server's service key: ok, refused, missing or error.
    supabaseApi: _sbApi.state,
    diskFreePct: (function() {
      try { var st = require('fs').statfsSync(__dirname); return Math.round(st.bavail / st.blocks * 100); } catch (e) { return null; }
    })(),
    node: process.version,
    uptime: process.uptime(),
    uptimeSec: uptimeSec,
    rooms: rooms.size,
    guests: guestCount,
    viewers: viewerCount,
    mediasoupWorkers: workerCount,
    db: { sqlite: dbOk, postgres: pgUp },
    cpuPct: cpuPct,
    cpuCount: cpuCount,
    memPct: memPct,
    memUsedMb: Math.floor(memUsed / 1024 / 1024),
    memTotalMb: Math.floor(memTotal / 1024 / 1024),
    // This app's own share (to tell a leak here from something else on the server).
    appRssMb: Math.floor(appMem.rss / 1024 / 1024),
    pm2Looping: (_checkPm2(), _pm2.apps ? _pm2.looping.length : null),
    supabaseAuth: require('./lib/supabaseAuthKey').state(),
    pm2Mb: _pm2.daemonMb,
    appHeapMb: Math.floor(appMem.heapUsed / 1024 / 1024),
    timestamp: Date.now()
  });
});

var _memAvailable = require('./lib/memInfo').available;

// Does Supabase accept SUPABASE_SERVICE_ROLE_KEY? Checked at most every 5
// minutes, in the background, from the health check. The key is never logged.
var _sbApi = { at: 0, state: null, busy: false };
function _checkSupabaseApi() {
  if (_sbApi.busy || Date.now() - _sbApi.at < 5 * 60 * 1000) return;
  var base = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  var key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  _sbApi.at = Date.now();
  if (!base || !key) { _sbApi.state = 'missing'; return; }
  _sbApi.busy = true;
  fetch(base + '/rest/v1/vods?select=id&limit=1', { headers: { apikey: key, Authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(6000) })
    .then(function(r) {
      var before = _sbApi.state;
      _sbApi.state = r.ok ? 'ok' : (r.status === 401 || r.status === 403) ? 'refused' : 'error';
      if (_sbApi.state !== 'ok' && before !== _sbApi.state) logger.warn('[health] Supabase API: ' + _sbApi.state + ' (' + r.status + '). Check SUPABASE_SERVICE_ROLE_KEY in server/.env.');
    }, function() { _sbApi.state = 'error'; })
    .then(function() { _sbApi.busy = false; });
}
app.locals.checkSupabaseApi = _checkSupabaseApi;

// PM2 apps on this server (lib/pm2Watch.js): a crash loop or a swollen PM2
// manager is logged and shown in the admin Server status panel.
var _pm2 = { at: 0, busy: false, apps: null, looping: [], daemonMb: null, warned: {} };
function _checkPm2() {
  if (_pm2.busy || Date.now() - _pm2.at < 5 * 60 * 1000 || process.env.NODE_ENV === 'test') return;
  _pm2.at = Date.now(); _pm2.busy = true;
  var pw = require('./lib/pm2Watch');
  var cp = require('child_process');
  cp.execFile('pm2', ['jlist'], { timeout: 15000, maxBuffer: 32 * 1024 * 1024 }, function(err, out) {
    var apps = err ? null : pw.summarize(out);
    out = null; // full settings (secrets) dropped here
    if (apps) {
      _pm2.looping = _pm2.apps ? pw.looping(_pm2.apps, apps) : apps.filter(function(a) { return a.status === 'errored'; }).map(function(a) { return a.name; });
      _pm2.apps = apps;
      _pm2.looping.forEach(function(n) {
        if (!_pm2.warned[n] || Date.now() - _pm2.warned[n] > 3600000) { _pm2.warned[n] = Date.now(); logger.warn('[health] PM2 app "' + n + '" keeps crashing and restarting. Check it with "pm2 logs ' + n + ' --lines 30 --nostream", or stop it with "pm2 stop ' + n + '" then "pm2 save".'); }
      });
    }
    cp.execFile('ps', ['-eo', 'rss=,args='], { timeout: 10000, maxBuffer: 2 * 1024 * 1024 }, function(e2, ps) {
      _pm2.daemonMb = e2 ? null : pw.daemonMb(ps);
      if (_pm2.daemonMb > pw.DAEMON_WARN_MB && (!_pm2.warned.daemon || Date.now() - _pm2.warned.daemon > 3600000)) {
        _pm2.warned.daemon = Date.now();
        logger.warn('[health] PM2\'s manager uses ' + _pm2.daemonMb + ' MB. Run "pm2 save" then "pm2 update" to free it.');
      }
      _pm2.busy = false;
    });
  });
}

// GET /api/mcp/stats  — per-path call counts (auth required)
app.get('/api/mcp/stats', requireAuth, function(req, res) {
  return res.json({ counts: _apiCallCounts });
});

// GET /api/mcp/call-log  — recent API call log ring buffer (auth required)
app.get('/api/mcp/call-log', requireAuth, function(req, res) {
  return res.json({ log: _callLogBuf.slice().reverse() });
});

// GET /api/metrics
app.get('/api/metrics', requireAuth, function(req, res) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
  try {
    var totalViews = db.prepare('SELECT COUNT(*) as cnt FROM chat_history').get().cnt;
    var giftsSum   = db.prepare('SELECT COALESCE(SUM(value_cents),0) as total FROM gifts').get().total;
    var revenue    = db.prepare('SELECT COALESCE(SUM(platform_cents),0) as total FROM ppv_unlocks WHERE status = ?').get('succeeded').total;
    res.json({
      totalChatMessages: totalViews,
      giftsTotalCents:   Math.floor(giftsSum),
      platformRevenueCents: Math.floor(revenue)
    });
  } catch (err) {
    logger.error('[metrics] ' + err.message);
    res.status(500).json({ error: 'Metrics query failed' });
  }
});

// ── Power Pass ─────────────────────────────────────────────────────────────
// GET /api/power-pass/status
app.get('/api/power-pass/status', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var now = Math.floor(Date.now() / 1000);
    var row = db.prepare('SELECT expires_at, source FROM power_passes WHERE user_id = ? AND expires_at > ?').get(userId, now);
    return res.json({ active: !!row, expiresAt: row ? row.expires_at : null, source: row ? row.source : null });
  } catch (e) {
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/power-pass/buy  — grants 30-day Power Pass; deducts 500 FUEL atomically
app.post('/api/power-pass/buy', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var now = Math.floor(Date.now() / 1000);
    var expiresAt = now + 30 * 24 * 3600;
    var passId = uuidv4();
    var txId   = uuidv4();
    var buyPass = db.transaction(function() {
      var balRow = db.prepare('SELECT balance FROM fuel_balances WHERE user_id = ?').get(userId);
      var currentBalance = (balRow && balRow.balance) || 0;
      if (currentBalance < 500) throw Object.assign(new Error('insufficient_fuel'), { code: 'insufficient_fuel' });
      db.prepare('UPDATE fuel_balances SET balance = balance - 500, updated_at = ? WHERE user_id = ?').run(now, userId);
      db.prepare('INSERT INTO fuel_transactions (id, user_id, amount, type, ref_id, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(txId, userId, -500, 'power_pass', passId, now);
      db.prepare('INSERT INTO power_passes (id, user_id, source, expires_at, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET expires_at = excluded.expires_at, source = excluded.source').run(passId, userId, 'purchase', expiresAt, now);
    });
    buyPass();
    return res.json({ success: true, expiresAt: expiresAt });
  } catch (e) {
    if (e.code === 'insufficient_fuel') return res.status(402).json({ error: 'Insufficient FUEL — 500 FUEL required' });
    return res.status(500).json({ error: 'Server error' });
  }
});

// ── FUEL Currency ─────────────────────────────────────────────────────────────
// GET /api/fuel/balance
app.get('/api/fuel/balance', requireAuth, fuelRateLimit, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var row = db.prepare('SELECT balance FROM fuel_balances WHERE user_id = ?').get(userId);
    return res.json({ balance: (row && row.balance) || 0 });
  } catch (e) {
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/fuel/daily-bonus  — credit 50 FUEL once per 24h
app.post('/api/fuel/daily-bonus', requireAuth, fuelRateLimit, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var now = Math.floor(Date.now() / 1000);
    var row = db.prepare('SELECT balance, last_daily_bonus FROM fuel_balances WHERE user_id = ?').get(userId);
    var last = (row && row.last_daily_bonus) || 0;
    if (now - last < 86400) {
      return res.status(429).json({ error: 'Already claimed today', next_at: last + 86400 });
    }
    if (row) {
      db.prepare('UPDATE fuel_balances SET balance = balance + 50, last_daily_bonus = ?, updated_at = ? WHERE user_id = ?').run(now, now, userId);
    } else {
      db.prepare('INSERT INTO fuel_balances (user_id, balance, last_daily_bonus, updated_at) VALUES (?, 50, ?, ?)').run(userId, now, now);
    }
    var newRow = db.prepare('SELECT balance FROM fuel_balances WHERE user_id = ?').get(userId);
    return res.json({ balance: (newRow && newRow.balance) || 50, claimed: true });
  } catch (e) {
    return res.status(500).json({ error: 'Server error' });
  }
});

// Valid FUEL packages: { amountCents -> fuelGrant }
var FUEL_PACKAGES = { 499: 500, 999: 1100, 1999: 2500, 4999: 7000 };

// A PaymentIntent buys FUEL only if it was created as a FUEL purchase for this
// user. Without this, any succeeded payment of a package amount (a $4.99
// pay-per-view, gift or tip, or someone else's payment) could be claimed again
// as FUEL. Create FUEL intents with metadata { type: 'fuel', userId }.
function _fuelIntentIsMine(pi, userId) {
  var m = (pi && pi.metadata) || {};
  return m.type === 'fuel' && String(m.userId || '') === String(userId);
}

// POST /api/fuel/purchase  — credit FUEL after verifying Stripe payment succeeded server-side
app.post('/api/fuel/purchase', requireAuth, fuelRateLimit, async function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var amountCents = parseInt(req.body && req.body.amountCents, 10);
    var amountFuel = FUEL_PACKAGES[amountCents];
    if (!amountFuel) return res.status(400).json({ error: 'Invalid package — use a valid amountCents' });
    var paymentIntentId = String((req.body && req.body.paymentIntentId) || '').trim();
    if (!paymentIntentId || !/^pi_[A-Za-z0-9]{10,}$/.test(paymentIntentId)) {
      return res.status(400).json({ error: 'Valid paymentIntentId required' });
    }
    var dup = db.prepare('SELECT id FROM fuel_transactions WHERE type = ? AND ref_id = ?').get('purchase', paymentIntentId);
    if (dup) return res.status(409).json({ error: 'Payment already applied' });
    // Verify the payment intent succeeded on Stripe — never trust the client alone.
    var pi;
    try { pi = await stripeModule.getStripe().paymentIntents.retrieve(paymentIntentId); }
    catch (stripeErr) {
      logger.error('[fuel/purchase] Stripe PI lookup failed pi=%s err=%s', paymentIntentId, stripeErr.message);
      return res.status(400).json({ error: 'Could not verify payment' });
    }
    if (pi.status !== 'succeeded') return res.status(400).json({ error: 'Payment not completed' });
    if (!_fuelIntentIsMine(pi, userId)) return res.status(400).json({ error: 'That payment is not a FUEL purchase on this account' });
    if (pi.amount !== amountCents) return res.status(400).json({ error: 'Amount mismatch' });
    var now = Math.floor(Date.now() / 1000);
    var txId = uuidv4();
    var credit = db.transaction(function() {
      var existing = db.prepare('SELECT balance FROM fuel_balances WHERE user_id = ?').get(userId);
      if (existing) {
        db.prepare('UPDATE fuel_balances SET balance = balance + ?, updated_at = ? WHERE user_id = ?').run(amountFuel, now, userId);
      } else {
        db.prepare('INSERT INTO fuel_balances (user_id, balance, updated_at) VALUES (?, ?, ?)').run(userId, amountFuel, now);
      }
      db.prepare('INSERT INTO fuel_transactions (id, user_id, amount, type, ref_id, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(txId, userId, amountFuel, 'purchase', paymentIntentId, now);
    });
    credit();
    var newRow = db.prepare('SELECT balance FROM fuel_balances WHERE user_id = ?').get(userId);
    return res.json({ success: true, balance: (newRow && newRow.balance) || 0 });
  } catch (e) {
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/fuel/confirm  — idempotent credit with server-side Stripe verification
app.post('/api/fuel/confirm', requireAuth, fuelRateLimit, async function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var paymentIntentId = String((req.body && req.body.paymentIntentId) || '').trim();
    if (!paymentIntentId || !/^pi_[A-Za-z0-9]{10,}$/.test(paymentIntentId)) {
      return res.status(400).json({ error: 'Valid paymentIntentId required' });
    }
    var dup = db.prepare('SELECT id FROM fuel_transactions WHERE type = ? AND ref_id = ?').get('purchase', paymentIntentId);
    if (dup) return res.status(409).json({ error: 'Payment already applied' });
    // Verify payment on Stripe and derive amountFuel from the actual charge — never trust client amount.
    var pi;
    try { pi = await stripeModule.getStripe().paymentIntents.retrieve(paymentIntentId); }
    catch (stripeErr) {
      logger.error('[fuel/confirm] Stripe PI lookup failed pi=%s err=%s', paymentIntentId, stripeErr.message);
      return res.status(400).json({ error: 'Could not verify payment' });
    }
    if (pi.status !== 'succeeded') return res.status(400).json({ error: 'Payment not completed' });
    if (!_fuelIntentIsMine(pi, userId)) return res.status(400).json({ error: 'That payment is not a FUEL purchase on this account' });
    var amountFuel = FUEL_PACKAGES[pi.amount];
    if (!amountFuel) return res.status(400).json({ error: 'Unknown package amount' });
    var now = Math.floor(Date.now() / 1000);
    var txId = uuidv4();
    var credit = db.transaction(function() {
      var existing = db.prepare('SELECT balance FROM fuel_balances WHERE user_id = ?').get(userId);
      if (existing) {
        db.prepare('UPDATE fuel_balances SET balance = balance + ?, updated_at = ? WHERE user_id = ?').run(amountFuel, now, userId);
      } else {
        db.prepare('INSERT INTO fuel_balances (user_id, balance, updated_at) VALUES (?, ?, ?)').run(userId, amountFuel, now);
      }
      db.prepare('INSERT INTO fuel_transactions (id, user_id, amount, type, ref_id, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(txId, userId, amountFuel, 'purchase', paymentIntentId, now);
    });
    credit();
    var newRow = db.prepare('SELECT balance FROM fuel_balances WHERE user_id = ?').get(userId);
    return res.json({ success: true, balance: (newRow && newRow.balance) || 0 });
  } catch (e) {
    return res.status(500).json({ error: 'Server error' });
  }
});

// ── Referral Program ────────────────────────────────────────────────────────
// GET /api/referral/code  — get or create this user's referral code
app.get('/api/referral/code', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    // Ensure user_profiles row exists
    var profile = db.prepare('SELECT referral_code FROM user_profiles WHERE user_id = ?').get(userId);
    if (!profile) return res.status(404).json({ error: 'Profile not found' });
    var code = profile.referral_code;
    if (!code) {
      code = require('crypto').randomBytes(5).toString('hex').toUpperCase();
      db.prepare('UPDATE user_profiles SET referral_code = ? WHERE user_id = ?').run(code, userId);
      // Also create referrals row for this referrer
      var now = Math.floor(Date.now() / 1000);
      db.prepare('INSERT OR IGNORE INTO referrals (id, referrer_id, code, status, lives_count, created_at) VALUES (?, ?, ?, ?, 0, ?)').run(uuidv4(), userId, code, 'pending', now);
    }
    var stats = db.prepare('SELECT COUNT(*) as total, SUM(CASE WHEN status=\'unlocked\' THEN 1 ELSE 0 END) as unlocked FROM referrals WHERE referrer_id = ?').get(userId);
    return res.json({ code: code, total: stats.total || 0, unlocked: stats.unlocked || 0 });
  } catch (e) {
    logger.error('[referral/code] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/referral/register  — referred creator registers with a code
app.post('/api/referral/register', requireAuth, referralRegisterLimit, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var code = String((req.body && req.body.code) || '').trim().toUpperCase().slice(0, 20);
    if (!code) return res.status(400).json({ error: 'code required' });
    // Prevent self-referral
    var myProfile = db.prepare('SELECT referral_code, referred_by FROM user_profiles WHERE user_id = ?').get(userId);
    if (myProfile && myProfile.referral_code === code) return res.status(400).json({ error: 'Cannot use your own code' });
    if (myProfile && myProfile.referred_by) return res.status(400).json({ error: 'Already registered with a referral code' });
    // Find the referral row
    var referral = db.prepare('SELECT * FROM referrals WHERE code = ? AND referred_id IS NULL').get(code);
    if (!referral) return res.status(404).json({ error: 'Invalid or already-used referral code' });
    if (referral.referrer_id === userId) return res.status(400).json({ error: 'Cannot use your own code' });
    var now = Math.floor(Date.now() / 1000);
    // Link referred user to referral
    db.prepare('UPDATE referrals SET referred_id = ?, expires_at = ? WHERE id = ?').run(userId, now + 30 * 24 * 3600, referral.id);
    db.prepare('UPDATE user_profiles SET referred_by = ? WHERE user_id = ?').run(referral.referrer_id, userId);
    // Grant 30-day Pro and 500 loyalty points to referred creator
    db.prepare('UPDATE user_profiles SET tier = \'pro\', pro_until = ? WHERE user_id = ?').run(now + 30 * 24 * 3600, userId);
    // Grant 500 loyalty points best-effort (fire-and-forget, async Postgres)
    loyaltyService.awardPoints({ userId: userId, tenantId: req.tenantId || null, points: 500, source: 'referral_bonus', sourceId: referral.id }).catch(function() {});
    return res.json({ success: true, message: '30 days Pro + 500 Fuel granted! Go live 3 times in 30 days to unlock your referrer\'s bonus.' });
  } catch (e) {
    logger.error('[referral/register] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/referral/stats  — referrer's earnings summary
app.get('/api/referral/stats', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var earnings = db.prepare('SELECT COALESCE(SUM(bonus_cents),0) as total FROM referral_earnings WHERE referrer_id = ?').get(userId);
    var referrals = db.prepare('SELECT r.code, r.status, r.lives_count, r.unlocked_at, up.username as referred_username FROM referrals r LEFT JOIN user_profiles up ON up.user_id = r.referred_id WHERE r.referrer_id = ? ORDER BY r.created_at DESC LIMIT 50').all(userId);
    return res.json({ totalBonusCents: Math.floor(earnings.total || 0), referrals: referrals });
  } catch (e) {
    return res.status(500).json({ error: 'Server error' });
  }
});

// ── Universal Blocks ────────────────────────────────────────────────────────
// GET /api/blocks — list users I've blocked
app.get('/api/blocks', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var rows = db.prepare('SELECT b.blocked_id, up.username, b.created_at FROM user_blocks b LEFT JOIN user_profiles up ON up.user_id = b.blocked_id WHERE b.blocker_id = ? ORDER BY b.created_at DESC').all(userId);
    return res.json({ blocks: rows });
  } catch (e) { return res.status(500).json({ error: 'Server error' }); }
});

// POST /api/blocks  — block a user
app.post('/api/blocks', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var blockedId = String((req.body && req.body.blockedId) || '').trim().slice(0, 64);
    if (!blockedId || blockedId === userId) return res.status(400).json({ error: 'Invalid blockedId' });
    var now = Math.floor(Date.now() / 1000);
    db.prepare('INSERT OR IGNORE INTO user_blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)').run(userId, blockedId, now);
    return res.json({ success: true });
  } catch (e) { return res.status(500).json({ error: 'Server error' }); }
});

// DELETE /api/blocks/:blockedId  — unblock
app.delete('/api/blocks/:blockedId', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var blockedId = String(req.params.blockedId || '').trim().slice(0, 64);
    if (!blockedId) return res.status(400).json({ error: 'Invalid blockedId' });
    db.prepare('DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?').run(userId, blockedId);
    return res.json({ success: true });
  } catch (e) { return res.status(500).json({ error: 'Server error' }); }
});

// GET /api/blocks/check/:userId  — check if I've blocked or been blocked by a user
app.get('/api/blocks/check/:targetId', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var targetId = String(req.params.targetId || '').trim().slice(0, 64);
    if (!targetId) return res.status(400).json({ error: 'Invalid targetId' });
    var iBlocked  = !!db.prepare('SELECT 1 FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?').get(userId, targetId);
    var theyBlocked = !!db.prepare('SELECT 1 FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?').get(targetId, userId);
    return res.json({ iBlocked: iBlocked, theyBlocked: theyBlocked });
  } catch (e) { return res.status(500).json({ error: 'Server error' }); }
});

// ── Follow / Unfollow ────────────────────────────────────────────────────────
var _FOLLOW_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/follows/status/:creatorId
app.get('/api/follows/status/:creatorId', requireAuth, async function(req, res) {
  try {
    var followerId = req.user && req.user.id;
    if (!followerId) return res.status(401).json({ error: 'Not authenticated' });
    var creatorId = String(req.params.creatorId || '');
    if (!_FOLLOW_UUID_RE.test(creatorId)) return res.status(400).json({ error: 'invalid creatorId' });
    var result = await pgDb.query('SELECT 1 FROM follows WHERE follower_id = $1 AND following_id = $2', [followerId, creatorId]);
    return res.json({ following: result.rows.length > 0 });
  } catch (err) {
    logger.error('[follows/status] ' + err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/follows/:creatorId — follow a creator
app.post('/api/follows/:creatorId', requireAuth, followRateLimit, async function(req, res) {
  try {
    var followerId = req.user && req.user.id;
    if (!followerId) return res.status(401).json({ error: 'Not authenticated' });
    var creatorId = String(req.params.creatorId || '');
    if (!_FOLLOW_UUID_RE.test(creatorId)) return res.status(400).json({ error: 'invalid creatorId' });
    if (followerId === creatorId) return res.status(400).json({ error: 'Cannot follow yourself' });
    var client = await pgDb.pool.connect();
    try {
      await client.query('BEGIN');
      var ins = await client.query(
        'INSERT INTO follows (id, follower_id, following_id) VALUES (gen_random_uuid(), $1, $2) ON CONFLICT DO NOTHING RETURNING id',
        [followerId, creatorId]
      );
      if (ins.rows.length > 0) {
        await client.query('UPDATE users SET follower_count = follower_count + 1 WHERE id = $1', [creatorId]);
        await client.query('UPDATE users SET following_count = following_count + 1 WHERE id = $1', [followerId]);
      }
      await client.query('COMMIT');
      followersGate.followed(creatorId, followerId);
    } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
    return res.json({ success: true });
  } catch (err) {
    logger.error('[follows/post] ' + err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/follows/:creatorId — unfollow
app.delete('/api/follows/:creatorId', requireAuth, followRateLimit, async function(req, res) {
  try {
    var followerId = req.user && req.user.id;
    if (!followerId) return res.status(401).json({ error: 'Not authenticated' });
    var creatorId = String(req.params.creatorId || '');
    if (!_FOLLOW_UUID_RE.test(creatorId)) return res.status(400).json({ error: 'invalid creatorId' });
    var client = await pgDb.pool.connect();
    try {
      await client.query('BEGIN');
      var del = await client.query(
        'DELETE FROM follows WHERE follower_id = $1 AND following_id = $2 RETURNING id',
        [followerId, creatorId]
      );
      if (del.rows.length > 0) {
        await client.query('UPDATE users SET follower_count = GREATEST(0, follower_count - 1) WHERE id = $1', [creatorId]);
        await client.query('UPDATE users SET following_count = GREATEST(0, following_count - 1) WHERE id = $1', [followerId]);
      }
      await client.query('COMMIT');
      followersGate.unfollowed(creatorId, followerId);
    } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
    return res.json({ success: true });
  } catch (err) {
    logger.error('[follows/delete] ' + err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── DM (Direct Messages) ─────────────────────────────────────────────────
var _DM_VALID_PRIVACY = new Set(['everyone', 'requests', 'nobody']);

// GET /api/dm/privacy
app.get('/api/dm/privacy', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var row = db.prepare('SELECT dm_privacy FROM user_profiles WHERE user_id = ?').get(userId);
    return res.json({ privacy: (row && row.dm_privacy) || 'everyone' });
  } catch (e) {
    logger.error('[dm/privacy GET] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/dm/privacy
app.post('/api/dm/privacy', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var val = String(req.body.privacy || '');
    if (!_DM_VALID_PRIVACY.has(val)) return res.status(400).json({ error: 'privacy must be everyone, requests, or nobody' });
    var _privNow = Math.floor(Date.now() / 1000);
    db.prepare('INSERT INTO user_profiles (user_id, dm_privacy, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET dm_privacy = excluded.dm_privacy, updated_at = excluded.updated_at').run(userId, val, _privNow, _privNow);
    return res.json({ success: true });
  } catch (e) {
    logger.error('[dm/privacy POST] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// A request is mine if it was sent to my account; older rows without ids
// match on the username alone. Bind (userId, myUsername).
var _DM_REQ_MINE = '(to_id = ? OR (to_id IS NULL AND to_user = ?))';

// Usernames live on the Postgres users row (this workspace's); the local
// profile column is only filled on some older installs. Never throws.
async function _dmPgUser(where, value, tenantId) {
  if (!value || !tenantId) return null;
  try {
    var r = await pgDb.query('SELECT id, username FROM users WHERE ' + where + ' AND tenant_id = $2 AND deleted_at IS NULL LIMIT 1', [value, tenantId]);
    return r.rows[0] || null;
  } catch (e) { return null; }
}
// The recipient's user id for a typed username, or null.
async function _dmUserIdByName(username, tenantId) {
  var local = db.prepare('SELECT user_id FROM user_profiles WHERE username = ?').get(username);
  if (local) return local.user_id;
  var row = await _dmPgUser('lower(username) = lower($1)', username, tenantId);
  return row ? String(row.id) : null;
}
// My display name on a request.
async function _dmMyName(userId, tenantId) {
  var local = db.prepare('SELECT username FROM user_profiles WHERE user_id = ?').get(userId);
  if (local && local.username) return local.username;
  var row = await _dmPgUser('id = $1', userId, tenantId);
  return (row && row.username) || userId;
}

// GET /api/dm/requests — list pending requests where I am the recipient
app.get('/api/dm/requests', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var profile = db.prepare('SELECT username FROM user_profiles WHERE user_id = ?').get(userId);
    var myUsername = (profile && profile.username) || userId;
    var rows = db.prepare(
      'SELECT id, from_user, body, created_at FROM dm_requests WHERE ' + _DM_REQ_MINE + ' AND status = ? ORDER BY created_at DESC LIMIT 50'
    ).all(userId, myUsername, 'pending');
    return res.json({ requests: rows });
  } catch (e) {
    logger.error('[dm/requests GET] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/dm/requests — send a DM request to a user by username
app.post('/api/dm/requests', requireAuth, dmRateLimit, async function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var toUser = String(req.body.toUser || '').trim().slice(0, 64);
    var body   = safetyLib.guardSecrets(String(req.body.body   || '').trim().slice(0, 500)).text;
    if (!toUser) return res.status(400).json({ error: 'toUser is required' });
    if (!body)   return res.status(400).json({ error: 'body is required' });

    var myUsername = await _dmMyName(userId, req.tenantId);
    var toUserId = await _dmUserIdByName(toUser, req.tenantId);
    if (!toUserId) return res.status(404).json({ error: 'User not found' });
    if (toUserId === userId) return res.status(400).json({ error: 'Cannot DM yourself' });
    var toProfile = db.prepare('SELECT dm_privacy FROM user_profiles WHERE user_id = ?').get(toUserId) || {};

    var blocked = db.prepare('SELECT 1 FROM user_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)').get(userId, toUserId, toUserId, userId);
    if (blocked) return res.status(403).json({ error: 'Blocked' });

    var privacy = toProfile.dm_privacy || 'everyone';
    if (privacy === 'nobody') return res.status(403).json({ error: 'This user is not accepting messages' });

    var now = Math.floor(Date.now() / 1000);
    if (privacy === 'everyone') {
      var userA = userId < toUserId ? userId : toUserId;
      var userB = userId < toUserId ? toUserId : userId;
      var existThread = db.prepare('SELECT id FROM dm_threads WHERE user_a = ? AND user_b = ?').get(userA, userB);
      if (existThread) return res.status(400).json({ error: 'Thread already exists', threadId: existThread.id });
      var threadId = uuidv4();
      db.prepare('INSERT INTO dm_threads (id, user_a, user_b, created_at) VALUES (?, ?, ?, ?)').run(threadId, userA, userB, now);
      db.prepare('INSERT INTO dm_messages (id, thread_id, sender_id, body, type, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(uuidv4(), threadId, userId, body, 'text', now);
      io.to('user:' + toUserId).emit('dm:new', { threadId: threadId, from: userId });
      return res.json({ success: true, threadId: threadId });
    }
    db.prepare(
      'INSERT OR IGNORE INTO dm_requests (id, from_user, to_user, body, status, created_at, from_id, to_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(uuidv4(), myUsername, toUser, body, 'pending', now, userId, toUserId);
    return res.json({ success: true, requested: true });
  } catch (e) {
    logger.error('[dm/requests POST] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/dm/requests/:id/accept
app.post('/api/dm/requests/:id/accept', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var reqId = String(req.params.id || '');
    var myProfile = db.prepare('SELECT username FROM user_profiles WHERE user_id = ?').get(userId);
    var myUsername = (myProfile && myProfile.username) || userId;
    var dmReq = db.prepare('SELECT * FROM dm_requests WHERE id = ? AND ' + _DM_REQ_MINE + ' AND status = ?').get(reqId, userId, myUsername, 'pending');
    if (!dmReq) return res.status(404).json({ error: 'Request not found or already handled' });

    // The account that sent it, not whoever holds that username now.
    var fromUserId = dmReq.from_id;
    if (!fromUserId) {
      var fromProfile = db.prepare('SELECT user_id FROM user_profiles WHERE username = ?').get(dmReq.from_user);
      fromUserId = fromProfile ? fromProfile.user_id : null;
    }
    if (!fromUserId || fromUserId === userId) {
      db.prepare('UPDATE dm_requests SET status = ? WHERE id = ?').run('declined', reqId);
      return res.status(410).json({ error: 'That account is no longer available' });
    }
    var reqBlocked = db.prepare('SELECT 1 FROM user_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)').get(userId, fromUserId, fromUserId, userId);
    if (reqBlocked) return res.status(403).json({ error: 'Blocked' });

    var userA = fromUserId < userId ? fromUserId : userId;
    var userB = fromUserId < userId ? userId : fromUserId;
    var now = Math.floor(Date.now() / 1000);
    var newThreadId = uuidv4();
    db.prepare('INSERT OR IGNORE INTO dm_threads (id, user_a, user_b, created_at) VALUES (?, ?, ?, ?)').run(newThreadId, userA, userB, now);
    var accepted = db.prepare('SELECT id FROM dm_threads WHERE user_a = ? AND user_b = ?').get(userA, userB);
    db.prepare('UPDATE dm_requests SET status = ? WHERE id = ?').run('accepted', reqId);
    io.to('user:' + fromUserId).emit('dm:new', { threadId: accepted.id, from: userId });
    return res.json({ success: true, threadId: accepted.id });
  } catch (e) {
    logger.error('[dm/requests/:id/accept] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/dm/requests/:id/decline
app.post('/api/dm/requests/:id/decline', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var reqId = String(req.params.id || '');
    var myProfile = db.prepare('SELECT username FROM user_profiles WHERE user_id = ?').get(userId);
    var myUsername = (myProfile && myProfile.username) || userId;
    var dmReq = db.prepare('SELECT id FROM dm_requests WHERE id = ? AND ' + _DM_REQ_MINE + ' AND status = ?').get(reqId, userId, myUsername, 'pending');
    if (!dmReq) return res.status(404).json({ error: 'Request not found or already handled' });
    db.prepare('UPDATE dm_requests SET status = ? WHERE id = ?').run('declined', reqId);
    return res.json({ success: true });
  } catch (e) {
    logger.error('[dm/requests/:id/decline] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/dm/threads — list all threads for the current user
app.get('/api/dm/threads', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var rows = db.prepare(
      'SELECT t.id, t.user_a, t.user_b, t.created_at, ' +
      '(SELECT body FROM dm_messages WHERE thread_id = t.id ORDER BY created_at DESC LIMIT 1) AS last_body, ' +
      '(SELECT created_at FROM dm_messages WHERE thread_id = t.id ORDER BY created_at DESC LIMIT 1) AS last_ts, ' +
      'CASE WHEN t.user_a = ? THEN up_b.display_name ELSE up_a.display_name END AS partner_name, ' +
      'CASE WHEN t.user_a = ? THEN t.user_b ELSE t.user_a END AS partner_id ' +
      'FROM dm_threads t ' +
      'LEFT JOIN user_profiles up_a ON up_a.user_id = t.user_a ' +
      'LEFT JOIN user_profiles up_b ON up_b.user_id = t.user_b ' +
      'WHERE t.user_a = ? OR t.user_b = ? ORDER BY COALESCE(last_ts, t.created_at) DESC LIMIT 50'
    ).all(userId, userId, userId, userId);
    return res.json({ threads: rows });
  } catch (e) {
    logger.error('[dm/threads GET] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/replay/activity?roomId=&from=&to=&buckets= — public activity timeline
// for a replay: per-bucket chat and gift COUNTS only (no text, names or amounts).
var replayActivity = require('./lib/replayActivity');
var replayActivityRateLimit = rateLimit({ windowMs: 60 * 1000, max: 30, message: { error: 'Too many requests' } });
app.get('/api/replay/activity', replayActivityRateLimit, function(req, res) {
  var roomId = String(req.query.roomId || '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(roomId)) return res.status(400).json({ error: 'invalid room' });
  if (roomPrivateMap.has(roomId)) return res.status(404).json({ error: 'Not found' });
  var win = replayActivity.parseWindow(req.query);
  if (!win) return res.status(400).json({ error: 'from and to (unix seconds) required' });
  try {
    var chatTs = db.prepare('SELECT ts FROM chat_history WHERE room_id = ? AND ts BETWEEN ? AND ? LIMIT 50000')
      .all(roomId, win.from, win.to).map(function(r) { return r.ts; });
    var giftTs = db.prepare('SELECT ts FROM gifts WHERE room_id = ? AND ts BETWEEN ? AND ? LIMIT 50000')
      .all(roomId, win.from, win.to).map(function(r) { return r.ts; });
    res.set('Cache-Control', 'public, max-age=60');
    return res.json(replayActivity.bucketize(chatTs, giftTs, win.from, win.to, win.buckets));
  } catch (e) {
    logger.error('[replay/activity] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// Replay chapter titles (lib/chapterTitles.js): a name for each busy moment,
// written by the AI from that moment's chat text, or the chat's own most
// repeated phrase when there's no AI key or the hourly AI budget is spent.
var _chapterAiCalls = [];
var chapterTitles = require('./lib/chapterTitles').create({
  ask: process.env.OPENROUTER_API_KEY ? function(system, user) {
    return require('./llm').getClient().messages.create({
      model: 'anthropic/claude-haiku-4.5', max_tokens: 300, system: system, allowFree: true, // public chat text
      messages: [{ role: 'user', content: user }]
    }).then(function(r) { return r.content && r.content[0] ? r.content[0].text : ''; });
  } : null,
  aiBudget: function() {
    var now = Date.now();
    while (_chapterAiCalls.length && now - _chapterAiCalls[0] > 3600 * 1000) _chapterAiCalls.shift();
    if (_chapterAiCalls.length >= 60) return false;
    _chapterAiCalls.push(now);
    return true;
  }
});
// 🛍 Shoppable replay: the products shown during the show, as segments of the
// replay (seconds from its start). Only products still on sale are listed.
app.get('/api/replay/shop', replayActivityRateLimit, function(req, res) {
  var roomId = String(req.query.roomId || '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(roomId)) return res.status(400).json({ error: 'invalid room' });
  if (roomPrivateMap.has(roomId)) return res.status(404).json({ error: 'Not found' });
  var win = replayActivity.parseWindow(req.query);
  if (!win) return res.status(400).json({ error: 'from and to (unix seconds) required' });
  try {
    var items = liveShop.replayItems(db, roomId, win.from, win.to, function(id) { var l = affiliates.publicLink(id); return l ? liveShop.card(l) : null; });
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ items: items });
  } catch (e) {
    logger.error('[replay/shop] ' + e.message);
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/replay/chapters', replayActivityRateLimit, function(req, res) {
  var roomId = String(req.query.roomId || '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(roomId)) return res.status(400).json({ error: 'invalid room' });
  if (roomPrivateMap.has(roomId)) return res.status(404).json({ error: 'Not found' });
  var win = replayActivity.parseWindow(req.query);
  if (!win) return res.status(400).json({ error: 'from and to (unix seconds) required' });
  var items;
  try {
    var chatTs = db.prepare('SELECT ts FROM chat_history WHERE room_id = ? AND ts BETWEEN ? AND ? LIMIT 50000')
      .all(roomId, win.from, win.to).map(function(r) { return r.ts; });
    var giftTs = db.prepare('SELECT ts FROM gifts WHERE room_id = ? AND ts BETWEEN ? AND ? LIMIT 50000')
      .all(roomId, win.from, win.to).map(function(r) { return r.ts; });
    var act = replayActivity.bucketize(chatTs, giftTs, win.from, win.to, win.buckets);
    var msgStmt = db.prepare('SELECT message FROM chat_history WHERE room_id = ? AND ts BETWEEN ? AND ? ORDER BY ts LIMIT 30');
    items = act.peaks.map(function(p) {
      var start = win.from + p.offset;
      var end = Math.ceil(start + act.bucketSecs);
      return { offset: p.offset, kind: p.kind, messages: msgStmt.all(roomId, start, end).map(function(r) { return r.message; }) };
    });
  } catch (e) {
    logger.error('[replay/chapters] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
  chapterTitles.titles(roomId + '|' + win.from + '|' + win.to + '|' + win.buckets, items).then(function(out) {
    res.set('Cache-Control', 'public, max-age=60');
    res.json(out);
  });
});

// Clip insights (lib/clipInsights.js): viewers' moment feed records views,
// likes, shares and replay opens; creators see how each clipped moment did.
var clipInsights = require('./lib/clipInsights').create(db);

// Fans (lib/fanCrm.js): supporters by spend and recency, and opt-in
// "email me when they go live" with one-click unsubscribe.
var notifications = require('./notifications');
var fanCrm = require('./lib/fanCrm').create({ db: db });
var fanEmailLimiter = fanNudge.createLimiter(2 * 3600 * 1000);   // one live email per creator per 2 h
var _appUrl = (process.env.PUBLIC_APP_URL || (process.env.FRONTEND_ORIGIN || 'https://seewhylive.online').split(',')[0].trim()).replace(/\/+$/, '');
var _UUID_RE_FANS = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A fan's "email me when <creator> goes live" switch.
app.get('/api/fans/email-alert', function(req, res) {
  var me = _jwtUserId(req);
  var creatorId = String(req.query.creatorId || '');
  if (!_UUID_RE_FANS.test(creatorId)) return res.status(400).json({ error: 'creatorId required' });
  res.set('Cache-Control', 'private, no-store');
  res.json({ signedIn: !!me, on: !!me && fanCrm.isOptedIn(creatorId, me), self: me === creatorId });
});
// Discord role sync (lib/discordSync.js): active subscribers get the
// creator's Discord role. Off until the DISCORD_* keys are set.
var discordSync = require('./lib/discordSync').create({
  db: db, appUrl: _appUrl, secret: process.env.JWT_SECRET || 'dev', logger: logger,
  apiBase: process.env.NODE_ENV !== 'production' && process.env.DISCORD_API_BASE ? process.env.DISCORD_API_BASE : undefined,
});
var _discordSyncNow = new Map();
var _DISCORD_ERR = {
  not_configured: 'Discord isn’t set up on this server yet.', link_first: 'Link your own Discord account first.',
  bad_ids: 'Server ID and role ID are the long numbers Discord shows with Developer Mode on.',
  bot_not_in_server: 'Add the SeeWhy LIVE bot to that server first.', not_owner: 'You can only use a server you own.',
  no_such_role: 'That role isn’t in that server.', role_not_assignable: 'Pick a normal role, not @everyone or a bot’s role.',
  discord_refused: 'Discord didn’t answer. Try again in a minute.', not_set_up: 'Save a server and role first.',
};
function _discordErr(res, code, status) { return res.status(status || 400).json({ error: _DISCORD_ERR[code] || 'Something went wrong', code: code }); }
app.get('/api/discord/status', function(req, res) {
  var uid = _jwtUserId(req);
  if (!uid) return res.status(401).json({ error: 'Sign in first' });
  res.json({ configured: discordSync.configured().oauth, linked: discordSync.link(uid) && { name: discordSync.link(uid).name } });
});
app.post('/api/discord/link', function(req, res) {
  var uid = _jwtUserId(req);
  if (!uid) return res.status(401).json({ error: 'Sign in first' });
  var url = discordSync.authorizeUrl(uid);
  if (!url) return _discordErr(res, 'not_configured', 503);
  res.json({ url: url });
});
app.get('/api/discord/callback', function(req, res) {
  var back = function(v) { res.redirect(302, _appUrl + '/?tab=settings&discord=' + encodeURIComponent(v)); };
  if (req.query.error) return back('cancelled');
  discordSync.finishLink(req.query.code, req.query.state).then(function(r) {
    back(r.ok ? 'linked' : r.error);
  }, function(e) { logger.warn('[discord] link failed: ' + e.message); back('discord_refused'); });
});
app.delete('/api/discord/link', function(req, res) {
  var uid = _jwtUserId(req);
  if (!uid) return res.status(401).json({ error: 'Sign in first' });
  discordSync.unlink(uid).then(function() { res.json({ ok: true }); }, function() { res.status(500).json({ error: 'Could not unlink' }); });
});
function _discordCreatorView(uid) {
  var g = discordSync.guildOf(uid);
  var last = null;
  try { last = g && g.last_result ? JSON.parse(g.last_result) : null; } catch (e) {}
  return {
    configured: discordSync.configured(), linked: discordSync.link(uid) && { name: discordSync.link(uid).name },
    guild: g ? { guildId: g.guild_id, roleId: g.role_id, enabled: !!g.enabled, lastSyncAt: g.last_sync_at, lastResult: last } : null,
  };
}
app.get('/api/creator/discord', function(req, res) {
  var uid = _jwtUserId(req);
  if (!uid) return res.status(401).json({ error: 'Sign in first' });
  res.json(_discordCreatorView(uid));
});
app.put('/api/creator/discord', function(req, res) {
  var uid = _jwtUserId(req);
  if (!uid) return res.status(401).json({ error: 'Sign in first' });
  discordSync.saveGuild(uid, req.body || {}).then(function(r) {
    if (!r.ok) return _discordErr(res, r.error, r.error === 'not_configured' ? 503 : 400);
    res.json(Object.assign({ guildName: r.guildName, roleName: r.roleName }, _discordCreatorView(uid)));
  }, function(e) { logger.warn('[discord] save failed: ' + e.message); _discordErr(res, 'discord_refused', 502); });
});
app.post('/api/creator/discord/sync', function(req, res) {
  var uid = _jwtUserId(req);
  if (!uid) return res.status(401).json({ error: 'Sign in first' });
  var last = _discordSyncNow.get(uid) || 0;
  if (Date.now() - last < 60000) return res.status(429).json({ error: 'You can sync once a minute.' });
  _discordSyncNow.set(uid, Date.now());
  discordSync.syncCreator(uid).then(function(r) {
    if (!r.ok) return _discordErr(res, r.error, r.error === 'not_configured' ? 503 : 400);
    res.json(Object.assign({ result: r }, _discordCreatorView(uid)));
  }, function(e) { logger.warn('[discord] sync failed: ' + e.message); _discordErr(res, 'discord_refused', 502); });
});
setInterval(function() { discordSync.syncAll().catch(function() {}); }, 30 * 60 * 1000).unref();

// ─── WhatsApp & Telegram (lib/messengers.js, lib/telegramBot.js) ─────────────
// WhatsApp: the creator's Channel / group link, shown in their room.
// Telegram: one SeeWhy bot posts "I'm live" to the creator's channel/group and
// DMs fans who asked. Off until TELEGRAM_BOT_TOKEN is set; never logged.
var messengers = require('./lib/messengers').create({ db: db });
var telegram = require('./lib/telegramBot').create({
  db: db, secret: process.env.JWT_SECRET || 'dev', logger: logger,
  apiBase: process.env.NODE_ENV !== 'production' && process.env.TELEGRAM_API_BASE ? process.env.TELEGRAM_API_BASE : undefined,
  nameOf: function(creatorId) {
    if (!pgDb || !_UUID_RE_FANS.test(String(creatorId))) return Promise.resolve(null);
    return pgDb.query('SELECT username FROM users WHERE id::text = $1 AND deleted_at IS NULL', [String(creatorId)])
      .then(function(r) { return r.rows[0] ? require('./lib/displayName').clean(r.rows[0].username) : null; });
  },
});
if (telegram.configured()) {
  var _tgHook = process.env.TELEGRAM_WEBHOOK_URL || (process.env.NODE_ENV === 'production' ? (process.env.PUBLIC_API_URL || 'https://api.seewhylive.online').replace(/\/+$/, '') + '/api/telegram/webhook' : null);
  telegram.start(_tgHook).then(function(ok) { if (ok) logger.info('[telegram] bot ready', { bot: telegram.botName(), webhook: !!_tgHook }); });
}
function _hostMessengers(hostId) {
  if (!hostId) return null;
  var m = messengers.get(hostId);
  var alerts = telegram.ready() ? telegram.fanUrl(hostId) : null;
  if (!m.whatsapp && !m.telegram && !alerts) return null;
  return { whatsapp: m.whatsapp, telegram: m.telegram, telegramAlerts: alerts };
}
app.post('/api/telegram/webhook', function(req, res) {
  if (!telegram.configured() || !telegram.verify(req.get('X-Telegram-Bot-Api-Secret-Token'))) return res.status(401).end();
  res.json({ ok: true });                       // answer fast; Telegram retries slow webhooks
  telegram.handleUpdate(req.body).catch(function(e) { logger.warn('[telegram] update failed', { error: e.message }); });
});
app.get('/api/creators/:id/messengers', function(req, res) {
  var id = String(req.params.id || '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return res.status(400).json({ error: 'bad id' });
  res.set('Cache-Control', 'public, max-age=60');
  res.json(_hostMessengers(id) || {});
});
function _messengerSettings(uid) {
  return {
    links: messengers.get(uid),
    telegram: { configured: telegram.configured(), ready: telegram.ready(), bot: telegram.botName() ? '@' + telegram.botName() : null,
      chats: telegram.chats(uid).map(function(c) { return { id: c.id, title: c.title, kind: c.kind }; }), fans: telegram.fanCount(uid), alertsUrl: telegram.fanUrl(uid) },
  };
}
app.get('/api/creator/messengers', function(req, res) {
  var uid = _jwtUserId(req);
  if (!uid) return res.status(401).json({ error: 'Sign in first' });
  res.set('Cache-Control', 'private, no-store');
  res.json(_messengerSettings(uid));
});
app.put('/api/creator/messengers', function(req, res) {
  var uid = _jwtUserId(req);
  if (!uid) return res.status(401).json({ error: 'Sign in first' });
  var b = req.body || {}, body = {};
  if ('whatsapp' in b) body.whatsapp = b.whatsapp;
  if ('telegram' in b) body.telegram = b.telegram;
  var r = messengers.save(uid, body);
  if (!r.ok) return res.status(400).json({ error: r.error, field: r.field });
  res.json(_messengerSettings(uid));
});
app.post('/api/creator/telegram/code', function(req, res) {
  var uid = _jwtUserId(req);
  if (!uid) return res.status(401).json({ error: 'Sign in first' });
  if (!telegram.ready()) return res.status(503).json({ error: 'Telegram isn\u2019t set up on this server yet.' });
  res.set('Cache-Control', 'private, no-store');
  res.json(telegram.newCode(uid));
});
app.delete('/api/creator/telegram/chats/:chatId', function(req, res) {
  var uid = _jwtUserId(req);
  if (!uid) return res.status(401).json({ error: 'Sign in first' });
  telegram.unlinkChat(uid, String(req.params.chatId || '').slice(0, 32));
  res.json(_messengerSettings(uid));
});
var _tgTestAt = new Map();
app.post('/api/creator/telegram/test', function(req, res) {
  var uid = _jwtUserId(req);
  if (!uid) return res.status(401).json({ error: 'Sign in first' });
  if (!telegram.ready()) return res.status(503).json({ error: 'Telegram isn\u2019t set up on this server yet.' });
  if (!telegram.chats(uid).length) return res.status(400).json({ error: 'Connect a Telegram channel or group first' });
  if (Date.now() - (_tgTestAt.get(uid) || 0) < 60000) return res.status(429).json({ error: 'One test a minute' });
  _tgTestAt.set(uid, Date.now());
  telegram.testPost(uid, { hostName: (req.body && req.body.name) || 'You', title: 'Your stream title shows here', url: _appUrl }).then(function(r) {
    res.json({ ok: true, sent: r.sent || 0, failed: r.failed || 0 });
  }, function() { res.status(502).json({ error: 'Telegram didn\u2019t answer. Try again in a minute.' }); });
});

app.put('/api/fans/email-alert', function(req, res) {
  var me = _jwtUserId(req);
  if (!me) return res.status(401).json({ error: 'Sign in to get emails when they go live' });
  var creatorId = String((req.body && req.body.creatorId) || '');
  if (!_UUID_RE_FANS.test(creatorId)) return res.status(400).json({ error: 'creatorId required' });
  try {
    if (req.body.on) fanCrm.optIn(creatorId, me); else fanCrm.optOut(creatorId, me);
    res.json({ on: fanCrm.isOptedIn(creatorId, me) });
  } catch (e) { res.status(e.status || 500).json({ error: e.code === 'own_channel' ? 'This is your own channel' : 'Could not save' }); }
});
// One-click unsubscribe from the email link (GET for people, POST for mail apps).
function _fanUnsub(req, res) {
  var token = String((req.query && req.query.t) || '');
  var creatorId = fanCrm.unsubscribe(token);
  res.set('Cache-Control', 'no-store');
  if (req.method === 'POST') return res.status(creatorId ? 200 : 404).json({ ok: !!creatorId });
  res.status(creatorId ? 200 : 404).type('html').send('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Unsubscribed</title>' +
    '<div style="font-family:Arial,sans-serif;max-width:480px;margin:60px auto;padding:0 20px;color:#1a140c">' +
    (creatorId ? '<h1 style="font-size:22px">You\'re unsubscribed</h1><p>You won\'t get going-live emails from this creator anymore. You can turn them back on from their channel.</p>'
      : '<h1 style="font-size:22px">Link already used</h1><p>These emails are already off, or the link is out of date.</p>') +
    '<p><a href="' + _appUrl + '/">Back to SeeWhy LIVE</a></p></div>');
}
app.get('/api/fans/unsubscribe', _fanUnsub);
app.post('/api/fans/unsubscribe', _fanUnsub);
// Fan-subscription health (lib/subscriberMetrics.js): recurring revenue, churn, retention, lifetime value.
app.get('/api/creator/subscriber-metrics', function(req, res) {
  var me = _jwtUserId(req);
  if (!me) return res.status(401).json({ error: 'sign in required' });
  res.set('Cache-Control', 'private, no-store');
  try { res.json(require('./lib/subscriberMetrics').forCreator(db, me, { months: parseInt(req.query.months, 10) || 6 })); }
  catch (e) { logger.warn('[subscriber-metrics] ' + e.message); res.status(500).json({ error: 'Could not load subscriber metrics' }); }
});
// The creator's fans: supporters in groups, plus follower and email-alert counts. No email addresses.
app.get('/api/creator/fans', function(req, res) {
  var me = _jwtUserId(req);
  if (!me) return res.status(401).json({ error: 'sign in required' });
  res.set('Cache-Control', 'private, no-store');
  var out = fanCrm.supporters(me);
  out.emailAlerts = fanCrm.optinCount(me);
  pgDb.query('SELECT COUNT(*)::int AS n FROM follows WHERE following_id = $1', [me])
    .then(function(r) { out.followers = r.rows[0] ? r.rows[0].n : 0; }, function() { out.followers = null; })
    .then(function() { res.json(out); });
});
var _clipSalt = crypto.createHash('sha256').update('clip-views|' + (process.env.JWT_SECRET || '')).digest('hex');
var clipEventRateLimit = rateLimit({ windowMs: 60 * 1000, max: 120, message: { error: 'Too many requests' } });
function _clipViewer(req) {
  return require('./lib/clipInsights').viewerKey({ userId: _jwtUserId(req), anonId: req.body && req.body.anonId, ip: req.ip, salt: _clipSalt });
}
function _publicMarker(id) {
  var m = clipInsights.marker(id);
  if (!m || roomPrivateMap.has(m.room_id)) return null;
  return m;
}
app.post('/api/moments/:id/event', clipEventRateLimit, function(req, res) {
  var kind = String((req.body && req.body.kind) || '');
  if (require('./lib/clipInsights').KINDS.indexOf(kind) === -1) return res.status(400).json({ error: 'invalid kind' });
  try {
    var m = _publicMarker(req.params.id);
    if (!m) return res.status(404).json({ error: 'Not found' });
    return res.json({ ok: true, counted: clipInsights.record(m.id, kind, _clipViewer(req)) });
  } catch (e) {
    logger.error('[moments/event] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});
app.post('/api/moments/:id/like', clipEventRateLimit, function(req, res) {
  var uid = _jwtUserId(req);
  if (!uid || String(uid).startsWith('anon')) return res.status(401).json({ error: 'Sign in to like moments' });
  try {
    var m = _publicMarker(req.params.id);
    if (!m) return res.status(404).json({ error: 'Not found' });
    return res.json(clipInsights.setLike(m.id, _clipViewer(req), !(req.body && req.body.on === false)));
  } catch (e) {
    logger.error('[moments/like] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});
app.get('/api/moments/likes', replayActivityRateLimit, function(req, res) {
  var ids = String(req.query.ids || '').split(',').filter(Boolean).slice(0, 50);
  try {
    var uid = _jwtUserId(req);
    var visible = ids.filter(function(id) { return !!_publicMarker(id); });
    return res.json({ likes: clipInsights.likesFor(visible, uid ? _clipViewer(req) : null) });
  } catch (e) {
    logger.error('[moments/likes] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});
app.get('/api/creator/clip-insights', requireAuth, function(req, res) {
  try {
    res.set('Cache-Control', 'private, no-store');
    return res.json(clipInsights.insights(req.user.id, { days: req.query.days }));
  } catch (e) {
    logger.error('[creator/clip-insights] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/replay/moments?roomId=&from=&to= — public clip moments inside a replay
// window (offset into the video, label, who clipped it by display name).
app.get('/api/replay/moments', replayActivityRateLimit, function(req, res) {
  var roomId = String(req.query.roomId || '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(roomId)) return res.status(400).json({ error: 'invalid room' });
  if (roomPrivateMap.has(roomId)) return res.status(404).json({ error: 'Not found' });
  var win = replayActivity.parseWindow(req.query);
  if (!win) return res.status(400).json({ error: 'from and to (unix seconds) required' });
  try {
    var rows = db.prepare('SELECT id, ts, label, marked_by FROM clip_markers WHERE room_id = ? AND ts BETWEEN ? AND ? ORDER BY ts ASC LIMIT ?')
      .all(roomId, win.from, win.to, replayActivity.MAX_MOMENTS);
    res.set('Cache-Control', 'public, max-age=60');
    return res.json({ moments: replayActivity.moments(rows, win.from) });
  } catch (e) {
    logger.error('[replay/moments] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/replay/attendance?roomId=&from=&to= — how many people were at the
// broadcast a public replay came from ("N were there"). Counts only.
app.get('/api/replay/attendance', replayActivityRateLimit, function(req, res) {
  var roomId = String(req.query.roomId || '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(roomId)) return res.status(400).json({ error: 'invalid room' });
  if (roomPrivateMap.has(roomId)) return res.status(404).json({ error: 'Not found' });
  var win = replayActivity.parseWindow(req.query);
  if (!win) return res.status(400).json({ error: 'from and to (unix seconds) required' });
  try {
    // A broadcast that overlaps the window, give or take an hour for upload lag.
    var slack = 3600;
    var rows = db.prepare('SELECT unique_viewers, peak_viewers FROM broadcasts WHERE room_id = ? AND started_at <= ? AND COALESCE(ended_at, started_at) >= ? ORDER BY started_at DESC LIMIT 10')
      .all(roomId, (win.to + slack) * 1000, (win.from - slack) * 1000);
    res.set('Cache-Control', 'public, max-age=120');
    return res.json({ attendance: replayActivity.attendance(rows) });
  } catch (e) {
    logger.error('[replay/attendance] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/chat/my-recent — last N chat messages across the user's own rooms
app.get('/api/chat/my-recent', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 30, 1), 100);
    var rows = db.prepare(
      'SELECT ch.id, ch.user_id, ch.username, ch.message, ch.ts ' +
      'FROM chat_history ch ' +
      'JOIN rooms r ON r.room_id = ch.room_id ' +
      'WHERE r.host_id = ? ' +
      'ORDER BY ch.ts DESC LIMIT ?'
    ).all(userId, limit);
    return res.json(rows.map(function(r) {
      return { id: r.id, user_id: r.user_id, user_name: r.username, content: r.message, ts: r.ts };
    }));
  } catch (err) {
    logger.error('[chat/my-recent] ' + err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/chat/history?roomId=<id>&limit=<n> — recent chat messages for AI moderation
app.get('/api/chat/history', requireAuth, function(req, res) {
  try {
    var roomId = String(req.query.roomId || '').slice(0, 100);
    if (!roomId) return res.status(400).json({ error: 'roomId required' });
    // Private, paid and subscriber-only rooms (and rooms that ended private):
    // only people who may watch the room read its chat.
    var _chUid = req.user && (req.user.userId || req.user.id);
    var _chWasPrivate = false;
    try { var _chThr = db.prepare('SELECT was_private FROM room_threads WHERE room_id = ?').get(roomId); _chWasPrivate = !!(_chThr && _chThr.was_private); } catch (e) {}
    if ((_isRoomGated(roomId) || _chWasPrivate) && !_userMayWatch(roomId, _chUid) && !requireAuth.isSiteOperator(req)) {
      return res.status(403).json({ error: 'This room\'s chat is only for people in it.' });
    }
    var limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 500);
    var rows = db.prepare(
      'SELECT id, user_id, username, message, ts FROM chat_history WHERE room_id = ? ORDER BY ts DESC LIMIT ?'
    ).all(roomId, limit);
    return res.json(rows.map(function(r) {
      return { id: r.id, user_id: r.user_id, user_name: r.username, content: r.message, ts: r.ts };
    }));
  } catch (err) {
    logger.error('[chat/history] ' + err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/room-settings/:roomId — fetch room permission settings
app.get('/api/room-settings/:roomId', requireAuth, function(req, res) {
  try {
    var roomId = String(req.params.roomId || '').slice(0, 100);
    if (!roomId) return res.status(400).json({ error: 'roomId required' });
    var row = db.prepare('SELECT * FROM room_settings WHERE room_id = ?').get(roomId);
    if (!row) return res.json({ room_id: roomId, chat_permission: 'everyone', raise_hand_permission: 'everyone', screen_share_permission: 'everyone', studio_mode: false, vs_callouts: true, show_level_ups: true, replay_enabled: false, backdrop_theme: 'default' });
    return res.json({
      room_id: row.room_id,
      chat_permission: row.chat_permission,
      raise_hand_permission: row.raise_hand_permission,
      screen_share_permission: row.screen_share_permission,
      studio_mode: row.studio_mode === 1,
      vs_callouts: row.vs_callouts === 1,
      show_level_ups: row.show_level_ups === 1,
      replay_enabled: row.replay_enabled === 1,
      backdrop_theme: row.backdrop_theme || 'default',
    });
  } catch (err) {
    logger.error('[room-settings GET] ' + err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Is the signed-in caller this room's host (rooms.host_id), or a site operator?
// The account role in the token says nothing about whose room this is.
function _callerHostsRoom(req, roomId) {
  if (requireAuth.isSiteOperator(req)) return true;
  var uid = req.user && (req.user.id || req.user.userId);
  if (!uid || !roomId) return false;
  try {
    var r = db.prepare('SELECT host_id FROM rooms WHERE room_id = ?').get(String(roomId));
    return !!(r && r.host_id === uid);
  } catch (_) { return false; }
}

// PUT /api/room-settings/:roomId — upsert room permission settings (the room's host only)
app.put('/api/room-settings/:roomId', requireAuth, function(req, res) {
  try {
    var roomId = String(req.params.roomId || '').slice(0, 100);
    if (!roomId) return res.status(400).json({ error: 'roomId required' });
    if (!_callerHostsRoom(req, roomId)) return res.status(403).json({ error: 'forbidden' });
    var ALLOWED_PERMS = ['everyone', 'followers', 'subscribers', 'off'];
    var chatPerm = ALLOWED_PERMS.includes(req.body.chat_permission) ? req.body.chat_permission : 'everyone';
    var raisePerm = ALLOWED_PERMS.includes(req.body.raise_hand_permission) ? req.body.raise_hand_permission : 'everyone';
    var screenPerm = ALLOWED_PERMS.includes(req.body.screen_share_permission) ? req.body.screen_share_permission : 'everyone';
    var studioMode = req.body.studio_mode ? 1 : 0;
    var vsCallouts = req.body.vs_callouts !== false ? 1 : 0;
    var showLevelUps = req.body.show_level_ups !== false ? 1 : 0;
    var replayEnabled = req.body.replay_enabled ? 1 : 0;
    var BACKDROP_THEMES = ['default','neon-gold','midnight-blue','fire-zone','sunset-stage','gta-night','neon-arcade','emerald','crimson-heat','cosmic'];
    var backdropTheme = BACKDROP_THEMES.includes(req.body.backdrop_theme) ? req.body.backdrop_theme : 'default';
    db.prepare(
      'INSERT INTO room_settings (room_id, host_id, chat_permission, raise_hand_permission, screen_share_permission, studio_mode, vs_callouts, show_level_ups, replay_enabled, backdrop_theme, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?) ' +
      'ON CONFLICT(room_id) DO UPDATE SET chat_permission=excluded.chat_permission, raise_hand_permission=excluded.raise_hand_permission, screen_share_permission=excluded.screen_share_permission, studio_mode=excluded.studio_mode, vs_callouts=excluded.vs_callouts, show_level_ups=excluded.show_level_ups, replay_enabled=excluded.replay_enabled, backdrop_theme=excluded.backdrop_theme, updated_at=excluded.updated_at'
    ).run(roomId, req.user.id, chatPerm, raisePerm, screenPerm, studioMode, vsCallouts, showLevelUps, replayEnabled, backdropTheme, Date.now());
    return res.json({ ok: true });
  } catch (err) {
    logger.error('[room-settings PUT] ' + err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/dm/threads/:threadId/messages
app.get('/api/dm/threads/:threadId/messages', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var threadId = String(req.params.threadId || '');
    var thread = db.prepare('SELECT id FROM dm_threads WHERE id = ? AND (user_a = ? OR user_b = ?)').get(threadId, userId, userId);
    if (!thread) return res.status(404).json({ error: 'Thread not found' });
    var msgs = db.prepare(
      'SELECT id, sender_id, body, type, created_at FROM dm_messages WHERE thread_id = ? ORDER BY created_at ASC LIMIT 200'
    ).all(threadId);
    return res.json({ messages: msgs });
  } catch (e) {
    logger.error('[dm/threads/:id/messages GET] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/dm/threads/:threadId/messages
app.post('/api/dm/threads/:threadId/messages', requireAuth, dmRateLimit, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var threadId = String(req.params.threadId || '');
    var body = String(req.body.body || '').trim().slice(0, 2000);
    if (!body) return res.status(400).json({ error: 'body is required' });
    // Never pass on a stream or API key, even in a private message.
    var bodyGuard = safetyLib.guardSecrets(body);
    body = bodyGuard.text;
    if (bodyGuard.hidden && !body.replace(/\[[^\]]+\]/g, '').trim()) return res.status(400).json({ error: 'That looked like a stream or API key, so it was not sent. Never share keys, even in messages.', guarded: 'secret' });
    var thread = db.prepare('SELECT id, user_a, user_b FROM dm_threads WHERE id = ? AND (user_a = ? OR user_b = ?)').get(threadId, userId, userId);
    if (!thread) return res.status(404).json({ error: 'Thread not found' });
    var otherId = thread.user_a === userId ? thread.user_b : thread.user_a;
    var threadBlocked = db.prepare('SELECT 1 FROM user_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)').get(userId, otherId, otherId, userId);
    if (threadBlocked) return res.status(403).json({ error: 'Blocked' });
    var now = Math.floor(Date.now() / 1000);
    var msgId = uuidv4();
    db.prepare('INSERT INTO dm_messages (id, thread_id, sender_id, body, type, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(msgId, threadId, userId, body, 'text', now);
    io.to('user:' + otherId).emit('dm:new', { threadId: threadId, from: userId });
    return res.json({ success: true, id: msgId, guarded: bodyGuard.hidden ? 'secret' : undefined });
  } catch (e) {
    logger.error('[dm/threads/:id/messages POST] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// ── Send a room to people (share sheet) ──────────────────────────────────
// Only to people you already have a DM conversation with; see lib/roomShare.js.
var roomShare = require('./lib/roomShare').create({ db: db, uuid: uuidv4, emit: function(uid, ev, data) { io.to('user:' + uid).emit(ev, data); } });
app.get('/api/share/people', requireAuth, function(req, res) {
  try {
    res.set('Cache-Control', 'no-store');
    return res.json({ people: roomShare.people(req.user.id, req.query.limit) });
  } catch (e) {
    logger.error('[share/people] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});
app.post('/api/share/room', requireAuth, dmRateLimit, function(req, res) {
  try {
    var b = req.body || {};
    var roomId = String(b.roomId || '');
    if (!ROOM_ID_RE.test(roomId)) return res.status(400).json({ error: 'invalid room' });
    // A private room's link goes out only from its host.
    var live = rooms.get(roomId);
    var hostId = (live && live.hostUserId) || ((db.prepare('SELECT host_id FROM rooms WHERE room_id = ?').get(roomId) || {}).host_id);
    if (roomPrivateMap.has(roomId) && hostId !== req.user.id) return res.status(403).json({ error: 'Only the host can share a private room' });
    var origin = (process.env.PUBLIC_APP_URL || (process.env.FRONTEND_ORIGIN || 'https://seewhylive.online').split(',')[0].trim()).replace(/\/+$/, '');
    var url = origin + (roomId === '6990f5f2-4823-453e-a1fc-dc9d00000000' ? '/' : '/?room=' + encodeURIComponent(roomId));
    var r = roomShare.send(req.user.id, b.to, { title: b.title, url: url });
    if (r.error) return res.status(r.status).json({ error: r.error });
    return res.json(r);
  } catch (e) {
    logger.error('[share/room] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// ── Easy joining: welcome card + join codes ──────────────────────────────

// GET /api/rooms/:roomId/host-card — who hosts a room, for the welcome card's
// "Follow @host" (public: the host's id and display name only).
app.get('/api/rooms/:roomId/host-card', function(req, res) {
  var roomId = String(req.params.roomId || '');
  if (!ROOM_ID_RE.test(roomId)) return res.status(400).json({ error: 'invalid room' });
  var live = rooms.get(roomId);
  var hostId = (live && live.hostUserId) || ((db.prepare('SELECT host_id FROM rooms WHERE room_id = ?').get(roomId) || {}).host_id);
  if (!hostId || !/^[0-9a-f-]{36}$/i.test(String(hostId))) return res.json({ hostId: null });
  var liveName = null;
  if (live && live.guests) live.guests.forEach(function(g) { if (!liveName && g.guestId === hostId && g.username) liveName = g.username; });
  var reply = function(name) { res.set('Cache-Control', 'public, max-age=60'); res.json({ hostId: hostId, name: String(name || '').slice(0, 64) || null }); };
  if (liveName || !pgDb.isPgUp()) return reply(liveName);
  pgDb.query('SELECT display_name, username FROM users WHERE id = $1 AND deleted_at IS NULL', [hostId])
    .then(function(r) { var u = r.rows[0] || {}; reply(u.display_name || u.username); })
    .catch(function() { reply(null); });
});

// PUT /api/users/me/handle — pick your @handle (welcome card, profile).
var HANDLE_RE = /^[a-z0-9_]{3,20}$/;
var RESERVED_HANDLES = { admin: 1, host: 1, support: 1, seewhy: 1, seewhylive: 1, guest: 1, viewer: 1, anonymous: 1, moderator: 1, staff: 1, system: 1 };
app.put('/api/users/me/handle', requireAuth, dmRateLimit, async function(req, res) {
  var handle = String((req.body && req.body.handle) || '').trim().replace(/^@/, '').toLowerCase();
  if (!HANDLE_RE.test(handle)) return res.status(400).json({ error: '3–20 letters, numbers or _' });
  if (RESERVED_HANDLES[handle] || /^fan_/.test(handle)) return res.status(400).json({ error: 'That handle is reserved. Try another.' });
  if (!pgDb.isPgUp()) return res.status(503).json({ error: 'Try again shortly' });
  try {
    var taken = await pgDb.query('SELECT id FROM users WHERE lower(username) = $1 AND id <> $2 LIMIT 1', [handle, req.user.id]);
    if (taken.rows[0]) return res.status(409).json({ error: '@' + handle + ' is taken' });
    var r = await pgDb.query("UPDATE users SET username = $1, display_name = CASE WHEN coalesce(display_name, '') = '' THEN $1 ELSE display_name END WHERE id = $2 AND deleted_at IS NULL RETURNING username", [handle, req.user.id]);
    if (!r.rows[0]) return res.status(404).json({ error: 'Account not found' });
    return res.json({ ok: true, handle: r.rows[0].username });
  } catch (e) {
    if (e && e.code === '23505') return res.status(409).json({ error: '@' + handle + ' is taken' });
    logger.error('[users/me/handle] ' + e.message);
    return res.status(500).json({ error: 'Could not save your handle' });
  }
});

// Join codes (lib/joinCodes.js): a host makes a short code for the room,
// its watch party or a panel; anyone types it on the home page.
var joinCodes = require('./lib/joinCodes').create({ db: db });
var joinCodeRateLimit = rateLimit({ windowMs: 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, validate: { xForwardedForHeader: false }, message: { error: 'Too many tries — wait a minute.' } });
function _joinCodeOrigin() { return (process.env.PUBLIC_APP_URL || (process.env.FRONTEND_ORIGIN || 'https://seewhylive.online').split(',')[0].trim()).replace(/\/+$/, ''); }
var _MAIN_ROOM_ID = '6990f5f2-4823-453e-a1fc-dc9d00000000';
function _roomPath(roomId) { return roomId === _MAIN_ROOM_ID ? '/' : '/?room=' + encodeURIComponent(roomId); }
// Each creator's own room. The main site used to send everyone to one shared
// room (_MAIN_ROOM_ID), so only the account that first hosted it could ever go
// live there. Its owner keeps it (and its history); everyone else gets their
// own room, a random UUID so nobody can claim another creator's room first.
db.exec('CREATE TABLE IF NOT EXISTS user_rooms (user_id TEXT PRIMARY KEY, room_id TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL)');
function myRoomId(userId) {
  var uid = String(userId || '');
  var main = db.prepare('SELECT host_id FROM rooms WHERE room_id = ?').get(_MAIN_ROOM_ID);
  if (main && main.host_id === uid) return _MAIN_ROOM_ID;
  // One room per creator: an OBS channel set up earlier IS their room, so
  // encoder settings already saved keep landing where their audience is.
  var ch = null;
  try { ch = db.prepare('SELECT channel_id FROM ingest_credentials WHERE user_id = ?').get(uid); } catch (e) { /* table not made yet */ }
  if (ch && ch.channel_id) {
    db.prepare('INSERT INTO user_rooms (user_id, room_id, created_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET room_id = excluded.room_id').run(uid, ch.channel_id, Math.floor(Date.now() / 1000));
    return ch.channel_id;
  }
  var row = db.prepare('SELECT room_id FROM user_rooms WHERE user_id = ?').get(uid);
  if (row) return row.room_id;
  var id = require('crypto').randomUUID(); // rooms are UUIDs; v4 is random, so not guessable
  var now = Math.floor(Date.now() / 1000);
  db.prepare('INSERT OR IGNORE INTO user_rooms (user_id, room_id, created_at) VALUES (?,?,?)').run(uid, id, now);
  var mine = db.prepare('SELECT room_id FROM user_rooms WHERE user_id = ?').get(uid).room_id;
  // Theirs from the start: OBS can publish to it before they first go live.
  db.prepare('INSERT OR IGNORE INTO rooms (room_id, host_id, created_at) VALUES (?, ?, ?)').run(mine, uid, now);
  return mine;
}
app.get('/api/rooms/mine', requireAuth, function(req, res) {
  res.set('Cache-Control', 'no-store');
  try { var id = myRoomId(req.user.id || req.user.userId); res.json({ roomId: id, path: _roomPath(id) }); }
  catch (e) { logger.warn('[rooms/mine] ' + e.message); res.status(500).json({ error: 'Could not find your room' }); }
});
app.post('/api/join-codes', requireAuth, joinCodeRateLimit, async function(req, res) {
  try {
    var kind = String((req.body && req.body.kind) || '');
    var target = String((req.body && req.body.target) || '').trim();
    if (kind === 'room' || kind === 'party') {
      if (!ROOM_ID_RE.test(target)) return res.status(400).json({ error: 'invalid room' });
      var live = rooms.get(target);
      var hostId = (live && live.hostUserId) || ((db.prepare('SELECT host_id FROM rooms WHERE room_id = ?').get(target) || {}).host_id);
      var isCohost = false;
      if (live && live.guests) live.guests.forEach(function(g) { if (g.guestId === req.user.id && (g.role === 'host' || g.role === 'cohost')) isCohost = true; });
      if (hostId !== req.user.id && !isCohost && req.user.role !== 'admin') return res.status(403).json({ error: 'Only the host or a co-host can make a join code' });
    } else if (kind === 'panel') {
      target = target.toLowerCase();
      if (!/^[a-z0-9-]{1,80}$/.test(target)) return res.status(400).json({ error: 'invalid panel' });
      if (!pgDb.isPgUp()) return res.status(503).json({ error: 'Try again shortly' });
      var st;
      try {
        st = (await pgDb.query('SELECT creator_id FROM streams WHERE slug = $1 AND tenant_id = $2 LIMIT 1', [target, req.tenantId])).rows[0];
      } catch (e) {
        // 42703: no streams.slug column yet, so no panel has this link.
        if (!e || e.code !== '42703') throw e;
      }
      if (!st) return res.status(404).json({ error: 'Panel not found' });
      if (st.creator_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Only the panel host can make a join code' });
    } else {
      return res.status(400).json({ error: 'invalid kind' });
    }
    var c = joinCodes.issue(kind, target, req.user.id);
    if (!c) return res.status(500).json({ error: 'Could not make a code' });
    return res.json({ code: c.code, expiresAt: c.expiresAt, kind: kind });
  } catch (e) {
    logger.error('[join-codes] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});
app.get('/api/join-codes/:code', joinCodeRateLimit, function(req, res) {
  res.set('Cache-Control', 'no-store');
  var r = joinCodes.resolve(req.params.code);
  if (!r) return res.status(404).json({ error: 'No room with that code. Check it and try again.' });
  var path;
  if (r.kind === 'panel') path = '/panel/' + encodeURIComponent(r.target);
  else {
    path = _roomPath(r.target);
    // A locked room: the code carries its invite, as the invite link does.
    if (roomPrivateMap.has(r.target)) { var key = roomInvite.key(r.target); if (key) path += (path.indexOf('?') >= 0 ? '&' : '?') + 'invite=' + encodeURIComponent(key); }
    if (r.kind === 'party') path += (path.indexOf('?') >= 0 ? '&' : '?') + 'tab=watchparty';
  }
  return res.json({ kind: r.kind, path: path, url: _joinCodeOrigin() + path });
});

// ── User profile self-service ─────────────────────────────────────────────

// GET /api/users/me  — fetch current user's profile + notification prefs
app.get('/api/users/me', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var row = db.prepare('SELECT display_name, bio, avatar_emoji, tier, notify_new_stream, notify_tip, notify_subscriber, notify_email_digest FROM user_profiles WHERE user_id = ?').get(userId);
    return res.json({
      displayName:        (row && row.display_name)  || '',
      bio:                (row && row.bio)            || '',
      avatarEmoji:        (row && row.avatar_emoji)   || '🎭',
      tier:               (row && row.tier)           || 'free',
      notifyNewStream:    row ? row.notify_new_stream  !== 0 : true,
      notifyTip:          row ? row.notify_tip         !== 0 : true,
      notifySubscriber:   row ? row.notify_subscriber  !== 0 : true,
      notifyEmailDigest:  row ? row.notify_email_digest === 1 : false,
    });
  } catch (e) {
    logger.error('[users/me GET] ' + e.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

var VIZ_STYLES = ['ring', 'bars', 'wave', 'radial', 'grid', 'glow'];

function _refreshRoomAvatar(userId) {
  var av = roomAvatar.lookup(db, userId);
  var touched = new Set();
  var sids = io.sockets.adapter.rooms.get('user:' + userId);
  if (!sids) return;
  sids.forEach(function(sid) {
    var s = io.sockets.sockets.get(sid);
    if (!s) return;
    s.data.avatar = av;
    var rid = s.data.roomId;
    var room = rid && rooms.get(rid);
    var g = room && room.guests && room.guests.get(sid);
    if (!g) return;
    if (av) g.avatar = av; else delete g.avatar;
    touched.add(rid);
  });
  touched.forEach(function(rid) { emitRoster(rid, rooms.get(rid)); });
}

// PUT /api/users/me  — update display_name, bio, avatar_emoji
app.put('/api/users/me', requireAuth, async function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var body        = req.body;
    var displayName = typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 64) : null;
    var bio         = typeof body.bio === 'string' ? body.bio.trim().slice(0, 300) : null;
    var avatarEmoji = typeof body.avatarEmoji === 'string' ? body.avatarEmoji.trim().slice(0, 8) : null;
    var now = Math.floor(Date.now() / 1000);
    var existing = db.prepare('SELECT user_id FROM user_profiles WHERE user_id = ?').get(userId);
    if (!existing) {
      db.prepare('INSERT INTO user_profiles (user_id, display_name, bio, avatar_emoji, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(
        userId, displayName || '', bio || '', avatarEmoji || '🎭', now, now
      );
    } else {
      var fields = [];
      var params = [];
      if (displayName !== null) { fields.push('display_name = ?'); params.push(displayName); }
      if (bio !== null)         { fields.push('bio = ?');          params.push(bio); }
      if (avatarEmoji !== null) { fields.push('avatar_emoji = ?'); params.push(avatarEmoji); }
      if (fields.length === 0)  return res.json({ success: true });
      fields.push('updated_at = ?'); params.push(now);
      params.push(userId);
      db.prepare('UPDATE user_profiles SET ' + fields.join(', ') + ' WHERE user_id = ?').run(...params);
    }
    // A new avatar shows at once in any live room this person is in.
    if (avatarEmoji !== null) _refreshRoomAvatar(userId);
    // Mirror display_name and bio to Postgres users table so public profile reads stay consistent
    if (pgDb.isPgUp()) {
      var pgFields = [];
      var pgVals   = [];
      var pgIdx    = 1;
      if (displayName !== null) { pgFields.push('display_name = $' + pgIdx++); pgVals.push(displayName); }
      if (bio !== null)         { pgFields.push('bio = $' + pgIdx++);          pgVals.push(bio); }
      if (pgFields.length > 0) {
        pgVals.push(userId);
        pgVals.push(req.tenantId);
        pgDb.query(
          'UPDATE users SET ' + pgFields.join(', ') + ' WHERE id = $' + pgIdx++ + ' AND tenant_id = $' + pgIdx + ' AND deleted_at IS NULL',
          pgVals
        ).catch(function(e) { logger.error('[users/me PUT pg-sync] ' + e.message); });
      }
    }
    return res.json({ success: true });
  } catch (e) {
    logger.error('[users/me PUT] ' + e.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/users/me/notifications  — save notification preferences
app.post('/api/users/me/notifications', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var body = req.body;
    var ns  = body.notifyNewStream  === false ? 0 : 1;
    var nt  = body.notifyTip        === false ? 0 : 1;
    var nsb = body.notifySubscriber === false ? 0 : 1;
    var ne  = body.notifyEmailDigest === true  ? 1 : 0;
    var now = Math.floor(Date.now() / 1000);
    var existing = db.prepare('SELECT user_id FROM user_profiles WHERE user_id = ?').get(userId);
    if (!existing) {
      db.prepare('INSERT INTO user_profiles (user_id, notify_new_stream, notify_tip, notify_subscriber, notify_email_digest, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(userId, ns, nt, nsb, ne, now, now);
    } else {
      db.prepare('UPDATE user_profiles SET notify_new_stream = ?, notify_tip = ?, notify_subscriber = ?, notify_email_digest = ?, updated_at = ? WHERE user_id = ?')
        .run(ns, nt, nsb, ne, now, userId);
    }
    return res.json({ success: true });
  } catch (e) {
    logger.error('[users/me/notifications] ' + e.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── User notifications ──────────────────────────────────────────────────────

// GET /api/notifications
app.get('/api/notifications', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var rows = db.prepare('SELECT id, type, title, body, link, is_read, created_at FROM user_notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50').all(userId);
    return res.json({ notifications: rows });
  } catch (e) {
    logger.error('[notifications GET] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// PUT /api/notifications/:id/read
app.put('/api/notifications/:id/read', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var id = String(req.params.id || '');
    db.prepare('UPDATE user_notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, userId);
    return res.json({ ok: true });
  } catch (e) {
    logger.error('[notifications/:id/read] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/notifications/read-all
app.post('/api/notifications/read-all', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    db.prepare('UPDATE user_notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0').run(userId);
    return res.json({ ok: true });
  } catch (e) {
    logger.error('[notifications/read-all] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /api/notifications/:id
app.delete('/api/notifications/:id', requireAuth, function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var id = String(req.params.id || '');
    db.prepare('DELETE FROM user_notifications WHERE id = ? AND user_id = ?').run(id, userId);
    return res.json({ ok: true });
  } catch (e) {
    logger.error('[notifications/:id DELETE] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/profile/:userId — public creator profile
app.get('/api/profile/:userId', function(req, res) {
  try {
    var userId = String(req.params.userId || '').trim().slice(0, 64);
    if (!userId) return res.status(400).json({ error: 'userId required' });
    var row = db.prepare('SELECT user_id, username, display_name, bio, avatar_emoji, tier, follower_count, total_earnings_cents FROM user_profiles WHERE user_id = ? OR username = ?').get(userId, userId);
    if (!row) return res.status(404).json({ error: 'Profile not found' });
    return res.json({
      id: row.user_id,
      userId: row.user_id,
      username: row.username || row.user_id,
      displayName: row.display_name || '',
      display_name: row.display_name || '',
      bio: row.bio || '',
      avatarEmoji: row.avatar_emoji || '🎭',
      tier: row.tier || 'free',
      followerCount: row.follower_count || 0,
    });
  } catch (e) {
    logger.error('[profile/:userId GET] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/stream-goals — returns the caller's active room goal (from in-memory map)
app.get('/api/stream-goals', requireAuth, async function(req, res) {
  try {
    var userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    var liveRow = await db.query(
      'SELECT room_id FROM streams WHERE creator_id = $1 AND is_live = true ORDER BY started_at DESC LIMIT 1',
      [userId]
    );
    var roomId = liveRow.rows.length ? liveRow.rows[0].room_id : null;
    var goal = (roomId && streamGoals.get(roomId)) || null;
    return res.json(goal ? [Object.assign({ roomId: roomId }, goal)] : []);
  } catch (e) {
    logger.error('[stream-goals GET] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/schedule
app.get('/api/schedule', requireAuth, function(req, res) {
  try {
    var rows = db.prepare('SELECT id, title, category, desc, scheduled_at, created_at, recurring FROM schedules WHERE creator_id = ? ORDER BY scheduled_at ASC LIMIT 200').all(req.user.id);
    res.json({ events: rows });
  } catch (err) {
    res.json({ events: [] });
  }
});

// POST /api/schedule
app.post('/api/schedule', requireAuth, function(req, res) {
  if (!_isAccount(req)) {
    return res.status(403).json({ error: 'forbidden' });
  }
  var body = req.body;
  var _schedTitle = body.title ? String(body.title).trim() : '';
  if (!_schedTitle || !body.scheduled_at) {
    res.status(400).json({ error: 'title and scheduled_at required' });
    return;
  }
  try {
    var id  = uuidv4();
    var now = Math.floor(Date.now() / 1000);
    var _schedAt = Math.floor(Number(body.scheduled_at));
    if (!Number.isFinite(_schedAt) || _schedAt <= 0) return res.status(400).json({ error: 'scheduled_at must be a positive whole number of seconds (Unix time)' });
    var _conflict = db.prepare('SELECT id FROM schedules WHERE creator_id = ? AND ABS(scheduled_at - ?) < 3600 LIMIT 1').get(req.user.id, _schedAt);
    if (_conflict) return res.status(409).json({ error: 'You already have a scheduled stream within 1 hour of this time' });
    db.prepare('INSERT INTO schedules (id,title,category,desc,scheduled_at,created_at,recurring,creator_id) VALUES (?,?,?,?,?,?,?,?)')
      .run(id, _schedTitle.slice(0,100), String(body.category||'').trim().slice(0,40), String(body.desc||'').trim().slice(0,400), _schedAt, now, String(body.recurring||'none').trim().slice(0,20), req.user.id);
    res.json({ id: id, saved: true });
  } catch (err) {
    logger.error('[schedule/post] ' + err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/schedule/:id
app.delete('/api/schedule/:id', requireAuth, function(req, res) {
  if (!_isAccount(req)) {
    return res.status(403).json({ error: 'forbidden' });
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)) {
    return res.status(400).json({ error: 'invalid id' });
  }
  try {
    var info = db.prepare('DELETE FROM schedules WHERE id = ? AND creator_id = ?').run(req.params.id, req.user.id);
    if (info.changes === 0) return res.status(403).json({ error: 'not found or forbidden' });
    res.json({ deleted: true });
  } catch (err) {
    logger.error('[schedule/delete] ' + err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});


// PUT /api/schedule/:id
app.put('/api/schedule/:id', requireAuth, function(req, res) {
  if (!_isAccount(req)) {
    return res.status(403).json({ error: 'forbidden' });
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)) {
    return res.status(400).json({ error: 'invalid id' });
  }
  var body = req.body;
  var _schedTitle = body.title ? String(body.title).trim() : '';
  if (!_schedTitle && !body.scheduled_at) {
    return res.status(400).json({ error: 'nothing to update' });
  }
  try {
    var fields = [];
    var vals   = [];
    if (_schedTitle) { fields.push('title = ?'); vals.push(_schedTitle.slice(0, 100)); }
    if (body.category !== undefined) { fields.push('category = ?'); vals.push(String(body.category || '').trim().slice(0, 40)); }
    if (body.desc !== undefined) { fields.push('desc = ?'); vals.push(String(body.desc || '').trim().slice(0, 400)); }
    if (body.scheduled_at !== undefined) {
      var _sa = Math.floor(Number(body.scheduled_at));
      if (!Number.isFinite(_sa) || _sa <= 0) return res.status(400).json({ error: 'invalid scheduled_at' });
      fields.push('scheduled_at = ?');
      vals.push(_sa);
    }
    if (body.recurring !== undefined) { fields.push('recurring = ?'); vals.push(String(body.recurring || 'none').trim().slice(0, 20)); }
    if (fields.length === 0) return res.status(400).json({ error: 'nothing to update' });
    vals.push(req.params.id, req.user.id);
    var info = db.prepare('UPDATE schedules SET ' + fields.join(', ') + ' WHERE id = ? AND creator_id = ?').run(...vals);
    if (info.changes === 0) return res.status(403).json({ error: 'not found or forbidden' });
    return res.json({ updated: true });
  } catch (err) {
    logger.error('[schedule/put] ' + err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── Scheduled Rooms — schema init (runs once at startup, not per-request) ──
try {
  db.exec(`CREATE TABLE IF NOT EXISTS schedules (
    id           TEXT    PRIMARY KEY,
    title        TEXT    NOT NULL,
    category     TEXT,
    desc         TEXT,
    scheduled_at INTEGER NOT NULL,
    created_at   INTEGER NOT NULL,
    recurring    TEXT,
    creator_id   TEXT
  )`);
} catch(_) {}
// Add missing columns to older DBs
try { db.exec('ALTER TABLE schedules ADD COLUMN recurring TEXT');  } catch(_) {}
try { db.exec('ALTER TABLE schedules ADD COLUMN creator_id TEXT'); } catch(_) {}
try { db.prepare('CREATE INDEX IF NOT EXISTS idx_schedules_creator ON schedules(creator_id)').run();  } catch(_) {}
try { db.prepare('CREATE INDEX IF NOT EXISTS idx_schedules_time    ON schedules(scheduled_at)').run(); } catch(_) {}

try {
  db.exec(`CREATE TABLE IF NOT EXISTS schedule_rsvps (
    schedule_id TEXT NOT NULL,
    user_id     TEXT NOT NULL,
    created_at  INTEGER NOT NULL,
    PRIMARY KEY (schedule_id, user_id)
  )`);
} catch(_) {}
try { db.prepare('CREATE INDEX IF NOT EXISTS idx_schedule_rsvps_schedule ON schedule_rsvps(schedule_id)').run(); } catch(_) {}
try { db.prepare('CREATE INDEX IF NOT EXISTS idx_schedule_rsvps_user    ON schedule_rsvps(user_id)').run();     } catch(_) {}

try {
  db.exec(`CREATE TABLE IF NOT EXISTS showcase_applications (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL,
    username   TEXT NOT NULL,
    state      TEXT NOT NULL,
    message    TEXT,
    status     TEXT NOT NULL DEFAULT 'pending',
    applied_at INTEGER NOT NULL
  )`);
} catch(_) {}
try { db.prepare('CREATE INDEX IF NOT EXISTS idx_showcase_apps_user ON showcase_applications(user_id)').run(); } catch(_) {}

// POST /api/schedule/:id/rsvp  — RSVP to an event
app.post('/api/schedule/:id/rsvp', requireAuth, function(req, res) {
  var id = String(req.params.id || '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'invalid id' });
  try {
    var ev = db.prepare('SELECT id FROM schedules WHERE id = ?').get(id);
    if (!ev) return res.status(404).json({ error: 'Event not found' });
    db.prepare('INSERT OR IGNORE INTO schedule_rsvps (schedule_id, user_id, created_at) VALUES (?, ?, ?)').run(id, req.user.id, Math.floor(Date.now() / 1000));
    return res.json({ success: true });
  } catch(e) { return res.status(500).json({ error: 'Server error' }); }
});

// DELETE /api/schedule/:id/rsvp  — cancel RSVP
app.delete('/api/schedule/:id/rsvp', requireAuth, function(req, res) {
  var id = String(req.params.id || '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'invalid id' });
  try {
    db.prepare('DELETE FROM schedule_rsvps WHERE schedule_id = ? AND user_id = ?').run(id, req.user.id);
    return res.json({ success: true });
  } catch(e) { return res.status(500).json({ error: 'Server error' }); }
});

// GET /api/schedule/week.ics?days=7 — the creator's own shows as a calendar file.
app.get('/api/schedule/week.ics', requireAuth, function(req, res) {
  try {
    var ics = require('./lib/icsCal');
    var days = Math.max(1, Math.min(31, Math.floor(Number(req.query.days) || 7)));
    var rows = db.prepare('SELECT id, title, desc, scheduled_at FROM schedules WHERE creator_id = ? ORDER BY scheduled_at ASC LIMIT 200').all(req.user.id);
    res.set('Content-Type', 'text/calendar; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="my-shows.ics"');
    res.set('Cache-Control', 'no-store');
    return res.send(ics.build(ics.week(rows, days), { name: 'My SeeWhy LIVE shows' }));
  } catch (e) { logger.error('[schedule/week.ics] ' + e.message); return res.status(500).json({ error: 'Server error' }); }
});

// GET /api/schedule/:id/calendar.ics — one upcoming public show, for viewers.
app.get('/api/schedule/:id/calendar.ics', function(req, res) {
  try {
    var ics = require('./lib/icsCal');
    var row = db.prepare('SELECT id, title, desc, scheduled_at FROM schedules WHERE id = ? AND scheduled_at > ?').get(String(req.params.id), Math.floor(Date.now() / 1000) - 3600);
    if (!row) return res.status(404).json({ error: 'That show isn\'t scheduled any more' });
    res.set('Content-Type', 'text/calendar; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="show.ics"');
    return res.send(ics.build([row], { name: String(row.title || 'Live show').slice(0, 100) }));
  } catch (e) { logger.error('[schedule/calendar.ics] ' + e.message); return res.status(500).json({ error: 'Server error' }); }
});

// GET /api/schedule/public  — public event list (no auth) with RSVP counts
app.get('/api/schedule/public', function(req, res) {
  try {
    var rows = db.prepare('SELECT s.*, (SELECT COUNT(*) FROM schedule_rsvps r WHERE r.schedule_id = s.id) as rsvp_count FROM schedules s WHERE s.scheduled_at > ? ORDER BY s.scheduled_at ASC LIMIT 50').all(Math.floor(Date.now() / 1000));
    return res.json({ events: rows });
  } catch(e) { return res.status(500).json({ error: 'Server error' }); }
});

// GET /api/schedule/my-rsvps  — returns event IDs the current user has RSVP'd to
app.get('/api/schedule/my-rsvps', requireAuth, function(req, res) {
  try {
    var rows = db.prepare('SELECT schedule_id FROM schedule_rsvps WHERE user_id = ?').all(req.user.id);
    var ids = rows.map(function(r) { return r.schedule_id; });
    return res.json({ rsvps: ids });
  } catch(e) { return res.status(500).json({ error: 'Server error' }); }
});

// GET /api/state-rankings  — public, returns current state rankings
app.get('/api/state-rankings', function(req, res) {
  try {
    var rows = db.prepare('SELECT state_abbr, state_name, state_emoji, region, rank_num, rank_prev, change_val, points, losses, streak, tiles_diff, updated_at FROM state_rankings ORDER BY rank_num ASC').all();
    return res.json({ rankings: rows });
  } catch(e) { return res.status(500).json({ error: 'Server error' }); }
});

// POST /api/state-rankings/results  — admin only, record match result and update rankings
app.post('/api/state-rankings/results', requireAuth, function(req, res) {
  if (!requireAuth.isSiteOperator(req)) return res.status(403).json({ error: 'forbidden' });
  var winner = String(req.body.winner || '').trim().toUpperCase();
  var loser  = String(req.body.loser  || '').trim().toUpperCase();
  var pts    = Math.max(0, Math.min(50, parseInt(req.body.points) || 10));
  if (!winner || !loser || winner === loser) return res.status(400).json({ error: 'invalid teams' });
  try {
    var now = Math.floor(Date.now() / 1000);
    var winRow = db.prepare('SELECT * FROM state_rankings WHERE state_abbr = ?').get(winner);
    var loseRow = db.prepare('SELECT * FROM state_rankings WHERE state_abbr = ?').get(loser);
    if (!winRow || !loseRow) return res.status(404).json({ error: 'team not found' });
    db.prepare('UPDATE state_rankings SET points = points + ?, streak = streak + 1, tiles_diff = tiles_diff + ?, updated_at = ? WHERE state_abbr = ?')
      .run(pts, pts, now, winner);
    db.prepare('UPDATE state_rankings SET losses = losses + 1, streak = 0, tiles_diff = tiles_diff - ?, updated_at = ? WHERE state_abbr = ?')
      .run(pts, now, loser);
    var allRows = db.prepare('SELECT state_abbr, points FROM state_rankings ORDER BY points DESC').all();
    var update = db.prepare('UPDATE state_rankings SET rank_prev = rank_num, rank_num = ?, change_val = rank_num - ? WHERE state_abbr = ?');
    allRows.forEach(function(r, idx) {
      update.run(idx + 1, idx + 1, r.state_abbr);
    });
    return res.json({ ok: true });
  } catch(e) { return res.status(500).json({ error: 'Server error' }); }
});

// POST /api/showcase/apply  — submit state showcase application
app.post('/api/showcase/apply', requireAuth, function(req, res) {
  var state   = String(req.body.state   || '').trim().toUpperCase().slice(0, 4);
  var message = String(req.body.message || '').trim().slice(0, 500);
  if (!state) return res.status(400).json({ error: 'state is required' });
  try {
    var existing = db.prepare('SELECT id FROM showcase_applications WHERE user_id = ? AND status = ?').get(req.user.id, 'pending');
    if (existing) return res.json({ ok: true, duplicate: true, message: 'Application already pending' });
    var crypto = require('crypto');
    var id = crypto.randomUUID();
    db.prepare('INSERT INTO showcase_applications (id, user_id, username, state, message, status, applied_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, req.user.id, req.user.userId || req.user.id, state, message || null, 'pending', Math.floor(Date.now() / 1000));
    return res.status(201).json({ ok: true, id: id });
  } catch(e) { return res.status(500).json({ error: 'Server error' }); }
});

// GET /api/schedule/:id/rsvps  — list RSVP'd users (owner or admin only)
app.get('/api/schedule/:id/rsvps', requireAuth, function(req, res) {
  var id = String(req.params.id || '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'invalid id' });
  if (!_isAccount(req)) return res.status(403).json({ error: 'forbidden' });
  try {
    var ev = db.prepare('SELECT creator_id FROM schedules WHERE id = ?').get(id);
    if (!ev) return res.status(404).json({ error: 'Event not found' });
    if (req.user.role !== 'admin' && ev.creator_id !== req.user.id) return res.status(403).json({ error: 'forbidden' });
    var rows = db.prepare('SELECT user_id, created_at FROM schedule_rsvps WHERE schedule_id = ? ORDER BY created_at ASC LIMIT 500').all(id);
    return res.json({ rsvps: rows, count: rows.length });
  } catch(e) { return res.status(500).json({ error: 'Server error' }); }
});

// ─── Promo banner (admin-set announcement with countdown) ─────────────────
var promoBanner = require('./lib/promoBanner');
db.exec(`CREATE TABLE IF NOT EXISTS promo_banner (
  id          INTEGER PRIMARY KEY CHECK (id = 1),
  text        TEXT NOT NULL,
  link        TEXT NOT NULL DEFAULT '',
  closed_text TEXT NOT NULL DEFAULT 'Entries closed',
  ends_at     INTEGER NOT NULL,
  draw_at     INTEGER NOT NULL,
  active      INTEGER NOT NULL DEFAULT 1,
  updated_by  TEXT,
  updated_at  INTEGER
)`);

// GET /api/promo-banner — public: the banner to show now, or { banner: null }
app.get('/api/promo-banner', function(req, res) {
  try {
    var row = db.prepare('SELECT * FROM promo_banner WHERE id = 1').get();
    res.set('Cache-Control', 'public, max-age=30');
    return res.json({ banner: promoBanner.publicView(row, Math.floor(Date.now() / 1000)) });
  } catch (e) {
    logger.error('[promo-banner GET] ' + e.message);
    return res.json({ banner: null });
  }
});

// PUT /api/promo-banner — admin/owner only: set the banner
app.put('/api/promo-banner', requireAuth, function(req, res) {
  if (!requireAuth.isSiteOperator(req)) return res.status(403).json({ error: 'forbidden' });
  var now = Math.floor(Date.now() / 1000);
  var v = promoBanner.validate(req.body, now);
  if (v.error) return res.status(400).json({ error: v.error });
  var b = v.banner;
  try {
    db.prepare('INSERT INTO promo_banner (id, text, link, closed_text, ends_at, draw_at, active, updated_by, updated_at) VALUES (1, ?, ?, ?, ?, ?, 1, ?, ?) ' +
      'ON CONFLICT(id) DO UPDATE SET text = excluded.text, link = excluded.link, closed_text = excluded.closed_text, ends_at = excluded.ends_at, ' +
      'draw_at = excluded.draw_at, active = 1, updated_by = excluded.updated_by, updated_at = excluded.updated_at')
      .run(b.text, b.link, b.closedText, b.endsAt, b.drawAt, req.user.id, now);
    return res.json({ success: true, banner: promoBanner.publicView({ active: 1, text: b.text, link: b.link, closed_text: b.closedText, ends_at: b.endsAt, draw_at: b.drawAt }, now) });
  } catch (e) {
    logger.error('[promo-banner PUT] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /api/promo-banner — admin/owner only: take the banner down
app.delete('/api/promo-banner', requireAuth, function(req, res) {
  if (!requireAuth.isSiteOperator(req)) return res.status(403).json({ error: 'forbidden' });
  try { db.prepare('UPDATE promo_banner SET active = 0 WHERE id = 1').run(); } catch (e) {}
  return res.json({ success: true });
});

// ─── Plans, promotion and affiliates (lib/billing, lib/marketing, lib/affiliates) ──
var billing = require('./lib/billing').create({ db: db });
var marketing = require('./lib/marketing').create({ db: db });
function _profileField(userId, col) {
  try { var r = db.prepare('SELECT ' + col + ' AS v FROM user_profiles WHERE user_id = ?').get(String(userId || '')); return r ? r.v : null; } catch (e) { return null; }
}
var affiliates = require('./lib/affiliates').create({ db: db, legacyReferrer: function(uid) { return _profileField(uid, 'referred_by'); } });
function _payoutAccount(userId) { var a = _profileField(userId, 'stripe_account_id'); return /^acct_[A-Za-z0-9]{8,32}$/.test(a || '') ? a : null; }
stripeModule.registerAffiliateCut(function(acct, buyerId, amountCents, creatorCents) {
  var row = null;
  try { row = db.prepare('SELECT user_id FROM user_profiles WHERE stripe_account_id = ?').get(acct); } catch (e) {}
  return row ? affiliates.creatorCut(row.user_id, buyerId, amountCents, creatorCents) : null;
});
stripeModule.registerEventHandler(require('./routes/growth').register(app, {
  db: db, requireAuth: requireAuth, billing: billing, marketing: marketing, affiliates: affiliates, stripeModule: stripeModule, logger: logger,
  roomOwner: _whipHostOf, payoutAccount: _payoutAccount,
  roomOf: function(creatorId) { try { var r = db.prepare('SELECT room_id FROM rooms WHERE host_id = ? LIMIT 1').get(String(creatorId)); return r ? r.room_id : null; } catch (e) { return null; } },
}));
app.locals.billing = billing;
// For /api/fanout-start (routes.js): a fan-out may only read a room the caller
// hosts. Same rule as join-room: the first host to claim a room owns it.
app.locals.claimRoomHost = function(roomId, userId) {
  if (!roomId || !userId) return false;
  return db.transaction(function() {
    var row = db.prepare('SELECT host_id FROM rooms WHERE room_id = ?').get(roomId);
    if (row) return row.host_id === userId;
    if (app.locals.workspaceData) app.locals.workspaceData.warm(userId);
    db.prepare('INSERT OR IGNORE INTO rooms (room_id, host_id, created_at) VALUES (?, ?, ?)').run(roomId, userId, Math.floor(Date.now() / 1000));
    return true;
  })();
};
app.locals.ingestKeyOwner = function(key) {
  var row = db.prepare('SELECT user_id FROM ingest_credentials WHERE stream_key = ?').get(String(key || ''));
  return row ? row.user_id : null;
};
// Personal RTMP channel (OBS: <channel_id>?key=<personal key>), see lib/personalIngest.js.
var p2pRelay = require('./lib/p2pRelay');
var stageLeave = require('./lib/stageLeave');
var roomLinks = require('./lib/roomLinks');
var liveShop = require('./lib/liveShop');
liveShop.ensureSchema(db);
function _shopRecord(roomId, linkId) { try { liveShop.record(db, roomId, linkId, Date.now() / 1000); } catch (e) { logger.warn('[liveShop] record: ' + e.message); } }
// A media worker died mid-show: its rooms' connections are gone. After the
// replacement had time to start, everyone in each room reconnects: on the
// media server if it can take the room again, else in direct mode.
mediasoup.onRoomsLost(function(roomIds) {
  setTimeout(function() {
    roomIds.forEach(function(roomId) {
      var room = rooms.get(roomId);
      if (!room || p2pRelay.isP2P(room)) return;
      mediasoup.getOrCreateRouter(roomId).then(function() {
        logger.warn('[mediasoup] room ' + roomId + ' moved to a new worker; reconnecting');
        io.to(roomId).emit('media-mode', { mode: 'sfu', reset: true });
      }).catch(function(err) {
        p2pRelay.enable(room);
        logger.warn('[mediasoup] direct mode for room ' + roomId + ': ' + err.message);
        io.to(roomId).emit('media-mode', { mode: 'p2p' });
      });
    });
  }, 4000);
});
var personalIngest = require('./lib/personalIngest').create({
  db: db,
  // OBS lands in the creator's own room (the one GO LIVE and their links use).
  roomFor: function(userId) { try { return myRoomId(userId); } catch (e) { return null; } },
  host: process.env.RTMP_PUBLIC_HOST || 'ingest.seewhylive.online',
  port: process.env.RTMP_PUBLIC_PORT
});
app.locals.personalIngest = personalIngest;
// Rotate a personal key and cut off anything still publishing with the old
// one: WHIP sessions, and RTMP encoders on the channel, the user's live rooms
// and any rooms named by the caller.
app.locals.rotatePersonalIngest = async function(userId, extraRooms) {
  var row = personalIngest.rotate(userId);
  var closed = 0;
  try { closed = whip.closeUserPublishes(userId, 'key-rotated'); } catch (e) { logger.warn('[ingest/rotate] could not close WHIP sessions: ' + e.message); }
  var targets = new Set([row.channel_id].concat(extraRooms || []));
  rooms.forEach(function(r, id) { if (r && r.hostUserId === userId) targets.add(id); });
  var kicked = 0;
  for (var id of targets) {
    if (!/^[0-9a-f-]{36}$/i.test(String(id))) continue;
    var k = await require('./lib/mtxKick').kickPublisher(String(id).toLowerCase());
    if (k.kicked) kicked++;
    else if (k.reason !== 'not-publishing' && k.reason !== 'local-publisher') logger.warn('[ingest/rotate] could not check publisher', { roomId: id, reason: k.reason });
  }
  return { row: row, disconnected: closed + kicked > 0 };
};
// Card tips / gifts / Super Chats from the Base44 app (Stripe Checkout, 90/10).
require('./routes/tips').register(app, { getStripe: stripeModule.getStripe, logger: logger });
// YouTube search for the stream video picker (the API key stays server-side).
app.use('/api/youtube', require('./routes/youtubeSearch').create({ logger: logger }));

// GET /api/polls/:roomId/active — current active poll for a room (in-memory, falls back to null)
app.get('/api/polls/:roomId/active', requireAuth, function(req, res) {
  var roomId = String(req.params.roomId || '').trim().slice(0, 128);
  if (!roomId) return res.status(400).json({ error: 'roomId required' });
  var poll = polls.get(roomId);
  if (poll && poll.active) return res.json(serializePoll(poll));
  var vsPoll = pollRooms.get(roomId);
  if (vsPoll) return res.json(serializeVs(vsPoll));
  return res.json(null);
});

// ─── Poll Templates ────────────────────────────────────────────────────────
db.exec(`CREATE TABLE IF NOT EXISTS poll_templates (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  question TEXT NOT NULL,
  options TEXT NOT NULL,
  timeout_seconds INTEGER DEFAULT 60,
  allow_re_vote INTEGER DEFAULT 0,
  category TEXT DEFAULT 'custom',
  created_at INTEGER NOT NULL
)`);

// GET /api/polls/templates — list templates for the authenticated user
app.get('/api/polls/templates', requireAuth, function(req, res) {
  try {
    var rows = db.prepare(
      'SELECT id, name, question, options, timeout_seconds, allow_re_vote, category, created_at ' +
      'FROM poll_templates WHERE user_id = ? ORDER BY created_at DESC LIMIT 100'
    ).all(req.user.id);
    rows = rows.map(function(r) {
      try { r.options = JSON.parse(r.options); } catch(e) { r.options = []; }
      r.allow_re_vote = !!r.allow_re_vote;
      return r;
    });
    return res.json(rows);
  } catch(e) { logger.error('[poll-templates]', e); return res.status(500).json({ error: 'Server error' }); }
});

// POST /api/polls/templates — create a template
app.post('/api/polls/templates', requireAuth, function(req, res) {
  try {
    var name = String(req.body.name || '').trim().slice(0, 120);
    var question = String(req.body.question || '').trim().slice(0, 300);
    var options = req.body.options;
    if (!name || !question) return res.status(400).json({ error: 'name and question required' });
    if (!Array.isArray(options) || options.length < 2 || options.length > 8)
      return res.status(400).json({ error: 'options must be array of 2-8 items' });
    var cleanOpts = options.map(function(o) { return String(o || '').trim().slice(0, 120); }).filter(Boolean);
    if (cleanOpts.length < 2) return res.status(400).json({ error: 'at least 2 non-empty options required' });
    var timeoutSeconds = Math.min(Math.max(parseInt(req.body.timeout_seconds, 10) || 60, 10), 3600);
    var allowReVote = req.body.allow_re_vote ? 1 : 0;
    var category = String(req.body.category || 'custom').slice(0, 40);
    var id = require('crypto').randomUUID();
    db.prepare(
      'INSERT INTO poll_templates (id, user_id, name, question, options, timeout_seconds, allow_re_vote, category, created_at) VALUES (?,?,?,?,?,?,?,?,?)'
    ).run(id, req.user.id, name, question, JSON.stringify(cleanOpts), timeoutSeconds, allowReVote, category, Date.now());
    return res.status(201).json({ id: id, name: name, question: question, options: cleanOpts, timeout_seconds: timeoutSeconds, allow_re_vote: !!allowReVote, category: category });
  } catch(e) { logger.error('[poll-templates]', e); return res.status(500).json({ error: 'Server error' }); }
});

// DELETE /api/polls/templates/:id — delete own template
app.delete('/api/polls/templates/:id', requireAuth, function(req, res) {
  try {
    var tmplId = String(req.params.id || '').trim().slice(0, 64);
    if (!tmplId) return res.status(400).json({ error: 'id required' });
    var row = db.prepare('SELECT id, user_id FROM poll_templates WHERE id = ?').get(tmplId);
    if (!row) return res.status(404).json({ error: 'not found' });
    if (row.user_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
    db.prepare('DELETE FROM poll_templates WHERE id = ?').run(tmplId);
    return res.json({ ok: true });
  } catch(e) { logger.error('[poll-templates]', e); return res.status(500).json({ error: 'Server error' }); }
});

// ─── Community Posts ───────────────────────────────────────────────────────

var wrapScreen = require('./lib/wrapScreen');

var communityRateLimit = rateLimit({ windowMs: 60 * 1000, max: 10, message: { error: 'Too many posts' } });

// GET /api/community?roomId=  — public, most recent 50 posts for a room
app.get('/api/community', function(req, res) {
  var roomId = String(req.query.roomId || '').trim().slice(0, 64);
  if (!roomId) return res.json({ posts: [] });
  try {
    var rows = db.prepare(
      'SELECT id, author_name, body, created_at FROM community_posts WHERE room_id = ? ORDER BY created_at DESC LIMIT 50'
    ).all(roomId);
    return res.json({ posts: rows });
  } catch(e) { return res.status(500).json({ error: 'Server error' }); }
});

var threadRateLimit = rateLimit({ windowMs: 60 * 1000, max: 30, message: { error: 'Too many requests' } });

// GET /api/rooms/:roomId/next-show — the host's next scheduled show (public,
// like /api/schedule/public) so early viewers get a countdown.
app.get('/api/rooms/:roomId/next-show', threadRateLimit, function(req, res) {
  var roomId = String(req.params.roomId || '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(roomId)) return res.status(400).json({ error: 'invalid room' });
  res.set('Cache-Control', 'public, max-age=30');
  return res.json({ show: nextShow.forRoom(db, roomId), now: Date.now() });
});

// GET /api/rooms/:roomId/thread — public "conversation continues" thread for an
// ended or live public room: host announcements + the saved room chat.
app.get('/api/rooms/:roomId/thread', threadRateLimit, function(req, res) {
  var roomId = String(req.params.roomId || '').trim().slice(0, 64);
  if (!wrapScreen.isRoomId(roomId)) return res.status(400).json({ error: 'invalid room' });
  if (roomPrivateMap.has(roomId)) return res.status(404).json({ error: 'Not found' });
  try {
    var _thr = db.prepare('SELECT host_name, title, ended_at, was_private FROM room_threads WHERE room_id = ?').get(roomId);
    if (!_thr || _thr.was_private) return res.status(404).json({ error: 'Not found' });
    var posts = db.prepare(
      'SELECT id, author_name, body, created_at FROM community_posts WHERE room_id = ? ORDER BY created_at DESC LIMIT 20'
    ).all(roomId);
    var chat = db.prepare(
      'SELECT id, username, message, ts FROM chat_history WHERE room_id = ? ORDER BY ts DESC LIMIT 200'
    ).all(roomId).reverse();
    return res.json(wrapScreen.publicThread(_thr, posts, chat));
  } catch (e) {
    logger.error('[rooms/thread] ' + e.message);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/community  — host/cohost/owner/admin only
app.post('/api/community', requireAuth, communityRateLimit, function(req, res) {
  var roomId = String(req.body.roomId || '').trim().slice(0, 64);
  var body   = String(req.body.body || '').trim().slice(0, 500);
  if (roomId && !_callerHostsRoom(req, roomId)) {
    return res.status(403).json({ error: "Only this room's host can post announcements" });
  }
  var authorName = String(req.body.authorName || req.user.id).slice(0, 80);
  if (!roomId || !body) return res.status(400).json({ error: 'roomId and body required' });
  var id = uuidv4();
  var now = Math.floor(Date.now() / 1000);
  try {
    db.prepare('INSERT INTO community_posts (id, room_id, author_id, author_name, body, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, roomId, req.user.id, authorName, body, now);
    return res.json({ success: true, post: { id: id, author_name: authorName, body: body, created_at: now } });
  } catch(e) { return res.status(500).json({ error: 'Server error' }); }
});

// DELETE /api/community/:id  — author or admin can delete
app.delete('/api/community/:id', requireAuth, function(req, res) {
  var id = String(req.params.id || '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'invalid id' });
  try {
    var post = db.prepare('SELECT author_id FROM community_posts WHERE id = ?').get(id);
    if (!post) return res.status(404).json({ error: 'Not found' });
    if (post.author_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
    db.prepare('DELETE FROM community_posts WHERE id = ?').run(id);
    return res.json({ success: true });
  } catch(e) { return res.status(500).json({ error: 'Server error' }); }
});

// POST /api/push/subscribe
var _PUSH_SSRF_PRIV = /^(localhost$|127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|0\.0\.0\.0|169\.254\.|::1$|::ffff:|fc00:|fd[0-9a-f]{2}:|fe80:|2002:7f|100\.(6[4-9]|[7-9]\d|1[0-2]\d)\.|^\d+$|^0x)/i;
app.post('/api/push/subscribe', requireAuth, function(req, res) {
  var sub = req.body.subscription;
  if (!sub || !sub.endpoint) return res.status(400).json({ error: 'Missing subscription' });
  var endpoint = String(sub.endpoint);
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 2048) {
    return res.status(400).json({ error: 'invalid push subscription endpoint' });
  }
  var _parsedEndpoint;
  try { _parsedEndpoint = new URL(endpoint); } catch (_) {
    return res.status(400).json({ error: 'invalid push subscription endpoint' });
  }
  if (!_parsedEndpoint.hostname || _PUSH_SSRF_PRIV.test(_parsedEndpoint.hostname)) {
    return res.status(400).json({ error: 'invalid push subscription endpoint' });
  }
  var username = String(req.body.username || '').slice(0, 100);
  var keys = sub.keys || {};
  var p256dh = String(keys.p256dh || '').slice(0, 200);
  var auth = String(keys.auth || '').slice(0, 100);
  var userId = req.user.id || req.user.userId || null;
  var deviceName = String(req.body.deviceName || '').slice(0, 100) || null;
  var deviceId = String(req.body.deviceId || '').slice(0, 64) || null;
  try {
    db.prepare(
      'INSERT INTO push_subscriptions (endpoint, username, p256dh, auth, user_id, device_name, device_id) VALUES (?, ?, ?, ?, ?, ?, ?) ' +
      'ON CONFLICT(endpoint) DO UPDATE SET username=excluded.username, p256dh=excluded.p256dh, auth=excluded.auth, user_id=excluded.user_id, device_name=excluded.device_name, device_id=excluded.device_id'
    ).run(endpoint, username, p256dh, auth, userId, deviceName, deviceId);
    res.json({ ok: true });
  } catch (err) {
    logger.error('[push/subscribe] ' + err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/push/subscriptions — list caller's registered devices
app.get('/api/push/subscriptions', requireAuth, function(req, res) {
  var userId = req.user.id || req.user.userId;
  try {
    var rows = db.prepare(
      'SELECT id, device_name, device_id, created_at FROM push_subscriptions WHERE user_id = ? ORDER BY created_at DESC'
    ).all(userId);
    res.json({ subscriptions: rows });
  } catch (err) {
    logger.error('[push/subscriptions] ' + err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/push/send-to-device — send push to a specific device by device_id
app.post('/api/push/send-to-device', requireAuth, function(req, res) {
  var deviceId = String(req.body.deviceId || '').slice(0, 64);
  var title = String(req.body.title || '').slice(0, 200);
  var body = String(req.body.body || '').slice(0, 500);
  var data = req.body.data || {};
  if (!deviceId || !title) return res.status(400).json({ error: 'deviceId and title required' });
  var userId = req.user.id || req.user.userId;
  try {
    var sub = db.prepare(
      'SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE device_id = ? AND user_id = ?'
    ).get(deviceId, userId);
    if (!sub) return res.status(404).json({ error: 'device not found' });
    var _pushSub = { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } };
    sendPushNotification(_pushSub, title, body, data).catch(function(pushErr) {
      if (pushErr && (pushErr.statusCode === 410 || pushErr.statusCode === 404)) {
        try {
          db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(sub.endpoint);
        } catch (delErr) {
          logger.warn('[push/send-to-device] 410 prune failed: ' + delErr.message);
        }
      }
    });
    res.json({ ok: true });
  } catch (err) {
    logger.error('[push/send-to-device] ' + err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/push/subscriptions/:deviceId — remove a registered device
app.delete('/api/push/subscriptions/:deviceId', requireAuth, function(req, res) {
  var deviceId = String(req.params.deviceId || '').slice(0, 64);
  var userId = req.user.id || req.user.userId;
  if (!deviceId) return res.status(400).json({ error: 'deviceId required' });
  try {
    var row = db.prepare('SELECT id FROM push_subscriptions WHERE device_id = ? AND user_id = ?').get(deviceId, userId);
    if (!row) return res.status(404).json({ error: 'not found' });
    db.prepare('DELETE FROM push_subscriptions WHERE device_id = ? AND user_id = ?').run(deviceId, userId);
    res.json({ ok: true });
  } catch (err) {
    logger.error('[push/subscriptions DELETE] ' + err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /api/push/subscriptions/:deviceId — rename a device
app.patch('/api/push/subscriptions/:deviceId', requireAuth, function(req, res) {
  var deviceId = String(req.params.deviceId || '').slice(0, 64);
  var userId = req.user.id || req.user.userId;
  var deviceName = req.body.deviceName;
  if (!deviceId) return res.status(400).json({ error: 'deviceId required' });
  if (!deviceName || typeof deviceName !== 'string') return res.status(400).json({ error: 'deviceName required' });
  try {
    var result = db.prepare(
      'UPDATE push_subscriptions SET device_name = ? WHERE device_id = ? AND user_id = ?'
    ).run(deviceName.slice(0, 60), deviceId, userId);
    if (result.changes === 0) return res.status(404).json({ error: 'not found' });
    res.json({ ok: true });
  } catch (err) {
    logger.error('[push/subscriptions PATCH] ' + err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/push/unsubscribe
app.post('/api/push/unsubscribe', requireAuth, function(req, res) {
  var endpoint = String(req.body.endpoint || '').slice(0, 2000);
  if (!endpoint) return res.status(400).json({ error: 'Missing endpoint' });
  try {
    db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?').run(endpoint, req.user.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/payout-history
app.get('/api/payout-history', requireAuth, function(req, res) {
  var roomId = req.query.roomId || null;
  if (roomId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(roomId)) {
    return res.status(400).json({ error: 'invalid roomId' });
  }
  var userId = req.user.id;
  var stmt;
  var rows;
  try {
    if (roomId) {
      stmt = db.prepare('SELECT date(ts, "unixepoch") as day, SUM(amount_cents) as totalCents, COUNT(*) as events FROM super_chats WHERE room_id = ? AND room_id IN (SELECT room_id FROM rooms WHERE host_id = ?) GROUP BY day ORDER BY day DESC LIMIT 30');
      rows = stmt.all(roomId, userId);
    } else {
      stmt = db.prepare('SELECT date(ts, "unixepoch") as day, SUM(amount_cents) as totalCents, COUNT(*) as events FROM super_chats WHERE room_id IN (SELECT room_id FROM rooms WHERE host_id = ?) GROUP BY day ORDER BY day DESC LIMIT 30');
      rows = stmt.all(userId);
    }
    var giftRows;
    if (roomId) {
      giftRows = db.prepare('SELECT date(ts,"unixepoch") as day, COUNT(*) as cnt, COALESCE(SUM(value_cents),0) as giftCents FROM gifts WHERE room_id = ? AND room_id IN (SELECT room_id FROM rooms WHERE host_id = ?) GROUP BY day').all(roomId, userId);
    } else {
      giftRows = db.prepare('SELECT date(ts,"unixepoch") as day, COUNT(*) as cnt, COALESCE(SUM(value_cents),0) as giftCents FROM gifts WHERE room_id IN (SELECT room_id FROM rooms WHERE host_id = ?) GROUP BY day').all(userId);
    }
    var giftMap = {};
    (giftRows || []).forEach(function(r) { giftMap[r.day] = { cnt: r.cnt, cents: Math.floor(r.giftCents || 0) }; });
    var sessions = (rows || []).map(function(row, i) {
      var gd = giftMap[row.day] || { cnt: 0, cents: 0 };
      var sc = Math.floor(row.totalCents || 0);
      return {
        id: i + 1,
        date: Math.floor(Date.now() / 1000) - i * 86400,
        label: 'Stream Session ' + (new Date(row.day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })),
        totalCents: sc + gd.cents,
        superChats: row.events || 0,
        gifts: gd.cnt,
        tips: 0,
        viewers: 0,
      };
    });
    res.json({ sessions: sessions });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});


// GET /api/admin/financial-summary  (admin only)
app.get('/api/admin/financial-summary', requireAuth, function(req, res) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
  try {
    var gifts = db.prepare(
      'SELECT COUNT(*) as cnt, COALESCE(SUM(creator_cents),0) as creator, COALESCE(SUM(platform_cents),0) as platform FROM gifts'
    ).get();
    var superChats = db.prepare(
      'SELECT COUNT(*) as cnt, COALESCE(SUM(creator_cents),0) as creator, COALESCE(SUM(platform_cents),0) as platform FROM super_chats'
    ).get();
    var ppv = db.prepare(
      "SELECT COUNT(*) as cnt, COALESCE(SUM(creator_cents),0) as creator, COALESCE(SUM(platform_cents),0) as platform FROM ppv_unlocks WHERE status = 'succeeded'"
    ).get();
    var recentGifts = db.prepare(
      "SELECT 'gift' as type, from_user as actor, value_cents as total_cents, creator_cents, platform_cents, ts FROM gifts ORDER BY ts DESC LIMIT 15"
    ).all();
    var recentSuperChats = db.prepare(
      "SELECT 'superchat' as type, username as actor, amount_cents as total_cents, creator_cents, platform_cents, ts FROM super_chats ORDER BY ts DESC LIMIT 15"
    ).all();
    var topCreators = db.prepare(
      'SELECT user_id, COALESCE(username, user_id) as username, display_name, total_earnings_cents FROM user_profiles WHERE total_earnings_cents > 0 ORDER BY total_earnings_cents DESC LIMIT 20'
    ).all();
    var combined = recentGifts.concat(recentSuperChats).sort(function(a, b) { return b.ts - a.ts; }).slice(0, 25);
    res.json({
      summary: {
        totalCreatorCents: Math.floor(gifts.creator + superChats.creator + ppv.creator),
        totalPlatformCents: Math.floor(gifts.platform + superChats.platform + ppv.platform),
        gifts:      { count: gifts.cnt,      creatorCents: Math.floor(gifts.creator),      platformCents: Math.floor(gifts.platform) },
        superChats: { count: superChats.cnt, creatorCents: Math.floor(superChats.creator), platformCents: Math.floor(superChats.platform) },
        ppv:        { count: ppv.cnt,        creatorCents: Math.floor(ppv.creator),        platformCents: Math.floor(ppv.platform) },
      },
      recentTransactions: combined.map(function(r) {
        return { type: r.type, actor: r.actor, totalCents: Math.floor(r.total_cents), creatorCents: Math.floor(r.creator_cents), platformCents: Math.floor(r.platform_cents), ts: r.ts };
      }),
      topCreators: (topCreators || []).map(function(c) {
        return { userId: c.user_id, username: c.username, displayName: c.display_name, totalEarningsCents: Math.floor(c.total_earnings_cents || 0) };
      }),
    });
  } catch (err) {
    logger.error('[admin/financial-summary] ' + err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/admin/vps-action  (admin only)
// Executes a whitelisted shell command on the VPS and returns its output.
// Commands are hardcoded server-side — the client only sends an actionId.
var _vpsActionThrottle = {};
var VPS_ACTION_MAP = {
  pm2restart:  { cmd: 'pm2',       args: ['restart', 'seewhy-server'] },
  pm2logs:     { cmd: 'pm2',       args: ['logs', '--lines', '50', '--nostream'] },
  nginxtest:   { cmd: 'nginx',     args: ['-t'] },
  nginxreload: { cmd: 'nginx',     args: ['-s', 'reload'] },
  diskcheck:   { cmd: 'df',        args: ['-h', '/opt/seewhy'] },
  memcheck:    { cmd: 'free',      args: ['-h'] },
  dbbackup:    { cmd: 'cp',        args: [process.env.DB_PATH || '/opt/seewhy/data/seewhy.db', (process.env.DB_PATH || '/opt/seewhy/data/seewhy.db') + '.bak'] },
  sslcheck:    { cmd: 'certbot',   args: ['certificates'] },
  // Program names only (no command lines, which can hold secrets).
  pm2apps:     { cmd: 'pm2',       args: ['jlist'], maxBuffer: 32 * 1024 * 1024, format: require('./lib/pm2Watch').formatList },
  topmem:      { cmd: 'ps',        args: ['-eo', 'rss=,pcpu=,comm=', '--sort=-rss'], maxBuffer: 512 * 1024, format: require('./lib/memInfo').topProcesses },
};
// GET /api/admin/ingest/paths — what MediaMTX is serving (admin only). Its
// API listens on loopback only, so the Rooms Manager asks here.
// Server keys from the admin's phone (lib/serverKeys.js). Write-only: values
// are never returned or logged. The admin role in the token is confirmed in
// the users table; with the database down, nothing can be changed.
var serverKeys = require('./lib/serverKeys');
var _keysLimit = rateLimit({ windowMs: 10 * 60 * 1000, max: 12, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many tries. Wait a few minutes.' } });
function _keysAdmin(req, res, next) {
  res.set('Cache-Control', 'no-store');
  if (!req.user || req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  var uid = String(req.user.userId || req.user.id || '');
  pgDb.query('SELECT role FROM users WHERE id::text = $1 AND deleted_at IS NULL', [uid]).then(function(r) {
    var row = r && r.rows && r.rows[0];
    if (!row || row.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
    next();
  }, function() { res.status(503).json({ error: 'Can\u2019t confirm your admin account right now (database unreachable). Try again shortly.' }); });
}
function _liveRoomCount() { var n = 0; rooms.forEach(function(r) { if (r && r.isLive) n++; }); return n; }
app.get('/api/admin/server-keys', requireAuth, _keysAdmin, function(req, res) {
  res.json({ keys: serverKeys.status(process.env), warnings: serverKeys.warnings(process.env), liveRooms: _liveRoomCount(), canRestart: process.env.pm_id !== undefined });
});
app.put('/api/admin/server-keys/:name', requireAuth, _keysLimit, _keysAdmin, function(req, res) {
  var value = req.body && req.body.value;
  // The Stripe secret key is checked with Stripe first (serverKeys.verify).
  serverKeys.verify(req.params.name, value, fetch).then(function() {
    serverKeys.save(path.join(__dirname, '.env'), process.env, req.params.name, value);
    logger.info('[server-keys] key set', { name: String(req.params.name).slice(0, 40), by: String(req.user.userId || req.user.id || '') });
    res.json({ ok: true, keys: serverKeys.status(process.env), warnings: serverKeys.warnings(process.env) });
  }).catch(function(e) {
    res.status(e.status || 500).json({ error: e.status ? e.message : 'Could not save the key.' });
  });
});
// The card form's Stripe publishable key, so it can change with the secret
// key from Server keys (no rebuild). Not secret. Given only when it's from
// the same mode as the secret key; configured: false lets the page fall back
// to the key it was built with.
app.get('/api/stripe/config', function(req, res) {
  res.set('Cache-Control', 'no-store');
  var pk = String(process.env.STRIPE_PUBLISHABLE_KEY || '').trim();
  if (!/^pk_(test|live)_[A-Za-z0-9]{20,250}$/.test(pk)) return res.json({ configured: false, publishableKey: '' });
  var sk = serverKeys.stripeMode(String(process.env.STRIPE_SECRET_KEY || '').trim());
  var ok = !sk || sk === serverKeys.stripeMode(pk);
  res.json({ configured: true, publishableKey: ok ? pk : '', mode: serverKeys.stripeMode(pk) });
});
// Some features read their key when the server starts: a restart applies all.
// Check connections: one harmless call per saved key (lib/connectionCheck.js).
// Results are fixed words and notes; no key or provider reply is returned or logged.
var _connCheck = require('./lib/connectionCheck').create({ fetch: fetch, jwt: jwt });
var _connLimit = rateLimit({ windowMs: 60 * 1000, max: 6, standardHeaders: true, legacyHeaders: false, message: { error: 'One moment: checking too often.' } });
app.get('/api/admin/server-keys/activity', requireAuth, _keysAdmin, function(req, res) {
  res.set('Cache-Control', 'no-store');
  res.json(keyActivity.list({ provider: String(req.query.provider || ''), range: String(req.query.range || ''), result: String(req.query.result || '') }));
});
app.post('/api/admin/server-keys/check', requireAuth, _connLimit, _keysAdmin, function(req, res) {
  var turn = require('./lib/turnCreds').credentials(process.env, 'admin-check');
  _connCheck.check(process.env).then(function(results) {
    res.json({ results: results, turn: { configured: !!turn }, checkedAt: Date.now() });
  }, function() { res.status(500).json({ error: 'Could not run the checks.' }); });
});
app.post('/api/admin/server-keys/restart', requireAuth, _keysLimit, _keysAdmin, function(req, res) {
  if (process.env.pm_id === undefined) return res.status(409).json({ error: 'This server isn\u2019t run by pm2, so it can\u2019t restart itself. Restart it from the server.' });
  var live = _liveRoomCount();
  if (live && !(req.body && req.body.force === true)) return res.status(409).json({ error: live + ' room' + (live === 1 ? ' is' : 's are') + ' live: restarting drops them for about 20 seconds.', liveRooms: live });
  logger.info('[server-keys] restart requested', { by: String(req.user.userId || req.user.id || ''), liveRooms: live });
  res.json({ ok: true });
  setTimeout(function() { process.emit('SIGTERM'); }, 500);
});

// Launch checklist (lib/launchChecklist.js): settings, real-show proof, admin ticks.
var launchChecklist = require('./lib/launchChecklist').create({ db: db });
var _launchCams = new Map(); // roomId → Set(socket id) that sent a camera
require('./lib/ingestStatus').onConnect(function(roomId, source) { if (source === 'encoder') launchChecklist.note('obs-in'); });
// Is the sending domain verified in Resend? Asked at most every 10 minutes;
// only the word is kept, never the key or the domain list.
var _resendDomain = { at: 0, word: null };
function _resendDomainWord() {
  var key = String(process.env.RESEND_API_KEY || '').trim();
  if (!key) return Promise.resolve(null);
  if (Date.now() - _resendDomain.at < 600000) return Promise.resolve(_resendDomain.word);
  _resendDomain.at = Date.now();
  return fetch('https://api.resend.com/domains', { headers: { Authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(5000) })
    .then(function(r) { return r.ok ? r.json() : null; })
    .then(function(j) {
      var list = (j && Array.isArray(j.data)) ? j.data : null;
      _resendDomain.word = !list ? null : list.some(function(d) { return d && d.status === 'verified'; }) ? 'verified' : 'pending';
      return _resendDomain.word;
    })
    .catch(function() { _resendDomain.word = null; return null; });
}
function _logWord(name) {
  try { var w = require('fs').readFileSync(require('path').join(__dirname, '..', 'logs', name + '.status'), 'utf8').trim(); return /^[a-z-]{1,30}$/.test(w) ? w : null; } catch (e) { return null; }
}
app.get('/api/admin/launch', requireAuth, function(req, res) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  res.set('Cache-Control', 'no-store');
  _resendDomainWord().then(function(word) {
    var disk = null; try { var st = require('fs').statfsSync(__dirname); disk = Math.round(st.bavail / st.blocks * 100); } catch (e) {}
    res.json(launchChecklist.report(process.env, {
      stripeMode: require('./lib/setupStatus').stripeMode(process.env.STRIPE_SECRET_KEY),
      pgUp: pgDb.isPgUp(),
      turnOk: !!require('./lib/turnCreds').credentials(process.env, 'health') && (_logWord('turn-setup') || 'ok') === 'ok',
      ingestOk: _logWord('ingest-setup') === 'ok',
      backup: dbBackup.status(),
      s3: !!_objectStore.enabled,
      diskFreePct: disk,
      resendDomain: word
    }));
  });
});
app.post('/api/admin/launch/:id', requireAuth, function(req, res) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  var ok = launchChecklist.setCheck(String(req.params.id), !!(req.body && req.body.done), req.user.username || 'admin');
  if (!ok) return res.status(404).json({ error: 'Not a step you can tick.' });
  res.json({ ok: true });
});

// GET /api/admin/setup-status — which server settings are in place (never
// their values) and which Stripe event types arrived since the last restart.
app.get('/api/admin/setup-status', requireAuth, function(req, res) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  res.set('Cache-Control', 'no-store');
  res.json(Object.assign(require('./lib/setupStatus').status(process.env, { pgUp: pgDb.isPgUp(), nodeVersion: process.version }), { ai: require('./llm').status(), backup: dbBackup.status() }));
});

app.get('/api/admin/ingest/paths', requireAuth, function(req, res) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  res.set('Cache-Control', 'no-store');
  require('./lib/mtxPaths').listPaths().then(function(r) {
    if (!r.ok) return res.status(502).json({ error: 'ingest_unreachable', reason: r.reason });
    return res.json({ paths: r.paths, ready: r.paths.filter(function(p) { return p.ready; }).length });
  });
});

app.post('/api/admin/vps-action', requireAuth, function(req, res) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  var actionId = String(req.body && req.body.actionId || '');
  var entry = VPS_ACTION_MAP[actionId];
  if (!entry) return res.status(400).json({ error: 'unknown action' });

  // Rate limit: 3 actions per 60s per admin user
  var now = Date.now();
  var uid = req.user.id;
  if (!_vpsActionThrottle[uid]) _vpsActionThrottle[uid] = [];
  _vpsActionThrottle[uid] = _vpsActionThrottle[uid].filter(function(t) { return now - t < 60000; });
  if (_vpsActionThrottle[uid].length >= 3) return res.status(429).json({ error: 'Too many actions — wait 60s' });
  _vpsActionThrottle[uid].push(now);

  logger.info('[vps-action] admin=%s action=%s', uid, actionId);
  require('child_process').execFile(entry.cmd, entry.args, { timeout: 10000, maxBuffer: entry.maxBuffer || 4096 }, function(err, stdout, stderr) {
    var output = entry.format ? entry.format(stdout || '') : (stdout || '') + (stderr || '');
    if (err && !output) return res.json({ output: 'Error: ' + err.message, error: true });
    res.json({ output: output.slice(0, 4096) });
  });
});

// The clip looks (lib/clipLooks.js). Before /api/clips/:roomId, which would take "looks" as a room id.
app.get('/api/clips/looks', function(req, res) { res.set('Cache-Control', 'public, max-age=3600'); res.json({ looks: require('./lib/clipLooks').list() }); });
// GET /api/clips/:roomId — clip markers for a room (host/cohost/admin only)
app.get('/api/clips/:roomId', requireAuth, function(req, res) {
  var roomId = String(req.params.roomId || '');
  if (!roomId || roomId.length > 128 || !/^[\w\-.]+$/.test(roomId)) {
    return res.status(400).json({ error: 'invalid roomId' });
  }
  if (!_isAccount(req)) {
    return res.status(403).json({ error: 'forbidden' });
  }
  var roomRow = db.prepare('SELECT host_id FROM rooms WHERE room_id = ?').get(roomId);
  if (!roomRow) return res.status(404).json({ error: 'room not found' });
  if (req.user.role !== 'admin' && roomRow.host_id !== req.user.id) {
    return res.status(403).json({ error: 'forbidden' });
  }
  try {
    var rows = db.prepare(
      'SELECT id, room_id, ts, label, marked_by FROM clip_markers WHERE room_id = ? ORDER BY ts DESC LIMIT 200'
    ).all(roomId);
    res.json({ clips: rows });
  } catch (err) {
    logger.error('[clips] ' + err.message);
    res.status(500).json({ error: 'Failed to load clips' });
  }
});

// GET /api/clips/download/:clipId — serve rendered mp4 to the requesting host/cohost
app.get('/api/clips/download/:clipId', requireAuth, function(req, res) {
  var clipId = String(req.params.clipId || '');
  if (!clipId || !/^[0-9a-f-]{36}$/.test(clipId)) {
    return res.status(400).json({ error: 'invalid clipId' });
  }
  // The person who rendered it, the room's host, or a site operator.
  var _clipRow = null;
  try { _clipRow = db.prepare('SELECT room_id, user_id FROM clip_renders WHERE clip_id = ?').get(clipId); } catch (_) {}
  var _clipUid = req.user && (req.user.id || req.user.userId);
  if (!_clipRow ? !requireAuth.isSiteOperator(req) : (_clipRow.user_id !== _clipUid && !_callerHostsRoom(req, _clipRow.room_id))) {
    return res.status(403).json({ error: 'forbidden' });
  }
  var filePath = path.join(_CLIP_DIR, clipId + '.mp4');
  var fs = require('fs');
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'clip not found' });
  }
  res.setHeader('Content-Disposition', 'attachment; filename="clip-' + clipId.slice(0, 8) + '.mp4"');
  res.setHeader('Content-Type', 'video/mp4');
  res.sendFile(filePath);
});

// Clip looks (lib/clipLooks.js): a styled copy of a rendered clip.
var clipLooks = require('./lib/clipLooks');
var _clipLookJobs = new Set();
app.post('/api/clips/:clipId/look', requireAuth, function(req, res) {
  var clipId = String(req.params.clipId || '');
  var look = String((req.body && req.body.look) || '');
  if (!/^[0-9a-f-]{36}$/.test(clipId)) return res.status(400).json({ error: 'invalid clipId' });
  if (!clipLooks.isLook(look)) return res.status(400).json({ error: 'Pick a look.' });
  var uid = req.user && (req.user.id || req.user.userId);
  // Same rule as downloading it: who rendered it, or the room's host.
  var row = null;
  try { row = db.prepare('SELECT room_id, user_id FROM clip_renders WHERE clip_id = ?').get(clipId); } catch (_) {}
  if (!row || (row.user_id !== uid && !_callerHostsRoom(req, row.room_id))) return res.status(403).json({ error: 'forbidden' });
  var src = path.join(_CLIP_DIR, clipId + '.mp4');
  if (!fs.existsSync(src)) return res.status(404).json({ error: 'clip not found' });
  if (_clipLookJobs.has(uid)) return res.status(429).json({ error: 'One styled copy at a time. Wait for the last one to finish.' });
  _clipLookJobs.add(uid);
  var newId = uuidv4();
  clipLooks.render(src, path.join(_CLIP_DIR, newId + '.mp4'), look).then(function() {
    db.prepare('INSERT OR IGNORE INTO clip_renders (clip_id, room_id, user_id, created_at) VALUES (?, ?, ?, ?)').run(newId, row.room_id, String(uid), Math.floor(Date.now() / 1000));
    logger.info('[clip-look] ' + look + ' ' + clipId.slice(0, 8) + ' -> ' + newId.slice(0, 8));
    res.json({ clipId: newId, look: look });
  }, function(e) {
    logger.warn('[clip-look] ' + e.message.slice(0, 200));
    try { fs.unlinkSync(path.join(_CLIP_DIR, newId + '.mp4')); } catch (_) {}
    res.status(500).json({ error: 'Could not make that look. Try another.' });
  }).finally(function() { _clipLookJobs.delete(uid); });
});

// AI clip styles (lib/aiClipStyles.js): a rendered clip restyled by a video
// AI. Engines switch on with RUNWAYML_API_SECRET, FAL_KEY or LUMA_API_KEY.
var aiClipStyles = require('./lib/aiClipStyles').create({
  db: db, clipDir: _CLIP_DIR, logger: logger, publicBase: _appUrl,
  canUse: function(u) { try { return !billing || billing.can(u, 'aiRemix'); } catch (e) { return false; } },
  onClip: function(c) { db.prepare('INSERT OR IGNORE INTO clip_renders (clip_id, room_id, user_id, created_at) VALUES (?, ?, ?, ?)').run(c.clipId, c.roomId || '', String(c.userId), Math.floor(Date.now() / 1000)); },
});
setInterval(function() { aiClipStyles.tick().catch(function(e) { logger.warn('[ai-clip] tick: ' + e.message); }); }, 5000).unref();
function _clipFor(req, clipId) {
  // Same rule as downloading it: who rendered it, or the room's host.
  if (!/^[0-9a-f-]{36}$/.test(String(clipId || ''))) return { status: 400, error: 'invalid clipId' };
  var uid = req.user && (req.user.id || req.user.userId);
  var row = null;
  try { row = db.prepare('SELECT room_id, user_id FROM clip_renders WHERE clip_id = ?').get(String(clipId)); } catch (_) {}
  if (!row || (row.user_id !== uid && !_callerHostsRoom(req, row.room_id))) return { status: 403, error: 'forbidden' };
  var file = path.join(_CLIP_DIR, clipId + '.mp4');
  if (!fs.existsSync(file)) return { status: 404, error: 'clip not found' };
  return { clipId: String(clipId), roomId: row.room_id, file: file };
}
app.get('/api/clips/ai/options', function(req, res) {
  var uid = _jwtUserId(req);
  res.set('Cache-Control', 'private, no-store');
  res.json(aiClipStyles.options(uid));
});
app.post('/api/clips/:clipId/ai', requireAuth, rateLimit({ windowMs: 60 * 1000, max: 6, message: { error: 'One moment.' } }), function(req, res) {
  var c = _clipFor(req, req.params.clipId);
  if (c.error) return res.status(c.status).json({ error: c.error });
  var uid = req.user && (req.user.id || req.user.userId);
  aiClipStyles.start(uid, c, req.body || {}).then(function(j) { res.json({ job: j }); },
    function(e) { res.status(e.status || 500).json({ error: e.status ? e.message : 'Something went wrong.' }); });
});
app.get('/api/clips/ai/jobs/:id', requireAuth, function(req, res) {
  var j = aiClipStyles.get(req.user && (req.user.id || req.user.userId), req.params.id);
  res.set('Cache-Control', 'no-store');
  if (!j) return res.status(404).json({ error: 'not found' });
  res.json({ job: j });
});
app.get('/api/clips/:clipId/ai', requireAuth, function(req, res) {
  var c = _clipFor(req, req.params.clipId);
  if (c.error) return res.status(c.status).json({ error: c.error });
  res.json({ jobs: aiClipStyles.forClip(req.user && (req.user.id || req.user.userId), c.clipId) });
});
// The trimmed source for the engine to fetch: a random token, live only while its job runs (max 1 h).
app.get('/api/clips/ai-src/:token', function(req, res) {
  var f = aiClipStyles.sourceFile(req.params.token);
  res.set('Cache-Control', 'no-store');
  if (!f) return res.status(404).json({ error: 'not found' });
  res.type('video/mp4').sendFile(f);
});

// Voice typing (lib/dictation.js): a short recording → text, for any text box.
var dictation = require('./lib/dictation').create({
  // Getter: a key saved in Admin -> Server keys switches voice typing on without a restart.
  get transcribe() { return process.env.OPENAI_API_KEY ? require('./lib/dictation').openaiTranscribeBuffer : null; },
});
app.get('/api/voice/status', function(req, res) { res.set('Cache-Control', 'no-store'); res.json({ ready: dictation.ready(), maxSeconds: 60 }); });
app.post('/api/voice/dictate', requireAuth,
  rateLimit({ windowMs: 60 * 1000, max: 20, message: { error: 'One moment.' } }),
  express.raw({ type: ['audio/*'], limit: require('./lib/dictation').MAX_BYTES + 1024 }),
  function(req, res) {
    var uid = req.user && (req.user.id || req.user.userId);
    res.set('Cache-Control', 'no-store');
    dictation.dictate(String(uid), Buffer.isBuffer(req.body) ? req.body : null, req.headers['content-type'], { lang: req.query.lang, raw: req.query.raw === '1' })
      .then(function(r) { res.json(r); }, function(e) { res.status(e.status || 500).json({ error: e.status ? e.message : 'Something went wrong.' }); });
  });

// Stripe Connect: the creator's payout account (lib/connectAccount.js). The
// server creates it and saves it to their profile; every live-room payment to
// the creator is a destination charge to that account.
var connectAccount = require('./lib/connectAccount').create({
  db: db, logger: logger, origin: process.env.FRONTEND_ORIGIN || 'https://seewhylive.online',
  getStripe: function() { return stripeModule.getStripe(); },
});
function _connectFail(res, where, err) {
  if (err && err.status) return res.status(err.status).json({ error: err.message });
  logger.error('[' + where + '] ' + (err && err.message));
  return res.status(502).json({ error: 'Stripe is not answering right now. Try again in a minute.' });
}
async function _connectOnboard(req, res) {
  var uid = req.user && (req.user.id || req.user.userId);
  try {
    var email = '';
    if (!connectAccount.accountOf(uid)) {
      var _emailRow = await pgDb.query('SELECT email FROM users WHERE id = $1 AND tenant_id = $2', [uid, req.tenantId]);
      email = (_emailRow.rows[0] && _emailRow.rows[0].email) || '';
    }
    var out = await connectAccount.onboard(uid, email);
    return res.json({ accountId: out.accountId, url: out.url, onboardingUrl: out.url });
  } catch (err) { return _connectFail(res, 'connect/onboard', err); }
}
// POST /api/connect/onboard (Base44 app) and GET /api/creator/onboard/link (studio)
app.post('/api/connect/onboard', requireAuth, stripeOnboardRateLimit, _connectOnboard);
app.get('/api/creator/onboard/link', requireAuth, stripeOnboardRateLimit, _connectOnboard);
// GET /api/creator/onboard/status — is this creator's own Stripe account ready?
app.get('/api/creator/onboard/status', requireAuth, async function(req, res) {
  try { return res.json(await connectAccount.status(req.user.id || req.user.userId)); }
  catch (err) { return _connectFail(res, 'connect/status', err); }
});
// GET /api/connect/dashboard — a one-time link to their Stripe dashboard
// (or back into onboarding if it isn't finished).
app.get('/api/connect/dashboard', requireAuth, stripeOnboardRateLimit, async function(req, res) {
  try { return res.json(await connectAccount.dashboardLink(req.user.id || req.user.userId)); }
  catch (err) { return _connectFail(res, 'connect/dashboard', err); }
});
// POST /api/payments/payout — there is nothing to request: payments go
// straight to the creator's Stripe account and Stripe pays out to their bank.
app.post('/api/payments/payout', requireAuth, function(req, res) {
  return res.status(409).json({
    automatic: true,
    error: 'Payouts are automatic: Stripe sends your earnings to your bank on your payout schedule. Open your Stripe dashboard to see them.',
  });
});

// POST /api/turn/credentials — TURN for coturn's shared-secret API (lib/turnCreds.js).
app.post('/api/turn/credentials', requireAuth, turnCredentialsRateLimit, function(req, res) {
  var c = require('./lib/turnCreds').credentials(process.env, req.user.id);
  if (!c) return res.status(503).json({ error: 'TURN server not configured' });
  res.set('Cache-Control', 'private, no-store');
  return res.json({ urls: c.iceServers[0].urls, username: c.iceServers[0].username, credential: c.iceServers[0].credential, iceServers: c.iceServers, expiresAt: c.expiresAt });
});

// POST /api/keys/save
app.post('/api/keys/save', requireAuth, function(req, res) {
  var body = req.body;
  var destId   = String(body.destId   || '').slice(0, 200);
  var plainKey = String(body.plainKey || '').slice(0, 2000);
  if (!destId || !plainKey) {
    res.status(400).json({ error: 'Missing required fields: destId, plainKey' });
    return;
  }
  try {
    vault.saveKey(req.user.id, destId, plainKey);
    res.json({ saved: true });
  } catch (err) {
    logger.error('[keys/save] ' + err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/keys/delete
app.delete('/api/keys/delete', requireAuth, function(req, res) {
  var body = req.body;
  if (!body.destId) {
    res.status(400).json({ error: 'Missing required field: destId' });
    return;
  }
  try {
    vault.deleteKey(req.user.id, body.destId);
    res.json({ deleted: true });
  } catch (err) {
    logger.error('[keys/delete] ' + err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/keys/meta/:guestId
app.get('/api/keys/meta/:guestId', requireAuth, function(req, res) {
  try {
    var meta = vault.listGuestKeyMeta(req.user.id);
    res.json(meta);
  } catch (err) {
    logger.error('[keys/meta] ' + err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── Help assistant (explain-only; points at a button, never acts) ───────
var helpAssistant = require('./lib/helpAssistant');
var helpAskRateLimit = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many help questions. Please wait a moment.' }
});

app.get('/api/help/topics', function(req, res) {
  res.json({ topics: helpAssistant.TOPICS.map(function(t) { return { id: t.id, title: t.title }; }) });
});

app.post('/api/help/ask', helpAskRateLimit, function(req, res) {
  var body = req.body || {};
  var question = helpAssistant.cleanQuestion(body.question);
  if (typeof body.topic === 'string' && !question) {
    var picked = helpAssistant.TOPICS.filter(function(t) { return t.id === body.topic; })[0];
    if (picked) return res.json(helpAssistant.parseReply(JSON.stringify({ answer: picked.answer, topic: picked.id }), ''));
  }
  if (!question) return res.status(400).json({ error: 'question required' });
  if (!process.env.OPENROUTER_API_KEY) return res.json(helpAssistant.fallback(question));
  var done = false;
  var timer = setTimeout(function() {
    if (done) return; done = true; res.json(helpAssistant.fallback(question));
  }, 8000);
  require('./llm').getClient().messages.create({
    model: 'anthropic/claude-haiku-4.5',
    max_tokens: 200,
    allowFree: true, // a how-to question about the app
    system: helpAssistant.systemPrompt(),
    messages: [{ role: 'user', content: question }]
  }).then(function(r) {
    if (done) return; done = true; clearTimeout(timer);
    var text = r.content && r.content[0] && r.content[0].text ? r.content[0].text : '';
    res.json(helpAssistant.parseReply(text, question));
  }).catch(function(err) {
    if (done) return; done = true; clearTimeout(timer);
    logger.warn('[help/ask] ' + err.message);
    res.json(helpAssistant.fallback(question));
  });
});

// ─── AI Chat proxy ───────────────────────────────────────────────────────
// Per-user throttle maps for the three AI proxy endpoints.
// Keys are user IDs; values are the timestamp of the last allowed call.
var _aiChatThrottle       = new Map(); // 5 s cooldown
var _translateThrottle    = new Map(); // 1 s cooldown
var _summarizeThrottle    = new Map(); // 10 s cooldown

app.post('/api/ai/chat', requireAuth, function(req, res) {
  var _acNow = Date.now();
  var _acKey = req.user.id;
  if (_acNow - (_aiChatThrottle.get(_acKey) || 0) < 5000) {
    return res.status(429).json({ error: 'too many requests' });
  }
  _aiChatThrottle.set(_acKey, _acNow);
  var body    = req.body;
  var message = typeof body.message === 'string' ? body.message.slice(0, 1000) : '';
  if (!message) { res.status(400).json({ error: 'message required' }); return; }
  var DEFAULT_SYSTEM = 'You are a helpful assistant for SeeWhy LIVE.';
  var system = (typeof body.system === 'string' && body.system.trim().length > 0)
    ? body.system.trim().slice(0, 2000)
    : DEFAULT_SYSTEM;
  var client = require('./llm').getClient();
  client.messages.create({
    model: 'anthropic/claude-sonnet-5',
    max_tokens: 512,
    system: system,
    messages: [{ role: 'user', content: message }]
  }).then(function(r) {
    var text = r.content && r.content[0] && r.content[0].text ? r.content[0].text : '';
    res.json({ text: text });
  }).catch(function(err) {
    logger.error('[ai/chat] ' + err.message);
    res.status(500).json({ error: 'Internal server error' });
  });
});

// ─── On-demand translation endpoint ──────────────────────────────────────
var VALID_TRANSLATE_LANGS = ['EN','ES','PT','FR','DE','JA','ZH','KO','AR','RU','HI','IT','NL','PL','TR','VI'];

app.post('/api/translate', requireAuth, function(req, res) {
  var _trNow = Date.now();
  var _trKey = req.user.id;
  if (_trNow - (_translateThrottle.get(_trKey) || 0) < 1000) {
    return res.status(429).json({ error: 'too many requests' });
  }
  _translateThrottle.set(_trKey, _trNow);
  var body       = req.body;
  var text       = typeof body.text === 'string' ? body.text.slice(0, 500) : '';
  var targetLang = typeof body.targetLang === 'string' ? body.targetLang.slice(0, 5).toUpperCase() : 'EN';

  if (!text) { res.status(400).json({ error: 'text required' }); return; }
  if (VALID_TRANSLATE_LANGS.indexOf(targetLang) === -1) {
    res.status(400).json({ error: 'unsupported targetLang' });
    return;
  }

  translation.translateTo(text, targetLang)
    .then(function(result) { res.json(result); })
    .catch(function(err) {
      logger.error('[/api/translate] ' + err.message);
      res.status(500).json({ error: 'Internal server error' });
    });
});

// ─── Live Streams — active ingest + fanout status ────────────────────────
// ─── AI Chat Summary ─────────────────────────────────────────────────────
app.post('/api/summarize-chat', requireAuth, function(req, res) {
  var _scNow = Date.now();
  var _scKey = req.user.id;
  if (_scNow - (_summarizeThrottle.get(_scKey) || 0) < 10000) {
    return res.status(429).json({ error: 'too many requests' });
  }
  _summarizeThrottle.set(_scKey, _scNow);
  var messages = typeof req.body.messages === 'string' ? req.body.messages.slice(0, 4000) : '';
  if (!messages) { res.json({ summary: 'No chat to summarize.' }); return; }
  try {
    var client = require('./llm').getClient();
    client.messages.create({
      model: 'anthropic/claude-haiku-4.5',
      max_tokens: 200,
      allowFree: true, // public room chat
      messages: [{ role: 'user', content: 'Summarize this live stream chat in 2-3 sentences, highlighting key topics and viewer sentiment:\n\n' + messages }]
    }).then(function(resp) {
      var text = (resp.content && resp.content[0] && resp.content[0].text) ? resp.content[0].text : 'No summary.';
      res.json({ summary: text });
    }).catch(function(err) {
      logger.warn('[summarize-chat] AI error: ' + err.message);
      res.json({ summary: 'Chat was lively! Viewers discussed the stream content and engaged with the host.' });
    });
  } catch(e) {
    res.json({ summary: 'Chat was lively! Viewers discussed the stream content and engaged with the host.' });
  }
});

// ─── Personal ingest credentials (lib/personalIngest.js) ─────────────────────
// GET /api/ingest-credentials — the caller's personal key and permanent RTMP
// channel (auto-created). OBS: Server = obs_server, Stream key = obs_stream_key.
app.get('/api/ingest-credentials', requireAuth, function(req, res) {
  var userId = req.user.userId || req.user.id;
  if (!userId) return res.status(401).json({ ok: false, error: 'no user id' });
  return res.json(Object.assign({ ok: true }, personalIngest.info(personalIngest.credentials(userId))));
});

// POST /api/ingest-credentials/rotate — generates a fresh key
app.post('/api/ingest-credentials/rotate', requireAuth, async function(req, res) {
  var userId = req.user.userId || req.user.id;
  if (!userId) return res.status(401).json({ ok: false, error: 'no user id' });
  var rot = await app.locals.rotatePersonalIngest(userId, []);
  return res.json(Object.assign({ ok: true, encoder_disconnected: rot.disconnected }, personalIngest.info(rot.row)));
});

var _liveStreamsCache = { data: null, ts: 0 };
app.get('/api/streams/live', requireAuth, async function(req, res) {
  var fsModule = require('fs');
  var pathModule = require('path');
  var HLS_DIR = '/var/www/html/hls';
  var now = Date.now();
  if (_liveStreamsCache.data && now - _liveStreamsCache.ts < 5000) {
    return res.json(_liveStreamsCache.data);
  }
  var STALE_MS = 15000; // segment older than 15s = not actively streaming

  // Streams IN: scan HLS dir for active m3u8/ts files
  var streamsIn = [];
  try {
    var entries = await fsModule.promises.readdir(HLS_DIR);
    for (var ei = 0; ei < entries.length; ei++) {
      var name = entries[ei];
      var dirPath = pathModule.join(HLS_DIR, name);
      try {
        var stat = await fsModule.promises.stat(dirPath);
        if (stat.isDirectory()) {
          // sub-dir per roomId (from rtmp.js FFmpeg output)
          var m3u8 = pathModule.join(dirPath, 'index.m3u8');
          try {
            var m3u8Stat = await fsModule.promises.stat(m3u8);
            var ageMs = now - m3u8Stat.mtimeMs;
            var room = rooms.get(name);
            streamsIn.push({
              roomId:      name,
              active:      ageMs < STALE_MS,
              ageMs:       Math.floor(ageMs),
              hlsUrl:      '/hls/' + name + '/index.m3u8',
              viewers:     room ? (room.viewers ? room.viewers.size : 0) : 0,
              startedAt:   Math.floor(m3u8Stat.birthtimeMs)
            });
          } catch(e) { /* no m3u8 yet */ }
        } else if (name.endsWith('.m3u8')) {
          // flat layout: /hls/<key>.m3u8
          var flatAgeMs = now - stat.mtimeMs;
          var key = name.replace('.m3u8', '');
          var flatRoom = rooms.get(key);
          streamsIn.push({
            roomId:    key,
            active:    flatAgeMs < STALE_MS,
            ageMs:     Math.floor(flatAgeMs),
            hlsUrl:    '/hls/' + name,
            viewers:   flatRoom ? (flatRoom.viewers ? flatRoom.viewers.size : 0) : 0,
            startedAt: Math.floor(stat.birthtimeMs)
          });
        }
      } catch(e) { /* skip */ }
    }
  } catch(e) {
    // HLS dir doesn't exist yet — no active streams
  }

  // MediaMTX remuxes every published path to <HLS_DIR>/live/<streamId>/ (see
  // deploy/mediamtx.yml hlsDirectory). Path names are room/stream UUIDs — the
  // ingest key travels in the query string, never the path.
  try {
    var seenIn = {};
    for (var si = 0; si < streamsIn.length; si++) seenIn[streamsIn[si].roomId] = true;
    var mtxRoot = pathModule.join(HLS_DIR, 'live');
    var mtxEntries = await fsModule.promises.readdir(mtxRoot);
    for (var mi = 0; mi < mtxEntries.length; mi++) {
      var mName = mtxEntries[mi];
      if (seenIn[mName] || !/^[A-Za-z0-9_-]{1,64}$/.test(mName)) continue;
      try {
        var mStat = await fsModule.promises.stat(pathModule.join(mtxRoot, mName, 'index.m3u8'));
        var mAge = now - mStat.mtimeMs;
        var mRoom = rooms.get(mName);
        streamsIn.push({
          roomId:    mName,
          active:    mAge < STALE_MS,
          ageMs:     Math.floor(mAge),
          hlsUrl:    '/hls/live/' + mName + '/index.m3u8',
          viewers:   mRoom ? (mRoom.viewers ? mRoom.viewers.size : 0) : 0,
          startedAt: Math.floor(mStat.birthtimeMs)
        });
      } catch(e) { /* no playlist yet */ }
    }
  } catch(e) { /* MediaMTX HLS dir not present */ }

  // Streams OUT: fanout processes
  var streamsOut = [];
  try {
    streamsOut = rtmp.getAllFanouts();
  } catch(e) {
    logger.warn('[streams/live] getAllFanouts error: ' + e.message);
  }

  // Room summaries
  var roomSummaries = [];
  rooms.forEach(function(room, roomId) {
    if (room.viewers && room.viewers.size > 0) {
      roomSummaries.push({
        roomId:   roomId,
        viewers:  room.viewers.size,
        hasHost:  !!room.hostSocketId,
        guests:   room.guests ? room.guests.size : 0
      });
    }
  });

  var _liveResult = {
    ts:          now,
    streamsIn:   streamsIn,
    streamsOut:  streamsOut,
    rooms:       roomSummaries
  };
  _liveStreamsCache = { data: _liveResult, ts: now };
  res.json(_liveResult);
});

// GET /api/streams/my-live — the user's own currently live room (in-memory, then SQLite fallback)
app.get('/api/streams/my-live', requireAuth, function(req, res) {
  var userId = req.user && req.user.id;
  if (!userId) return res.status(401).json({ error: 'Not authenticated' });
  var found = null;
  rooms.forEach(function(room, roomId) {
    if (!found && room.hostUserId === userId) {
      found = { id: roomId, viewers: room.viewers ? room.viewers.size : 0, hasHost: true };
    }
  });
  if (found) return res.json(found);
  // SQLite fallback — most recent room owned by the user
  try {
    var row = db.prepare('SELECT room_id FROM rooms WHERE host_id = ? ORDER BY created_at DESC LIMIT 1').get(userId);
    if (row) return res.json({ id: row.room_id, viewers: 0, hasHost: false });
  } catch (e) { logger.error('[streams/my-live] ' + e.message); }
  return res.json(null);
});

// ─── Stream Likes ─────────────────────────────────────────────────────────
db.exec(`CREATE TABLE IF NOT EXISTS stream_likes (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE(room_id, user_id)
)`);

// GET /api/streams/:roomId/likes — list users who liked a stream
app.get('/api/streams/:roomId/likes', requireAuth, function(req, res) {
  var roomId = String(req.params.roomId || '').trim().slice(0, 128);
  if (!roomId) return res.status(400).json({ error: 'roomId required' });
  try {
    var rows = db.prepare('SELECT user_id, created_at FROM stream_likes WHERE room_id = ? ORDER BY created_at ASC').all(roomId);
    return res.json(rows);
  } catch(e) { logger.error('[stream-likes GET]', e); return res.status(500).json({ error: 'Server error' }); }
});

// POST /api/streams/:roomId/likes — like a stream
app.post('/api/streams/:roomId/likes', requireAuth, function(req, res) {
  var roomId = String(req.params.roomId || '').trim().slice(0, 128);
  if (!roomId) return res.status(400).json({ error: 'roomId required' });
  var id = require('crypto').randomUUID();
  try {
    db.prepare('INSERT OR IGNORE INTO stream_likes (id, room_id, user_id, created_at) VALUES (?,?,?,?)').run(id, roomId, req.user.id, Date.now());
    return res.status(201).json({ ok: true });
  } catch(e) { logger.error('[stream-likes POST]', e); return res.status(500).json({ error: 'Server error' }); }
});

// DELETE /api/streams/:roomId/likes — unlike a stream
app.delete('/api/streams/:roomId/likes', requireAuth, function(req, res) {
  var roomId = String(req.params.roomId || '').trim().slice(0, 128);
  if (!roomId) return res.status(400).json({ error: 'roomId required' });
  try {
    db.prepare('DELETE FROM stream_likes WHERE room_id = ? AND user_id = ?').run(roomId, req.user.id);
    return res.json({ ok: true });
  } catch(e) { logger.error('[stream-likes DELETE]', e); return res.status(500).json({ error: 'Server error' }); }
});

// ─── Room Join Requests (Greenroom waitlist) ───────────────────────────────
db.exec(`CREATE TABLE IF NOT EXISTS room_join_requests (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT,
  message TEXT,
  status TEXT DEFAULT 'pending',
  deny_reason TEXT,
  position INTEGER,
  created_at INTEGER NOT NULL
)`);
db.exec('CREATE INDEX IF NOT EXISTS idx_rjr_room ON room_join_requests(room_id, status)');

// POST /api/rooms/:roomId/join-requests — viewer requests to join
app.post('/api/rooms/:roomId/join-requests', requireAuth, function(req, res) {
  var roomId = String(req.params.roomId || '').trim().slice(0, 128);
  if (!roomId) return res.status(400).json({ error: 'roomId required' });
  var message = String(req.body.message || '').trim().slice(0, 300);
  var userName = String(req.body.user_name || req.body.userName || req.user.id).slice(0, 80);
  var id = require('crypto').randomUUID();
  try {
    var pending = db.prepare('SELECT COUNT(*) as cnt FROM room_join_requests WHERE room_id = ? AND user_id = ? AND status = ?').get(roomId, req.user.id, 'pending');
    if (pending && pending.cnt > 0) {
      var existing = db.prepare('SELECT * FROM room_join_requests WHERE room_id = ? AND user_id = ? AND status = ?').get(roomId, req.user.id, 'pending');
      return res.json(existing);
    }
    var posRow = db.prepare('SELECT COUNT(*)+1 as pos FROM room_join_requests WHERE room_id = ? AND status = ?').get(roomId, 'pending');
    var pos = posRow ? posRow.pos : 1;
    db.prepare('INSERT INTO room_join_requests (id, room_id, user_id, user_name, message, status, position, created_at) VALUES (?,?,?,?,?,?,?,?)').run(id, roomId, req.user.id, userName, message, 'pending', pos, Date.now());
    return res.status(201).json({ id: id, room_id: roomId, user_id: req.user.id, user_name: userName, message: message, status: 'pending', position: pos });
  } catch(e) { logger.error('[join-requests POST]', e); return res.status(500).json({ error: 'Server error' }); }
});

// GET /api/rooms/:roomId/join-requests/:requestId — viewer polls their request status
app.get('/api/rooms/:roomId/join-requests/:requestId', requireAuth, function(req, res) {
  var roomId = String(req.params.roomId || '').trim().slice(0, 128);
  var requestId = String(req.params.requestId || '').trim().slice(0, 64);
  if (!roomId || !requestId) return res.status(400).json({ error: 'roomId and requestId required' });
  try {
    var row = db.prepare('SELECT * FROM room_join_requests WHERE id = ? AND room_id = ?').get(requestId, roomId);
    if (!row) return res.status(404).json({ error: 'not found' });
    if (row.user_id !== req.user.id && !requireAuth.isSiteOperator(req)) return res.status(403).json({ error: 'forbidden' });
    return res.json(row);
  } catch(e) { logger.error('[join-requests GET]', e); return res.status(500).json({ error: 'Server error' }); }
});

// DELETE /api/rooms/:roomId/join-requests/:requestId — viewer cancels their request
app.delete('/api/rooms/:roomId/join-requests/:requestId', requireAuth, function(req, res) {
  var roomId = String(req.params.roomId || '').trim().slice(0, 128);
  var requestId = String(req.params.requestId || '').trim().slice(0, 64);
  if (!roomId || !requestId) return res.status(400).json({ error: 'roomId and requestId required' });
  try {
    var row = db.prepare('SELECT user_id FROM room_join_requests WHERE id = ? AND room_id = ?').get(requestId, roomId);
    if (!row) return res.status(404).json({ error: 'not found' });
    if (row.user_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
    db.prepare('DELETE FROM room_join_requests WHERE id = ?').run(requestId);
    return res.json({ ok: true });
  } catch(e) { logger.error('[join-requests DELETE]', e); return res.status(500).json({ error: 'Server error' }); }
});

// PATCH /api/rooms/:roomId/join-requests/:requestId — host admits or denies
app.patch('/api/rooms/:roomId/join-requests/:requestId', requireAuth, function(req, res) {
  var roomId = String(req.params.roomId || '').trim().slice(0, 128);
  var requestId = String(req.params.requestId || '').trim().slice(0, 64);
  if (!roomId || !requestId) return res.status(400).json({ error: 'roomId and requestId required' });
  if (!_callerHostsRoom(req, roomId)) return res.status(403).json({ error: 'forbidden' });
  var VALID = new Set(['admitted', 'denied']);
  var status = String(req.body.status || '');
  if (!VALID.has(status)) return res.status(400).json({ error: 'status must be admitted or denied' });
  var denyReason = String(req.body.deny_reason || '').slice(0, 200);
  try {
    db.prepare('UPDATE room_join_requests SET status = ?, deny_reason = ? WHERE id = ? AND room_id = ?').run(status, denyReason || null, requestId, roomId);
    return res.json({ ok: true });
  } catch(e) { logger.error('[join-requests PATCH]', e); return res.status(500).json({ error: 'Server error' }); }
});

// ─── Live Rooms — active rooms with viewer counts for DiscoverTab ─────────
// Who can watch, for the badge on Discover cards (never shown for private rooms,
// which are left out of discovery altogether).
function _roomAccess(roomId) {
  if (roomPaywallMap.has(roomId)) return 'paid';
  if (subOnlyRooms.has(roomId)) return 'subscribers';
  if (followersGate.isOn(roomId)) return 'followers';
  return 'free';
}
function liveRoomList() {
  var result = [];
  rooms.forEach(function(room, roomId) {
    if (roomPrivateMap.has(roomId)) return; // never expose private rooms in discovery
    var viewerCount = room.viewers ? room.viewers.size : 0;
    var hereNow = getViewerCount(room);
    if (hereNow < 1) return;
    var hostName = '';
    if (room.hostSocketId && io.sockets.sockets.get(room.hostSocketId)) {
      hostName = io.sockets.sockets.get(room.hostSocketId).data.username || '';
    }
    var _stage = liveCards.summarizeStage(room, publicGuestList(room), Date.now());
    result.push({
      roomId:    roomId,
      viewers:   viewerCount,
      hasHost:   !!room.hostSocketId,
      hostName:  hostName,
      hostUserId: room.hostUserId || null,
      isLive:    !!room.isLive,
      title:     room.streamTitle || '',
      category:  room.streamCategory || '',
      startedAt: room.liveStartedAt || null,
      hereNow:   hereNow,
      total:     liveCards.totalVisitors(room, hereNow),
      stageCount: _stage.stageCount,
      stage:     _stage.stage,
      access:    _roomAccess(roomId),
      priceCents: roomPaywallMap.has(roomId) ? (Math.floor(roomPaywallMap.get(roomId).amountCents) || 0) : 0
    });
  });
  result.sort(function(a, b) { return b.hereNow - a.hereNow; });
  return result;
}
// ─── 📷 Photos in live-room chat, host approves each (lib/chatPhotos.js) ───
var chatPhotos = require('./lib/chatPhotos').create({ db: db });
setInterval(function() { try { chatPhotos.sweep(); } catch (e) { logger.warn('[chat-photos] sweep: ' + e.message); } }, 3600 * 1000).unref();
function _roomSockets(roomId) {
  var out = [], ids = io.sockets.adapter.rooms.get(roomId);
  if (ids) ids.forEach(function(sid) { var so = io.sockets.sockets.get(sid); if (so && so.data.roomId === roomId) out.push(so); });
  return out;
}
// The room's hosts, co-hosts and workspace moderators who are in it now.
function _chatPhotoReviewers(roomId) { return _roomSockets(roomId).filter(function(so) { return _canModChat(so); }); }
function _chatPhotoCanReview(roomId, uid) { return !!uid && _chatPhotoReviewers(roomId).some(function(so) { return String(so.data.userId) === String(uid); }); }
function _chatPhotoQueueOut(roomId) {
  var q = chatPhotos.queue(roomId);
  _chatPhotoReviewers(roomId).forEach(function(so) { so.emit('chat-photo:queue', { queue: q }); });
}
// Chat history on join: a shown photo comes back as a photo while it's kept;
// after that (7 days, or its sender deleted their account) it stays "📷 Photo".
function _chatPhotoHistoryRow(m, roomId) {
  var pid = m.photo_id;
  delete m.photo_id;
  if (!pid) return m;
  var p = chatPhotos.get(pid);
  if (!p || p.status !== 'approved' || p.room_id !== String(roomId)) return m;
  return Object.assign(m, { type: 'photo', photoUrl: '/api/chat-photos/' + pid });
}
function _chatPhotoShow(roomId, p) {
  var ts = Math.floor(Date.now() / 1000), msgId = uuidv4();
  try {
    db.prepare('INSERT INTO chat_history (id, room_id, user_id, username, message, translated, lang, ts, reply_to, photo_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(msgId, roomId, p.userId, p.username, '📷 Photo', '📷 Photo', 'EN', ts, null, p.id);
  } catch (e) { logger.warn('[chat-photos] history: ' + e.message); }
  io.to(roomId).emit('chat-message', { id: msgId, username: p.username, role: 'viewer', type: 'photo', photoUrl: '/api/chat-photos/' + p.id,
    message: '📷 Photo', translated: '📷 Photo', lang: 'EN', hasExternalLinks: false, ts: ts });
}
var _chatPhotoLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, validate: { xForwardedForHeader: false },
  keyGenerator: function(req) { return 'cp:' + (_jwtUserId(req) || req.ip); }, message: { error: 'That’s a lot of photos. Try again in an hour.' } });
app.post('/api/rooms/:roomId/chat-photos', _chatPhotoLimit, express.raw({ type: ['image/jpeg', 'image/png'], limit: '2.5mb' }), function(req, res) {
  var uid = _jwtUserId(req);
  if (!uid || String(uid).startsWith('anon')) return res.status(401).json({ error: 'Sign in to send photos' });
  var roomId = String(req.params.roomId || '');
  if (!ROOM_ID_RE.test(roomId)) return res.status(400).json({ error: 'invalid room' });
  // Only from someone who is in the room right now.
  var mine = _roomSockets(roomId).filter(function(so) { return String(so.data.userId) === String(uid); })[0];
  if (!mine) return res.status(403).json({ error: 'Join the room to send a photo' });
  var live = rooms.get(roomId);
  if (moderation && live && live.hostUserId && moderation.isUserBanned(live.hostUserId, uid)) return res.status(403).json({ error: 'You can’t send photos in this room' });
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'Pick a JPEG or PNG photo' });
  var reviewer = _canModChat(mine);
  if (!reviewer && !_chatPhotoReviewers(roomId).length) return res.status(409).json({ error: 'The host isn’t here to approve photos right now' });
  var r = chatPhotos.submit(roomId, uid, mine.data.username || 'Guest', req.body);
  if (!r.ok) return res.status(400).json({ error: r.error });
  if (reviewer) {   // a host's own photo needs no approval
    var d = chatPhotos.decide(roomId, r.photo.id, true, uid);
    if (d.ok) _chatPhotoShow(roomId, d.photo);
    return res.json({ ok: true, id: r.photo.id, shown: true });
  }
  _chatPhotoQueueOut(roomId);
  res.json({ ok: true, id: r.photo.id, shown: false });
});
app.get('/api/chat-photos/:id', function(req, res) {
  var uid = _jwtUserId(req);
  var p = chatPhotos.read(req.params.id, uid, function(roomId) { return _chatPhotoCanReview(roomId, uid); });
  if (!p) return res.status(404).json({ error: 'Not found' });
  res.set({ 'Cache-Control': p.status === 'approved' ? 'public, max-age=86400' : 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline' });
  res.type(p.mime).send(p.bytes);
});

// ─── 🖼 Room link with picture (lib/roomCard.js) ───────────────────────────
// /api/r/<room>: a share link that shows a card with a picture in WhatsApp,
// iMessage, X, Telegram… and opens the room. nginx already forwards /api, so
// it works on production as is; /r/<room> answers too for when nginx sends it.
var roomCard = require('./lib/roomCard').create({ db: db });
var _roomCardLimit = rateLimit({ windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, validate: { xForwardedForHeader: false } });
function _roomCardHost(roomId) {
  var live = rooms.get(roomId);
  if (live && live.hostUserId) return String(live.hostUserId);
  var r = db.prepare('SELECT host_id FROM rooms WHERE room_id = ?').get(roomId);
  return r ? String(r.host_id) : null;
}
function _roomCardPage(req, res) {
  var roomId = String(req.params.roomId || '');
  if (!ROOM_ID_RE.test(roomId)) return res.redirect(302, _appUrl + '/');
  var live = rooms.get(roomId);
  var priv = roomPrivateMap.has(roomId);
  var hostId = _roomCardHost(roomId);
  var pic = !priv && hostId ? roomCard.picture(hostId) : null;
  var hostName = '';
  if (live && live.hostSocketId && io.sockets.sockets.get(live.hostSocketId)) hostName = io.sockets.sockets.get(live.hostSocketId).data.username || '';
  var nameP = hostName || priv || !hostId || !pgDb || !_UUID_RE_FANS.test(hostId) ? Promise.resolve(hostName)
    : pgDb.query('SELECT username FROM users WHERE id::text = $1 AND deleted_at IS NULL', [hostId])
      .then(function(r) { return r.rows[0] ? require('./lib/displayName').clean(r.rows[0].username) : ''; }, function() { return ''; });
  nameP.then(function(name) {
    res.set('Cache-Control', 'public, max-age=60');
    res.type('html').send(roomCard.page({
      roomId: roomId, private: priv, live: !!(live && live.isLive), title: live ? live.streamTitle : '', hostName: name || '',
      pictureUrl: pic ? _appUrl + '/api/r/' + encodeURIComponent(roomId) + '/picture?v=' + pic.etag : null,
      defaultImage: _appUrl + '/og/room.png', siteName: 'SeeWhy LIVE',
      roomUrl: _appUrl + _roomPath(roomId), cardUrl: _appUrl + '/api/r/' + encodeURIComponent(roomId),
    }));
  });
}
app.get('/api/r/:roomId', _roomCardLimit, _roomCardPage);
app.get('/r/:roomId', _roomCardLimit, _roomCardPage);
app.get('/api/r/:roomId/picture', _roomCardLimit, function(req, res) {
  var roomId = String(req.params.roomId || '');
  var hostId = ROOM_ID_RE.test(roomId) && !roomPrivateMap.has(roomId) ? _roomCardHost(roomId) : null;
  var pic = hostId ? roomCard.picture(hostId) : null;
  if (!pic) return res.redirect(302, _appUrl + '/og/room.png');
  res.set({ 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff', ETag: '"' + pic.etag + '"' }).type(pic.mime).send(pic.bytes);
});
// The host's own link picture (one per account, used for all their rooms).
var _linkPicLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, validate: { xForwardedForHeader: false },
  keyGenerator: function(req) { return 'lp:' + (_jwtUserId(req) || req.ip); }, message: { error: 'That’s a lot of pictures. Try again in an hour.' } });
app.get('/api/me/link-picture', requireAuth, function(req, res) {
  var uid = String(req.user.id || req.user.userId);
  var pic = roomCard.picture(uid);
  res.set('Cache-Control', 'no-store');
  if (req.query.raw === '1') { if (!pic) return res.status(404).json({ error: 'No picture' }); return res.type(pic.mime).send(pic.bytes); }
  res.json({ has: !!pic, etag: pic ? pic.etag : null });
});
app.put('/api/me/link-picture', requireAuth, _linkPicLimit, express.raw({ type: ['image/jpeg', 'image/png'], limit: '2.5mb' }), function(req, res) {
  var uid = String(req.user.id || req.user.userId);
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'Pick a JPEG or PNG photo' });
  var r = roomCard.setPicture(uid, req.body);
  if (!r.ok) return res.status(400).json({ error: r.error });
  res.json({ ok: true, etag: r.etag });
});
app.delete('/api/me/link-picture', requireAuth, function(req, res) {
  res.json({ ok: roomCard.clearPicture(String(req.user.id || req.user.userId)) });
});

app.get('/api/rooms/live', function(req, res) {
  // Boosted rooms come first and carry promoted: true so Discover can label them.
  res.json({ ts: Date.now(), rooms: marketing.rankRooms(liveRoomList()) });
});

// ─── Admin role setup (AdminTeamCard) ──────────────────────────────────────
// Site operators see the team; only the owner adds or removes admins.
var staffRoles = require('./lib/staffRoles').create({ db: db, pgQuery: function(sql, params) { return pgDb.query(sql, params); } });
requireAuth.setRoleCheck(staffRoles.effectiveRole);
app.locals.staffRoles = staffRoles; // routes.js PATCH /api/admin/users/:id/role
app.get('/api/admin/team', requireAuth, requireAuth.requireSiteOperator, function(req, res) {
  res.set('Cache-Control', 'no-store');
  staffRoles.list(req.tenantId).then(function(out) { res.json(Object.assign(out, { canEdit: req.user.role === 'owner' })); })
    .catch(function(e) { logger.warn('[admin/team] ' + e.message); res.status(500).json({ error: 'Could not load the team' }); });
});
app.post('/api/admin/team', requireAuth, requireAuth.requireSiteOperator, followRateLimit, function(req, res) {
  if (req.user.role !== 'owner') return res.status(403).json({ error: 'Only the owner can add or remove admins.' });
  var b = req.body || {};
  staffRoles.setRole({ actorId: req.user.id, tenantId: req.tenantId, handle: b.handle, userId: b.userId, role: b.role })
    .then(function(out) { logger.info('[admin] team role', { actor: req.user.id, target: out.id, role: out.role }); res.json(out); })
    .catch(function(e) { if (e.status) return res.status(e.status).json({ error: e.message }); logger.warn('[admin/team POST] ' + e.message); res.status(500).json({ error: 'Could not change the role' }); });
});

// ─── Creator directory (Creators tab): search, room preview card, room link ──
// Everyone who has gone live here at least once. Private rooms are never listed
// with a link or live details. See lib/creatorDirectory.js.
var creatorDirectory = require('./lib/creatorDirectory').create({
  db: db,
  pgQuery: function(sql, params) { return pgDb.query(sql, params); },
  liveList: liveRoomList,
  isPrivate: function(roomId) { return roomPrivateMap.has(roomId); }
});
var directoryRateLimit = rateLimit({ windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, validate: { xForwardedForHeader: false }, message: { error: 'Too many searches — please wait a moment.' } });
function _dirEntry(c) { return Object.assign({}, c, { path: c.roomId ? _roomPath(c.roomId) : null }); }
app.get('/api/directory', directoryRateLimit, function(req, res) {
  creatorDirectory.list(req.query.q, { live: req.query.live === '1', limit: req.query.limit, tenantId: req.tenantId })
    .then(function(out) { res.set('Cache-Control', 'public, max-age=15'); res.json({ creators: out.creators.map(_dirEntry), total: out.total }); })
    .catch(function(e) { logger.warn('[directory] ' + e.message); res.status(500).json({ error: 'Could not load creators' }); });
});
app.get('/api/directory/:id', directoryRateLimit, function(req, res) {
  var id = String(req.params.id || '').slice(0, 64);
  creatorDirectory.get(id, req.tenantId)
    .then(function(c) { if (!c) return res.status(404).json({ error: 'Creator not found' }); res.set('Cache-Control', 'public, max-age=10'); res.json(_dirEntry(c)); })
    .catch(function(e) { logger.warn('[directory/:id] ' + e.message); res.status(500).json({ error: 'Could not load creator' }); });
});

// ─── MCP bridge — POST /api/mcp (see server/lib/mcpBridge.js) ─────────────
// Off unless MCP_BRIDGE_TOKEN is set. Operator credential: reads any room by
// id and drives on-air overlays / pinned chat, same as a host would.
function _mcpRoomHostName(room) {
  var hs = room.hostSocketId && io.sockets.sockets.get(room.hostSocketId);
  return hs ? (hs.data.username || '') : '';
}
function _mcpSum(sql, roomId) {
  try { return (db.prepare(sql).get(roomId) || {}).c || 0; } catch (e) { return 0; }
}
var mcpBridge = require('./lib/mcpBridge').createMcpBridge({
  token: process.env.MCP_BRIDGE_TOKEN || '',
  readOnly: process.env.MCP_BRIDGE_READONLY === '1',
  allowedOrigins: String(process.env.MCP_ALLOWED_ORIGINS || '').split(',').map(function(o) { return o.trim(); }).filter(Boolean),
  rateLimitPerMin: parseInt(process.env.MCP_RATE_LIMIT_PER_MIN, 10) || 120,
  logger: logger,
  deps: {
    now: function() { return Date.now(); },
    listRooms: liveRoomList,
    roomExists: function(roomId) { return rooms.has(roomId); },
    roomStats: function(roomId) {
      var room = rooms.get(roomId);
      if (!room) return null;
      var hereNow = getViewerCount(room);
      var stage = liveCards.summarizeStage(room, publicGuestList(room), Date.now());
      var gifts = _mcpSum('SELECT COALESCE(SUM(creator_cents),0) AS c FROM gifts WHERE room_id = ?', roomId);
      var supers = _mcpSum('SELECT COALESCE(SUM(creator_cents),0) AS c FROM super_chats WHERE room_id = ?', roomId);
      var ppv = _mcpSum("SELECT COALESCE(SUM(creator_cents),0) AS c FROM ppv_unlocks WHERE room_id = ? AND status = 'succeeded'", roomId);
      var oneMinAgo = Math.floor(Date.now() / 1000) - 60;
      var chatLastMin = 0;
      try { chatLastMin = (db.prepare('SELECT COUNT(*) AS c FROM chat_history WHERE room_id = ? AND ts > ?').get(roomId, oneMinAgo) || {}).c || 0; } catch (e) {}
      return {
        roomId: roomId,
        isLive: !!room.isLive,
        isPrivate: roomPrivateMap.has(roomId),
        title: room.streamTitle || '',
        category: room.streamCategory || '',
        hostName: _mcpRoomHostName(room),
        liveStartedAt: room.liveStartedAt || null,
        viewers: room.viewers ? room.viewers.size : 0,
        hereNow: hereNow,
        totalVisitors: liveCards.totalVisitors(room, hereNow),
        peakViewers: peakViewers.get(roomId) || 0,
        stageCount: stage.stageCount,
        stage: stage.stage,
        chat: {
          total: _mcpSum('SELECT COUNT(*) AS c FROM chat_history WHERE room_id = ?', roomId),
          lastMinute: chatLastMin
        },
        earningsCents: {
          creatorTotal: gifts + supers + ppv,
          gifts: gifts,
          superChats: supers,
          payPerView: ppv,
          thisSessionGiftsGross: sessionRevenue.get(roomId) || 0
        },
        overlay: overlays.get(roomId) || null,
        pinnedMessage: pinnedMessages.get(roomId) || null
      };
    },
    recentChat: function(roomId, limit, sinceMs) {
      var rows = db.prepare(
        'SELECT id, username, message, translated, lang, ts FROM chat_history WHERE room_id = ? AND ts > ? ORDER BY ts DESC LIMIT ?'
      ).all(roomId, Math.floor((sinceMs || 0) / 1000), limit);
      return rows.reverse().map(function(r) {
        var m = { id: r.id, username: r.username, message: r.message, ts: r.ts * 1000 };
        if (r.translated && r.translated !== r.message) { m.translated = r.translated; m.lang = r.lang; }
        return m;
      });
    },
    externalEvents: function(roomId, limit) {
      return pgDb.query(
        'SELECT id, source_platform, event_type, sender_name, content, amount, currency, is_highlighted, created_at FROM unified_room_events WHERE room_id = $1 ORDER BY created_at DESC LIMIT $2',
        [roomId, limit]
      ).then(function(r) {
        return r.rows.reverse().map(function(e) {
          var m = { id: 'chatter:' + e.id, source: e.source_platform || 'chatter', type: e.event_type, username: e.sender_name, message: e.content, ts: new Date(e.created_at).getTime() };
          if (Number(e.amount) > 0) { m.amount = Number(e.amount); m.currency = e.currency; }
          if (e.is_highlighted) m.highlighted = true;
          return m;
        });
      });
    },
    applyOverlay: function(roomId, patch) {
      var next = require('./lib/mcpBridge').mergeOverlay(overlays.get(roomId), patch);
      var str = JSON.stringify(next);
      if (str.length > 4096) throw new Error('overlay too large');
      overlays.set(roomId, next);
      io.to(roomId).emit('overlay-update', { overlay: next });
      return next;
    },
    pinMessage: function(roomId, messageId) {
      var publish = function(p) {
        if (!p) return null;
        pinnedMessages.set(roomId, p);
        io.to(roomId).emit('chat-pinned', p);
        overlayFeed.publish(roomId, 'pin', p);
        return p;
      };
      if (messageId.indexOf('chatter:') === 0) {
        var extId = messageId.slice(8);
        if (!/^[0-9A-Za-z-]{1,64}$/.test(extId)) return null;
        return pgDb.query('SELECT id, sender_name, content, created_at FROM unified_room_events WHERE room_id = $1 AND id::text = $2', [roomId, extId])
          .then(function(r) {
            var e = r.rows[0];
            return publish(e ? { id: messageId, username: String(e.sender_name || '').slice(0, 80), message: String(e.content || '').slice(0, 300), ts: Math.floor(new Date(e.created_at).getTime() / 1000) } : null);
          });
      }
      var row = db.prepare('SELECT id, username, message, ts FROM chat_history WHERE id = ? AND room_id = ?').get(messageId, roomId);
      return publish(row ? { id: row.id, username: String(row.username).slice(0, 80), message: String(row.message).slice(0, 300), ts: row.ts } : null);
    },
    unpinMessage: function(roomId) {
      pinnedMessages.delete(roomId);
      io.to(roomId).emit('chat-unpinned', {});
      overlayFeed.publish(roomId, 'unpin', {});
    }
  }
});
app.all('/api/mcp', mcpBridge.handler);
// Any signed-in user can see whether the bridge is on and its per-tool call
// stats (no secrets: the token itself is never returned).
// ─── Per-guest (ISO) recording (see server/lib/isoRecorder.js) ──────────────
db.exec(`CREATE TABLE IF NOT EXISTS iso_recordings (
  key         TEXT PRIMARY KEY,
  room_id     TEXT NOT NULL,
  session_id  TEXT NOT NULL,
  guest_id    TEXT NOT NULL,
  guest_name  TEXT,
  take        INTEGER NOT NULL,
  seq         INTEGER NOT NULL,
  bytes       INTEGER,
  storage     TEXT,
  status      TEXT NOT NULL,
  created_at  INTEGER NOT NULL
)`);
db.prepare('CREATE INDEX IF NOT EXISTS idx_iso_rec_room ON iso_recordings(room_id, session_id)').run();
// ✏️ The host's name for a recording ("Episode 12 with Gus").
db.exec('CREATE TABLE IF NOT EXISTS iso_session_titles (room_id TEXT NOT NULL, session_id TEXT NOT NULL, title TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (room_id, session_id))');
var _recNames = require('./lib/recordingNames');
function _isoTitle(roomId, sessionId) {
  var r = db.prepare('SELECT title FROM iso_session_titles WHERE room_id = ? AND session_id = ?').get(roomId, sessionId);
  return r ? r.title : '';
}
var ISO_DIR = process.env.ISO_RECORDINGS_DIR || path.join(path.dirname(DB_PATH), 'iso-recordings');
var _isoStore = require('./lib/isoStorage').create({
  // ISO_STORAGE=local keeps chunks on this server instead of Supabase Storage.
  mode: process.env.ISO_STORAGE,
  url: process.env.SUPABASE_URL,
  key: process.env.SUPABASE_SERVICE_ROLE_KEY,
  bucket: process.env.ISO_RECORDINGS_BUCKET || 'recordings',
  keepLocal: process.env.ISO_KEEP_LOCAL === '1'
});
var iso = require('./lib/isoRecorder').create({
  mediasoup: mediasoup,
  rtp: bridge.rtp,
  dir: ISO_DIR,
  segmentSeconds: parseInt(process.env.ISO_SEGMENT_SECONDS, 10) || 300,
  logger: logger,
  // Supabase Storage (private bucket) when configured; otherwise chunks stay on disk.
  upload: function(localPath, key) {
    return _isoStore ? _isoStore.upload(localPath, key) : Promise.resolve({ storage: 'local' });
  },
  onChunk: function(c) {
    try {
      db.prepare('INSERT INTO iso_recordings (key, room_id, session_id, guest_id, guest_name, take, seq, bytes, storage, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ' +
        'ON CONFLICT(key) DO UPDATE SET bytes = excluded.bytes, storage = excluded.storage, status = excluded.status, guest_name = COALESCE(excluded.guest_name, iso_recordings.guest_name)')
        .run(c.key, c.roomId, c.sessionId, c.guestId, c.name, c.take, c.seq, c.bytes || 0, c.storage || 'local', c.status, Math.floor(Date.now() / 1000));
    } catch (e) { logger.warn('[iso] chunk row failed: ' + e.message); }
  }
});
// Chunks a crash or restart left on disk: upload them now.
setTimeout(function() {
  var n = iso.sweep();
  if (n) logger.info('[iso] uploading ' + n + ' chunk(s) left from a previous run');
}, 10000).unref();
// Start recording everyone on air (backstage guests are not recorded).
function _isoRecordOnAir(roomId, room) {
  var seen = {};
  room.guests.forEach(function(g) {
    if (seen[g.guestId] || g.producer || backstage.isBackstage(room, g.guestId)) return;
    seen[g.guestId] = 1;
    iso.ensureGuest(roomId, g.guestId, g.username);
  });
  if (room.whipFeeds) room.whipFeeds.forEach(function(f) { iso.ensureGuest(roomId, f.feedId, f.label); });
}
function _isoToken(key, exp) {
  return crypto.createHmac('sha256', String(process.env.JWT_SECRET || '')).update('iso:' + key + ':' + exp).digest('hex');
}

// ─── WHIP ingest / WHEP playback (see server/lib/whip.js, docs/WHIP_WHEP.md) ──
function _whipHostOf(roomId) {
  var live = rooms.get(roomId);
  if (live && live.hostUserId) return live.hostUserId;
  // An OBS/RTMP host has no whip room: fall back to whoever started recording.
  try { var row = db.prepare('SELECT host_id FROM rooms WHERE room_id = ?').get(roomId); return (row && row.host_id) || iso.owner(roomId); } catch (e) { return iso.owner(roomId); }
}
function _whipKeyOwner(key) {
  if (!/^[a-f0-9]{40}$/.test(String(key || ''))) return null;
  var row = db.prepare('SELECT user_id FROM ingest_credentials WHERE stream_key = ?').get(key);
  return row ? row.user_id : null;
}
var whip = require('./lib/whip').create({
  onPublish: function() { launchChecklist.note('obs-in'); }, // launch checklist: OBS connected over WHIP
  mediasoup: mediasoup,
  logger: logger,
  limits: {
    whipPerRoom: parseInt(process.env.WHIP_MAX_PER_ROOM, 10) || 4,
    whepPerRoom: parseInt(process.env.WHEP_MAX_PER_ROOM, 10) || 100,
    whepTotal: parseInt(process.env.WHEP_MAX_TOTAL, 10) || 500
  },
  authorizePublish: function(roomId, key) {
    var userId = _whipKeyOwner(key);
    if (!userId) return { ok: false, status: 401, error: 'unknown ingest key' };
    var hostId = _whipHostOf(roomId);
    if (!hostId) return { ok: false, status: 404, error: 'no such room: create it in SeeWhy first' };
    if (hostId !== userId) return { ok: false, status: 403, error: 'only the room host can publish' };
    if (_broadcastBlock(userId)) return { ok: false, status: 403, error: 'hosts must be 21 or older (date of birth or ID check needed)' };
    var name = '';
    try { var pr = db.prepare('SELECT display_name, username FROM user_profiles WHERE user_id = ?').get(userId); name = pr ? (pr.display_name || pr.username || '') : ''; } catch (e) {}
    return { ok: true, userId: userId, label: (String(name).slice(0, 40) || 'Host') + ' · OBS' };
  },
  authorizeWatch: function(roomId, key) {
    if (!rooms.has(roomId)) return { ok: false, status: 404, error: 'room is not live' };
    if (!_isRoomGated(roomId)) return { ok: true };
    // Gated rooms: a signed embed (audience) token, or the host's own ingest
    // key (e.g. a confidence monitor).
    if (key && _embedTokenOk(roomId, key)) return { ok: true };
    if (key && _whipKeyOwner(key) === _whipHostOf(roomId)) return { ok: true };
    return { ok: false, status: 403, error: 'this room is private, paid or subscribers-only: watch it in the SeeWhy app' };
  },
  pickPlaybackProducers: function(roomId) {
    var room = rooms.get(roomId);
    if (!room) return null;
    return pickBridgeProducers(roomId, room.hostGuestId || room.hostUserId || room.whipHostId);
  },
  onPublishStart: function(roomId, feed) {
    var room = getRoom(roomId);
    if (!room.whipFeeds) room.whipFeeds = new Map();
    room.whipFeeds.set(feed.feedId, feed);
    room.whipHostId = feed.userId;
    feed.producers.forEach(function(p) {
      emitAboutGuest(roomId, rooms.get(roomId), feed.feedId, 'new-producer', { producerId: p.producerId, guestId: feed.feedId, kind: p.kind, appData: { source: 'whip' } });
    });
    emitRoster(roomId, room);
    if (room.isLive) refreshBridge(roomId);
    if (iso.isActive(roomId)) iso.ensureGuest(roomId, feed.feedId, feed.label);
  },
  onPublishEnd: function(roomId, feed) {
    var room = rooms.get(roomId);
    feed.producers.forEach(function(p) { io.to(roomId).emit('producer-closed', { producerId: p.producerId }); });
    if (!room) return;
    if (room.whipFeeds) room.whipFeeds.delete(feed.feedId);
    emitRoster(roomId, room);
    if (room.isLive) refreshBridge(roomId);
    _dropRoomIfEmpty(roomId, room);
  }
});
app.use('/api', whip.router); var _ingest = require('./lib/ingestStatus'); app.use('/api', _ingest.observe()); app.use('/api', _ingest.create({ logger: logger, requireAuth: requireAuth }).router);
// Host's WHIP/WHEP setup: endpoint URLs for the rooms they host, plus counts.
// Host: recording status and the room's chunks (with short-lived download links).
app.get('/api/recordings/iso/:roomId', requireAuth, function(req, res) {
  var roomId = String(req.params.roomId || '');
  var userId = req.user.userId || req.user.id;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(roomId) || _whipHostOf(roomId) !== userId) return res.status(403).json({ error: 'forbidden' });
  var rows = db.prepare('SELECT key, session_id, guest_id, guest_name, take, seq, bytes, storage, status, created_at FROM iso_recordings WHERE room_id = ? ORDER BY created_at DESC, key ASC LIMIT 500').all(roomId);
  var exp = Math.floor(Date.now() / 1000) + 3600;
  var titles = {};
  db.prepare('SELECT session_id, title FROM iso_session_titles WHERE room_id = ?').all(roomId).forEach(function(t) { titles[t.session_id] = t.title; });
  res.json({
    status: iso.status(roomId),
    storage: _isoStore ? 'supabase' : 'local',
    titles: titles,
    // One sound file per person per take (🎧): joined and cleaned on download.
    takes: (function() {
      var seen = {}, out = [];
      rows.forEach(function(r) {
        var k = r.session_id + '/' + r.guest_id + '/take' + r.take;
        if (seen[k] || r.status === 'pending') return;
        seen[k] = 1;
        var tk = roomId + '/' + k;
        out.push({ sessionId: r.session_id, guestId: r.guest_id, take: r.take,
          audioUrl: '/api/recordings/iso-audio?k=' + encodeURIComponent(tk) + '&e=' + exp + '&t=' + _isoToken('audio:' + tk, exp) });
      });
      return out;
    })(),
    files: rows.map(function(r) {
      return {
        sessionId: r.session_id, guestId: r.guest_id, name: r.guest_name || r.guest_id, take: r.take, seq: r.seq,
        bytes: r.bytes, storage: r.storage, status: r.status, createdAt: r.created_at,
        url: r.status === 'pending' ? null : '/api/recordings/iso-file?k=' + encodeURIComponent(r.key) + '&e=' + exp + '&t=' + _isoToken(r.key, exp)
      };
    })
  });
});
// ✏️ Name (or un-name, with '') one recording. Host only.
app.post('/api/recordings/iso/:roomId/title', requireAuth, express.json({ limit: '4kb' }), function(req, res) {
  var roomId = String(req.params.roomId || '');
  var userId = req.user.userId || req.user.id;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(roomId) || _whipHostOf(roomId) !== userId) return res.status(403).json({ error: 'forbidden' });
  var sessionId = String((req.body && req.body.sessionId) || '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(sessionId)) return res.status(400).json({ error: 'bad session' });
  if (!db.prepare('SELECT 1 FROM iso_recordings WHERE room_id = ? AND session_id = ? LIMIT 1').get(roomId, sessionId)) return res.status(404).json({ error: 'No such recording' });
  var title = _recNames.cleanTitle(req.body && req.body.title);
  if (title) db.prepare('INSERT INTO iso_session_titles (room_id, session_id, title, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(room_id, session_id) DO UPDATE SET title = excluded.title, updated_at = excluded.updated_at').run(roomId, sessionId, title, Date.now());
  else db.prepare('DELETE FROM iso_session_titles WHERE room_id = ? AND session_id = ?').run(roomId, sessionId);
  res.json({ ok: true, title: title });
});
// Download one chunk. The link itself is the credential (HMAC, 1 hour), so
// it works in a plain <a href>.
app.get('/api/recordings/iso-file', function(req, res) {
  var key = String(req.query.k || ''), exp = parseInt(req.query.e, 10), tok = String(req.query.t || '');
  var parts = key.split('/');
  if (parts.length !== 4 || !parts.slice(0, 3).every(function(p) { return /^[A-Za-z0-9_-]{1,64}$/.test(p); }) || !require('./lib/isoRecorder').CHUNK_RE.test(parts[3])) return res.status(400).end();
  if (!exp || exp < Date.now() / 1000) return res.status(410).json({ error: 'link expired' });
  var want = _isoToken(key, exp);
  if (tok.length !== want.length || !crypto.timingSafeEqual(Buffer.from(tok), Buffer.from(want))) return res.status(403).end();
  var row = db.prepare('SELECT storage, status, guest_name FROM iso_recordings WHERE key = ?').get(key);
  if (!row) return res.status(404).end();
  var dlName = _recNames.fileBase(_isoTitle(parts[0], parts[1]), row.guest_name, parts[2]) + '-' + parts[3];
  if (row.storage === 'supabase' && _isoStore) {
    return _isoStore.signedUrl(key, dlName, 600)
      .then(function(u) { res.redirect(302, u); })
      .catch(function() { res.status(502).json({ error: 'storage' }); });
  }
  var local = path.join(ISO_DIR, parts[0], parts[1], parts[2], parts[3]);
  if (!fs.existsSync(local)) return res.status(404).end();
  res.download(local, dlName);
});

// 🎧 One person's sound for one take, as a single .ogg from 0:00. The link
// is the credential (HMAC over "audio:<room>/<session>/<guest>/take<N>", 1 hour).
app.get('/api/recordings/iso-audio', function(req, res) {
  var key = String(req.query.k || ''), exp = parseInt(req.query.e, 10), tok = String(req.query.t || '');
  var parts = key.split('/');
  if (parts.length !== 4 || !parts.slice(0, 3).every(function(p) { return /^[A-Za-z0-9_-]{1,64}$/.test(p); }) || !/^take[1-9][0-9]{0,3}$/.test(parts[3])) return res.status(400).end();
  if (!exp || exp < Date.now() / 1000) return res.status(410).json({ error: 'link expired' });
  var want = _isoToken('audio:' + key, exp);
  if (tok.length !== want.length || !crypto.timingSafeEqual(Buffer.from(tok), Buffer.from(want))) return res.status(403).end();
  var take = parseInt(parts[3].slice(4), 10);
  var rows = db.prepare("SELECT key, storage, guest_name FROM iso_recordings WHERE room_id = ? AND session_id = ? AND guest_id = ? AND take = ? AND status != 'pending' ORDER BY seq ASC").all(parts[0], parts[1], parts[2], take);
  if (!rows.length) return res.status(404).json({ error: 'No recording' });
  var _t = _isoTitle(parts[0], parts[1]);
  var name = _t ? _recNames.fileBase(_t, rows[0].guest_name || parts[2], '') + (take > 1 ? '-take-' + take : '')
    : (rows[0].guest_name || parts[2]) + ' ' + parts[1] + (take > 1 ? ' take ' + take : '');
  Promise.all(rows.map(function(r) {
    var kp = r.key.split('/');
    if (r.storage === 'supabase' && _isoStore) return _isoStore.signedUrl(r.key, kp[2] + '-' + kp[3], 900);
    var local = path.join(ISO_DIR, kp[0], kp[1], kp[2], kp[3]);
    return fs.existsSync(local) ? local : null;
  })).then(function(inputs) {
    inputs = inputs.filter(Boolean);
    var isoA = require('./lib/isoAudio');
    var job = isoA.stream(inputs, {
      start: function() {
        res.set('Content-Type', 'audio/ogg');
        res.set('Content-Disposition', 'attachment; filename="' + isoA.audioName(name) + '"');
      },
      data: function(d) { res.write(d); },
      end: function(err) {
        if (!err) return res.end();
        if (res.headersSent) return res.end();
        res.status(err.code === 'busy' ? 503 : err.code === 'none' ? 404 : err.code === 'too-many' ? 413 : 500)
          .json({ error: err.code === 'none' ? 'This recording has no sound' : err.code === 'busy' ? 'Busy, try again in a moment' : 'Could not make the sound file' });
        if (err.code !== 'none' && err.code !== 'busy') logger.warn('[iso] sound file failed', { key: key, code: err.code });
      }
    });
    void job;
  }).catch(function() { res.status(502).json({ error: 'storage' }); });
});

app.get('/api/whip/info/:roomId', requireAuth, function(req, res) {
  var roomId = String(req.params.roomId || '');
  var userId = req.user.userId || req.user.id;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(roomId) || _whipHostOf(roomId) !== userId) return res.status(403).json({ error: 'forbidden' });
  var st = whip.stats().rooms[roomId] || { whip: 0, whep: 0 };
  res.json({ whipPath: '/api/whip/' + roomId, whepPath: '/api/whep/' + roomId, keyFrom: '/api/ingest-credentials', publishing: st.whip, watching: st.whep });
});

app.get('/api/mcp/bridge-status', requireAuth, function(req, res) {
  var st = mcpBridge.status();
  st.endpointPath = '/api/mcp';
  res.json(st);
});

// ─── /api/active-rooms — for DiscoverTab room listing ─────────────────────
app.get('/api/active-rooms', function(req, res) {
  var rooms_out = [];
  rooms.forEach(function(room, id) {
    if (roomPrivateMap.has(id)) return; // never expose private rooms in discovery
    if (room && room.hostSocketId) {
      rooms_out.push({
        id:          id,
        title:       room.streamTitle || 'Live Stream',
        hostName:    room.hostSocketId && io.sockets.sockets.get(room.hostSocketId)
                       ? (io.sockets.sockets.get(room.hostSocketId).data.username || 'Host')
                       : 'Host',
        viewerCount: room.viewers ? room.viewers.size : 0,
        isLive:      true,
        category:    room.streamCategory || 'GENERAL',
      });
    }
  });
  res.json({ rooms: rooms_out });
});

// ─── Embeddable player (see docs/EMBED.md) ────────────────────────────────
// Outsiders watch in an <iframe src="/embed/<roomId>?t=<token>">. Public rooms
// need no token; private, paid and subscribers-only rooms need a signed
// audience token the host mints here. The same token unlocks WHEP and HLS.
var audienceToken = require('./lib/audienceToken');
var _embedSecret = process.env.EMBED_TOKEN_SECRET || process.env.JWT_SECRET || '';
var _embedTok = _embedSecret ? audienceToken.create(_embedSecret) : null;
db.exec('CREATE TABLE IF NOT EXISTS embed_revocations (room_id TEXT PRIMARY KEY, not_before INTEGER NOT NULL)');
var ROOM_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
var EMBED_HLS_DIR = process.env.HLS_DIR || '/var/www/html/hls';
// Large audiences (lib/audienceMode.js).
var audienceMode = require('./lib/audienceMode');
function _hlsAgeMs(roomId) {
  try { return Date.now() - fs.statSync(path.join(EMBED_HLS_DIR, 'live', String(roomId), 'index.m3u8')).mtimeMs; } catch (e) { return -1; }
}
function _rtcViewerCount(room, exceptSid) {
  var n = 0;
  if (room && room.viewers) room.viewers.forEach(function(sid) {
    if (sid === exceptSid) return;
    var s = io.sockets.sockets.get(sid);
    if (s && !s.data.watchHls) n++;
  });
  return n;
}
function _audienceWatch(roomId, room, role, socket) {
  socket.data.watchHls = false;
  if (socket.data.audienceFallback) return null; // HLS didn't play for this person: stay direct
  var max = audienceMode.limit(process.env);
  if (!max) return null;
  var w = audienceMode.decide({ role: role, rtcViewers: _rtcViewerCount(room, socket.id), max: max, hlsAgeMs: _hlsAgeMs(roomId),
    gated: _isRoomGated(roomId), cdn: audienceMode.cdnBase(process.env), roomId: roomId });
  if (w) socket.data.watchHls = true;
  return w;
}
// A room that was ever private, paid or subscriber-only keeps its chat out of
// public view after it ends: the public thread and /api/chat/history read
// room_threads.was_private, so set it now, not only at end-broadcast (a room
// can also end by the host dropping off).
function _markRoomGated(roomId) {
  if (rooms.has(roomId)) rooms.get(roomId).everPrivate = true;
  try {
    db.prepare('INSERT INTO room_threads (room_id, ended_at, was_private) VALUES (?, 0, 1) ' +
      'ON CONFLICT(room_id) DO UPDATE SET was_private = 1').run(roomId);
  } catch (e) { logger.error('[room-gated] ' + e.message); }
}
function _isRoomGated(roomId) {
  return roomPrivateMap.has(roomId) || subOnlyRooms.has(roomId) || followersGate.isOn(roomId) ||
    (roomPaywallMap.has(roomId) && (roomPaywallMap.get(roomId) || {}).amountCents > 0);
}
function _embedNotBefore(roomId) {
  var row = db.prepare('SELECT not_before FROM embed_revocations WHERE room_id = ?').get(roomId);
  return row ? row.not_before : 0;
}
// → token payload, or null.
function _embedTokenOk(roomId, token) {
  if (!_embedTok || !audienceToken.looksLikeToken(token)) return null;
  return _embedTok.verify(token, roomId, { notBefore: _embedNotBefore(roomId) });
}
// A signed-in user may watch a gated room's HLS while they are in the room
// (they passed the room's join checks) or when they host it.
function _jwtUserId(req) {
  var m = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization || ''));
  if (!m || !process.env.JWT_SECRET || audienceToken.looksLikeToken(m[1])) return null;
  try {
    var d = jwt.verify(m[1], process.env.JWT_SECRET, { algorithms: ['HS256'] });
    return d.userId || d.sub || d.id || null;
  } catch (e) { return null; }
}
function _userMayWatch(roomId, userId) {
  if (!userId) return false;
  if (_whipHostOf(roomId) === userId) return true;
  var room = rooms.get(roomId);
  var socks = room && room.userSockets && room.userSockets.get(userId);
  return !!(socks && socks.size);
}
function _embedTokenFrom(req) {
  var t = req.get('x-embed-token') || (req.query && req.query.t) || '';
  if (!t) {
    var m = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization || ''));
    if (m && audienceToken.looksLikeToken(m[1])) t = m[1];
  }
  return String(t);
}

// Host: mint a link. Body { roomId, hours?: 1..720, origin?: "https://site" }.
app.post('/api/embed/token', requireAuth, function(req, res) {
  var b = req.body || {};
  var roomId = String(b.roomId || '');
  var userId = req.user.userId || req.user.id;
  if (!ROOM_ID_RE.test(roomId) || _whipHostOf(roomId) !== userId) return res.status(403).json({ error: 'forbidden' });
  if (!_embedTok) return res.status(503).json({ error: 'embed tokens are not configured (EMBED_TOKEN_SECRET)' });
  var hours = Math.min(720, Math.max(1, parseInt(b.hours, 10) || 24));
  var origin = null;
  if (b.origin) {
    origin = audienceToken.normOrigin(b.origin);
    if (!origin) return res.status(400).json({ error: 'origin must look like https://example.com' });
  }
  // A token minted in the same second as a revoke must still work.
  var now = Math.max(Date.now(), _embedNotBefore(roomId) * 1000);
  var out = _embedTok.sign(roomId, { ttlSeconds: hours * 3600, origin: origin, now: now });
  var base = req.protocol + '://' + req.get('host');
  res.json({
    token: out.token,
    expiresAt: out.payload.exp * 1000,
    origin: origin,
    embedPath: '/embed/' + roomId + '?t=' + out.token,
    embedUrl: base + '/embed/' + roomId + '?t=' + out.token
  });
});
// Host: revoke every link minted for the room so far.
app.post('/api/embed/revoke', requireAuth, function(req, res) {
  var roomId = String((req.body || {}).roomId || '');
  var userId = req.user.userId || req.user.id;
  if (!ROOM_ID_RE.test(roomId) || _whipHostOf(roomId) !== userId) return res.status(403).json({ error: 'forbidden' });
  var nb = Math.floor(Date.now() / 1000) + 1;
  db.prepare('INSERT INTO embed_revocations (room_id, not_before) VALUES (?, ?) ON CONFLICT(room_id) DO UPDATE SET not_before = excluded.not_before').run(roomId, nb);
  res.json({ ok: true, revokedBefore: nb * 1000 });
});
// Player: what to play. A gated room without a valid token says only that.
app.get('/api/embed/info/:roomId', function(req, res) {
  var roomId = String(req.params.roomId || '');
  if (!ROOM_ID_RE.test(roomId)) return res.status(400).json({ error: 'bad room id' });
  res.set('Cache-Control', 'no-store');
  var tok = _embedTokenFrom(req);
  var p = tok ? _embedTokenOk(roomId, tok) : null;
  if (tok && !p) return res.status(403).json({ ok: false, reason: 'token', message: 'This link has expired or was revoked.' });
  if (_isRoomGated(roomId) && !p && !_userMayWatch(roomId, _jwtUserId(req))) {
    return res.status(403).json({ ok: false, reason: 'gated', message: 'This stream is private, paid or for subscribers. Ask the host for a watch link.' });
  }
  var room = rooms.get(roomId);
  var live = !!(room && (room.isLive || (room.whipFeeds && room.whipFeeds.size)));
  // RTMP-only streams (OBS → MediaMTX) have no socket room: a fresh playlist means live.
  var hlsFresh = false;
  try { hlsFresh = Date.now() - fs.statSync(path.join(EMBED_HLS_DIR, 'live', roomId, 'index.m3u8')).mtimeMs < 15000; } catch (e) {}
  res.json({
    ok: true,
    live: live || hlsFresh,
    title: live ? String(room.streamTitle || 'Live').slice(0, 120) : null,
    whepReady: live,
    hls: '/hls/live/' + roomId + '/index.m3u8',
    whep: '/api/whep/' + roomId,
    origin: p && p.o ? p.o : null,
    expiresAt: p ? p.exp * 1000 : null,
    // Not live: the branded waiting screen (cover, title, countdown).
    waiting: (live || hlsFresh) ? null : embedWaiting.waiting(roomId, _whipHostOf(roomId)),
    // Early arrivals see each other (anonymous: numbers and devices only).
    lobby: (live || hlsFresh) ? null : linkViewers.lobby(roomId, 8)
  });
});
// Read-only chat for the embed player, with the stage / watching split for
// its header and a few anonymous "watching now" dots. Same gate as /info.
var embedChat = require('./lib/embedChat').create({ db: db });
var embedChatLimit = rateLimit({ windowMs: 60 * 1000, max: 40, message: { error: 'Too many requests' } });
app.get('/api/embed/chat/:roomId', embedChatLimit, function(req, res) {
  var roomId = String(req.params.roomId || '');
  if (!ROOM_ID_RE.test(roomId)) return res.status(400).json({ error: 'bad room id' });
  res.set('Cache-Control', 'no-store');
  var tok = _embedTokenFrom(req);
  var p = tok ? _embedTokenOk(roomId, tok) : null;
  if (tok && !p) return res.status(403).json({ ok: false, reason: 'token' });
  if (_isRoomGated(roomId) && !p && !_userMayWatch(roomId, _jwtUserId(req))) return res.status(403).json({ ok: false, reason: 'gated' });
  var room = rooms.get(roomId);
  var stage = room ? publicGuestList(room).length : 0;
  var inRoom = room && room.viewers ? room.viewers.size : 0;
  var lobby = linkViewers.lobby(roomId, 6);
  res.json(Object.assign({ ok: true }, embedChat.view(roomId, req.query.since, {
    stage: stage,
    watching: inRoom + (lobby.count || 0),
    watchers: lobby.viewers
  })));
});
// Waiting screen settings (lib/embedWaiting.js). The cover follows the same
// watch gate as the player; the settings are the host's.
var embedWaiting = require('./lib/embedWaiting').create({ db: db });
app.get('/api/embed/cover/:roomId', function(req, res) {
  var roomId = String(req.params.roomId || '');
  if (!ROOM_ID_RE.test(roomId)) return res.status(400).end();
  var tok = _embedTokenFrom(req);
  var p = tok ? _embedTokenOk(roomId, tok) : null;
  if ((tok && !p) || (_isRoomGated(roomId) && !p && !_userMayWatch(roomId, _jwtUserId(req)))) return res.status(403).end();
  var c = embedWaiting.cover(roomId);
  if (!c) return res.status(404).end();
  res.set('Content-Type', c.mime);
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Cross-Origin-Resource-Policy', 'same-origin');
  res.set('Cache-Control', _isRoomGated(roomId) ? 'private, max-age=300' : 'public, max-age=300');
  res.send(c.buf);
});
function _waitingHost(req, res) {
  var roomId = String(req.params.roomId || '');
  var userId = req.user.userId || req.user.id;
  if (!ROOM_ID_RE.test(roomId) || _whipHostOf(roomId) !== userId) { res.status(403).json({ error: 'forbidden' }); return null; }
  res.set('Cache-Control', 'no-store');
  return roomId;
}
app.get('/api/embed/waiting/:roomId', requireAuth, function(req, res) {
  var roomId = _waitingHost(req, res); if (!roomId) return;
  res.json(embedWaiting.settings(roomId));
});
app.put('/api/embed/waiting/:roomId', requireAuth, function(req, res) {
  var roomId = _waitingHost(req, res); if (!roomId) return;
  var out = embedWaiting.set(roomId, req.body || {});
  if (out.error) return res.status(400).json(out);
  res.json(embedWaiting.settings(roomId));
});
app.put('/api/embed/waiting/:roomId/cover', requireAuth, function(req, res) {
  var roomId = _waitingHost(req, res); if (!roomId) return;
  var out = embedWaiting.setCover(roomId, (req.body || {}).image);
  if (out.error) return res.status(400).json(out);
  res.json(embedWaiting.settings(roomId));
});
app.delete('/api/embed/waiting/:roomId/cover', requireAuth, function(req, res) {
  var roomId = _waitingHost(req, res); if (!roomId) return;
  embedWaiting.clearCover(roomId);
  res.json(embedWaiting.settings(roomId));
});

// Who is watching through the link (lib/linkViewers.js). The player says
// "still here" every 20 s; anonymous, in memory, rooms with a host only.
var linkViewers = require('./lib/linkViewers').create();
app.locals.linkViewers = linkViewers;
app.post('/api/embed/seen/:roomId', function(req, res) {
  var roomId = String(req.params.roomId || '');
  if (!ROOM_ID_RE.test(roomId)) return res.status(400).json({ error: 'bad room id' });
  if (!_whipHostOf(roomId)) return res.status(204).end();
  var tok = _embedTokenFrom(req);
  var p = tok ? _embedTokenOk(roomId, tok) : null;
  if ((tok && !p) || (_isRoomGated(roomId) && !p)) return res.status(403).json({ error: 'forbidden' });
  var b = req.body || {};
  if (b.leave) linkViewers.left(roomId, b.viewer);
  else if (!linkViewers.seen(roomId, b.viewer, { device: b.device, via: b.via })) return res.status(400).json({ error: 'bad viewer' });
  res.status(204).end();
});
// Host: count + the most recent link viewers, for the share row.
app.get('/api/embed/viewers/:roomId', requireAuth, function(req, res) {
  var roomId = String(req.params.roomId || '');
  var userId = req.user.userId || req.user.id;
  if (!ROOM_ID_RE.test(roomId) || _whipHostOf(roomId) !== userId) return res.status(403).json({ error: 'forbidden' });
  res.set('Cache-Control', 'no-store');
  res.json(linkViewers.list(roomId, 12));
});
// nginx auth_request for /hls/ (nginx/nginx.conf). 204 = serve, 403 = refuse.
// X-Original-URI is the viewer's request: /hls/live/<roomId>/..., the legacy
// /hls/<roomId>/... or /hls/<roomId>.m3u8.
app.get('/api/hls/authorize', function(req, res) {
  res.set('Cache-Control', 'no-store');
  var uri = String(req.get('x-original-uri') || '');
  // Canonical paths only: see lib/hlsPath.js.
  var roomId = require('./lib/hlsPath').roomOf(uri);
  if (!roomId) return res.status(403).end();
  // Public room: nginx may let a CDN cache it (nginx.conf $hls_cache_control).
  if (!_isRoomGated(roomId)) { res.set('X-Hls-Cache', 'public'); return res.status(204).end(); }
  var tok = req.get('x-embed-token') || '';
  if (!tok) { var q = /[?&]t=([A-Za-z0-9._-]+)/.exec(uri); if (q) tok = q[1]; }
  if (tok && _embedTokenOk(roomId, tok)) return res.status(204).end();
  if (_userMayWatch(roomId, _jwtUserId(req))) return res.status(204).end();
  return res.status(403).end();
});
app.locals.isRoomGated = _isRoomGated;

// The user hosting a room right now (or who last hosted it), for checkouts
// started from inside a room.
app.locals.liveRoomHost = function(roomId) {
  var id = String(roomId || '');
  var live = rooms.get(id);
  if (live && live.hostUserId) return String(live.hostUserId);
  try { return personalIngest.roomHost(id) || null; } catch (e) { return null; }
};

// A paid creator subscription (Stripe webhook): tell the creator's live room.
var _SUB_TIER_LABEL = { fan: 'FAN', supporter: 'SUPPORTER', ride_or_die: 'RIDE OR DIE' };
function _announceCreatorSubscription(ev) {
  var targets = [];
  if (ev.roomId && rooms.has(ev.roomId) && String(rooms.get(ev.roomId).hostUserId || '') === String(ev.creatorId)) targets.push(ev.roomId);
  else rooms.forEach(function(r, id) { if (String(r.hostUserId || '') === String(ev.creatorId)) targets.push(id); });
  if (!targets.length) return;
  var name = 'A new subscriber';
  try {
    var pr = db.prepare('SELECT display_name, username FROM user_profiles WHERE user_id = ?').get(ev.subscriberId);
    if (pr && (pr.display_name || pr.username)) name = String(pr.display_name || pr.username).slice(0, 40);
  } catch (e) {}
  var label = _SUB_TIER_LABEL[ev.tier] || 'FAN';
  var cents = Math.floor(ev.amountCents) || 0;
  var creatorCents = Math.floor(cents * CREATOR_SPLIT);
  var ts = Math.floor(Date.now() / 1000);
  targets.forEach(function(roomId) {
    _overlayAlert(roomId, { kind: 'sub', username: name, amountCents: cents, detail: label, message: label + ' subscriber', ts: ts });
    io.to(roomId).emit('new-subscription', { username: name, tier: ev.tier, price_cents: cents, creator_cents: creatorCents, platform_cents: cents - creatorCents, ts: ts });
    autoAura(roomId, function(cb, k) { aura.triggerTip(roomId, name, cents, label + ' subscriber — welcome to the family!', cb, k); });
  });
  io.to('user:' + ev.creatorId).emit('notification', { type: 'subscription', message: '⭐ ' + name + ' subscribed at ' + label + '!', ts: ts * 1000 });
}
stripeModule.onCreatorSubscription(_announceCreatorSubscription);
// A new subscriber gets the creator's Discord role straight away.
stripeModule.onCreatorSubscription(function(ev) {
  if (ev && ev.creatorId && discordSync.guildOf(ev.creatorId)) discordSync.syncCreator(ev.creatorId).catch(function() {});
});
app.locals.embedTokenOk = _embedTokenOk;

// The player page (frontend/embed.html → dist/embed.html). It may be framed by
// any site, or only by the site a token is bound to.
var EMBED_HTML = path.join(__dirname, '..', 'frontend', 'dist', 'embed.html');
// ─── 🎵 Release links (lib/releaseLinks.js, lib/releasePage.js) ──────────────
// /l/<slug>: a page between an ad and Spotify/Apple Music/…; each tap is
// counted by where the visitor came from (utm_source / utm_campaign).
var releases = require('./lib/releaseLinks').create({ db: db });
var _releasePage = require('./lib/releasePage');
var _RELEASE_LABELS = {}; require('./lib/releaseLinks').SERVICES.forEach(function(s) { _RELEASE_LABELS[s.id] = s.label; });
var _releaseOrigin = String(process.env.RELEASE_LINK_ORIGIN || _appUrl).replace(/\/+$/, '');
function _releaseSrc(q) { return { source: q.utm_source || q.s || '', campaign: q.utm_campaign || q.c || '' }; }
app.get(['/l/:slug', '/api/l/:slug'], function(req, res) {
  var page = releases.bySlug(req.params.slug);
  res.set('Cache-Control', 'no-store');
  if (!page) return res.status(404).type('text/plain').send('This link doesn\u2019t exist (or was deleted).');
  var src = _releaseSrc(req.query);
  releases.count(page, 'view', '', { ip: req.ip, ua: req.get('user-agent') }, src);
  var nonce = crypto.randomBytes(16).toString('base64');
  res.set('Content-Security-Policy', _releasePage.csp(nonce, !!page.pixelId));
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.type('html').send(_releasePage.render(page, { services: _RELEASE_LABELS, src: src, nonce: nonce, origin: _releaseOrigin, base: req.path.indexOf('/api/') === 0 ? '/api/l/' : '/l/' }));
});
app.get(['/l/:slug/go/:service', '/api/l/:slug/go/:service'], function(req, res) {
  var page = releases.bySlug(req.params.slug);
  res.set('Cache-Control', 'no-store');
  if (!page) return res.status(404).type('text/plain').send('This link doesn\u2019t exist (or was deleted).');
  var service = String(req.params.service || '');
  var src = _releaseSrc(req.query);
  var to = releases.destination(page, service, src);
  if (!to) return res.redirect(302, (req.path.indexOf('/api/') === 0 ? '/api/l/' : '/l/') + encodeURIComponent(page.slug));
  releases.count(page, 'tap', service, { ip: req.ip, ua: req.get('user-agent') }, src);
  res.redirect(302, to);
});
function _releaseUid(req, res) { var u = _jwtUserId(req); if (!u) res.status(401).json({ error: 'Sign in first' }); return u; }
function _releaseOut(p) { return Object.assign({}, p, { url: _releaseOrigin + '/l/' + p.slug }); }
app.get('/api/creator/releases', function(req, res) {
  var uid = _releaseUid(req, res); if (!uid) return;
  res.set('Cache-Control', 'private, no-store');
  res.json({ services: require('./lib/releaseLinks').SERVICES.map(function(s) { return { id: s.id, label: s.label }; }),
    pages: releases.mine(uid).map(function(p) { var st = releases.stats(p, 30); return Object.assign(_releaseOut(p), { views30: st.views, taps30: st.taps }); }) });
});
app.post('/api/creator/releases', function(req, res) {
  var uid = _releaseUid(req, res); if (!uid) return;
  var r = releases.createPage(uid, req.body || {});
  if (!r.ok) return res.status(400).json({ error: r.error, field: r.field });
  res.json({ page: _releaseOut(r.page) });
});
app.put('/api/creator/releases/:id', function(req, res) {
  var uid = _releaseUid(req, res); if (!uid) return;
  var r = releases.updatePage(uid, req.params.id, req.body || {});
  if (!r.ok) return res.status(r.status || 400).json({ error: r.error, field: r.field });
  res.json({ page: _releaseOut(r.page) });
});
app.delete('/api/creator/releases/:id', function(req, res) {
  var uid = _releaseUid(req, res); if (!uid) return;
  if (!releases.deletePage(uid, req.params.id)) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
});
app.get('/api/creator/releases/:id/stats', function(req, res) {
  var uid = _releaseUid(req, res); if (!uid) return;
  var p = releases.byId(req.params.id);
  if (!p || p.creatorId !== String(uid)) return res.status(404).json({ error: 'Not found' });
  res.set('Cache-Control', 'private, no-store');
  res.json(releases.stats(p, req.query.days));
});
app.put('/api/creator/releases/:id/spend', function(req, res) {
  var uid = _releaseUid(req, res); if (!uid) return;
  var b = req.body || {};
  var r = releases.setSpend(uid, req.params.id, b.campaign, b.dollars);
  if (!r.ok) return res.status(r.status || 400).json({ error: r.error });
  var p = releases.byId(req.params.id);
  res.json(releases.stats(p, b.days));
});

// ─── 🤖 Autopilot (lib/autopilot.js, lib/autopilotAi.js): premium ──────────
// The host's "when this happens, do that" rules, run by the server in their rooms.
var _autopilotLib = require('./lib/autopilot');
var autopilotAi = require('./lib/autopilotAi').create({
  llm: require('./llm').getClient(),
  keyFor: function(roomId) { return aiKeys.keyFor(roomId, 'openrouter', 'autopilot'); },
  used: function(loanId, ok, status) { _aiUsed(loanId, ok, status, 'autopilot'); },
  logger: logger,
});
function _autopilotOk(uid) { try { return !app.locals.billing || app.locals.billing.can(uid, 'aiAutopilot'); } catch (e) { return false; } }
function _autopilotSay(roomId, text) {
  var ts = Math.floor(Date.now() / 1000);
  io.to(roomId).emit('chat-message', { id: uuidv4(), username: '🤖 Autopilot', message: text, translated: text, lang: 'EN', hasExternalLinks: false, isSystem: true, isAI: true, ts: ts });
}
var roomSend = require('./lib/roomSend').create({
  liveRooms: function() { return liveRoomList(); },
  emit: function(fromRoom, msg) { io.to(fromRoom).emit('room:send', msg); },
});
var autopilot = _autopilotLib.create({
  db: db, logger: logger,
  // Outside live rooms: the host's scheduled shows ("Before a scheduled show").
  upcoming: function(fromSec, toSec) {
    try { return db.prepare('SELECT id, title, scheduled_at, creator_id FROM schedules WHERE creator_id IS NOT NULL AND scheduled_at BETWEEN ? AND ? LIMIT 500').all(fromSec, toSec)
      .map(function(r) { return { id: r.id, title: r.title, at: r.scheduled_at, creatorId: r.creator_id }; }); } catch (e) { return []; }
  },
  hostName: function(uid) { return _profileField(uid, 'username') || ''; },
  // "My replay is up": replays the host has put up for fans (on sale), finished since `sinceMs`.
  newReplays: function(sinceMs) {
    try { return db.prepare("SELECT id, title, host_id FROM replay_recordings WHERE status = 'ready' AND active = 1 AND ended_at > ? LIMIT 200").all(sinceMs)
      .map(function(r) { return { id: r.id, title: r.title, creatorId: r.host_id, url: _appUrl + '/replay.html?id=' + encodeURIComponent(r.id) }; }); } catch (e) { return []; }
  },
  canUse: _autopilotOk,
  run: function(roomId, creatorId, a, ctx) {
    if (a.type === 'chat') {
      var t = _autopilotLib.fill(a.text, ctx); _autopilotSay(roomId, t);
      if (!a.langs || !a.langs.length) return { said: t };
      // 🌍 The same message in the host's chosen languages (the AI translates; the original is already posted).
      return autopilotAi.translate(roomId, t, a.langs).then(function(tr) {
        var got = a.langs.filter(function(l) { return tr[l]; });
        got.forEach(function(l) { _autopilotSay(roomId, '[' + l.toUpperCase() + '] ' + tr[l]); });
        return { said: t + (got.length ? ' (+ ' + got.join(', ').toUpperCase() + ')' : '') };
      }, function(e) { return { said: t + ' (translations didn\u2019t work: ' + String(e && e.message || e).slice(0, 60) + ')' }; });
    }
    if (a.type === 'open_page') {
      // Like the host's own "show a page": a YouTube link plays together, anything else opens as a page.
      var u; try { u = new URL(a.url); } catch (e) { throw new Error('That link doesn\u2019t work'); }
      if (u.protocol !== 'https:') throw new Error('The page must start with https://');
      var host = u.hostname.replace(/^www\./, '');
      var vid = host === 'youtu.be' ? u.pathname.slice(1) : /(^|\.)youtube\.com$/.test(host) ? (u.searchParams.get('v') || '') : '';
      vid = /^[A-Za-z0-9_-]{11}$/.test(vid) ? vid : null;
      var rm = getRoom(roomId);
      if (!rm.watchParty) rm.watchParty = { playing: false, position: 0, ts: Date.now() };
      rm.watchParty.videoId = vid; rm.watchParty.url = vid ? '' : a.url.slice(0, 500); rm.watchParty.type = vid ? 'youtube' : 'direct'; rm.watchParty.urlDomain = host;
      io.to(roomId).emit('watch-party-url', { videoId: rm.watchParty.videoId, url: rm.watchParty.url, type: rm.watchParty.type, urlDomain: host });
      return { said: 'Opened ' + (a.title || host) + ' for everyone' };
    }
    if (a.type === 'speak') {
      // 🔊 Read aloud by each viewer's own device (browser voice, any language it has); viewers can mute it.
      var say = _autopilotLib.fill(a.text, ctx);
      var lines = [{ lang: a.lang, text: say }];
      var send = function() {
        io.to(roomId).emit('autopilot:speak', { id: uuidv4(), lines: lines });
        lines.forEach(function(l) { _autopilotSay(roomId, '🔊 ' + (lines.length > 1 ? '[' + l.lang.toUpperCase() + '] ' : '') + l.text); });
        return { said: '🔊 ' + say + (lines.length > 1 ? ' (+ ' + lines.slice(1).map(function(l) { return l.lang.toUpperCase(); }).join(', ') + ')' : '') };
      };
      if (!a.langs || !a.langs.length) return send();
      return autopilotAi.translate(roomId, say, a.langs).then(function(tr) {
        a.langs.forEach(function(l) { if (tr[l]) lines.push({ lang: l, text: tr[l] }); });
        return send();
      }, function() { return send(); });
    }
    if (a.type === 'send_to_room') {
      var sent = roomSend.send(roomId, a.to, '🤖 Autopilot');
      if (!sent.ok) throw new Error(sent.error);
      _autopilotSay(roomId, '➡️ Heading over to ' + (sent.hostName ? sent.hostName + '\u2019s show' : 'another live show') + (sent.title ? ': ' + sent.title : '') + '. You can stay if you like.');
      return { said: 'Sent everyone to ' + (sent.hostName || sent.to) };
    }
    if (a.type === 'shuffle_tables') {
      var mix = _loungeShuffle(roomId);
      if (!mix.ok) throw new Error(mix.error || 'No lounge tables to mix');
      return { said: 'Mixed the lounge tables (' + mix.moves.length + ' moved)' };
    }
    if (a.type === 'whisper') {
      // Only that person's own devices in this room get it; it's never posted to chat.
      var sids = io.sockets.adapter.rooms.get(roomId), sent = 0;
      var msg = { id: uuidv4(), from: ctx.host || 'Host', text: _autopilotLib.fill(a.text, ctx), url: a.url || null, ts: Math.floor(Date.now() / 1000) };
      if (sids) sids.forEach(function(sid) { var so = io.sockets.sockets.get(sid); if (so && String(so.data.userId || '') === String(ctx.toUserId || '')) { so.emit('autopilot:whisper', msg); sent++; } });
      if (!sent) throw new Error('They had already left');
      return { said: '🔒 To ' + (ctx.name || 'a viewer') + ': ' + msg.text };
    }
    if (a.type === 'ai_chat') return autopilotAi.write(roomId, a.prompt, ctx).then(function(t) { _autopilotSay(roomId, t); return { said: '✨ ' + t }; });
    if (a.type === 'spotlight') {
      var link = affiliates.linksFor(creatorId, roomId, false).filter(function(l) { return l.id === a.linkId; })[0];
      var r = liveShop.spotlight(roomId, link, a.keyword);
      if (!r.ok) throw new Error(link ? r.error : 'That product is no longer on sale');
      _shopRecord(roomId, link.id);
      io.to(roomId).emit('shop:update', liveShop.view(roomId));
      return { said: 'Showing ' + link.title };
    }
    if (a.type === 'offer') {
      var o = liveShop.setOffer(roomId, a); if (!o.ok) throw new Error(o.error);
      io.to(roomId).emit('shop:update', liveShop.view(roomId));
      return { said: 'Offer: ' + a.text + (a.code ? ' · ' + a.code : '') };
    }
    if (a.type === 'pin_link') {
      var p = roomLinks.add(roomId, a.title, a.url); if (!p.ok) throw new Error(p.error || 'Couldn’t pin the link');
      io.to(roomId).emit('room-links-update', { links: p.links });
      return { said: 'Pinned ' + (a.title || a.url) };
    }
    if (a.type === 'telegram') {
      if (!telegram.ready()) throw new Error('Telegram isn’t set up on this server');
      var text = _autopilotLib.fill(a.text, ctx);
      return telegram.announce(String(creatorId), { hostName: ctx.host, title: ctx.title, url: ctx.url || (roomId ? _appUrl + '/?room=' + encodeURIComponent(roomId) : _appUrl) }, { force: true, chatsOnly: true, text: text, photo: a.photoId ? telegram.getPhoto(String(creatorId), a.photoId) : null })
        .then(function(res) { if (!res || !res.sent) throw new Error('No Telegram channel or group is connected'); return { said: 'Telegram: ' + text }; });
    }
    throw new Error('Unknown action');
  },
});
setInterval(function() { try { autopilot.tick(); } catch (e) { logger.warn('[autopilot] tick: ' + e.message); } }, 15000).unref();
setInterval(function() { autopilot.platformTick().catch(function(e) { logger.warn('[autopilot] platform: ' + e.message); }); }, 60000).unref();

var _autopilotDraftLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: 12, standardHeaders: true, legacyHeaders: false, validate: { xForwardedForHeader: false },
  keyGenerator: function(req) { return 'ap:' + (_jwtUserId(req) || req.ip); }, message: { error: 'That’s a lot of drafts. Try again in an hour.' } });
function _apUid(req, res) { var u = _jwtUserId(req); if (!u) res.status(401).json({ error: 'Sign in first' }); return u; }
function _apGate(uid, res) { if (_autopilotOk(uid)) return true; res.status(402).json({ error: 'Autopilot is part of the Pro and Studio plans', upgrade: true }); return false; }
// Photos for Autopilot's Telegram posts (lib/telegramBot.js tg_photos). The
// host's own only; sent to Telegram as an upload, never shown to anyone else.
var _apPhotoLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, validate: { xForwardedForHeader: false },
  keyGenerator: function(req) { return 'app:' + (_jwtUserId(req) || req.ip); }, message: { error: 'That’s a lot of photos. Try again in an hour.' } });
app.post('/api/autopilot/photos', _apPhotoLimit, express.raw({ type: ['image/jpeg', 'image/png'], limit: '2.5mb' }), function(req, res) {
  var uid = _apUid(req, res); if (!uid) return;
  if (!_apGate(uid, res)) return;
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'Pick a JPEG or PNG photo' });
  var r = telegram.savePhoto(uid, req.body);
  if (!r.ok) return res.status(400).json({ error: r.error });
  res.json({ id: r.id });
});
app.get('/api/autopilot/photos/:id', function(req, res) {
  var uid = _apUid(req, res); if (!uid) return;
  var p = telegram.getPhoto(uid, req.params.id);
  if (!p) return res.status(404).json({ error: 'Not found' });
  res.set('Cache-Control', 'private, max-age=3600').type(p.mime).send(p.bytes);
});
app.delete('/api/autopilot/photos/:id', function(req, res) {
  var uid = _apUid(req, res); if (!uid) return;
  res.json({ ok: telegram.deletePhoto(uid, req.params.id) });
});
app.get('/api/autopilot', function(req, res) {
  var uid = _apUid(req, res); if (!uid) return;
  res.set('Cache-Control', 'private, no-store');
  res.json({ allowed: _autopilotOk(uid), rules: autopilot.rules(uid), recent: autopilot.recent(uid), maxRules: _autopilotLib.MAX_RULES,
    templates: _autopilotLib.TEMPLATES.map(function(t) { return { id: t.id, label: t.label, rules: t.rules }; }),
    products: affiliates.linksFor(uid, '', false).map(function(l) { return { id: l.id, title: l.title, priceText: l.priceText }; }),
    telegram: telegram.ready() ? telegram.chats(String(uid)).length : 0 });
});
app.post('/api/autopilot/rules', function(req, res) {
  var uid = _apUid(req, res); if (!uid || !_apGate(uid, res)) return;
  var r = autopilot.add(uid, req.body || {});
  if (!r.ok) return res.status(400).json({ error: r.error });
  res.json({ rule: r.rule });
});
app.post('/api/autopilot/templates/:id', function(req, res) {
  var uid = _apUid(req, res); if (!uid || !_apGate(uid, res)) return;
  var t = _autopilotLib.TEMPLATES.filter(function(x) { return x.id === req.params.id; })[0];
  if (!t) return res.status(404).json({ error: 'Not found' });
  var added = [], err = null;
  t.rules.forEach(function(r) { if (err) return; var x = autopilot.add(uid, r); if (x.ok) added.push(x.rule); else err = x.error; });
  if (!added.length) return res.status(400).json({ error: err || 'Nothing added' });
  res.json({ added: added, error: err });
});
app.put('/api/autopilot/rules/:id', function(req, res) {
  var uid = _apUid(req, res); if (!uid) return;
  var b = req.body || {};
  var turningOff = Object.keys(b).length === 1 && 'enabled' in b && !b.enabled; // always allowed, plan or not
  if (!turningOff && !_apGate(uid, res)) return;
  var r = autopilot.update(uid, req.params.id, b);
  if (!r.ok) return res.status(r.status || 400).json({ error: r.error });
  res.json({ rule: r.rule });
});
app.delete('/api/autopilot/rules/:id', function(req, res) {
  var uid = _apUid(req, res); if (!uid) return;
  if (!autopilot.remove(uid, req.params.id)) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
});
app.post('/api/autopilot/draft', _autopilotDraftLimit, function(req, res) {
  var uid = _apUid(req, res); if (!uid || !_apGate(uid, res)) return;
  autopilotAi.draft(req.body && req.body.text).then(function(d) { res.json(d); }, function(e) {
    var code = e && e.code === 'no-key' ? 503 : e && (e.code === 'short' || e.code === 'empty') ? 400 : 502;
    if (code === 502) logger.warn('[autopilot] draft: ' + (e && e.message));
    res.status(code).json({ error: code === 502 ? 'The AI didn’t answer. Try again in a moment.' : e.message });
  });
});

app.get('/embed/:roomId', function(req, res) {
  var roomId = String(req.params.roomId || '');
  if (!ROOM_ID_RE.test(roomId)) return res.status(400).type('text/plain').send('bad room id');
  if (!fs.existsSync(EMBED_HTML)) return res.status(503).type('text/plain').send('player not built');
  var p = req.query.t ? _embedTokenOk(roomId, String(req.query.t)) : null;
  var ancestors = p && p.o ? p.o : '*';
  res.removeHeader('X-Frame-Options');
  res.set('Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
    "media-src 'self' blob:; connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'none'; " +
    'frame-ancestors ' + ancestors);
  res.set('Cross-Origin-Resource-Policy', 'cross-origin');
  res.set('Cache-Control', 'no-cache');
  res.sendFile(EMBED_HTML);
});

// ─── Tip jar (routes/tipJar.js) ──────────────────────────────────────────────
// A tipping page any site may frame: /tipjar/<username>. Its API looks the
// creator's Stripe account up here; the page never sees it.
app.use('/api/tipjar', require('./routes/tipJar').create({
  getStripe: stripeModule.getStripe,
  origin: String(process.env.PUBLIC_APP_URL || process.env.FRONTEND_ORIGIN || 'https://seewhylive.online').replace(/\/+$/, ''),
  logger: logger,
  requireAuth: requireAuth,
  lookupSelf: function(userId, tenantId) {
    if (!userId) return Promise.resolve(null);
    return pgDb.query('SELECT username FROM users WHERE id::text = $1 AND tenant_id = $2 AND deleted_at IS NULL LIMIT 1', [String(userId), tenantId]).then(function(r) {
      var u = r.rows[0];
      if (!u) return null;
      var p = null;
      try { p = db.prepare('SELECT stripe_account_id FROM user_profiles WHERE user_id = ?').get(String(userId)); } catch (e) {}
      return { username: u.username, acct: (p && p.stripe_account_id) || '' };
    });
  },
  lookupCreator: function(username, tenantId) {
    return pgDb.query(
      'SELECT id, username, display_name, avatar_url FROM users WHERE lower(username) = lower($1) AND tenant_id = $2 AND deleted_at IS NULL LIMIT 1',
      [username, tenantId]
    ).then(function(r) {
      var u = r.rows[0];
      if (!u) return null;
      var p = null;
      try { p = db.prepare('SELECT display_name, avatar_emoji, stripe_account_id FROM user_profiles WHERE user_id = ?').get(u.id); } catch (e) {}
      return {
        id: String(u.id),
        name: String((p && p.display_name) || u.display_name || u.username).slice(0, 40),
        avatarUrl: u.avatar_url || null,
        avatarEmoji: (p && p.avatar_emoji) || null,
        acct: (p && p.stripe_account_id) || '',
      };
    });
  },
}));
// ─── Song shop (lib/songShop.js): sell a Remix Studio song as an MP3 ──────────
// Creator discount codes for replays and songs (lib/fanCodes.js).
var fanCodes = require('./lib/fanCodes').create({ db: db });
// Gift cards for one creator's shop (lib/giftCards.js). Sold like any sale: 90/10, paid to the creator at once.
var giftCards = require('./lib/giftCards').create({
  db: db, getStripe: stripeModule.getStripe, secret: process.env.JWT_SECRET,
  origin: String(process.env.PUBLIC_APP_URL || process.env.FRONTEND_ORIGIN || 'https://seewhylive.online').replace(/\/+$/, ''),
  lookupCreator: function(id) { return songShop._lookupCreator(id); },
});
var songShop = require('./lib/songShop').create({
  fanCodes: fanCodes, giftCards: giftCards,
  db: db, remix: showRemix, getStripe: stripeModule.getStripe, logger: logger,
  dataDir: path.join(__dirname, 'data'),
  origin: String(process.env.PUBLIC_APP_URL || process.env.FRONTEND_ORIGIN || 'https://seewhylive.online').replace(/\/+$/, ''),
  lookupCreator: function(hostId) {
    return pgDb.query('SELECT username, display_name FROM users WHERE id::text = $1 AND deleted_at IS NULL LIMIT 1', [String(hostId)]).then(function(r) {
      var u = r.rows[0];
      if (!u) return null;
      var p = null;
      try { p = db.prepare('SELECT display_name, stripe_account_id FROM user_profiles WHERE user_id = ?').get(String(hostId)); } catch (e) {}
      return { name: String((p && p.display_name) || u.display_name || u.username).slice(0, 40), acct: (p && p.stripe_account_id) || '' };
    });
  },
});
songShop._lookupCreator = function(hostId) {
  return pgDb.query('SELECT username, display_name FROM users WHERE id::text = $1 AND deleted_at IS NULL LIMIT 1', [String(hostId)]).then(function(r) {
    var u = r.rows[0];
    if (!u) return null;
    var p = null;
    try { p = db.prepare('SELECT display_name, stripe_account_id FROM user_profiles WHERE user_id = ?').get(String(hostId)); } catch (e) {}
    return { name: String((p && p.display_name) || u.display_name || u.username).slice(0, 40), acct: (p && p.stripe_account_id) || '' };
  });
};
app.use('/api/songs', require('./routes/songShop')(songShop));
// ─── Replay shop (lib/replayShop.js): record a show and sell its replay ─────
// Everyone on air must turn on "Allow selling"; the server enforces it.
var _objectStore = require('./lib/objectStore').create(process.env);
var replayShop = require('./lib/replayShop').create({
  fanCodes: fanCodes, giftCards: giftCards,
  db: db, getStripe: stripeModule.getStripe, logger: logger,
  dataDir: path.join(__dirname, 'data'),
  secret: process.env.JWT_SECRET, // signs the host's own download links
  origin: String(process.env.PUBLIC_APP_URL || process.env.FRONTEND_ORIGIN || 'https://seewhylive.online').replace(/\/+$/, ''),
  inputUrl: function(roomId) { return 'rtmp://127.0.0.1:1935/live/' + roomId; },
  lookupCreator: function(hostId) { return songShop._lookupCreator(hostId); },
  onChange: function(roomId, st) { io.to(roomId).emit('replay-recording', st); },
  // Off unless S3_BUCKET + keys are set (lib/objectStore.js).
  store: _objectStore,
});
// Database backups (lib/dbBackup.js): every BACKUP_INTERVAL_HOURS (6), verified,
// gzipped next to the database and copied to the bucket when there is one.
var dbBackup = require('./lib/dbBackup').create({ db: db, Database: Database, dir: path.join(path.dirname(DB_PATH), 'backups'), store: _objectStore, logger: logger,
  keep: parseInt(process.env.BACKUP_KEEP, 10) || 4 });
if (process.env.BACKUP_INTERVAL_HOURS !== '0' && process.env.NODE_ENV !== 'test') dbBackup.schedule(parseFloat(process.env.BACKUP_INTERVAL_HOURS) || 6);
app.use('/api/replay-sales', require('./routes/replayShop')(replayShop));
app.use('/api/gift-cards', require('./routes/giftCards')(giftCards, { songShop: songShop, replayShop: replayShop }));
stripeModule.onGiftCardSale(function(s) {
  giftCards.claim(s.sessionId).then(function(c) {
    // The buyer's receipt with the gift link. The address is used only here: never stored or logged.
    if (!s.buyerEmail || !/@/.test(s.buyerEmail)) return;
    var m = require('./lib/giftCards').receiptEmail({ cents: c.cents, creatorName: c.creatorName, link: c.link });
    return notifications.sendEmail(s.buyerEmail, m.subject, m.html);
  }).catch(function(e) { logger.warn('[giftCards] card or receipt from webhook: ' + e.message); });
  io.to('user:' + s.creatorId).emit('notification', { type: 'sale', message: '🎁 Someone bought a $' + (s.amountCents / 100).toFixed(2) + ' gift card for your shop', ts: Date.now() });
});
// A creator's own discount codes: make, list, switch off, delete.
app.get('/api/fan-codes', requireAuth, function(req, res) {
  res.set('Cache-Control', 'no-store');
  res.json({ codes: fanCodes.list(String(req.user.userId || req.user.id || '')) });
});
app.post('/api/fan-codes', requireAuth, function(req, res) {
  var b = req.body || {};
  var r = fanCodes.add(String(req.user.userId || req.user.id || ''), { code: b.code, percentOff: b.percentOff, maxUses: b.maxUses, days: b.days });
  if (!r.ok) return res.status(400).json({ error: r.message || r.error });
  res.json(r);
});
app.patch('/api/fan-codes/:id', requireAuth, function(req, res) {
  var r = fanCodes.setActive(String(req.user.userId || req.user.id || ''), req.params.id, !!(req.body && req.body.active));
  if (!r.ok) return res.status(404).json({ error: r.message });
  res.json(r);
});
app.delete('/api/fan-codes/:id', requireAuth, function(req, res) {
  var r = fanCodes.remove(String(req.user.userId || req.user.id || ''), req.params.id);
  if (!r.ok) return res.status(404).json({ error: r.message });
  res.json(r);
});
// My lent channels, from anywhere (not only from inside the room): see them and take any back.
app.get('/api/channel-loans/mine', requireAuth, function(req, res) {
  var uid = String(req.user.userId || req.user.id || '');
  res.set('Cache-Control', 'no-store');
  res.json({ loans: channelLend.mine(uid).map(function(l) { var r = rooms.get(l.roomId); return Object.assign(l, { lenderId: undefined, roomTitle: r ? (r.streamTitle || null) : null, roomLive: !!(r && r.isLive) }); }) });
});
// Where viewers came from (lib/viewerSources.js): one count per visit to a
// room link, by source site, device and broad region. No IP, link or identity
// is stored; the IP is used only for the in-memory rate limit below.
var viewerSources = require('./lib/viewerSources').create({ db: db });
var _visitHits = new Map(); // ip → [ts], memory only
setInterval(function() { _visitHits.clear(); }, 10 * 60 * 1000).unref();
app.post('/api/rooms/:roomId/visit', function(req, res) {
  var ip = String(req.ip || '');
  var t = Date.now();
  var hits = (_visitHits.get(ip) || []).filter(function(x) { return t - x < 60000; });
  if (hits.length >= 20) return res.status(429).json({ ok: false });
  hits.push(t); _visitHits.set(ip, hits);
  var room = rooms.get(String(req.params.roomId));
  if (!room || !room.hostUserId) return res.json({ ok: true, counted: false });
  // The host opening their own room isn't a viewer.
  var uid = null;
  try {
    var h = String(req.headers.authorization || '');
    if (h.indexOf('Bearer ') === 0 && process.env.JWT_SECRET) { var dec = require('jsonwebtoken').verify(h.slice(7), process.env.JWT_SECRET, { algorithms: ['HS256'] }); uid = dec.userId || dec.sub || dec.id; }
  } catch (e) { uid = null; }
  if (uid && String(uid) === String(room.hostUserId)) return res.json({ ok: true, counted: false });
  var b = req.body || {};
  var ok = viewerSources.record(room.hostUserId, String(req.params.roomId), { source: b.source, device: b.device, region: b.region });
  res.json({ ok: true, counted: ok });
});
app.get('/api/me/viewer-sources', requireAuth, function(req, res) {
  var uid = String(req.user.userId || req.user.id || '');
  res.set('Cache-Control', 'no-store');
  res.json(viewerSources.summary(uid, req.query.days));
});
// Payments mode for the in-app banner: 'test' | 'live' | 'off' | 'unknown'.
// Only the mode word, read from the key's prefix; nothing of the key itself.
app.get('/api/payments/mode', function(req, res) {
  var m = require('./lib/setupStatus').stripeMode(process.env.STRIPE_SECRET_KEY);
  res.set('Cache-Control', 'public, max-age=300');
  res.json({ mode: m || 'off' });
});
// Where my lent channels and AI keys were used: which show, when, what for,
// and how it went. Only the lender can read it; no key, prompt or reply is kept.
app.get('/api/loan-activity', requireAuth, function(req, res) {
  var uid = String(req.user.userId || req.user.id || '');
  res.set('Cache-Control', 'no-store');
  var limit = req.query.limit;
  var all = channelLend.activity(uid, limit).map(function(e) { return Object.assign(e, { kind: 'channel' }); })
    .concat(aiKeys.activity(uid, limit).map(function(e) { return Object.assign(e, { kind: 'ai' }); }))
    .sort(function(a, b) { return b.at - a.at; }).slice(0, Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200));
  res.json({ events: all });
});
// My lent AI keys, from anywhere: see them (and how often they were used) and take any back.
// Your own AI keys (Settings → AI keys): sealed in your vault, write-only,
// billed to your own account. Your shows and your AI tools use them first.
app.get('/api/me/ai-keys', requireAuth, function(req, res) {
  var uid = String(req.user.userId || req.user.id || '');
  var saved = aiKeys.saved(uid);
  res.set('Cache-Control', 'no-store');
  res.json({ keys: Object.keys(aiKeys.PROVIDERS).map(function(p) {
    return { id: p, label: aiKeys.PROVIDERS[p].label, saved: saved.indexOf(p) !== -1, serverHas: !!process.env[aiKeys.PROVIDERS[p].env] };
  }) });
});
var _ownKeyAt = new Map();
app.put('/api/me/ai-keys/:provider', requireAuth, express.json({ limit: '4kb' }), function(req, res) {
  var uid = String(req.user.userId || req.user.id || '');
  var t = Date.now();
  if (t - (_ownKeyAt.get(uid) || 0) < 1500) return res.status(429).json({ error: 'One moment, then try again.' });
  _ownKeyAt.set(uid, t);
  if (_ownKeyAt.size > 5000) _ownKeyAt.clear();
  try { aiKeys.seal(uid, String(req.params.provider), req.body && req.body.key); }
  catch (e) { return res.status(e.status || 400).json({ error: e.status ? e.message : 'Couldn’t save that key.' }); }
  logger.info('[aikey] own key saved', { provider: String(req.params.provider) });
  res.json({ ok: true });
});
app.delete('/api/me/ai-keys/:provider', requireAuth, function(req, res) {
  var uid = String(req.user.userId || req.user.id || '');
  var p = String(req.params.provider);
  if (!aiKeys.PROVIDERS[p]) return res.status(404).json({ error: 'Not found.' });
  var ended = aiKeys.forget(uid, p);
  (ended || []).forEach(function(l) { _roomCrew(l.roomId).forEach(function(s) { s.emit('aikey:changed', { roomId: l.roomId }); }); });
  res.json({ ok: true, loansEnded: (ended || []).length });
});
app.get('/api/ai-key-loans/mine', requireAuth, function(req, res) {
  var uid = String(req.user.userId || req.user.id || '');
  res.set('Cache-Control', 'no-store');
  res.json({ loans: aiKeys.mine(uid).map(function(l) { var r = rooms.get(l.roomId); return Object.assign(l, { lenderId: undefined, roomTitle: r ? (r.streamTitle || null) : null, roomLive: !!(r && r.isLive) }); }) });
});
app.delete('/api/ai-key-loans/:id', requireAuth, function(req, res) {
  var uid = String(req.user.userId || req.user.id || '');
  var r = aiKeys.revoke(uid, String(req.params.id));
  if (!r.ok) return res.status(404).json({ error: 'Not found.' });
  _roomCrew(r.loan.roomId).forEach(function(s) { s.emit('aikey:changed', { roomId: r.loan.roomId }); });
  res.json({ ok: true });
});
app.delete('/api/channel-loans/:id', requireAuth, function(req, res) {
  var uid = String(req.user.userId || req.user.id || '');
  var r = channelLend.revoke(uid, String(req.params.id));
  if (!r.ok) return res.status(404).json({ error: 'Not found.' });
  _endLoan(r.loan.roomId, r.loan.id);
  emitLoans(r.loan.roomId);
  res.json({ ok: true });
});
stripeModule.onReplaySale(function(s) {
  try { replayShop.recordSale(s.replayId); } catch (e) { logger.warn('[replayShop] sale count: ' + e.message); }
  try { giftCards.confirm(s.sessionId); } catch (e) { logger.warn('[giftCards] confirm: ' + e.message); }
  io.to('user:' + s.creatorId).emit('notification', { type: 'sale', message: '🎬 Someone bought your replay "' + s.title + '" for $' + (s.amountCents / 100).toFixed(2), ts: Date.now() });
  if (s.buyerEmail && /@/.test(s.buyerEmail)) {
    replayShop.receipt(s.replayId, s.sessionId, s.amountCents).then(function(m) {
      if (m) return notifications.sendEmail(s.buyerEmail, m.subject, m.html);
    }).catch(function(e) { logger.warn('[replayShop] receipt not sent: ' + e.message); });
  }
});
function _replayOnAir(roomId, room) {
  if (typeof replayShop === 'undefined' || !replayShop.state(roomId).active || !room) return;
  var list = [];
  room.guests.forEach(function(g) { if (!g.producer && !backstage.isBackstage(room, g.guestId)) list.push({ userId: g.guestId, name: g.username }); });
  replayShop.onAir(roomId, list);
}
// ─── Creator newsletters (lib/newsletter.js) ─────────────────────────────────
var newsletter = require('./lib/newsletter').create({
  db: db, logger: logger, sendEmail: notifications.sendEmail,
  emailReady: function() { return !!process.env.RESEND_API_KEY; },
  appUrl: String(process.env.PUBLIC_APP_URL || process.env.FRONTEND_ORIGIN || 'https://seewhylive.online').split(',')[0].trim().replace(/\/+$/, ''),
  emailsFor: function(ids) {
    return pgDb.query('SELECT id::text AS id, email FROM users WHERE id::text = ANY($1) AND deleted_at IS NULL AND email IS NOT NULL', [ids]).then(function(r) { return r.rows || []; });
  },
});
app.use('/api/newsletter', require('./routes/newsletter')(newsletter, {
  appUrl: String(process.env.PUBLIC_APP_URL || process.env.FRONTEND_ORIGIN || 'https://seewhylive.online').split(',')[0].trim().replace(/\/+$/, ''),
  hostOfRoom: function(roomId) {
    try { var r = db.prepare('SELECT host_id FROM rooms WHERE room_id = ?').get(roomId); return r ? r.host_id : ''; } catch (e) { return ''; }
  },
  creatorName: function(id) {
    return pgDb.query('SELECT username, display_name FROM users WHERE id::text = $1 LIMIT 1', [String(id)]).then(function(r) {
      var u = r.rows[0]; return u ? String(u.display_name || u.username).slice(0, 40) : 'A creator';
    }, function() { return 'A creator'; });
  },
}));
stripeModule.onSongSale(function(s) {
  try { songShop.recordSale(s.listingId); } catch (e) { logger.warn('[songShop] sale count: ' + e.message); }
  try { giftCards.confirm(s.sessionId); } catch (e) { logger.warn('[giftCards] confirm: ' + e.message); }
  io.to('user:' + s.creatorId).emit('notification', { type: 'sale', message: '🎵 Someone bought "' + s.title + '" for $' + (s.amountCents / 100).toFixed(2), ts: Date.now() });
  // The buyer's receipt with their download link. The address is used only here: never stored or logged.
  if (s.buyerEmail && /@/.test(s.buyerEmail)) {
    songShop.receipt(s.listingId, s.sessionId, s.amountCents).then(function(m) {
      if (m) return notifications.sendEmail(s.buyerEmail, m.subject, m.html);
    }).catch(function(e) { logger.warn('[songShop] receipt not sent: ' + e.message); });
  }
});
var TIPJAR_HTML = path.join(__dirname, '..', 'frontend', 'dist', 'tipjar.html');
app.get('/tipjar/:username', function(req, res) {
  if (!require('./routes/tipJar').USERNAME_RE.test(String(req.params.username || ''))) return res.status(400).type('text/plain').send('bad name');
  if (!fs.existsSync(TIPJAR_HTML)) return res.status(503).type('text/plain').send('tip jar not built');
  res.removeHeader('X-Frame-Options');
  res.set('Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; " +
    "connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors *");
  res.set('Cache-Control', 'no-cache');
  res.sendFile(TIPJAR_HTML);
});
// Paid entry to a room (PPV) is a ticket: the host's ticket.purchased webhook
// fires once, when Stripe confirms it. The buyer is named by their id and
// display name; their email is added only if they ticked "share my email
// with the host" when paying. It is never logged.
stripeModule.onPaidEntry(function(t) {
  pgDb.query('SELECT tenant_id FROM users WHERE id::text = $1 LIMIT 1', [String(t.hostId)]).then(function(hr) {
    var tenantId = hr.rows[0] && hr.rows[0].tenant_id ? String(hr.rows[0].tenant_id) : '';
    // The email only when the buyer ticked "share my email with the host".
    return pgDb.query('SELECT username, display_name' + (t.shareEmail ? ', email' : '') + ' FROM users WHERE id::text = $1 LIMIT 1', [String(t.viewerId || '')]).then(function(br) {
      var b = br.rows[0] || {};
      var live = rooms.get(t.roomId);
      var creatorCents = Math.floor(t.amountCents * 0.90);
      webhooks.dispatch(t.hostId, tenantId, webhooks.EVENTS.TICKET_PURCHASED, require('./lib/ticketEvent').payload({
        roomId: t.roomId, roomTitle: live && live.streamTitle, buyerId: t.viewerId, buyerName: b.display_name || b.username,
        amountCents: t.amountCents, creatorCents: creatorCents, paymentIntentId: t.paymentIntentId,
        buyerEmail: t.shareEmail ? b.email : null,
      }));
    });
  }).catch(function(e) { logger.warn('[ppv] ticket.purchased webhook: ' + e.message); });
});

// A paid tip jar tip: the creator's webhooks (tip.received), a notification,
// and an alert on the overlay of any room they're live in.
stripeModule.onTipJarTip(function(t) {
  var ts = Math.floor(Date.now() / 1000);
  webhooks.tipReceived(t.creatorId, t.tenantId, {
    source: 'tipjar', fromUser: t.senderName, valueCents: t.amountCents,
    creatorCents: t.creatorCents, platformCents: t.platformCents, message: t.message, ts: ts,
  });
  io.to('user:' + t.creatorId).emit('notification', { type: 'tip', message: '💸 ' + t.senderName + ' tipped $' + (t.amountCents / 100).toFixed(2) + ' from your tip jar', ts: ts * 1000 });
  rooms.forEach(function(room, roomId) {
    if (room && String(room.hostUserId || '') === String(t.creatorId)) {
      _overlayAlert(roomId, { kind: 'tip', username: t.senderName, amountCents: t.amountCents, detail: 'Tip jar', message: t.message, ts: ts });
    }
  });
});

// ─── Unified chat + overlay feed (lib/chatBridge.js, lib/overlayFeed.js) ─────
// Twitch / YouTube / relay chat comes into the room's chat tagged with its
// source; OBS browser sources read chat, pins and alerts over SSE with a
// read-only overlay token. Tokens per purpose: 'overlay' (read the feed) and
// 'chatin' (post into the room's chat from a relay). Revocable per purpose.
var chatBridgeLib = require('./lib/chatBridge');
var overlayFeed = require('./lib/overlayFeed').create();
app.set('overlayFeed', overlayFeed);
// Native tips/gifts/subs/follows → the OBS alerts overlay (docs/UNIFIED_CHAT.md).
// Paid live-room items waiting for Stripe (lib/pendingPayments.js). The live
// callback commits with all the room effects; if it's gone (restart, expiry)
// the webhook commits the saved record: the row, stock, earnings and alerts.
var pendingPayments = require('./lib/pendingPayments').create({ db: db });
setInterval(function() { pendingPayments.prune(); }, 6 * 3600 * 1000).unref();
function _payLater(piId, kind, record, commit) {
  pendingPayments.save(piId, kind, record);
  // So a refund or chargeback on this PaymentIntent can find the earning.
  if (record && record.earning && record.earning.sourceId) { try { analytics.linkPayment(piId, record.earning.sourceId); } catch (e) {} }
  stripeModule.registerPaymentCallback(piId, function() { if (pendingPayments.claimLive(piId)) commit(); });
}
var _PAY_TABLES = {
  gifts: ['id', 'room_id', 'from_user', 'emoji', 'name', 'value_cents', 'creator_cents', 'platform_cents', 'ts', 'to_guest_id'],
  super_chats: ['id', 'room_id', 'user_id', 'username', 'message', 'amount_cents', 'creator_cents', 'platform_cents', 'tier_color', 'ts'],
};
function _replayPayment(rec) {
  var cols = _PAY_TABLES[rec.table];
  if (cols && rec.row) {
    try {
      db.prepare('INSERT OR IGNORE INTO ' + rec.table + ' (' + cols.join(', ') + ') VALUES (' + cols.map(function() { return '?'; }).join(', ') + ')')
        .run(cols.map(function(c) { return rec.row[c] === undefined ? null : rec.row[c]; }));
    } catch (e) { logger.error('[payments] replay insert: ' + e.message); }
  }
  if (rec.stockLines) { try { merchCart.takeStock(db, rec.stockLines); } catch (e) { logger.warn('[payments] replay stock: ' + e.message); } }
  if (rec.earning && rec.earning.hostId && rec.earning.type) {
    try { analytics.recordEarning(rec.earning.hostId, rec.earning.roomId, rec.earning.type, rec.earning.cents, rec.earning.note, rec.earning.sourceId); }
    catch (e) { logger.warn('[payments] replay earning: ' + e.message); }
  }
  if (rec.alert && rec.row) { try { _overlayAlert(rec.row.room_id, rec.alert); } catch (e) {} }
  if (rec.notify && rec.earning && rec.earning.hostId) {
    io.to('user:' + rec.earning.hostId).emit('notification', { type: rec.kind, message: rec.notify, ts: Date.now() });
  }
  logger.info('[payments] recorded ' + rec.kind + ' from its saved record (no live callback)');
}
stripeModule.onUnclaimedPayment(function(pi) {
  var rec = pendingPayments.claimSaved(pi.id);
  if (rec) _replayPayment(rec);
});
function _roomHostId(roomId) {
  var r = rooms.get(roomId);
  if (r && r.hostUserId) return r.hostUserId;
  try { var row = db.prepare('SELECT host_id FROM rooms WHERE room_id = ?').get(roomId); return row ? row.host_id : null; } catch (e) { return null; }
}
function _overlayAlert(roomId, a) {
  try { var p = require('./lib/overlayFeed').nativeAlert(a); if (p) overlayFeed.publish(roomId, 'alert', p); } catch (e) {}
}
var _feedToks = _embedSecret ? { overlay: audienceToken.create(_embedSecret, 'overlay'), chatin: audienceToken.create(_embedSecret, 'chatin') } : null;
var OVERLAY_HTML = path.join(__dirname, '..', 'frontend', 'dist', 'overlay.html');
db.exec('CREATE TABLE IF NOT EXISTS feed_revocations (room_id TEXT NOT NULL, purpose TEXT NOT NULL, not_before INTEGER NOT NULL, PRIMARY KEY (room_id, purpose))');
db.exec('CREATE TABLE IF NOT EXISTS chat_bridge_config (room_id TEXT PRIMARY KEY, cfg TEXT NOT NULL, updated_at INTEGER NOT NULL)');
try { db.exec('ALTER TABLE chat_history ADD COLUMN source TEXT'); } catch (_e) { /* already there */ }
try { db.exec('ALTER TABLE chat_history ADD COLUMN reply_to TEXT'); } catch (_e) { /* already there */ }
try { db.exec('ALTER TABLE chat_history ADD COLUMN photo_id TEXT'); } catch (_e) { /* already there */ }

function _feedNotBefore(roomId, purpose) {
  var row = db.prepare('SELECT not_before FROM feed_revocations WHERE room_id = ? AND purpose = ?').get(roomId, purpose);
  return row ? row.not_before : 0;
}
function _feedTokenOk(roomId, purpose, token) {
  if (!_feedToks || !_feedToks[purpose] || !audienceToken.looksLikeToken(token)) return null;
  return _feedToks[purpose].verify(token, roomId, { notBefore: _feedNotBefore(roomId, purpose) });
}
function _bearer(req) {
  var h = String(req.headers.authorization || '');
  if (/^Bearer\s+/i.test(h)) return h.replace(/^Bearer\s+/i, '').trim();
  return req.query && req.query.t ? String(req.query.t) : '';
}
// May this socket's user join roomId as co-host through their workspace role?
// Resolves { userId, roomId, workspaceId } or null. Fails closed after 3s.
function _teamCohost(socket, data) {
  var svc = app.locals.workspaces;
  var roomId = data && data.roomId;
  if (!svc || typeof roomId !== 'string' || !ROOM_ID_RE.test(roomId)) return Promise.resolve(null);
  var uid = null;
  if (socket.data.decoded) uid = socket.data.userId;
  else if (data.token && process.env.JWT_SECRET) {
    try {
      var d = jwt.verify(data.token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
      if (!(d.tenantId && socket.data.tenantId && d.tenantId !== socket.data.tenantId)) uid = d.userId || d.sub || null;
    } catch (_) { uid = null; }
  }
  if (!uid || String(uid).startsWith('anon')) return Promise.resolve(null);
  var row = db.prepare('SELECT host_id, workspace_id FROM rooms WHERE room_id = ?').get(roomId);
  if (!row || !row.workspace_id || row.host_id === uid) return Promise.resolve(null);
  var timer;
  var timeout = new Promise(function(r) { timer = setTimeout(function() { r(false); }, 3000); });
  return Promise.race([svc.hasPermission(uid, row.workspace_id, 'broadcast.control'), timeout]).then(function(ok) {
    clearTimeout(timer);
    return ok ? { userId: String(uid), roomId: roomId, workspaceId: row.workspace_id } : null;
  }, function() { clearTimeout(timer); return null; });
}
// Is this socket's signed-in user a moderator or above in the workspace that
// owns the room it is in? Resolves { workspaceId } or null; fails closed after 3s.
function _teamModerator(socket, roomId) {
  var svc = app.locals.workspaces;
  var uid = socket.data.userId;
  if (!svc || !uid || String(uid).startsWith('anon') || typeof roomId !== 'string' || !ROOM_ID_RE.test(roomId)) return Promise.resolve(null);
  var row = db.prepare('SELECT host_id, workspace_id FROM rooms WHERE room_id = ?').get(roomId);
  if (!row || !row.workspace_id || row.host_id === uid) return Promise.resolve(null);
  var timer;
  var timeout = new Promise(function(r) { timer = setTimeout(function() { r(false); }, 3000); });
  return Promise.race([svc.hasPermission(uid, row.workspace_id, 'chat.moderate'), timeout]).then(function(ok) {
    clearTimeout(timer);
    return ok ? { workspaceId: row.workspace_id } : null;
  }, function() { clearTimeout(timer); return null; });
}
// May this socket moderate chat in the room it is in? Hosts, co-hosts, and
// workspace moderators (marked on join, for that room only).
function _canModChat(socket) {
  var r = socket.data.role;
  if (r === 'host' || r === 'cohost' || r === 'owner' || r === 'admin') return true;
  return !!(socket.data.teamMod && socket.data.roomId && socket.data.teamMod.roomId === socket.data.roomId);
}
// Record a workspace moderator's action in that workspace's activity log.
function _auditTeamMod(socket, action, extra) {
  var t = socket.data.teamMod;
  var r = socket.data.role;
  if (!t || r === 'host' || r === 'cohost' || !app.locals.workspaces || t.roomId !== socket.data.roomId) return;
  app.locals.workspaces.audit(t.workspaceId, socket.data.userId, action, Object.assign({ resource: 'room', resourceId: t.roomId, ip: _clientIp(socket) }, extra || {}));
}
function _isRoomHostReq(req, roomId) {
  var userId = req.user && (req.user.userId || req.user.id);
  return ROOM_ID_RE.test(roomId) && !!userId && _whipHostOf(roomId) === userId;
}
function _emitToRoomHosts(roomId, event, data) {
  io.sockets.sockets.forEach(function(s) {
    if (s.data.roomId === roomId && (s.data.role === 'host' || s.data.role === 'cohost')) s.emit(event, data);
  });
}
// What an overlay sees of a chat message (no user ids, no roles beyond host).
function _overlayMsg(m) {
  var o = { id: m.id, username: m.username, message: m.message, source: m.source || 'seewhy', ts: m.ts };
  if (m.translated && m.translated !== m.message) { o.translated = m.translated; o.lang = m.lang; }
  if (m.kind && m.kind !== 'chat') o.kind = m.kind;
  if (m.amount) { o.amount = m.amount; o.currency = m.currency || null; }
  if (m.color) o.color = m.color;
  if (m.role === 'host' || m.role === 'cohost') o.host = true;
  return o;
}
function _externalAltText(ev) {
  if (ev.type === 'tip') return 'sent ' + ev.amount + (ev.currency ? ' ' + ev.currency : '');
  if (ev.type === 'raid') return 'is raiding with ' + (ev.amount || 0) + ' viewers';
  if (ev.type === 'follow') return 'followed';
  if (ev.type === 'sub') return 'subscribed';
  return '';
}
function _relayExternalChat(roomId, ev) {
  var hostId = _whipHostOf(roomId);
  if (ev.message && hostId && moderation) {
    try { if (moderation.containsBannedWord(hostId, ev.message).blocked) return; } catch (_e) {}
  }
  var msg = {
    id: uuidv4(), username: ev.username, role: 'external', source: ev.source, kind: ev.type,
    message: ev.message || _externalAltText(ev), hasExternalLinks: /https?:\/\//i.test(ev.message || ''),
    ts: Math.floor(Date.now() / 1000)
  };
  if (ev.amount) { msg.amount = ev.amount; msg.currency = ev.currency || null; }
  if (ev.color) msg.color = ev.color;
  if (ev.type !== 'chat') msg.highlighted = true;
  function finish(tr) {
    tr = tr || {};
    msg.translated = tr.translated || msg.message;
    msg.lang = tr.detectedLang || 'UNK';
    try {
      db.prepare('INSERT INTO chat_history (id, room_id, user_id, username, message, translated, lang, ts, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(msg.id, roomId, 'ext:' + ev.source, msg.username, msg.message, msg.translated, msg.lang, msg.ts, ev.source);
    } catch (e) { logger.warn('[chat-bridge] store: ' + e.message); }
    io.to(roomId).emit('chat-message', msg);
    overlayFeed.publish(roomId, 'chat', _overlayMsg(msg));
    if (ev.type !== 'chat') overlayFeed.publish(roomId, 'alert', { id: msg.id, kind: ev.type, source: ev.source, username: msg.username, message: ev.message || '', amount: ev.amount || 0, currency: ev.currency || null, ts: msg.ts });
  }
  if (ev.type !== 'chat' || !msg.message) return finish(null);
  translation.detectAndTranslate(msg.message).then(finish, function() { finish(null); });
}
var chatBridge = chatBridgeLib.create({
  WebSocket: require('ws'),
  fetch: typeof fetch === 'function' ? fetch : null,
  youtubeKey: process.env.YOUTUBE_API_KEY || '',
  ytPollMs: parseInt(process.env.YOUTUBE_CHAT_POLL_MS, 10) || 8000,
  log: function(level, m) { (logger[level] || logger.info)(m); },
  onEvent: _relayExternalChat,
  onStatus: function(roomId, status) { _emitToRoomHosts(roomId, 'chat-bridge-status', status); }
});
function _savedBridgeCfg(roomId) {
  var row = db.prepare('SELECT cfg FROM chat_bridge_config WHERE room_id = ?').get(roomId);
  if (!row) return {};
  try { return JSON.parse(row.cfg) || {}; } catch (e) { return {}; }
}
// The host (re)joined: bring back the bridges they set up before.
function _chatBridgeAutostart(roomId, userId) {
  if (!userId || chatBridge.isRunning(roomId) || _whipHostOf(roomId) !== userId) return;
  var cfg = _savedBridgeCfg(roomId);
  if (cfg.twitch || cfg.youtube) chatBridge.configure(roomId, cfg);
}

// Host: sources + live status.
app.get('/api/chat-bridge/:roomId', requireAuth, function(req, res) {
  var roomId = String(req.params.roomId || '');
  if (!_isRoomHostReq(req, roomId)) return res.status(403).json({ error: 'forbidden' });
  res.json({ cfg: _savedBridgeCfg(roomId), status: chatBridge.status(roomId), youtubeAvailable: !!process.env.YOUTUBE_API_KEY, tokensAvailable: !!_feedToks, overlayClients: overlayFeed.count(roomId) });
});
// Host: set sources. Body { twitch?: 'twitch.tv/name', youtube?: 'https://youtu.be/…' }; empty = off.
app.put('/api/chat-bridge/:roomId', requireAuth, function(req, res) {
  var roomId = String(req.params.roomId || '');
  if (!_isRoomHostReq(req, roomId)) return res.status(403).json({ error: 'forbidden' });
  var b = req.body || {};
  var out = chatBridge.configure(roomId, { twitch: String(b.twitch || '').slice(0, 200), youtube: String(b.youtube || '').slice(0, 300) });
  if (!out.ok) return res.status(400).json({ error: out.error });
  db.prepare('INSERT INTO chat_bridge_config (room_id, cfg, updated_at) VALUES (?, ?, ?) ON CONFLICT(room_id) DO UPDATE SET cfg = excluded.cfg, updated_at = excluded.updated_at')
    .run(roomId, JSON.stringify(out.cfg), Date.now());
  res.json({ cfg: out.cfg, status: out.status });
});
// Relay → room chat. Auth: "Authorization: Bearer <chatin token>" or ?t=.
var chatIngestRateLimit = rateLimit({ windowMs: 60 * 1000, max: 600, standardHeaders: true, legacyHeaders: false });
app.post('/api/chat-bridge/:roomId/ingest', chatIngestRateLimit, function(req, res) {
  var roomId = String(req.params.roomId || '');
  if (!ROOM_ID_RE.test(roomId)) return res.status(400).json({ error: 'bad room id' });
  if (!_feedTokenOk(roomId, 'chatin', _bearer(req))) return res.status(401).json({ error: 'invalid or revoked token' });
  if (!rooms.has(roomId)) return res.status(409).json({ error: 'room is not live' });
  var list = Array.isArray(req.body) ? req.body.slice(0, 20) : [req.body];
  var delivered = 0, rejected = 0;
  list.forEach(function(b) { var r = chatBridge.ingest(roomId, b); if (r.ok && r.delivered) delivered++; else if (!r.ok) rejected++; });
  res.status(rejected && !delivered ? 400 : 200).json({ ok: delivered > 0 || !rejected, delivered: delivered, rejected: rejected });
});
// Host: mint an overlay (read) or chat-in (write) token.
app.post('/api/feed-tokens/:roomId', requireAuth, function(req, res) {
  var roomId = String(req.params.roomId || '');
  if (!_isRoomHostReq(req, roomId)) return res.status(403).json({ error: 'forbidden' });
  var purpose = String((req.body || {}).purpose || '');
  if (purpose !== 'overlay' && purpose !== 'chatin') return res.status(400).json({ error: 'purpose must be overlay or chatin' });
  if (!_feedToks) return res.status(503).json({ error: 'tokens are not configured (EMBED_TOKEN_SECRET)' });
  var hours = Math.min(720, Math.max(1, parseInt((req.body || {}).hours, 10) || 720));
  var now = Math.max(Date.now(), _feedNotBefore(roomId, purpose) * 1000);
  var out = _feedToks[purpose].sign(roomId, { ttlSeconds: hours * 3600, now: now });
  var base = req.protocol + '://' + req.get('host');
  var body = { purpose: purpose, token: out.token, expiresAt: out.payload.exp * 1000 };
  if (purpose === 'overlay') {
    body.overlayUrl = base + '/overlay/' + roomId + '?t=' + out.token;
    body.urls = { chat: body.overlayUrl + '&mode=chat', featured: body.overlayUrl + '&mode=featured', alerts: body.overlayUrl + '&mode=alerts' };
  } else {
    body.ingestUrl = base + '/api/chat-bridge/' + roomId + '/ingest';
  }
  res.json(body);
});
// Host: revoke every token of that purpose (and drop connected overlays).
app.post('/api/feed-tokens/:roomId/revoke', requireAuth, function(req, res) {
  var roomId = String(req.params.roomId || '');
  if (!_isRoomHostReq(req, roomId)) return res.status(403).json({ error: 'forbidden' });
  var purpose = String((req.body || {}).purpose || '');
  if (purpose !== 'overlay' && purpose !== 'chatin') return res.status(400).json({ error: 'purpose must be overlay or chatin' });
  var nb = Math.floor(Date.now() / 1000) + 1;
  db.prepare('INSERT INTO feed_revocations (room_id, purpose, not_before) VALUES (?, ?, ?) ON CONFLICT(room_id, purpose) DO UPDATE SET not_before = excluded.not_before').run(roomId, purpose, nb);
  if (purpose === 'overlay') overlayFeed.closeRoom(roomId);
  res.json({ ok: true, revokedBefore: nb * 1000 });
});
// Host: fire a sample alert at the room's alert overlays (marked test: true).
var _testAlertAt = new Map();
var _TEST_ALERTS = {
  tip:    { amountCents: 500,  message: 'This is a test tip. Looking good!', detail: 'Super Chat' },
  gift:   { amountCents: 199,  message: '🌹 Rose' },
  sub:    { amountCents: 499,  message: 'GOLD subscriber', detail: 'GOLD' },
  follow: {},
  raid:   null
};
app.post('/api/overlay/:roomId/test-alert', requireAuth, function(req, res) {
  var roomId = String(req.params.roomId || '');
  if (!_isRoomHostReq(req, roomId)) return res.status(403).json({ error: 'forbidden' });
  var last = _testAlertAt.get(roomId) || 0;
  if (Date.now() - last < 2000) return res.status(429).json({ error: 'one test alert every 2 seconds' });
  _testAlertAt.set(roomId, Date.now());
  var kind = String((req.body || {}).kind || 'tip');
  if (!Object.prototype.hasOwnProperty.call(_TEST_ALERTS, kind)) return res.status(400).json({ error: 'kind must be tip, gift, sub, follow or raid' });
  var payload;
  if (kind === 'raid') payload = { id: 'test-' + Date.now(), kind: 'raid', source: 'twitch', username: 'Test Raider', message: '', amount: 25, currency: 'VIEWERS', ts: Math.floor(Date.now() / 1000), test: true };
  else payload = require('./lib/overlayFeed').nativeAlert(Object.assign({ kind: kind, username: 'Test Viewer', test: true }, _TEST_ALERTS[kind]));
  var delivered = overlayFeed.publish(roomId, 'alert', payload);
  res.json({ ok: true, overlays: delivered || 0 });
});
// ── Age assurance API ───────────────────────────────────────────────────────
var ageRateLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts' } });
function _ageUserId(req) {
  var id = req.user && (req.user.userId || req.user.id);
  return id && !String(id).startsWith('anon') ? String(id) : null;
}
// What the account may do. The date of birth itself is never sent back.
app.get('/api/age/status', requireAuth, function(req, res) {
  var uid = _ageUserId(req);
  if (!uid) return res.status(401).json({ error: 'sign in required' });
  var st = ages.status(uid);
  res.json({ onFile: st.onFile, canView: st.canView, canBroadcast: st.canBroadcast, verified: st.verified, flaggedMinor: st.flaggedMinor, requireId: st.requireId, viewAge: ageAssurance.VIEW_AGE, broadcastAge: ageAssurance.BROADCAST_AGE });
});
// Set once. Changing it later needs an ID check.
app.post('/api/age/dob', requireAuth, ageRateLimit, function(req, res) {
  var uid = _ageUserId(req);
  if (!uid) return res.status(401).json({ error: 'sign in required' });
  var r = ages.declare(uid, String((req.body || {}).birthDate || ''));
  var st = r.status || ages.status(uid);
  var body = { ok: r.ok, reason: r.reason || null, canView: st.canView, canBroadcast: st.canBroadcast };
  if (r.ok) return res.json(body);
  if (r.reason === 'invalid_date') return res.status(400).json(Object.assign(body, { error: 'Enter your full date of birth' }));
  if (r.reason === 'under_18') return res.status(403).json(Object.assign(body, { error: 'SeeWhy LIVE is for people 18 and older' }));
  return res.status(409).json(Object.assign(body, { error: 'Your date of birth is already on file. To correct it, verify your ID.' }));
});
// Start a Stripe Identity check (document + live selfie).
app.post('/api/age/verify-id', requireAuth, ageRateLimit, function(req, res) {
  var uid = _ageUserId(req);
  if (!uid) return res.status(401).json({ error: 'sign in required' });
  var origin = (process.env.PUBLIC_APP_URL || (req.protocol + '://' + req.get('host'))).replace(/\/+$/, '');
  stripeModule.createAgeVerificationSession(uid, origin + '/?age_check=done').then(function(r) {
    _safetyAudit(uid, 'age_id_check_started', uid, null, r.id);
    res.json({ url: r.url });
  }, function(err) {
    logger.warn('[age] identity session failed: ' + err.message);
    res.status(502).json({ error: 'ID check could not be started' });
  });
});
// Urgent safety reports (possible minor, child exploitation, self-harm) go to
// the admin's alert channel at once (Admin → Server keys → Alerts). Only the
// category and where: no names, details or links to people. At most one a
// minute; later ones say how many more came in.
var _safetyAlertState = { at: 0, held: 0, timer: null };
function _safetyAlertSend(text) {
  var url = String(process.env.ERROR_ALERT_WEBHOOK || '').trim();
  if (!/^https:\/\//.test(url)) return;
  try { Promise.resolve(fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: text, text: text }) })).catch(function() {}); } catch (e) { /* alerts never break reporting */ }
}
function _safetyAlert(label, inRoom) {
  if (!/^https:\/\//.test(String(process.env.ERROR_ALERT_WEBHOOK || '').trim())) return;
  var st = _safetyAlertState;
  var t = Date.now();
  if (t - st.at < 60000) {
    // Held: when the minute is up, one message says how many more came in.
    st.held++;
    if (!st.timer) {
      st.timer = setTimeout(function() {
        var n = st.held;
        st.held = 0; st.timer = null; st.at = Date.now();
        if (n) _safetyAlertSend('🚩 ' + n + ' more urgent report' + (n === 1 ? '' : 's') + ' in the last minute. Open Admin → Reports on SeeWhy LIVE.');
      }, Math.max(1000, 60000 - (t - st.at)));
      if (st.timer.unref) st.timer.unref();
    }
    return;
  }
  st.at = t;
  _safetyAlertSend('🚩 Urgent report: ' + label + (inRoom ? ' (in a live room)' : ' (on a profile)') + '. Open Admin → Reports on SeeWhy LIVE.');
}
// ── Safety API ──────────────────────────────────────────────────────────────
var safetyReportLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many reports' } });
// Report someone outside a room (a profile, a clip, a DM).
app.post('/api/safety/report', requireAuth, safetyReportLimit, function(req, res) {
  var uid = _ageUserId(req);
  if (!uid) return res.status(401).json({ error: 'sign in required' });
  var b = req.body || {};
  var r = safety.report({ reporterKey: uid, roomId: null, targetUserId: b.targetUserId, targetName: b.targetName, category: b.category, details: b.details, messageExcerpt: b.messageExcerpt });
  if (!r.ok) return res.status(r.reason === 'rate_limited' ? 429 : 400).json({ error: r.reason });
  if (r.escalate === 'flag_minor' && ages.flagMinor(String(b.targetUserId), 'reports', 'minor_safety reports').ok) _safetyRemove(null, String(b.targetUserId), 'age_check');
  if (!r.duplicate && r.urgent) _safetyAlert(safetyLib.CATEGORIES[b.category].label, false);
  res.json({ ok: true, duplicate: !!r.duplicate });
});
app.get('/api/safety/categories', function(req, res) {
  res.json(Object.keys(safetyLib.CATEGORIES).map(function(k) { return { id: k, label: safetyLib.CATEGORIES[k].label, urgent: safetyLib.CATEGORIES[k].urgent }; }));
});
// Support inbox (lib/supportInbox.js) and policy acceptance record (lib/legalRecord.js).
var supportInbox = require('./lib/supportInbox').init(db);
var legalRecord = require('./lib/legalRecord').init(db);
// Their public display name (the app sends it; the token only has the id). Never an email.
var _supportName = function(req) { var n = String((req.body && req.body.name) || '').trim(); return /@/.test(n) ? '' : n.slice(0, 40); };
var _supportErr = { sign_in: [401, 'Sign in first'], subject: [400, 'Add a short subject (3+ characters)'], body: [400, 'Tell us a bit more (10+ characters)'],
  too_many_open: [429, 'You have 5 open messages. Wait for a reply or close one first.'], rate_limited: [429, 'That is a lot of messages today. Try again tomorrow.'], not_found: [404, 'Not found'], version: [400, 'Unknown version'] };
var _supportFail = function(res, reason) { var e = _supportErr[reason] || [400, 'Could not do that']; return res.status(e[0]).json({ error: e[1], reason: reason }); };
// A new support message pings the alert webhook (Admin > Server keys > Alerts):
// the topic only, never who wrote or what. At most one ping per 10 minutes;
// the next one says how many more came in.
var _supportAlertState = { at: 0, held: 0 };
function _supportAlert(topicLabel) {
  if (!/^https:\/\//.test(String(process.env.ERROR_ALERT_WEBHOOK || '').trim())) return;
  var text = require('./lib/supportInbox').alertFor(_supportAlertState, topicLabel, Date.now());
  if (text) _safetyAlertSend(text);
}
app.get('/api/support/unread', requireAuth, function(req, res) {
  res.set('Cache-Control', 'no-store');
  res.json({ unread: supportInbox.mine(_ageUserId(req)).filter(function(t) { return t.unread; }).length });
});
app.get('/api/support/topics', function(req, res) {
  var t = require('./lib/supportInbox').TOPICS;
  res.json(Object.keys(t).map(function(k) { return { id: k, label: t[k] }; }));
});
app.post('/api/support/tickets', requireAuth, function(req, res) {
  var r = supportInbox.create({ id: _ageUserId(req), name: _supportName(req) }, req.body || {});
  if (!r.ok) return _supportFail(res, r.reason);
  _supportAlert(r.topicLabel);
  res.json({ ok: true, id: r.id });
});
app.get('/api/support/tickets', requireAuth, function(req, res) {
  res.set('Cache-Control', 'no-store');
  res.json({ tickets: supportInbox.mine(_ageUserId(req)) });
});
app.get('/api/support/tickets/:id', requireAuth, function(req, res) {
  res.set('Cache-Control', 'no-store');
  var t = supportInbox.readMine(_ageUserId(req), req.params.id);
  if (!t) return _supportFail(res, 'not_found');
  res.json(t);
});
app.post('/api/support/tickets/:id/reply', requireAuth, function(req, res) {
  var r = supportInbox.replyAsUser(_ageUserId(req), req.params.id, (req.body || {}).body);
  if (!r.ok) return _supportFail(res, r.reason);
  res.json({ ok: true });
});
app.get('/api/admin/support', requireAuth, requireAuth.requireSiteOperator, function(req, res) {
  res.set('Cache-Control', 'no-store');
  res.json(Object.assign({ tickets: supportInbox.list(String(req.query.status || 'open'), req.query.limit) }, { counts: supportInbox.counts() }));
});
// Admin inbox badge: tickets with something new the team hasn't opened, and how many are waiting.
app.get('/api/admin/support/unread', requireAuth, requireAuth.requireSiteOperator, function(req, res) {
  res.set('Cache-Control', 'no-store');
  res.json({ unread: supportInbox.unreadForTeam(), waiting: supportInbox.counts().open });
});
app.get('/api/admin/support/:id', requireAuth, requireAuth.requireSiteOperator, function(req, res) {
  res.set('Cache-Control', 'no-store');
  var t = supportInbox.readAny(req.params.id);
  if (!t) return _supportFail(res, 'not_found');
  res.json(t);
});
app.post('/api/admin/support/:id/reply', requireAuth, requireAuth.requireSiteOperator, function(req, res) {
  var b = req.body || {};
  // Which team member answered (admins see it; the person sees "Team").
  pgDb.query('SELECT username FROM users WHERE id::text = $1 AND deleted_at IS NULL', [String(req.user.id)])
    .then(function(r) { return r.rows && r.rows[0] ? r.rows[0].username : null; }, function() { return null; })
    .then(function(name) {
      var r = supportInbox.replyAsTeam(req.params.id, b.body, !!b.close, name);
      if (!r.ok) return _supportFail(res, r.reason);
      res.json({ ok: true, ticket: supportInbox.readAny(req.params.id) }); // the updated thread
    });
});
app.post('/api/legal/accept', requireAuth, function(req, res) {
  var b = req.body || {};
  var r = legalRecord.accept(_ageUserId(req), b.version, b.from);
  if (!r.ok) return _supportFail(res, r.reason);
  res.json(Object.assign({ ok: true }, legalRecord.status(_ageUserId(req))));
});
app.get('/api/legal/status', requireAuth, function(req, res) {
  res.set('Cache-Control', 'no-store');
  res.json(legalRecord.status(_ageUserId(req)));
});
// Moderation queue (platform admins): urgent first.
var _safetyAdmin = requireAuth.requireSiteOperator; // site-wide reports: not customer workspace owners
app.get('/api/safety/reports', requireAuth, _safetyAdmin, function(req, res) {
  res.set('Cache-Control', 'no-store');
  var list = safety.list(String(req.query.status || 'open'), parseInt(req.query.limit, 10) || 50).map(function(r) {
    var c = safetyLib.CATEGORIES[r.category];
    return Object.assign({}, r, { label: c ? c.label : r.category, roomPath: r.room_id ? _roomPath(r.room_id) : null });
  });
  res.json(Object.assign({ reports: list }, safety.counts()));
});
app.post('/api/safety/reports/:id/resolve', requireAuth, _safetyAdmin, function(req, res) {
  var action = String((req.body || {}).action || '');
  var r = safety.resolve(parseInt(req.params.id, 10), _ageUserId(req) || 'admin', action);
  if (!r.ok) return res.status(r.reason === 'not_found' ? 404 : 400).json({ error: r.reason });
  if (action === 'flag_minor') { ages.flagMinor(r.targetUserId, _ageUserId(req), 'admin review'); _safetyRemove(null, r.targetUserId, 'age_check'); }
  if (action === 'removed' || action === 'banned') _safetyRemove(r.roomId, r.targetUserId, 'moderator');
  if (action === 'banned' && moderation && moderation.shadowBanUser) {
    try { moderation.shadowBanUser(r.targetUserId, req.tenantId || 'default', 'safety report', _ageUserId(req)); } catch (e) {}
  }
  res.json({ ok: true });
});
app.get('/api/safety/audit', requireAuth, _safetyAdmin, function(req, res) {
  res.json({ entries: safety.auditLog(req.query.userId ? String(req.query.userId) : null, parseInt(req.query.limit, 10) || 100) });
});

stripeModule.registerIdentityHandler(function(userId, birthDate) {
  var r = ages.recordVerified(userId, birthDate);
  _safetyAudit(userId, 'age_id_verified', userId, null, r.ok ? ('age ' + ageAssurance.ageOn(birthDate)) : r.reason);
  io.to('user:' + userId).emit('age-status', { canView: r.status && r.status.canView, canBroadcast: r.status && r.status.canBroadcast, verified: true });
});

// ── Paid entry (PPV) through Stripe ─────────────────────────────────────────
// Every paid entry is a Stripe Connect PaymentIntent: 90% to the creator's
// connected account, 10% application fee. There is no off-platform option.
function _hostStripeAccount(roomId) {
  try {
    var r = db.prepare('SELECT up.stripe_account_id FROM rooms r JOIN user_profiles up ON up.user_id = r.host_id WHERE r.room_id = ?').get(roomId);
    return (r && /^acct_[A-Za-z0-9]{8,32}$/.test(r.stripe_account_id || '')) ? r.stripe_account_id : '';
  } catch (e) { return ''; }
}
// Can the room's host take card payments yet? A connected Stripe account
// isn't enough: until onboarding is finished Stripe refuses charges to it.
// Unknown (Stripe not answering) → let Stripe decide.
function _hostStripeReady(roomId) {
  var hostId = null;
  try { var r = db.prepare('SELECT host_id FROM rooms WHERE room_id = ?').get(roomId); hostId = r && r.host_id; } catch (e) {}
  if (!hostId) return Promise.resolve(false);
  return connectAccount.status(hostId).then(function(st) {
    return st.connected && (st.unknown || st.chargesEnabled);
  }, function() { return true; });
}
var _STRIPE_NOT_READY = "This creator's Stripe setup isn't finished yet, so payments are off in this room.";
// Stripe refuses destination charges to an account that can't take them yet.
function _payFailMessage(err, fallback) {
  return /capabilit|charges_enabled|transfers|account.*(restricted|not.*enabled)/i.test(String(err && err.message)) ? _STRIPE_NOT_READY : fallback;
}
function _ppvUnlocked(roomId, viewerId) {
  try {
    return !!db.prepare("SELECT id FROM ppv_unlocks WHERE room_id = ? AND viewer_id = ? AND status = 'succeeded' LIMIT 1").get(roomId, viewerId);
  } catch (e) {
    logger.warn('[ppv] unlock check failed: ' + e.message);
    return false;
  }
}
var _ppvIntentAt = new Map();
function _ppvViewer(req) {
  var id = req.user && (req.user.userId || req.user.id);
  return id && !String(id).startsWith('anon') ? String(id) : null;
}
app.get('/api/rooms/:roomId/ppv', requireAuth, function(req, res) {
  var roomId = String(req.params.roomId || '');
  if (!ROOM_ID_RE.test(roomId)) return res.status(400).json({ error: 'bad room id' });
  var viewerId = _ppvViewer(req);
  if (!viewerId) return res.status(401).json({ error: 'sign in required' });
  var pw = roomPaywallMap.get(roomId);
  var required = !!(pw && pw.amountCents > 0);
  var done = function() { res.json({ required: required, amountCents: required ? pw.amountCents : 0, unlocked: _ppvUnlocked(roomId, viewerId) }); };
  var pi = String(req.query.pi || '');
  // The client just confirmed a card: if the webhook hasn't landed yet, ask
  // Stripe directly (metadata must match this room and viewer).
  if (/^pi_[A-Za-z0-9]{8,64}$/.test(pi) && !_ppvUnlocked(roomId, viewerId)) {
    return stripeModule.verifyPPVPayment(pi, roomId, viewerId).then(done, done);
  }
  done();
});
app.post('/api/rooms/:roomId/ppv-intent', requireAuth, function(req, res) {
  var roomId = String(req.params.roomId || '');
  if (!ROOM_ID_RE.test(roomId)) return res.status(400).json({ error: 'bad room id' });
  var viewerId = _ppvViewer(req);
  if (!viewerId) return res.status(401).json({ error: 'sign in required' });
  var pw = roomPaywallMap.get(roomId);
  if (!pw || !(pw.amountCents > 0)) return res.status(409).json({ error: 'this room is not paid entry' });
  if (_ppvUnlocked(roomId, viewerId)) return res.json({ unlocked: true });
  var acct = _hostStripeAccount(roomId);
  if (!acct) return res.status(409).json({ error: 'the host has not connected Stripe' });
  var last = _ppvIntentAt.get(viewerId) || 0;
  if (Date.now() - last < 3000) return res.status(429).json({ error: 'slow down' });
  if (_ppvIntentAt.size > 5000) _ppvIntentAt.clear();
  _ppvIntentAt.set(viewerId, Date.now());
  // Opt-in, unticked by default: share the buyer's email with the host's ticket.purchased webhook.
  stripeModule.createPPVPaymentIntent(roomId, viewerId, pw.amountCents / 100, acct, { shareEmail: !!(req.body && req.body.shareEmail === true) }).then(function(r) {
    res.json({ clientSecret: r.clientSecret, paymentIntentId: r.paymentIntentId, amountCents: r.amountCents, creatorCents: r.creatorCents, platformCents: r.platformCents });
  }, function(err) {
    logger.warn('[ppv] intent failed: ' + err.message);
    res.status(502).json({ error: 'payment could not be started' });
  });
});
// OBS browser source → live feed (SSE).
app.get('/api/overlay/:roomId/events', function(req, res) {
  var roomId = String(req.params.roomId || '');
  if (!ROOM_ID_RE.test(roomId)) return res.status(400).json({ error: 'bad room id' });
  if (!_feedTokenOk(roomId, 'overlay', _bearer(req))) return res.status(401).json({ error: 'invalid or revoked token' });
  if (!overlayFeed.add(roomId, req, res)) return res.status(429).json({ error: 'too many overlays for this room' });
});
// The overlay page itself (frontend/overlay.html). The token is checked by the feed.
app.get('/overlay/:roomId', function(req, res) {
  var roomId = String(req.params.roomId || '');
  if (!ROOM_ID_RE.test(roomId)) return res.status(400).type('text/plain').send('bad room id');
  if (!fs.existsSync(OVERLAY_HTML)) return res.status(503).type('text/plain').send('overlay not built');
  res.removeHeader('X-Frame-Options');
  res.set('Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' data:; " +
    "connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'self'");
  res.set('Referrer-Policy', 'no-referrer');
  res.set('Cache-Control', 'no-cache');
  res.sendFile(OVERLAY_HTML);
});

// ─── New API routes (analytics, search, moderation, aura, payments) ──────
var apiRoutes = null;
try {
  apiRoutes = require('./routes');
  app.use('/api', apiRoutes);
  logger.info('[routes] New API routes mounted at /api');
} catch (routesErr) {
  logger.warn('[routes] Failed to load routes.js: ' + routesErr.message);
}

// ─── SPA fallback — must be after all API routes ──────────────────────────
app.get('*', function(req, res) {
  var indexPath = require('path').join(__dirname, '..', 'frontend', 'dist', 'index.html');
  if (!require('fs').existsSync(indexPath)) {
    return res.status(503).send('<html><body style="font-family:sans-serif;text-align:center;padding:60px"><h2>Deploying update, back in a moment...</h2></body></html>');
  }
  res.sendFile(indexPath);
});

// ─── Socket.io Auth Middleware ────────────────────────────────────────────

io.use(async function(socket, next) {
  var tenant;
  try {
    tenant = await resolveTenantForSocket(socket.handshake.headers.host);
  } catch (err) {
    return next(new Error('unknown tenant'));
  }
  socket.data.tenantId = tenant.id;
  socket.data.tenant   = tenant;

  var token = socket.handshake.auth.token;
  if (!token) {
    // Unauthenticated viewers are allowed
    socket.data.role = 'viewer';
    socket.data.userId = 'anon-' + uuidv4();
    return next();
  }
  if (!process.env.JWT_SECRET) {
    // Mirror the HTTP requireAuth behaviour: hard-fail unless explicitly in
    // development or test — staging/qa/empty NODE_ENV must fail closed.
    var _sockEnv = process.env.NODE_ENV || '';
    if (_sockEnv === 'development' || _sockEnv === 'test') {
      socket.data.role = 'viewer';
      socket.data.userId = 'anon-' + uuidv4();
      return next();
    }
    return next(new Error('server misconfigured'));
  }
  try {
    var decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (decoded.tenantId && socket.data.tenantId && decoded.tenantId !== socket.data.tenantId) {
      return next(new Error('token not valid for this dashboard'));
    }
    socket.data.role   = decoded.role || 'viewer';
    socket.data.userId = decoded.userId || decoded.sub || ('user-' + uuidv4());
    socket.data.decoded = decoded;
    return next();
  } catch (err) {
    // A token was supplied but failed verification — reject rather than downgrade
    return next(new Error('invalid token'));
  }
});

// ─── Socket.io Connection Handler ────────────────────────────────────────

function _stagePublic(arr) {
  return audioStage.publicList(arr);
}

// Closes a stage speaker's mic producer (demote, leave, disconnect, rejoin).
function _closeStageProducer(entry) {
  var pid = audioStage.takeProducer(entry);
  if (!pid) return;
  producerOwners.delete(pid);
  mediasoup.closeProducer(pid);
}

io.on('connection', function(socket) {
  registerBattleHandlers(io, socket);
  registerPanelHandlers(io, socket, rooms, _broadcastBlock);
  logger.info('[socket] Connected: ' + socket.id + ' role=' + socket.data.role);
  // Join a per-user room so battle:challenge / battle:accept / battle:decline reach this socket
  if (socket.data.userId && !String(socket.data.userId).startsWith('anon')) {
    socket.join('user:' + socket.data.userId);
  }
  // Join the tenant room so tenant-scoped broadcasts (stream-alert, etc.) are received
  if (socket.data.tenantId) {
    socket.join('tenant:' + socket.data.tenantId);
  }

  // ── join-room ──────────────────────────────────────────────────────────
  socket.on('join-room', function(data, ack) {
    // A workspace editor or above may join that workspace's rooms as co-host or
    // producer (lib/workspaces.js). Only those claims wait for the check.
    var _claim = data && String(data.role || '').toLowerCase();
    if ((_claim === 'cohost' || _claim === 'producer') && app.locals.workspaces) {
      _teamCohost(socket, data).then(function(team) { _joinRoom(data, ack, team); });
      return;
    }
    _joinRoom(data, ack, null);
  });
  function _joinRoom(data, ack, teamCohost) {
    if (!data) { if (ack) ack({ error: 'data required' }); return; }
    var roomId   = data.roomId;
    // If the socket connected anonymously (no token at handshake) but join-room
    // carries a valid JWT, upgrade the socket identity so privileged handlers
    // (panel:join, etc.) can see the real userId.
    if (data.token && String(socket.data.userId).startsWith('anon') && process.env.JWT_SECRET) {
      try {
        var _upgradeDecoded = jwt.verify(data.token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
        if (_upgradeDecoded.tenantId && socket.data.tenantId && _upgradeDecoded.tenantId !== socket.data.tenantId) throw new Error('other workspace');
        socket.data.userId  = _upgradeDecoded.userId || _upgradeDecoded.sub || socket.data.userId;
        // socket.data.role is this socket's role in its CURRENT room. Leave it
        // alone: the room role is worked out from decoded further down, and a
        // join that fails after this point must not leave the account role
        // ('owner', 'host', ...) standing as the role in a room joined earlier.
        socket.data.decoded = _upgradeDecoded;
        // Join the per-user room so user-targeted events reach this socket
        socket.join('user:' + socket.data.userId);
        if (socket.data.tenantId) socket.join('tenant:' + socket.data.tenantId);
      } catch (_upgradeErr) { /* token invalid — stay anon */ }
    }
    var guestId  = socket.data.userId;
    var username = String(data.username || 'Guest').slice(0, 32);
    // Strip reserved system-message prefixes to prevent impersonating server chat
    if (/^[🛡✂🎤📡]/u.test(username)) {
      username = username.replace(/^[🛡✂🎤📡\s]+/u, '').trim() || 'Guest';
    }
    // JWT role is the account-level role ('standard' for most logged-in users, 'owner'/'admin'
    // for privileged accounts). Session role is what the client claims for THIS room visit
    // (e.g. 'host' after clicking Go Live, 'guest' via invite link UI).
    // Elevated JWT roles are always honoured as-is.
    // For standard authenticated users we trust their claimed session role;
    // 'host' claims are verified by the ownership transaction below.
    // Room role: lib/roomRole.js. Account roles only carry room powers for site operators.
    var _acctRole    = (socket.data.decoded && socket.data.decoded.role) || 'viewer';
    var _operator    = _acctRole === 'admin' || (_acctRole === 'owner' && requireAuth.isSiteOperator({ user: { role: 'owner' }, tenantId: socket.data.tenantId }));
    var role = require('./lib/roomRole').decide({
      accountRole: _acctRole, operator: _operator, signedIn: !!socket.data.decoded, claimed: data.role,
      userId: socket.data.userId, room: typeof roomId === 'string' ? rooms.get(roomId) : null,
      teamCohost: !!(teamCohost && teamCohost.userId === socket.data.userId && teamCohost.roomId === roomId),
    });

    if (!roomId || typeof roomId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(roomId)) {
      if (ack) ack({ error: 'roomId required' });
      return;
    }

    // No anonymous viewers or panel guests: a real display name is required.
    // Hosts and moderators come in with their account.
    if (['host', 'cohost', 'owner', 'admin'].indexOf(role) < 0 && !displayName.isRealName(data.username)) {
      if (ack) ack({ error: 'Display name required', nameRequired: true });
      return;
    }

    // Stage queue: while the stage is locked, claiming 'guest' is not enough —
    // the host must have approved you. Until then you wait as a viewer.
    if (role === 'guest' && !_operator && _acctRole !== 'guest' && stageQueue.mustWait(rooms.get(roomId), guestId)) {
      role = 'viewer';
    }

    // Back within the reconnect grace after a page reload (the link says
    // viewer): the seat on camera they were holding is theirs again.
    if (role === 'viewer' && socket.data.decoded && guestId && typeof roomId === 'string') {
      var _heldRoom = rooms.get(roomId);
      var _held = _heldRoom && _heldRoom.reconnecting && _heldRoom.reconnecting.get(guestId);
      if (_held && _held.role === 'guest') role = 'guest';
      else if (_held && _held.role === 'cohost' && _heldRoom.cohostIds && _heldRoom.cohostIds.has(guestId)) role = 'cohost';
    }

    // Age assurance: 18+ to watch, 21+ to go on camera or hold room powers.
    var _ageUser = guestId && !String(guestId).startsWith('anon') ? String(guestId) : null;
    var _dob = typeof data.birthDate === 'string' ? data.birthDate : '';
    if (_ageUser && _dob && !ages.status(_ageUser).onFile) ages.declare(_ageUser, _dob);
    if (['host', 'cohost', 'guest', 'owner', 'admin'].indexOf(role) >= 0) {
      var _bb = _broadcastBlock(_ageUser);
      if (_bb) {
        if (ack) ack({ error: _bb === 'flagged_minor' ? 'Your account needs an ID check before going live' : 'You must be 21 or older to host, co-host or go on stage', ageRequired: 21, reason: _bb });
        return;
      }
    } else if (_ageUser) {
      var _vs = ages.status(_ageUser);
      if (!_vs.canView) {
        if (ack) ack({ error: _vs.flaggedMinor ? 'Your account needs an ID check' : 'You must be 18 or older to watch', ageRequired: 18, reason: !_vs.onFile ? 'dob_required' : (_vs.flaggedMinor ? 'flagged_minor' : 'under_18') });
        return;
      }
    } else {
      var _gv = ages.checkGuestViewer(_dob, ages.deviceHash(_clientIp(socket), socket.handshake.headers['user-agent']));
      if (!_gv.ok) {
        if (ack) ack({ error: 'You must be 18 or older to watch', ageRequired: 18, reason: _gv.reason });
        return;
      }
    }

    // Verify token for host/guest roles
    if (role === 'host' || role === 'guest') {
      if (!data.token && !socket.data.decoded) {
        if (ack) ack({ error: 'Token required for host/guest role' });
        return;
      }
    }

    // If claiming host, verify ownership and INSERT atomically in a transaction
    // to prevent TOCTOU: two concurrent join-room calls both see no room and
    // both pass the ownership check, but the last one wins the in-memory state.
    if (role === 'host') {
      try {
        var _hostJoinTx = db.transaction(function() {
          var _existing = db.prepare('SELECT host_id FROM rooms WHERE room_id = ?').get(roomId);
          if (_existing && _existing.host_id !== guestId) return { forbidden: true };
          if (!_existing && app.locals.workspaceData) app.locals.workspaceData.warm(guestId);
          db.prepare('INSERT OR IGNORE INTO rooms (room_id, host_id, created_at) VALUES (?, ?, ?)')
            .run(roomId, guestId, Math.floor(Date.now() / 1000));
          return { forbidden: false };
        });
        var _txResult = _hostJoinTx();
        if (_txResult.forbidden) {
          if (ack) ack({ error: 'forbidden' });
          return;
        }
      } catch (ownerErr) {
        logger.warn('[join-room] ownership tx error: ' + ownerErr.message);
      }
    }

    // Reject banned users before they enter — only when the room already has a known host
    if (role !== 'host' && moderation && guestId) {
      var _bjRoom   = rooms.get(roomId);
      var _bjHostId = _bjRoom && _bjRoom.hostUserId;
      if (_bjHostId && moderation.isUserBanned(_bjHostId, guestId)) {
        if (ack) ack({ error: 'You have been removed from this room' });
        return;
      }
    }

    // Subscriber-only gate — viewers must be subscribed when the room is in subscriber-only mode.
    // subOnlyRooms is populated by the 'subscriber-only-changed' socket event (host/cohost only).
    // Without this check any socket client could bypass the gate by emitting join-room directly.
    if (role !== 'host' && role !== 'cohost' && role !== 'owner' && role !== 'admin' && subOnlyRooms.has(roomId)) {
      var _soRoom   = rooms.get(roomId);
      var _soHostId = _soRoom && _soRoom.hostUserId;
      var _soAllowed = false;
      if (_soHostId && moderation && guestId && !String(guestId).startsWith('anon')) {
        _soAllowed = moderation.isSubscribed(guestId, _soHostId);
      }
      if (!_soAllowed) {
        if (ack) ack({ error: 'This room is for subscribers only' });
        return;
      }
    }

    // PPV paywall gate — viewers must have a succeeded ppv_unlock to enter a paywalled room.
    // Without this check any Socket.IO client could receive the live video without paying.
    // A 'guest' claim only skips payment for someone the host put on stage
    // (on stage now, approved, or holding a reconnect seat); anyone else
    // claiming guest pays like a viewer.
    var _pwRoom = rooms.get(roomId);
    var _pwStaged = role === 'guest' && (
      _operator || _acctRole === 'guest' ||
      (_pwRoom && (stageQueue.isOnStage(_pwRoom, guestId) ||
        (_pwRoom.stageApproved && _pwRoom.stageApproved.has(guestId)) ||
        (_pwRoom.reconnecting && _pwRoom.reconnecting.has(guestId)))));
    if (role !== 'host' && role !== 'cohost' && !_pwStaged && roomPaywallMap.has(roomId)) {
      var _pwEntry = roomPaywallMap.get(roomId);
      if (_pwEntry && _pwEntry.amountCents > 0) {
        var _pwUserId = guestId && !String(guestId).startsWith('anon') ? String(guestId) : null;
        if (!_pwUserId) {
          if (ack) ack({ error: 'PPV payment required', ppv: true, signIn: true, amountCents: _pwEntry.amountCents });
          return;
        }
        // Fail closed: if the unlock can't be checked, the viewer doesn't get in.
        if (!_ppvUnlocked(roomId, _pwUserId)) {
          if (ack) ack({ error: 'PPV payment required', ppv: true, amountCents: _pwEntry.amountCents });
          return;
        }
      }
    }

    // Locked room: the host, co-hosts, site operators, invited co-stream guests,
    // people already admitted, or holders of the invite key.
    if (roomPrivateMap.has(roomId) && role !== 'host' && role !== 'cohost' && !_operator && _acctRole !== 'guest' &&
        !roomInvite.mayEnter(roomId, guestId, data.invite) && !roomDoor.isGuest(roomId, guestId)) {
      // Remembered so this socket can knock on this room's door (and only this one).
      socket.data.knockRoom = roomId;
      if (ack) ack({ error: 'This room is invite-only. Ask the host for an invite link.', private: true, canKnock: !!guestId });
      return;
    }
    roomInvite.admit(roomId, guestId);
    socket.data.knockRoom = null;

    // Followers-only room: the host, co-hosts, site operators, invited
    // co-stream guests, people on stage, anyone present when it was turned
    // on, and followers of the host.
    if (followersGate.isOn(roomId) && role !== 'host' && role !== 'cohost' && !_operator && _acctRole !== 'guest' && !_pwStaged &&
        !followersGate.mayEnter(roomId, guestId)) {
      var _foAnon = !guestId || String(guestId).startsWith('anon');
      if (ack) ack({ error: _foAnon ? 'This room is for followers. Sign in and follow the host to join.' : 'This room is for followers. Follow the host to join.',
        followRequired: true, hostId: followersGate.hostOf(roomId), signIn: _foAnon });
      return;
    }

    if (socket.data.roomId && socket.data.roomId !== roomId) {
      lounge.drop(socket.id).forEach(function(d) { socket.leave(_loungeChannel(d.roomId, d.tableId)); _loungePush(d.roomId); });
    }
    socket.join(roomId);
    if (socket.data.roomId !== roomId || !socket.data.joinedRoomAt) socket.data.joinedRoomAt = Date.now();
    socket.data.roomId   = roomId;
    socket.data.guestId  = guestId;
    socket.data.username = username;
    socket.data.role     = role;
    // Producer: co-host controls, off camera, not in the viewers' guest list.
    var _isProducer = require('./lib/roomRole').producer(data.role, role);
    socket.data.producer = _isProducer;
    // The avatar others see next to this person (their own, from the account).
    socket.data.avatar = roomAvatar.lookup(db, guestId);
    if (role === 'cohost' && teamCohost && teamCohost.userId === guestId) {
      var _tcRoom = rooms.get(roomId);
      if (!(_tcRoom && _tcRoom.cohostIds && _tcRoom.cohostIds.has(guestId)) && app.locals.workspaces) {
        app.locals.workspaces.audit(teamCohost.workspaceId, guestId, _isProducer ? 'live.producer_joined' : 'live.cohost_joined', { resource: 'room', resourceId: roomId, ip: _clientIp(socket) });
      }
    }
    socket.data.teamMod = null;
    if (role === 'viewer' && app.locals.workspaces) {
      _teamModerator(socket, roomId).then(function(t) {
        if (!t || socket.data.roomId !== roomId || socket.data.role !== 'viewer' || !socket.connected) return;
        var first = !(socket.data.teamModSeen && socket.data.teamModSeen === roomId);
        socket.data.teamMod = { roomId: roomId, workspaceId: t.workspaceId };
        socket.data.teamModSeen = roomId;
        socket.emit('team-moderator', { roomId: roomId });
        if (first) app.locals.workspaces.audit(t.workspaceId, guestId, 'live.moderator_joined', { resource: 'room', resourceId: roomId, ip: _clientIp(socket) });
      });
    }

    var room = getRoom(roomId);
    // Back within the reconnect grace: the held seat is theirs again (the
    // roster emitted below drops the "reconnecting" flag).
    if (guestId && reconnectGrace.take(room, guestId)) logger.info('[reconnect] back in time', { roomId: roomId, userId: guestId });
    _chatBridgeAutostart(roomId, guestId);
    room.presence.set(socket.id, Date.now());
    presence.update(roomId, socket.id, { userId: guestId || socket.id, name: username, role: _isProducer ? 'producer' : role }, null, Date.now());
    scheduleRoster(roomId);
    presenceTimeline.record(roomId, 'join');

    // Participant = any role that can appear in the video grid and produce/consume media.
    // 'owner' and 'admin' are elevated host equivalents; 'cohost' is an invited co-presenter.
    var _isParticipant = role === 'host' || role === 'guest' || role === 'cohost' || role === 'owner' || role === 'admin';
    if (_isParticipant) {
      var _gEntry = { guestId: guestId, username: username, role: role };
      if (_isProducer) _gEntry.producer = true;
      if (socket.data.avatar) _gEntry.avatar = socket.data.avatar;
      if (socket.data.viz) _gEntry.viz = socket.data.viz;
      room.guests.set(socket.id, _gEntry);
      room.viewers.delete(socket.id); // remove if upgrading from viewer → participant
      broadcastStats.leave(roomId, socket.id);
      addUserSocket(room, guestId, socket.id);
      if (role === 'host' || role === 'owner' || role === 'admin') {
        if (!room.hostSocketIds) room.hostSocketIds = new Set();
        room.hostSocketIds.add(socket.id);
        // Primary socket = first to join (or re-elected after primary disconnects)
        if (!room.hostSocketId) room.hostSocketId = socket.id;
        room.hostUserId   = guestId;
        // DB INSERT already handled in the transaction above.
        // Back after a server restart (lib/roomSnapshot.js): the room is still
        // live, but the program feed and restreams died with the old process.
        // The host's browser resends GO LIVE, which restarts them quietly.
        if (room.restoredLive && room.isLive) { room.restoredLive = false; socket.emit('live-restored', { roomId: roomId, streamTitle: room.streamTitle || '' }); }
      }
      if (iso.isActive(roomId)) socket.emit('iso-recording', { active: true, startedAt: iso.status(roomId).startedAt });
      if (replayShop.state(roomId).active) socket.emit('replay-recording', Object.assign(replayShop.state(roomId), { allow: replayShop.roomChoiceOf(roomId, guestId) }));
      if (hostControls.canControl(role) && room.mixVolumes && room.mixVolumes.size) {
        socket.emit('mix-volumes', { volumes: hostControls.mixVolumes(room) });
      }
    } else {
      var _wasAlreadyViewer = room.viewers.has(socket.id);
      room.guests.delete(socket.id); // rejoining as viewer after leaving the stage
      room.viewers.add(socket.id);
      addUserSocket(room, guestId, socket.id);
      if (!_wasAlreadyViewer) {
        try {
          analytics.recordViewerSession(roomId, socket.id, Date.now());
        } catch (aErr) {
          logger.warn('[join-room] analytics viewer session failed: ' + aErr.message);
        }
        try {
          broadcastStats.join(roomId, socket.id, {
            userKey: guestId && !String(guestId).startsWith('anon') ? 'u:' + guestId : null,
            src: data.src,
            device: require('./lib/broadcastStats').deviceOf(socket.handshake && socket.handshake.headers && socket.handshake.headers['user-agent'])
          });
        } catch (bsErr) { logger.warn('[join-room] broadcast stats failed: ' + bsErr.message); }
      }
    }

    var viewerCount = room.viewers.size + room.guests.size;

    // Direct mode (lib/p2pRelay.js): the media server couldn't take this room
    // (or FORCE_P2P=1), so browsers connect to each other instead.
    var _p2pJoin = function(reason) {
      var _was = p2pRelay.isP2P(room);
      p2pRelay.enable(room);
      if (!_was && reason) {
        logger.warn('[join-room] direct mode for room ' + roomId + ': ' + reason);
        // Anyone already here on the media server reconnects in direct mode.
        io.to(roomId).except(socket.id).emit('media-mode', { mode: 'p2p' });
      }
      emitRoster(roomId, room);
      io.volatile.to(roomId).emit('viewer-count', { count: getViewerCount(room) });
      checkHostAlerts(roomId, getViewerCount(room));
      swanybot.onViewerJoin(roomId, username, socket.id);
      autopilot.onJoin(roomId, { userId: String(socket.data.userId || ''), name: username }, getViewerCount(room));
      swanybot.onWelcomeVisitor(socket.id);
      var p2pAck = { joined: true, mediaMode: 'p2p', existingProducers: backstage.visibleProducers(room, socket.id, p2pRelay.producers(room)) };
      if (room.watchParty) p2pAck.watchParty = room.watchParty;
      Object.assign(p2pAck, getJoinStateForRoom(roomId));
      p2pAck.mySocketId    = socket.id;
      p2pAck.myRole        = role;
      if (_isProducer) p2pAck.producer = true;
      p2pAck.hostPresent   = !!room.hostSocketId;
      p2pAck.myDeviceCount = (room.userSockets && room.userSockets.get(guestId)) ? room.userSockets.get(guestId).size : 1;
      io.to(socket.id).emit('join-room-ack', p2pAck);
      seedEphemeralState(socket.id, roomId);
      if (ack) ack(p2pAck);
    };
    if (p2pRelay.forced(process.env) || p2pRelay.isP2P(room)) { _p2pJoin(p2pRelay.forced(process.env) ? 'FORCE_P2P' : null); return; }

    // Get or create router + transports for all video participants
    if (_isParticipant) {
      mediasoup.getOrCreateRouter(roomId)
        .then(function() {
          return Promise.all([
            mediasoup.createWebRtcTransport(roomId),
            mediasoup.createWebRtcTransport(roomId)
          ]);
        })
        .then(function(results) {
          var sendTransport = results[0];
          var recvTransport = results[1];
          // If socket disconnected while transports were being created, close
          // them immediately — otherwise they leak in mediasoup's transport map
          // until the next cleanupRoom call.
          if (!socket.connected) {
            try { sendTransport.transport.close(); } catch (e) { /* ignore */ }
            try { recvTransport.transport.close(); } catch (e) { /* ignore */ }
            return;
          }
          if (!socket.data.ownedTransportIds) socket.data.ownedTransportIds = [];
          socket.data.ownedTransportIds.push(sendTransport.params.id, recvTransport.params.id);

          var existingProducers = backstage.visibleProducers(room, socket.id, withoutProgram(mediasoup.getRoomProducers(roomId)));
          var routerCaps = mediasoup.getRouterRtpCapabilities(roomId);

          emitRoster(roomId, room);
          io.volatile.to(roomId).emit('viewer-count', { count: getViewerCount(room) });
          checkHostAlerts(roomId, getViewerCount(room));

          swanybot.onViewerJoin(roomId, username, socket.id);

          autopilot.onJoin(roomId, { userId: String(socket.data.userId || ''), name: username }, getViewerCount(room));
          swanybot.onWelcomeVisitor(socket.id);

          var ackPayload = {
            routerRtpCapabilities: routerCaps,
            sendTransport:         sendTransport.params,
            recvTransport:         recvTransport.params,
            existingProducers:     existingProducers
          };
          Object.assign(ackPayload, getJoinStateForRoom(roomId));
          ackPayload.mySocketId    = socket.id;
          ackPayload.myRole        = role;
          if (_isProducer) ackPayload.producer = true;
          ackPayload.hostPresent   = !!room.hostSocketId;
          ackPayload.myDeviceCount = (room.userSockets && room.userSockets.get(guestId)) ? room.userSockets.get(guestId).size : 1;

          // Emit as socket event (for listeners like RoomTab) AND ack callback
          io.to(socket.id).emit('join-room-ack', ackPayload);
          seedEphemeralState(socket.id, roomId);
          if (ack) ack(ackPayload);
          // Notify other devices of this user that a new device joined the room
          if (guestId && !String(guestId).startsWith('anon')) {
            io.to('user:' + guestId).emit('user-sync', { event: 'device_joined', roomId: roomId, socketId: socket.id, deviceCount: ackPayload.myDeviceCount });
          }
          // Fire outbound webhook for user.joined (guests only, not host, not anon)
          try {
            var _ujRoom = rooms.get(roomId);
            var _ujHostId = _ujRoom && _ujRoom.hostUserId;
            if (_ujHostId && guestId && !String(guestId).startsWith('anon') && socket.data.role !== 'host') {
              webhookService.fireWebhooks(_ujHostId, socket.data.tenantId || '', 'user.joined', {
                roomId: roomId, userId: guestId, username: socket.data.username || guestId, role: socket.data.role,
              });
            }
          } catch (_whUj) {}
        })
        .catch(function(err) {
          logger.error('[join-room] mediasoup setup failed: ' + err.message);
          if (!socket.connected) return;
          _p2pJoin('media server: ' + err.message);
        });
    } else {
      // Viewer — ensure router exists so they can subscribe to producers.
      // A viewer joining doesn't change the cast, so only they get the cast list.
      emitRoster(roomId, room, socket.id);
      scheduleViewerCount(roomId);
      checkHostAlerts(roomId, getViewerCount(room));

      swanybot.onViewerJoin(roomId, username, socket.id);

      autopilot.onJoin(roomId, { userId: String(socket.data.userId || ''), name: username }, getViewerCount(room));
      swanybot.onWelcomeVisitor(socket.id);

      // Create router so viewer can subscribe; emit join-room-ack as connection signal
      mediasoup.getOrCreateRouter(roomId)
        .then(function() {
          if (!socket.connected) return;
          var routerCaps = mediasoup.getRouterRtpCapabilities(roomId);
          var existingProducers = backstage.visibleProducers(room, socket.id, withoutProgram(mediasoup.getRoomProducers(roomId)));
          var viewerAck = { joined: true, routerRtpCapabilities: routerCaps, existingProducers: existingProducers };
          // Send active watch party state so late-joiners auto-sync.
          // Add elapsed drift for playing sessions so the position is current.
          if (room.watchParty) {
            var _wpJoin = room.watchParty;
            var _wpElapsed = _wpJoin.playing ? (Date.now() - _wpJoin.ts) / 1000 : 0;
            viewerAck.watchParty = {
              videoId:  _wpJoin.videoId,
              url:      _wpJoin.url || '',
              type:     _wpJoin.type || 'youtube',
              playing:  _wpJoin.playing,
              position: (_wpJoin.position || 0) + _wpElapsed,
              ts:       Date.now()
            };
          }
          Object.assign(viewerAck, getJoinStateForRoom(roomId));
          viewerAck.mySocketId    = socket.id;
          viewerAck.myRole        = role;
          // Big crowd: past AUDIENCE_RTC_MAX direct viewers, watch the HLS
          // feed (lib/audienceMode.js). Direct viewers keep their connection.
          var _watch = _audienceWatch(roomId, room, role, socket);
          if (_watch) viewerAck.watch = _watch; // camera list still sent: the fallback to direct uses it
          viewerAck.hostPresent   = !!room.hostSocketId;
          viewerAck.myDeviceCount = (room.userSockets && room.userSockets.get(guestId)) ? room.userSockets.get(guestId).size : 1;
          io.to(socket.id).emit('join-room-ack', viewerAck);
          seedEphemeralState(socket.id, roomId);
          if (ack) ack(viewerAck);
          if (guestId && !String(guestId).startsWith('anon')) {
            io.to('user:' + guestId).emit('user-sync', { event: 'device_joined', roomId: roomId, socketId: socket.id, deviceCount: viewerAck.myDeviceCount });
          }
        })
        .catch(function(err) {
          logger.warn('[join-room] viewer router setup error: ' + err.message);
          if (!socket.connected) return;
          _p2pJoin('media server: ' + err.message);
        });
    }
  }

  // ── ping-presence ──────────────────────────────────────────────────────
  // ── net-ping / net-report: latency + join time for the host's queue ─────
  // net-ping just echoes, so the client can time a round trip. net-report
  // carries the client's own numbers (media RTT when on stage, else socket RTT).
  socket.on('net-ping', function(ts, ack) {
    if (typeof ack === 'function') ack(typeof ts === 'number' ? ts : 0);
  });

  socket.on('net-report', function(data) {
    var roomId = socket.data.roomId;
    var room = roomId ? rooms.get(roomId) : null;
    if (!room) return;
    if (!room.netStats) room.netStats = new Map();
    var prev = room.netStats.get(socket.id);
    var next = netStats.acceptReport(prev, data, Date.now());
    if (!next) return;
    next.userId = String(socket.data.userId || socket.id);
    next.joinedAt = socket.data.joinedRoomAt || null;
    room.netStats.set(socket.id, next);
  });

  // ── Phase 2: versioned room state ───────────────────────────────────
  socket.on('state:get', function(_data, ack) {
    if (typeof ack !== 'function') return;
    var roomId = socket.data.roomId;
    if (!roomId) return ack({ ok: false, error: 'not-in-room' });
    var snap = roomState.snapshot(roomId);
    ack({ ok: true, v: snap.v, keys: snap.keys });
  });

  socket.on('state:patch', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId || !data || typeof data.key !== 'string') return done({ ok: false, error: 'bad-request' });
    var now = Date.now();
    if (now - (statePatchThrottle.get(socket.id) || 0) < 150) {
      return done({ ok: false, error: 'rate', entry: roomState.get(roomId, data.key) });
    }
    statePatchThrottle.set(socket.id, now);
    var res = roomState.patch(roomId, data.key, data.value,
      typeof data.baseV === 'number' ? data.baseV : undefined,
      { role: socket.data.role, name: socket.data.username || 'Host' }, now);
    if (!res.ok) return done(res);
    applyLegacyState(roomId, data.key, res.entry.value, socket);
    io.to(roomId).emit('state:changed', { key: data.key, entry: res.entry, v: res.v });
    done(res);
  });

  // Scene switch: several state keys in one go (one throttle slot, all or
  // nothing), each announced like a single patch so legacy clients follow.
  socket.on('state:patch-many', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId || !data || !Array.isArray(data.changes)) return done({ ok: false, error: 'bad-request' });
    var now = Date.now();
    if (now - (statePatchThrottle.get(socket.id) || 0) < 150) return done({ ok: false, error: 'rate' });
    statePatchThrottle.set(socket.id, now);
    var res = roomState.patchMany(roomId, data.changes, { role: socket.data.role, name: socket.data.username || 'Host' }, now);
    if (!res.ok) return done(res);
    res.entries.forEach(function(e) {
      applyLegacyState(roomId, e.key, e.entry.value, socket);
      io.to(roomId).emit('state:changed', { key: e.key, entry: e.entry, v: res.v });
    });
    done(res);
  });

  // ── Phase 2: presence roster ("X is editing…", which devices) ────────
  socket.on('presence:update', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    var changed = presence.update(roomId, socket.id,
      { userId: socket.data.guestId || socket.data.userId || socket.id, name: socket.data.username, role: socket.data.role },
      data, Date.now());
    if (changed) scheduleRoster(roomId);
  });

  // Joins/leaves over the last hour, for the crew.
  socket.on('presence:timeline', function(_data, ack) {
    if (typeof ack !== 'function' || !socket.data.roomId) return;
    if (!hostControls.canControl(socket.data.role)) return ack({ ok: false, error: 'Only the crew can see this' });
    ack({ ok: true, buckets: presenceTimeline.series(socket.data.roomId), bucketMs: 5 * 60 * 1000, ts: Date.now() });
  });

  // ── Lounge tables ──────────────────────────────────────────────────────────
  // The crew sets tables up; anyone signed in takes a seat at one table and
  // chats with that table only. Works after the broadcast ends, while people
  // are still in the room.
  function _loungeWho() {
    return { sid: socket.id, userId: socket.data.userId || '', name: socket.data.username || 'Guest' };
  }
  function _loungeSignedIn() { var u = socket.data.userId; return !!(u && String(u).indexOf('anon') !== 0); }
  var _loungeLast = 0;

  // Which audience members the stage follows. The server works out stage
  // (live producers, not backstage) and audience itself; the client sends
  // nothing but the request.
  socket.on('audience:stage-follows', function(_d, ack) {
    if (typeof ack !== 'function') return;
    var roomId = socket.data.roomId;
    var room = roomId && rooms.get(roomId);
    if (!room) return ack({ ok: false, error: 'no-room' });
    var nowMs = Date.now();
    if (nowMs - (socket.data._sfAt || 0) < 2000) return ack({ ok: false, error: 'rate' });
    socket.data._sfAt = nowMs;
    var stage = new Set();
    mediasoup.getRoomProducers(roomId).forEach(function(p) {
      if (p.guestId && !backstage.isBackstage(room, p.guestId)) stage.add(p.guestId);
    });
    var audience = [];
    room.guests.forEach(function(g) {
      if (g && g.guestId && !stage.has(g.guestId) && !g.producer && !backstage.isBackstage(room, g.guestId)) audience.push(g.guestId);
    });
    stageFollows.get(roomId, Array.from(stage), audience)
      .then(function(ids) { ack({ ok: true, ids: ids }); })
      .catch(function() { ack({ ok: true, ids: [] }); });
  });

  socket.on('lounge:get', function(_d, ack) {
    if (typeof ack !== 'function') return;
    var roomId = socket.data.roomId;
    if (!roomId) return ack({ ok: false, error: 'Not in a room' });
    var l = lounge.list(roomId, _loungeAlive(roomId));
    var mine = lounge.tableOf(roomId, socket.id);
    ack({ ok: true, tables: l.tables, announce: l.announce, round: l.round, mine: mine, history: mine ? lounge.history(roomId, socket.id) : [], canManage: hostControls.canControl(socket.data.role), canSit: _loungeSignedIn() });
  });

  socket.on('lounge:add', function(d, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId) return done({ ok: false, error: 'Not in a room' });
    if (!hostControls.canControl(socket.data.role)) return done({ ok: false, error: 'Only the crew can set up tables' });
    var r = lounge.addTable(roomId, d && d.name, d && d.seats);
    done(r);
    if (r.ok) _loungePush(roomId);
  });

  socket.on('lounge:remove', function(d, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId) return done({ ok: false, error: 'Not in a room' });
    if (!hostControls.canControl(socket.data.role)) return done({ ok: false, error: 'Only the crew can remove tables' });
    var r = lounge.removeTable(roomId, d && d.tableId);
    if (!r.ok) return done(r);
    r.sockets.forEach(function(sid) {
      var sk = io.sockets.sockets.get(sid);
      if (sk) { sk.leave(_loungeChannel(roomId, r.tableId)); sk.emit('lounge:stood', { tableId: r.tableId, reason: 'removed' }); }
    });
    done({ ok: true });
    _loungePush(roomId);
  });

  socket.on('lounge:sit', function(d, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId) return done({ ok: false, error: 'Not in a room' });
    if (!_loungeSignedIn()) return done({ ok: false, error: 'Sign in to take a seat' });
    var r = lounge.sit(roomId, d && d.tableId, _loungeWho(), _loungeAlive(roomId));
    if (!r.ok) return done(r);
    if (r.from) socket.leave(_loungeChannel(roomId, r.from));
    socket.join(_loungeChannel(roomId, r.table.id));
    done({ ok: true, tableId: r.table.id, history: lounge.history(roomId, socket.id) });
    _loungePush(roomId);
  });

  socket.on('lounge:stand', function(_d, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId) return done({ ok: false, error: 'Not in a room' });
    var t = lounge.stand(roomId, socket.id);
    if (t) socket.leave(_loungeChannel(roomId, t));
    done({ ok: true });
    if (t) _loungePush(roomId);
  });

  socket.on('lounge:say', function(d, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId || !d) return done({ ok: false, error: 'Not in a room' });
    if (!_loungeSignedIn()) return done({ ok: false, error: 'Sign in to chat' });
    var t = Date.now();
    if (t - _loungeLast < 700) return done({ ok: false, error: 'Slow down a little' });
    _loungeLast = t;
    if (safety.isMuted(roomId, socket.data.userId)) return done({ ok: false, error: 'You are muted in this room' });
    var text = String(d.text || '').slice(0, 300);
    var sg = safetyLib.guardSecrets(text);
    if (sg.hidden) {
      text = sg.text;
      socket.emit('chat-guarded', { kinds: ['secret'] });
      safety.audit(socket.data.userId, 'chat_guard', socket.data.userId, roomId, 'lounge:secret');
      if (!text.replace(/\[[^\]]+\]/g, '').trim()) return done({ ok: false, error: 'Message removed: it looked like a key' });
    }
    if (!hostControls.canControl(socket.data.role)) {
      var g = safetyLib.guardChat(text);
      if (g.redacted.length) {
        text = g.text;
        socket.emit('chat-guarded', { kinds: g.redacted });
        safety.audit(socket.data.userId, 'chat_guard', socket.data.userId, roomId, 'lounge:' + g.redacted.join(','));
        if (!text.replace(/\[[^\]]+\]/g, '').trim()) return done({ ok: false, error: 'Message removed' });
      }
    }
    var r = lounge.say(roomId, _loungeWho(), text);
    if (!r.ok) return done(r);
    io.to(_loungeChannel(roomId, r.tableId)).emit('lounge:msg', Object.assign({ tableId: r.tableId }, r.message));
    done({ ok: true });
  });

  // ⏱ Mix everyone seated across the tables now.
  socket.on('lounge:shuffle', function(_d, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId) return done({ ok: false, error: 'Not in a room' });
    if (!hostControls.canControl(socket.data.role)) return done({ ok: false, error: 'Only the crew can do that' });
    var r = _loungeShuffle(roomId);
    done(r.ok ? { ok: true, moved: r.moves.length } : r);
  });

  // ⏱ Start rounds { minutes, rounds, shuffle } or stop them ({ stop: true }).
  socket.on('lounge:round', function(d, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId) return done({ ok: false, error: 'Not in a room' });
    if (!hostControls.canControl(socket.data.role)) return done({ ok: false, error: 'Only the crew can do that' });
    if (d && d.stop) { _loungeStopRound(roomId); done({ ok: true }); return _loungePush(roomId); }
    var r = lounge.setRound(roomId, { minutes: d && d.minutes, rounds: d && d.rounds, shuffle: !!(d && d.shuffle) });
    if (!r.ok) return done(r);
    _loungeArm(roomId);
    done({ ok: true, round: r.round });
    _loungePush(roomId);
  });

  // One line to every table (empty clears it).
  socket.on('lounge:announce', function(d, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId) return done({ ok: false, error: 'Not in a room' });
    if (!hostControls.canControl(socket.data.role)) return done({ ok: false, error: 'Only the crew can do that' });
    var a = lounge.announce(roomId, socket.data.username, d && d.text);
    done({ ok: true, announce: a });
    io.to(roomId).emit('lounge:announce', a);
  });

  // "Mute this device": one of my own other devices, or (crew) one of a
  // guest's devices. Tells that connection to turn its mic off; the crew's
  // hard mute (mute-guest) stays the enforced one.
  socket.on('presence:mute-device', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    var room = roomId && rooms.get(roomId);
    if (!room || !data) return done({ ok: false, error: 'Not in a room' });
    var targetUser = String(data.userId || '');
    var key = String(data.key || '');
    if (!/^[0-9a-f]{10}$/.test(key) || !hostControls.isTargetId(targetUser)) return done({ ok: false, error: 'Unknown device' });
    var me = String(socket.data.guestId || socket.data.userId || '');
    var own = targetUser === me;
    if (!own && !_canHostMute(room, targetUser)) return done({ ok: false, error: 'Not allowed' });
    var sid = presence.findSocket(roomId, targetUser, key);
    if (!sid) return done({ ok: false, error: 'That device has left' });
    if (sid === socket.id) return done({ ok: false, error: 'Use your own mic button' });
    io.to(sid).emit('device-muted', { by: own ? null : (socket.data.username || 'Host') });
    done({ ok: true });
  });

  socket.on('presence:get', function(_data, ack) {
    if (typeof ack !== 'function' || !socket.data.roomId) return;
    ack({ users: presence.roster(socket.data.roomId), ts: Date.now(), myKey: presence.keyOf(socket.data.roomId, socket.id) });
  });

  // Snapshot of raised hands + locked-stage join requests for a host device
  // that connects late (phone remote, second laptop).
  socket.on('stage:queue-get', function(_data, ack) {
    if (typeof ack !== 'function') return;
    var roomId = socket.data.roomId;
    var r = socket.data.role;
    if (!roomId || (r !== 'host' && r !== 'owner' && r !== 'admin' && r !== 'cohost')) return ack({ ok: false, error: 'forbidden' });
    var toList = function(m) {
      var out = [];
      if (m) m.forEach(function(v, gid) { out.push({ guestId: gid, username: v.username || 'Guest', ts: v.ts || 0 }); });
      return out.slice(0, 100);
    };
    ack({ ok: true, hands: toList(roomRaisedHands.get(roomId)), requests: toList(pendingJoinRequests.get(roomId)) });
  });

  // ── Direct mode (lib/p2pRelay.js) ─────────────────────────────────────
  // Only people on camera publish; a watcher asks for one camera (p2p:want)
  // and the server allows that pair under the same rules as the media server
  // (backstage, after the show, relay privacy, a cap per camera). Set-up
  // messages (p2p:signal) are relayed only within allowed pairs.
  var _p2pRoom = function() { var r = socket.data.roomId && rooms.get(socket.data.roomId); return p2pRelay.isP2P(r) ? r : null; };
  var _p2pRate = function() {
    var now = Date.now(); var w = socket.data._p2pWin || (socket.data._p2pWin = { at: now, n: 0 });
    if (now - w.at > 10000) { w.at = now; w.n = 0; }
    return ++w.n <= 400;
  };
  socket.on('p2p:publish', function(data, ack) {
    var room = _p2pRoom(); var cb = typeof ack === 'function' ? ack : function() {};
    if (!room) return cb({ error: 'not-direct' });
    var g = room.guests.get(socket.id);
    if (!g || g.role === 'viewer' || socket.data.producer) return cb({ error: 'forbidden' });
    var added = p2pRelay.publish(room, socket.id, g.guestId, data && data.kinds);
    added.forEach(function(p) { emitAboutGuest(socket.data.roomId, room, g.guestId, 'new-producer', p); });
    cb({ ok: true, producers: added.map(function(p) { return p.producerId; }) });
  });
  socket.on('p2p:unpublish', function(data) {
    var room = _p2pRoom(); if (!room) return;
    p2pRelay.unpublish(room, socket.id, data && data.kinds).forEach(function(id) { io.to(socket.data.roomId).emit('producer-closed', { producerId: id }); });
  });
  socket.on('p2p:want', function(data, ack) {
    var room = _p2pRoom(); var cb = typeof ack === 'function' ? ack : function() {};
    if (!room) return cb({ error: 'not-direct' });
    if (!_p2pRate()) return cb({ error: 'rate' });
    var r = p2pRelay.want(room, socket.id, data && data.producerId, {
      canReceive: function(sid, uid) { return backstage.canReceive(room, sid, uid); },
      onStage: function(sid) { return backstage.onStage(room, sid); },
      relay: !!require('./lib/turnCreds').credentials(process.env, 'probe'),
      env: process.env
    });
    if (!r.ok) return cb(r);
    io.to(r.pubSid).emit('p2p:want', { from: socket.id, relay: r.relay });
    cb({ ok: true, relay: r.relay });
  });
  socket.on('p2p:signal', function(data) {
    var room = _p2pRoom(); if (!room || !data || typeof data.to !== 'string') return;
    if (!_p2pRate()) return;
    var peer = io.sockets.sockets.get(data.to);
    if (!peer || peer.data.roomId !== socket.data.roomId) return;
    if (!p2pRelay.maySignal(room, socket.id, data.to, data.data)) return;
    peer.emit('p2p:signal', { from: socket.id, data: data.data });
  });

  // TURN for the media transports (lib/turnCreds.js). Any connected socket,
  // signed in or not: viewers behind strict firewalls need it to watch.
  socket.on('turn-credentials', function(_d, ack) {
    if (typeof ack !== 'function') return;
    var nowMs = Date.now();
    if (nowMs - (socket.data._turnAt || 0) < 2000) return ack({ ok: false, error: 'rate' });
    socket.data._turnAt = nowMs;
    var c = require('./lib/turnCreds').credentials(process.env, socket.data.userId || socket.id);
    ack(c ? { ok: true, iceServers: c.iceServers, expiresAt: c.expiresAt } : { ok: false, error: 'not-configured' });
  });

  // ── Phase 3: Guest Destinations (co-streaming) ───────────────────────
  socket.on('costream:list', function(_data, ack) {
    if (typeof ack !== 'function') return;
    var roomId = socket.data.roomId;
    if (!roomId) return ack({ ok: false, error: 'not-in-room' });
    var room = rooms.get(roomId);
    var uid = String(socket.data.userId || '');
    var saved = [];
    if (stageQueue.isUserId(uid)) {
      try {
        saved = vault.listGuestKeyMeta(uid)
          .filter(function(k) { return k.destId.indexOf('costream:') === 0; })
          .map(function(k) { return k.destId.slice(9); });
      } catch (e) { saved = []; }
    }
    var cs = roomState.get(roomId, 'coStream').value;
    ack({
      ok: true,
      live: !!(room && room.isLive),
      programFeed: _programFeedOn(roomId),
      programSource: bridge.isBridged(roomId) ? (room ? (room.programSource || null) : null) : (_programFeedOn(roomId) ? 'encoder' : null),
      allowed: cs !== false,
      saved: saved,
      sessions: (HOST_ROLES[socket.data.role] ? guestFanout.list(roomId) : guestFanout.list(roomId, uid)).map(function(x) { return x.userId === uid ? x : Object.assign({}, x, { ingest: null }); }),
      limits: { perGuest: guestFanout.MAX_PER_GUEST, perRoom: guestFanout.MAX_PER_ROOM }
    });
  });

  socket.on('costream:start', async function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    var uid = String(socket.data.userId || '');
    if (!roomId) return done({ ok: false, error: 'not-in-room' });
    if (!stageQueue.isUserId(uid)) return done({ ok: false, error: 'sign-in-required' });
    var room = rooms.get(roomId);
    if (!room || !room.isLive) return done({ ok: false, error: 'not-live' });
    if (!HOST_ROLES[socket.data.role] && !stageQueue.isOnStage(room, uid)) return done({ ok: false, error: 'not-on-stage' });
    if (roomState.get(roomId, 'coStream').value === false) return done({ ok: false, error: 'disabled-by-host' });
    if (!_programFeedOn(roomId)) return done({ ok: false, error: 'no-program-feed' });
    var now = Date.now();
    if (now - (costreamThrottle.get(socket.id) || 0) < 3000) return done({ ok: false, error: 'rate' });
    costreamThrottle.set(socket.id, now);

    var list = data && Array.isArray(data.destinations) ? data.destinations.slice(0, guestFanout.MAX_PER_GUEST) : [];
    var resolved = [];
    for (var i = 0; i < list.length; i++) {
      var d = list[i] || {};
      var platform = String(d.platform || '');
      var dest = { platform: platform, streamKey: d.streamKey, rtmpUrl: d.rtmpUrl };
      var vaultId = 'costream:' + platform;
      if (d.useSaved) {
        var stored = null;
        try { stored = vault.getDecryptedKey(uid, vaultId); } catch (e) { stored = null; }
        if (!stored) return done({ ok: false, error: 'no-saved-key', platform: platform });
        if (platform === 'custom') {
          try { var sj = JSON.parse(stored); dest.rtmpUrl = sj.url; dest.streamKey = sj.key; } catch (e) { return done({ ok: false, error: 'no-saved-key', platform: platform }); }
        } else {
          dest.streamKey = stored;
        }
      }
      var r = guestFanout.resolveDest(dest, { allowHosts: COSTREAM_TEST_HOSTS });
      if (!r.ok) return done({ ok: false, error: r.error, platform: platform });
      // Every address the name resolves to must be public (no SSRF into the VPS).
      if (r.host && COSTREAM_TEST_HOSTS.indexOf(r.host) === -1 && !(await require('./lib/guestFanout').isPublicHost(r.host))) {
        return done({ ok: false, error: 'bad-url', platform: platform });
      }
      var sealed = !!d.useSaved;
      if (d.remember && !d.useSaved) {
        try { vault.saveKey(uid, vaultId, platform === 'custom' ? JSON.stringify({ url: dest.rtmpUrl, key: dest.streamKey }) : String(dest.streamKey)); sealed = true; }
        catch (e) { logger.warn('[costream] could not save key to vault: ' + e.message); }
      }
      resolved.push({ platform: platform, url: r.url, ingest: r.ingest, label: r.label, sealed: sealed });
    }
    // Room may have ended while we awaited DNS.
    if (!rooms.has(roomId) || !rooms.get(roomId).isLive) return done({ ok: false, error: 'not-live' });
    done(guestFanout.start(roomId, uid, socket.data.username, resolved));
  });

  // Pre-flight check of one channel before going live (see guestFanout.checkDest):
  // key shape, server URL and that the platform's server answers. Works
  // before the show is live; nothing is sent to the platform.
  socket.on('costream:check', async function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var uid = String(socket.data.userId || '');
    if (!socket.data.roomId) return done({ ok: false, error: 'not-in-room' });
    if (!stageQueue.isUserId(uid)) return done({ ok: false, error: 'sign-in-required' });
    var now = Date.now();
    if (now - (costreamCheckThrottle.get(socket.id) || 0) < 3000) return done({ ok: false, error: 'rate' });
    costreamCheckThrottle.set(socket.id, now);
    if (costreamCheckThrottle.size > 5000) costreamCheckThrottle.delete(costreamCheckThrottle.keys().next().value);
    var d = data || {};
    var platform = String(d.platform || '');
    var dest = { platform: platform, streamKey: d.streamKey, rtmpUrl: d.rtmpUrl };
    if (d.useSaved) {
      var stored = null;
      try { stored = vault.getDecryptedKey(uid, 'costream:' + platform); } catch (e) { stored = null; }
      if (!stored) return done({ ok: false, error: 'no-saved-key' });
      if (platform === 'custom') {
        try { var sj = JSON.parse(stored); dest.rtmpUrl = sj.url; dest.streamKey = sj.key; } catch (e) { return done({ ok: false, error: 'no-saved-key' }); }
      } else dest.streamKey = stored;
    }
    var res;
    try { res = await require('./lib/guestFanout').checkDest(dest, { allowHosts: COSTREAM_TEST_HOSTS }); }
    catch (e) { logger.warn('[costream] check failed: ' + e.message); res = { ok: false, error: 'timeout' }; }
    done(Object.assign({ platform: platform }, res));
  });

  socket.on('costream:stop', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId) return done({ ok: false, error: 'not-in-room' });
    var uid = String(socket.data.userId || '');
    // Hosts may stop anyone's co-stream (e.g. a guest misbehaving).
    var target = data && data.userId && HOST_ROLES[socket.data.role] ? String(data.userId) : uid;
    if (target.indexOf('loan:') === 0) { channelLend.decide(roomId, target.slice(5), false); }
    var id = data && typeof data.id === 'string' ? data.id : null;
    done({ ok: true, stopped: guestFanout.stop(roomId, target, id, target === uid ? 'stopped' : 'stopped by host') });
  });

  socket.on('costream:forget', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var uid = String(socket.data.userId || '');
    var platform = String((data && data.platform) || '');
    if (!stageQueue.isUserId(uid) || !guestFanout.PLATFORMS[platform]) return done({ ok: false });
    try { vault.deleteKey(uid, 'costream:' + platform); } catch (e) {}
    // Deleting the key ends every loan of it, wherever it was lent.
    try { channelLend.revokePlatform(uid, platform).forEach(function(l) { _endLoan(l.roomId, l.id); emitLoans(l.roomId); }); } catch (e) {}
    done({ ok: true });
  });

  // ── Channel lending (lib/channelLend.js): host, co-host, room/panel admin only ──
  function _lendGate() {
    var roomId = socket.data.roomId;
    var uid = String(socket.data.userId || '');
    if (!roomId) return { error: 'not-in-room' };
    if (!stageQueue.isUserId(uid)) return { error: 'sign-in-required' };
    if (!HOST_ROLES[socket.data.role]) return { error: 'crew-only' };
    return { roomId: roomId, uid: uid };
  }
  function _lendRate() {
    var t = Date.now();
    if (t - (lendThrottle.get(socket.id) || 0) < 1500) return true;
    lendThrottle.set(socket.id, t);
    if (lendThrottle.size > 5000) lendThrottle.delete(lendThrottle.keys().next().value);
    return false;
  }
  socket.on('lend:list', function(_d, ack) {
    if (typeof ack !== 'function') return;
    var g = _lendGate();
    if (g.error) return ack({ ok: false, error: g.error });
    var saved = [];
    try { saved = vault.listGuestKeyMeta(g.uid).filter(function(k) { return k.destId.indexOf('costream:') === 0; }).map(function(k) { return k.destId.slice(9); }); } catch (e) { saved = []; }
    var loans = channelLend.forRoom(g.roomId).map(function(l) {
      var sess = guestFanout.list(g.roomId, 'loan:' + l.id)[0];
      return Object.assign(l, { mine: l.lenderId === g.uid, lenderId: undefined, sending: sess ? { status: sess.status, liveAt: sess.liveAt, restarts: sess.restarts } : null });
    });
    ack({ ok: true, saved: saved, loans: loans, limits: { perLender: channelLend.MAX_PER_LENDER, perRoom: channelLend.MAX_PER_ROOM } });
  });
  // Lend one of my channels: a saved one, or a key pasted once (sealed into MY vault, never shown again).
  socket.on('lend:offer', async function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var g = _lendGate();
    if (g.error) return done({ ok: false, error: g.error });
    if (_lendRate()) return done({ ok: false, error: 'rate' });
    if (roomState.get(g.roomId, 'coStream').value === false) return done({ ok: false, error: 'disabled-by-host' });
    var d = data || {};
    var platform = String(d.platform || '');
    if (!guestFanout.PLATFORMS[platform]) return done({ ok: false, error: 'unknown-platform' });
    if (!d.useSaved) {
      var dest = { platform: platform, streamKey: d.streamKey, rtmpUrl: d.rtmpUrl };
      var r = guestFanout.resolveDest(dest, { allowHosts: COSTREAM_TEST_HOSTS });
      if (!r.ok) return done({ ok: false, error: r.error });
      if (r.host && COSTREAM_TEST_HOSTS.indexOf(r.host) === -1 && !(await require('./lib/guestFanout').isPublicHost(r.host))) return done({ ok: false, error: 'bad-url' });
      try { vault.saveKey(g.uid, 'costream:' + platform, platform === 'custom' ? JSON.stringify({ url: dest.rtmpUrl, key: dest.streamKey }) : String(dest.streamKey)); }
      catch (e) { logger.warn('[lend] could not seal key: ' + e.message); return done({ ok: false, error: 'vault' }); }
    } else {
      var has = false;
      try { has = vault.hasKey(g.uid, 'costream:' + platform); } catch (e) { has = false; }
      if (!has) return done({ ok: false, error: 'no-saved-key' });
    }
    // Already sending this channel myself from the stage: two pushes to one key would fight.
    if (guestFanout.list(g.roomId, g.uid).some(function(x) { return x.platform === platform && x.status !== 'ended' && x.status !== 'failed'; })) return done({ ok: false, error: 'already-streaming' });
    var res = channelLend.offer(g.roomId, g.uid, { lenderName: socket.data.username, platform: platform, autoApprove: true });
    if (!res.ok) return done(res);
    logger.info('[lend] channel lent', { roomId: g.roomId, platform: platform });
    done({ ok: true, loan: Object.assign({}, res.loan, { lenderId: undefined, mine: true }) });
    emitLoans(g.roomId);
    syncLoans(g.roomId);
  });
  // Lender: take it back. Other crew: remove it from this show. Either way it stops now.
  socket.on('lend:end', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var g = _lendGate();
    if (g.error) return done({ ok: false, error: g.error });
    var id = data && typeof data.id === 'string' ? data.id : '';
    var l = channelLend.get(id);
    if (!l || l.roomId !== g.roomId) return done({ ok: false, error: 'not-found' });
    var res = l.lenderId === g.uid ? channelLend.revoke(g.uid, id) : channelLend.decide(g.roomId, id, false);
    if (!res.ok) return done(res);
    _endLoan(g.roomId, id);
    done({ ok: true });
    emitLoans(g.roomId);
  });

  // ── AI key lending (lib/aiKeyLend.js): host, co-host, room/panel admin only ──
  function _aiView(roomId, uid) {
    return aiKeys.forRoom(roomId).map(function(l) { return Object.assign(l, { mine: l.lenderId === uid, lenderId: undefined }); });
  }
  function emitAiKeys(roomId) {
    _roomCrew(roomId).forEach(function(s) { s.emit('aikey:room', { roomId: roomId, loans: _aiView(roomId, String(s.data.userId)) }); });
  }
  socket.on('aikey:list', function(_d, ack) {
    if (typeof ack !== 'function') return;
    var g = _lendGate();
    if (g.error) return ack({ ok: false, error: g.error });
    var serverHas = {};
    Object.keys(aiKeys.PROVIDERS).forEach(function(p) { serverHas[p] = !!process.env[aiKeys.PROVIDERS[p].env]; });
    ack({ ok: true, saved: aiKeys.saved(g.uid), loans: _aiView(g.roomId, g.uid), serverHas: serverHas, features: aiKeys.FEATURES });
  });
  socket.on('aikey:offer', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var g = _lendGate();
    if (g.error) return done({ ok: false, error: g.error });
    if (_lendRate()) return done({ ok: false, error: 'rate' });
    var d = data || {};
    var provider = String(d.provider || '');
    if (!aiKeys.PROVIDERS[provider]) return done({ ok: false, error: 'unknown-provider' });
    if (d.apiKey) {
      try { aiKeys.seal(g.uid, provider, d.apiKey); }
      catch (e) { return done({ ok: false, error: 'bad-key', message: e.status === 400 ? e.message : 'Couldn\u2019t seal the key.' }); }
    } else if (!aiKeys.hasSaved(g.uid, provider)) return done({ ok: false, error: 'no-saved-key' });
    var res = aiKeys.offer(g.roomId, g.uid, { lenderName: socket.data.username, platform: provider, autoApprove: true, allow: Array.isArray(d.allow) ? d.allow : null, maxUses: d.maxUses });
    if (!res.ok) return done(res);
    logger.info('[aikey] key lent', { roomId: g.roomId, provider: provider });
    done({ ok: true });
    emitAiKeys(g.roomId);
  });
  // The lender changes what their lent key may be used for, or its use limit.
  socket.on('aikey:rules', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var g = _lendGate();
    if (g.error) return done({ ok: false, error: g.error });
    // Cheap to change: a lighter limit than lending, so quick taps on the chips work.
    var _rt = Date.now();
    if (_rt - (socket.data._rulesAt || 0) < 250) return done({ ok: false, error: 'rate' });
    socket.data._rulesAt = _rt;
    var d = data || {};
    var l = aiKeys.get(String(d.id || ''));
    if (!l || l.roomId !== g.roomId) return done({ ok: false, error: 'not-found' });
    var rules = {};
    if ('allow' in d) rules.allow = Array.isArray(d.allow) ? d.allow : null;
    if ('maxUses' in d) rules.maxUses = d.maxUses;
    var res = aiKeys.setRules(g.uid, l.id, rules);
    if (!res.ok) return done(res);
    done({ ok: true, loan: Object.assign({}, res.loan, { lenderId: undefined, mine: true }) });
    emitAiKeys(g.roomId);
  });
  socket.on('aikey:end', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var g = _lendGate();
    if (g.error) return done({ ok: false, error: g.error });
    var id = data && typeof data.id === 'string' ? data.id : '';
    var l = aiKeys.get(id);
    if (!l || l.roomId !== g.roomId) return done({ ok: false, error: 'not-found' });
    var res = l.lenderId === g.uid ? aiKeys.revoke(g.uid, id) : aiKeys.decide(g.roomId, id, false);
    if (!res.ok) return done(res);
    done({ ok: true });
    emitAiKeys(g.roomId);
  });
  socket.on('aikey:forget', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var uid = String(socket.data.userId || '');
    var provider = String((data && data.provider) || '');
    if (!stageQueue.isUserId(uid) || !aiKeys.PROVIDERS[provider]) return done({ ok: false });
    aiKeys.forget(uid, provider).forEach(function(l) { emitAiKeys(l.roomId); });
    done({ ok: true });
  });

  // ── Phase 2: TV / big-screen pairing codes ────────────────────────────
  socket.on('display:pair-create', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    var r = socket.data.role;
    if (!roomId || (r !== 'host' && r !== 'owner' && r !== 'admin' && r !== 'cohost')) return done({ ok: false, error: 'forbidden' });
    done(displayPairing.create(roomId, String(socket.data.guestId || socket.data.userId || socket.id), data && data.view));
  });

  socket.on('display:pair-claim', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    // Trust nginx's X-Real-IP only when the connection really comes from nginx.
    var _peer = String(socket.handshake.address || '');
    var _viaProxy = /^(::1|127\.|::ffff:127\.)/.test(_peer);
    var ip = (_viaProxy && socket.handshake.headers['x-real-ip']) || _peer || 'unknown';
    var now = Date.now();
    var lim = pairClaimLimit.get(ip);
    if (!lim || now - lim.since > 600000) { lim = { n: 0, since: now }; pairClaimLimit.set(ip, lim); }
    if (pairClaimLimit.size > 10000) pairClaimLimit.clear();
    lim.n += 1;
    if (lim.n > 10) return done({ ok: false, error: 'rate' });
    done(displayPairing.claim(data && data.code));
  });

  socket.on('ping-presence', function() {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    var room = rooms.get(roomId);
    if (room) room.presence.set(socket.id, Date.now());
  });

  // ── get-rtp-capabilities ───────────────────────────────────────────────
  socket.on('get-rtp-capabilities', function(data, ack) {
    var roomId = socket.data.roomId;
    if (!roomId) {
      if (ack) ack({ error: 'Must join room first' });
      return;
    }
    try {
      var caps = mediasoup.getRouterRtpCapabilities(roomId);
      if (ack) ack({ routerRtpCapabilities: caps });
      else io.to(socket.id).emit('rtp-capabilities', { routerRtpCapabilities: caps });
    } catch (err) {
      logger.error('[get-rtp-capabilities] ' + err.message);
      if (ack) ack({ error: 'Failed to get capabilities' });
    }
  });

  // ── create-transport ──────────────────────────────────────────────────
  // Called by mediasoup-client after loading device RTP capabilities
  // The HLS feed didn't start for this viewer: let them connect directly.
  socket.on('audience-fallback', function(data, ack) {
    if (!socket.data.watchHls) { if (ack) ack({ ok: true }); return; }
    socket.data.watchHls = false;
    socket.data.audienceFallback = true;
    logger.info('[audience] HLS fallback to direct', { roomId: socket.data.roomId });
    if (ack) ack({ ok: true });
  });

  socket.on('create-transport', function(data, ack) {
    var roomId = socket.data.roomId;
    if (!roomId) {
      if (ack) ack({ error: 'Must join room before creating transport' });
      return;
    }
    var _participantRoles = ['host', 'guest', 'cohost', 'owner', 'admin'];
    var _direction = data && data.direction;
    // Viewers (and other non-participant roles) may create recv-only transports so they
    // can subscribe to producers and see the video grid. Send transports are participant-only.
    if (!_participantRoles.includes(socket.data.role)) {
      // Watching the HLS feed (big crowd): no media-server connection.
      if (socket.data.watchHls) { if (ack) ack({ error: 'watching_hls' }); return; }
      // An Audio Stage speaker may send their mic (produce checks it's audio only).
      var _ctStageSpk = audioStage.findSpeaker(stageRooms.get(socket.data.stageRoomId || roomId), socket.data.userId);
      if (_direction !== 'recv' && !_ctStageSpk) {
        if (ack) ack({ error: 'forbidden' });
        return;
      }
    }
    // Nobody sends audio/video without passing the 21+ check (covers host,
    // co-host, stage guests and panel seats, however they got their role).
    if (_direction !== 'recv') {
      var _ctBlock = _broadcastBlock(socket.data.userId);
      if (_ctBlock) {
        if (ack) ack({ error: 'You must be 21 or older to go on camera', ageRequired: 21, reason: _ctBlock });
        return;
      }
    }
    mediasoup.createWebRtcTransport(roomId)
      .then(function(transport) {
        if (!socket.data.ownedTransportIds) socket.data.ownedTransportIds = [];
        socket.data.ownedTransportIds.push(transport.params.id);
        if (ack) ack(transport.params);
      })
      .catch(function(err) {
        logger.error('[create-transport] ' + err.message);
        if (ack) ack({ error: 'Failed to create transport' });
      });
  });

  // ── transport-connect ──────────────────────────────────────────────────
  socket.on('transport-connect', function(data, ack) {
    if (!data) { if (ack) ack({ error: 'data required' }); return; }
    var transportId    = data.transportId;
    var dtlsParameters = data.dtlsParameters;

    if (!transportId || !dtlsParameters) {
      if (ack) ack({ error: 'transportId and dtlsParameters required' });
      return;
    }
    if (!socket.data.ownedTransportIds || !socket.data.ownedTransportIds.includes(transportId)) {
      if (ack) ack({ error: 'forbidden' });
      return;
    }

    mediasoup.connectTransport(transportId, dtlsParameters)
      .then(function() {
        if (ack) ack({ connected: true });
      })
      .catch(function(err) {
        logger.error('[transport-connect] ' + err.message);
        if (ack) ack({ error: 'Transport connection failed' });
      });
  });

  // ── close-transport ────────────────────────────────────────────────────
  // ── restart-ice ────────────────────────────────────────────────────────
  // Called by the client when its WebRTC transport enters 'disconnected' state to
  // trigger an ICE restart — much faster than a full transport teardown/reconnect.
  // Server re-generates ICE credentials; client re-runs candidate gathering using them.
  socket.on('restart-ice', function(data, ack) {
    if (!data || !data.transportId) { if (ack) ack({ error: 'transportId required' }); return; }
    var tid = data.transportId;
    if (!socket.data.ownedTransportIds || !socket.data.ownedTransportIds.includes(tid)) {
      if (ack) ack({ error: 'forbidden' });
      return;
    }
    mediasoup.restartTransportIce(tid)
      .then(function(iceParameters) { if (ack) ack({ iceParameters: iceParameters }); })
      .catch(function(err) { if (ack) ack({ error: err.message }); });
  });

  // Client emits this before reconnecting (same socket) to free the old server-side
  // transport and its UDP port allocation. Only the owning socket may close its transport.
  socket.on('close-transport', function(data) {
    if (!data || !data.transportId) return;
    var tid = data.transportId;
    if (!socket.data.ownedTransportIds || !socket.data.ownedTransportIds.includes(tid)) return;
    mediasoup.closeTransport(tid);
    socket.data.ownedTransportIds = socket.data.ownedTransportIds.filter(function(id) { return id !== tid; });
  });

  // ── produce ────────────────────────────────────────────────────────────
  var _participantRoles_produce = { host: 1, guest: 1, cohost: 1, owner: 1, admin: 1 };
  socket.on('produce', function(data, ack) {
    if (!data) { if (ack) ack({ error: 'data required' }); return; }
    var transportId    = data.transportId;
    var rtpParameters  = data.rtpParameters;
    var kind           = data.kind;
    var guestId        = socket.data.guestId;
    var roomId         = socket.data.roomId;

    if (!transportId || !rtpParameters || !kind) {
      if (ack) ack({ error: 'transportId, rtpParameters and kind required' });
      return;
    }
    if (!guestId) {
      if (ack) ack({ error: 'Not a guest — cannot produce' });
      return;
    }
    if (!socket.data.ownedTransportIds || !socket.data.ownedTransportIds.includes(transportId)) {
      if (ack) ack({ error: 'forbidden' });
      return;
    }
    // Producers run the show off camera: no camera, mic or screen from them.
    if (socket.data.producer) {
      if (ack) ack({ error: 'Producers stay off camera' });
      return;
    }

    // Sanitize appData — only allow known safe fields
    var rawAppData = data.appData && typeof data.appData === 'object' ? data.appData : {};

    // Audio Stage mic: speakers only, audio only, heard by the stage's listeners.
    var _pStageRoom = socket.data.stageRoomId || roomId;
    var _pStage = stageRooms.get(_pStageRoom);
    if (rawAppData.source === audioStage.SOURCE) {
      if (!audioStage.mayProduce(_pStage, socket.data.userId, kind)) {
        if (ack) ack({ error: 'forbidden' });
        return;
      }
      mediasoup.createProducer(transportId, rtpParameters, kind, guestId, { source: audioStage.SOURCE })
        .then(function(result) {
          var pid = result.producerId;
          producerOwners.set(pid, guestId);
          if (!socket.data.ownedProducerIds) socket.data.ownedProducerIds = [];
          socket.data.ownedProducerIds.push(pid);
          var stageNow = stageRooms.get(_pStageRoom);
          if (!audioStage.findSpeaker(stageNow, socket.data.userId)) {
            // Demoted while the mic was starting.
            producerOwners.delete(pid);
            mediasoup.closeProducer(pid);
            if (ack) ack({ error: 'forbidden' });
            return;
          }
          var old = audioStage.setProducer(stageNow, socket.data.userId, pid);
          if (old) { producerOwners.delete(old); mediasoup.closeProducer(old); }
          io.to(_pStageRoom).emit('audio-stage-update', { speakers: _stagePublic(stageNow.speakers), listeners: _stagePublic(stageNow.listeners) });
          if (ack) ack({ producerId: pid });
        })
        .catch(function(err) {
          logger.error('[produce] audio-stage ' + err.message);
          if (ack) ack({ error: 'Failed to produce' });
        });
      return;
    }
    // Everything else needs a seat (an Audio Stage speaker's send transport is for their mic only).
    if (!_participantRoles_produce[socket.data.role]) {
      if (ack) ack({ error: 'forbidden' });
      return;
    }
    var safeAppData = rawAppData.source === 'screen' ? { source: 'screen' } : {};
    var _isProgram = rawAppData.source === 'program' && HOST_ROLES[socket.data.role];
    if (_isProgram) safeAppData = { source: 'program' };
    // Audio Pro mic (frontend/src/audioPro.js): stereo, high bitrate. Shown to the host in the roster.
    if (kind === 'audio' && !_isProgram && rawAppData.audioPro === true) safeAppData = { audioPro: true };

    mediasoup.createProducer(transportId, rtpParameters, kind, guestId, safeAppData)
      .then(function(result) {
        var producerId = result.producerId;

        // Track producer ownership for close/pause/resume guards
        producerOwners.set(producerId, guestId);
        // Launch checklist: 2+ cameras live on one stage (counts only).
        if (kind === 'video' && !_isProgram && safeAppData.source !== 'screen' && roomId) {
          if (_launchCams.size > 500) _launchCams.clear();
          var _cams = _launchCams.get(roomId) || new Set();
          _cams.add(socket.id); _launchCams.set(roomId, _cams);
          var _lRoom = rooms.get(roomId);
          var _liveCams = 0; _cams.forEach(function(sid) { if (_lRoom && _lRoom.guests && _lRoom.guests.has(sid)) _liveCams++; else _cams.delete(sid); });
          if (_liveCams >= 2) launchChecklist.note('multi-camera', _liveCams);
        }
        if (!socket.data.ownedProducerIds) socket.data.ownedProducerIds = [];
        socket.data.ownedProducerIds.push(producerId);

        // The program composite is for the RTMP bridge only: never a tile.
        if (_isProgram) {
          if (roomId) refreshBridge(roomId);
          if (ack) ack({ producerId: producerId });
          return;
        }

        if (kind === 'audio' && roomId && rooms.has(roomId)) {
          var _apRoom = rooms.get(roomId);
          if (!_apRoom.audioPro) _apRoom.audioPro = new Set();
          var _apWas = _apRoom.audioPro.has(guestId);
          if (safeAppData.audioPro) _apRoom.audioPro.add(guestId); else _apRoom.audioPro.delete(guestId);
          if (_apWas !== !!safeAppData.audioPro) emitRoster(roomId, _apRoom);
        }
        // Per-guest recording picks up the new camera/mic (on-air only).
        if (roomId && iso.isActive(roomId) && !backstage.isBackstage(rooms.get(roomId), guestId)) {
          iso.ensureGuest(roomId, guestId, socket.data.username);
        }
        // A host-muted guest's new mic starts paused.
        if (kind === 'audio' && hostControls.isHostMuted(rooms.get(roomId), guestId)) {
          mediasoup.pauseProducer(producerId);
          socket.emit('host-mute-locked', { guestId: guestId });
        }
        maybeRefreshForHost(roomId, guestId);
        // Notify everyone in the room about the new producer
        if (roomId) {
          emitAboutGuest(roomId, rooms.get(roomId), guestId, 'new-producer', {
            producerId: producerId,
            guestId:    guestId,
            kind:       kind,
            appData:    safeAppData
          });
        }

        if (ack) ack({ producerId: producerId });
      })
      .catch(function(err) {
        logger.error('[produce] ' + err.message);
        if (ack) ack({ error: 'Failed to produce' });
      });
  });

  // ── consume ────────────────────────────────────────────────────────────
  socket.on('consume', function(data, ack) {
    if (!data) { if (ack) ack({ error: 'data required' }); return; }
    var transportId    = data.transportId;
    var producerId     = data.producerId;
    var rtpCapabilities = data.rtpCapabilities;
    var roomId         = socket.data.roomId;

    if (!transportId || !producerId || !rtpCapabilities || !roomId) {
      if (ack) ack({ error: 'transportId, producerId, rtpCapabilities and roomId required' });
      return;
    }
    if (!socket.data.ownedTransportIds || !socket.data.ownedTransportIds.includes(transportId)) {
      if (ack) ack({ error: 'forbidden' });
      return;
    }

    // The program composite only feeds the RTMP bridge — never a client.
    var _cInfo = mediasoup.getProducerInfo(producerId);
    if (_cInfo && _cInfo.appData && _cInfo.appData.source === 'program') {
      if (ack) ack({ error: 'forbidden' });
      return;
    }
    var _cRoom = rooms.get(roomId);
    // END drops the room object while people are still connected: until it is
    // made again, only those on camera (by their role here) get the stage.
    if (_cInfo && !_cRoom && _showEndedRooms.has(roomId) && (!socket.data.role || socket.data.role === 'viewer')) {
      if (ack) ack({ error: 'forbidden' });
      return;
    }
    if (_cInfo && !backstage.canReceive(_cRoom, socket.id, _cInfo.guestId)) {
      if (ack) ack({ error: 'forbidden' });
      return;
    }

    mediasoup.createConsumer(roomId, transportId, producerId, rtpCapabilities)
      .then(function(result) {
        if (result.consumer && result.consumer.kind === 'video') {
          mediasoup.indexConsumerBySocket(socket.id, result.consumer.id);
          // Boost to layer 2 if this producer belongs to an active screen sharer
          var _producerGuestId = producerOwners.get(producerId);
          var _ss = screenShareState.get(roomId);
          if (_producerGuestId && _ss && _ss.userId === _producerGuestId) {
            result.consumer.setPreferredLayers({ spatialLayer: 2 }).catch(function() {});
          }
        }
        if (ack) ack(result.params);
      })
      .catch(function(err) {
        logger.error('[consume] ' + err.message);
        if (ack) ack({ error: 'Failed to consume' });
      });
  });

  // ── producer-closed ────────────────────────────────────────────────────
  socket.on('producer-closed', function(data) {
    if (!data) return;
    var producerId = data.producerId;
    var roomId     = socket.data.roomId;
    if (!producerId) return;
    if (producerOwners.get(producerId) !== socket.data.guestId) return;

    var _pcInfo = mediasoup.getProducerInfo ? (mediasoup.getProducerInfo(producerId) || {}) : {};
    var _pcProgram = _pcInfo.appData && _pcInfo.appData.source === 'program';
    producerOwners.delete(producerId);
    mediasoup.closeProducer(producerId);

    if (_pcProgram) { if (roomId) refreshBridge(roomId); return; }
    if (audioStage.isStageProducer(_pcInfo)) {
      var _pcStageId = socket.data.stageRoomId || roomId;
      var _pcStage = stageRooms.get(_pcStageId);
      if (audioStage.dropProducer(_pcStage, producerId)) {
        io.to(_pcStageId).emit('audio-stage-update', { speakers: _stagePublic(_pcStage.speakers), listeners: _stagePublic(_pcStage.listeners) });
      }
      return;
    }
    maybeRefreshForHost(roomId, socket.data.guestId);
    if (roomId) {
      io.to(roomId).emit('producer-closed', { producerId: producerId });
    }
  });

  // ── producer-pause ─────────────────────────────────────────────────────
  socket.on('producer-pause', function(data) {
    if (!data) return;
    var producerId = data.producerId;
    var roomId     = socket.data.roomId;
    if (!producerId) return;
    if (producerOwners.get(producerId) !== socket.data.guestId) return;
    mediasoup.pauseProducer(producerId);
    var _ppInfo = mediasoup.getProducerInfo(producerId) || {};
    if (roomId) io.to(roomId).emit('producer-paused', { producerId: producerId, kind: _ppInfo.kind || null, guestId: socket.data.guestId });
  });

  // ── producer-resume ────────────────────────────────────────────────────
  socket.on('producer-resume', function(data) {
    if (!data) return;
    var producerId = data.producerId;
    var roomId     = socket.data.roomId;
    if (!producerId) return;
    if (producerOwners.get(producerId) !== socket.data.guestId) return;
    var _prInfo = mediasoup.getProducerInfo(producerId) || {};
    if (_prInfo.kind === 'audio' && hostControls.isHostMuted(rooms.get(roomId), socket.data.guestId)) {
      socket.emit('host-mute-locked', { guestId: socket.data.guestId });
      return;
    }
    mediasoup.resumeProducer(producerId);
    if (roomId) io.to(roomId).emit('producer-resumed', { producerId: producerId, kind: _prInfo.kind || null, guestId: socket.data.guestId });
    // Unmuting is the guest answering: their raised hand comes down.
    if (_prInfo.kind === 'audio' && roomId) {
      var _prHands = roomRaisedHands.get(roomId);
      if (_prHands && _prHands.delete(socket.data.guestId)) {
        if (_prHands.size === 0) roomRaisedHands.delete(roomId);
        io.to(roomId).emit('hand-lower', { guestId: socket.data.guestId, reason: 'unmuted' });
      }
    }
  });

  // ── stage-invite ───────────────────────────────────────────────────────
  socket.on('stage-invite', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost' && socket.data.role !== 'owner' && socket.data.role !== 'admin') return;
    if (!data) return;
    var roomId  = socket.data.roomId;
    var guestId = String(data.guestId || '');
    if (!roomId || !stageQueue.isUserId(guestId)) return;
    var room = rooms.get(roomId);
    if (!room) return;
    if (_broadcastBlock(guestId)) { socket.emit('stage-join-failed', { guestId: guestId, reason: 'age_21' }); return; }
    // Record the invite: stage-invite-accept only works for someone actually invited.
    stageQueue.addInvite(room, guestId, Date.now());
    if (data.backstage) backstage.markInvite(room, guestId);
    else backstage.forget(room, guestId);
    var found = false;
    io.sockets.sockets.forEach(function(s) {
      if (s.data.userId === guestId && s.data.roomId === roomId) {
        s.emit('stage-invite-pending', {
          invitedBy: socket.data.username || 'Host',
          hostSocketId: socket.id,
          guestId: guestId,
        });
        found = true;
      }
    });
    if (!found) socket.emit('stage-join-failed', { guestId: guestId, reason: 'not_in_room' });
  });

  socket.on('stage-invite-all', function() {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost' && socket.data.role !== 'owner' && socket.data.role !== 'admin') return;
    var roomId = socket.data.roomId;
    if (!roomId) return;
    var room = rooms.get(roomId);
    if (!room) return;
    var _now = Date.now();
    io.sockets.sockets.forEach(function(s) {
      if (s.data.roomId === roomId && s.data.role === 'viewer' && s.id !== socket.id && stageQueue.isUserId(s.data.userId)) {
        stageQueue.addInvite(room, s.data.userId, _now);
        s.emit('stage-invite-pending', {
          invitedBy: socket.data.username || 'Host',
          hostSocketId: socket.id,
          guestId: s.data.userId,
        });
      }
    });
  });

  socket.on('stage-invite-accept', function(data) {
    var roomId  = socket.data.roomId;
    var guestId = socket.data.userId;
    if (!roomId || !stageQueue.isUserId(guestId)) return;
    var room = rooms.get(roomId);
    if (!room) return;
    // Only someone the host invited (within the last minute) can accept.
    if (!stageQueue.takeInvite(room, guestId, Date.now())) return;
    var _siBack = backstage.takeInvite(room, guestId) && !stageQueue.isOnStage(room, guestId);
    if (_siBack) backstage.set(room, guestId, true);
    var result = stageQueue.promote(_stageCtx, roomId, room, guestId);
    if (!result.ok && _siBack) backstage.set(room, guestId, false);
    var hostSock = data && data.hostSocketId ? io.sockets.sockets.get(data.hostSocketId) : null;
    if (!result.ok) {
      socket.emit('stage-join-denied', { guestId: guestId, reason: result.reason });
      if (hostSock) hostSock.emit('stage-join-failed', { guestId: guestId, reason: result.reason });
      return;
    }
    io.to(roomId).emit('stage-invite', { guestId: guestId, invitedBy: (data && data.hostSocketId) || '' });
    io.to(roomId).emit('hand-lower',   { guestId: guestId });
    if (hostSock) hostSock.emit('stage-invite-accepted', { username: socket.data.username || guestId });
    _auditRole(roomId, hostSock && CREW_ROLES[hostSock.data.role] ? hostSock : null, guestId, 'viewer', _siBack ? 'backstage' : 'stage');
  });

  socket.on('stage-invite-decline', function(data) {
    var guestId = socket.data.userId;
    if (!guestId || guestId.startsWith('anon')) return;
    if (data && data.hostSocketId) {
      var hostSock = io.sockets.sockets.get(data.hostSocketId);
      if (hostSock) hostSock.emit('stage-invite-declined', { username: socket.data.username || guestId });
    }
  });

  // ── pin-chat-message / unpin-chat-message ──────────────────────────────
  socket.on('pin-chat-message', function(data) {
    if (!_canModChat(socket)) return;
    var roomId = socket.data.roomId;
    if (!roomId || !data || !data.message) return;
    var _pcNow = Date.now();
    if (_pcNow - (pinChatThrottle.get(socket.id) || 0) < 3000) return;
    pinChatThrottle.set(socket.id, _pcNow);
    var pinned = {
      id:       String(data.id || ''),
      username: String(data.username || '').slice(0, 80),
      message:  String(data.message || '').slice(0, 300),
      ts:       data.ts || 0,
    };
    pinnedMessages.set(roomId, pinned);
    io.to(roomId).emit('chat-pinned', pinned);
    overlayFeed.publish(roomId, 'pin', pinned);
  });

  socket.on('unpin-chat-message', function() {
    if (!_canModChat(socket)) return;
    var roomId = socket.data.roomId;
    if (!roomId) return;
    pinnedMessages.delete(roomId);
    io.to(roomId).emit('chat-unpinned', {});
    overlayFeed.publish(roomId, 'unpin', {});
  });

  socket.on('chat-delete', function(data) {
    if (!_canModChat(socket)) return;
    var roomId = socket.data.roomId;
    if (!roomId || !data || !data.id) return;
    var _cdId = String(data.id);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(_cdId)) return;
    try {
      db.prepare('DELETE FROM chat_history WHERE id = ? AND room_id = ?').run(_cdId, roomId);
    } catch(e) {
      logger.warn('[chat-delete] DB error: ' + e.message);
      return; // don't broadcast deletion if DB write failed
    }
    io.to(roomId).emit('chat-deleted', { id: _cdId });
    overlayFeed.remove(roomId, _cdId);
    _auditTeamMod(socket, 'chat.message_deleted');
  });

  // ── set-slow-mode ──────────────────────────────────────────────────────
  socket.on('set-slow-mode', function(data) {
    if (!_canModChat(socket)) return;
    var roomId = socket.data.roomId;
    if (!roomId) return;
    var VALID = [0, 3, 5, 10, 30, 60];
    var sec = Number(data && data.seconds);
    if (!VALID.includes(sec)) sec = 0;
    slowModeSeconds.set(roomId, sec);
    io.to(roomId).emit('slow-mode-update', { seconds: sec });
  });

  // ── set-chat-paused ────────────────────────────────────────────────────
  // ⏸ Pause chat: only the crew and people on camera can write until it's
  // resumed. For a moment that needs quiet, or a pile-on.
  socket.on('set-chat-paused', function(data) {
    if (!_canModChat(socket)) return;
    var roomId = socket.data.roomId;
    if (!roomId) return;
    var on = !!(data && data.paused);
    if (on) chatPaused.add(roomId); else chatPaused.delete(roomId);
    io.to(roomId).emit('chat-paused-update', { paused: on });
    _auditTeamMod(socket, on ? 'chat.paused' : 'chat.resumed');
  });

  // ── room links (📎) ────────────────────────────────────────────────────
  // The crew pins up to 5 links for everyone (slides, sign-up form, merch).
  // Opened in a new tab with the real domain shown; never embedded.
  // ── 🤖 Autopilot in the room: the host sees what it did and can pause it ──
  socket.on('autopilot:state', function(data, ack) {
    var cb = typeof ack === 'function' ? ack : function() {};
    if (!_canModChat(socket) || !socket.data.roomId) return cb({ ok: false });
    cb({ ok: true, state: autopilot.showState(socket.data.roomId) });
  });
  // ➡️ The host sends the audience on to another live room (lib/roomSend.js).
  socket.on('room:send', function(data, ack) {
    var cb = typeof ack === 'function' ? ack : function() {};
    var r = socket.data.role, roomId = socket.data.roomId;
    if (!(r === 'host' || r === 'cohost' || r === 'owner') || !roomId) return cb({ ok: false, error: 'Only the host can send everyone' });
    var out = data && data.check ? roomSend.check(roomId, data.to) : roomSend.send(roomId, data && data.to, socket.data.username);
    if (out.ok && !(data && data.check)) _auditTeamMod(socket, 'room.sent');
    cb(out);
  });
  socket.on('autopilot:pause', function(data, ack) {
    var cb = typeof ack === 'function' ? ack : function() {};
    var r = socket.data.role;
    if (!(r === 'host' || r === 'cohost' || r === 'owner') || !socket.data.roomId) return cb({ ok: false, error: 'Only the host can pause Autopilot' });
    autopilot.pause(socket.data.roomId, !!(data && data.paused));
    cb({ ok: true, state: autopilot.showState(socket.data.roomId) });
  });

  // ── 🛍 Live shopping (lib/liveShop.js) ─────────────────────────────────
  socket.on('shop:get', function(data, ack) {
    var cb = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId) return cb({ ok: false });
    var out = { ok: true, shop: liveShop.view(roomId) };
    // The crew also gets the owner's product links to pick from.
    if (_canModChat(socket)) out.products = affiliates.linksFor(_whipHostOf(roomId), roomId, false);
    cb(out);
  });
  socket.on('shop:spotlight', function(data, ack) {
    var cb = typeof ack === 'function' ? ack : function() {};
    if (!_canModChat(socket)) return cb({ ok: false, error: 'Only the host and crew can show products' });
    var roomId = socket.data.roomId;
    if (!roomId) return cb({ ok: false, error: 'Not in a room' });
    var id = String((data && data.linkId) || '');
    var link = affiliates.linksFor(_whipHostOf(roomId), roomId, false).filter(function(l) { return l.id === id; })[0];
    var r = liveShop.spotlight(roomId, link, data && data.keyword);
    if (!r.ok) return cb(r);
    _shopRecord(roomId, link.id);  // the replay shows it from here
    io.to(roomId).emit('shop:update', liveShop.view(roomId));
    _auditTeamMod(socket, 'shop.spotlight');
    cb({ ok: true });
  });
  socket.on('shop:clear', function(data, ack) {
    var cb = typeof ack === 'function' ? ack : function() {};
    if (!_canModChat(socket) || !socket.data.roomId) return cb({ ok: false });
    if (liveShop.view(socket.data.roomId).now) _shopRecord(socket.data.roomId, '');
    liveShop.clearSpotlight(socket.data.roomId);
    io.to(socket.data.roomId).emit('shop:update', liveShop.view(socket.data.roomId));
    cb({ ok: true });
  });
  socket.on('shop:offer', function(data, ack) {
    var cb = typeof ack === 'function' ? ack : function() {};
    if (!_canModChat(socket)) return cb({ ok: false, error: 'Only the host and crew can set offers' });
    var roomId = socket.data.roomId;
    if (!roomId) return cb({ ok: false, error: 'Not in a room' });
    var r = data && data.clear ? liveShop.clearOffer(roomId) : liveShop.setOffer(roomId, data);
    if (!r.ok) return cb(r);
    io.to(roomId).emit('shop:update', liveShop.view(roomId));
    _auditTeamMod(socket, data && data.clear ? 'shop.offer-ended' : 'shop.offer');
    cb({ ok: true });
  });

  socket.on('room-link-add', function(data, ack) {
    var cb = typeof ack === 'function' ? ack : function() {};
    if (!_canModChat(socket)) return cb({ ok: false, error: 'Only the host and crew can pin links' });
    var roomId = socket.data.roomId;
    if (!roomId) return cb({ ok: false, error: 'Not in a room' });
    var r = roomLinks.add(roomId, data && data.title, data && data.url);
    if (!r.ok) return cb(r);
    io.to(roomId).emit('room-links-update', { links: r.links });
    _auditTeamMod(socket, 'link.pinned');
    cb({ ok: true });
  });
  socket.on('room-link-remove', function(data, ack) {
    var cb = typeof ack === 'function' ? ack : function() {};
    if (!_canModChat(socket)) return cb({ ok: false });
    var roomId = socket.data.roomId;
    if (!roomId) return cb({ ok: false });
    var r = roomLinks.remove(roomId, data && data.id);
    if (!r.ok) return cb(r);
    io.to(roomId).emit('room-links-update', { links: r.links });
    _auditTeamMod(socket, 'link.removed');
    cb({ ok: true });
  });

  // ── stage-remove ───────────────────────────────────────────────────────
  socket.on('stage-remove', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost' && socket.data.role !== 'owner' && socket.data.role !== 'admin') return;
    if (!data) return;
    var roomId  = socket.data.roomId;
    var guestId = String(data.guestId || '');
    if (!roomId || !stageQueue.isUserId(guestId)) return;
    var room = rooms.get(roomId);
    // Off stage for real: back to viewer, camera and mic closed.
    if (room) {
      backstage.forget(room, guestId);
      if (reconnectGrace.take(room, guestId)) emitRoster(roomId, room); // removed while reconnecting
      if (panelMode.isAsker(room, guestId)) _panelEndAsk(roomId, room, 'ended', guestId);
      stageQueue.demote(_stageCtx, roomId, room, guestId);
      if (panelMode.isOn(room)) _panelPush(roomId, room);
      // Taken off by the crew: they ask next time, even on an open stage.
      if (!room.stageRemoved) room.stageRemoved = new Set();
      room.stageRemoved.add(guestId);
    }
    guestFanout.stop(roomId, guestId, null, 'removed from stage');
    io.to(roomId).emit('stage-remove', { guestId: guestId });
    _auditRole(roomId, socket, guestId, 'stage', 'audience');
  });

  // ── leave-stage (self) ────────────────────────────────────────────────
  // "Leave room" on a device that's on camera. The socket stays connected
  // (the app keeps one connection), so without this the camera kept going
  // out to the room until the tab closed. Only THIS device steps down: the
  // same person on camera on another device stays on.
  socket.on('leave-stage', function(ack) {
    var done = function(r) { if (typeof ack === 'function') ack(r); };
    var roomId = socket.data.roomId;
    var room = roomId && rooms.get(roomId);
    var seat = room && room.guests.get(socket.id);
    if (!seat || seat.role === 'host') return done({ ok: false });
    var closed = stageLeave.closeOwnProducers(socket, {
      info: function(pid) { return mediasoup.getProducerInfo(pid); },
      close: function(pid) { producerOwners.delete(pid); mediasoup.closeProducer(pid); },
      isStage: function(i) { return audioStage.isStageProducer(i); }
    });
    closed.forEach(function(pid) { io.to(roomId).emit('producer-closed', { producerId: pid }); });
    if (p2pRelay.isP2P(room)) {
      var f = p2pRelay.forgetSocket(room, socket.id);
      f.removed.forEach(function(id) { io.to(roomId).emit('producer-closed', { producerId: id }); });
      f.peers.forEach(function(peer) { io.to(peer).emit('p2p:peer-left', { peer: socket.id }); });
    }
    var guestId = seat.guestId;
    // Co-hosts keep their role (the crew gave it); only their camera and mic stop.
    if (seat.role !== 'guest') { maybeRefreshForHost(roomId, guestId); return done({ ok: true, kept: seat.role }); }
    var stillOn = stageLeave.moveToViewers(room, socket);
    if (!stillOn) {
      if (room.stageApproved) room.stageApproved.delete(guestId);
      backstage.forget(room, guestId);
      if (panelMode.isAsker(room, guestId)) _panelEndAsk(roomId, room, 'ended', guestId);
      guestFanout.stop(roomId, String(guestId), null, 'left the stage');
    }
    (stillOn ? socket : io.to(roomId)).emit('role-changed', { guestId: guestId, role: 'viewer' });
    emitRoster(roomId, room);
    maybeRefreshForHost(roomId, guestId);
    done({ ok: true });
  });

  // ── toggle-cam (self) ─────────────────────────────────────────────────
  socket.on('toggle-cam', function(data) {
    if (!data) return;
    var roomId  = socket.data.roomId;
    var guestId = socket.data.userId;
    if (!roomId || !guestId) return;
    var camOff = !!data.camOff;
    io.to(roomId).emit('guest-cam-state', { guestId: guestId, camOff: camOff });
  });

  // ── set-visualizer (self) ─────────────────────────────────────────────
  // How your tile moves with your voice while your camera is off. A fixed
  // list, so nothing else can ride along on the roster.
  socket.on('set-visualizer', function(data) {
    var style = data && data.style;
    if (VIZ_STYLES.indexOf(style) < 0) return;
    socket.data.viz = style;
    var roomId = socket.data.roomId, room = roomId && rooms.get(roomId);
    if (!room || !room.guests) return;
    var changed = false;
    room.guests.forEach(function(g) { if (g.guestId === socket.data.userId && g.viz !== style) { g.viz = style; changed = true; } });
    if (changed) emitRoster(roomId, room);
  });

  // ── toggle-mic (self) ─────────────────────────────────────────────────
  socket.on('toggle-mic', function(data) {
    if (!data) return;
    var roomId  = socket.data.roomId;
    var guestId = socket.data.userId;
    if (!roomId || !guestId) return;
    var muted = !!data.muted;
    io.to(roomId).emit('guest-mic-state', { guestId: guestId, muted: muted });
  });

  // ── mute-guest / unmute-guest ──────────────────────────────────────────
  // Host mute pauses the guest's audio only (camera stays on) and is enforced
  // here: while it holds, the guest's own producer-resume for audio is refused
  // and any new mic they publish starts paused. Unmute lifts the lock but does
  // not switch anyone's mic on: the guest unmutes themselves. (An OBS/WHIP feed
  // has no one to do that, so its audio resumes directly.)
  function _hostMuteAudio(roomId, guestId, on) {
    mediasoup.getProducerIdsByGuest(guestId, roomId).forEach(function(pid) {
      var info = mediasoup.getProducerInfo(pid);
      if (!info || info.kind !== 'audio' || (info.appData && info.appData.source === 'program')) return;
      if (on) {
        mediasoup.pauseProducer(pid);
        io.to(roomId).emit('producer-paused', { producerId: pid, kind: 'audio', guestId: guestId });
      } else if (hostControls.isWhipFeed(guestId)) {
        mediasoup.resumeProducer(pid);
        io.to(roomId).emit('producer-resumed', { producerId: pid, kind: 'audio', guestId: guestId });
      }
    });
  }
  function _canHostMute(room, guestId) {
    if (!hostControls.canControl(socket.data.role) || !hostControls.isTargetId(guestId)) return false;
    if (guestId === socket.data.userId) return false;
    // Co-hosts can't mute the host.
    if (room.hostUserId === guestId && socket.data.role !== 'host' && socket.data.role !== 'owner' && socket.data.role !== 'admin') return false;
    return true;
  }
  socket.on('mute-guest', function(data) {
    if (!data) return;
    var roomId  = socket.data.roomId;
    var guestId = String(data.guestId || '');
    var room = roomId && rooms.get(roomId);
    if (!room || !_canHostMute(room, guestId)) return;
    hostControls.setHostMuted(room, guestId, true);
    _hostMuteAudio(roomId, guestId, true);
    io.to(roomId).emit('guest-muted', { guestId: guestId, by: socket.data.username || 'Host' });
  });

  socket.on('unmute-guest', function(data) {
    if (!data) return;
    var roomId  = socket.data.roomId;
    var guestId = String(data.guestId || '');
    var room = roomId && rooms.get(roomId);
    if (!room || !_canHostMute(room, guestId)) return;
    hostControls.setHostMuted(room, guestId, false);
    _hostMuteAudio(roomId, guestId, false);
    io.to(roomId).emit('guest-unmuted', { guestId: guestId });
  });

  // ── set-mix-volume: per-guest level in the program (broadcast) mix ──────
  socket.on('set-mix-volume', function(data) {
    if (!data || !hostControls.canControl(socket.data.role)) return;
    var roomId  = socket.data.roomId;
    var guestId = String(data.guestId || '');
    var vol = hostControls.clampVolume(data.volume);
    var room = roomId && rooms.get(roomId);
    if (!room || !hostControls.isTargetId(guestId) || vol === null) return;
    hostControls.setMixVolume(room, guestId, vol);
    _emitMixVolumes(roomId, room);
  });

  // ── per-guest (ISO) recording ────────────────────────────────────────
  // Everyone on air gets their own file, chunked and uploaded as it goes.
  // The whole room is told (REC notice): people are being recorded.
  socket.on('iso-record-start', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    var room = roomId && rooms.get(roomId);
    if (!room || !hostControls.canControl(socket.data.role)) return done({ ok: false, error: 'forbidden' });
    var already = iso.isActive(roomId);
    var sess;
    try { sess = iso.start(roomId, socket.data.userId); } catch (e) { return done({ ok: false, error: 'bad-room' }); }
    _isoRecordOnAir(roomId, room);
    if (!already) {
      logger.info('[iso] recording started', { roomId: roomId, sessionId: sess.sessionId, by: socket.data.userId });
      io.to(roomId).emit('iso-recording', { active: true, startedAt: sess.startedAt });
    }
    done({ ok: true, sessionId: sess.sessionId });
  });
  // ── sellable replay: the program feed recorded on the server ─────────
  // The room is told; everyone on air must allow selling before it can sell.
  socket.on('replay-record-start', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    var room = roomId && rooms.get(roomId);
    if (!room || !hostControls.canControl(socket.data.role)) return done({ ok: false, error: 'forbidden' });
    if (!room.isLive) return done({ ok: false, error: 'Go live first.' });
    if (!_programFeedOn(roomId)) return done({ ok: false, error: 'The full-stage mix isn\u2019t running yet. Turn on the program feed (or go live from OBS) first.' });
    var hostId = String(room.hostUserId || socket.data.userId || '');
    try { var st = replayShop.start(roomId, hostId, room.streamTitle || (data && data.title)); _replayOnAir(roomId, room); logger.info('[replayShop] recording started', { roomId: roomId, replayId: st.replayId }); done(Object.assign({ ok: true }, st)); }
    catch (e) { done({ ok: false, error: e.status ? e.message : 'Could not start.' }); }
  });
  socket.on('replay-record-stop', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId || !hostControls.canControl(socket.data.role)) return done({ ok: false, error: 'forbidden' });
    replayShop.stop(roomId).then(function(id) { done({ ok: true, replayId: id }); });
  });
  // Anyone in the room: "Allow selling" for this show's replay (off by default).
  socket.on('replay-consent', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    var uid = String(socket.data.userId || '');
    if (!roomId || !stageQueue.isUserId(uid)) return done({ ok: false, error: 'Sign in first.' });
    try { done(Object.assign({ ok: true }, replayShop.roomConsent(roomId, uid, !!(data && data.allow === true)))); }
    catch (e) { done({ ok: false, error: 'bad-request' }); }
  });
  socket.on('iso-record-stop', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId || !hostControls.canControl(socket.data.role)) return done({ ok: false, error: 'forbidden' });
    if (!iso.isActive(roomId)) return done({ ok: true });
    io.to(roomId).emit('iso-recording', { active: false });
    iso.stop(roomId).then(function(sess) {
      logger.info('[iso] recording stopped', { roomId: roomId, sessionId: sess && sess.sessionId });
      done({ ok: true });
    });
  });

  // ── move-backstage: take an on-stage guest off air, or put them on air ──
  // Backstage guests keep camera and mic; only host roles and other backstage
  // guests get their media. Going backstage closes everyone else's consumers
  // of it; going on air announces their producers to everyone else.
  socket.on('move-backstage', function(data) {
    if (!data || !hostControls.canControl(socket.data.role)) return;
    var roomId  = socket.data.roomId;
    var guestId = String(data.guestId || '');
    var on      = !!data.on;
    var room = roomId && rooms.get(roomId);
    if (!room || !stageQueue.isUserId(guestId)) return;
    // Plain guests only: hosts and co-hosts stay on air.
    var _mbIsGuest = false;
    room.guests.forEach(function(g) { if (g.guestId === guestId && g.role === 'guest') _mbIsGuest = true; });
    if (!_mbIsGuest || backstage.isBackstage(room, guestId) === on) return;
    var sids = io.sockets.adapter.rooms.get(roomId) || new Set();
    var outsiders = [];
    sids.forEach(function(sid) {
      var g = room.guests.get(sid);
      if (g && g.guestId === guestId) return;           // the guest's own devices
      if (!backstage.inAudience(room, sid)) outsiders.push(sid);
    });
    var pids = mediasoup.getProducerIdsByGuest(guestId, roomId).filter(function(pid) {
      var info = mediasoup.getProducerInfo(pid);
      return info && !(info.appData && info.appData.source === 'program');
    });
    backstage.set(room, guestId, on);
    if (on) {
      var outTransports = new Set();
      outsiders.forEach(function(sid) {
        var s = io.sockets.sockets.get(sid);
        ((s && s.data.ownedTransportIds) || []).forEach(function(t) { outTransports.add(t); });
      });
      pids.forEach(function(pid) {
        mediasoup.closeConsumersOfProducer(pid, function(transportId) { return outTransports.has(transportId); });
        outsiders.forEach(function(sid) { io.to(sid).emit('producer-closed', { producerId: pid }); });
      });
    } else {
      pids.forEach(function(pid) {
        var info = mediasoup.getProducerInfo(pid) || {};
        var payload = { producerId: pid, guestId: guestId, kind: info.kind, appData: info.appData || {} };
        outsiders.forEach(function(sid) { io.to(sid).emit('new-producer', payload); });
      });
    }
    if (iso.isActive(roomId)) {
      if (on) iso.stopGuest(roomId, guestId); else iso.ensureGuest(roomId, guestId);
    }
    emitRoster(roomId, room);
    room.guests.forEach(function(g, sid) {
      if (g.guestId === guestId) io.to(sid).emit('backstage-moved', { on: on, by: socket.data.username || 'Host' });
    });
    _auditRole(roomId, socket, guestId, on ? 'stage' : 'backstage', on ? 'backstage' : 'stage');
  });

  // The crew's audit strip: every role change in this room so far.
  socket.on('role-audit-get', function(data, ack) {
    if (typeof ack !== 'function') return;
    var roomId = socket.data.roomId;
    if (!roomId || !CREW_ROLES[socket.data.role]) return ack({ error: 'forbidden' });
    ack({ ok: true, entries: roleAudit.list(roomId) });
  });

  // ── kick-guest ─────────────────────────────────────────────────────────
  socket.on('kick-guest', function(data) {
    if (!data) return;
    var roomId  = socket.data.roomId;
    var guestId = String(data.guestId || '');
    if (!roomId || !guestId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost' && socket.data.role !== 'owner' && socket.data.role !== 'admin') return;
    // An OBS/WHIP feed is not a socket user: kicking it ends the WHIP session.
    if (/^whip-[a-f0-9]{10}$/.test(guestId)) { whip.closeFeed(roomId, guestId, 'kicked'); return; }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(guestId)) return;
    if (guestId === socket.data.userId) return;
    _auditRole(roomId, socket, guestId, 'audience', 'removed'); // before the name leaves the room

    var producerIds = mediasoup.getProducerIdsByGuest(guestId, roomId);
    producerIds.forEach(function(pid) { mediasoup.closeProducer(pid); });

    var room = rooms.get(roomId);
    if (room) {
      if (room.stageApproved) room.stageApproved.delete(guestId);
      hostControls.forget(room, guestId);
      backstage.forget(room, guestId);
      if (reconnectGrace.take(room, guestId)) emitRoster(roomId, room); // kicked while reconnecting
      // Remove all sockets for this user (handles multi-device)
      var _kickSids = [];
      room.guests.forEach(function(g, sid) {
        if (g.guestId === guestId) _kickSids.push(sid);
      });
      _kickSids.forEach(function(sid) {
        room.guests.delete(sid);
        var targetSocket = io.sockets.sockets.get(sid);
        if (targetSocket) {
          targetSocket.leave(roomId);
          targetSocket.emit('you-were-kicked', { roomId: roomId });
        }
      });
      // Notify via personal room BEFORE deleting from userSockets — the has()
      // check below would always be false after the delete, making the emit dead code.
      if (room.userSockets && room.userSockets.has(guestId)) {
        io.to('user:' + guestId).emit('you-were-kicked', { roomId: roomId });
      }
      if (room.userSockets) room.userSockets.delete(guestId);
    }

    io.to(roomId).emit('guest-kicked', { guestId: guestId });

    if (room) {
      emitRoster(roomId, room);
    }
  });

  // ── promote-guest ──────────────────────────────────────────────────────
  socket.on('promote-guest', function(data) {
    if (!data) return;
    var roomId  = socket.data.roomId;
    var guestId = String(data.guestId || '');
    var newRole = data.role;
    if (!roomId || !guestId || !newRole) return;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(guestId)) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost' && socket.data.role !== 'owner' && socket.data.role !== 'admin') return;
    var validRoles = ['cohost', 'guest', 'viewer'];
    if (validRoles.indexOf(newRole) === -1) return;
    // Co-host and stage guest are 21+.
    if (newRole !== 'viewer') {
      var _pgBlock = _broadcastBlock(guestId);
      if (_pgBlock) { socket.emit('stage-join-failed', { guestId: guestId, reason: 'age_21', detail: _pgBlock }); return; }
    }

    var room = rooms.get(roomId);
    if (!room) return;
    var _promoteChanged = false;
    var _promoteFrom = null;
    room.guests.forEach(function(g, sid) {
      if (g.guestId === guestId) {
        // A producer stays a producer (off camera); they rejoin to change that.
        if (g.role === newRole || g.producer) return;
        if (!_promoteChanged) _promoteFrom = g.role;
        g.role = newRole;
        _promoteChanged = true;
        // Sync socket.data.role on all of this user's live sockets
        var targetSocket = io.sockets.sockets.get(sid);
        if (targetSocket) targetSocket.data.role = newRole;
        io.to(sid).emit('role-changed', { guestId: guestId, role: newRole });
      }
    });
    if (!_promoteChanged) return;
    // Remember in-room co-hosts so a reconnect keeps the role (lib/roomRole.js).
    if (!room.cohostIds) room.cohostIds = new Set();
    if (newRole === 'cohost') room.cohostIds.add(guestId); else room.cohostIds.delete(guestId);
    // Notify other devices of this user via their personal room
    io.to('user:' + guestId).emit('user-sync', { event: 'role_changed', guestId: guestId, role: newRole });
    _auditRole(roomId, socket, guestId, _promoteFrom, newRole);

    emitRoster(roomId, room);
  });

  // ── update-username ────────────────────────────────────────────────────
  socket.on('update-username', function(data) {
    if (!data) return;
    var roomId   = socket.data.roomId;
    var newName  = String(data.username || '').replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, 32);
    if (/^[🛡✂🎤📡]/u.test(newName)) {
      newName = newName.replace(/^[🛡✂🎤📡\s]+/u, '').trim();
    }
    if (!roomId || !newName) return;
    // Renaming to a placeholder would make you anonymous again.
    if (['host', 'cohost', 'owner', 'admin'].indexOf(socket.data.role) < 0 && !displayName.isRealName(newName)) {
      socket.emit('username-rejected', { error: 'Pick a real display name' });
      return;
    }
    var _unNow = Date.now();
    if (_unNow - (updateUsernameThrottle.get(socket.data.userId) || 0) < 2000) return;
    updateUsernameThrottle.set(socket.data.userId, _unNow);

    socket.data.username = newName;

    var room = rooms.get(roomId);
    if (room && room.guests.has(socket.id)) {
      var g = room.guests.get(socket.id);
      room.guests.set(socket.id, Object.assign({}, g, { username: newName }));

      // Only broadcast room-wide events for sockets that are panel guests/hosts — not
      // pure viewer sockets which could otherwise spam username-updated to the room.
      io.to(roomId).emit('username-updated', { userId: socket.data.userId || socket.data.guestId, username: newName });

      emitRoster(roomId, room);
    }
  });

  // ── chat-message ───────────────────────────────────────────────────────
  // ── safety: report someone / flag a suspected minor ─────────────────────
  // Who sent a chat message in this room (chat doesn't expose user ids).
  function _chatSender(roomId, messageId) {
    if (!messageId) return null;
    try {
      var r = db.prepare('SELECT user_id, username, message FROM chat_history WHERE id = ? AND room_id = ?').get(String(messageId), roomId);
      return r && r.user_id && !String(r.user_id).startsWith('ext:') ? r : null;
    } catch (e) { return null; }
  }
  socket.on('safety:report', function(data, ack) {
    data = Object.assign({}, data || {});
    var roomId = socket.data.roomId;
    var _snd = _chatSender(roomId, data.messageId);
    if (_snd) { data.targetUserId = _snd.user_id; data.targetName = _snd.username; data.messageExcerpt = _snd.message; }
    var target = String(data.targetUserId || '');
    if (!roomId || !target) { if (ack) ack({ ok: false, error: 'bad request' }); return; }
    var reporterKey = socket.data.userId && !String(socket.data.userId).startsWith('anon')
      ? String(socket.data.userId)
      : 'device:' + ages.deviceHash(_clientIp(socket), socket.handshake.headers['user-agent']);
    var r = safety.report({ reporterKey: reporterKey, roomId: roomId, targetUserId: target, targetName: data.targetName, category: data.category, details: data.details, messageExcerpt: data.messageExcerpt });
    if (!r.ok) { if (ack) ack({ ok: false, error: r.reason }); return; }
    if (ack) ack({ ok: true, duplicate: !!r.duplicate });
    if (r.duplicate) return;
    var cat = safetyLib.CATEGORIES[data.category];
    if (r.urgent) _safetyAlert(cat.label, true);
    _emitToRoomHosts(roomId, 'safety:report', { targetUserId: target, targetName: String(data.targetName || '').slice(0, 40), category: data.category, label: cat.label, urgent: r.urgent, reporters: r.distinctReporters });
    if (r.escalate === 'mute' && !safety.isMuted(roomId, target)) {
      safety.mute(roomId, target);
      _emitToRoomHosts(roomId, 'safety:auto-action', { targetUserId: target, action: 'muted', reason: r.distinctReporters + ' people reported them' });
      io.sockets.sockets.forEach(function(s) { if (s.data.userId === target && s.data.roomId === roomId) s.emit('muted', { reason: 'Muted after reports from other viewers' }); });
    } else if (r.escalate === 'flag_minor') {
      var f = ages.flagMinor(target, 'reports', 'minor_safety reports');
      if (f.ok) {
        safety.audit('system', 'flag_minor:reports', target, roomId, r.distinctReporters + ' reporters');
        _emitToRoomHosts(roomId, 'safety:auto-action', { targetUserId: target, action: 'removed_pending_id', reason: 'Reported as possibly under 18' });
        _safetyRemove(roomId, target, 'age_check');
      }
    }
  });

  // Host / co-host / moderator: "this person looks under 18".
  socket.on('safety:flag-minor', function(data, ack) {
    var roomId = socket.data.roomId;
    if (['host', 'cohost', 'owner', 'admin'].indexOf(socket.data.role) < 0 || !roomId) { if (ack) ack({ ok: false, error: 'forbidden' }); return; }
    var _fsnd = _chatSender(roomId, data && data.messageId);
    var target = String((_fsnd && _fsnd.user_id) || (data && data.userId) || '');
    if (!target || target === socket.data.userId) { if (ack) ack({ ok: false, error: 'bad request' }); return; }
    var f = ages.flagMinor(target, socket.data.userId, 'flagged by host');
    if (!f.ok) { if (ack) ack({ ok: false, error: f.reason }); return; }
    safety.audit(socket.data.userId, 'flag_minor:host', target, roomId, null);
    _safetyRemove(roomId, target, 'age_check');
    if (ack) ack({ ok: true });
  });

  // 📷 Chat photos: the host's queue, and Show / Don't show.
  socket.on('chat-photo:list', function(d, ack) {
    if (typeof ack !== 'function') return;
    if (!socket.data.roomId || !_canModChat(socket)) return ack({ error: 'forbidden' });
    ack({ queue: chatPhotos.queue(socket.data.roomId) });
  });
  socket.on('chat-photo:decide', function(d, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId || !_canModChat(socket)) return done({ error: 'forbidden' });
    var r = chatPhotos.decide(roomId, d && d.id, !!(d && d.approve), socket.data.userId);
    if (!r.ok) return done({ error: r.error });
    if (r.photo.status === 'approved') _chatPhotoShow(roomId, r.photo);
    _roomSockets(roomId).forEach(function(so) {
      if (String(so.data.userId) === r.photo.userId) so.emit('chat-photo:decided', { id: r.photo.id, approved: r.photo.status === 'approved' });
    });
    _auditTeamMod(socket, r.photo.status === 'approved' ? 'chat.photo.approve' : 'chat.photo.decline', { photoId: r.photo.id });
    _chatPhotoQueueOut(roomId);
    done({ ok: true });
  });

  socket.on('chat-message', function(data) {
    if (!data) return;
    var roomId   = socket.data.roomId;
    var username = socket.data.username || 'Guest';
    var message  = String(data.message || '').slice(0, 500);
    var userId   = socket.data.userId;
    // Say why a message was refused, so the sender's pending copy can clear.
    var _refuse = function(reason) { io.to(socket.id).emit('chat-refused', { reason: reason }); };
    if (!userId || userId.startsWith('anon')) return _refuse('signin');

    if (!message.trim()) return;
    if (!roomId) return _refuse('not-in-room');

    var _cmNow = Date.now();
    var _cmKey = socket.data.userId || socket.id;
    if (_cmNow - (chatMsgThrottle.get(_cmKey) || 0) < 500) return _refuse('too-fast');
    chatMsgThrottle.set(_cmKey, _cmNow);

    // Muted after several people reported them in this room.
    if (safety.isMuted(roomId, userId)) {
      io.to(socket.id).emit('muted', { reason: 'Muted after reports from other viewers' });
      return;
    }
    // Stream and API keys never go out, whoever sends them.
    var _sg = safetyLib.guardSecrets(message);
    if (_sg.hidden) {
      message = _sg.text;
      io.to(socket.id).emit('chat-guarded', { kinds: ['secret'] });
      safety.audit(userId, 'chat_guard', userId, roomId, 'secret');
      if (!message.replace(/\[[^\]]+\]/g, '').trim()) return;
    }
    // Chat guard: no phone numbers, emails, addresses or off-platform payment
    // handles from viewers (doxxing, grooming off-platform, payment scams).
    if (['host', 'cohost', 'owner', 'admin'].indexOf(socket.data.role) < 0) {
      var _cg = safetyLib.guardChat(message);
      if (_cg.redacted.length) {
        message = _cg.text;
        io.to(socket.id).emit('chat-guarded', { kinds: _cg.redacted });
        safety.audit(userId, 'chat_guard', userId, roomId, _cg.redacted.join(','));
        if (!message.replace(/\[[^\]]+\]/g, '').trim()) return;
      }
    }

    // Detect external links — flag so frontends can display a safety indicator
    var _EXT_URL = /https?:\/\/([^\s/]+)/gi;
    var _ownHosts = /^(www\.)?seewhylive\.online$/i;
    var _hasExternalLinks = false;
    var _urlMatch;
    _EXT_URL.lastIndex = 0;
    while ((_urlMatch = _EXT_URL.exec(message)) !== null) {
      if (!_ownHosts.test(_urlMatch[1])) { _hasExternalLinks = true; break; }
    }

    // Apply guardian mod-rules (skip for host/cohost who set the rules)
    var _modRules = modRulesState.get(roomId);
    if (_modRules && socket.data.role !== 'host' && socket.data.role !== 'cohost') {
      // links — strip external URLs
      if (_hasExternalLinks && _modRules['links']) {
        message = message.replace(/https?:\/\/\S+/gi, '[link removed]').trim();
        _hasExternalLinks = false;
      }
      // caps — block message if >80% uppercase and ≥8 chars
      if (_modRules['caps'] && message.length >= 8) {
        var _letters = message.replace(/[^a-zA-Z]/g, '');
        if (_letters.length >= 4 && (_letters.replace(/[^A-Z]/g, '').length / _letters.length) > 0.8) {
          io.to(socket.id).emit('muted', { reason: 'ALL CAPS FLOOD' });
          return;
        }
      }
      // repeat — block message with 5+ consecutive identical chars
      if (_modRules['repeat'] && /(.)\1{4,}/.test(message)) {
        io.to(socket.id).emit('muted', { reason: 'REPEAT CHARS' });
        return;
      }
      // emoji — block message with >10 emoji characters
      if (_modRules['emoji']) {
        var _emojiCount = (message.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu) || []).length;
        if (_emojiCount > 10) {
          io.to(socket.id).emit('muted', { reason: 'EMOJI SPAM' });
          return;
        }
      }
      // newacct — block messages from accounts created <7 days ago
      if (_modRules['newacct']) {
        var _naRow = db.prepare('SELECT created_at FROM user_profiles WHERE user_id = ?').get(userId);
        if (_naRow) {
          var _acctAgeSec = Math.floor(Date.now() / 1000) - _naRow.created_at;
          if (_acctAgeSec < 7 * 24 * 3600) {
            io.to(socket.id).emit('muted', { reason: 'NEW ACCOUNT (7 day hold)' });
            return;
          }
        }
      }
    }

    // Spam check — keyed by userId so reconnect doesn't bypass a 60s mute
    var _swKey = socket.data.userId || socket.id;
    if (swanybot.isSocketMuted(_swKey)) {
      io.to(socket.id).emit('muted', { reason: 'Too many messages' });
      return;
    }
    // Chat paused: the crew and people on camera can still write.
    if (chatPaused.has(roomId) && !_canModChat(socket) && socket.data.role !== 'guest') {
      io.to(socket.id).emit('chat-paused', { paused: true });
      return;
    }
    // Slow mode check — skip for host/cohost
    var _smSec = slowModeSeconds.get(roomId) || 0;
    if (_smSec > 0 && socket.data.role !== 'host' && socket.data.role !== 'cohost') {
      var _smKey  = roomId + ':' + userId;
      var _smLast = slowModeUserTs.get(_smKey) || 0;
      var _smWait = Math.ceil((_smLast + _smSec * 1000 - Date.now()) / 1000);
      if (_smWait > 0) {
        io.to(socket.id).emit('chat-slow-mode', { waitSeconds: _smWait, slowSeconds: _smSec });
        return;
      }
      slowModeUserTs.set(_smKey, Date.now());
    }

    // Moderation enforcement (hard ban, word filter, shadow ban)
    if (moderation && userId) {
      var _modRoom = rooms.get(roomId);
      var _hostId  = _modRoom && _modRoom.hostUserId;
      if (_hostId) {
        if (moderation.isUserBanned(_hostId, userId)) {
          io.to(socket.id).emit('chat-message', {
            id: uuidv4(), username: '🛡 SeeWhy',
            message: '🚫 You have been removed from this room.',
            translated: '🚫 You have been removed from this room.',
            lang: 'EN', hasExternalLinks: false, isSystem: true, ts: Math.floor(Date.now() / 1000)
          });
          return;
        }
        var _wfResult = moderation.containsBannedWord(_hostId, message);
        if (_wfResult.blocked) {
          io.to(socket.id).emit('chat-message', {
            id: uuidv4(), username: '🛡 SeeWhy',
            message: '🚫 Your message was blocked.',
            translated: '🚫 Your message was blocked.',
            lang: 'EN', hasExternalLinks: false, isSystem: true, ts: Math.floor(Date.now() / 1000)
          });
          return;
        }
      }
      if (moderation.isShadowBanned(userId, socket.data.tenantId)) {
        var _sbTs = Math.floor(Date.now() / 1000);
        io.to(socket.id).emit('chat-message', {
          id: uuidv4(), username: username, message: message, translated: message,
          lang: 'EN', hasExternalLinks: _hasExternalLinks, ts: _sbTs
        });
        return;
      }
    }

    swanybot.onChatMessage(roomId, _swKey, message, { username: username, userId: _swKey, room: rooms.get(roomId), role: socket.data.role });
    // AURA co-host: viewers ask with "@aura ..." in chat (signed-in people only).
    if (auraCohost.isOn(roomId) && stageQueue.isUserId(String(socket.data.userId || ''))) {
      auraCohost.onChat(roomId, { text: message, who: username, userId: socket.data.userId, crew: socket.data.role === 'host' || socket.data.role === 'cohost' });
    }

    // 🤖 Autopilot: the host's "chat says a word" rules.
    autopilot.onChat(roomId, { userId: String(socket.data.userId || ''), name: username, text: message });

    // 🛍 The spotlight product's chat word: send that viewer the card privately.
    var _shopAsk = liveShop.ask(roomId, message, String(socket.data.userId || ''));
    if (_shopAsk && _shopAsk.product) {
      io.to(socket.id).emit('shop:sent', { product: _shopAsk.product });
      io.to(roomId).emit('shop:update', liveShop.view(roomId));
    }

    // !so / !shoutout command — host/cohost only
    var _soMatch = /^\s*!(so|shoutout)\s+@?(\S+)/i.exec(message);
    if (_soMatch && (socket.data.role === 'host' || socket.data.role === 'cohost')) {
      var _soUser = String(_soMatch[2]).slice(0, 60);
      var _soTs   = Math.floor(Date.now() / 1000);
      io.to(roomId).emit('shoutout', { username: _soUser, by: username, ts: _soTs });
      io.to(roomId).emit('chat-message', {
        id: uuidv4(), username: '🎤 SeeWhy',
        message: '🎤 Shoutout to @' + _soUser + '! Shown to everyone in the room.',
        translated: '🎤 Shoutout to @' + _soUser + '!',
        lang: 'EN', hasExternalLinks: false, isSystem: true, ts: _soTs,
      });
    }

    // !kick @username command — host/cohost only
    var _kickMatch = /^\s*!kick\s+@?(\S+)/i.exec(message);
    if (_kickMatch && (socket.data.role === 'host' || socket.data.role === 'cohost')) {
      var _kickTarget = String(_kickMatch[1]).slice(0, 60).toLowerCase();
      var _kickTs     = Math.floor(Date.now() / 1000);
      var _kicked     = false;
      var _kickRoom   = rooms.get(roomId);
      if (_kickRoom) {
        _kickRoom.guests.forEach(function(g, sid) {
          if (g.guestId === socket.data.userId) return;
          if ((g.username || '').toLowerCase() === _kickTarget) {
            var _tSock = io.sockets.sockets.get(sid);
            if (_tSock) { _tSock.emit('you-were-kicked', { roomId: roomId }); _tSock.disconnect(true); _kicked = true; }
            _kickRoom.guests.delete(sid);
          }
        });
      }
      if (!_kicked) {
        var _kickRoomSocks = io.sockets.adapter.rooms.get(roomId);
        if (_kickRoomSocks) {
          _kickRoomSocks.forEach(function(sid) {
            var s = io.sockets.sockets.get(sid);
            if (s && s.data.userId !== socket.data.userId && (s.data.username || '').toLowerCase() === _kickTarget) {
              s.emit('you-were-kicked', { roomId: roomId });
              s.disconnect(true);
              _kicked = true;
            }
          });
        }
      }
      io.to(roomId).emit('chat-message', {
        id: uuidv4(), username: '🛡 SeeWhy',
        message:    _kicked ? ('🦶 @' + _kickTarget + ' was kicked from the room.') : ('⚠ @' + _kickTarget + ' not found in room.'),
        translated: _kicked ? ('🦶 @' + _kickTarget + ' was kicked from the room.') : ('⚠ @' + _kickTarget + ' not found in room.'),
        lang: 'EN', hasExternalLinks: false, isSystem: true, ts: _kickTs,
      });
      return;
    }

    // !ban @username command — host/cohost only
    var _banMatch = /^\s*!ban\s+@?(\S+)/i.exec(message);
    if (_banMatch && (socket.data.role === 'host' || socket.data.role === 'cohost')) {
      var _banTarget = String(_banMatch[1]).slice(0, 60).toLowerCase();
      var _banTs     = Math.floor(Date.now() / 1000);
      var _banned    = false;
      var _banUserId = null;
      var _banRoom   = rooms.get(roomId);
      if (_banRoom) {
        _banRoom.guests.forEach(function(g, sid) {
          if (g.guestId === socket.data.userId) return;
          if ((g.username || '').toLowerCase() === _banTarget) {
            _banUserId = g.guestId || g.userId || null;
            var _bSock = io.sockets.sockets.get(sid);
            if (_bSock) { _bSock.emit('you-were-kicked', { roomId: roomId }); _bSock.disconnect(true); _banned = true; }
            _banRoom.guests.delete(sid);
          }
        });
      }
      if (!_banned) {
        var _banRoomSocks = io.sockets.adapter.rooms.get(roomId);
        if (_banRoomSocks) {
          _banRoomSocks.forEach(function(sid) {
            var s = io.sockets.sockets.get(sid);
            if (s && s.data.userId !== socket.data.userId && (s.data.username || '').toLowerCase() === _banTarget) {
              _banUserId = s.data.userId || null;
              s.emit('you-were-kicked', { roomId: roomId });
              s.disconnect(true);
              _banned = true;
            }
          });
        }
      }
      if (_banUserId) {
        // Persist ban so join-room's isUserBanned() gate blocks reconnects.
        if (moderation) {
          try { moderation.banUser(socket.data.userId, _banUserId, _banTarget, null); } catch (e) {}
        }
        io.to(roomId).emit('user-banned', { username: _banTarget, ts: _banTs });
      }
      io.to(roomId).emit('chat-message', {
        id: uuidv4(), username: '🛡 SeeWhy',
        message:    _banned ? ('🚫 @' + _banTarget + ' has been banned from this room.') : ('⚠ @' + _banTarget + ' not found in room.'),
        translated: _banned ? ('🚫 @' + _banTarget + ' has been banned from this room.') : ('⚠ @' + _banTarget + ' not found in room.'),
        lang: 'EN', hasExternalLinks: false, isSystem: true, ts: _banTs,
      });
      return;
    }

    // !help command — list available chat commands (private reply to sender only)
    if (/^\s*!help\s*$/i.test(message)) {
      var _helpTs  = Math.floor(Date.now() / 1000);
      var _isHost  = socket.data.role === 'host' || socket.data.role === 'cohost';
      var _helpMsg = _isHost
        ? '📋 Commands: !clip · !so @user · !kick @user · !ban @user · !help'
        : '📋 Commands: !clip (request a highlight clip) · !help';
      io.to(socket.id).emit('chat-message', {
        id: uuidv4(), username: '🛡 SeeWhy',
        message: _helpMsg, translated: _helpMsg,
        lang: 'EN', hasExternalLinks: false, isSystem: true, ts: _helpTs,
      });
      return;
    }

    // !clip / "clip that" command — any viewer can request a clip marker
    if (/^\s*(!clip|clip that)\s*$/i.test(message)) {
      var _clipId  = uuidv4();
      var _clipTs  = Math.floor(Date.now() / 1000);
      var _clipLbl = '✂️ Clipped by ' + username;
      try {
        db.prepare('INSERT OR IGNORE INTO clip_markers (id, room_id, ts, label, marked_by) VALUES (?, ?, ?, ?, ?)').run(_clipId, roomId, _clipTs, _clipLbl, username);
      } catch (_ce) { logger.warn('[!clip] db: ' + _ce.message); }
      io.sockets.sockets.forEach(function(s) {
        if (s.data.roomId === roomId && (s.data.role === 'host' || s.data.role === 'cohost')) {
          s.emit('clip-marked', { id: _clipId, label: _clipLbl, ts: _clipTs });
        }
      });
      io.to(roomId).emit('chat-message', {
        id: uuidv4(), username: '✂️ SeeWhy', message: username + ' clipped it!',
        translated: username + ' clipped it!', lang: 'EN', hasExternalLinks: false, isSystem: true, ts: _clipTs,
      });
    }

    // Analytics: increment per-minute message count
    broadcastStats.chat(roomId, 'u:' + userId);
    var chatA = getAnalytics(roomId);
    var chatMinKey = Math.floor(Date.now() / 60000);
    chatA.msgCounts[chatMinKey] = (chatA.msgCounts[chatMinKey] || 0) + 1;

    // Loyalty: 2 points per chat message
    if (userId && socket.data.tenantId) {
      loyaltyService.awardPoints({ userId: userId, tenantId: socket.data.tenantId, points: 2, source: 'chat_message', sourceId: null }).catch(function() {});
    }

    // Reply: the quote comes from this room's history, never from the client.
    var _replyTo = chatReply.resolve(db, roomId, data.replyTo);

    // Detect and translate
    translation.detectAndTranslate(message)
      .then(function(result) {
        var msgId = uuidv4();
        var ts    = Math.floor(Date.now() / 1000);

        try {
          db.prepare(`
            INSERT INTO chat_history (id, room_id, user_id, username, message, translated, lang, ts, reply_to)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(msgId, roomId, userId, username, message, result.translated, result.detectedLang, ts, _replyTo ? _replyTo.id : null);
        } catch (dbErr) {
          logger.error('[chat-message] DB insert failed: ' + dbErr.message);
        }

        io.to(roomId).emit('chat-message', {
          id:              msgId,
          username:        username,
          role:            socket.data.role || 'viewer',
          avatar:          socket.data.avatar || undefined,
          message:         message,
          translated:      result.translated,
          lang:            result.detectedLang,
          hasExternalLinks: _hasExternalLinks,
          replyTo:         _replyTo || undefined,
          ts:              ts
        });
        overlayFeed.publish(roomId, 'chat', _overlayMsg({ id: msgId, username: username, role: socket.data.role, message: message, translated: result.translated, lang: result.detectedLang, ts: ts }));
      })
      .catch(function(err) {
        logger.error('[chat-message] translation failed: ' + err.message);
        // Still emit the original message
        var msgId = uuidv4();
        var ts    = Math.floor(Date.now() / 1000);
        io.to(roomId).emit('chat-message', {
          id:              msgId,
          username:        username,
          role:            socket.data.role || 'viewer',
          avatar:          socket.data.avatar || undefined,
          message:         message,
          translated:      message,
          lang:            'UNK',
          hasExternalLinks: _hasExternalLinks,
          replyTo:         _replyTo || undefined,
          ts:              ts
        });
        overlayFeed.publish(roomId, 'chat', _overlayMsg({ id: msgId, username: username, role: socket.data.role, message: message, ts: ts }));
      });
  });

  // ── send-gift ──────────────────────────────────────────────────────────
  socket.on('send-gift', function(data) {
    if (!socket.data.userId || socket.data.userId.startsWith('anon')) return;
    var _sgNow = Date.now();
    if (_sgNow - (sendGiftThrottle.get(socket.data.userId) || 0) < 1000) return;
    sendGiftThrottle.set(socket.data.userId, _sgNow);
    var roomId                 = socket.data.roomId;
    var fromUser               = socket.data.username || 'Guest';
    var fromUserId             = socket.data.userId;
    var emoji                  = String(data.emoji || '').slice(0, 4);
    var name                   = String(data.name || 'Gift').slice(0, 60);
    var valueCents             = Math.floor(data.valueCents || 0);
    if (valueCents > 50000) return;
    if (valueCents > 0 && valueCents < 50) return;
    var _tgRaw = data.toGuestId || null;
    var toGuestId = (_tgRaw && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(_tgRaw))) ? String(_tgRaw) : null;
    if (!roomId || valueCents < 0) return;
    // Always look up the creator's Stripe account from DB — never trust client-supplied account IDs
    var creatorStripeAccountId = '';
    if (valueCents > 0) {
      var _giftSaRow = db.prepare('SELECT up.stripe_account_id FROM rooms r JOIN user_profiles up ON up.user_id = r.host_id WHERE r.room_id = ?').get(roomId);
      creatorStripeAccountId = (_giftSaRow && /^acct_[A-Za-z0-9]{8,32}$/.test(_giftSaRow.stripe_account_id || '')) ? _giftSaRow.stripe_account_id : '';
    }
    if (valueCents > 0 && !creatorStripeAccountId) { io.to(socket.id).emit('gift-error', { message: 'This creator hasn\'t set up payouts yet, so payments are off in this room.' }); return; }

    var creatorCents  = Math.floor(valueCents * CREATOR_SPLIT);
    var platformCents = valueCents - creatorCents;
    var giftId        = uuidv4();
    var ts            = Math.floor(Date.now() / 1000);

    // Look up play_type so _commitGift can emit power-play effect if needed
    var _giftPlayType = null;
    try {
      var _ptRow = db.prepare('SELECT play_type FROM gift_types WHERE name = ? AND icon = ? AND amount_cents = ? AND is_active = 1 LIMIT 1').get(name, emoji, valueCents);
      if (_ptRow && _ptRow.play_type) _giftPlayType = _ptRow.play_type;
    } catch(_) {}

    // All DB writes, analytics, and broadcasts are deferred until after Stripe
    // confirms PI creation for paid gifts. Free gifts (valueCents === 0) skip
    // Stripe entirely and record immediately.
    function _commitGift() {
      try {
        db.prepare(
          'INSERT INTO gifts (id, room_id, from_user, emoji, name, value_cents, creator_cents, platform_cents, ts, to_guest_id, from_user_id)' +
          ' VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(giftId, roomId, fromUser, emoji, name, valueCents, creatorCents, platformCents, ts, toGuestId,
          fromUserId && !String(fromUserId).startsWith('anon') ? String(fromUserId) : null);
      } catch (dbErr) {
        logger.error('[send-gift] DB insert failed: ' + dbErr.message);
      }

      // Analytics: track session earnings
      var giftAnalytics = getAnalytics(roomId);
      giftAnalytics.sessionEarnings += valueCents;

      if (valueCents > 0) _overlayAlert(roomId, { id: giftId, kind: 'gift', username: fromUser, amountCents: valueCents, message: (emoji ? emoji + ' ' : '') + (name || 'Gift'), ts: ts });
      autopilot.onGift(roomId, { name: fromUser, valueCents: valueCents });
      io.to(roomId).emit('gift-received', {
        id:            giftId,
        fromUser:      fromUser,
        emoji:         emoji,
        name:          name,
        valueCents:    valueCents,
        creatorCents:  creatorCents,
        platformCents: platformCents,
        toGuestId:     toGuestId,
        ts:            ts
      });

      // Power play visual effect — only when gift targets a specific panel
      if (_giftPlayType && toGuestId) {
        var _ppDefs = { tomato: 4000, egg: 4000, airhorn: 3000, crown: 10000, helium: 15000, shield: 30000, freeze: 10000, jail: 30000, hot_seat: 30000, eject: 0 };
        var _ppDurMs = _ppDefs[_giftPlayType] || 5000;
        var _ppEmoji = { tomato:'🍅', egg:'🥚', airhorn:'📣', crown:'🌟', helium:'🎈', shield:'🛡', freeze:'🥶', jail:'⛓', hot_seat:'🔥', eject:'🚀' }[_giftPlayType] || emoji;
        // Shield tracking
        if (_giftPlayType === 'shield') {
          var _sk = roomId + ':' + toGuestId;
          shieldedGuests.set(_sk, ts + 30);
          setTimeout(function() { shieldedGuests.delete(_sk); }, 30000);
        }
        var _needsApproval = _giftPlayType === 'jail' || _giftPlayType === 'hot_seat' || _giftPlayType === 'eject';
        if (_needsApproval) {
          var _ppRoom = rooms.get(roomId);
          if (_ppRoom && _ppRoom.hostSocketId) {
            var _ppPlayId = giftId;
            pendingPowerPlays.set(_ppPlayId, {
              roomId: roomId, playType: _giftPlayType, emoji: _ppEmoji, fromUser: fromUser,
              targetGuestId: toGuestId, durMs: _ppDurMs, socketId: socket.id,
              approvalTimer: setTimeout(function() {
                if (pendingPowerPlays.has(_ppPlayId)) {
                  pendingPowerPlays.delete(_ppPlayId);
                  socket.emit('power-play:rejected', { playId: _ppPlayId, reason: 'Host did not respond' });
                }
              }, 30000)
            });
            // Notify host and all co-hosts so any of them can approve/reject
            io.sockets.sockets.forEach(function(s) {
              if (s.data.roomId === roomId && (s.data.role === 'host' || s.data.role === 'cohost' || s.data.role === 'owner')) {
                s.emit('power-play:pending', {
                  playId: _ppPlayId, playType: _giftPlayType, emoji: _ppEmoji, name: name,
                  fromUser: fromUser, targetGuestId: toGuestId, valueCents: valueCents
                });
              }
            });
            socket.emit('power-play:awaiting', { playId: _ppPlayId });
          }
        } else {
          io.to(roomId).emit('power-play', {
            id: giftId, playType: _giftPlayType, emoji: _ppEmoji, name: name,
            fromUser: fromUser, targetGuestId: toGuestId, durMs: _ppDurMs, ts: ts
          });
        }
      }

      try {
        var giftRoom = rooms.get(roomId);
        var hostId = giftRoom ? (giftRoom.hostUserId || giftRoom.hostSocketId) : roomId;
        analytics.recordEarning(hostId, roomId, 'gift', valueCents, name + ' from ' + fromUser, giftId);
      } catch (aErr) {
        logger.warn('[send-gift] analytics record failed: ' + aErr.message);
      }

      swanybot.onGiftReceived(roomId, fromUser, name, valueCents);

      // Outbound webhook — tip.received
      if (valueCents > 0) {
        try {
          var _twRoom = rooms.get(roomId);
          var _twHostId = _twRoom ? _twRoom.hostUserId : null;
          if (_twHostId) {
            webhooks.tipReceived(_twHostId, socket.data.tenantId || '', {
              roomId:        roomId,
              fromUser:      fromUser,
              fromUserId:    fromUserId,
              giftName:      name,
              valueCents:    valueCents,
              creatorCents:  creatorCents,
              platformCents: platformCents,
              ts:            ts,
            });
          }
        } catch (_twErr) { logger.warn('[send-gift] tip webhook: ' + _twErr.message); }
      }

      // Referral bonus — 10% of creator's earnings, paid by platform, recorded for referrer
      if (valueCents > 0) {
        try {
          var _giftRoom2 = rooms.get(roomId);
          var _hostId2   = _giftRoom2 ? _giftRoom2.hostUserId : null;
          if (_hostId2) {
            var _refBonusRow = db.prepare('SELECT r.id, r.referrer_id FROM referrals r WHERE r.referred_id = ? AND r.status = \'unlocked\' AND r.created_at > ? LIMIT 1').get(_hostId2, Math.floor(Date.now() / 1000) - 365 * 24 * 3600);
            if (_refBonusRow) {
              var _bonusCents = Math.floor(creatorCents * 0.10);
              if (_bonusCents > 0) {
                db.prepare('INSERT INTO referral_earnings (id, referral_id, referrer_id, referred_id, source_cents, bonus_cents, source_type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(uuidv4(), _refBonusRow.id, _refBonusRow.referrer_id, _hostId2, creatorCents, _bonusCents, 'gift', Math.floor(Date.now() / 1000));
              }
            }
          }
        } catch (_refBErr) { logger.warn('[gift-commit] referral bonus: ' + _refBErr.message); }
      }

      var prevRevenue = sessionRevenue.get(roomId) || 0;
      var newRevenue  = prevRevenue + valueCents;
      sessionRevenue.set(roomId, newRevenue);

      try {
        var gifRoom = rooms.get(roomId);
        if (gifRoom && gifRoom.hostSocketId) {
          io.to(gifRoom.hostSocketId).emit('earnings-update', {
            sessionCents: newRevenue,
            lastCents:    valueCents,
            source:       'gift',
            username:     fromUser
          });
        }
        if (gifRoom && gifRoom.hostUserId) {
          io.to('user:' + gifRoom.hostUserId).emit('notification', { type: 'gift', message: '🎁 ' + fromUser + ' sent ' + name + ' ($' + (valueCents / 100).toFixed(2) + ')', ts: Date.now() });
        }
      } catch(geu) { logger.warn('[send-gift] earnings-update: ' + geu.message); }

      try {
        var lb = giftLeaderboards.get(roomId) || [];
        var existingIdx = lb.findIndex(function(e) { return e.userId === fromUserId; });
        if (existingIdx >= 0) {
          lb[existingIdx].totalCents += valueCents;
          lb[existingIdx].username = fromUser;
        } else {
          lb.push({ userId: fromUserId, username: fromUser, totalCents: valueCents });
        }
        lb.sort(function(a, b) { return b.totalCents - a.totalCents; });
        if (lb.length > 500) lb = lb.slice(0, 500);
        giftLeaderboards.set(roomId, lb);
        io.to(roomId).emit('gift-leaderboard', { roomId: roomId, leaders: lb.slice(0, 10).map(function(e) { return { username: e.username, totalCents: e.totalCents }; }) });
      } catch(lbErr) { logger.warn('[gift-lb] ' + lbErr.message); }

      if (pkVotes.has(roomId)) {
        io.to(roomId).emit('pk-gift-boost', { from: fromUser, emoji: emoji, name: name, valueCents: valueCents, ts: ts });
      }

      var _gGoal = streamGoals.get(roomId);
      if (_gGoal && (_gGoal.type === 'revenue' || _gGoal.type === 'earnings')) {
        io.to(roomId).emit('stream-goal-progress', { roomId: roomId, currentCents: newRevenue });
      }
      for (var rmi = 0; rmi < REVENUE_MILESTONES_CENTS.length; rmi++) {
        var rev = REVENUE_MILESTONES_CENTS[rmi];
        if (newRevenue >= rev && prevRevenue < rev) {
          swanybot.onRevenueMilestone(roomId, rev);
          break;
        }
      }

      if (valueCents >= 100) {
        autoAura(roomId, function(cb, k) { aura.triggerGift(roomId, fromUser, name, valueCents, cb, k); });
      }
    }

    if (valueCents > 0 && creatorStripeAccountId) {
      // Paid gift: validate (name, emoji, amount) against the server-side catalog.
      // Without this check a client could send any valueCents and underpay for
      // a Diamond/Trophy while still broadcasting it at the gift's real name.
      var _paidGiftRow = db.prepare(
        'SELECT id FROM gift_types WHERE name = ? AND icon = ? AND amount_cents = ? AND is_active = 1'
      ).get(name, emoji, valueCents);
      if (!_paidGiftRow) return;
      // Monetary gift: create PaymentIntent first; only commit on success
      stripeModule.createGiftCharge(
        socket.data.userId || fromUser,
        roomId,
        valueCents,
        creatorStripeAccountId
      ).then(function(piResult) {
        io.to(socket.id).emit('gift-payment-intent', {
          clientSecret:    piResult.clientSecret,
          paymentIntentId: piResult.paymentIntentId
        });
        _payLater(piResult.paymentIntentId, 'gift', {
          table: 'gifts',
          row: { id: giftId, room_id: roomId, from_user: fromUser, emoji: emoji, name: name, value_cents: valueCents, creator_cents: creatorCents, platform_cents: platformCents, ts: ts, to_guest_id: toGuestId },
          earning: { hostId: _roomHostId(roomId), roomId: roomId, type: 'gift', cents: valueCents, note: name + ' from ' + fromUser, sourceId: giftId },
          alert: { id: giftId, kind: 'gift', username: fromUser, amountCents: valueCents, message: (emoji ? emoji + ' ' : '') + (name || 'Gift'), ts: ts },
          notify: '🎁 ' + fromUser + ' sent ' + name + ' ($' + (valueCents / 100).toFixed(2) + ')',
        }, _commitGift);
      }).catch(function(err) {
        logger.error('[send-gift] createGiftCharge failed: ' + err.message);
        io.to(socket.id).emit('gift-error', { message: _payFailMessage(err, 'Payment setup failed — gift not recorded') });
      });
    } else {
      // Free gift (valueCents === 0): validate against catalog before committing
      var _freeGiftRow = db.prepare(
        'SELECT id FROM gift_types WHERE name = ? AND icon = ? AND amount_cents = 0 AND is_active = 1'
      ).get(name, emoji);
      if (!_freeGiftRow) return;
      _commitGift();
    }
  });

  // ── power-play approval (host only) ────────────────────────────────────
  socket.on('power-play:approve', function(data) {
    if (!data) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var playId = String(data.playId || '');
    var pending = pendingPowerPlays.get(playId);
    if (!pending || pending.roomId !== socket.data.roomId) return;
    clearTimeout(pending.approvalTimer);
    pendingPowerPlays.delete(playId);
    io.to(pending.roomId).emit('power-play', {
      id: playId, playType: pending.playType, emoji: pending.emoji,
      fromUser: pending.fromUser, targetGuestId: pending.targetGuestId,
      durMs: pending.durMs, ts: Math.floor(Date.now() / 1000)
    });
    var _pendSock = io.sockets.sockets.get(pending.socketId);
    if (_pendSock) _pendSock.emit('power-play:approved', { playId: playId });
  });

  socket.on('power-play:reject', function(data) {
    if (!data) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var playId = String(data.playId || '');
    var pending = pendingPowerPlays.get(playId);
    if (!pending || pending.roomId !== socket.data.roomId) return;
    clearTimeout(pending.approvalTimer);
    pendingPowerPlays.delete(playId);
    var _pendSock = io.sockets.sockets.get(pending.socketId);
    if (_pendSock) _pendSock.emit('power-play:rejected', { playId: playId, reason: 'Host declined' });
  });

  // ── merch-order ────────────────────────────────────────────────────────
  socket.on('merch-order', function(data) {
    if (!socket.data.userId || socket.data.userId.startsWith('anon')) return;
    var _moThNow = Date.now();
    if (_moThNow - (merchOrderThrottle.get(socket.data.userId) || 0) < 2000) return;
    merchOrderThrottle.set(socket.data.userId, _moThNow);
    var roomId     = socket.data.roomId;
    var buyerUser  = socket.data.username || 'Guest';
    var _moTgRaw = data.toGuestId || null;
    var toGuestId = (_moTgRaw && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(_moTgRaw))) ? String(_moTgRaw) : null;
    if (!roomId) return;

    // Items, names and prices come from the host's catalog (lib/merchCart.js).
    var _moHostId = app.locals.liveRoomHost(roomId);
    if (_moHostId && String(_moHostId) === String(socket.data.userId)) {
      io.to(socket.id).emit('merch-order-error', { message: 'This is your own shop: buyers see it from your room.' });
      return;
    }
    var _moCart = merchCart.priceCart(db, _moHostId, data.items);
    if (!_moCart.ok) { io.to(socket.id).emit('merch-order-error', { message: _moCart.error }); return; }
    var itemName   = _moCart.name;
    var priceCents = _moCart.totalCents;
    // Stripe's USD minimum is 50 cents.
    if (priceCents < 50 || priceCents > 50000) {
      io.to(socket.id).emit('merch-order-error', { message: 'Orders must be between $0.50 and $500.' });
      return;
    }

    var _moSaRow = db.prepare('SELECT up.stripe_account_id FROM rooms r JOIN user_profiles up ON up.user_id = r.host_id WHERE r.room_id = ?').get(roomId);
    var _moCreatorStripeAccountId = (_moSaRow && /^acct_[A-Za-z0-9]{8,32}$/.test(_moSaRow.stripe_account_id || '')) ? _moSaRow.stripe_account_id : '';
    if (!_moCreatorStripeAccountId) { io.to(socket.id).emit('merch-order-error', { message: 'This creator hasn\'t set up payouts yet, so payments are off in this room.' }); return; }

    var creatorCents  = Math.floor(priceCents * CREATOR_SPLIT);
    var platformCents = priceCents - creatorCents;
    var orderId       = uuidv4();
    var ts            = Math.floor(Date.now() / 1000);

    function _commitMerchOrder() {
      try { merchCart.takeStock(db, _moCart.lines); } catch (stErr) { logger.warn('[merch-order] stock update failed: ' + stErr.message); }
      try {
        db.prepare(
          'INSERT INTO gifts (id, room_id, from_user, emoji, name, value_cents, creator_cents, platform_cents, ts, to_guest_id, from_user_id)' +
          ' VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(orderId, roomId, buyerUser, '👕', itemName, priceCents, creatorCents, platformCents, ts, toGuestId, String(socket.data.userId));
      } catch (dbErr) {
        logger.error('[merch-order] DB insert failed: ' + dbErr.message);
      }

      try {
        var mRoom = rooms.get(roomId);
        var hostId = mRoom ? (mRoom.hostUserId || mRoom.hostSocketId) : roomId;
        analytics.recordEarning(hostId, roomId, 'merch', priceCents, itemName + ' by ' + buyerUser, orderId);
      } catch(ae) { logger.warn('[merch-order] analytics: ' + ae.message); }

      io.to(roomId).emit('merch-order-received', {
        id:            orderId,
        buyerUser:     buyerUser,
        itemName:      itemName,
        priceCents:    priceCents,
        creatorCents:  creatorCents,
        platformCents: platformCents,
        toGuestId:     toGuestId,
        ts:            ts
      });

      var mRoom3 = rooms.get(roomId);
      if (mRoom3 && mRoom3.hostSocketId) {
        io.to(mRoom3.hostSocketId).emit('earnings-update', {
          amount: creatorCents,
          type:   'merch',
          source: buyerUser,
          item:   itemName,
          ts:     ts
        });
      }
      if (mRoom3 && mRoom3.hostUserId) {
        io.to('user:' + mRoom3.hostUserId).emit('notification', {
          type:    'merch',
          message: '👕 ' + buyerUser + ' bought ' + itemName + ' ($' + (priceCents / 100).toFixed(2) + ')',
          ts:      Date.now()
        });
      }

      if (priceCents >= 100) {
        autoAura(roomId, function(cb, k) { aura.triggerGift(roomId, buyerUser, itemName, priceCents, cb, k); });
      }
    }

    stripeModule.createGiftCharge(socket.data.userId, roomId, priceCents, _moCreatorStripeAccountId)
      .then(function(piResult) {
        io.to(socket.id).emit('merch-order-payment-intent', {
          clientSecret:    piResult.clientSecret,
          paymentIntentId: piResult.paymentIntentId,
        });
        _payLater(piResult.paymentIntentId, 'merch', {
          table: 'gifts',
          row: { id: orderId, room_id: roomId, from_user: buyerUser, emoji: '👕', name: itemName, value_cents: priceCents, creator_cents: creatorCents, platform_cents: platformCents, ts: ts, to_guest_id: toGuestId },
          stockLines: _moCart.lines,
          earning: { hostId: _roomHostId(roomId), roomId: roomId, type: 'merch', cents: priceCents, note: itemName + ' by ' + buyerUser, sourceId: orderId },
          notify: '👕 ' + buyerUser + ' bought ' + itemName + ' ($' + (priceCents / 100).toFixed(2) + ')',
        }, _commitMerchOrder);
      })
      .catch(function(err) {
        logger.error('[merch-order] createGiftCharge failed: ' + err.message);
        io.to(socket.id).emit('merch-order-error', { message: _payFailMessage(err, 'Payment setup failed — order not recorded') });
      });
  });

  // ── speaking ───────────────────────────────────────────────────────────
  socket.on('speaking', function(data) {
    var userId  = socket.data.userId;
    if (!userId || userId.startsWith('anon')) return;
    var roomId  = socket.data.roomId;
    var guestId = socket.data.guestId;
    if (!roomId || !guestId) return;
    var _spNow = Date.now();
    if (_spNow - (speakingThrottle.get(socket.data.userId) || 0) < 250) return;
    speakingThrottle.set(socket.data.userId, _spNow);
    var _isSpeaking = data && !!data.speaking;
    if (rooms.has(roomId)) liveCards.noteSpeaking(rooms.get(roomId), guestId, _isSpeaking, _spNow);
    io.volatile.to(roomId).emit('speaking', { guestId: guestId, speaking: _isSpeaking });
    // Upgrade active-speaker video to r2 (900 kbps) while speaking; drop back to r1
    // (300 kbps default) when silent — O(subscribers) but fine for ≤20 seats.
    // While screen sharing keep layer 2 regardless of voice activity: dropping the
    // sharer's video quality mid-presentation because they paused speaking is distracting.
    var _ssNow = screenShareState.get(roomId);
    var _targetLayer = (_isSpeaking || (_ssNow && _ssNow.userId === guestId)) ? 2 : 1;
    mediasoup.setPreferredLayersByGuestId(guestId, _targetLayer).catch(function() {});
  });

  // ── consumer:adapt-layer ──────────────────────────────────────────────
  // Viewer requests a layer change across ALL their video consumers (adaptive quality).
  // Emitted by the client when recv bandwidth is poor (spatialLayer 0) or recovering (2).
  socket.on('consumer:adapt-layer', function(data) {
    if (!data) return;
    var layer = Math.min(2, Math.max(0, Number(data.spatialLayer) || 0));
    var _roomId = socket.data.roomId;
    var _ss = _roomId ? screenShareState.get(_roomId) : null;
    // Don't let adaptive bandwidth downgrade a screen-share consumer — it was boosted
    // to layer 2 intentionally and dropping it makes shared content unreadable.
    if (_ss && _ss.userId && layer < 2) {
      mediasoup.setSocketConsumerPreferredLayersExcept(socket.id, layer, _ss.userId).catch(function() {});
    } else {
      mediasoup.setSocketConsumerPreferredLayers(socket.id, layer).catch(function() {});
    }
  });

  // ── consumer:set-layer ────────────────────────────────────────────────
  // Allows a viewer to request a specific simulcast layer for a single guest's video
  // (e.g. upgrade when spotlighted, downgrade when un-spotlighted).
  // Only affects THIS viewer's consumer — uses per-viewer per-guest setter so other
  // viewers of the same guest are unaffected.
  socket.on('consumer:set-layer', function(data) {
    if (!data) return;
    var roomId = socket.data.roomId;
    var guestId = String(data.guestId || '');
    if (!roomId || !guestId) return;
    var layer = Math.min(2, Math.max(0, Number(data.spatialLayer) || 0));
    mediasoup.setSocketConsumerPreferredLayerForGuest(socket.id, guestId, layer).catch(function() {});
  });

  // ── consumer-layers (low-bandwidth mode layer cap) ─────────────────────
  // Frontend emits this with { producerId, spatialLayer, temporalLayer }
  // when the viewer toggles low-bandwidth mode. We look up the producer's
  // owner via producerOwners and call setPreferredLayers on that consumer.
  socket.on('consumer-layers', function(data) {
    if (!data || !data.producerId) return;
    var _guestId = producerOwners.get(String(data.producerId));
    if (!_guestId) return;
    var layer = Math.min(2, Math.max(0, Number(data.spatialLayer) || 0));
    mediasoup.setSocketConsumerPreferredLayerForGuest(socket.id, _guestId, layer).catch(function() {});
  });

  // ── hand-raise ─────────────────────────────────────────────────────────
  socket.on('hand-raise', function(data) {
    var userId   = socket.data.userId;
    if (!userId || userId.startsWith('anon')) return;
    var roomId   = socket.data.roomId;
    var guestId  = socket.data.guestId;
    var username = socket.data.username || guestId;
    if (!roomId) return;
    var _hrNow = Date.now();
    if (_hrNow - (handRaiseThrottle.get(socket.data.userId) || 0) < 500) return;
    handRaiseThrottle.set(socket.data.userId, _hrNow);
    var _hrTs = Math.floor(Date.now() / 1000);
    var _hrMap = roomRaisedHands.get(roomId);
    if (!_hrMap) { _hrMap = new Map(); roomRaisedHands.set(roomId, _hrMap); }
    _hrMap.set(guestId, { username: username, ts: _hrTs });
    io.to(roomId).emit('hand-raise', { guestId: guestId, username: username, ts: _hrTs });

    // Fire outbound webhook for hand.raised — notify host's subscribers
    try {
      var _hrRoom = rooms.get(roomId);
      var _hrHostId = _hrRoom && _hrRoom.hostUserId;
      if (_hrHostId) {
        webhookService.fireWebhooks(_hrHostId, socket.data.tenantId || '', 'hand.raised', {
          roomId: roomId, guestId: guestId, username: username, ts: _hrTs,
        });
      }
    } catch (_whHr) {}
  });

  // ── hand-lower ─────────────────────────────────────────────────────────
  socket.on('hand-lower', function(data) {
    var roomId  = socket.data.roomId;
    if (!roomId) return;
    var _hlNow = Date.now();
    if (_hlNow - (handRaiseThrottle.get(socket.data.userId) || 0) < 500) return;
    handRaiseThrottle.set(socket.data.userId, _hlNow);
    var _hlGuest;
    if (socket.data.role === 'host' || socket.data.role === 'cohost') {
      var _hlRaw = String((data && data.guestId) || socket.data.guestId || '');
      if (_hlRaw && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(_hlRaw)) return;
      _hlGuest = _hlRaw || socket.data.guestId;
    } else {
      _hlGuest = socket.data.guestId;
    }
    var _hlMap = roomRaisedHands.get(roomId);
    if (_hlMap) { _hlMap.delete(_hlGuest); if (_hlMap.size === 0) roomRaisedHands.delete(roomId); }
    io.to(roomId).emit('hand-lower', { guestId: _hlGuest });
  });

  // ── mute-all ───────────────────────────────────────────────────────────
  socket.on('mute-all', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var _maRoom = rooms.get(roomId);
    if (_maRoom) {
      var _maSeen = {};
      _maRoom.guests.forEach(function(g) {
        if (_maSeen[g.guestId] || hostControls.canControl(g.role) || g.guestId === socket.data.userId) return;
        _maSeen[g.guestId] = 1;
        hostControls.setHostMuted(_maRoom, g.guestId, true);
        _hostMuteAudio(roomId, g.guestId, true);
      });
      if (_maRoom.whipFeeds) _maRoom.whipFeeds.forEach(function(f) {
        hostControls.setHostMuted(_maRoom, f.feedId, true);
        _hostMuteAudio(roomId, f.feedId, true);
      });
    }
    io.to(roomId).emit('mute-all', { by: socket.data.userId });
    io.to(roomId).emit('chat-message', {
      userId:   'system',
      username: 'SeeWhy LIVE',
      message:  '🔇 ' + (socket.data.username || 'Host') + ' muted all participants',
      ts:       Math.floor(Date.now() / 1000)
    });
  });

  // ── host-private-msg (host→specific guest) ──────────────────────────────
  socket.on('host-private-msg', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || !data || !data.text || !data.toGuestId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var text = String(data.text).slice(0, 120);
    var toSockets = Array.from(io.sockets.sockets.values()).filter(function(s) {
      return s.data.roomId === roomId && s.data.userId === data.toGuestId;
    });
    toSockets.forEach(function(s) {
      s.emit('host-private-msg', { text: text, from: data.from || socket.data.username || 'Host' });
    });
  });

  // ── host-broadcast-overlay ────────────────────────────────────────────
  socket.on('host-broadcast-overlay', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || !data || !data.text) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var text = String(data.text).slice(0, 200);
    io.to(roomId).emit('broadcast-overlay', { text: text, from: socket.data.username || 'Host' });
  });

  // ── stage-join-request (viewer requests to join locked stage) ──────────
  socket.on('stage-join-request', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    var room = rooms.get(roomId);
    if (!room) return;
    var _sjrGuestId = socket.data.userId;
    // Signed-in viewers only; anyone already on stage has nothing to ask for.
    if (!stageQueue.isUserId(_sjrGuestId)) { socket.emit('stage-join-denied', { reason: 'sign_in_required' }); return; }
    if (stageQueue.isOnStage(room, _sjrGuestId)) return;
    // Open stage (the default): anyone in the room who turns their camera on
    // joins it straight away, live or not. The same checks as a host approval
    // apply (21+, stage seats, plan cap). A locked stage asks the host first.
    if (!room.stageLocked && !(room.stageRemoved && room.stageRemoved.has(_sjrGuestId))) {
      var _sjrRes = stageQueue.promote(_stageCtx, roomId, room, _sjrGuestId);
      if (!_sjrRes.ok) { socket.emit('stage-join-failed', { guestId: _sjrGuestId, reason: _sjrRes.reason, self: true }); return; }
      _auditRole(roomId, socket, _sjrGuestId, 'viewer', 'stage');
      emitAboutGuest(roomId, room, _sjrGuestId, 'stage-join-approved', { guestId: _sjrGuestId, open: true });
      return;
    }
    var _sjrMap = pendingJoinRequests.get(roomId);
    if (!_sjrMap) { _sjrMap = new Map(); pendingJoinRequests.set(roomId, _sjrMap); }
    if (!_sjrMap.has(_sjrGuestId) && _sjrMap.size >= 50) { socket.emit('stage-join-denied', { reason: 'queue_full' }); return; }
    _sjrMap.set(_sjrGuestId, { username: socket.data.username || _sjrGuestId, ts: Math.floor(Date.now() / 1000) });
    io.sockets.sockets.forEach(function(s) {
      if (s.data.roomId === roomId && (s.data.role === 'host' || s.data.role === 'owner' || s.data.role === 'cohost')) {
        s.emit('stage-join-requested', { guestId: _sjrGuestId, username: socket.data.username || _sjrGuestId });
      }
    });
  });

  socket.on('stage-join-approve', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || !data || !data.guestId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'owner' && socket.data.role !== 'cohost') return;
    var guestId = String(data.guestId);
    var room = rooms.get(roomId);
    var _sjaMap = pendingJoinRequests.get(roomId);
    var _sjaHands = roomRaisedHands.get(roomId);
    // Approve only someone who asked: a stage request or a raised hand both count,
    // so the host can bring a raised hand on stage in one tap (no second prompt).
    var _sjaAsked = !!(_sjaMap && _sjaMap.has(guestId));
    var _sjaHand  = !!(_sjaHands && _sjaHands.has(guestId));
    if (!room || (!_sjaAsked && !_sjaHand)) return;
    var _sjaClear = function() {
      if (_sjaMap) { _sjaMap.delete(guestId); if (_sjaMap.size === 0) pendingJoinRequests.delete(roomId); }
      if (_sjaHand) {
        _sjaHands.delete(guestId);
        if (_sjaHands.size === 0) roomRaisedHands.delete(roomId);
        io.to(roomId).emit('hand-lower', { guestId: guestId });
      }
    };
    // "Approve to backstage": they join with camera and mic, but off air.
    var _sjaBack = !!data.backstage && !stageQueue.isOnStage(room, guestId);
    if (_sjaBack) backstage.set(room, guestId, true);
    // Panel mode: the question seat, for a set time (lib/panelMode.js).
    var _sjaAsk = !!data.ask && !_sjaBack && panelMode.isOn(room) && !stageQueue.isOnStage(room, guestId);
    if (data.ask && !_sjaAsk) { socket.emit('stage-join-failed', { guestId: guestId, reason: panelMode.isOn(room) ? 'already_on' : 'panel_off' }); return; }
    if (_sjaAsk) {
      var _askName = (_sjaHands && _sjaHands.get(guestId) && _sjaHands.get(guestId).username) || (_sjaMap && _sjaMap.get(guestId) && _sjaMap.get(guestId).username) || 'Guest';
      var _ask = panelMode.startAsk(room, guestId, _askName, Date.now());
      if (!_ask.ok) { socket.emit('stage-join-failed', { guestId: guestId, reason: _ask.reason }); return; }
    }
    var result = stageQueue.promote(_stageCtx, roomId, room, guestId);
    if (!result.ok && _sjaBack) backstage.set(room, guestId, false);
    if (!result.ok && _sjaAsk) panelMode.endAsk(room, guestId);
    if (result.ok && _sjaAsk) {
      var _prevT = _panelTimers.get(roomId); if (_prevT) clearTimeout(_prevT);
      var _askT = setTimeout(function() { _panelTimers.delete(roomId); var r2 = rooms.get(roomId); if (r2 && panelMode.isAsker(r2, guestId)) _panelEndAsk(roomId, r2, 'time'); }, room.panel.askSeconds * 1000);
      if (_askT.unref) _askT.unref();
      _panelTimers.set(roomId, _askT);
    }
    if (!result.ok) {
      // stage_full keeps them in the queue; not_in_room drops the stale request.
      if (result.reason === 'not_in_room') _sjaClear();
      socket.emit('stage-join-failed', { guestId: guestId, reason: result.reason });
      return;
    }
    _sjaClear();
    _auditRole(roomId, socket, guestId, 'viewer', backstage.isBackstage(room, guestId) ? 'backstage' : 'stage');
    // The room event already reaches the guest's own sockets.
    emitAboutGuest(roomId, room, guestId, 'stage-join-approved', { guestId: guestId, backstage: backstage.isBackstage(room, guestId), ask: _sjaAsk || undefined, askSeconds: _sjaAsk ? room.panel.askSeconds : undefined });
    if (panelMode.isOn(room)) _panelPush(roomId, room);
  });

  socket.on('stage-join-deny', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || !data || !data.guestId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'owner' && socket.data.role !== 'cohost') return;
    var _sjdMap = pendingJoinRequests.get(roomId);
    if (_sjdMap) { _sjdMap.delete(data.guestId); if (_sjdMap.size === 0) pendingJoinRequests.delete(roomId); }
    // Notify the denied guest
    var _deniedGuestId = data.guestId;
    var targetSockets = Array.from(io.sockets.sockets.values()).filter(function(s) {
      return s.data.roomId === roomId && s.data.userId === _deniedGuestId;
    });
    targetSockets.forEach(function(s) { s.emit('stage-join-denied', { guestId: _deniedGuestId, reason: 'host_denied' }); });
    // Notify all host/cohost sockets so they can clear the request from their queue
    io.sockets.sockets.forEach(function(s) {
      if (s.data.roomId === roomId && (s.data.role === 'host' || s.data.role === 'cohost' || s.data.role === 'owner') && s.id !== socket.id) {
        s.emit('stage-join-denied', { guestId: _deniedGuestId });
      }
    });
  });

  // ── confetti-burst ─────────────────────────────────────────────────────
  socket.on('confetti-burst', function() {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'owner' && socket.data.role !== 'cohost') return;
    io.to(roomId).emit('confetti-burst');
  });

  // ── shoutout ───────────────────────────────────────────────────────────
  // /shout @username chat command → broadcast shoutout overlay to room.
  socket.on('shoutout', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || !data || !data.username) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost' && socket.data.role !== 'owner' && socket.data.role !== 'admin') return;
    io.to(roomId).emit('shoutout', { username: String(data.username).slice(0, 40), by: socket.data.username || 'Host' });
  });

  // ── room-timer-start / room-timer-stop ─────────────────────────────────
  socket.on('room-timer-start', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'owner' && socket.data.role !== 'cohost') return;
    var seconds = data && data.seconds ? Math.min(Math.max(parseInt(data.seconds, 10) || 30, 5), 3600) : 30;
    roomTimerState.set(roomId, { seconds: seconds, startTs: Date.now() });
    io.to(roomId).emit('room-timer', { active: true, seconds: seconds });
  });

  socket.on('room-timer-stop', function() {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'owner' && socket.data.role !== 'cohost') return;
    roomTimerState.delete(roomId);
    io.to(roomId).emit('room-timer', { active: false });
  });

  // ── ticker-start / ticker-stop ─────────────────────────────────────────
  socket.on('ticker-start', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'owner' && socket.data.role !== 'cohost') return;
    var text = data && data.text ? String(data.text).slice(0, 200) : '';
    tickerState.set(roomId, { text: text });
    io.to(roomId).emit('ticker', { active: true, text: text, from: socket.data.username || 'Host' });
    stateTouch(roomId, 'ticker', text ? { text: text } : null, socket.data.username);
  });

  socket.on('ticker-stop', function() {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'owner' && socket.data.role !== 'cohost') return;
    tickerState.delete(roomId);
    io.to(roomId).emit('ticker', { active: false });
    stateTouch(roomId, 'ticker', null, socket.data.username);
  });

  // ── unmute-all ─────────────────────────────────────────────────────────
  socket.on('unmute-all', function() {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'owner' && socket.data.role !== 'cohost') return;
    var _uaRoom = rooms.get(roomId);
    if (_uaRoom && _uaRoom.hostMuted) {
      Array.from(_uaRoom.hostMuted).forEach(function(gid) {
        hostControls.setHostMuted(_uaRoom, gid, false);
        _hostMuteAudio(roomId, gid, false);
      });
    }
    // Lifts host mutes only: nobody's mic is switched on for them.
    io.to(roomId).emit('unmute-all', { by: socket.data.userId });
  });

  // ── brb-start / brb-end ────────────────────────────────────────────────
  socket.on('brb-start', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'owner' && socket.data.role !== 'cohost') return;
    var msg = data && data.msg ? String(data.msg).slice(0, 100) : '';
    var ts  = Math.floor(Date.now() / 1000);
    brbState.set(roomId, { msg: msg, ts: ts });
    io.to(roomId).emit('brb', { active: true, msg: msg, from: socket.data.username || 'Host', ts: ts });
    stateTouch(roomId, 'brb', { msg: msg }, socket.data.username);
  });

  socket.on('brb-end', function() {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'owner' && socket.data.role !== 'cohost') return;
    brbState.delete(roomId);
    io.to(roomId).emit('brb', { active: false });
    stateTouch(roomId, 'brb', null, socket.data.username);
  });

  // ── soundboard ─────────────────────────────────────────────────────────
  socket.on('soundboard', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'owner' && socket.data.role !== 'cohost') return;
    var VALID = { applause: 1, drumroll: 1, airhorn: 1, chaching: 1, fanfare: 1, boom: 1 };
    var sound = data && data.sound && VALID[data.sound] ? data.sound : null;
    if (!sound) return;
    io.to(roomId).emit('soundboard', { sound: sound });
  });

  // ── sentiment-start / sentiment-vote / sentiment-end ───────────────────
  socket.on('sentiment-start', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'owner' && socket.data.role !== 'cohost') return;
    var question = data && data.question ? String(data.question).slice(0, 120) : 'Quick check-in!';
    var endTs = Date.now() + 30000;
    sentimentState.set(roomId, { question: question, yesCount: 0, noCount: 0, endTs: endTs, voters: new Set() });
    io.to(roomId).emit('sentiment-poll', { active: true, question: question, yesCount: 0, noCount: 0, endTs: endTs });
    setTimeout(function() {
      var state = sentimentState.get(roomId);
      if (!state || state.endTs !== endTs) return; // a newer poll replaced this one
      io.to(roomId).emit('sentiment-poll', { active: false, yesCount: state.yesCount, noCount: state.noCount });
      sentimentState.delete(roomId);
    }, 30000);
  });

  socket.on('sentiment-vote', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || !data || !data.vote) return;
    var vote = data.vote === 'yes' ? 'yes' : 'no';
    var state = sentimentState.get(roomId);
    if (!state || Date.now() > state.endTs) return;
    var uid = socket.data.userId || socket.id;
    if (state.voters.has(uid)) return;
    state.voters.add(uid);
    if (vote === 'yes') state.yesCount++;
    else state.noCount++;
    io.to(roomId).emit('sentiment-update', { yesCount: state.yesCount, noCount: state.noCount });
  });

  socket.on('sentiment-end', function() {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'owner' && socket.data.role !== 'cohost') return;
    var state = sentimentState.get(roomId);
    io.to(roomId).emit('sentiment-poll', { active: false, yesCount: state ? state.yesCount : 0, noCount: state ? state.noCount : 0 });
    sentimentState.delete(roomId);
  });

  // ── spotlight-guest / spotlight-end ────────────────────────────────────
  // Host broadcasts a featured-view directive so all viewers focus on one guest.
  socket.on('spotlight-guest', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || !data || !data.guestId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'owner' && socket.data.role !== 'cohost') return;
    spotlightState.set(roomId, { guestId: data.guestId, username: data.username || '' });
    io.to(roomId).emit('spotlight-guest', { guestId: data.guestId, username: data.username || '' });
    stateTouch(roomId, 'pinned', String(data.guestId), socket.data.username);
  });

  socket.on('spotlight-end', function() {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'owner' && socket.data.role !== 'cohost') return;
    spotlightState.delete(roomId);
    io.to(roomId).emit('spotlight-end');
    stateTouch(roomId, 'pinned', null, socket.data.username);
  });

  // ── stage-reaction ─────────────────────────────────────────────────────
  // Any participant on stage floats an emoji reaction; re-broadcast to room.
  socket.on('stage-reaction', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || !data || !data.emoji) return;
    io.to(roomId).emit('stage-reaction', { emoji: String(data.emoji).slice(0, 8), from: socket.data.userId || socket.id });
  });

  // ── lower-all-hands ────────────────────────────────────────────────────
  // Host clears every raised hand in the room at once.
  socket.on('lower-all-hands', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    roomRaisedHands.delete(roomId);
    pendingJoinRequests.delete(roomId);
    io.to(roomId).emit('lower-all-hands');
  });

  // ── request-reconnect ──────────────────────────────────────────────────
  // Host asks a specific guest to reconnect (e.g. their stream quality is poor).
  // Delivers a 'please-reconnect' event directly to that user's socket room.
  socket.on('request-reconnect', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || !data || !data.guestId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'owner' && socket.data.role !== 'cohost') return;
    var targetId = String(data.guestId || '').trim().slice(0, 64);
    if (!targetId) return;
    io.to('user:' + targetId).emit('please-reconnect', {
      by: socket.data.username || 'Host',
      roomId: roomId,
    });
  });

  // ── Panel mode (lib/panelMode.js) ─────────────────────────────────────
  socket.on('panel-mode:set', function(data, ack) {
    var cb = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId) return cb({ ok: false, error: 'not-in-room' });
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return cb({ ok: false, error: 'forbidden' });
    var room = getRoom(roomId);
    var r = panelMode.set(room, data, !!room.stageLocked);
    if (r.endedAsker) {
      room.panel.asker = r.endedAsker; // let _panelEndAsk send them back to watching
      _panelEndAsk(roomId, room, 'panel_off');
    }
    if (r.lockStage !== null && !!room.stageLocked !== r.lockStage) {
      room.stageLocked = r.lockStage;
      io.to(roomId).emit('stage-lock-update', { locked: r.lockStage });
      stateTouch(roomId, 'stageLocked', r.lockStage, socket.data.username);
    }
    _panelPush(roomId, room);
    cb({ ok: true, panel: panelMode.publicState(room, _stageCount(room)) });
  });
  // The room page asks once it is listening (the join-time push can arrive first).
  socket.on('panel-mode:get', function(_d, ack) {
    if (typeof ack !== 'function') return;
    var room = socket.data.roomId && rooms.get(socket.data.roomId);
    ack(room ? panelMode.publicState(room, _stageCount(room)) : { on: false });
  });
  socket.on('panel:end-ask', function() {
    var roomId = socket.data.roomId; var room = roomId && rooms.get(roomId);
    if (!room || !panelMode.isOn(room) || !room.panel.asker) return;
    var crew = socket.data.role === 'host' || socket.data.role === 'cohost';
    if (!crew && !panelMode.isAsker(room, socket.data.userId)) return;
    _panelEndAsk(roomId, room, crew ? 'ended' : 'done');
  });

  // ── lock-stage ─────────────────────────────────────────────────────────
  socket.on('lock-stage', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var room   = getRoom(roomId);
    var locked = Boolean(data && data.locked);
    room.stageLocked = locked;
    io.to(roomId).emit('stage-lock-update', { locked: locked });
    stateTouch(roomId, 'stageLocked', locked, socket.data.username);
  });

  // ── overlay-update ────────────────────────────────────────────────────
  socket.on('overlay-update', function(data) {
    if (!data) return;
    var roomId = socket.data.roomId;
    if (!roomId || !data.overlay) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var _ovNow = Date.now();
    if (_ovNow - (overlayThrottle.get(socket.id) || 0) < 500) return;
    overlayThrottle.set(socket.id, _ovNow);
    var safeOverlay;
    try {
      var _ovStr = JSON.stringify(data.overlay);
      if (!_ovStr || _ovStr.length > 4096) return;
      safeOverlay = JSON.parse(_ovStr);
    } catch(e) { return; }
    overlays.set(roomId, safeOverlay);
    io.to(roomId).emit('overlay-update', { overlay: safeOverlay });
  });

  // ── watch-party ────────────────────────────────────────────────────────
  socket.on('watch-party-start', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var room = getRoom(roomId);
    room.watchParty = { videoId: null, url: null, playing: false, position: 0, ts: Date.now() };
    var hostName = socket.data.username || 'Host';
    io.to(roomId).emit('watch-party-started', { ts: Math.floor(Date.now() / 1000) });
    io.to(roomId).emit('chat-message', {
      userId:   'system',
      username: 'SeeWhy LIVE',
      message:  '🎉 ' + hostName + ' started a Watch Party! Sync up and enjoy together.',
      ts:       Math.floor(Date.now() / 1000)
    });
  });

  // ── 🎬 Play a notebook video in the room (lib/notebookMedia.js share links) ──
  // Host or co-host only; the link must be one of our own short-lived /api/nbmedia/play/ links.
  // Everyone's player starts at the same point (startedAt), late joiners ask with panel-video-get.
  socket.on('panel-video', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId || !data) return done({ ok: false });
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return done({ ok: false, error: 'Only the host or a co-host can play a video.' });
    var room = getRoom(roomId);
    if (data.action === 'stop') {
      room.panelVideo = null;
      io.to(roomId).emit('panel-video', { action: 'stop', by: socket.data.username || 'Host' });
      return done({ ok: true });
    }
    var raw = String(data.url || '').slice(0, 300);
    var u = null; try { u = new URL(raw, 'https://local.invalid'); } catch (e) { u = null; }
    var tok = u && /^\/api\/nbmedia\/play\/([0-9a-f]{48})(\.mp4|\.mp3)$/.exec(u.pathname);
    if (!tok || !notebookMedia || !notebookMedia.shared(tok[1], tok[2])) return done({ ok: false, error: 'That link has ended. Pick it again.' });
    var isAudio = tok[2] === '.mp3';
    room.panelVideo = { url: raw, audio: isAudio, title: String(data.title || (isAudio ? 'Notebook audio' : 'Notebook video')).replace(/[\u0000-\u001f<>]/g, '').slice(0, 100), startedAt: Date.now(), by: socket.data.username || 'Host' };
    io.to(roomId).emit('panel-video', Object.assign({ action: 'play' }, room.panelVideo));
    done({ ok: true });
  });
  socket.on('panel-video-get', function(_d, ack) {
    if (typeof ack !== 'function') return;
    var roomId = socket.data.roomId;
    var room = roomId && rooms.get(roomId);
    var pv = room && room.panelVideo;
    if (pv && pv.startedAt < Date.now() - 6 * 3600000) { room.panelVideo = null; pv = null; }
    ack(pv ? Object.assign({ action: 'play' }, pv) : { action: 'stop' });
  });

  socket.on('watch-party-url', function(data) {
    if (!data) return;
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (!data.videoId && !data.url) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var safeUrl = '';
    var urlDomain = '';
    if (data.url) {
      if (!/^https:\/\//i.test(String(data.url))) return;
      safeUrl = String(data.url).slice(0, 500);
      try {
        urlDomain = new URL(safeUrl).hostname.replace(/^www\./, '');
      } catch (_) { urlDomain = ''; }
    }
    // Validate YouTube video IDs (11 alphanumeric/dash/underscore chars)
    var _wpVideoId = null;
    if (data.videoId) {
      var _rawVid = String(data.videoId).slice(0, 200);
      _wpVideoId = /^[A-Za-z0-9_-]{11}$/.test(_rawVid) ? _rawVid : null;
      if (!_wpVideoId && !safeUrl) return;
    }
    var room = getRoom(roomId);
    if (!room.watchParty) room.watchParty = { playing: false, position: 0, ts: Date.now() };
    var WATCH_PARTY_TYPES = ['youtube', 'twitch', 'direct'];
    var rawType = data.type || (data.videoId ? 'youtube' : 'direct');
    var type = WATCH_PARTY_TYPES.includes(String(rawType)) ? String(rawType) : 'direct';
    room.watchParty.videoId   = _wpVideoId;
    room.watchParty.url       = safeUrl;
    room.watchParty.type      = type;
    room.watchParty.urlDomain = urlDomain;
    io.to(roomId).emit('watch-party-url', { videoId: _wpVideoId, url: safeUrl, type: type, urlDomain: urlDomain });
  });

  socket.on('watch-party-play', function(data) {
    if (!data) return;
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var _wpPlayNow = Date.now();
    if (_wpPlayNow - (watchPartyThrottle.get(socket.id) || 0) < 250) return;
    watchPartyThrottle.set(socket.id, _wpPlayNow);
    var room = getRoom(roomId);
    var now = _wpPlayNow;
    var _rawPos = Number(data.position);
    var position = (Number.isFinite(_rawPos) && _rawPos >= 0 && _rawPos <= 86400) ? _rawPos : 0;
    if (!room.watchParty) room.watchParty = {};
    room.watchParty.playing  = true;
    room.watchParty.position = position;
    room.watchParty.ts       = now;
    io.to(roomId).emit('watch-party-play', { position: position, timestamp: now });
  });

  socket.on('watch-party-pause', function(data) {
    if (!data) return;
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var _wpPauseNow = Date.now();
    if (_wpPauseNow - (watchPartyThrottle.get(socket.id) || 0) < 250) return;
    watchPartyThrottle.set(socket.id, _wpPauseNow);
    var room = getRoom(roomId);
    var _rawPausePos = Number(data.position);
    var position = (Number.isFinite(_rawPausePos) && _rawPausePos >= 0 && _rawPausePos <= 86400) ? _rawPausePos : 0;
    if (!room.watchParty) room.watchParty = {};
    room.watchParty.playing  = false;
    room.watchParty.position = position;
    room.watchParty.ts       = Date.now();
    io.to(roomId).emit('watch-party-pause', { position: position });
  });

  socket.on('watch-party-seek', function(data) {
    if (!data) return;
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var _wpSeekNow = Date.now();
    if (_wpSeekNow - (watchPartyThrottle.get(socket.id) || 0) < 250) return;
    watchPartyThrottle.set(socket.id, _wpSeekNow);
    var seekPos = Number(data.position);
    if (!Number.isFinite(seekPos) || seekPos < 0 || seekPos > 86400) return;
    var room = getRoom(roomId);
    if (!room.watchParty) room.watchParty = {};
    room.watchParty.position = seekPos;
    room.watchParty.ts       = Date.now();
    io.to(roomId).emit('watch-party-seek', { position: seekPos });
  });

  // Host pushes a full sync to all room viewers
  socket.on('watch-party-sync', function(data) {
    if (!data) return;
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var room = getRoom(roomId);
    if (!room.watchParty) room.watchParty = {};
    if (data.videoId !== undefined) {
      var _swVid = data.videoId ? String(data.videoId).slice(0, 200) : null;
      room.watchParty.videoId = (_swVid && /^[A-Za-z0-9_-]{11}$/.test(_swVid)) ? _swVid : null;
    }
    if (data.url !== undefined) {
      if (!/^https:\/\//i.test(String(data.url))) return;
      room.watchParty.url = String(data.url).slice(0, 500);
    }
    if (data.type !== undefined) {
      var SYNC_PARTY_TYPES = ['youtube', 'twitch', 'direct'];
      room.watchParty.type = SYNC_PARTY_TYPES.includes(String(data.type)) ? String(data.type) : 'direct';
    }
    room.watchParty.playing  = !!data.playing;
    var _syncRawPos = Number(data.position);
    room.watchParty.position = (Number.isFinite(_syncRawPos) && _syncRawPos >= 0 && _syncRawPos <= 86400) ? _syncRawPos : 0;
    room.watchParty.ts       = Date.now();
    io.to(roomId).emit('watch-party-sync', {
      videoId:  room.watchParty.videoId,
      url:      room.watchParty.url || '',
      type:     room.watchParty.type || 'youtube',
      playing:  room.watchParty.playing,
      position: room.watchParty.position,
      ts:       room.watchParty.ts
    });
  });

  // Request current watch party state (for late-joining guests/viewers)
  socket.on('watch-party-sync-request', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    var room = rooms.get(roomId);
    if (room && room.watchParty) {
      var wp = room.watchParty;
      var elapsed = wp.playing ? (Date.now() - wp.ts) / 1000 : 0;
      io.to(socket.id).emit('watch-party-sync', {
        videoId:  wp.videoId,
        url:      wp.url,
        type:     wp.type || 'youtube',
        playing:  wp.playing,
        position: wp.position + elapsed,
        ts:       Date.now()
      });
    }
  });

  // ── watch-party-bg ────────────────────────────────────────────────────
  socket.on('watch-party-bg', function(data) {
    if (!data) return;
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var presetId = String(data.presetId || 'default');
    var VALID_WP_BG = ['default', 'aurora', 'gold', 'neon', 'space', 'fire', 'ocean', 'custom'];
    if (!VALID_WP_BG.includes(presetId)) return;
    var customUrl = null;
    if (presetId === 'custom') {
      var _rawWpUrl = String(data.customUrl || '');
      if (!/^https:\/\//i.test(_rawWpUrl)) return;
      try { new URL(_rawWpUrl); } catch(e) { return; }
      customUrl = _rawWpUrl.slice(0, 500);
    }
    var room = getRoom(roomId);
    if (presetId === 'default') {
      delete room.watchPartyBg;
    } else {
      room.watchPartyBg = { presetId: presetId, customUrl: customUrl };
    }
    io.to(roomId).emit('watch-party-bg-changed', { roomId: roomId, presetId: presetId, customUrl: customUrl });
  });

  // ── bot-manual-message ─────────────────────────────────────────────────
  socket.on('bot-manual-message', function(data) {
    if (!data) return;
    var roomId = socket.data.roomId;
    if (!roomId || !data.message) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var _bmNow = Date.now();
    if (_bmNow - (botMsgThrottle.get(socket.id) || 0) < 500) return;
    botMsgThrottle.set(socket.id, _bmNow);
    var msg = String(data.message).substring(0, 300);
    io.to(roomId).emit('chat-message', {
      userId:  'swanybot',
      username: '🤖 SwanyBot',
      message: msg,
      ts: Date.now(),
      isBot: true
    });
    io.to(roomId).emit('bot-log', {
      event: 'manual',
      message: msg,
      ts: Date.now()
    });
  });

  socket.on('bot-add-trigger', function(data) {
    if (!data) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var roomId = socket.data.roomId;
    if (!roomId || !data.trigger) return;
    var _trig = data.trigger;
    if (!_trig || typeof _trig !== 'object' || !_trig.id || !_trig.keyword) return;
    io.to(roomId).emit('bot-trigger-added', { trigger: { id: String(_trig.id).slice(0, 64), keyword: String(_trig.keyword).slice(0, 50), response: String(_trig.response || '').slice(0, 500) } });
  });

  socket.on('bot-remove-trigger', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var roomId = socket.data.roomId;
    if (!roomId || !data.triggerId) return;
    var _triggerId = String(data.triggerId).slice(0, 100);
    if (!_triggerId) return;
    io.to(roomId).emit('bot-trigger-removed', { triggerId: _triggerId });
  });

  // ── room settings (audio-only, private, paywall) ──────────────────────
  socket.on('room-audio-only', function(data) {
    if (!data) return;
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var _aoEnabled = data.enabled !== undefined ? Boolean(data.enabled) : Boolean(data.audioOnly);
    if (_aoEnabled) roomAudioOnly.set(roomId, true); else roomAudioOnly.delete(roomId);
    io.to(roomId).emit('room-audio-only', { enabled: _aoEnabled, ts: Math.floor(Date.now() / 1000) });
  });

  // Host/co-host: followers-only on or off. Everyone in the room now stays.
  socket.on('room-followers-only', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    var room = roomId && rooms.get(roomId);
    if (!room) return done({ ok: false, error: 'no-room' });
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return done({ ok: false, error: 'forbidden' });
    var on = !!(data && data.enabled);
    if (!on) {
      followersGate.disable(roomId);
      io.to(roomId).emit('room-followers-only', { enabled: false, ts: Math.floor(Date.now() / 1000) });
      return done({ ok: true, enabled: false });
    }
    if (!room.hostUserId) return done({ ok: false, error: 'The host must be in the room first' });
    var present = room.userSockets ? Array.from(room.userSockets.keys()) : [];
    followersGate.enable(roomId, room.hostUserId, present).then(function(loaded) {
      if (!loaded) {
        followersGate.disable(roomId);
        return done({ ok: false, error: 'Could not load your followers. Try again in a moment.' });
      }
      _markRoomGated(roomId);
      io.to(roomId).emit('room-followers-only', { enabled: true, ts: Math.floor(Date.now() / 1000) });
      done({ ok: true, enabled: true });
    });
  });

  socket.on('room-private', function(data, ack) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    if (!data.enabled && roomPrivateMap.has(roomId)) {
      // Opening the room: everyone still knocking may come in now.
      roomDoor.waiting(roomId).forEach(function(k) {
        var sid = _knockSockets.get(roomId + ':' + k.userId);
        if (sid) io.to(sid).emit('room-knock-result', { roomId: roomId, allow: true });
        _knockSockets.delete(roomId + ':' + k.userId);
      });
      roomDoor.unlock(roomId);
      // Anyone still looking at the locked door (knocked or not) may come in now.
      io.sockets.sockets.forEach(function(_ds) {
        if (_ds.data && _ds.data.knockRoom === roomId && _ds.data.roomId !== roomId) _ds.emit('room-knock-result', { roomId: roomId, allow: true, opened: true });
      });
    }
    if (data.enabled) roomPrivateMap.set(roomId, true); else roomPrivateMap.delete(roomId);
    if (data.enabled) _markRoomGated(roomId);
    // Locking: everyone in the room now stays admitted; a fresh invite key is
    // for new people. Only the host and co-hosts are told the key.
    var _inviteKey = null;
    if (data.enabled) {
      var _lockRoom = rooms.get(roomId);
      if (_lockRoom && _lockRoom.userSockets) _lockRoom.userSockets.forEach(function(_s, uid) { roomInvite.admit(roomId, uid); });
      _inviteKey = roomInvite.lock(roomId);
    } else {
      roomInvite.unlock(roomId);
    }
    io.to(roomId).emit('room-private', { enabled: Boolean(data.enabled), ts: Math.floor(Date.now() / 1000) });
    if (_inviteKey) socket.emit('room-invite', { roomId: roomId, key: _inviteKey });
    if (typeof ack === 'function') ack({ ok: true, inviteKey: _inviteKey });
    _sendDoor(roomId);
  });

  // ── The locked room's door (lib/roomDoor.js) ──────────────────────────────
  // Someone refused at a locked room knocks; the crew is told.
  socket.on('room-knock', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.knockRoom, uid = socket.data.userId;
    if (!roomId || !roomPrivateMap.has(roomId)) return done({ error: 'This room is open now. Try joining again.', open: true });
    var r = roomDoor.knock(roomId, uid, (data && data.name) || socket.data.username);
    if (r.error) return done(r);
    _knockSockets.set(roomId + ':' + uid, socket.id);
    if (_knockSockets.size > 5000) _knockSockets.clear();
    _sendDoor(roomId);
    done({ ok: true });
  });
  // Crew: let someone in, or not now.
  socket.on('room-knock-answer', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId || (socket.data.role !== 'host' && socket.data.role !== 'cohost')) return done({ error: 'forbidden' });
    var uid = String((data && data.userId) || '').slice(0, 128);
    var k = roomDoor.answer(roomId, uid);
    if (!k) return done({ error: 'They already left' });
    var allow = !!(data && data.allow);
    if (allow) roomInvite.admit(roomId, uid);
    var sid = _knockSockets.get(roomId + ':' + uid);
    _knockSockets.delete(roomId + ':' + uid);
    if (sid) io.to(sid).emit('room-knock-result', { roomId: roomId, allow: allow });
    _sendDoor(roomId);
    done({ ok: true });
  });
  // Crew: the guest list, by @handle.
  socket.on('room-guest-add', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId || (socket.data.role !== 'host' && socket.data.role !== 'cohost')) return done({ error: 'forbidden' });
    var handle = String((data && data.handle) || '').replace(/^@+/, '').trim().slice(0, 32);
    if (!handle) return done({ error: 'Type their @name' });
    var row = null;
    try { row = db.prepare('SELECT user_id, username FROM user_profiles WHERE lower(username) = lower(?)').get(handle); } catch (e) { row = null; }
    if (!row) return done({ error: 'No one is called @' + handle });
    var r = roomDoor.addGuest(roomId, row.user_id, row.username);
    if (r.error) return done(r);
    // Already knocking? Let them straight in.
    if (roomDoor.answer(roomId, row.user_id)) {
      roomInvite.admit(roomId, row.user_id);
      var sid = _knockSockets.get(roomId + ':' + row.user_id);
      _knockSockets.delete(roomId + ':' + row.user_id);
      if (sid) io.to(sid).emit('room-knock-result', { roomId: roomId, allow: true });
    }
    _sendDoor(roomId);
    done({ ok: true, handle: row.username });
  });
  socket.on('room-guest-remove', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId || (socket.data.role !== 'host' && socket.data.role !== 'cohost')) return done({ error: 'forbidden' });
    roomDoor.removeGuest(roomId, String((data && data.userId) || '').slice(0, 128));
    _sendDoor(roomId);
    done({ ok: true });
  });
  socket.on('room-door-get', function(data, ack) {
    if (typeof ack !== 'function') return;
    var roomId = socket.data.roomId;
    if (!roomId || (socket.data.role !== 'host' && socket.data.role !== 'cohost')) return ack({ error: 'forbidden' });
    ack(Object.assign({ ok: true, locked: roomPrivateMap.has(roomId) }, _doorState(roomId)));
  });
  // Crew: a label under a guest's name on their stage tile. Everyone sees it.
  socket.on('tile-label', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId || (socket.data.role !== 'host' && socket.data.role !== 'cohost')) return done({ error: 'forbidden' });
    var gid = String((data && data.guestId) || '').slice(0, 128);
    var labels = roomDoor.setLabel(roomId, gid, data && data.label);
    if (!labels) return done({ error: 'Could not save that name' });
    io.to(roomId).emit('tile-labels', labels);
    done({ ok: true });
  });

  // Host/co-host: the show plan (segments + timer), shared by the crew.
  socket.on('show-plan', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId || (socket.data.role !== 'host' && socket.data.role !== 'cohost')) return done({ error: 'forbidden' });
    var op = data && data.op, st;
    if (op === 'get') return done({ ok: true, plan: showPlan.get(roomId) });
    if (op === 'set') st = showPlan.set(roomId, data.items);
    else if (op === 'go') st = showPlan.go(roomId, data.idx);
    else if (op === 'next') st = showPlan.next(roomId);
    else return done({ error: 'unknown' });
    if (!st) return done({ error: 'Could not update the show plan' });
    _crewEmit(roomId, 'show-plan', st);
    done({ ok: true, plan: st });
  });

  // Host/co-host: the current invite key of their locked room.
  socket.on('room-invite-get', function(data, ack) {
    if (typeof ack !== 'function') return;
    var roomId = socket.data.roomId;
    if (!roomId || (socket.data.role !== 'host' && socket.data.role !== 'cohost')) return ack({ error: 'forbidden' });
    ack({ ok: true, inviteKey: roomPrivateMap.has(roomId) ? roomInvite.key(roomId) : null });
  });

  socket.on('room-paywall', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var amountCents = Math.min(50000, Math.floor(data.amountCents || 0));
    // Paid entry is charged through Stripe only (90% creator / 10% platform),
    // so it needs a connected account and Stripe's 50c minimum.
    if (data.enabled) {
      if (amountCents < 50) { socket.emit('room-paywall-error', { error: 'Minimum entry price is $0.50' }); return; }
      if (!_hostStripeAccount(roomId)) { socket.emit('room-paywall-error', { error: 'Connect Stripe in Settings → Payouts before charging for entry' }); return; }
    }
    function _apply() {
      if (data.enabled) roomPaywallMap.set(roomId, { amountCents: amountCents }); else roomPaywallMap.delete(roomId);
      if (data.enabled) _markRoomGated(roomId);
      io.to(roomId).emit('room-paywall', { enabled: Boolean(data.enabled), amountCents: amountCents, ts: Math.floor(Date.now() / 1000) });
    }
    if (!data.enabled) return _apply();
    // Nobody could pay to get in while Stripe can't charge the account.
    _hostStripeReady(roomId).then(function(ok) {
      if (!ok) return socket.emit('room-paywall-error', { error: 'Finish your Stripe setup (Settings → Payouts) before charging for entry' });
      _apply();
    });
  });

  // ── subscribe ──────────────────────────────────────────────────────────
  socket.on('follow-creator', function(data) {
    if (!socket.data.userId || socket.data.userId.startsWith('anon')) return;
    var _fcNow = Date.now();
    if (_fcNow - (viewerReactThrottle.get('fc:' + socket.data.userId) || 0) < 30000) return;
    viewerReactThrottle.set('fc:' + socket.data.userId, _fcNow);
    var roomId   = socket.data.roomId;
    var follower = socket.data.username || 'Viewer';
    if (!roomId) return;
    var _fcRoom  = rooms.get(roomId);
    var _fcHostSock = _fcRoom && _fcRoom.hostSocketId && _fcRoom.guests && _fcRoom.guests.get(_fcRoom.hostSocketId);
    var creator  = (_fcHostSock && _fcHostSock.username) || (_fcRoom && _fcRoom.streamTitle) || 'Creator';
    if (!creator) return;
    var _cfTs = Math.floor(Date.now() / 1000);
    io.to(roomId).emit('creator-followed', { follower: follower, creator: creator, ts: _cfTs });
    broadcastStats.follow(roomId, 'u:' + socket.data.userId);
    _overlayAlert(roomId, { kind: 'follow', username: follower, ts: _cfTs });
    var _cfRoom = rooms.get(roomId);
    if (_cfRoom && _cfRoom.hostUserId) {
      io.to('user:' + _cfRoom.hostUserId).emit('notification', { type: 'follow', message: '❤️ ' + follower + ' followed you', ts: _cfTs * 1000 });
    }
  });

  // Subscribing is a Stripe Checkout (POST /api/payments/subscribe with
  // { roomId, tier }); the room hears about it from the webhook once the first
  // invoice is paid (see _announceCreatorSubscription). This socket event used
  // to announce a "subscriber" with no payment at all, and award loyalty
  // points for it; it now only points old clients at the checkout.
  socket.on('subscribe', function(data, ack) {
    if (typeof ack === 'function') ack({ ok: false, error: 'checkout_required', checkout: '/api/payments/subscribe' });
  });

  // ── live polls (server-side vote tracking) ────────────────────────────
  socket.on('poll-start', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || (socket.data.role !== 'host' && socket.data.role !== 'cohost' && socket.data.role !== 'owner' && socket.data.role !== 'admin')) return;
    var question = String(data.question || '').slice(0, 200);
    var options  = (data.options || []).slice(0, 4).map(function(o) { return String(o).slice(0, 80); });
    if (!question || options.length < 2) return;
    var id   = uuidv4();
    var opts = options.map(function(t) { return { text: t, votes: new Set() }; });
    var poll = { id: id, question: question, options: opts, createdAt: Date.now(), active: true };
    polls.set(roomId, poll);
    io.to(roomId).emit('poll-update', serializePoll(poll));
    io.to(roomId).emit('bot-log', { event: 'poll_created', message: 'Poll: ' + question, ts: Date.now() });
    var _rawDur = Number(data.durationSec);
    var pollDur = Math.min(Math.max(Number.isFinite(_rawDur) ? Math.floor(_rawDur) : 60, 5), 300);
    poll.autoEndT = setTimeout(function() {
      if (polls.get(roomId) !== poll) return;
      poll.active = false;
      io.to(roomId).emit('poll-update', serializePoll(poll));
      setTimeout(function() { if (polls.get(roomId) === poll) polls.delete(roomId); }, 5000);
    }, pollDur * 1000);
  });

  socket.on('poll-vote', function(data) {
    var roomId    = socket.data.roomId;
    if (!roomId) return;
    var _pvUserId = socket.data.userId;
    if (!_pvUserId || _pvUserId.startsWith('anon')) return;
    // New-system votes carry `option` (string) + `pollId` — handled by the poll-create
    // handler registered below. Skip here so we don't consume the throttle slot.
    if (data.optionIdx === undefined && data.optionIndex === undefined) return;
    var _pvNow = Date.now();
    var _pvKey = socket.data.userId || socket.id;
    if (_pvNow - (pollVoteThrottle.get(_pvKey) || 0) < 500) return;
    var optionIdx = Math.floor(data.optionIdx !== undefined ? data.optionIdx : Math.floor(data.optionIndex || 0));
    var poll      = polls.get(roomId);
    if (!poll || !poll.active) return;
    if (optionIdx < 0 || optionIdx >= poll.options.length) return;
    pollVoteThrottle.set(_pvKey, _pvNow);
    poll.options.forEach(function(o) { o.votes.delete(_pvKey); });
    poll.options[optionIdx].votes.add(_pvKey);
    io.to(roomId).emit('poll-update', serializePoll(poll));
  });

  socket.on('poll-end', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || (socket.data.role !== 'host' && socket.data.role !== 'cohost')) return;
    var poll = polls.get(roomId);
    if (!poll) return;
    poll.active = false;
    if (poll.autoEndT) clearTimeout(poll.autoEndT);
    io.to(roomId).emit('poll-update', serializePoll(poll));
    setTimeout(function() { if (polls.get(roomId) === poll) polls.delete(roomId); }, 5000);
  });

  // ── Q&A queue ─────────────────────────────────────────────────────────
  socket.on('qa-question', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || !data.text) return;
    var _qaUserId = socket.data.userId;
    if (!_qaUserId || _qaUserId.startsWith('anon')) return;
    var _qaNow = Date.now();
    var _qaKey = socket.data.userId || socket.id;
    if (_qaNow - (qaQuestionThrottle.get(_qaKey) || 0) < 3000) return;
    qaQuestionThrottle.set(_qaKey, _qaNow);
    var text = String(data.text).slice(0, 300);
    var id   = uuidv4();
    var user = socket.data.username || 'Guest';
    if (!qaQueues.has(roomId)) qaQueues.set(roomId, new Map());
    var queue = qaQueues.get(roomId);
    if (queue.size >= 200) return;
    queue.set(id, { id: id, username: user, text: text, upvotes: 0, ts: Date.now() });
    io.to(roomId).emit('qa-question', { id: id, username: user, text: text, upvotes: 0 });
  });

  socket.on('qa-upvote', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || !data.id) return;
    var _quUserId = socket.data.userId;
    if (!_quUserId || _quUserId.startsWith('anon')) return;
    var _quId = String(data.id);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(_quId)) return;
    var _quNow = Date.now();
    var _quKey = socket.data.userId || socket.id;
    if (_quNow - (qaUpvoteThrottle.get(_quKey) || 0) < 500) return;
    qaUpvoteThrottle.set(_quKey, _quNow);
    var queue = qaQueues.get(roomId);
    if (!queue) return;
    var item = queue.get(_quId);
    if (!item) return;
    if (!item.upvoters) item.upvoters = new Set();
    if (item.upvoters.has(_quKey)) return;
    item.upvoters.add(_quKey);
    item.upvotes += 1;
    io.to(roomId).emit('qa-upvote', { id: _quId, upvotes: item.upvotes });
  });

  socket.on('qa-dismiss', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || !data.id || !_canModChat(socket)) return;
    var _qdId = String(data.id);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(_qdId)) return;
    var queue = qaQueues.get(roomId);
    if (queue) queue.delete(_qdId);
    io.to(roomId).emit('qa-dismissed', { id: _qdId });
  });

  // ── qa-answering / qa-answering-clear ─────────────────────────────────
  socket.on('qa-answering', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    if (!data || !data.id || !data.text) return;
    var _qaA = { id: String(data.id).slice(0, 60), username: String(data.username || '').slice(0, 80), text: String(data.text).slice(0, 300) };
    qaAnsweringState.set(roomId, _qaA);
    io.to(roomId).emit('qa-answering', _qaA);
  });

  socket.on('qa-answering-clear', function() {
    var roomId = socket.data.roomId;
    if (!roomId || socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    qaAnsweringState.delete(roomId);
    io.to(roomId).emit('qa-answering-cleared', {});
  });

  // ── share-music ────────────────────────────────────────────────────────
  socket.on('share-music', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || !data.title) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var title = String(data.title).slice(0, 120);
    var style = String(data.style || '').slice(0, 60);
    var emoji = String(data.emoji || '🎵').slice(0, 4);
    var user  = socket.data.username || 'Creator';
    io.to(roomId).emit('music-shared', { title: title, style: style, emoji: emoji, sharedBy: user, ts: Date.now() });
  });

  // ── watch-react ────────────────────────────────────────────────────────
  socket.on('watch-react', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || !data.emoji) return;
    if (!socket.data.userId || socket.data.userId.startsWith('anon')) return;
    var emoji  = String(data.emoji).slice(0, 4);
    var now    = Date.now();
    var lastTs = viewerReactThrottle.get(socket.data.userId) || 0;
    if (now - lastTs < 1000) return;
    viewerReactThrottle.set(socket.data.userId, now);
    io.to(roomId).emit('watch-react', { emoji: emoji, ts: now });
  });

  // ── VS Poll ───────────────────────────────────────────────────────────
  socket.on('vs-start', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || (socket.data.role !== 'host' && socket.data.role !== 'cohost' && socket.data.role !== 'owner' && socket.data.role !== 'admin')) return;
    var sideA = String(data.sideA || 'Side A').slice(0, 60);
    var sideB = String(data.sideB || 'Side B').slice(0, 60);
    var _rawVsDur = Number(data.durationSec);
    var dur   = Math.min(Math.max(Number.isFinite(_rawVsDur) ? Math.floor(_rawVsDur) : 60, 10), 300);
    var id    = uuidv4();
    var vp    = { id: id, sideA: sideA, sideB: sideB, votesA: new Set(), votesB: new Set(), active: true, createdAt: Date.now(), endsAt: Date.now() + dur * 1000 };
    vsPolls.set(roomId, vp);
    io.to(roomId).emit('vs-update', serializeVs(vp));
    vp.autoEndT = setTimeout(function() {
      if (vsPolls.get(roomId) !== vp) return;
      vp.active = false;
      io.to(roomId).emit('vs-update', serializeVs(vp));
      setTimeout(function() { if (vsPolls.get(roomId) === vp) vsPolls.delete(roomId); }, 8000);
    }, dur * 1000);
  });

  socket.on('vs-vote', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    var _vvUserId = socket.data.userId;
    if (!_vvUserId || _vvUserId.startsWith('anon')) return;
    var _vvNow = Date.now();
    var _vvKey = socket.data.userId || socket.id;
    if (_vvNow - (vsVoteThrottle.get(_vvKey) || 0) < 500) return;
    vsVoteThrottle.set(_vvKey, _vvNow);
    var vp = vsPolls.get(roomId);
    if (!vp || !vp.active) return;
    var side = data.side; // 'A' or 'B'
    if (side !== 'A' && side !== 'B') return;
    vp.votesA.delete(_vvKey);
    vp.votesB.delete(_vvKey);
    if (side === 'A') vp.votesA.add(_vvKey);
    else vp.votesB.add(_vvKey);
    io.to(roomId).emit('vs-update', serializeVs(vp));
  });

  socket.on('vs-end', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || (socket.data.role !== 'host' && socket.data.role !== 'cohost' && socket.data.role !== 'owner' && socket.data.role !== 'admin')) return;
    var vp = vsPolls.get(roomId);
    if (!vp) return;
    vp.active = false;
    if (vp.autoEndT) clearTimeout(vp.autoEndT);
    io.to(roomId).emit('vs-update', serializeVs(vp));
    setTimeout(function() { if (vsPolls.get(roomId) === vp) vsPolls.delete(roomId); }, 8000);
  });

  // ── Judges ────────────────────────────────────────────────────────────
  socket.on('judge-assign', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || (socket.data.role !== 'host' && socket.data.role !== 'cohost' && socket.data.role !== 'owner' && socket.data.role !== 'admin')) return;
    var uid  = String(data.userId || '');
    if (!uid || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uid)) return;
    var uname = String(data.username || 'Judge').slice(0, 40);
    if (!judgeRosters.has(roomId)) judgeRosters.set(roomId, new Map());
    var roster = judgeRosters.get(roomId);
    if (roster.size >= 50) return;
    roster.set(uid, { userId: uid, username: uname, scores: [] });
    io.to(roomId).emit('judges-update', serializeJudges(roomId));
  });

  socket.on('judge-remove', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || (socket.data.role !== 'host' && socket.data.role !== 'cohost' && socket.data.role !== 'owner' && socket.data.role !== 'admin')) return;
    var uid = String(data.userId || '').slice(0, 80);
    var roster = judgeRosters.get(roomId);
    if (roster) roster.delete(uid);
    io.to(roomId).emit('judges-update', serializeJudges(roomId));
  });

  socket.on('judge-score', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    var _jsNow = Date.now();
    var uid = socket.data.userId || socket.id;
    if (_jsNow - (judgeScoreThrottle.get(uid) || 0) < 500) return;
    judgeScoreThrottle.set(uid, _jsNow);
    var roster = judgeRosters.get(roomId);
    if (!roster || !roster.has(uid)) return;
    var score = Math.min(10, Math.max(0, Math.floor(data.score || 0)));
    var label = String(data.label || '').slice(0, 40);
    var judge = roster.get(uid);
    judge.scores.push({ score: score, label: label, ts: Date.now() });
    if (judge.scores.length > 20) judge.scores = judge.scores.slice(-20);
    io.to(roomId).emit('judges-update', serializeJudges(roomId));
    io.to(roomId).emit('judge-scored', { userId: uid, username: judge.username, score: score, label: label, ts: Date.now() });
  });

  // ── clip-marker ────────────────────────────────────────────────────────
  socket.on('clip-marker', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var roomId   = socket.data.roomId;
    if (!roomId) return;
    var label    = data.label ? String(data.label).slice(0, 60) : 'Clip Marker';
    var markerId = uuidv4();
    var ts       = Math.floor(Date.now() / 1000);
    var markedBy = socket.data.username || socket.id;
    try {
      db.prepare('INSERT OR IGNORE INTO clip_markers (id, room_id, ts, label, marked_by) VALUES (?, ?, ?, ?, ?)').run(markerId, roomId, ts, label, markedBy);
    } catch(e) {
      logger.warn('[clip-marker] DB insert: ' + e.message);
    }
    io.to(socket.id).emit('clip-marked', { id: markerId, label: label, ts: ts });
    io.to(roomId).emit('bot-log', { event: 'clip_marker', message: 'Clip: ' + label + ' by ' + markedBy, ts: Date.now() });
    logger.info('[clip-marker] ' + label + ' by ' + markedBy + ' in ' + roomId);
  });

  // ── clip-render ────────────────────────────────────────────────────────
  // Host or cohost can request an HLS clip be cut to an mp4 around a marker.
  // One active FFmpeg job per user; max 90 s clip; output to /opt/seewhy/clips/.
  socket.on('clip-render', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var roomId = socket.data.roomId;
    var userId = socket.data.userId;
    if (!roomId || !userId || !data || !data.markerId) return;

    // Guard: one active job per user
    if (clipRenderJobs.has(userId)) {
      socket.emit('clip-render-error', { markerId: data.markerId, error: 'A render is already in progress' });
      return;
    }

    // Look up the marker
    var marker;
    try {
      marker = db.prepare('SELECT id, room_id, ts, label FROM clip_markers WHERE id = ? AND room_id = ?').get(String(data.markerId), roomId);
    } catch (_e) {}
    if (!marker) {
      socket.emit('clip-render-error', { markerId: data.markerId, error: 'Marker not found' });
      return;
    }

    // Build FFmpeg args — start 20 s before marker, cap at 90 s
    var hlsPath  = '/var/www/html/hls/' + roomId + '/index.m3u8';
    var clipId   = uuidv4();
    var outPath  = path.join(_CLIP_DIR, clipId + '.mp4');
    var startSec = Math.max(0, marker.ts - 20);
    var durSec   = Math.min(90, 90);  // cap at 90 s
    var label    = marker.label || 'clip';

    var args = [
      '-y',
      '-ss', String(startSec),
      '-t',  String(durSec),
      '-i',  hlsPath,
      '-c',  'copy',
      '-movflags', '+faststart',
      outPath,
    ];

    var child;
    try {
      child = childReaper.spawn('ffmpeg', args, { stdio: 'ignore' });
    } catch (spawnErr) {
      socket.emit('clip-render-error', { markerId: marker.id, error: 'FFmpeg spawn failed' });
      return;
    }

    clipRenderJobs.set(userId, child);
    try {
      db.prepare('INSERT OR IGNORE INTO clip_renders (clip_id, room_id, user_id, created_at) VALUES (?, ?, ?, ?)').run(clipId, roomId, String(userId), Math.floor(Date.now() / 1000));
    } catch (_crErr) { logger.warn('[clip-render] could not record owner: ' + _crErr.message); }
    logger.info('[clip-render] started clipId=' + clipId + ' markerId=' + marker.id + ' room=' + roomId);

    child.on('close', function(code) {
      clipRenderJobs.delete(userId);
      if (code === 0) {
        socket.emit('clip-render-done', {
          markerId: marker.id,
          clipId:   clipId,
          label:    label,
          path:     outPath,
          ts:       Math.floor(Date.now() / 1000),
        });
        // Webhook: clip.ready
        try {
          var _crRoom = rooms.get(roomId);
          var _crHostId = _crRoom ? _crRoom.hostUserId : null;
          if (_crHostId) {
            webhooks.clipReady(_crHostId, socket.data.tenantId || '', {
              roomId:   roomId,
              clipId:   clipId,
              markerId: marker.id,
              label:    label,
              path:     outPath,
              ts:       Math.floor(Date.now() / 1000),
            });
          }
        } catch (_cwErr) { logger.warn('[clip-render] webhook: ' + _cwErr.message); }
        logger.info('[clip-render] done clipId=' + clipId);
      } else {
        socket.emit('clip-render-error', { markerId: marker.id, error: 'FFmpeg exited with code ' + code });
        logger.warn('[clip-render] FFmpeg code=' + code + ' clipId=' + clipId);
      }
    });

    child.on('error', function(err) {
      clipRenderJobs.delete(userId);
      socket.emit('clip-render-error', { markerId: marker.id, error: err.message });
      logger.warn('[clip-render] FFmpeg error: ' + err.message);
    });
  });

  // ── chat-react ─────────────────────────────────────────────────────────
  socket.on('chat-react', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || !data.msgId || !data.emoji) return;
    var _crUserId = socket.data.userId;
    if (!_crUserId || _crUserId.startsWith('anon')) return;
    var _crNow = Date.now();
    var _crKey = socket.data.userId || socket.id;
    if (_crNow - (viewerReactThrottle.get(_crKey) || 0) < 500) return;
    viewerReactThrottle.set(_crKey, _crNow);
    var _msgIdStr = String(data.msgId);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(_msgIdStr)) return;
    var emoji = String(data.emoji).slice(0, 4);

    if (!chatReactions.has(roomId)) chatReactions.set(roomId, new Map());
    var roomRxns = chatReactions.get(roomId);
    if (!roomRxns.has(data.msgId)) {
      if (roomRxns.size >= 500) return;
      roomRxns.set(data.msgId, new Map());
    }
    var msgRxns = roomRxns.get(data.msgId);
    if (!msgRxns.has(emoji)) msgRxns.set(emoji, new Set());
    var emojiSet = msgRxns.get(emoji);

    var _crAdding = !emojiSet.has(_crKey);
    if (!_crAdding) {
      emojiSet.delete(_crKey);
    } else {
      emojiSet.add(_crKey);
      // Loyalty: 1 point for adding a reaction
      if (_crUserId && socket.data.tenantId) {
        loyaltyService.awardPoints({ userId: _crUserId, tenantId: socket.data.tenantId, points: 1, source: 'reaction', sourceId: null }).catch(function() {});
      }
    }

    var serialized = {};
    msgRxns.forEach(function(set, em) {
      if (set.size > 0) serialized[em] = set.size;
    });

    io.to(roomId).emit('chat-react-update', { msgId: data.msgId, reactions: serialized });
  });

  // ── super-chat ─────────────────────────────────────────────────────────
  socket.on('super-chat', function(data) {
    if (!socket.data.userId || socket.data.userId.startsWith('anon')) return;
    var _scThNow = Date.now();
    if (_scThNow - (superChatThrottle.get(socket.data.userId) || 0) < 2000) return;
    superChatThrottle.set(socket.data.userId, _scThNow);
    var roomId      = socket.data.roomId;
    var username    = socket.data.username || 'Guest';
    var userId      = socket.data.userId;
    var message     = String(data.message || '').slice(0, 200).trim();
    var amountCents = Math.floor(data.amountCents || 0);
    var VALID_SC    = [100, 200, 500, 1000, 2000, 5000];
    if (!roomId || !message || VALID_SC.indexOf(amountCents) === -1) return;

    var _scSaRow = db.prepare('SELECT up.stripe_account_id FROM rooms r JOIN user_profiles up ON up.user_id = r.host_id WHERE r.room_id = ?').get(roomId);
    var creatorStripeAccountId = (_scSaRow && /^acct_[A-Za-z0-9]{8,32}$/.test(_scSaRow.stripe_account_id || '')) ? _scSaRow.stripe_account_id : '';
    if (!creatorStripeAccountId) { io.to(socket.id).emit('super-chat-error', { message: 'This creator hasn\'t set up payouts yet, so payments are off in this room.' }); return; }

    var creatorCents  = Math.floor(amountCents * CREATOR_SPLIT);
    var platformCents = amountCents - creatorCents;
    var scId          = uuidv4();
    var ts            = Math.floor(Date.now() / 1000);
    var TIER_COLORS   = { 100: '#C9A84C', 200: '#D4854A', 500: '#C9A84C', 1000: '#FF8C42', 2000: '#FF1A3C', 5000: '#800020' };
    var tierColor     = TIER_COLORS[amountCents] || '#C9A84C';

    function _commitSuperChat() {
      try {
        db.prepare(
          'INSERT INTO super_chats (id, room_id, user_id, username, message, amount_cents, creator_cents, platform_cents, tier_color, ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(scId, roomId, userId, username, message, amountCents, creatorCents, platformCents, tierColor, ts);
      } catch(e) {
        logger.error('[super-chat] DB insert: ' + e.message);
      }
      try { var _scHost = _roomHostId(roomId); if (_scHost) analytics.recordEarning(_scHost, roomId, 'super_chat', amountCents, 'Super Chat from ' + username, scId); }
      catch (ae) { logger.warn('[super-chat] earnings: ' + ae.message); }

      // Analytics: track super-chat earnings
      var scAnalytics = getAnalytics(roomId);
      scAnalytics.sessionEarnings += amountCents;

      // Loyalty: 10 points per $1 tipped
      if (userId && socket.data.tenantId) {
        var _scLoyaltyPts = Math.floor(amountCents / 100) * 10;
        if (_scLoyaltyPts > 0) {
          loyaltyService.awardPoints({ userId: userId, tenantId: socket.data.tenantId, points: _scLoyaltyPts, source: 'tip', sourceId: scId }).catch(function() {});
        }
      }

      _overlayAlert(roomId, { id: scId, kind: 'tip', username: username, amountCents: amountCents, message: message, detail: 'Super Chat', ts: ts });
      io.to(roomId).emit('super-chat', {
        id:           scId,
        username:     username,
        message:      message,
        amountCents:  amountCents,
        creatorCents: creatorCents,
        tierColor:    tierColor,
        ts:           ts
      });

      autoAura(roomId, function(cb, k) { aura.triggerTip(roomId, username, amountCents, message, cb, k); });

      // Update session revenue first so earnings-update carries the new total
      var prevScRev = sessionRevenue.get(roomId) || 0;
      var newScRev  = prevScRev + amountCents;
      sessionRevenue.set(roomId, newScRev);

      // Push live earnings update + notification to host
      try {
        var scRoom = rooms.get(roomId);
        if (scRoom && scRoom.hostSocketId) {
          io.to(scRoom.hostSocketId).emit('earnings-update', {
            sessionCents: newScRev,
            lastCents:    amountCents,
            source:       'super-chat',
            username:     username
          });
        }
        if (scRoom && scRoom.hostUserId) {
          io.to('user:' + scRoom.hostUserId).emit('notification', { type: 'super_chat', message: '💬 ' + username + ' sent a $' + (amountCents / 100).toFixed(2) + ' Super Chat', ts: ts * 1000 });
        }
      } catch(eu) { logger.warn('[super-chat] earnings-update: ' + eu.message); }

      // Gift leaderboard — super-chat counts too
      try {
        var scLb = giftLeaderboards.get(roomId) || [];
        var scLbIdx = scLb.findIndex(function(e) { return e.userId === userId; });
        if (scLbIdx >= 0) { scLb[scLbIdx].totalCents += amountCents; scLb[scLbIdx].username = username; }
        else { scLb.push({ userId: userId, username: username, totalCents: amountCents }); }
        scLb.sort(function(a, b) { return b.totalCents - a.totalCents; });
        if (scLb.length > 500) scLb = scLb.slice(0, 500);
        giftLeaderboards.set(roomId, scLb);
        io.to(roomId).emit('gift-leaderboard', { roomId: roomId, leaders: scLb.slice(0, 10).map(function(e) { return { username: e.username, totalCents: e.totalCents }; }) });
      } catch(scLbErr) { logger.warn('[gift-lb-sc] ' + scLbErr.message); }
      var _scGoal = streamGoals.get(roomId);
      if (_scGoal && (_scGoal.type === 'revenue' || _scGoal.type === 'earnings')) {
        io.to(roomId).emit('stream-goal-progress', { roomId: roomId, currentCents: newScRev });
      }
      for (var scmi = 0; scmi < REVENUE_MILESTONES_CENTS.length; scmi++) {
        var scMil = REVENUE_MILESTONES_CENTS[scmi];
        if (newScRev >= scMil && prevScRev < scMil) {
          swanybot.onRevenueMilestone(roomId, scMil);
          break;
        }
      }
    }

    stripeModule.createGiftCharge(userId, roomId, amountCents, creatorStripeAccountId)
      .then(function(piResult) {
        io.to(socket.id).emit('super-chat-payment-intent', {
          clientSecret:    piResult.clientSecret,
          paymentIntentId: piResult.paymentIntentId,
        });
        _payLater(piResult.paymentIntentId, 'super_chat', {
          table: 'super_chats',
          row: { id: scId, room_id: roomId, user_id: userId, username: username, message: message, amount_cents: amountCents, creator_cents: creatorCents, platform_cents: platformCents, tier_color: tierColor, ts: ts },
          earning: { hostId: _roomHostId(roomId), roomId: roomId, type: 'super_chat', cents: amountCents, note: 'Super Chat from ' + username, sourceId: scId },
          alert: { id: scId, kind: 'tip', username: username, amountCents: amountCents, message: message, detail: 'Super Chat', ts: ts },
          notify: '💬 ' + username + ' sent a $' + (amountCents / 100).toFixed(2) + ' Super Chat',
        }, _commitSuperChat);
      })
      .catch(function(err) {
        logger.error('[super-chat] createGiftCharge failed: ' + err.message);
        io.to(socket.id).emit('super-chat-error', { message: _payFailMessage(err, 'Payment setup failed — super chat not recorded') });
      });
  });

  // ── super-chat:tts (Voice SuperChat) ──────────────────────────────────────
  socket.on('super-chat:tts', function(data) {
    if (!socket.data.userId || socket.data.userId.startsWith('anon')) return;
    var _ttsNow = Date.now();
    if (_ttsNow - (superChatThrottle.get(socket.data.userId) || 0) < 2000) return;
    superChatThrottle.set(socket.data.userId, _ttsNow);
    var roomId      = socket.data.roomId;
    var username    = socket.data.username || 'Guest';
    var userId      = socket.data.userId;
    var message     = String(data.message || '').slice(0, 120).trim();
    var amountCents = Math.floor(data.amountCents || 0);
    var VALID_SC    = [100, 200, 500, 1000, 2000, 5000];
    if (!roomId || !message || VALID_SC.indexOf(amountCents) === -1) return;

    var _ttsSaRow = db.prepare('SELECT up.stripe_account_id FROM rooms r JOIN user_profiles up ON up.user_id = r.host_id WHERE r.room_id = ?').get(roomId);
    var creatorStripeAccountId = (_ttsSaRow && /^acct_[A-Za-z0-9]{8,32}$/.test(_ttsSaRow.stripe_account_id || '')) ? _ttsSaRow.stripe_account_id : '';
    if (!creatorStripeAccountId) { io.to(socket.id).emit('super-chat-tts-error', { message: 'This creator hasn\'t set up payouts yet, so payments are off in this room.' }); return; }

    var rawVoice = data.voice || {};
    var voice = {
      id:    String(rawVoice.id    || 'anchor').slice(0, 20),
      label: String(rawVoice.label || 'Voice').slice(0, 30),
      emoji: String(rawVoice.emoji || '🎙').slice(0, 8),
      pitch: Math.min(2, Math.max(0, parseFloat(rawVoice.pitch) || 1)),
      rate:  Math.min(2, Math.max(0.5, parseFloat(rawVoice.rate) || 1)),
    };

    var creatorCents  = Math.floor(amountCents * CREATOR_SPLIT);
    var platformCents = amountCents - creatorCents;
    var ttsId         = uuidv4();
    var ts            = Math.floor(Date.now() / 1000);
    var TIER_COLORS   = { 100: '#C9A84C', 200: '#D4854A', 500: '#C9A84C', 1000: '#FF8C42', 2000: '#FF1A3C', 5000: '#800020' };
    var tierColor     = TIER_COLORS[amountCents] || '#C9A84C';

    function _commitTtsSuperChat() {
      try {
        db.prepare(
          'INSERT INTO super_chats (id, room_id, user_id, username, message, amount_cents, creator_cents, platform_cents, tier_color, ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(ttsId, roomId, userId, username, message, amountCents, creatorCents, platformCents, tierColor, ts);
      } catch(e) {
        logger.error('[super-chat:tts] DB insert: ' + e.message);
      }
      try { var _ttsHost = _roomHostId(roomId); if (_ttsHost) analytics.recordEarning(_ttsHost, roomId, 'super_chat', amountCents, 'Voice Super Chat from ' + username, ttsId); }
      catch (ae) { logger.warn('[super-chat:tts] earnings: ' + ae.message); }

      var ttsAnalytics = getAnalytics(roomId);
      ttsAnalytics.sessionEarnings += amountCents;

      _overlayAlert(roomId, { id: ttsId, kind: 'tip', username: username, amountCents: amountCents, message: message, detail: 'Voice Super Chat', tts: true, ts: ts });
      io.to(roomId).emit('super-chat:tts', {
        id:           ttsId,
        username:     username,
        message:      message,
        amountCents:  amountCents,
        creatorCents: creatorCents,
        tierColor:    tierColor,
        ts:           ts,
        voice:        voice,
      });

      autoAura(roomId, function(cb, k) { aura.triggerTip(roomId, username, amountCents, message, cb, k); });

      // Update session revenue first so earnings-update carries the new total
      var prevTtsRev = sessionRevenue.get(roomId) || 0;
      var newTtsRev  = prevTtsRev + amountCents;
      sessionRevenue.set(roomId, newTtsRev);

      try {
        var ttsRoom = rooms.get(roomId);
        if (ttsRoom && ttsRoom.hostSocketId) {
          io.to(ttsRoom.hostSocketId).emit('earnings-update', {
            sessionCents: newTtsRev,
            lastCents:    amountCents,
            source:       'super-chat',
            username:     username,
          });
        }
      } catch(eu) { logger.warn('[super-chat:tts] earnings-update: ' + eu.message); }

      try {
        var ttsLb = giftLeaderboards.get(roomId) || [];
        var ttsIdx = ttsLb.findIndex(function(e) { return e.userId === userId; });
        if (ttsIdx >= 0) { ttsLb[ttsIdx].totalCents += amountCents; ttsLb[ttsIdx].username = username; }
        else { ttsLb.push({ userId: userId, username: username, totalCents: amountCents }); }
        ttsLb.sort(function(a, b) { return b.totalCents - a.totalCents; });
        if (ttsLb.length > 500) ttsLb = ttsLb.slice(0, 500);
        giftLeaderboards.set(roomId, ttsLb);
        io.to(roomId).emit('gift-leaderboard', { roomId: roomId, leaders: ttsLb.slice(0, 10).map(function(e) { return { username: e.username, totalCents: e.totalCents }; }) });
      } catch(ttsLbErr) { logger.warn('[gift-lb-tts] ' + ttsLbErr.message); }

      var _ttsGoal = streamGoals.get(roomId);
      if (_ttsGoal && (_ttsGoal.type === 'revenue' || _ttsGoal.type === 'earnings')) {
        io.to(roomId).emit('stream-goal-progress', { roomId: roomId, currentCents: newTtsRev });
      }
      for (var ttsMi = 0; ttsMi < REVENUE_MILESTONES_CENTS.length; ttsMi++) {
        var ttsMil = REVENUE_MILESTONES_CENTS[ttsMi];
        if (newTtsRev >= ttsMil && prevTtsRev < ttsMil) {
          swanybot.onRevenueMilestone(roomId, ttsMil);
          break;
        }
      }
    }

    stripeModule.createGiftCharge(userId, roomId, amountCents, creatorStripeAccountId)
      .then(function(piResult) {
        io.to(socket.id).emit('super-chat-tts-payment-intent', {
          clientSecret:    piResult.clientSecret,
          paymentIntentId: piResult.paymentIntentId,
        });
        _payLater(piResult.paymentIntentId, 'super_chat', {
          table: 'super_chats',
          row: { id: ttsId, room_id: roomId, user_id: userId, username: username, message: message, amount_cents: amountCents, creator_cents: creatorCents, platform_cents: platformCents, tier_color: tierColor, ts: ts },
          earning: { hostId: _roomHostId(roomId), roomId: roomId, type: 'super_chat', cents: amountCents, note: 'Voice Super Chat from ' + username, sourceId: ttsId },
          alert: { id: ttsId, kind: 'tip', username: username, amountCents: amountCents, message: message, detail: 'Voice Super Chat', ts: ts },
          notify: '💬 ' + username + ' sent a $' + (amountCents / 100).toFixed(2) + ' voice Super Chat',
        }, _commitTtsSuperChat);
      })
      .catch(function(err) {
        logger.error('[super-chat:tts] createGiftCharge failed: ' + err.message);
        io.to(socket.id).emit('super-chat-tts-error', { message: _payFailMessage(err, 'Payment setup failed — super chat not recorded') });
      });
  });

  // ── bracket-update ─────────────────────────────────────────────────────
  socket.on('bracket-update', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var _brNow = Date.now();
    if (_brNow - (bracketThrottle.get(socket.id) || 0) < 500) return;
    bracketThrottle.set(socket.id, _brNow);
    var _bStr; try { _bStr = JSON.stringify(data); } catch(e) { return; }
    if (!_bStr || _bStr.length > 8192) return;
    var safe; try { safe = JSON.parse(_bStr); } catch(e) { return; }
    // Store for late-joiner seeding (bounded list, one entry per matchId)
    var _bList = bracketUpdates.get(roomId) || [];
    _bList = _bList.filter(function(u) { return !(u.round === safe.round && u.matchId === safe.matchId); });
    _bList.push({ round: safe.round, matchId: safe.matchId, score: safe.score, status: safe.status, winner: safe.winner || null });
    if (_bList.length > 50) _bList = _bList.slice(-50);
    bracketUpdates.set(roomId, _bList);
    io.to(roomId).emit('bracket-update', Object.assign(safe, { roomId: roomId }));
  });

  // ── chyron-update ──────────────────────────────────────────────────────
  socket.on('chyron-update', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var _cyNow = Date.now();
    if (_cyNow - (chyronThrottle.get(socket.id) || 0) < 500) return;
    chyronThrottle.set(socket.id, _cyNow);
    var _cStr; try { _cStr = JSON.stringify(data); } catch(e) { return; }
    if (!_cStr || _cStr.length > 8192) return;
    var safe; try { safe = JSON.parse(_cStr); } catch(e) { return; }
    Object.assign(safe, { roomId: roomId });
    if (typeof safe.text === 'string' && safe.text.trim()) { chyrons.set(roomId, safe); } else { chyrons.delete(roomId); }
    io.to(roomId).emit('chyron-update', safe);
    stateTouch(roomId, 'chyron', typeof safe.text === 'string' && safe.text.trim() ? safe : null, socket.data.username);
  });

  socket.on('chyron-clear', function() {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    chyrons.delete(roomId);
    io.to(roomId).emit('chyron-clear', { roomId: roomId, ts: Math.floor(Date.now() / 1000) });
    stateTouch(roomId, 'chyron', null, socket.data.username);
  });

  socket.on('stream-caption', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    if (!data || !data.text) return;
    var _scCNow = Date.now();
    if (_scCNow - (streamCaptionThrottle.get(socket.id) || 0) < 500) return;
    streamCaptionThrottle.set(socket.id, _scCNow);
    if (auraCohost.isOn(roomId)) auraCohost.onCaption(roomId, { text: String(data.text), who: String(socket.data.username || (socket.data.role === 'host' ? 'Host' : 'Co-host')) });
    // Heard only for the AI co-host (the host isn't live): not part of the transcript.
    if (data.cohostOnly) return;
    var _scLine = captionLog.add(roomId, { text: data.text, lang: data.lang, silent: !!data.silent });
    if (!_scLine) return;
    _hostCaptionAt.set(roomId, Date.now());
    _markTranscribing(roomId);
    // Auto-transcribe with captions off: kept for the host's transcript only.
    if (data.silent) return;
    socket.to(roomId).emit('stream-caption', { text: _scLine.text, lang: _scLine.lang, ts: _scLine.ts });
    // Translations for viewers who asked: one call per language, not per viewer.
    var _scWants = {};
    var _scIds = io.sockets.adapter.rooms.get(roomId);
    if (_scIds) _scIds.forEach(function(sid) {
      var s2 = io.sockets.sockets.get(sid);
      var l2 = s2 && s2.data && s2.data.ccTr;
      if (l2) (_scWants[l2] = _scWants[l2] || []).push(sid);
    });
    if (Object.keys(_scWants).length) {
      captionTranslate.forLine(roomId, _scLine, _scWants).then(function(out) {
        out.forEach(function(o) { io.to(o.ids).emit('stream-caption-tr', { ts: _scLine.ts, text: _scLine.text, tr: o.tr, lang: o.lang }); });
      }).catch(function() {});
    }
  });

  // AI co-host on/off (the host only). Everyone in the room gets the state.
  // AI transcript of the whole stage (see stageTranscriber above).
  socket.on('stage-transcribe:set', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    var room = roomId && rooms.get(roomId);
    if (!room) return done({ ok: false, error: 'not in a room' });
    if (socket.data.role !== 'host') return done({ ok: false, error: 'Only the host can turn on the AI transcript.' });
    if (data && typeof data.always === 'boolean') stageTxPref.set(socket.data.guestId, data.always);
    var on = !!(data && data.on);
    if (on && !aiKeys.available(roomId, 'openai', 'captions')) return done({ ok: false, error: 'The AI transcript needs an OpenAI key: add it in Admin → Server keys, or lend yours in 📡 → Show AI keys.' });
    room.stageTranscribe = on;
    // Turning it on is the host's own yes.
    if (on && socket.data.guestId) _stageTxOk(room).set(String(socket.data.guestId), String(socket.data.username || 'Host').slice(0, 40));
    logger.info('[stage-transcribe] ' + (on ? 'on' : 'off'), { roomId: roomId });
    _emitStageTx(roomId);
    done({ ok: true, state: _stageTxState(room, socket.data.guestId) });
  });
  socket.on('stage-transcribe:state', function(_d, ack) {
    if (typeof ack !== 'function') return;
    var room = socket.data.roomId && rooms.get(socket.data.roomId);
    ack(room ? _stageTxState(room, socket.data.guestId) : { on: false, allowed: [], mine: false });
  });
  socket.on('stage-transcribe:consent', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    var room = roomId && rooms.get(roomId);
    var gid = socket.data.guestId ? String(socket.data.guestId) : '';
    if (!room || !gid || gid.indexOf('anon') === 0) return done({ ok: false, error: 'Sign in to choose.' });
    var allow = !!(data && data.allow);
    var removed = 0;
    if (allow) {
      _stageTxOk(room).set(gid, String(socket.data.username || 'Guest').slice(0, 40));
    } else {
      _stageTxOk(room).delete(gid);
      stageTranscriber.withdraw(roomId, gid);
      removed = captionLog.dropSpeaker(roomId, gid);
    }
    _emitStageTx(roomId);
    done({ ok: true, removed: removed, state: _stageTxState(room, gid) });
  });
  socket.on('aura-cohost:set', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var roomId = socket.data.roomId;
    if (!roomId || !rooms.has(roomId)) return done({ ok: false, error: 'not in a room' });
    if (socket.data.role !== 'host') return done({ ok: false, error: 'Only the host can turn on the AI co-host' });
    var on = !!(data && data.on);
    if (on && !aiKeys.available(roomId, 'openrouter', 'cohost')) return done({ ok: false, error: 'AURA needs an OpenRouter key: lend yours in 📡 → Show AI keys.' });
    var st = on ? auraCohost.enable(roomId, { mode: data && data.mode }) : auraCohost.disable(roomId);
    logger.info('[aura-cohost] ' + (on ? 'on' : 'off'), { roomId: roomId });
    done({ ok: true, state: st });
  });
  socket.on('aura-cohost:state', function(_data, ack) {
    if (typeof ack !== 'function') return;
    var roomId = socket.data.roomId;
    ack({ ok: !!roomId, state: roomId ? auraCohost.state(roomId) : { on: false } });
  });

  // A viewer picks the language they want captions in (null = off).
  socket.on('caption-translate', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    var lang = data && data.lang ? require('./lib/captionTranslate').cleanTarget(data.lang) : null;
    socket.data.ccTr = lang;
    done({ ok: true, lang: lang, available: !!process.env.DEEPL_API_KEY });
  });

  // The room's captions so far (for late joiners and transcript downloads).
  // Only for sockets in the room; captions are already sent to all of them.
  socket.on('caption-history', function(_data, ack) {
    if (typeof ack !== 'function') return;
    var roomId = socket.data.roomId;
    if (!roomId) return ack({ ok: false });
    var room = rooms.get(roomId);
    var h = captionLog.history(roomId);
    ack({ ok: true, lines: h.lines, lang: h.lang, truncated: h.truncated, liveStartedAt: (room && room.liveStartedAt) || 0 });
  });

  // ── PK Battle v2 vote aggregation ──────────────────────────────────────
  socket.on('pk-start', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var _pksNow = Date.now();
    if (_pksNow - (pkStartThrottle.get(socket.id) || 0) < 2000) return;
    pkStartThrottle.set(socket.id, _pksNow);
    var _pksStr; try { _pksStr = JSON.stringify(data); } catch(e) { return; }
    if (!_pksStr || _pksStr.length > 4096) return;
    var _pksSafe; try { _pksSafe = JSON.parse(_pksStr); } catch(e) { return; }
    pkVotes.set(roomId, { voters: new Map(), challenger: 0, defender: 0 });
    pkBattleState.set(roomId, { challenger: _pksSafe.challenger || '', defender: _pksSafe.defender || '', challengerId: String(_pksSafe.challengerId || ''), defenderId: String(_pksSafe.defenderId || ''), duration: _pksSafe.duration || 300, startTs: Date.now(), challengerVotes: 0, defenderVotes: 0 });
    io.to(roomId).emit('pk-start', _pksSafe);
  });

  socket.on('pk-vote', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || !data || !data.side) return;
    var votes = pkVotes.get(roomId);
    if (!votes) return;
    var pkUserId = socket.data.userId;
    if (!pkUserId || pkUserId.startsWith('anon')) return;
    if (votes.voters.has(pkUserId)) return;
    if (data.side !== 'challenger' && data.side !== 'defender') return;
    var _pkSt = pkBattleState.get(roomId);
    if (_pkSt && (pkUserId === _pkSt.challengerId || pkUserId === _pkSt.defenderId)) return;
    votes.voters.set(pkUserId, data.side);
    votes[data.side]++;
    var _pkState = pkBattleState.get(roomId);
    if (_pkState) { _pkState.challengerVotes = votes.challenger; _pkState.defenderVotes = votes.defender; }
    io.to(roomId).emit('pk-vote-update', { challengerVotes: votes.challenger, defenderVotes: votes.defender });
  });

  socket.on('pk-end', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var _pkeStr; try { _pkeStr = JSON.stringify(data); } catch(e) { return; }
    if (!_pkeStr || _pkeStr.length > 4096) return;
    var _pkeSafe; try { _pkeSafe = JSON.parse(_pkeStr); } catch(e) { return; }
    pkVotes.delete(roomId);
    pkBattleState.delete(roomId);
    io.to(roomId).emit('pk-end', _pkeSafe);
  });

  socket.on('pk-sudden-death', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    io.to(roomId).emit('pk-sudden-death', { roomId: roomId, ts: Math.floor(Date.now() / 1000) });
  });

  // ── viewer-react ───────────────────────────────────────────────────────
  socket.on('viewer-react', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId || !data.emoji) return;
    if (!socket.data.userId || socket.data.userId.startsWith('anon')) return;
    var emoji  = String(data.emoji).slice(0, 4);
    var now    = Date.now();
    var lastTs = viewerReactThrottle.get(socket.data.userId) || 0;
    if (now - lastTs < 2000) return;
    viewerReactThrottle.set(socket.data.userId, now);
    io.to(roomId).emit('react-burst', { emoji: emoji, ts: now });
    broadcastStats.reaction(roomId);
    // persist reaction for analytics
    try {
      var hostRow = db.prepare('SELECT host_id FROM rooms WHERE id = ?').get(roomId);
      if (hostRow && hostRow.host_id) {
        db.prepare('INSERT INTO stream_reactions (id, room_id, host_id, emoji, user_id, ts) VALUES (?, ?, ?, ?, ?, ?)')
          .run(uuidv4(), roomId, hostRow.host_id, emoji, socket.data.userId, now);
      }
    } catch (_rErr) {}
  });

  // ── collab events ─────────────────────────────────────────────────────
  socket.on('collab-request', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var roomId   = socket.data.roomId;
    var fromUser = socket.data.username || 'Creator';
    if (!roomId) return;
    var _cNow = Date.now();
    if (_cNow - (collabThrottle.get(socket.data.userId) || 0) < 2000) return;
    collabThrottle.set(socket.data.userId, _cNow);
    var payload = {
      from:    fromUser,
      to:      (data.toCreator || '').slice(0, 80),
      type:    (data.type || 'LIVE COLLAB').slice(0, 40),
      message: (data.message || '').slice(0, 300),
      split:   (data.split || '50/50').slice(0, 10),
      ts:      Math.floor(Date.now() / 1000)
    };
    // Send only to the target creator by username to avoid broadcasting to all viewers
    var targetName = payload.to.toLowerCase();
    var targetFound = false;
    if (targetName) {
      io.sockets.sockets.forEach(function(s) {
        if (s.data.roomId === roomId && (s.data.username || '').toLowerCase() === targetName) {
          s.emit('collab-request', payload);
          targetFound = true;
        }
      });
    }
    // Fall back to room-wide broadcast only when no specific target named
    if (!targetFound && !targetName) io.to(roomId).emit('collab-request', payload);
    // Always echo to sender so they see their own outgoing request
    socket.emit('collab-request', Object.assign({}, payload, { _echo: true }));
  });

  socket.on('collab-accept', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var roomId   = socket.data.roomId;
    var fromUser = socket.data.username || 'Host';
    if (!roomId) return;
    var payload = {
      from:      fromUser,
      collabId:  String(data.collabId || '').slice(0, 80),
      partner:   (data.partner || '').slice(0, 80),
      ts:        Math.floor(Date.now() / 1000)
    };
    // Scope to the original requester; fall back to room if partner not found
    var partnerName = payload.partner.toLowerCase();
    var found = false;
    if (partnerName) {
      io.sockets.sockets.forEach(function(s) {
        if (s.data.roomId === roomId && (s.data.username || '').toLowerCase() === partnerName) {
          s.emit('collab-accept', payload);
          found = true;
        }
      });
    }
    if (!found) io.to(roomId).emit('collab-accept', payload);
    socket.emit('collab-accept', payload);
  });

  socket.on('collab-message', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var roomId   = socket.data.roomId;
    var fromUser = socket.data.username || 'Host';
    if (!roomId) return;
    var payload = {
      collabId: String(data.collabId || '').slice(0, 80),
      from:     fromUser,
      text:     (data.text || '').slice(0, 500),
      ts:       Math.floor(Date.now() / 1000)
    };
    // Scope to the collab partner by username; fall back to room if not found
    var partnerName = (data.toCreator || '').slice(0, 80).toLowerCase();
    var found = false;
    if (partnerName) {
      io.sockets.sockets.forEach(function(s) {
        if (s.data.roomId === roomId && (s.data.username || '').toLowerCase() === partnerName) {
          s.emit('collab-message', payload);
          found = true;
        }
      });
    }
    if (!found) io.to(roomId).emit('collab-message', payload);
    socket.emit('collab-message', payload);
  });

  socket.on('portal-share', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var roomId = socket.data.roomId;
    if (!roomId) return;
    var channelName = (data.channelName || '').slice(0, 80);
    io.to(roomId).emit('chat-message', {
      userId:  'system',
      username: 'SeeWhy LIVE',
      message: '🌐 Now featuring: ' + channelName + ' — go check them out!',
      ts: Math.floor(Date.now() / 1000)
    });
  });

  // ── stream-info ────────────────────────────────────────────────────────
  socket.on('stream-info', function(data) {
    var roomId = socket.data.roomId;
    if (!roomId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var _siNow = Date.now();
    if (_siNow - (streamInfoThrottle.get(socket.id) || 0) < 1000) return;
    streamInfoThrottle.set(socket.id, _siNow);
    var room = rooms.get(roomId);
    var _siTitle    = data.title    ? String(data.title).trim().slice(0, 100)    : null;
    var _siCategory = data.category ? String(data.category).trim().slice(0, 40)  : null;
    var _siDesc     = data.desc     ? String(data.desc).trim().slice(0, 400)     : null;
    if (room) {
      if (_siTitle    !== null && _siTitle.length > 0)    room.streamTitle    = _siTitle;
      if (_siCategory !== null && _siCategory.length > 0) room.streamCategory = _siCategory;
    }
    io.to(roomId).emit('stream-info', {
      title:    _siTitle    || '',
      category: _siCategory || '',
      desc:     _siDesc     || '',
      ts:       Math.floor(Date.now() / 1000)
    });
  });

  // ── fades-event ────────────────────────────────────────────────────────
  socket.on('fades-event', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var roomId = socket.data.roomId;
    if (!roomId) return;
    // Client sends `type`; legacy path also accepts `event`
    var fadesType = String(data.type || data.event || '');
    if (!/^[a-z0-9-]{1,32}$/i.test(fadesType)) return;
    var fadesScores;
    try {
      var _fStr = JSON.stringify(data.scores);
      if (_fStr && _fStr.length > 4096) return;
      fadesScores = JSON.parse(_fStr);
    } catch(e) { fadesScores = null; }
    var _fadesEmit = { type: fadesType, scores: fadesScores, ts: Math.floor(Date.now() / 1000) };
    if (Array.isArray(data.team1)) _fadesEmit.team1 = data.team1.slice(0, 20).map(function(e) { return String(e).slice(0, 80); });
    if (Array.isArray(data.team2)) _fadesEmit.team2 = data.team2.slice(0, 20).map(function(e) { return String(e).slice(0, 80); });
    if (data.roundWinner) _fadesEmit.roundWinner = String(data.roundWinner).slice(0, 20);
    if (data.matchWinner) _fadesEmit.matchWinner = String(data.matchWinner).slice(0, 20);
    io.to(roomId).emit('fades-event', _fadesEmit);
  });

  // ── go-live ────────────────────────────────────────────────────────────
  socket.on('go-live', async function(data, ack) {
    var roomId      = socket.data.roomId;
    var destinations = data.destinations;

    if (!roomId) {
      if (ack) ack({ error: 'roomId required' });
      return;
    }

    // Verify socket is host
    var room = rooms.get(roomId);
    if (!room || room.hostSocketId !== socket.id) {
      if (ack) ack({ error: 'Only the host can go live' });
      return;
    }

    var now = Math.floor(Date.now() / 1000);
    try {
      db.prepare(`
        UPDATE rooms SET created_at = ? WHERE room_id = ?
      `).run(now, roomId);
    } catch (dbErr) {
      logger.error('[go-live] DB update failed: ' + dbErr.message);
    }

    var wasAlreadyLive = !!room.isLive;

    if (!wasAlreadyLive) {
      try {
        room.hostGuestId = socket.data.guestId;
        var _glPick = pickBridgeProducers(roomId, socket.data.guestId);
        logger.info('[go-live] bridge source', { roomId: roomId, source: _glPick ? _glPick.source : 'none' });
        if (_glPick) {
          await bridge.startBridge(roomId, { audio: _glPick.audio, video: _glPick.video });
          room.programSource = _glPick.source;
        }
      } catch (bridgeErr) {
        logger.error('[go-live] mediasoup->RTMP bridge failed: ' + bridgeErr.message);
      }
    }

    if (!wasAlreadyLive && destinations && destinations.length > 0) {
      var _PRIV_GL = /^(localhost$|127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|0\.0\.0\.0|169\.254\.|::1$|::ffff:|fc00:|fd[0-9a-f]{2}:|fe80:|2002:7f|100\.(6[4-9]|[7-9]\d|1[0-2]\d)\.|^\d+$|^0x)/i;
      var _validDests = [];
      var _destList = Array.isArray(destinations) ? destinations.slice(0, 10) : [];
      for (var _gdi = 0; _gdi < _destList.length; _gdi++) {
        var _gd = _destList[_gdi];
        if (!_gd || !_gd.url) continue;
        var _gdp;
        try { _gdp = new URL(_gd.url); } catch(_) { continue; }
        if (!/^rtmps?:$/i.test(_gdp.protocol)) continue;
        if (!_gdp.hostname || _PRIV_GL.test(_gdp.hostname)) continue;
        try {
          var _gdDns = await require('dns').promises.lookup(_gdp.hostname);
          if (_PRIV_GL.test(_gdDns.address)) continue;
        } catch(_) { continue; }
        // For custom destinations rtmpUrl is used by buildFfmpegArgs — validate it too
        if (_gd.platform === 'custom' && _gd.rtmpUrl) {
          var _gdrp;
          try { _gdrp = new URL(String(_gd.rtmpUrl)); } catch(_) { continue; }
          if (!/^rtmps?:$/i.test(_gdrp.protocol)) continue;
          if (!_gdrp.hostname || _PRIV_GL.test(_gdrp.hostname)) continue;
          try {
            var _gdrDns = await require('dns').promises.lookup(_gdrp.hostname);
            if (_PRIV_GL.test(_gdrDns.address)) continue;
          } catch(_) { continue; }
        }
        _validDests.push(_gd);
      }
      // Same plan cap as /api/fanout-start (Infinity unless PLAN_ENFORCEMENT=on).
      // Going live still works: only the extra destinations are dropped.
      billing.note(room.hostUserId || socket.data.userId || socket.data.guestId, 'destinations', _validDests.length);
      var _glCapped = require('./lib/destCap').capDestinations(_validDests,
        billing.limit(room.hostUserId || socket.data.userId || socket.data.guestId, 'destinations'));
      if (_glCapped.dropped) {
        _validDests = _glCapped.kept;
        socket.emit('fanout-limited', { kept: _validDests.length, dropped: _glCapped.dropped, message: _glCapped.message });
      }
      if (_validDests.length) {
        try {
          rtmp.startFanout(roomId, socket.data.guestId, _validDests);
        } catch (err) {
          logger.error('[go-live] startFanout failed: ' + err.message);
          if (ack) ack({ error: 'Failed to start RTMP fanout' });
          return;
        }
      }
    }

    // Re-check room wasn't ended by end-broadcast while we were awaiting bridge/DNS
    if (!rooms.has(roomId)) {
      if (ack) ack({ error: 'stream ended' });
      return;
    }
    room.isLive        = true;
    _showEndedRooms.delete(roomId);
    if (room.showEnded) { room.showEnded = false; _sendStageTo(roomId, room, _viewerSids(roomId, room)); }
    room.liveStartedAt = room.liveStartedAt || now;
    room.streamTitle   = (data && data.streamTitle) ? String(data.streamTitle).slice(0, 80) : '';

    io.to(roomId).emit('go-live-confirmed', {
      roomId:      roomId,
      ts:          now,
      streamTitle: room.streamTitle || ''
    });

    if (!wasAlreadyLive) {
      // Auto-trigger AURA stream start hype
      peakViewers.set(roomId, room.viewers ? room.viewers.size : 0);
      milestonesSeen.set(roomId, new Set());
      sessionRevenue.set(roomId, 0);
      swanybot.onStreamStart(roomId);
      var streamTitle = room.streamTitle || 'SeeWhy LIVE';
      var vcNow = room.viewers ? room.viewers.size : 0;
      autoAura(roomId, function(cb, k) { aura.triggerStreamStart(roomId, streamTitle, vcNow, cb, k); });

      try {
        analytics.recordStreamEvent(roomId, socket.data.userId || socket.id, 'start', room.viewers ? room.viewers.size : 0, 0);
      } catch (aErr) {
        logger.warn('[go-live] analytics record failed: ' + aErr.message);
      }
      try {
        broadcastStats.start(roomId, { hostId: room.hostUserId || socket.data.userId, title: room.streamTitle, source: 'browser' });
      } catch (bsErr) { logger.warn('[go-live] broadcast stats failed: ' + bsErr.message); }
      // Bluesky: a "live now" post with a link back, if the host turned it on.
      if (socket.data.userId) {
        var _bskyBase = (process.env.PUBLIC_APP_URL || (process.env.FRONTEND_ORIGIN || 'https://seewhylive.online').split(',')[0].trim()).replace(/\/+$/, '');
        bluesky.onLiveStart(socket.data.userId, { title: room.streamTitle, url: _bskyBase + '/?room=' + encodeURIComponent(roomId) });
      }
    }

    if (ack) ack({ started: true });

    // Fire outbound webhooks for room.started
    if (!wasAlreadyLive) {
      try {
        webhookService.fireWebhooks(socket.data.userId, socket.data.tenantId || '', 'room.started', {
          roomId: roomId, streamTitle: room.streamTitle || '', ts: now,
        });
      } catch (_whErr) {}
    }

    // Referral: track lives for referred creators — unlock after 3 lives in 30 days
    if (!wasAlreadyLive) {
      try {
        var _refHostId = socket.data.userId;
        if (_refHostId) {
          var _refRow = db.prepare('SELECT id, lives_count, expires_at, referrer_id FROM referrals WHERE referred_id = ? AND status = \'pending\'').get(_refHostId);
          if (_refRow && _refRow.expires_at > Math.floor(Date.now() / 1000)) {
            var _newLives = (_refRow.lives_count || 0) + 1;
            db.prepare('UPDATE referrals SET lives_count = ? WHERE id = ?').run(_newLives, _refRow.id);
            if (_newLives >= 3) {
              var _unlockTs = Math.floor(Date.now() / 1000);
              db.prepare('UPDATE referrals SET status = \'unlocked\', unlocked_at = ? WHERE id = ?').run(_unlockTs, _refRow.id);
              // Notify referrer
              io.to('user:' + _refRow.referrer_id).emit('notification', { type: 'referral', message: '🎉 Your referral unlocked! You\'ll earn 10% of their earnings for 12 months.', ts: Date.now() });
            }
          }
        }
      } catch (_refErr) { logger.warn('[go-live] referral track: ' + _refErr.message); }
    }

    // Send RSVP notifications to users who RSVPd to an upcoming event for this host (within 15 min)
    if (!wasAlreadyLive) {
      try {
        var _rsvpNow = Math.floor(Date.now() / 1000);
        var _rsvpWindow = _rsvpNow + 900; // 15 minutes ahead
        var _upcomingEvt = db.prepare('SELECT id, title FROM schedules WHERE creator_id = ? AND scheduled_at BETWEEN ? AND ? LIMIT 1').get(socket.data.userId, _rsvpNow - 300, _rsvpWindow);
        if (_upcomingEvt) {
          var _rsvpUsers = db.prepare('SELECT user_id FROM schedule_rsvps WHERE schedule_id = ? LIMIT 2000').all(_upcomingEvt.id);
          var _rsvpTitle = _upcomingEvt.title || 'SeeWhy LIVE';
          _rsvpUsers.forEach(function(_rsvpUser) {
            io.to('user:' + _rsvpUser.user_id).emit('notification', { type: 'live_start', message: '🔴 ' + _rsvpTitle + ' is now LIVE! Tap to join.', scheduleId: _upcomingEvt.id, ts: Date.now() });
          });
          if (webpush) {
            _rsvpUsers.forEach(function(_rsvpUser) {
              var _rsvpSubs = db.prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ? LIMIT 5').all(_rsvpUser.user_id);
              _rsvpSubs.forEach(function(_rsvpSub) {
                if (!_rsvpSub.endpoint) return;
                var _sub = { endpoint: _rsvpSub.endpoint, keys: { p256dh: _rsvpSub.p256dh, auth: _rsvpSub.auth } };
                webpush.sendNotification(_sub, JSON.stringify({ title: _rsvpTitle + ' is LIVE!', body: 'Your scheduled event is starting now — tap to join', url: '/?room=' + encodeURIComponent(roomId) })).catch(function() {});
              });
            });
          }
        }
      } catch(_rsvpErr) { logger.warn('[go-live] rsvp notify: ' + _rsvpErr.message); }
    }

    // Tell followers (in-app + web push), once per go-live, not on replay.
    // This counts toward the host's "Tell my fans" cooldown (lib/fanNudge.js).
    if (wasAlreadyLive) return;
    var _nudgeHostId = room.hostUserId || socket.data.userId;
    if (!_nudgeHostId || String(_nudgeHostId).startsWith('anon')) return;
    // 🤖 Autopilot: the host's rules start running for this show (first, so a failed alert can't stop it).
    try { autopilot.onLive(roomId, { creatorId: String(_nudgeHostId), hostName: socket.data.username, title: room.streamTitle }); }
    catch (e) { logger.warn('[go-live] autopilot: ' + e.message); }
    fanNudgeLimiter.mark(String(_nudgeHostId));
    fanNudge.sendToFollowers({ pg: pgDb, db: db, io: io, webpush: webpush, logger: logger }, _nudgeHostId,
      fanNudge.buildNudge({ kind: 'start', title: room.streamTitle, hostName: socket.data.username, roomId: roomId })
    ).catch(function(err) { logger.warn('[go-live] follower notify: ' + err.message); });
    // Fans who asked for it get an email too (lib/fanCrm.js), at most once per 2 h.
    if (fanEmailLimiter.waitMs(String(_nudgeHostId)) === 0) {
      fanEmailLimiter.mark(String(_nudgeHostId));
      require('./lib/fanCrm').sendLiveEmails({ crm: fanCrm, pg: pgDb, sendEmail: notifications.sendEmail, appUrl: _appUrl, logger: logger },
        _nudgeHostId, { hostName: socket.data.username, title: room.streamTitle, roomId: roomId })
        .catch(function(err) { logger.warn('[go-live] fan email: ' + err.message); });
    }
    // ✈️ Telegram: the creator's connected channels/groups and fans who asked (30-min cooldown inside).
    if (telegram.ready()) {
      telegram.announce(String(_nudgeHostId), { hostName: socket.data.username, title: room.streamTitle, url: _appUrl + '/?room=' + encodeURIComponent(roomId) })
        .then(function(r) { if (r && r.sent) logger.info('[go-live] telegram alerts', { sent: r.sent, failed: r.failed }); })
        .catch(function(err) { logger.warn('[go-live] telegram: ' + err.message); });
    }
  });

  // "📣 Tell my fans": the live host pings their followers again (lib/fanNudge.js).
  socket.on('nudge-fans', function(_data, ack) {
    var reply = typeof ack === 'function' ? ack : function() {};
    var nRoomId = socket.data.roomId;
    var nRoom = nRoomId && rooms.get(nRoomId);
    if (!nRoom || nRoom.hostSocketId !== socket.id) return reply({ error: 'Only the host can do this' });
    if (!nRoom.isLive) return reply({ error: 'Go live first' });
    var nHostId = nRoom.hostUserId || socket.data.userId;
    if (!nHostId || String(nHostId).startsWith('anon')) return reply({ error: 'Sign in to reach your followers' });
    var nKey = String(nHostId);
    var nWait = fanNudgeLimiter.waitMs(nKey);
    if (nWait > 0) return reply({ error: 'Your fans were just told. You can ping them again ' + fanNudge.waitText(nWait) + '.', waitMs: nWait });
    fanNudgeLimiter.mark(nKey);
    fanNudge.sendToFollowers({ pg: pgDb, db: db, io: io, webpush: webpush, logger: logger }, nHostId,
      fanNudge.buildNudge({ kind: 'reminder', title: nRoom.streamTitle, hostName: socket.data.username, roomId: nRoomId })
    ).then(function(r) {
      reply({ ok: true, followers: r.followers, online: r.online, pushed: r.pushed });
    }).catch(function(err) {
      logger.warn('[nudge-fans] ' + err.message);
      reply({ error: 'Could not reach your followers right now' });
    });
  });

  // ── Audio Stage handlers ───────────────────────────────────────────────
  socket.on('audio-stage-join', function(data) {
    var sRoomId = socket.data.roomId;
    if (!sRoomId) return;
    var _asjUserId = socket.data.userId;
    if (!_asjUserId || _asjUserId.startsWith('anon')) return;
    var _asjNow = Date.now();
    if (_asjNow - (socket.data._lastAudioJoin || 0) < 2000) return;
    socket.data._lastAudioJoin = _asjNow;
    if (!stageRooms.has(sRoomId)) {
      stageRooms.set(sRoomId, { speakers: [], listeners: [] });
    }
    var stage = stageRooms.get(sRoomId);
    var uId   = String(socket.data.userId || socket.id);
    var uName = socket.data.username || 'Guest';
    var uRole = socket.data.role || 'viewer';

    // Remove from both arrays first (idempotent)
    _closeStageProducer(audioStage.findSpeaker(stage, uId));
    stage.speakers  = stage.speakers.filter(function(s)  { return String(s.userId) !== uId; });
    stage.listeners = stage.listeners.filter(function(l) { return String(l.userId) !== uId; });

    var _asjStageId = uuidv4();
    socket.data.stageId = _asjStageId;
    if (uRole === 'host') {
      stage.speakers.push({ stageId: _asjStageId, userId: uId, username: uName, speaking: false, muted: false });
    } else {
      if (stage.listeners.length >= 200) return; // cap: prevent unbounded listener array
      stage.listeners.push({ stageId: _asjStageId, userId: uId, username: uName, handRaised: false });
    }
    socket.data.stageRoomId = sRoomId;
    socket.emit('audio-stage-me', { stageId: _asjStageId });
    io.to(sRoomId).emit('audio-stage-state', { speakers: _stagePublic(stage.speakers), listeners: _stagePublic(stage.listeners) });
  });

  socket.on('audio-stage-leave', function(data) {
    var sRoomId = socket.data.stageRoomId || socket.data.roomId;
    if (!sRoomId) return;
    var _aslUserId = socket.data.userId;
    if (!_aslUserId || _aslUserId.startsWith('anon')) return;
    var _aslNow = Date.now();
    if (_aslNow - (socket.data._lastAudioLeave || 0) < 1000) return;
    socket.data._lastAudioLeave = _aslNow;
    var stage = stageRooms.get(sRoomId);
    if (!stage) return;
    var uId = String(socket.data.userId || socket.id);
    _closeStageProducer(audioStage.findSpeaker(stage, uId));
    stage.speakers  = stage.speakers.filter(function(s)  { return String(s.userId) !== uId; });
    stage.listeners = stage.listeners.filter(function(l) { return String(l.userId) !== uId; });
    io.to(sRoomId).emit('audio-stage-update', { speakers: _stagePublic(stage.speakers), listeners: _stagePublic(stage.listeners) });
  });

  socket.on('audio-stage-hand-raise', function(data) {
    var sRoomId = socket.data.stageRoomId || socket.data.roomId;
    if (!sRoomId) return;
    var _ashrUserId = socket.data.userId;
    if (!_ashrUserId || _ashrUserId.startsWith('anon')) return;
    var _ashrNow = Date.now();
    if (_ashrNow - (socket.data._lastAudioHandRaise || 0) < 1000) return;
    socket.data._lastAudioHandRaise = _ashrNow;
    var stage = stageRooms.get(sRoomId);
    if (!stage) return;
    var uId = String(socket.data.userId || socket.id);
    var lst = stage.listeners.find(function(l) { return String(l.userId) === uId; });
    if (lst) { lst.handRaised = !!data.raised; }
    io.volatile.to(sRoomId).emit('audio-stage-update', { speakers: _stagePublic(stage.speakers), listeners: _stagePublic(stage.listeners) });
  });

  socket.on('audio-stage-speaking', function(data) {
    var sRoomId = socket.data.stageRoomId || socket.data.roomId;
    if (!sRoomId) return;
    var _asUserId = socket.data.userId;
    if (!_asUserId || _asUserId.startsWith('anon')) return;
    var _asNow = Date.now();
    if (_asNow - (speakingThrottle.get(socket.data.userId) || 0) < 250) return;
    speakingThrottle.set(socket.data.userId, _asNow);
    var stage = stageRooms.get(sRoomId);
    if (!stage) return;
    var uId = String(socket.data.userId || socket.id);
    var spk = stage.speakers.find(function(s) { return String(s.userId) === uId; });
    if (spk) { spk.speaking = !!data.speaking; }
    io.volatile.to(sRoomId).emit('audio-stage-update', { speakers: _stagePublic(stage.speakers), listeners: _stagePublic(stage.listeners) });
  });

  socket.on('audio-stage-promote', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var sRoomId = socket.data.roomId;
    if (!sRoomId) return;
    var stage = stageRooms.get(sRoomId);
    if (!stage) return;
    var targetId = String(data.targetStageId || '');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetId)) return;
    var lstIdx = stage.listeners.findIndex(function(l) { return l.stageId === targetId; });
    if (lstIdx === -1) return;
    if (stage.speakers.length >= 20) return;
    var lst = stage.listeners.splice(lstIdx, 1)[0];
    stage.speakers.push({ stageId: lst.stageId, userId: lst.userId, username: lst.username, speaking: false, muted: false });
    io.to(sRoomId).emit('audio-stage-update', { speakers: _stagePublic(stage.speakers), listeners: _stagePublic(stage.listeners) });
  });

  socket.on('audio-stage-demote', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var sRoomId = socket.data.roomId;
    if (!sRoomId) return;
    var stage = stageRooms.get(sRoomId);
    if (!stage) return;
    var targetId = String(data.targetStageId || '');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetId)) return;
    var spkIdx = stage.speakers.findIndex(function(s) { return s.stageId === targetId; });
    if (spkIdx === -1) return;
    var spk = stage.speakers.splice(spkIdx, 1)[0];
    _closeStageProducer(spk);
    stage.listeners.push({ stageId: spk.stageId, userId: spk.userId, username: spk.username, handRaised: false });
    io.to(sRoomId).emit('audio-stage-update', { speakers: _stagePublic(stage.speakers), listeners: _stagePublic(stage.listeners) });
  });

  // ── Screen share handlers ──────────────────────────────────────────────
  // Allow any panelist (host, cohost, guest, owner, admin) to share their screen.
  // Only 'viewer' sockets are blocked — they don't have a video slot to share from.
  socket.on('screen-share-start', function(data) {
    if (socket.data.role === 'viewer') return;
    var sRoomId = socket.data.roomId;
    if (!sRoomId) return;
    var _ssState = { roomId: sRoomId, userId: socket.data.userId, username: socket.data.username || socket.data.userId };
    screenShareState.set(sRoomId, _ssState);
    io.to(sRoomId).emit('screen-share-active', _ssState);
    // Boost all subscribers to the sharer's video stream to layer 2.
    // Screen content (especially text/slides) is sharper at 2M bps than the
    // 800k default layer 1; the layer persists until screen-share-stop or
    // a new consumer:adapt-layer from each viewer.
    mediasoup.setPreferredLayersByGuestId(socket.data.userId, 2).catch(function() {});
  });

  socket.on('screen-share-stop', function(data) {
    if (socket.data.role === 'viewer') return;
    var sRoomId = socket.data.roomId;
    if (!sRoomId) return;
    // Only clear if THIS user is the current sharer (prevents a late 'stop' from
    // a different session clearing another panelist's active screen share).
    var _ssCur = screenShareState.get(sRoomId);
    if (_ssCur && _ssCur.userId !== socket.data.userId) return;
    screenShareState.delete(sRoomId);
    io.to(sRoomId).emit('screen-share-ended', {});
    // Restore subscribers to the camera-default layer (1).
    mediasoup.setPreferredLayersByGuestId(socket.data.userId, 1).catch(function() {});
  });

  // ── Watch sync handler ─────────────────────────────────────────────────
  socket.on('watch-sync', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var sRoomId = socket.data.roomId;
    if (!sRoomId) return;
    var WATCH_SYNC_ACTIONS = ['play', 'pause', 'seek', 'stop'];
    var safeWsAction = WATCH_SYNC_ACTIONS.includes(String(data.action || '')) ? String(data.action) : 'play';
    var _wsRawPos = Number(data.position);
    var safeWsPos = (Number.isFinite(_wsRawPos) && _wsRawPos >= 0 && _wsRawPos <= 86400) ? _wsRawPos : 0;
    io.to(sRoomId).emit('watch-sync', { action: safeWsAction, position: safeWsPos, timestamp: Date.now() });
  });

  // ── pk-challenge: route in-room challenge to cross-room battle system ──
  socket.on('pk-challenge', function(data) {
    if (!data) return;
    var challengerId = socket.data.userId;
    if (!challengerId || String(challengerId).startsWith('anon')) return;
    var challengerName = socket.data.username || socket.data.userId;
    var targetName = String(data.to || '').slice(0, 32);
    if (!targetName) return;
    // Find the target user's socket via their user room (joined at connection time)
    var targetRoomKey = null;
    io.sockets.sockets.forEach(function(s) {
      if (!targetRoomKey && s.data.tenantId === socket.data.tenantId && (s.data.username === targetName || s.data.userId === targetName)) {
        targetRoomKey = 'user:' + s.data.userId;
      }
    });
    var payload = { challenger_id: challengerId, challenger_username: challengerName, roomId: socket.data.roomId, from: challengerName, to: targetName };
    if (targetRoomKey) {
      io.to(targetRoomKey).emit('battle:challenge', payload);
    } else {
      // Broadcast to the room as a cross-room challenge request
      io.to(socket.data.roomId).emit('battle:challenge', payload);
    }
  });

  // ── battle:accept / battle:decline — route response back to challenger ──
  socket.on('battle:accept', function(data) {
    if (!data || !data.challengerId) return;
    var _baUserId = socket.data.userId;
    if (!_baUserId || _baUserId.startsWith('anon')) return;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(data.challengerId))) return;
    if (String(data.challengerId) === String(_baUserId)) return;
    var defenderName = socket.data.username || _baUserId;
    io.sockets.sockets.forEach(function(s) {
      if (s.data.tenantId === socket.data.tenantId && String(s.data.userId) === String(data.challengerId)) {
        s.emit('battle:accept', { defender_id: _baUserId, defender_username: defenderName, roomId: socket.data.roomId });
      }
    });
  });

  socket.on('battle:decline', function(data) {
    if (!data || !data.challengerId) return;
    var _bdUserId = socket.data.userId;
    if (!_bdUserId || _bdUserId.startsWith('anon')) return;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(data.challengerId))) return;
    if (String(data.challengerId) === String(_bdUserId)) return;
    var defenderName = socket.data.username || _bdUserId;
    io.sockets.sockets.forEach(function(s) {
      if (s.data.tenantId === socket.data.tenantId && String(s.data.userId) === String(data.challengerId)) {
        s.emit('battle:decline', { defender_username: defenderName });
      }
    });
  });

  // ── PK matchmaking queue ──────────────────────────────────────────────
  socket.on('pk-matchmake', function(data) {
    var _mmUserId = socket.data.userId;
    if (!_mmUserId || String(_mmUserId).startsWith('anon')) { socket.emit('pk-matchmake-error', { error: 'Sign in to use matchmaking' }); return; }
    var type = String((data && data.type) || 'instant').toLowerCase().slice(0, 20);
    if (['instant', 'ranked', 'clans'].indexOf(type) === -1) type = 'instant';
    var username = socket.data.username || String(_mmUserId).slice(0, 12);
    var roomId   = socket.data.roomId   || null;
    var now      = Date.now();
    var entry    = { socketId: socket.id, userId: String(_mmUserId), username: username, roomId: roomId, type: type, ts: now };
    if (!pkMatchmakeQueue.has(type)) pkMatchmakeQueue.set(type, []);
    var queue = pkMatchmakeQueue.get(type);
    if (queue.find(function(e) { return e.userId === entry.userId; })) {
      socket.emit('pk-matchmake-searching', { type: type, position: queue.length }); return;
    }
    queue = queue.filter(function(e) { return now - e.ts < 120000; });
    var opponent = null;
    for (var qi = 0; qi < queue.length; qi++) {
      var candidate = queue[qi];
      if (candidate.userId !== entry.userId) {
        var opponentSk = io.sockets.sockets.get(candidate.socketId);
        if (opponentSk && opponentSk.connected) { opponent = candidate; queue.splice(qi, 1); break; }
      }
    }
    pkMatchmakeQueue.set(type, queue);
    if (opponent) {
      var opponentSock = io.sockets.sockets.get(opponent.socketId);
      var matchPayload = { type: type, challengerUsername: entry.username, challengerRoomId: entry.roomId, defenderUsername: opponent.username, defenderRoomId: opponent.roomId, matchedAt: now };
      socket.emit('pk-match-found', Object.assign({}, matchPayload, { role: 'challenger', opponentUsername: opponent.username, opponentRoomId: opponent.roomId }));
      if (opponentSock) opponentSock.emit('pk-match-found', Object.assign({}, matchPayload, { role: 'defender', opponentUsername: entry.username, opponentRoomId: entry.roomId }));
    } else {
      queue.push(entry);
      pkMatchmakeQueue.set(type, queue);
      socket.emit('pk-matchmake-searching', { type: type, position: queue.length });
    }
  });

  socket.on('pk-matchmake-cancel', function() {
    var _mmcId = String(socket.data.userId || '');
    pkMatchmakeQueue.forEach(function(q, type) {
      pkMatchmakeQueue.set(type, q.filter(function(e) { return e.userId !== _mmcId; }));
    });
    socket.emit('pk-matchmake-cancelled', {});
  });

  // ── PK cheer handler ──────────────────────────────────────────────────
  socket.on('pk-cheer', function(data) {
    var cheerRoomId = socket.data.roomId;
    if (!cheerRoomId) return;
    var _pcUserId = socket.data.userId;
    if (!_pcUserId || _pcUserId.startsWith('anon')) return;
    var battle = vsPolls.get(cheerRoomId);
    // Also handle battles started via pk-start (which uses pkBattleState, not vsPolls)
    if (!battle || !battle.active) {
      var pkState = pkBattleState.get(cheerRoomId);
      if (!pkState) return;
      if (!pkState.cheerA) pkState.cheerA = [];
      if (!pkState.cheerB) pkState.cheerB = [];
      if (!pkState.cheerSids) pkState.cheerSids = new Set();
      var pkSide = data && data.side === 'B' ? 'B' : 'A';
      var pkKey = socket.data.userId || socket.id;
      if (pkState.cheerSids.has(pkKey)) return;
      pkState.cheerSids.add(pkKey);
      var pkUser = socket.data.username || 'Viewer';
      (pkSide === 'A' ? pkState.cheerA : pkState.cheerB).push(pkUser);
      if (pkState.cheerA.length > 20) pkState.cheerA = pkState.cheerA.slice(-20);
      if (pkState.cheerB.length > 20) pkState.cheerB = pkState.cheerB.slice(-20);
      io.to(cheerRoomId).emit('pk-cheer-update', { cheerA: pkState.cheerA, cheerB: pkState.cheerB });
      return;
    }
    if (!battle.active) return;
    var cheerSide = data.side === 'B' ? 'B' : 'A';
    if (!battle.cheerA) battle.cheerA = [];
    if (!battle.cheerB) battle.cheerB = [];
    if (!battle.cheerSids) battle.cheerSids = new Set();
    var _cheerKey = socket.data.userId || socket.id;
    if (battle.cheerSids.has(_cheerKey)) return;
    battle.cheerSids.add(_cheerKey);
    var user = socket.data.username || 'Viewer';
    var list = cheerSide === 'A' ? battle.cheerA : battle.cheerB;
    list.push(user);
    if (battle.cheerA.length > 20) battle.cheerA = battle.cheerA.slice(-20);
    if (battle.cheerB.length > 20) battle.cheerB = battle.cheerB.slice(-20);
    vsPolls.set(cheerRoomId, battle);
    io.to(cheerRoomId).emit('pk-cheer-update', { cheerA: battle.cheerA, cheerB: battle.cheerB });
  });

  // ── Watch stage pin handler ────────────────────────────────────────────
  socket.on('watch-stage-pin', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var sRoomId = socket.data.roomId;
    if (!sRoomId) return;
    var _wspYtId = String(data.ytId || '');
    io.to(sRoomId).emit('watch-stage-pin', { ytId: /^[A-Za-z0-9_-]{11}$/.test(_wspYtId) ? _wspYtId : '' });
  });

  // ── Love micro-tip handler ─────────────────────────────────────────────
  socket.on('love-send', function(data) {
    if (!socket.data.userId || socket.data.userId.startsWith('anon')) return;
    var loveRoomId = socket.data.roomId;
    if (!loveRoomId) return;
    var _lsNow = Date.now();
    if (_lsNow - (loveThrottle.get(socket.data.userId) || 0) < 1000) return;
    loveThrottle.set(socket.data.userId, _lsNow);
    var prev = loveCounts.get(loveRoomId) || 0;
    var newTotal = prev + 1;
    loveCounts.set(loveRoomId, newTotal);
    var loveRoomEarnings = loveEarnings.get(loveRoomId) || { creator: 0, platform: 0 };
    loveRoomEarnings.creator  += 90;  // 90 microcents
    loveRoomEarnings.platform += 10;  // 10 microcents
    loveEarnings.set(loveRoomId, loveRoomEarnings);
    io.to(loveRoomId).emit('love-update', {
      total:      newTotal,
      lastSender: socket.data.username || 'Someone',
      roomId:     loveRoomId
    });
  });

  // ── Stream Goal handlers ──────────────────────────────────────────────
  socket.on('stream-goal-set', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var sgRoomId = socket.data.roomId;
    if (!sgRoomId) return;
    var GOAL_TYPES = ['viewers', 'revenue', 'duration', 'gifts', 'loves'];
    var goalType  = GOAL_TYPES.includes(String(data.type || '')) ? String(data.type) : 'viewers';
    var goalLabel = data.label ? String(data.label).slice(0, 80) : null;
    var _rawTarget = Number(data.target || data.goalCents);
    var goalTarget = (Number.isFinite(_rawTarget) && _rawTarget > 0) ? Math.min(Math.floor(_rawTarget), 10000000) : 0;
    streamGoals.set(sgRoomId, { type: goalType, target: goalTarget, label: goalLabel });
    stateTouch(sgRoomId, 'goal', goalTarget > 0 ? { type: goalType, target: goalTarget, label: goalLabel } : null, socket.data.username);
    io.to(sgRoomId).emit('stream-goal-set', {
      roomId:  sgRoomId,
      type:    goalType,
      target:  goalTarget,
      label:   goalLabel
    });
  });

  socket.on('stream-goal-clear', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var sgcRoomId = socket.data.roomId;
    if (!sgcRoomId) return;
    streamGoals.delete(sgcRoomId);
    io.to(sgcRoomId).emit('stream-goal-clear', { roomId: sgcRoomId });
    stateTouch(sgcRoomId, 'goal', null, socket.data.username);
  });

  // ── Sound FX handler ────────────────────────────────────────────────────
  socket.on('sound-fx', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var sfxRoomId = socket.data.roomId;
    if (!sfxRoomId) return;
    var _sfxNow = Date.now();
    if (_sfxNow - (soundFxThrottle.get(socket.id) || 0) < 500) return;
    soundFxThrottle.set(socket.id, _sfxNow);
    var sfxId    = String(data.sfxId    || '').slice(0, 40);
    var sfxLabel = String(data.sfxLabel || '').slice(0, 80);
    io.to(sfxRoomId).emit('sound-fx', { sfxId: sfxId, sfxLabel: sfxLabel });
  });

  // ── trivia ─────────────────────────────────────────────────────────────
  socket.on('trivia-start', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var tRoomId = socket.data.roomId;
    if (!tRoomId) return;
    var _tsNow = Date.now();
    if (_tsNow - (triviaStartThrottle.get(socket.id) || 0) < 2000) return;
    triviaStartThrottle.set(socket.id, _tsNow);
    var question = (data.question || '').trim().slice(0, 200);
    var options  = Array.isArray(data.options) ? data.options.slice(0, 4).map(function(o) { return { text: String(o.text || o).slice(0, 80) }; }) : [];
    var _rawCorrectIdx = parseInt(data.correctIdx, 10);
    var correctIdx = (Number.isFinite(_rawCorrectIdx) && _rawCorrectIdx >= 0) ? _rawCorrectIdx : 0;
    var durationMs = Math.min(Math.max(data.durationMs || 20000, 5000), 60000);
    if (!question || options.length < 2) return;
    if (correctIdx >= options.length) correctIdx = 0;
    // Clear any in-flight timer so the previous trivia's timeout cannot end this one
    var _prevTrivia = triviaRooms.get(tRoomId);
    if (_prevTrivia && _prevTrivia.timer) clearTimeout(_prevTrivia.timer);
    var trivia = { question: question, options: options, answers: new Map(), correctIdx: correctIdx, active: true, startTs: Date.now(), durationMs: durationMs };
    triviaRooms.set(tRoomId, trivia);
    io.to(tRoomId).emit('trivia-question', { roomId: tRoomId, question: question, options: options.map(function(o) { return { text: o.text }; }), durationMs: durationMs });
    trivia.timer = setTimeout(function() { if (triviaRooms.get(tRoomId) === trivia) endTrivia(tRoomId); }, durationMs);
  });

  socket.on('trivia-answer', function(data) {
    var tRoomId = socket.data.roomId;
    if (!tRoomId) return;
    var _taUserId = socket.data.userId;
    if (!_taUserId || _taUserId.startsWith('anon')) return;
    var trivia = triviaRooms.get(tRoomId);
    if (!trivia || !trivia.active) return;
    var idx = parseInt(data.answerIdx, 10);
    if (isNaN(idx) || idx < 0 || idx >= trivia.options.length) return;
    var _taKey = socket.data.userId || socket.id;
    if (trivia.answers.has(_taKey)) return;
    trivia.answers.set(_taKey, { idx: idx, username: socket.data.username || 'Anonymous', ts: Date.now() });
    socket.emit('trivia-answer-ack', { answerIdx: idx });
  });

  socket.on('trivia-end', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var tEndRoomId = socket.data.roomId;
    if (!tEndRoomId) return;
    endTrivia(tEndRoomId);
  });

  // ── polls ──────────────────────────────────────────────────────────────
  socket.on('poll-create', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var pRoomId = socket.data.roomId;
    if (!pRoomId) return;
    var question = String(data.question || '').trim().slice(0, 200);
    if (!question) return;
    var options = Array.isArray(data.options)
      ? data.options.map(function(o) { return String(o || '').trim().slice(0, 80); }).filter(Boolean).slice(0, 6)
      : [];
    if (options.length < 2) return;
    var durationSec = Math.min(Math.max(Math.floor(Number(data.duration) || 60), 10), 300);
    var endsAt = Date.now() + durationSec * 1000;
    var pollId = uuidv4();
    var prev = pollRooms.get(pRoomId);
    if (prev && prev.timer) clearTimeout(prev.timer);
    var voteMap = {};
    options.forEach(function(o) { voteMap[o] = 0; });
    var poll = { id: pollId, question: question, options: options, votes: voteMap, voters: new Set(), endsAt: endsAt, timer: null };
    pollRooms.set(pRoomId, poll);
    io.to(pRoomId).emit('poll-start', { id: pollId, question: question, options: options, votes: voteMap, endsAt: endsAt });
    poll.timer = setTimeout(function() {
      var cur = pollRooms.get(pRoomId);
      if (cur && cur.id === pollId) {
        io.to(pRoomId).emit('poll-end', { id: pollId, votes: cur.votes, totalVotes: cur.voters.size });
        pollRooms.delete(pRoomId);
      }
    }, durationSec * 1000);
  });

  socket.on('poll-vote', function(data) {
    var pRoomId = socket.data.roomId;
    if (!pRoomId) return;
    var poll = pollRooms.get(pRoomId);
    if (!poll || Date.now() > poll.endsAt) return;
    var voterId = socket.data.userId || socket.id;
    if (poll.voters.has(voterId)) return;
    var option = String(data.option || '');
    if (!Object.prototype.hasOwnProperty.call(poll.votes, option)) return;
    poll.voters.add(voterId);
    poll.votes[option] = (poll.votes[option] || 0) + 1;
    io.to(pRoomId).emit('poll-update', { id: poll.id, votes: poll.votes, totalVotes: poll.voters.size });
  });

  socket.on('poll-end', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var pRoomId = socket.data.roomId;
    if (!pRoomId) return;
    var poll = pollRooms.get(pRoomId);
    if (!poll) return;
    if (poll.timer) clearTimeout(poll.timer);
    io.to(pRoomId).emit('poll-end', { id: poll.id, votes: poll.votes, totalVotes: poll.voters.size });
    pollRooms.delete(pRoomId);
  });

  // ── end-broadcast ──────────────────────────────────────────────────────
  socket.on('end-broadcast', function(data, ack) {
    var roomId = socket.data.roomId;

    if (!roomId) {
      if (ack) ack({ error: 'roomId required' });
      return;
    }

    var room = rooms.get(roomId);
    var _isHostSocket = room && (
      room.hostSocketId === socket.id ||
      (room.hostSocketIds && room.hostSocketIds.has(socket.id))
    );
    if (!room || !_isHostSocket) {
      if (ack) ack({ error: 'Only the host can end the broadcast' });
      return;
    }

    try {
      rtmp.stopFanout(roomId);
    } catch (err) {
      logger.error('[end-broadcast] stopFanout error: ' + err.message);
    }
    guestFanout.stopRoom(roomId, 'broadcast ended');
    replayShop.stop(roomId);
    autopilot.onEnd(roomId).catch(function() {});
    try { channelLend.endRoom(roomId); aiKeys.endRoom(roomId); } catch (e) { /* ends on expiry */ }
    reconnectGrace.forget(room); // the show is over: no seats to hold
    safety.forgetRoom(roomId);
    chatBridge.stop(roomId);
    overlayFeed.publish(roomId, 'clear', {});

    bridge.stopBridge(roomId).catch(function(err) {
      logger.error('[end-broadcast] stopBridge error: ' + err.message);
    });

    mediasoup.cleanupRoom(roomId);
    whisper.cleanup(roomId);

    var now = Math.floor(Date.now() / 1000);
    try {
      db.prepare('UPDATE rooms SET ended_at = ? WHERE room_id = ?').run(now, roomId);
    } catch (dbErr) {
      logger.error('[end-broadcast] DB update failed: ' + dbErr.message);
    }

    _showEndedRooms.add(roomId);
    if (room) { room.isLive = false; room.showEnded = true; _closeStageForViewers(roomId, room); }
    // Direct mode: like the media server above, the show's connections close.
    if (p2pRelay.isP2P(room)) io.to(roomId).emit('p2p:reset');

    var _rcPeak    = peakViewers.get(roomId) || 0;
    var _rcRevenue = sessionRevenue.get(roomId) || 0;
    var _rcTop     = (giftLeaderboards.get(roomId) || []).slice(0, 3);
    var _rcClips   = 0;
    var _rcSc      = 0;
    try { _rcClips = (db.prepare('SELECT COUNT(*) as c FROM clip_markers WHERE room_id = ?').get(roomId) || {}).c || 0; } catch(e) {}
    try { _rcSc    = (db.prepare('SELECT COUNT(*) as c FROM super_chats   WHERE room_id = ?').get(roomId) || {}).c || 0; } catch(e) {}
    // Hosts get the full recap (earnings, gifters); everyone else gets the
    // public "that's a wrap" payload — revenue never goes to viewers.
    var _rcHostSids = room && room.hostSocketIds ? Array.from(room.hostSocketIds) : [];
    if (room && room.hostSocketId && _rcHostSids.indexOf(room.hostSocketId) < 0) _rcHostSids.push(room.hostSocketId);
    if (_rcHostSids.indexOf(socket.id) < 0) _rcHostSids.push(socket.id);
    var _rcHostName = '';
    var _rcHostSock = room && room.hostSocketId ? io.sockets.sockets.get(room.hostSocketId) : null;
    _rcHostName = (_rcHostSock && _rcHostSock.data.username) || socket.data.username || '';
    var _rcPrivate = roomPrivateMap.has(roomId) || !!(room && room.everPrivate);
    try {
      db.prepare('INSERT INTO room_threads (room_id, host_name, title, ended_at, was_private) VALUES (?, ?, ?, ?, ?) ' +
        'ON CONFLICT(room_id) DO UPDATE SET host_name = excluded.host_name, title = excluded.title, ended_at = excluded.ended_at, ' +
        'was_private = MAX(room_threads.was_private, excluded.was_private)')
        .run(roomId, String(_rcHostName).slice(0, 80), String((room && room.streamTitle) || '').slice(0, 120), now, _rcPrivate ? 1 : 0);
    } catch (_rtErr) { logger.error('[end-broadcast] room_threads: ' + _rtErr.message); }
    var _rcChat = 0;
    try { _rcChat = (db.prepare('SELECT COUNT(*) as c FROM chat_history WHERE room_id = ?').get(roomId) || {}).c || 0; } catch(e) {}
    io.to(roomId).except(_rcHostSids).emit('broadcast-ended', wrapScreen.publicWrap({
      roomId: roomId, ts: now, hostName: _rcHostName,
      title: room && room.streamTitle, chatCount: _rcChat, peakViewers: _rcPeak,
      threadAvailable: !_rcPrivate
    }));
    _rcHostSids.forEach(function(_sid) {
      io.to(_sid).emit('broadcast-ended', {
        roomId: roomId, ts: now, recap: true,
        peakViewers: _rcPeak, sessionRevenueCents: _rcRevenue,
        topGifters: _rcTop, clipCount: _rcClips, superChatCount: _rcSc,
      });
    });

    // Fire outbound webhooks for room.ended
    try {
      webhookService.fireWebhooks(socket.data.userId, socket.data.tenantId || '', 'room.ended', {
        roomId: roomId, ts: now, peakViewers: _rcPeak, sessionRevenueCents: _rcRevenue,
      });
    } catch (_whErr2) {}

    // Auto-trigger AURA stream end wrap-up
    var peak = peakViewers.get(roomId) || 0;
    // The recap names the session's earnings (gross tips and gifts, in cents).
    var _endRevenue = sessionRevenue.get(roomId) || 0;
    autoAura(roomId, function(cb, k) { aura.triggerStreamEnd(roomId, peak, _endRevenue, cb, k); }, { atEnd: true });
    peakViewers.delete(roomId);
    milestonesSeen.delete(roomId);
    sessionRevenue.delete(roomId);
    swanybot.resetRoomGifts(roomId);
    swanybot.onStreamEnd(roomId);
    polls.delete(roomId);
    chatReactions.delete(roomId);
    activePolls.delete(roomId);
    vsPolls.delete(roomId);
    qaQueues.delete(roomId);
    judgeRosters.delete(roomId);
    pkVotes.delete(roomId);
    roomAnalytics.delete(roomId);
    stageRooms.delete(roomId);
    loveCounts.delete(roomId);
    loveEarnings.delete(roomId);
    giftLeaderboards.delete(roomId);
    slowModeSeconds.delete(roomId);
    chatPaused.delete(roomId);
    roomLinks.forget(roomId);
    if (liveShop.view(roomId).now) _shopRecord(roomId, '');
    liveShop.forget(roomId);
    autopilot.forget(roomId);
    roomSend.forget(roomId);
    slowModeUserTs.forEach(function(_, k) { if (k.startsWith(roomId + ':')) slowModeUserTs.delete(k); });
    pinnedMessages.delete(roomId);
    streamGoals.delete(roomId);
    chyrons.delete(roomId);
    overlays.delete(roomId);
    subOnlyRooms.delete(roomId);
    roomAudioOnly.delete(roomId);
    roomPrivateMap.delete(roomId);
    roomInvite.forget(roomId);
    roomDoor.forget(roomId);
    showPlan.forget(roomId);
    roomPaywallMap.delete(roomId);
    pkBattleState.delete(roomId);
    screenShareState.delete(roomId);
    qaAnsweringState.delete(roomId);
    liveSyncState.delete(roomId);
    brbState.delete(roomId);
    tickerState.delete(roomId);
    spotlightState.delete(roomId);
    roomTimerState.delete(roomId);
    bracketUpdates.delete(roomId);
    modRulesState.delete(roomId);
    roomRaisedHands.delete(roomId);
    sentimentState.delete(roomId);
    pendingJoinRequests.delete(roomId);
    if (triviaRooms.has(roomId)) { endTrivia(roomId); triviaRooms.delete(roomId); }
    if (pollRooms.has(roomId)) { var _pr = pollRooms.get(roomId); if (_pr && _pr.timer) clearTimeout(_pr.timer); pollRooms.delete(roomId); }
    streamGoals.delete(roomId);
    viewerAlertSnapshot.delete(roomId);

    try {
      analytics.recordStreamEvent(roomId, socket.data.userId || socket.id, 'end', 0, 0);
    } catch (aErr) {
      logger.warn('[end-broadcast] analytics record failed: ' + aErr.message);
    }
    try { broadcastStats.end(roomId); } catch (bsErr) { logger.warn('[end-broadcast] broadcast stats failed: ' + bsErr.message); }

    // Clean up room state
    if (iso.isActive(roomId)) { iso.stop(roomId); io.to(roomId).emit('iso-recording', { active: false }); }
    _saveShowTranscript(roomId, room);
    rooms.delete(roomId);
    roomState.drop(roomId);
    try { auraCohost.disable(roomId); } catch (e) { /* ignore */ }
    captionLog.drop(roomId);
    captionTranslate.drop(roomId);
    _hostCaptionAt.delete(roomId);
    swanybot.cleanupRoom && swanybot.cleanupRoom(roomId);

    // Remove stale HLS segments left on disk by nginx-rtmp
    if (/^[0-9a-f-]{36}$/i.test(roomId)) {
      require('fs').rm('/var/www/html/hls/' + roomId, { recursive: true, force: true },
        function(err) { if (err) logger.warn('[end-broadcast] HLS cleanup failed: ' + err.message); }
      );
    }

    if (ack) ack({ ended: true });
  });

  // ── host:set-primary ───────────────────────────────────────────────────
  // Let a host device explicitly claim the "primary" (control) role so that
  // go-live / end-broadcast operations are routed to the intended device.
  socket.on('host:set-primary', function() {
    if (socket.data.role !== 'host') return;
    var roomId = socket.data.roomId;
    if (!roomId) return;
    var room = rooms.get(roomId);
    if (!room) return;
    if (!room.hostSocketIds || !room.hostSocketIds.has(socket.id)) return;
    room.hostSocketId = socket.id;
    io.to(roomId).emit('host:primary-changed', { socketId: socket.id });
  });

  // ── user:request-state / user:respond-state ────────────────────────────
  // A newly connected device asks its siblings for the current app state
  // (active tab, room membership). Any sibling that has state responds
  // directly to the requesting socket.
  socket.on('user:request-state', function() {
    var userId = socket.data.userId;
    if (!userId || String(userId).startsWith('anon')) return;
    socket.to('user:' + userId).emit('user-sync', {
      event: 'state_requested',
      requestingSocketId: socket.id
    });
  });

  socket.on('user:respond-state', function(data) {
    if (!data || !data.targetSocketId) return;
    var userId = socket.data.userId;
    if (!userId) return;
    var roomId = socket.data.roomId;
    // Verify the target socket belongs to the same user (security: no cross-user routing).
    // Check via io.sockets first (covers sockets not yet in a room), then fall back to
    // room.userSockets for sockets already tracked in a shared room.
    var targetIsOwn = false;
    var targetSock = io.sockets.sockets.get(data.targetSocketId);
    if (targetSock && targetSock.data && String(targetSock.data.userId) === String(userId)) {
      targetIsOwn = true;
    }
    if (!targetIsOwn) {
      var room = roomId ? rooms.get(roomId) : null;
      var userSockets = room ? room.userSockets.get(userId) : null;
      if (userSockets && userSockets.has(data.targetSocketId)) targetIsOwn = true;
    }
    if (!targetIsOwn) return;
    io.to(data.targetSocketId).emit('user-sync', {
      event: 'state_response',
      roomId: roomId || null,
      role: socket.data.role || 'viewer',
      tab: (data.tab && typeof data.tab === 'string') ? data.tab.slice(0, 32) : null
    });
  });

  // ── user:kick-device ───────────────────────────────────────────────────
  // Let a user force-disconnect one of their own devices (e.g. left logged in on a public computer).
  socket.on('user:kick-device', function(data) {
    var userId = socket.data.userId;
    if (!userId || String(userId).startsWith('anon')) return;
    if (!data || !data.socketId || typeof data.socketId !== 'string') return;
    if (data.socketId === socket.id) return; // cannot kick yourself
    // Verify the target socket belongs to the same userId
    var targetIsOwn = false;
    var targetSock = io.sockets.sockets.get(data.socketId);
    if (targetSock && targetSock.data && String(targetSock.data.userId) === String(userId)) {
      targetIsOwn = true;
    }
    if (!targetIsOwn) {
      // Fallback: check userSockets in all rooms
      rooms.forEach(function(r) {
        var userSet = r.userSockets.get(userId);
        if (userSet && userSet.has(data.socketId)) targetIsOwn = true;
      });
    }
    if (!targetIsOwn) return;
    io.to(data.socketId).emit('user-sync', { event: 'force_disconnect', reason: 'kicked_by_owner' });
    setTimeout(function() {
      var ts = io.sockets.sockets.get(data.socketId);
      if (ts) ts.disconnect(true);
    }, 500);
  });

  // ── audio-chunk ────────────────────────────────────────────────────────
  socket.on('audio-chunk', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var roomId = socket.data.roomId;
    var chunk  = data.chunk;

    if (!roomId || !chunk) return;
    if (typeof chunk !== 'string' || chunk.length > 65536) return;
    var _acNow = Date.now();
    if (_acNow - (audioChunkThrottle.get(socket.data.userId) || 0) < 500) return;
    audioChunkThrottle.set(socket.data.userId, _acNow);

    whisper.processChunk(roomId, chunk, function(text) {
      var ts = Math.floor(Date.now() / 1000);
      io.to(roomId).emit('chat-message', {
        id:         uuidv4(),
        username:   '[Transcript]',
        message:    text,
        translated: text,
        lang:       'EN',
        ts:         ts,
        isTranscript: true
      });
    });
  });

  // ── aura-trigger ───────────────────────────────────────────────────────
  socket.on('aura-trigger', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var sId = socket.data.roomId;
    if (!sId || !aura) return;
    var _atNow = Date.now();
    if (_atNow - (auraTriggerThrottle.get(socket.id) || 0) < 2000) return;
    auraTriggerThrottle.set(socket.id, _atNow);
    var triggerFn = null;
    var _at_st  = String(data.streamTitle  || '').slice(0, 120);
    var _at_vn  = String(data.viewerName   || '').slice(0, 80);
    var _at_gn  = String(data.giftName     || '').slice(0, 60);
    var _at_nt  = String(data.note         || '').slice(0, 200);
    var _at_vc  = Math.min(Math.max(Math.floor(Number(data.viewerCount)        || 0), 0), 1000000);
    var _at_ac  = Math.min(Math.max(Math.floor(Number(data.amountCents)        || 0), 0), 5000000);
    var _at_pv  = Math.min(Math.max(Math.floor(Number(data.peakViewers)        || 0), 0), 1000000);
    var _at_tec = Math.min(Math.max(Math.floor(Number(data.totalEarningsCents) || 0), 0), 5000000);
    if (data.type === 'stream_start') triggerFn = function(cb, k) { aura.triggerStreamStart(sId, _at_st || 'SeeWhy LIVE', _at_vc, cb, k); };
    if (data.type === 'tip_received') triggerFn = function(cb, k) { aura.triggerTip(sId, _at_vn || 'Viewer', _at_ac || 500, _at_nt, cb, k); };
    if (data.type === 'gift_received') triggerFn = function(cb, k) { aura.triggerGift(sId, _at_vn || 'Viewer', _at_gn || 'Gift', _at_ac || 100, cb, k); };
    if (data.type === 'new_viewer') triggerFn = function(cb, k) { aura.triggerNewViewer(sId, _at_vn || 'Viewer', data.isReturning || false, cb, k); };
    if (data.type === 'stream_end') triggerFn = function(cb, k) { aura.triggerStreamEnd(sId, _at_pv, _at_tec, cb, k); };
    if (!triggerFn) return;
    // Same rules as the automatic lines: live rooms only, and the plan's AI co-host.
    autoAura(sId, triggerFn, { atEnd: data.type === 'stream_end', manual: true });
  });

  // ── mute-user ──────────────────────────────────────────────────────────
  socket.on('mute-user', function(data) {
    var sId = socket.data.roomId;
    if (!sId) return;
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var _muteTarget = String(data.targetUser || data.userId || '');
    if (!_muteTarget) return;
    var _muteUuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    var _muteId = _muteTarget;
    // GuardianTab sends usernames; resolve username → userId via room sockets
    if (!_muteUuidRe.test(_muteId)) {
      io.sockets.sockets.forEach(function(s) {
        if (_muteUuidRe.test(_muteId)) return;
        if (s.data.roomId === sId && s.data.username === _muteTarget && _muteUuidRe.test(s.data.userId)) _muteId = s.data.userId;
      });
      if (!_muteUuidRe.test(_muteId)) return;
    }
    var _muteReason = String(data.reason || '').slice(0, 200);
    var _muteUsername = _muteUuidRe.test(_muteTarget) ? '' : _muteTarget;
    if (!_muteUsername) {
      io.sockets.sockets.forEach(function(s) {
        if (s.data.roomId === sId && s.data.userId === _muteId) _muteUsername = s.data.username || '';
      });
    }
    var _muteProducers = mediasoup.getProducerIdsByGuest(_muteId, sId);
    _muteProducers.forEach(function(pid) { mediasoup.pauseProducer(pid); });
    io.to(sId).emit('user-muted', { username: _muteUsername, reason: _muteReason, ts: Math.floor(Date.now() / 1000) });
  });

  // ── ban-user ───────────────────────────────────────────────────────────
  socket.on('ban-user', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    data = data || {};
    var sId = socket.data.roomId;
    if (!sId || !_canModChat(socket)) return done({ error: 'forbidden' });
    var _banTarget = String(data.userId || data.targetUser || '');
    if (!_banTarget) return done({ error: 'Who should be banned?' });
    var _banUuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    var bannedId = _banTarget;
    // GuardianTab sends usernames; resolve username → userId via room sockets
    if (!_banUuidRe.test(bannedId)) {
      io.sockets.sockets.forEach(function(s) {
        if (_banUuidRe.test(bannedId)) return;
        if (s.data.roomId === sId && s.data.username === _banTarget && _banUuidRe.test(s.data.userId)) bannedId = s.data.userId;
      });
      if (!_banUuidRe.test(bannedId)) return done({ error: 'That person is not signed in here, so the ban cannot be saved' });
    }
    var _bannedUsername = _banUuidRe.test(_banTarget) ? '' : _banTarget;
    if (!_bannedUsername) {
      io.sockets.sockets.forEach(function(s) {
        if (s.data.roomId === sId && s.data.userId === bannedId) _bannedUsername = s.data.username || '';
      });
    }
    // Prevent banning the room's host
    var _banRoom = rooms.get(sId);
    if (_banRoom && _banRoom.hostUserId === bannedId) return done({ error: 'The host cannot be banned' });
    if (bannedId === socket.data.userId) return done({ error: 'You cannot ban yourself' });
    // A workspace moderator cannot ban the people running the show.
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost' && _banRoom && _banRoom.cohostIds && _banRoom.cohostIds.has(bannedId)) return done({ error: 'Co-hosts cannot be banned by a moderator' });
    // Persist ban so join-room's isUserBanned() gate blocks reconnects.
    var _banSaved = false;
    if (moderation && _banRoom && _banRoom.hostUserId) {
      try { moderation.banUser(_banRoom.hostUserId, bannedId, _bannedUsername, null); _banSaved = true; } catch (e) { logger.error('[ban-user] ' + e.message); }
    }
    io.to(sId).emit('user-banned', { userId: bannedId, username: _bannedUsername, ts: Math.floor(Date.now() / 1000) });
    // Disconnect every socket in this room whose userId matches the ban target
    var room = rooms.get(sId);
    if (room) {
      room.guests.forEach(function(g, sid) {
        if (g.guestId === bannedId || g.userId === bannedId) {
          var bannedSocket = io.sockets.sockets.get(sid);
          if (bannedSocket) { bannedSocket.disconnect(true); }
        }
      });
      // Also catch viewer-role sockets not stored in room.guests
      var roomSockets = io.sockets.adapter.rooms.get(sId);
      if (roomSockets) {
        roomSockets.forEach(function(sid) {
          var s = io.sockets.sockets.get(sid);
          if (s && s.data.userId === bannedId) { s.disconnect(true); }
        });
      }
    }
    _auditTeamMod(socket, 'chat.user_banned', { new: { username: _bannedUsername || null } });
    done({ ok: true, userId: bannedId, saved: _banSaved });
  });

  // ── unban-user ─────────────────────────────────────────────────────────
  // Lifts the host's saved ban (creator_bans), not only the in-room notice:
  // join-room refuses anyone still on the host's list.
  socket.on('unban-user', function(data, ack) {
    var done = typeof ack === 'function' ? ack : function() {};
    data = data || {};
    if (!_canModChat(socket)) return done({ error: 'forbidden' });
    var sId = socket.data.roomId;
    if (!sId) return done({ error: 'forbidden' });
    var _unbanUsername = String(data.username || '').slice(0, 100);
    var _unbanId = String(data.userId || '').slice(0, 64);
    if (!_unbanUsername && !_unbanId) return done({ error: 'Who should be unbanned?' });
    var _ubRoom = rooms.get(sId);
    var _ubHost = _ubRoom && _ubRoom.hostUserId;
    var _lifted = 0;
    if (moderation && _ubHost) {
      try {
        var _want = _unbanUsername.toLowerCase();
        moderation.getBannedUsers(_ubHost).forEach(function(b) {
          if ((_unbanId && b.banned_user_id === _unbanId) ||
              (_want && String(b.banned_username || '').toLowerCase() === _want)) {
            moderation.unbanUser(_ubHost, b.banned_user_id);
            if (!_unbanUsername) _unbanUsername = b.banned_username || '';
            _lifted++;
          }
        });
      } catch (e) { logger.error('[unban-user] ' + e.message); }
    }
    io.to(sId).emit('user-unbanned', { username: _unbanUsername, ts: Math.floor(Date.now() / 1000) });
    if (_lifted) _auditTeamMod(socket, 'chat.user_unbanned', { new: { username: _unbanUsername } });
    done({ ok: true, lifted: _lifted });
  });

  // ── mod-rules ──────────────────────────────────────────────────────────
  socket.on('mod-rules', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var sId = socket.data.roomId;
    if (!sId) return;
    var safeRules;
    try {
      var _mrStr = JSON.stringify(data.rules);
      if (_mrStr && _mrStr.length > 8192) return;
      safeRules = JSON.parse(_mrStr);
    } catch(e) { return; }
    // Build a quick lookup map of enabled rules by id — handle both formats:
    // Array: [{ id, enabled, ... }]  (GuardianTab)
    // Object: { caps: true, links: false, ... }  (GreenRoomTab)
    var _rulesById = {};
    if (Array.isArray(safeRules)) {
      safeRules.forEach(function(r) { if (r && r.id) _rulesById[r.id] = !!r.enabled; });
    } else if (safeRules && typeof safeRules === 'object') {
      Object.keys(safeRules).forEach(function(k) { _rulesById[k] = !!safeRules[k]; });
    }
    modRulesState.set(sId, _rulesById);
    io.to(sId).emit('mod-rules-updated', { rules: safeRules, ts: Math.floor(Date.now() / 1000) });
  });

  // ── bot-rule-toggle ────────────────────────────────────────────────────
  socket.on('bot-rule-toggle', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var sId = socket.data.roomId;
    if (!sId) return;
    io.to(sId).emit('bot-rule-changed', { rule: String(data.rule || '').slice(0, 100), enabled: Boolean(data.enabled), ts: Math.floor(Date.now() / 1000) });
  });

  // ── subscriber-only-changed ────────────────────────────────────────────
  socket.on('subscriber-only-changed', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var sId = socket.data.roomId;
    if (!sId) return;
    if (data.enabled) { subOnlyRooms.add(sId); _markRoomGated(sId); } else { subOnlyRooms.delete(sId); }
    io.to(sId).emit('subscriber-only-changed', { enabled: Boolean(data.enabled), ts: Math.floor(Date.now() / 1000) });
  });

  // ── analytics-ping ────────────────────────────────────────────────────
  socket.on('analytics-ping', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var pingRoomId = socket.data.roomId;
    if (!pingRoomId) return;
    var _apKey = socket.data.userId || socket.id;
    var _apNow = Date.now();
    if (_apNow - (analyticsPingThrottle.get(_apKey) || 0) < 5000) return;
    analyticsPingThrottle.set(_apKey, _apNow);
    var a = getAnalytics(pingRoomId);
    var pingRoom = io.sockets.adapter.rooms.get(pingRoomId);
    var pingViewers = pingRoom ? pingRoom.size : 0;
    if (pingViewers > a.peak) a.peak = pingViewers;
    a.viewerHistory.push(pingViewers);
    if (a.viewerHistory.length > 20) a.viewerHistory = a.viewerHistory.slice(-20);
    var pingMinKey = Math.floor(Date.now() / 60000);
    var pingMsgRate = (a.msgCounts[pingMinKey] || 0) + (a.msgCounts[pingMinKey - 1] || 0);
    var pingBuckets = [];
    for (var pbi = 9; pbi >= 0; pbi--) {
      pingBuckets.push(a.msgCounts[pingMinKey - pbi] || 0);
    }
    // Prune old msgCounts keys (keep only last 60 minutes)
    var staleMinKey = pingMinKey - 60;
    Object.keys(a.msgCounts).forEach(function(k) {
      if (parseInt(k, 10) < staleMinKey) delete a.msgCounts[k];
    });

    // Send only to the requesting host socket — not to all viewers
    io.to(socket.id).emit('analytics-update', {
      viewers:       pingViewers,
      peak:          a.peak,
      msgRate:       pingMsgRate,
      earnings:      a.sessionEarnings,
      chatBuckets:   pingBuckets,
      viewerHistory: a.viewerHistory
    });
  });

  // ── livesync ────────────────────────────────────────────────────────────
  socket.on('livesync-toggle', function(data) {
    if (socket.data.role !== 'host' && socket.data.role !== 'cohost') return;
    var lsRoomId = socket.data.roomId;
    if (!lsRoomId) return;
    var enabled = Boolean(data.enabled);
    var _rawDelayMs = (data && typeof data.delayMs === 'number' && Number.isFinite(data.delayMs)) ? data.delayMs : 0;
    var delayMs = Math.min(Math.max(Math.floor(_rawDelayMs), 0), 30000);
    if (enabled) {
      liveSyncState.set(lsRoomId, { enabled: true, delayMs: delayMs });
    } else {
      liveSyncState.delete(lsRoomId);
    }
    var _lsRoom = rooms.get(lsRoomId);
    var _lsVc = _lsRoom ? (_lsRoom.viewers ? _lsRoom.viewers.size : 0) + (_lsRoom.guests ? _lsRoom.guests.size : 0) : 0;
    io.to(lsRoomId).emit('livesync-state', { roomId: lsRoomId, enabled: enabled, delayMs: delayMs, viewerCount: _lsVc });
  });

  // ── platform health check ────────────────────────────────────────────────
  socket.on('platform-health-check', function() {
    if (!socket.data.userId || socket.data.userId.startsWith('anon')) return;
    var status = { server: 'ok', mediasoup: 'ok', database: 'ok', rtmp: 'ok', cdn: 'ok' };
    try { db.prepare('SELECT 1').get(); } catch (e) { status.database = 'error'; }
    socket.emit('platform-health', status);
  });

  // ── watch-heartbeat ────────────────────────────────────────────────────
  socket.on('watch-heartbeat', function() {
    var uid = socket.data.userId;
    var roomId = socket.data.roomId;
    if (!uid || uid.startsWith('anon') || !roomId) return;
    var room = rooms.get(roomId);
    if (room && room.hostUserId === uid) return; // hosts don't earn watch-time points for their own room
    var _whNow = Date.now();
    if (_whNow - (watchHeartbeatThrottle.get(uid) || 0) < 25000) return;
    watchHeartbeatThrottle.set(uid, _whNow);
    loyaltyService.awardPoints({ userId: uid, tenantId: socket.data.tenantId, points: 1, source: 'watch_time', sourceId: null }).catch(function(e) {
      logger.warn('[watch-heartbeat] awardPoints: ' + e.message);
    });
  });

  // ── disconnect ─────────────────────────────────────────────────────────
  socket.on('disconnect', function(reason) {
    logger.info('[socket] Disconnected: ' + socket.id + ' reason=' + reason);
    lounge.drop(socket.id).forEach(function(d) { _loungePush(d.roomId); });

    mediasoup.cleanupSocketConsumers(socket.id);
    var _p2pR = socket.data.roomId && rooms.get(socket.data.roomId);
    if (p2pRelay.isP2P(_p2pR)) {
      var _p2pF = p2pRelay.forgetSocket(_p2pR, socket.id);
      _p2pF.removed.forEach(function(id) { io.to(socket.data.roomId).emit('producer-closed', { producerId: id }); });
      _p2pF.peers.forEach(function(peer) { io.to(peer).emit('p2p:peer-left', { peer: socket.id }); });
    }

    // Always purge throttle entries regardless of room state (prevents memory leak)
    var _tKey = socket.data.userId || socket.id;
    viewerReactThrottle.delete(_tKey); viewerReactThrottle.delete(socket.id);
    sendGiftThrottle.delete(_tKey);
    qaQuestionThrottle.delete(_tKey); qaQuestionThrottle.delete(socket.id);
    loveThrottle.delete(_tKey); audioChunkThrottle.delete(_tKey);
    collabThrottle.delete(_tKey); watchHeartbeatThrottle.delete(_tKey);
    // superChatThrottle and subscribeThrottle are intentionally NOT cleared on disconnect:
    // clearing them allows rapid-reconnect bypass of the per-user cooldown windows (2s / 60s).
    merchOrderThrottle.delete(_tKey); updateUsernameThrottle.delete(_tKey);
    handRaiseThrottle.delete(_tKey); speakingThrottle.delete(_tKey);
    // These throttles were re-keyed to userId in phase-110; delete both the userId
    // key (normal case) and the socket.id key (anon / pre-upgrade sockets).
    chatMsgThrottle.delete(_tKey);    chatMsgThrottle.delete(socket.id);
    pollVoteThrottle.delete(_tKey);   pollVoteThrottle.delete(socket.id);
    vsVoteThrottle.delete(_tKey);     vsVoteThrottle.delete(socket.id);
    qaUpvoteThrottle.delete(_tKey);   qaUpvoteThrottle.delete(socket.id);
    judgeScoreThrottle.delete(_tKey);
    pinChatThrottle.delete(socket.id);
    chyronThrottle.delete(socket.id);
    overlayThrottle.delete(socket.id);
    bracketThrottle.delete(socket.id);
    triviaStartThrottle.delete(socket.id);
    streamCaptionThrottle.delete(socket.id);
    soundFxThrottle.delete(socket.id);
    pkStartThrottle.delete(socket.id);
    watchPartyThrottle.delete(socket.id);
    var _mmDcId = String(socket.data.userId || '');
    if (_mmDcId) { pkMatchmakeQueue.forEach(function(q, t) { pkMatchmakeQueue.set(t, q.filter(function(e) { return e.userId !== _mmDcId; })); }); }
    auraTriggerThrottle.delete(socket.id);
    botMsgThrottle.delete(socket.id);
    streamInfoThrottle.delete(socket.id);
    analyticsPingThrottle.delete(_tKey);
    swanybot.onSocketDisconnect(socket.id);
    if (socket.data.ownedProducerIds) {
      socket.data.ownedProducerIds.forEach(function(pid) { producerOwners.delete(pid); });
    }
    // Close WebRTC transports owned by this socket so they don't accumulate
    // until end-broadcast. cleanupRoom only runs on end-broadcast; for guests
    // and hosts who leave mid-stream, transports must be freed individually.
    if (socket.data.ownedTransportIds) {
      socket.data.ownedTransportIds.forEach(function(tid) { mediasoup.closeTransport(tid); });
      socket.data.ownedTransportIds = null;
    }

    var roomId = socket.data.roomId;

    if (!roomId) return;

    var room = rooms.get(roomId);
    if (!room) return;

    var wasViewer = room.viewers.has(socket.id);
    var _dcSeat = room.guests.get(socket.id);
    room.viewers.delete(socket.id);
    room.guests.delete(socket.id);

    var _dcUserId = socket.data.userId;
    var _isLastDevice = removeUserSocket(room, _dcUserId, socket.id);
    // On stage and the connection dropped (not a deliberate leave): hold the
    // seat for the reconnect grace so the client can slip back in.
    if (_isLastDevice && _dcSeat && _dcSeat.guestId && reconnectGrace_isAbrupt(reason)) {
      reconnectGrace.hold(roomId, room, _dcSeat.guestId, { username: _dcSeat.username, role: _dcSeat.role });
      logger.info('[reconnect] holding seat', { roomId: roomId, userId: _dcSeat.guestId, role: _dcSeat.role, reason: reason });
    }
    if (_isLastDevice && _dcUserId) guestFanout.stop(roomId, String(_dcUserId), null, 'left the room');
    costreamThrottle.delete(socket.id);
    costreamCheckThrottle.delete(socket.id);

    // Clean up audio stage presence — only when the user's last device disconnects
    // so closing one tab doesn't evict a user who still has other tabs open.
    if (_isLastDevice) {
      var _stageOnDcId = socket.data.stageRoomId || roomId;
      if (_stageOnDcId) {
        var _stageOnDc = stageRooms.get(_stageOnDcId);
        if (_stageOnDc) {
          var _dcUId = String(socket.data.userId || socket.id);
          _closeStageProducer(audioStage.findSpeaker(_stageOnDc, _dcUId));
          _stageOnDc.speakers  = _stageOnDc.speakers.filter(function(s)  { return String(s.userId) !== _dcUId; });
          _stageOnDc.listeners = _stageOnDc.listeners.filter(function(l) { return String(l.userId) !== _dcUId; });
          io.volatile.to(_stageOnDcId).emit('audio-stage-update', { speakers: _stagePublic(_stageOnDc.speakers), listeners: _stagePublic(_stageOnDc.listeners) });
        }
      }
    }

    // End this socket's analytics session unconditionally — sessions are keyed
    // by socket.id (one per connection), not by userId, so each tab's session
    // must be closed independently regardless of how many other devices remain.
    if (wasViewer) {
      try {
        analytics.endViewerSession(roomId, socket.id, Date.now());
      } catch (aErr) {
        logger.warn('[disconnect] analytics end session failed: ' + aErr.message);
      }
      try { broadcastStats.leave(roomId, socket.id); } catch (bsErr) { logger.warn('[disconnect] broadcast stats failed: ' + bsErr.message); }
    }

    // Notify other devices of this user that one device left
    if (_dcUserId && !String(_dcUserId).startsWith('anon')) {
      var _remainingDevices = (room.userSockets && room.userSockets.get(_dcUserId)) ? room.userSockets.get(_dcUserId).size : 0;
      io.to('user:' + _dcUserId).emit('user-sync', { event: 'device_left', roomId: roomId, socketId: socket.id, isLast: _isLastDevice, remainingDevices: _remainingDevices });
    }

    room.presence.delete(socket.id);
    if (room.netStats) room.netStats.delete(socket.id);
    if (presence.remove(roomId, socket.id)) scheduleRoster(roomId);
    presenceTimeline.record(roomId, 'leave');
    statePatchThrottle.delete(socket.id);

    // Update host-socket tracking for multi-device host support
    if (room.hostSocketIds) {
      room.hostSocketIds.delete(socket.id);
      // Re-elect primary when the primary device disconnects
      if (room.hostSocketId === socket.id) {
        var _nextHost = room.hostSocketIds.size > 0 ? room.hostSocketIds.values().next().value : null;
        room.hostSocketId = _nextHost;
        // Notify room of the new primary device (or null if all host devices left)
        if (_nextHost) {
          io.to(roomId).emit('host:primary-changed', { socketId: _nextHost });
        }
      }
      // Only emit host-disconnected when ALL host devices have left
      if (room.hostSocketIds.size === 0) {
        room.hostSocketId = null;
        // Pause the watch party if all host devices disconnect
        if (room.watchParty && room.watchParty.playing) {
          var elapsed = (Date.now() - room.watchParty.ts) / 1000;
          room.watchParty.position += elapsed;
          room.watchParty.playing = false;
          room.watchParty.ts = Date.now();
          io.to(roomId).emit('watch-party-pause', { position: room.watchParty.position, reason: 'host_disconnected' });
        }
        // Clear screen share indicator
        screenShareState.delete(roomId);
        io.to(roomId).emit('screen-share-ended', {});
        // Notify room that host fully disconnected
        io.to(roomId).emit('host-disconnected', { ts: Math.floor(Date.now() / 1000) });
      }
    } else if (room.hostSocketId === socket.id) {
      // Fallback for rooms created before hostSocketIds was added
      room.hostSocketId = null;
      if (room.watchParty && room.watchParty.playing) {
        var elapsed = (Date.now() - room.watchParty.ts) / 1000;
        room.watchParty.position += elapsed;
        room.watchParty.playing = false;
        room.watchParty.ts = Date.now();
        io.to(roomId).emit('watch-party-pause', { position: room.watchParty.position, reason: 'host_disconnected' });
      }
      screenShareState.delete(roomId);
      io.to(roomId).emit('screen-share-ended', {});
      io.to(roomId).emit('host-disconnected', { ts: Math.floor(Date.now() / 1000) });
    }

    // If this user was screen sharing, clear the room-level screen share state so
    // new joiners don't receive a stale screen-share-active event.
    var _dcSS = screenShareState.get(roomId);
    if (_dcSS && _dcSS.userId === _dcUserId) {
      screenShareState.delete(roomId);
      io.to(roomId).emit('screen-share-ended', {});
    }

    // Close only this socket's producers (per-socket ownedProducerIds list).
    // Do NOT scan by guestId — that would close producers from other devices of
    // the same user, killing a multi-device stream when one device disconnects.
    if (socket.data.ownedProducerIds) {
      socket.data.ownedProducerIds.forEach(function(producerId) {
        var _dcInfo = mediasoup.getProducerInfo(producerId) || {};
        mediasoup.closeProducer(producerId);
        if (_dcInfo.appData && _dcInfo.appData.source === 'program') return;
        if (audioStage.isStageProducer(_dcInfo)) {
          var _dcSid = socket.data.stageRoomId || roomId;
          var _dcSt = stageRooms.get(_dcSid);
          if (audioStage.dropProducer(_dcSt, producerId)) {
            io.to(_dcSid).emit('audio-stage-update', { speakers: _stagePublic(_dcSt.speakers), listeners: _stagePublic(_dcSt.listeners) });
          }
          return;
        }
        io.to(roomId).emit('producer-closed', { producerId: producerId });
      });
      socket.data.ownedProducerIds = null;
      maybeRefreshForHost(roomId, socket.data.guestId);
    }

    var viewerCount = getViewerCount(room);
    // A viewer leaving doesn't change the cast: only re-send it when it did.
    if (room._rosterSig !== JSON.stringify(buildGuestList(room))) emitRoster(roomId, room);
    scheduleViewerCount(roomId);
    checkHostAlerts(roomId, viewerCount);

    swanybot.onViewerCountChange(roomId, viewerCount);

    // Track peak and fire AURA at viewer milestones
    var curPeak = peakViewers.get(roomId) || 0;
    if (viewerCount > curPeak) peakViewers.set(roomId, viewerCount);
    var seen = milestonesSeen.get(roomId);
    if (seen) {
      var MILESTONES = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000];
      for (var mi = 0; mi < MILESTONES.length; mi++) {
        var m = MILESTONES[mi];
        if (viewerCount >= m && !seen.has(m)) {
          seen.add(m);
          (function(milestone) {
            autoAura(roomId, function(cb, k) {
              aura.triggerNewViewer(roomId, milestone.toLocaleString() + ' VIEWERS', false, cb, k);
            });
            io.to(roomId).emit('viewer-milestone', { count: milestone, ts: Math.floor(Date.now() / 1000) });
          })(m);
        }
      }
    }

    // Remove empty rooms and free mediasoup router so it doesn't leak when
    // a room ends without an explicit end-broadcast (e.g. host just disconnects).
    // A seat held for a dropped connection keeps the room until the grace ends.
    _dropRoomIfEmpty(roomId, room);

  });
});

function reconnectGrace_isAbrupt(reason) { return require('./lib/reconnectGrace').isAbrupt(reason); }
function _dropRoomIfEmpty(roomId, room) {
  if (room.viewers.size || room.guests.size || (room.whipFeeds && room.whipFeeds.size) || reconnectGrace.any(room)) return false;
  var _pt = _panelTimers.get(roomId); if (_pt) { clearTimeout(_pt); _panelTimers.delete(roomId); }
  _showEndedRooms.delete(roomId);
  roleAudit.clear(roomId);
  iso.stop(roomId);
  mediasoup.cleanupRoom(roomId);
  // The host left without "End" (closed the tab, lost the connection past the
  // grace): stop what end-broadcast would have, or the bridge's FFmpeg waits
  // for RTP forever and its ports stay reserved.
  // Platform fan-outs read live/<roomId>: keep them while an outside encoder
  // (OBS over RTMP) still publishes there, as before rooms were dropped.
  if (!require('./lib/ingestStatus').read(roomId).connected) rtmp.stopFanout(roomId); // also forgets a failed fan-out
  if (!require('./lib/ingestStatus').read(roomId).connected) app.locals.liveRelays.removeAll(roomId); // single live destinations too
  guestFanout.stopRoom(roomId, 'room closed');
  try { channelLend.endRoom(roomId); aiKeys.endRoom(roomId); } catch (e) { /* ends on expiry */ }
  replayShop.stop(roomId);
  if (_bridgeRefreshTimers.has(roomId)) { clearTimeout(_bridgeRefreshTimers.get(roomId)); _bridgeRefreshTimers.delete(roomId); }
  bridge.stopBridge(roomId).catch(function(err) { logger.error('[room-drop] stopBridge error: ' + err.message); });
  try { whisper.cleanup(roomId); } catch (e) {}
  if (room.isLive) {
    room.isLive = false;
    try { db.prepare('UPDATE rooms SET ended_at = ? WHERE room_id = ? AND ended_at IS NULL').run(Math.floor(Date.now() / 1000), roomId); } catch (e) { logger.warn('[room-drop] ended_at update failed: ' + e.message); }
  }
  rooms.delete(roomId);
  try { auraCohost.disable(roomId); } catch (e) { /* ignore */ }
  stageRooms.delete(roomId);
  _loungeStopRound(roomId);
  lounge.clear(roomId);
  followersGate.clear(roomId);
  stageFollows.clear(roomId);
  viewerAlertSnapshot.delete(roomId);
  _saveShowTranscript(roomId, room);
  captionLog.drop(roomId);
  captionTranslate.drop(roomId);
  _hostCaptionAt.delete(roomId);
  try { broadcastStats.drop(roomId); } catch (bsErr) { logger.warn('[room-drop] broadcast stats failed: ' + bsErr.message); }
  chatBridge.stop(roomId);
  return true;
}

// ─── RTMP event forwarding ─────────────────────────────────────────────────
// Relay trouble is for the crew (host, co-hosts), never viewers
// (docs/DESIGN_SPEC_LIVE.md: crew-only alerts stay with the crew).
function _emitToCrew(roomId, event, payload) {
  io.sockets.sockets.forEach(function(s) {
    if (s.data.roomId === roomId && HOST_ROLES[s.data.role]) s.emit(event, payload);
  });
}

// The Control Room's crew-only alert feed (lib/relayAlerts.js, GET /api/relay-alerts).
var relayAlertLog = require('./lib/relayAlerts').create();
function _crewIds(roomId) {
  var room = rooms.get(roomId);
  if (!room) return [];
  var ids = [room.hostUserId];
  room.guests.forEach(function(g) { if (HOST_ROLES[g.role]) ids.push(g.userId || g.guestId); });
  return ids.filter(Boolean);
}
function _platforms(data) { return Array.isArray(data.platforms) ? data.platforms : []; }

// Single destinations added or stopped while live (lib/liveRelays.js,
// /api/live-destinations). Their trouble joins the same crew-only feed, one
// incident per destination, and the crew's live room hears about changes.
var _relayEventNames = { started: 'fanout-started', restarted: 'fanout-restarted', recovered: 'fanout-recovered', failed: 'fanout-failed', stopped: 'fanout-stopped' };
app.locals.liveRelays = require('./lib/liveRelays').create({
  spawn: require('./lib/childReaper').spawn,
  lookup: require('dns').promises.lookup,
  maxPortrait: parseInt(process.env.MAX_PORTRAIT_RELAYS, 10) || 2,
  onEvent: function(roomId, relayId, event, view) {
    relayAlertLog.record(roomId + '#' + relayId, _relayEventNames[event], { platforms: [view.platform] }, _crewIds(roomId));
    if (rooms.has(roomId)) _emitToCrew(roomId, 'live-destination', { roomId: roomId, event: event, relay: view });
  }
});

rtmp.on('fanout-failed', function(data) {
  var roomId = data.roomId;
  relayAlertLog.record(roomId, 'fanout-failed', { platforms: _platforms(data) }, _crewIds(roomId));
  if (rooms.has(roomId)) _emitToCrew(roomId, 'fanout-failed', { roomId: roomId, platforms: _platforms(data) });
  logger.error('[rtmp] fanout-failed for room ' + roomId);
});

rtmp.on('fanout-restarted', function(data) {
  var roomId = data.roomId;
  relayAlertLog.record(roomId, 'fanout-restarted', { platforms: _platforms(data) }, _crewIds(roomId));
  if (rooms.has(roomId)) _emitToCrew(roomId, 'fanout-restarted', { roomId: roomId, attempt: data.attempt, platforms: _platforms(data) });
});

rtmp.on('fanout-recovered', function(data) {
  var roomId = data.roomId;
  relayAlertLog.record(roomId, 'fanout-recovered', { platforms: _platforms(data) }, _crewIds(roomId));
  if (rooms.has(roomId)) _emitToCrew(roomId, 'fanout-recovered', { roomId: roomId, platforms: _platforms(data) });
});

// GET /api/relay-alerts — the caller's crew-only feed: open trouble grouped
// by platform, then one recovery line per incident. Only rooms the caller
// hosts or co-hosts; platform names only, never keys or URLs.
app.get('/api/relay-alerts', requireAuth, function(req, res) {
  var userId = req.user.userId || req.user.id;
  res.set('Cache-Control', 'no-store');
  if (!userId) return res.status(401).json({ ok: false, error: 'no user id' });
  return res.json(Object.assign({ ok: true }, relayAlertLog.feed(userId, 20)));
});

rtmp.on('fanout-started', function(data) {
  var roomId = data.roomId;
  launchChecklist.note('costream-out');
  relayAlertLog.record(roomId, 'fanout-started', { platforms: require('./lib/relayAlerts').platformsOf(data.destinations) }, _crewIds(roomId));
  if (rooms.has(roomId)) {
    // Send platform names only — never forward keys or URLs to room members
    var safeDests = (data.destinations || []).map(function(d) {
      return { platform: d.platform || 'custom' };
    });
    io.to(roomId).emit('fanout-started', { roomId: roomId, destinations: safeDests });
  }
});

rtmp.on('fanout-stopped', function(data) {
  var roomId = data.roomId;
  relayAlertLog.record(roomId, 'fanout-stopped', {}, _crewIds(roomId));
  if (rooms.has(roomId)) {
    io.to(roomId).emit('fanout-stopped', { roomId: roomId });
  }
});

// ─── Deploy webhook ────────────────────────────────────────────────────────
app.post('/api/webhooks/deploy', function(req, res) {
  var token    = req.headers['x-deploy-token'] || '';
  var expected = process.env.DEPLOY_TOKEN || '';
  var authorized = false;
  if (expected) {
    var _dc = require('crypto');
    var _dh = function(s) { return _dc.createHash('sha256').update(String(s)).digest(); };
    try { authorized = _dc.timingSafeEqual(_dh(token), _dh(expected)); } catch (_) {}
  }
  if (!authorized) {
    logger.warn('[deploy-webhook] unauthorized attempt from ' + req.ip);
    return res.status(401).json({ error: 'unauthorized' });
  }
  // Optional "ref": an earlier commit of main to go back to (rollback).
  // The deploy script refuses anything that isn't on main.
  var ref = req.body && req.body.ref != null ? String(req.body.ref).trim() : '';
  if (ref && !/^[0-9a-f]{7,40}$/i.test(ref)) return res.status(400).json({ error: 'ref must be a commit id' });
  res.json({ ok: true, queued: true, ref: ref || 'main', ts: Date.now() });
  // Defer so the response flushes, then run scripts/deploy-release.sh fully
  // detached (setsid + background, so the pm2 reload it does can't kill it).
  // It installs, builds, reloads, waits for /api/health to report the new
  // commit, and rolls back to the previous version by itself if not.
  setTimeout(function() {
    var path = require('path');
    var root = path.join(__dirname, '..');
    var script = path.join(root, 'scripts', 'deploy-release.sh');
    var logFile = path.join(root, 'logs', 'deploy.log');
    try { require('fs').mkdirSync(path.join(root, 'logs'), { recursive: true }); } catch (_) {}
    var q = function(v) { return "'" + String(v).replace(/'/g, "'\\''") + "'"; };
    var cmd = 'setsid bash ' + q(script) + (ref ? ' ' + q(ref) : '') + ' >> ' + q(logFile) + ' 2>&1 < /dev/null &';
    require('child_process').exec(cmd, { cwd: root, env: Object.assign({}, process.env, { SEEWHY_DIR: root }) }, function(err) {
      if (err) logger.error('[deploy-webhook] could not start the deploy script: ' + err.message);
      else logger.info('[deploy-webhook] deploy started' + (ref ? ' (ref ' + ref.slice(0, 8) + ')' : ''));
    });
  }, 500);
});

// ─── Server startup ────────────────────────────────────────────────────────
var PORT = parseInt(process.env.PORT || '3001', 10);

// Too old a Node runs, but mediasoup and Supabase are unsupported on it.
(function() {
  var _nodeCheck = require('./lib/preflight').checkNode(process.version);
  if (_nodeCheck.status !== 'pass') logger.error('[startup] Node.js ' + _nodeCheck.detail + '. ' + _nodeCheck.fix);
})();

// Validate required environment variables before binding the port.
var REQUIRED_ENVS = ['JWT_SECRET', 'SUPABASE_URL', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'VAULT_SECRET'];
var _missingEnvs = REQUIRED_ENVS.filter(function(k) { return !process.env[k]; });
// SUPABASE_ANON_KEY and SUPABASE_KEY are aliases; accept either
if (!process.env.SUPABASE_ANON_KEY && !process.env.SUPABASE_KEY) {
  _missingEnvs.push('SUPABASE_ANON_KEY (or SUPABASE_KEY)');
}
if (_missingEnvs.length) {
  _missingEnvs.forEach(function(k) { logger.error('Missing required env var: ' + k); });
  process.exit(1);
}

// ─── Global Express error handler ────────────────────────────────────────────
// eslint-disable-next-line no-unused-vars
app.use(function(err, req, res, next) {
  logger.error('[express] ' + req.method + ' ' + req.path +
    ' uid=' + (req.user && req.user.id || 'anon') +
    ' ' + err.message + '\n' + err.stack);
  var code = err.status || err.statusCode || 500;
  if (code >= 500) errorTracker.capture(err, { kind: 'request', where: req.method + ' ' + (req.route && req.route.path ? req.baseUrl + req.route.path : req.path), signedIn: !!req.user });
  if (res.headersSent) return;
  // A server-side failure's message can name internals: say something plain.
  res.status(code).json({ error: code >= 500 ? 'Something went wrong on our side. Try again.' : (err.expose === false ? 'Bad request' : err.message || 'Bad request') });
});

mediasoup.createWorkers()
  .then(function() {
    logger.info('mediasoup workers ready');
    // Clear stale is_live flags left by a previous crash or unclean shutdown,
    // except streams MediaMTX is still receiving from OBS: an encoder keeps
    // publishing through our restart, so those shows are still on.
    return require('./lib/mtxPaths').listPaths({ timeoutMs: 2000 }).then(function(mp) {
      var still = mp.ok ? require('./lib/roomSnapshot').stillPublishing(mp.paths) : [];
      return pgDb.query(
        "UPDATE streams SET is_live = false, ended_at = NOW() WHERE is_live = true AND ended_at IS NULL AND NOT (id::text = ANY($1::text[]))", [still]
      );
    }).then(function(r) {
      if (r.rowCount > 0) logger.info('[startup] cleared ' + r.rowCount + ' stale live stream(s)');
    }).catch(function(e) {
      logger.warn('[startup] is_live reset failed: ' + e.message);
    });
  })
  .then(function() {
    try {
      var _snapIn = roomSnapshot.load(_ROOM_SNAPSHOT_FILE, parseInt(process.env.ROOM_RESTORE_MAX_AGE_MS, 10) || roomSnapshot.DEFAULT_MAX_AGE_MS);
      if (_snapIn) {
        var _restoreGrace = parseInt(process.env.ROOM_RESTORE_GRACE_MS, 10) || 90000;
        var _nRestored = roomSnapshot.restore(_snapIn, Object.assign(_snapshotExtras(), {
          getRoom: getRoom,
          hold: function(roomId, room, userId, info) { reconnectGrace.hold(roomId, room, userId, Object.assign({}, info, { graceMs: _restoreGrace })); },
          onRoom: function(roomId, room, r) {
            if (r.isLive) room.restoredLive = true;
            if (r.followersOnly && room.hostUserId) followersGate.enable(roomId, room.hostUserId, (r.stage || []).map(function(x) { return x.userId; })).catch(function() {});
          },
        }));
        logger.info('[startup] restored ' + _nRestored + ' room(s) after the restart');
      }
    } catch (e) { logger.error('[startup] room restore failed: ' + e.message); }
    server.listen(PORT, '0.0.0.0', function() {
      logger.info('SeeWhy LIVE v33.0 server listening on port ' + PORT);
    });
  })
  .catch(function(err) {
    logger.error('Failed to create mediasoup workers: ' + err.message);
    process.exit(1);
  });

// ─── Graceful shutdown ─────────────────────────────────────────────────────
// What carries over a restart besides the room objects (lib/roomSnapshot.js).
var roomSnapshot = require('./lib/roomSnapshot');
var _ROOM_SNAPSHOT_FILE = process.env.ROOM_SNAPSHOT_FILE || path.join(__dirname, 'data', 'rooms-snapshot.json');
function _snapshotExtras() {
  return {
    maps: {
      private: roomPrivateMap, paywall: roomPaywallMap, subOnly: subOnlyRooms, audioOnly: roomAudioOnly,
      slowMode: slowModeSeconds, pinned: pinnedMessages, goal: streamGoals, chyron: chyrons, overlay: overlays,
      ticker: tickerState, modRules: modRulesState, loves: loveCounts, revenue: sessionRevenue, peak: peakViewers,
    },
    invites: roomInvite,
    followersGate: followersGate,
  };
}

process.on('SIGTERM', function() {
  if (_isShuttingDown) return;
  _isShuttingDown = true;
  logger.info('SIGTERM received, shutting down gracefully...');
  try { chatBridge.stopAll(); } catch (_e) {}

  // Rooms survive the restart (lib/roomSnapshot.js): written before anything
  // is torn down, read once when the server starts again.
  try {
    var _snap = roomSnapshot.capture(rooms, _snapshotExtras());
    if (_snap.rooms.length) { roomSnapshot.write(_ROOM_SNAPSHOT_FILE, _snap); logger.info('[shutdown] saved ' + _snap.rooms.length + ' room(s) for the restart'); }
  } catch (e) { logger.error('[shutdown] room snapshot failed: ' + e.message); }

  // Notify all connected clients so they can display a reconnect banner
  try {
    io.emit('server:restarting', { countdown: 5, reason: 'maintenance' });
  } catch (e) {
    logger.error('[shutdown] broadcast error: ' + e.message);
  }

  // Force exit after 10s if clean shutdown stalls
  var forceExit = setTimeout(function() {
    logger.error('[shutdown] Forced exit after timeout');
    process.exit(1);
  }, 10000);
  if (forceExit.unref) forceExit.unref();

  // Give clients 1s to receive the notification, then close everything
  setTimeout(function() {
    // Kill any FFmpeg processes not tracked under a live room (orphan guard)
    try { rtmp.stopAllFanouts(); } catch (e) { /* ignore */ }
    try { app.locals.liveRelays.stopAll(); } catch (e) { /* ignore */ }

    // Stop all FFmpeg processes per room
    rooms.forEach(function(room, roomId) {
      try {
        rtmp.stopFanout(roomId);
      } catch (err) {
        logger.error('[shutdown] stopFanout error for ' + roomId + ': ' + err.message);
      }
      bridge.stopBridge(roomId).catch(function(err) {
        logger.error('[shutdown] stopBridge error for ' + roomId + ': ' + err.message);
      });
      guestFanout.stopRoom(roomId, 'server restart');
      mediasoup.cleanupRoom(roomId);
    });

    // Close DB
    try {
      db.close();
    } catch (err) {
      logger.error('[shutdown] DB close error: ' + err.message);
    }

    io.close(function() {
      logger.info('Socket.IO server closed');
      server.close(function() {
        logger.info('HTTP server closed');
        process.exit(0);
      });
    });
  }, 1000);
});

process.on('SIGINT', function() {
  process.emit('SIGTERM');
});

process.on('uncaughtException', function(err) {
  logger.error('[uncaughtException] ' + err.message + '\n' + err.stack);
  errorTracker.capture(err, { kind: 'uncaughtException' });
  process.exit(1);
});

process.on('unhandledRejection', function(reason) {
  var msg = reason instanceof Error ? reason.message + '\n' + reason.stack : String(reason);
  logger.error('[unhandledRejection] ' + msg);
  errorTracker.capture(reason instanceof Error ? reason : new Error(String(reason)), { kind: 'unhandledRejection' });
});

module.exports = { app, server, io, rooms };

// ─── ZEGO Token 04 generation ────────────────────────────────────────────────
// Format: "04" + base64( uint32LE(payloadLen) + payloadUTF8 + hmac32bytes )
// ZEGO_SERVER_SECRET env var must be a 32-byte hex string (64 hex chars).
app.post('/api/zego/token', requireAuth, function(req, res) {
  var appId  = parseInt(process.env.ZEGO_APP_ID  || '0');
  var secret = process.env.ZEGO_SERVER_SECRET     || '';
  if (!appId || !secret) {
    return res.status(503).json({ error: 'ZEGO credentials not configured on server' });
  }

  var userId = req.user.id.slice(0, 64);
  var now    = Math.floor(Date.now() / 1000);
  var nonce  = require('crypto').randomInt(0, 0x7fffffff);

  // Token body — matches ZEGO Token04 spec exactly
  var body = JSON.stringify({
    app_id:      appId,
    user_id:     userId,
    nonce:       nonce,
    ctime:       now,
    expire:      now + 3600,
    payload_str: '',
  });

  // serverSecret is hex-encoded — convert to raw bytes before use as HMAC key
  var keyBuf  = Buffer.from(secret, 'hex');
  var hmac    = crypto.createHmac('sha256', keyBuf).update(body).digest();

  // Pack: 4-byte LE payload length + payload UTF-8 bytes + 32-byte HMAC
  var bodyBuf = Buffer.from(body, 'utf8');
  var out     = Buffer.alloc(4 + bodyBuf.length + hmac.length);
  out.writeUInt32LE(bodyBuf.length, 0);
  bodyBuf.copy(out, 4);
  hmac.copy(out, 4 + bodyBuf.length);

  res.json({
    token:  '04' + out.toString('base64'),
    appId:  appId,
    userId: userId,
    expire: now + 3600,
  });
});