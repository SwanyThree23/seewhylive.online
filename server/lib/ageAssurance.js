'use strict';
// Age assurance. SeeWhy policy:
//   * 18 or older to watch.
//   * 21 or older to go on camera or hold room powers: host, co-host, stage
//     guest, panel seat, WHIP/RTMP ingest.
//
// A date of birth is stored once per account and cannot be changed by the
// user afterwards (no "try another year"). Someone who declares an age under
// 18 is locked out on that account. A host can flag a suspected minor, which
// blocks the account from watching and from going on camera until an ID check
// (Stripe Identity: document + matching selfie) proves 18 / 21+. With
// AGE_VERIFY_BROADCASTERS=id, everyone who goes on camera needs that ID check.
//
// People watching without an account send their date of birth with each join.
// An under-18 declaration from a device (hashed IP + user agent) blocks that
// device from re-declaring for 24 hours.

var crypto = require('crypto');

var VIEW_AGE = 18;
var BROADCAST_AGE = 21;
var DEVICE_LOCK_MS = 24 * 60 * 60 * 1000;

function ensureSchema(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS age_assurance (' +
    '  user_id TEXT PRIMARY KEY,' +
    '  birth_date TEXT NOT NULL,' +            // YYYY-MM-DD
    "  method TEXT NOT NULL DEFAULT 'self'," +  // self | id
    '  verified_at INTEGER,' +                  // set when an ID check confirmed it
    '  flagged_minor INTEGER NOT NULL DEFAULT 0,' +
    '  flag_reason TEXT,' +
    '  flagged_by TEXT,' +
    '  created_at INTEGER NOT NULL,' +
    '  updated_at INTEGER NOT NULL' +
    ')'
  );
}

// 'YYYY-MM-DD' → { y, m, d } when it is a real calendar date, else null.
function parseDate(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '').trim());
  if (!m) return null;
  var y = +m[1], mo = +m[2], d = +m[3];
  var dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return { y: y, m: mo, d: d };
}

// Whole years old on `now` (a birthday counts from that day).
function ageOn(birthDate, now) {
  var b = parseDate(birthDate);
  if (!b) return null;
  var t = new Date(now == null ? Date.now() : now);
  var y = t.getUTCFullYear(), mo = t.getUTCMonth() + 1, d = t.getUTCDate();
  var age = y - b.y;
  if (mo < b.m || (mo === b.m && d < b.d)) age--;
  return age;
}

// A date of birth people could plausibly have: not in the future, not over 120.
function validBirthDate(s, now) {
  var a = ageOn(s, now);
  return a !== null && a >= 0 && a <= 120;
}

function create(opts) {
  opts = opts || {};
  var db = opts.db;
  var now = opts.now || function() { return Date.now(); };
  var requireIdToBroadcast = function() {
    return String(opts.requireId != null ? opts.requireId : process.env.AGE_VERIFY_BROADCASTERS || '').toLowerCase() === 'id';
  };
  var secret = opts.secret || process.env.JWT_SECRET || 'age-device';
  ensureSchema(db);
  var deviceLocks = new Map(); // deviceHash -> until

  function row(userId) {
    if (!userId) return null;
    return db.prepare('SELECT * FROM age_assurance WHERE user_id = ?').get(String(userId)) || null;
  }

  function status(userId) {
    var r = row(userId);
    var requireId = requireIdToBroadcast();
    if (!r) return { onFile: false, age: null, canView: false, canBroadcast: false, verified: false, flaggedMinor: false, requireId: requireId };
    var age = ageOn(r.birth_date, now());
    var verified = !!r.verified_at && r.method === 'id';
    var flagged = !!r.flagged_minor;
    return {
      onFile: true,
      age: age,
      verified: verified,
      flaggedMinor: flagged,
      requireId: requireId,
      canView: !flagged && age >= VIEW_AGE,
      canBroadcast: !flagged && age >= BROADCAST_AGE && (!requireId || verified),
    };
  }

  // The account's date of birth, set once. Under 18 is stored too, so the
  // account stays locked instead of trying again with another year.
  function declare(userId, birthDate) {
    if (!userId) return { ok: false, reason: 'account_required' };
    if (!validBirthDate(birthDate, now())) return { ok: false, reason: 'invalid_date' };
    var existing = row(userId);
    if (existing) {
      if (existing.birth_date === birthDate) return { ok: true, status: status(userId) };
      return { ok: false, reason: 'already_on_file', status: status(userId) };
    }
    var t = Math.floor(now() / 1000);
    db.prepare("INSERT INTO age_assurance (user_id, birth_date, method, created_at, updated_at) VALUES (?, ?, 'self', ?, ?)")
      .run(String(userId), birthDate, t, t);
    var st = status(userId);
    if (!st.canView) return { ok: false, reason: 'under_18', status: st };
    return { ok: true, status: st };
  }

  // An ID check (Stripe Identity) confirmed this date of birth. It replaces a
  // self-declared date and clears a suspected-minor flag if it shows 18+.
  function recordVerified(userId, birthDate) {
    if (!userId || !validBirthDate(birthDate, now())) return { ok: false, reason: 'invalid_date' };
    var t = Math.floor(now() / 1000);
    var adult = ageOn(birthDate, now()) >= VIEW_AGE;
    db.prepare(
      "INSERT INTO age_assurance (user_id, birth_date, method, verified_at, flagged_minor, created_at, updated_at) VALUES (?, ?, 'id', ?, ?, ?, ?) " +
      "ON CONFLICT(user_id) DO UPDATE SET birth_date = excluded.birth_date, method = 'id', verified_at = excluded.verified_at, " +
      'flagged_minor = excluded.flagged_minor, flag_reason = CASE WHEN excluded.flagged_minor = 0 THEN NULL ELSE flag_reason END, updated_at = excluded.updated_at'
    ).run(String(userId), birthDate, t, adult ? 0 : 1, t, t);
    return { ok: true, status: status(userId) };
  }

  // A host, co-host, moderator or enough reports say this person looks under
  // 18: no watching, no camera, until an ID check says otherwise. Someone
  // already ID-verified as an adult is not re-flagged by a report.
  function flagMinor(userId, by, reason) {
    if (!userId) return { ok: false, reason: 'account_required' };
    var r = row(userId);
    if (r && r.method === 'id' && r.verified_at && ageOn(r.birth_date, now()) >= VIEW_AGE) return { ok: false, reason: 'id_verified_adult' };
    var t = Math.floor(now() / 1000);
    if (r) {
      db.prepare('UPDATE age_assurance SET flagged_minor = 1, flag_reason = ?, flagged_by = ?, updated_at = ? WHERE user_id = ?')
        .run(String(reason || '').slice(0, 200), by ? String(by) : null, t, String(userId));
    } else {
      // No date on file yet: hold a placeholder so the flag sticks.
      db.prepare("INSERT INTO age_assurance (user_id, birth_date, method, flagged_minor, flag_reason, flagged_by, created_at, updated_at) VALUES (?, '1900-01-01', 'unknown', 1, ?, ?, ?, ?)")
        .run(String(userId), String(reason || '').slice(0, 200), by ? String(by) : null, t, t);
    }
    return { ok: true };
  }

  function deviceHash(ip, ua) {
    return crypto.createHmac('sha256', secret).update(String(ip || '') + '|' + String(ua || '')).digest('hex').slice(0, 32);
  }

  // Someone watching without an account: check the date sent with the join.
  function checkGuestViewer(birthDate, device) {
    var t = now();
    var until = device && deviceLocks.get(device);
    if (until && until > t) return { ok: false, reason: 'under_18_device' };
    if (until) deviceLocks.delete(device);
    if (!validBirthDate(birthDate, t)) return { ok: false, reason: 'dob_required' };
    if (ageOn(birthDate, t) < VIEW_AGE) {
      if (device) {
        if (deviceLocks.size > 50000) deviceLocks.clear();
        deviceLocks.set(device, t + DEVICE_LOCK_MS);
      }
      return { ok: false, reason: 'under_18' };
    }
    return { ok: true };
  }

  return {
    status: status,
    declare: declare,
    recordVerified: recordVerified,
    flagMinor: flagMinor,
    checkGuestViewer: checkGuestViewer,
    deviceHash: deviceHash,
  };
}

module.exports = {
  VIEW_AGE: VIEW_AGE,
  BROADCAST_AGE: BROADCAST_AGE,
  parseDate: parseDate,
  ageOn: ageOn,
  validBirthDate: validBirthDate,
  ensureSchema: ensureSchema,
  create: create,
};
