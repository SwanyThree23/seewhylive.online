'use strict';
var express     = require('express');
var logger = require('../lib/logger');
var https       = require('https');
var db          = require('../db');
var router      = express.Router();
var requireAuth = require('../middleware/auth');
var requireRole  = requireAuth.requireRole;
var requireOwnerOrSelf = requireAuth.requireOwnerOrSelf;
var { rateLimit } = require('express-rate-limit');

var directPayLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  keyGenerator: function(req) { return (req.user && req.user.id) || req.ip; },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many requests, try again shortly.' },
});

var SB_HOST = (function() {
  try {
    var h = new URL(process.env.SUPABASE_URL || '').hostname;
    if (!h) throw new Error('empty hostname');
    return h;
  } catch (e) {
    logger.error('[directPay] SUPABASE_URL ' + (process.env.SUPABASE_URL ? 'is malformed' : 'is not set') + ' — direct pay will fail');
    return '';
  }
}());

function sbReq(method, path, body, cb) {
  var key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  var payload = body ? JSON.stringify(body) : null;
  var opts = {
    hostname: SB_HOST,
    port:     443,
    path:     path,
    method:   method,
    headers: {
      'apikey':        key,
      'Authorization': 'Bearer ' + key,
      'Content-Type':  'application/json',
      'Prefer':        'return=representation',
    },
  };
  if (payload) opts.headers['Content-Length'] = Buffer.byteLength(payload);
  var req = https.request(opts, function(res) {
    var chunks = [];
    res.on('data', function(c) { chunks.push(c); });
    res.on('end', function() {
      var raw = Buffer.concat(chunks).toString('utf8');
      var json = null;
      try { json = raw ? JSON.parse(raw) : null; } catch (e) {}
      cb(null, res.statusCode, json);
    });
  });
  req.on('error', function(e) { cb(e); });
  if (payload) req.write(payload);
  req.end();
}


async function getSecretFromVault(vaultId) {
  var result = await db.query(
    'SELECT decrypted_secret FROM vault.decrypted_secrets WHERE id = $1',
    [vaultId]
  );
  return result.rows[0] ? result.rows[0].decrypted_secret : null;
}

function extractVaultId(ref) {
  return typeof ref === 'string' && ref.indexOf('vault:') === 0
    ? ref.slice(6)
    : null;
}

function cleanupVaultRefs(vaultRefs) {
  Object.keys(vaultRefs).forEach(function(platform) {
    var vaultId = extractVaultId(vaultRefs[platform]);
    if (vaultId) {
      db.query('SELECT vault.delete_secret($1)', [vaultId]).catch(function(e) {
        logger.error('[directPay] vault cleanup failed for', vaultId, e.message);
      });
    }
  });
}

// Direct (off-platform) payments are retired: every payment on SeeWhy goes
// through Stripe so the 90% creator / 10% platform split always applies.
// Saving new handles is refused; a creator can still read and delete old ones.
router.post('/', requireAuth, directPayLimit, function(req, res) {
  res.status(410).json({ error: 'Direct payments are retired. All payments now go through Stripe (90% to you, 10% platform). Connect Stripe in Settings → Payouts.' });
});

router.delete('/', requireAuth, directPayLimit, function(req, res) {
  var userId = req.user.id;
  var tenantId = req.tenantId;
  var selectPath = '/rest/v1/user_settings?user_id=eq.' + encodeURIComponent(userId) +
    '&tenant_id=eq.' + encodeURIComponent(tenantId) +
    '&setting_key=eq.direct_pay_handles&select=id,setting_value';
  sbReq('GET', selectPath, null, function(err, status, rows) {
    if (err) return res.status(500).json({ error: 'Failed to load direct pay handles' });
    var row = Array.isArray(rows) && rows[0];
    if (!row) return res.json({ ok: true, removed: 0 });
    sbReq('DELETE', '/rest/v1/user_settings?id=eq.' + encodeURIComponent(row.id) + '&user_id=eq.' + encodeURIComponent(userId) + '&tenant_id=eq.' + encodeURIComponent(tenantId), null, function(err2, status2) {
      if (err2 || status2 >= 400) return res.status(500).json({ error: 'Failed to delete direct pay handles' });
      if (row.setting_value && typeof row.setting_value === 'object') cleanupVaultRefs(row.setting_value);
      res.json({ ok: true, removed: 1 });
    });
  });
});

async function loadAndDecryptHandles(userId, tenantId, res) {
  var path = '/rest/v1/user_settings?user_id=eq.' + encodeURIComponent(userId) +
    '&tenant_id=eq.' + encodeURIComponent(tenantId) +
    '&setting_key=eq.direct_pay_handles&select=setting_value';

  sbReq('GET', path, null, async function(err, status, rows) {
    if (err) return res.status(500).json({ error: 'Failed to load direct pay handles' });
    var vaultRefs = (Array.isArray(rows) && rows[0] && rows[0].setting_value) || {};

    try {
      var decrypted = {};
      for (var platform in vaultRefs) {
        var vaultId = extractVaultId(vaultRefs[platform]);
        if (vaultId) decrypted[platform] = await getSecretFromVault(vaultId);
      }
      res.json({ handles: decrypted });
    } catch (e) {
      logger.error('[directPay] vault decrypt error:', e.message);
      res.status(500).json({ error: 'Failed to decrypt direct pay handles' });
    }
  });
}

router.get('/', requireAuth, function(req, res) {
  loadAndDecryptHandles(req.user.id, req.tenantId, res);
});

var UUID_RE_DP = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
router.get('/:userId', requireAuth, requireOwnerOrSelf('userId'), function(req, res) {
  if (!UUID_RE_DP.test(req.params.userId)) return res.status(400).json({ error: 'invalid userId' });
  loadAndDecryptHandles(req.params.userId, req.tenantId, res);
});

module.exports = router;
