'use strict';
// Which key the server uses for Supabase sign-in calls (email link/code,
// sign-up, password reset).
//
// Normally the public anon key (SUPABASE_ANON_KEY). If Supabase refuses it
// (an old or wrong key in server/.env), sign-in emails silently stop. So every
// 10 minutes the anon key is checked against /auth/v1/settings; when it is
// refused and the service key works, sign-in calls use the service key
// instead. That key stays on the server: these calls run here, never in a
// browser. Health reports which: ok | fallback | refused | missing.

var CHECK_MS = 10 * 60 * 1000;
var st = { state: null, at: 0, busy: false };

function anonKey(env) { env = env || process.env; return env.SUPABASE_ANON_KEY || env.SUPABASE_KEY || ''; }
function serviceKey(env) { env = env || process.env; return env.SUPABASE_SERVICE_ROLE_KEY || ''; }

// Settles the state from two answers: is the anon key accepted (true/false/
// null = unknown), is a service key there.
function decide(anonOk, hasAnon, hasService) {
  if (anonOk === true) return 'ok';
  if (!hasAnon) return hasService ? 'fallback' : 'missing';
  if (anonOk === false) return hasService ? 'fallback' : 'refused';
  return null;
}

// The key to use right now.
function key(env) {
  var a = anonKey(env), s = serviceKey(env);
  if ((st.state === 'fallback' || !a) && s) return s;
  return a || s;
}

function markRefused() {
  st.state = decide(false, !!anonKey(), !!serviceKey());
  st.at = Date.now();
}

function check(fetchFn, log) {
  if (st.busy || (st.at && Date.now() - st.at < CHECK_MS)) return Promise.resolve(st.state);
  var base = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  var a = anonKey();
  st.at = Date.now();
  if (!base) { st.state = 'missing'; return Promise.resolve(st.state); }
  if (!a) { st.state = decide(null, false, !!serviceKey()); return Promise.resolve(st.state); }
  st.busy = true;
  var before = st.state;
  return (fetchFn || fetch)(base + '/auth/v1/settings', { headers: { apikey: a }, signal: AbortSignal.timeout(6000) })
    .then(function(r) {
      if (r.ok) st.state = 'ok';
      else if (r.status === 401 || r.status === 403) st.state = decide(false, true, !!serviceKey());
    }, function() { /* network: keep what we had */ })
    .then(function() {
      st.busy = false;
      if (log && st.state !== before && st.state && st.state !== 'ok') {
        log.warn('[auth] Supabase refused SUPABASE_ANON_KEY in server/.env' + (st.state === 'fallback' ? '; sign-in emails use the service key until it is fixed.' : ' and no service key is set: sign-in emails cannot be sent.'));
      }
      return st.state;
    });
}

function state() { return st.state; }
function _reset() { st = { state: null, at: 0, busy: false }; }

module.exports = { key: key, check: check, state: state, markRefused: markRefused, decide: decide, _reset: _reset, CHECK_MS: CHECK_MS };
