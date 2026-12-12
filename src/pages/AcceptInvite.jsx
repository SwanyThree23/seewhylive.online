import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';

var BG    = '#080B18';
var GOLD  = '#C9A84C';
var CREAM = '#F0E8D4';
var GREEN = '#6DBF7E';
var RED   = '#FF1A3C';
var MUTED = 'rgba(240,232,212,0.45)';
var BDR   = 'rgba(201,168,76,0.18)';
var T     = { fontFamily: 'Barlow Condensed, sans-serif' };

var ROLE_LABELS = { host: 'Host', cohost: 'Co-Host', viewer: 'Viewer' };
var ROLE_DESC   = {
  host:    'You can go live, manage your room, and earn from subscribers.',
  cohost:  'You can join and moderate rooms, but cannot start a stream.',
  viewer:  'You have read-only access to analytics and streams.',
};

function Field({ label, children }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <label style={{ display: 'block', fontSize: 10, fontWeight: 900, letterSpacing: '0.1em', textTransform: 'uppercase', color: GOLD, marginBottom: 6, ...T }}>{label}</label>
      {children}
    </div>
  );
}

function TextInput({ type, value, onChange, placeholder, disabled }) {
  return (
    <input
      type={type || 'text'}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      disabled={disabled}
      style={{ width: '100%', padding: '11px 14px', borderRadius: 10, border: '1px solid ' + BDR, background: disabled ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.05)', color: disabled ? MUTED : CREAM, fontSize: 13, outline: 'none', boxSizing: 'border-box', ...T }}
    />
  );
}

function Spinner() {
  return (
    <div style={{ width: 28, height: 28, border: '3px solid rgba(201,168,76,0.2)', borderTopColor: GOLD, borderRadius: '50%', animation: 'spin 0.8s linear infinite', margin: '0 auto' }}>
      <style>{'@keyframes spin{to{transform:rotate(360deg)}}'}</style>
    </div>
  );
}

export default function AcceptInvite() {
  var [params] = useSearchParams();
  var navigate = useNavigate();
  var token = params.get('token') || '';

  var [invite, setInvite] = useState(null);
  var [loadState, setLoadState] = useState('loading'); // loading | invalid | expired | used | ready
  var [username, setUsername] = useState('');
  var [password, setPassword] = useState('');
  var [confirm, setConfirm] = useState('');
  var [submitState, setSubmitState] = useState('idle'); // idle | submitting | done | error
  var [errorMsg, setErrorMsg] = useState('');

  useEffect(function() {
    if (!token || token.length !== 64) { setLoadState('invalid'); return; }
    fetch(API_BASE + '/agency/invite/validate?token=' + encodeURIComponent(token))
      .then(function(r) { return r.json().then(function(d) { return { ok: r.ok, data: d }; }); })
      .then(function(result) {
        if (!result.ok) {
          if (result.data.error === 'invite expired') setLoadState('expired');
          else if (result.data.error === 'invite already used') setLoadState('used');
          else setLoadState('invalid');
          return;
        }
        setInvite(result.data);
        setLoadState('ready');
      })
      .catch(function() { setLoadState('invalid'); });
  }, [token]);

  // Signed in already? An invite for an email that has an account can only be
  // accepted by that account, signed in (the server checks).
  var session = localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
  var loginHref = '/login?returnTo=' + encodeURIComponent(window.location.pathname + window.location.search);
  var [needSignIn, setNeedSignIn] = useState(false);

  function handleSubmit(asSignedIn) {
    if (asSignedIn !== true) {
      if (!username.trim() || username.trim().length < 3) { setErrorMsg('Username must be at least 3 characters.'); return; }
      if (!password || password.length < 8) { setErrorMsg('Password must be at least 8 characters.'); return; }
      if (password !== confirm) { setErrorMsg('Passwords do not match.'); return; }
    }
    setErrorMsg('');
    setNeedSignIn(false);
    setSubmitState('submitting');

    var headers = { 'Content-Type': 'application/json' };
    if (session) headers.Authorization = 'Bearer ' + session;
    fetch(API_BASE + '/agency/invite/accept', {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(asSignedIn === true ? { token: token } : { token: token, username: username.trim(), password: password }),
    })
      .then(function(r) { return r.json().then(function(d) { return { ok: r.ok, data: d }; }); })
      .then(function(result) {
        if (!result.ok) {
          if (result.data && result.data.signInRequired) setNeedSignIn(true);
          setErrorMsg(result.data.error || 'Something went wrong. Please try again.');
          setSubmitState('error');
          return;
        }
        // Store token and redirect to dashboard
        var d = result.data;
        localStorage.setItem('sw_token', d.token);
        localStorage.setItem('auth_token', d.token);
        setSubmitState('done');
        setTimeout(function() { navigate('/Dashboard'); }, 1500);
      })
      .catch(function() {
        setErrorMsg('Network error. Please try again.');
        setSubmitState('error');
      });
  }

  var theme = (invite && invite.theme_config) || {};
  var accentColor = theme.primary_color || GOLD;
  var tenantName  = (invite && invite.tenant_name) || 'SeeWhy LIVE';

  return (
    <div style={{ minHeight: '100vh', background: BG, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div style={{ width: '100%', maxWidth: 440, borderRadius: 24, border: '1px solid ' + BDR, background: 'rgba(255,255,255,0.025)', overflow: 'hidden' }}>
        {/* Brand strip */}
        <div style={{ padding: '20px 28px', background: 'rgba(255,255,255,0.02)', borderBottom: '1px solid ' + BDR, display: 'flex', alignItems: 'center', gap: 10 }}>
          {theme.logo_url ? (
            <img src={theme.logo_url} alt="" style={{ width: 32, height: 32, borderRadius: 6, objectFit: 'contain' }} />
          ) : (
            <div style={{ width: 32, height: 32, borderRadius: 8, background: accentColor, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}>🎙</div>
          )}
          <span style={{ fontSize: 16, fontWeight: 900, color: CREAM, ...T }}>{tenantName}</span>
        </div>

        <div style={{ padding: 28 }}>
          {/* Loading */}
          {loadState === 'loading' && (
            <div style={{ textAlign: 'center', padding: '32px 0' }}>
              <Spinner />
              <p style={{ margin: '16px 0 0', fontSize: 13, color: MUTED, ...T }}>Checking your invitation…</p>
            </div>
          )}

          {/* Error states */}
          {(loadState === 'invalid' || loadState === 'expired' || loadState === 'used') && (
            <div style={{ textAlign: 'center', padding: '24px 0' }}>
              <div style={{ fontSize: 36, marginBottom: 12 }}>{loadState === 'used' ? '✅' : '⚠️'}</div>
              <h2 style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 900, color: CREAM, ...T }}>
                {loadState === 'used' ? 'Already accepted' : loadState === 'expired' ? 'Invite expired' : 'Invalid invite'}
              </h2>
              <p style={{ margin: '0 0 20px', fontSize: 13, color: MUTED, ...T }}>
                {loadState === 'used' ? 'This invitation has already been used. Try logging in.' :
                 loadState === 'expired' ? 'This invitation link has expired. Ask your team owner to send a new one.' :
                 'This invite link is not valid. Check that you copied the full URL.'}
              </p>
              <a href="/login" style={{ display: 'inline-block', padding: '11px 24px', borderRadius: 10, background: accentColor, color: BG, fontSize: 12, fontWeight: 900, textDecoration: 'none', ...T }}>
                Go to Login
              </a>
            </div>
          )}

          {/* Success */}
          {submitState === 'done' && (
            <div style={{ textAlign: 'center', padding: '32px 0' }}>
              <div style={{ width: 48, height: 48, borderRadius: '50%', background: 'rgba(109,191,126,0.15)', border: '2px solid ' + GREEN, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
                <span style={{ fontSize: 22 }}>✓</span>
              </div>
              <h2 style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 900, color: GREEN, ...T }}>Welcome to the team!</h2>
              <p style={{ margin: 0, fontSize: 13, color: MUTED, ...T }}>Taking you to your dashboard…</p>
            </div>
          )}

          {/* Ready — show the sign-up form */}
          {loadState === 'ready' && submitState !== 'done' && invite && (
            <>
              <h2 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 900, color: CREAM, lineHeight: 1.2, ...T }}>
                You're invited
              </h2>
              <p style={{ margin: '0 0 4px', fontSize: 13, color: MUTED, ...T }}>
                {invite.inviter_name} invited you to join <strong style={{ color: accentColor }}>{tenantName}</strong>
              </p>

              {/* Role badge */}
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '6px 12px', borderRadius: 99, border: '1px solid ' + BDR, background: 'rgba(201,168,76,0.07)', margin: '12px 0 20px' }}>
                <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: '0.1em', textTransform: 'uppercase', color: accentColor, ...T }}>{ROLE_LABELS[invite.role] || invite.role}</span>
                <span style={{ width: 1, height: 12, background: BDR }} />
                <span style={{ fontSize: 11, color: MUTED, ...T }}>{ROLE_DESC[invite.role] || ''}</span>
              </div>

              {session && (
                <button type="button" onClick={function() { handleSubmit(true); }} disabled={submitState === 'submitting'} data-testid="accept-signed-in"
                  style={{ width: '100%', padding: '12px 0', borderRadius: 12, border: '1px solid ' + accentColor, background: 'transparent', color: accentColor, fontSize: 13, fontWeight: 900, letterSpacing: '0.06em', textTransform: 'uppercase', cursor: 'pointer', marginBottom: 18, ...T }}>
                  Join with the account you're signed in to
                </button>
              )}

              <Field label="Email (pre-filled)">
                <TextInput value={invite.email} disabled={true} />
              </Field>

              <Field label="Choose a username">
                <TextInput
                  value={username}
                  onChange={function(e) { setUsername(e.target.value.replace(/[^a-z0-9_]/gi, '').slice(0, 30)); }}
                  placeholder="e.g. djslimm"
                />
              </Field>

              <Field label="Password">
                <TextInput
                  type="password"
                  value={password}
                  onChange={function(e) { setPassword(e.target.value); }}
                  placeholder="At least 8 characters"
                />
              </Field>

              <Field label="Confirm Password">
                <TextInput
                  type="password"
                  value={confirm}
                  onChange={function(e) { setConfirm(e.target.value); }}
                  placeholder="Repeat your password"
                />
              </Field>

              {errorMsg ? (
                <div style={{ padding: '10px 14px', borderRadius: 8, background: 'rgba(255,26,60,0.1)', border: '1px solid rgba(255,26,60,0.3)', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 14 }}>⚠</span>
                  <span style={{ fontSize: 12, color: '#ff6b7a', ...T }}>{errorMsg}{needSignIn && <>{' '}<a href={loginHref} style={{ color: accentColor, fontWeight: 700 }} data-testid="accept-sign-in">Sign in</a></>}</span>
                </div>
              ) : null}

              <button
                onClick={function() { handleSubmit(false); }}
                disabled={submitState === 'submitting'}
                style={{
                  width: '100%',
                  padding: '14px 0',
                  borderRadius: 12,
                  border: 'none',
                  background: submitState === 'submitting' ? 'rgba(255,255,255,0.1)' : accentColor,
                  color: BG,
                  fontSize: 14,
                  fontWeight: 900,
                  letterSpacing: '0.07em',
                  textTransform: 'uppercase',
                  cursor: submitState === 'submitting' ? 'not-allowed' : 'pointer',
                  ...T,
                }}
              >
                {submitState === 'submitting' ? 'Joining…' : 'Join ' + tenantName}
              </button>

              <p style={{ margin: '14px 0 0', fontSize: 11, color: MUTED, textAlign: 'center', ...T }}>
                Already have an account?{' '}
                <a href={loginHref} style={{ color: accentColor }}>Sign in, then come back to this link</a>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
