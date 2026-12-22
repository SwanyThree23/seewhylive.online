import React, { useState, useEffect } from 'react';
import { creditAffiliate } from './growth/track.js';
import { existingSession, saveSession } from '../session.js';

// Sign-in sheet. Email first, no password: we email a link (one tap) and a
// code (for when the link opens on another device). Password sign-in stays
// for creators who set one. If another tab is already signed in, a
// "Continue as @handle" chip skips all of it.

var MONO = "'DM Mono',monospace";
var INPUT = { width: '100%', boxSizing: 'border-box', background: 'var(--bg)', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 9, padding: '12px 14px', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 18, outline: 'none' };
var LINK = { background: 'none', border: 'none', color: 'var(--muted)', fontFamily: MONO, fontSize: 11, cursor: 'pointer', textDecoration: 'underline', textAlign: 'center', padding: 4 };

function primary(enabled) {
  return { width: '100%', padding: '13px', minHeight: 48, background: enabled ? 'linear-gradient(135deg,#800020,#C01838)' : 'rgba(var(--surf-rgb),.5)', border: '1px solid ' + (enabled ? '#C01838' : 'var(--muted)'), borderRadius: 9, color: enabled ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, letterSpacing: 1.5, cursor: enabled ? 'pointer' : 'default' };
}

function post(path, body) {
  return fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(function(res) { return res.json().catch(function() { return {}; }).then(function(data) { return { ok: res.ok, status: res.status, data: data }; }); });
}

export default function Login(props) {
  var onClose = props.onClose;
  var onSuccess = props.onSuccess;
  var [mode, setMode] = useState('email'); // email | code | password
  var [email, setEmail] = useState(function() { try { return localStorage.getItem('sw_last_email') || ''; } catch (e) { return ''; } });
  var [code, setCode] = useState('');
  var [password, setPassword] = useState('');
  var [error, setError] = useState('');
  var [loading, setLoading] = useState(false);
  var [resendIn, setResendIn] = useState(0);
  var [other, setOther] = useState(function() { return existingSession(); });

  // Another tab signing in while this sheet is open shows the chip at once.
  useEffect(function() {
    var onStorage = function(e) { if (!e || !e.key || e.key === 'sw_token' || e.key === 'sw_username') setOther(existingSession()); };
    window.addEventListener('storage', onStorage);
    return function() { window.removeEventListener('storage', onStorage); };
  }, []);

  useEffect(function() {
    if (resendIn <= 0) return undefined;
    var t = setTimeout(function() { setResendIn(resendIn - 1); }, 1000);
    return function() { clearTimeout(t); };
  }, [resendIn]);

  var done = function(data) {
    saveSession(data);
    creditAffiliate();
    onSuccess(data.role, data.userId, { isNew: !!data.isNew, username: data.username || '' });
  };

  var continueAs = function() {
    if (!other) return;
    onSuccess(other.role, other.userId, { isNew: false, username: other.handle, adopted: true });
  };

  var sendLink = function() {
    if (loading || !email.trim()) return;
    setLoading(true); setError('');
    try { localStorage.setItem('sw_last_email', email.trim()); } catch (e) {}
    post('/api/login/email-start', { email: email.trim() }).then(function(r) {
      setLoading(false);
      if (!r.ok) { setError(r.data.error || 'Could not send the email'); return; }
      setMode('code'); setCode(''); setResendIn(45);
    }).catch(function() { setLoading(false); setError('Network error — check your connection'); });
  };

  var verify = function(c) {
    var v = String(c != null ? c : code).replace(/\D/g, '');
    if (loading || v.length < 6) return;
    setLoading(true); setError('');
    post('/api/login/email-verify', { email: email.trim(), code: v }).then(function(r) {
      setLoading(false);
      if (!r.ok) { setError(r.data.error || 'That code did not work'); return; }
      done(r.data);
    }).catch(function() { setLoading(false); setError('Network error — check your connection'); });
  };

  var passwordLogin = function() {
    if (loading || !email.trim() || !password) return;
    setLoading(true); setError('');
    post('/api/login', { email: email.trim(), password: password }).then(function(r) {
      setLoading(false);
      if (!r.ok) { setError(r.data.error || 'Login failed'); return; }
      done(r.data);
    }).catch(function() { setLoading(false); setError('Network error — check your connection'); });
  };

  var emailOk = /\S+@\S+\.\S+/.test(email.trim());

  return (
    <div role="dialog" aria-modal="true" aria-label="Sign in" data-testid="login-sheet" style={{ position: 'fixed', inset: 0, background: 'rgba(var(--bg-rgb),.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 24 }}>
      <div style={{ width: '100%', maxWidth: 360, background: 'rgba(var(--surf-rgb),.97)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 14, padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 32, color: 'var(--text)', letterSpacing: 1.5 }}>{mode === 'code' ? 'CHECK YOUR EMAIL' : 'SIGN IN'}</div>
          <div style={{ fontFamily: MONO, fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
            {mode === 'code' ? 'Tap the link in the email, or type the code here.' : mode === 'password' ? 'Sign in with your password' : 'No password needed. New here? This makes your account.'}
          </div>
        </div>

        {other && mode !== 'code' && (
          <button data-testid="continue-as" onClick={continueAs}
            style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 48, padding: '8px 12px', background: 'rgba(var(--gold-rgb),.12)', border: '1px solid rgba(var(--gold-rgb),.45)', borderRadius: 999, cursor: 'pointer', color: 'var(--text)', textAlign: 'left' }}>
            <span aria-hidden="true" style={{ width: 30, height: 30, borderRadius: '50%', background: 'linear-gradient(135deg,#800020,#C01838)', color: 'var(--gold)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, flexShrink: 0 }}>{(other.handle || '?').slice(0, 1).toUpperCase()}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontWeight: 700, fontSize: 16 }}>Continue as {other.handle ? '@' + other.handle : 'your account'}</span>
              <span style={{ display: 'block', fontFamily: MONO, fontSize: 10, color: 'var(--muted)' }}>Already signed in on this browser</span>
            </span>
            <span aria-hidden="true" style={{ color: 'var(--gold-ink)', fontSize: 18 }}>→</span>
          </button>
        )}

        {mode !== 'code' && (
          <input type="email" autoComplete="email" inputMode="email" placeholder="Email" aria-label="Email" data-testid="login-email"
            value={email} autoFocus={!other}
            onChange={function(e) { setEmail(e.target.value); if (error) setError(''); }}
            onKeyDown={function(e) { if (e.key === 'Enter') { if (mode === 'password') passwordLogin(); else sendLink(); } }}
            style={INPUT} />
        )}

        {mode === 'password' && (
          <input type="password" autoComplete="current-password" placeholder="Password" aria-label="Password" value={password}
            onChange={function(e) { setPassword(e.target.value); if (error) setError(''); }}
            onKeyDown={function(e) { if (e.key === 'Enter') passwordLogin(); }}
            style={INPUT} />
        )}

        {mode === 'code' && (
          <>
            <div style={{ fontFamily: MONO, fontSize: 11, color: 'var(--muted)', textAlign: 'center' }}>Sent to <b style={{ color: 'var(--text)' }}>{email.trim()}</b></div>
            <input data-testid="login-code" autoFocus inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" aria-label="Sign-in code" maxLength={10}
              value={code}
              onChange={function(e) { var v = e.target.value.replace(/\D/g, ''); setCode(v); if (error) setError(''); if (v.length === 6) verify(v); }}
              onKeyDown={function(e) { if (e.key === 'Enter') verify(); }}
              style={Object.assign({}, INPUT, { textAlign: 'center', letterSpacing: 8, fontFamily: MONO, fontSize: 22 })} />
          </>
        )}

        {error ? <div role="alert" data-testid="login-error" style={{ fontFamily: MONO, fontSize: 11, color: '#C01838', textAlign: 'center' }}>{error}</div> : null}

        {mode === 'email' && (
          <button data-testid="login-send-link" onClick={sendLink} disabled={loading || !emailOk} style={primary(emailOk && !loading)}>
            {loading ? 'SENDING…' : 'EMAIL ME A SIGN-IN LINK'}
          </button>
        )}
        {mode === 'password' && (
          <button onClick={passwordLogin} disabled={loading || !emailOk || !password} style={primary(emailOk && !!password && !loading)}>
            {loading ? 'LOGGING IN…' : 'LOG IN'}
          </button>
        )}
        {mode === 'code' && (
          <button data-testid="login-verify" onClick={function() { verify(); }} disabled={loading || code.length < 6} style={primary(code.length >= 6 && !loading)}>
            {loading ? 'CHECKING…' : 'SIGN IN'}
          </button>
        )}

        <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 6 }}>
          {mode === 'code' && (
            <button style={LINK} disabled={resendIn > 0 || loading} onClick={sendLink}>{resendIn > 0 ? 'Resend in ' + resendIn + 's' : 'Resend email'}</button>
          )}
          {mode === 'code' && <button style={LINK} onClick={function() { setMode('email'); setError(''); }}>Use another email</button>}
          {mode === 'email' && <button style={LINK} data-testid="login-use-password" onClick={function() { setMode('password'); setError(''); }}>Use a password instead</button>}
          {mode === 'password' && <button style={LINK} onClick={function() { setMode('email'); setError(''); }}>Email me a link instead</button>}
          <button style={LINK} onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
