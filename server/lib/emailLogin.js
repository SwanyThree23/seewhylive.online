'use strict';
// Passwordless sign-in: email link or 6-digit code (Supabase email OTP).
//
//   start(email)              → Supabase emails a sign-in link (and the code,
//                               when the email template includes {{ .Token }}).
//   verifyCode(email, code)   → the code typed in the sheet.
//   session(accessToken)      → the link: Supabase redirects back with an
//                               access token in the URL fragment; the server
//                               checks it with Supabase, never trusts it.
//
// Both end in finish(): find this person's account on this site, or make a
// fan account (placeholder handle, no password: Supabase holds the login),
// then sign our own session token. isNew tells the app to show the welcome
// card (pick a handle, follow the host).
//
// deps: { auth() → supabase-js client, query(sql, params) → pg result,
//         sign(claims) → jwt, redirectTo, pgUp() → bool }

var EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
var CODE_RE = /^\d{6,10}$/;

function cleanEmail(e) { return String(e || '').trim().toLowerCase().slice(0, 254); }

function placeholderHandle(userId) {
  return 'fan_' + String(userId).replace(/[^a-f0-9]/gi, '').slice(0, 10).toLowerCase();
}

function appRole(accountType) {
  var t = String(accountType || 'standard');
  return t === 'standard' ? 'viewer' : t;
}

function create(deps) {
  async function start(email) {
    email = cleanEmail(email);
    if (!EMAIL_RE.test(email)) return { status: 400, error: 'Enter a valid email address' };
    var send = function() { return deps.auth().auth.signInWithOtp({ email: email, options: { shouldCreateUser: true, emailRedirectTo: deps.redirectTo } }); };
    var r;
    try { r = await send(); } catch (e) { r = { error: { message: 'network', status: 0 } }; }
    // Our key refused (old SUPABASE_ANON_KEY): switch to the fallback key and
    // try once more, so the person still gets their email.
    if (r && r.error && (r.error.status === 401 || r.error.status === 403) && deps.keyRefused && deps.keyRefused()) {
      try { r = await send(); } catch (e) { r = { error: { message: 'network', status: 0 } }; }
    }
    if (r && r.error) {
      var msg = String(r.error.message || '');
      // Supabase says the same for new and existing emails; so do we. A
      // rate-limit answer is worth passing on.
      if (/rate|seconds|too many/i.test(msg) || r.error.status === 429) {
        return { status: 429, error: 'Please wait a minute before asking for another link.' };
      }
      // "Signups not allowed" comes only for an email with no account, so
      // reporting it would tell anyone whether an address is registered.
      if (/sign ?ups? not allowed|not allowed for otp/i.test(msg)) return { status: 200, ok: true };
      // Anything else (a refused key, Supabase down, no network) means no
      // email went out for anyone. Say so, and log why, without the address.
      if (deps.log) deps.log.warn('[login/email] Supabase did not send the sign-in email: ' + (r.error.status || '') + ' ' + msg.slice(0, 120));
      return { status: 503, error: 'We couldn\u2019t send the email just now. Try again in a few minutes, or sign in with your password.' };
    }
    return { status: 200, ok: true };
  }

  async function finish(user, tenantId) {
    if (!user || !user.id || !user.email) return { status: 401, error: 'Sign-in link is invalid or has expired' };
    if (!deps.pgUp()) return { status: 503, error: 'Sign-in is temporarily unavailable. Try again shortly.' };
    var email = cleanEmail(user.email);
    var row = (await deps.query('SELECT id, tenant_id, username, account_type, deleted_at FROM users WHERE id = $1', [user.id])).rows[0];
    var isNew = false;
    if (!row) {
      var byEmail = (await deps.query('SELECT id FROM users WHERE lower(email) = $1', [email])).rows[0];
      if (byEmail) return { status: 409, error: 'This email belongs to an account that signs in with a password. Use your password, or reset it.' };
      var ins = await deps.query(
        "INSERT INTO users (id, tenant_id, email, username, display_name, password_hash, account_type) VALUES ($1, $2, $3, $4, $5, '!', 'standard') " +
        'ON CONFLICT (id) DO NOTHING RETURNING id, tenant_id, username, account_type, deleted_at',
        [user.id, tenantId || null, email, placeholderHandle(user.id), '']
      );
      row = ins.rows[0];
      if (!row) row = (await deps.query('SELECT id, tenant_id, username, account_type, deleted_at FROM users WHERE id = $1', [user.id])).rows[0];
      isNew = !!(ins.rows[0]);
    }
    if (!row) return { status: 500, error: 'Sign-in failed' };
    if (row.deleted_at) return { status: 403, error: 'This account has been deleted' };
    if (tenantId && row.tenant_id && row.tenant_id !== tenantId) return { status: 403, error: 'This account is not registered on this site' };
    var role = appRole(row.account_type);
    var handle = row.username || '';
    return {
      status: 200,
      ok: true,
      token: deps.sign({ userId: row.id, role: role, tenantId: tenantId || undefined }),
      role: role,
      userId: row.id,
      username: /^fan_[a-f0-9]{1,10}$/.test(handle) ? '' : handle,
      isNew: isNew || /^fan_[a-f0-9]{1,10}$/.test(handle)
    };
  }

  async function verifyCode(email, code, tenantId) {
    email = cleanEmail(email);
    code = String(code || '').replace(/\s+/g, '');
    if (!EMAIL_RE.test(email) || !CODE_RE.test(code)) return { status: 400, error: 'Enter the code from the email' };
    var r;
    try { r = await deps.auth().auth.verifyOtp({ email: email, token: code, type: 'email' }); } catch (e) { r = null; }
    if (!r || r.error || !r.data || !r.data.user) return { status: 401, error: 'That code is wrong or has expired. Ask for a new one.' };
    return finish(r.data.user, tenantId);
  }

  async function session(accessToken, tenantId) {
    var t = String(accessToken || '');
    if (!/^[A-Za-z0-9._-]{20,4096}$/.test(t)) return { status: 400, error: 'Sign-in link is invalid' };
    var r;
    try { r = await deps.auth().auth.getUser(t); } catch (e) { r = null; }
    if (!r || r.error || !r.data || !r.data.user) return { status: 401, error: 'Sign-in link is invalid or has expired' };
    return finish(r.data.user, tenantId);
  }

  return { start: start, verifyCode: verifyCode, session: session, finish: finish };
}

module.exports = { create: create, placeholderHandle: placeholderHandle, appRole: appRole, cleanEmail: cleanEmail };
