'use strict';

var Database = require('better-sqlite3');
var logger = require('./lib/logger');
var axios = require('axios');

var DB_PATH = process.env.DB_PATH || '/opt/seewhy/data/seewhy.db';

var db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');

// Same schema as index.js (the authoritative one). routes/agency.js loads this
// module before index.js creates the table, so on a fresh database this
// CREATE runs first and must not lay down the old single-device shape.
// Databases from before the multi-device schema have the old table
// (user_id, subscription_json, updated_at): every statement naming endpoint
// failed and the server could not start. Move it aside once and carry each
// saved subscription into the new shape.
(function migrateLegacyPushTable() {
  var cols = db.prepare('PRAGMA table_info(push_subscriptions)').all().map(function(c) { return c.name; });
  if (!cols.length || cols.indexOf('endpoint') >= 0) return;
  db.transaction(function() {
    db.exec('DROP TABLE IF EXISTS push_subscriptions_legacy');
    db.exec('ALTER TABLE push_subscriptions RENAME TO push_subscriptions_legacy');
    db.exec(
      'CREATE TABLE push_subscriptions (' +
      '  id INTEGER PRIMARY KEY AUTOINCREMENT,' +
      '  endpoint TEXT UNIQUE NOT NULL,' +
      '  username TEXT, p256dh TEXT, auth TEXT, user_id TEXT, device_name TEXT, device_id TEXT,' +
      "  created_at INTEGER DEFAULT (strftime('%s','now'))" +
      ');'
    );
    if (cols.indexOf('subscription_json') >= 0) {
      var ins = db.prepare('INSERT OR IGNORE INTO push_subscriptions (endpoint, user_id, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)');
      db.prepare('SELECT * FROM push_subscriptions_legacy').all().forEach(function(r) {
        var sub = null;
        try { sub = JSON.parse(r.subscription_json); } catch (e) { return; }
        var ep = sub && typeof sub.endpoint === 'string' ? sub.endpoint : '';
        if (!/^https:\/\//.test(ep)) return;
        var keys = sub.keys || {};
        ins.run(ep, r.user_id || null, keys.p256dh || null, keys.auth || null, r.updated_at ? Math.floor(r.updated_at > 1e12 ? r.updated_at / 1000 : r.updated_at) : Math.floor(Date.now() / 1000));
      });
    }
  })();
})();

db.exec(
  'CREATE TABLE IF NOT EXISTS push_subscriptions (' +
  '  id INTEGER PRIMARY KEY AUTOINCREMENT,' +
  '  endpoint TEXT UNIQUE NOT NULL,' +
  '  username TEXT, p256dh TEXT, auth TEXT, user_id TEXT, device_name TEXT, device_id TEXT,' +
  "  created_at INTEGER DEFAULT (strftime('%s','now'))" +
  ');'
);

var _pushSubscriptions = {};

var webPush = null;
try {
  webPush = require('web-push');
} catch (e) {
  logger.warn('[notifications] web-push not installed — push notifications disabled');
}

var RESEND_API_URL = 'https://api.resend.com/emails';
var FROM_ADDRESS = 'SeeWhy LIVE <noreply@seewhylive.online>';

function _sendEmail(toEmail, subject, html, headers) {
  return new Promise(function(resolve, reject) {
    var apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      // Never log the address: it's a fan's personal data.
      logger.warn('[notifications] RESEND_API_KEY not set — skipping an email');
      resolve(null);
      return;
    }
    axios.post(RESEND_API_URL, {
      from: FROM_ADDRESS,
      to: [toEmail],
      subject: subject,
      html: html,
      headers: headers && typeof headers === 'object' ? headers : undefined
    }, {
      headers: {
        'Authorization': 'Bearer ' + apiKey,
        'Content-Type': 'application/json'
      }
    }).then(function(res) {
      resolve(res.data);
    }).catch(function(err) {
      logger.error('[notifications] Email send failed: ' + (err.message || err));
      reject(err);
    });
  });
}

function _formatDollars(amountCents) {
  var dollars = Math.floor(amountCents) / 100;
  var str = dollars.toFixed(2);
  return '$' + str;
}

function _esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function _safeUrl(url) {
  if (typeof url !== 'string') return '#';
  try {
    var parsed = new URL(url);
    if (parsed.protocol !== 'https:') return '#';
    return _esc(url);
  } catch (_) { return '#'; }
}

function sendWelcomeEmail(toEmail, displayName) {
  var safeName = _esc(displayName);
  var subject = 'Welcome to SeeWhy LIVE, ' + safeName + '!';
  var html =
    '<div style="font-family:sans-serif;max-width:600px;margin:0 auto;">' +
    '<h1 style="color:#7c3aed;">Welcome to SeeWhy LIVE!</h1>' +
    '<p>Hey ' + safeName + ',</p>' +
    '<p>We\'re thrilled to have you join the SeeWhy LIVE community. ' +
    'Start exploring live streams, connect with creators, and share your own moments.</p>' +
    '<p>Happy watching (and streaming)!</p>' +
    '<p>— The SeeWhy LIVE Team</p>' +
    '</div>';
  return _sendEmail(toEmail, subject, html);
}

function sendStreamStartEmail(toEmail, viewerName, creatorName, streamTitle, streamUrl) {
  var safeViewer  = _esc(viewerName);
  var safeCreator = _esc(creatorName);
  var safeTitle   = _esc(streamTitle);
  var safeUrl     = _safeUrl(streamUrl);
  var subject = '🔴 ' + safeCreator + ' is LIVE now!';
  var html =
    '<div style="font-family:sans-serif;max-width:600px;margin:0 auto;">' +
    '<h1 style="color:#ef4444;">🔴 ' + safeCreator + ' just went LIVE!</h1>' +
    '<p>Hey ' + safeViewer + ',</p>' +
    '<p><strong>' + safeCreator + '</strong> is streaming now: <em>' + safeTitle + '</em></p>' +
    '<p><a href="' + safeUrl + '" style="background:#7c3aed;color:#fff;padding:12px 24px;text-decoration:none;border-radius:6px;display:inline-block;">Watch Now</a></p>' +
    '<p>— The SeeWhy LIVE Team</p>' +
    '</div>';
  return _sendEmail(toEmail, subject, html);
}

function sendPayoutEmail(toEmail, displayName, amountCents) {
  var safeName  = _esc(displayName);
  var formatted = _formatDollars(amountCents);
  var subject = 'Your payout of ' + formatted + ' has been processed';
  var html =
    '<div style="font-family:sans-serif;max-width:600px;margin:0 auto;">' +
    '<h1 style="color:#059669;">Payout Processed!</h1>' +
    '<p>Hey ' + safeName + ',</p>' +
    '<p>Your payout of <strong>' + _esc(formatted) + '</strong> has been processed and is on its way.</p>' +
    '<p>Thank you for creating amazing content on SeeWhy LIVE!</p>' +
    '<p>— The SeeWhy LIVE Team</p>' +
    '</div>';
  return _sendEmail(toEmail, subject, html);
}

function sendSubscriptionEmail(toEmail, displayName, creatorName, tier, amountCents) {
  var safeName    = _esc(displayName);
  var safeCreator = _esc(creatorName);
  var safeTier    = _esc(tier);
  var formatted   = _formatDollars(amountCents);
  var subject = 'You\'re subscribed to ' + safeCreator + '!';
  var html =
    '<div style="font-family:sans-serif;max-width:600px;margin:0 auto;">' +
    '<h1 style="color:#7c3aed;">Subscription Confirmed!</h1>' +
    '<p>Hey ' + safeName + ',</p>' +
    '<p>You are now subscribed to <strong>' + safeCreator + '</strong> at the ' +
    '<strong>' + safeTier + '</strong> tier for <strong>' + _esc(formatted) + '/month</strong>.</p>' +
    '<p>Enjoy exclusive perks and support your favourite creator!</p>' +
    '<p>— The SeeWhy LIVE Team</p>' +
    '</div>';
  return _sendEmail(toEmail, subject, html);
}

function sendWeeklyDigest(toEmail, displayName, stats) {
  var safeName     = _esc(displayName);
  var subject = 'Your SeeWhy LIVE week in review';
  var earnings = _formatDollars(stats.totalEarningsCents || 0);
  var newFollowers = stats.newFollowers || 0;
  var peakViewers = stats.peakViewers || 0;
  var html =
    '<div style="font-family:sans-serif;max-width:600px;margin:0 auto;">' +
    '<h1 style="color:#7c3aed;">Your Week in Review</h1>' +
    '<p>Hey ' + safeName + ', here\'s how your week looked on SeeWhy LIVE:</p>' +
    '<table style="width:100%;border-collapse:collapse;">' +
    '<tr style="background:#f3f4f6;"><td style="padding:12px;">Total Earnings</td><td style="padding:12px;font-weight:bold;">' + _esc(earnings) + '</td></tr>' +
    '<tr><td style="padding:12px;">New Followers</td><td style="padding:12px;font-weight:bold;">' + parseInt(newFollowers, 10) + '</td></tr>' +
    '<tr style="background:#f3f4f6;"><td style="padding:12px;">Peak Viewers</td><td style="padding:12px;font-weight:bold;">' + parseInt(peakViewers, 10) + '</td></tr>' +
    '</table>' +
    '<p>Keep up the great work — see you next week!</p>' +
    '<p>— The SeeWhy LIVE Team</p>' +
    '</div>';
  return _sendEmail(toEmail, subject, html);
}

function setVAPIDKeys(publicKey, privateKey, subject) {
  if (!webPush) {
    logger.warn('[notifications] web-push not available — cannot set VAPID keys');
    return;
  }
  try {
    webPush.setVapidDetails(subject, publicKey, privateKey);
  } catch (e) {
    logger.error('[notifications] setVapidDetails error: ' + e.message);
  }
}

function sendPushNotification(subscription, title, body, data) {
  return new Promise(function(resolve, reject) {
    if (!webPush) {
      logger.warn('[notifications] web-push not available — push skipped');
      resolve(null);
      return;
    }
    // Defence-in-depth: reject any non-https endpoint before dispatching
    var endpoint = subscription && String(subscription.endpoint || '');
    if (!endpoint || !/^https:\/\//.test(endpoint)) {
      logger.warn('[notifications] Push skipped — invalid endpoint: ' + endpoint);
      resolve(null);
      return;
    }
    var payload = JSON.stringify({ title: title, body: body, data: data || {} });
    try {
      webPush.sendNotification(subscription, payload).then(function(result) {
        resolve(result);
      }).catch(function(err) {
        logger.error('[notifications] Push send error: ' + err.message);
        reject(err);
      });
    } catch (e) {
      logger.error('[notifications] Push exception: ' + e.message);
      reject(e);
    }
  });
}

// LEGACY — single-subscription-per-user. This table was superseded by the
// multi-device push_subscriptions schema defined in server/index.js, which is
// the authoritative schema (keyed on endpoint with separate device_id/device_name
// columns). index.js runs CREATE TABLE IF NOT EXISTS first; the upsert below
// will silently no-op if a row with this user_id already exists in the new table
// (the new table has no UNIQUE(user_id) constraint). New code should use the
// push_subscriptions rows from index.js instead of calling this function.
// @deprecated — use index.js /api/push/subscriptions routes instead.
var stmtUpsertPushSub = db.prepare(
  'INSERT OR IGNORE INTO push_subscriptions (endpoint, user_id, p256dh, auth, created_at)' +
  ' VALUES (?, ?, ?, ?, ?)'
);

function subscribeToNotifications(userId, pushSubscription) {
  _pushSubscriptions[userId] = pushSubscription;
  var now = Math.floor(Date.now() / 1000);
  try {
    var sub = pushSubscription || {};
    var keys = sub.keys || {};
    stmtUpsertPushSub.run(
      String(sub.endpoint || ''),
      String(userId || ''),
      String(keys.p256dh || ''),
      String(keys.auth || ''),
      now
    );
  } catch (e) {
    logger.error('[notifications] DB push subscription save error: ' + e.message);
  }
}

function sendTeamInviteEmail(toEmail, opts) {
  var safeTenant  = _esc(opts.tenantName || 'SeeWhy LIVE');
  var safeInviter = _esc(opts.inviterName || 'Your team owner');
  var safeRole    = _esc(opts.role || 'host');
  var safeUrl     = _safeUrl(opts.inviteUrl);
  var subject     = 'You\'ve been invited to join ' + safeTenant;
  var html =
    '<div style="font-family:sans-serif;max-width:600px;margin:0 auto;background:#0D0D1E;color:#F0E8D4;padding:32px;border-radius:12px;">' +
    '<div style="text-align:center;margin-bottom:28px;">' +
    '<div style="display:inline-block;width:48px;height:48px;border-radius:12px;background:#C9A84C;line-height:48px;font-size:24px;">🎙</div>' +
    '</div>' +
    '<h1 style="color:#C9A84C;margin:0 0 12px;font-size:22px;">' + safeTenant + ' wants you on their team</h1>' +
    '<p style="color:#c0bdb6;line-height:1.6;">' + safeInviter + ' has invited you to join <strong style="color:#F0E8D4;">' + safeTenant + '</strong> as a <strong style="color:#C9A84C;">' + safeRole + '</strong>.</p>' +
    '<p style="color:#c0bdb6;line-height:1.6;">Click the button below to accept — the link expires in 7 days.</p>' +
    '<div style="text-align:center;margin:28px 0;">' +
    '<a href="' + safeUrl + '" style="background:#C9A84C;color:#080B18;padding:14px 32px;text-decoration:none;border-radius:8px;display:inline-block;font-weight:900;letter-spacing:0.06em;font-size:14px;">Accept Invitation</a>' +
    '</div>' +
    '<p style="color:#666;font-size:12px;">Or paste this link into your browser:<br><span style="color:#C9A84C;word-break:break-all;">' + safeUrl + '</span></p>' +
    '<hr style="border:none;border-top:1px solid #222;margin:24px 0;" />' +
    '<p style="color:#555;font-size:11px;">Powered by SeeWhy LIVE · You received this because someone invited you to their team.</p>' +
    '</div>';
  return _sendEmail(toEmail, subject, html);
}

module.exports = {
  // sendEmail(to, subject, html, headers?) → resolves null when no RESEND_API_KEY is set.
  sendEmail: _sendEmail,
  sendWelcomeEmail: sendWelcomeEmail,
  sendStreamStartEmail: sendStreamStartEmail,
  sendPayoutEmail: sendPayoutEmail,
  sendSubscriptionEmail: sendSubscriptionEmail,
  sendWeeklyDigest: sendWeeklyDigest,
  sendTeamInviteEmail: sendTeamInviteEmail,
  setVAPIDKeys: setVAPIDKeys,
  sendPushNotification: sendPushNotification,
  subscribeToNotifications: subscribeToNotifications
};
