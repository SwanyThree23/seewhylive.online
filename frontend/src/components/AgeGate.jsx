'use strict';
import React, { useState } from 'react';
import SwSelect from './SwSelect.jsx';

var BG    = 'var(--bg)';
var SURF  = 'var(--surf)';
var CARD  = 'var(--card)';
var GOLD  = 'var(--gold)';
var BURG  = '#800020';
var TEXT  = 'var(--text)';
var MUTED = 'var(--muted)';
var BORDER = 'rgba(var(--gold-rgb),.2)';

var MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

function _ageOn(y, m, d) {
  var t = new Date();
  var age = t.getFullYear() - y;
  if (t.getMonth() + 1 < m || (t.getMonth() + 1 === m && t.getDate() < d)) age--;
  return age;
}
function _pad(n) { return (n < 10 ? '0' : '') + n; }

// 18+ to watch, 21+ to host, co-host or go on stage / a panel seat.
// The server checks the same rule on every join and every camera; this screen
// collects the date of birth (once per account; it can't be changed later
// without an ID check) and offers the ID check when the server asks for it.
export default function AgeGate({ role, onConfirm, minAge: minAgeProp, reason, message }) {
  var minAge = minAgeProp || ((role === 'host' || role === 'cohost' || role === 'guest') ? 21 : 18);
  var roleLabel = minAge === 21 ? 'HOST / CO-HOST / ON STAGE' : 'VIEWER';
  var [checked, setChecked] = useState(false);
  var [dobYear, setDobYear] = useState('');
  var [dobMonth, setDobMonth] = useState('');
  var [dobDay, setDobDay] = useState('');
  var [error, setError] = useState(message || '');
  var [busy, setBusy] = useState(false);
  var signedIn = !!localStorage.getItem('sw_token');
  var needsId = reason === 'flagged_minor' || reason === 'id_required' || reason === 'already_on_file';
  var blockedUntil = parseInt(localStorage.getItem('sw_age_block_until') || '0', 10);
  var deviceBlocked = blockedUntil > Date.now() || reason === 'under_18_device' || reason === 'under_18';

  var authHeaders = function() { var t = localStorage.getItem('sw_token') || ''; return Object.assign({ 'Content-Type': 'application/json' }, t ? { Authorization: 'Bearer ' + t } : {}); };

  var startIdCheck = function() {
    setBusy(true); setError('');
    fetch('/api/age/verify-id', { method: 'POST', headers: authHeaders() }).then(function(r) { return r.json().then(function(j) { return { s: r.status, j: j }; }); }).then(function(x) {
      setBusy(false);
      if (x.j && x.j.url) window.location.href = x.j.url;
      else setError((x.j && x.j.error) || 'ID check could not be started');
    }, function() { setBusy(false); setError('Network error'); });
  };

  var handleConfirm = function() {
    if (!checked) { setError('Confirm your date of birth is accurate to continue'); return; }
    var y = parseInt(dobYear, 10), m = parseInt(dobMonth, 10), d = parseInt(dobDay, 10);
    var dt = new Date(y, m - 1, d);
    if (!y || !m || !d || dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) { setError('Enter your full date of birth'); return; }
    var age = _ageOn(y, m, d);
    if (age < 0 || age > 120) { setError('Enter your real date of birth'); return; }
    var iso = y + '-' + _pad(m) + '-' + _pad(d);
    if (age < 18) {
      // Same rule as the server: no second try with another year for a day.
      localStorage.setItem('sw_age_block_until', String(Date.now() + 24 * 60 * 60 * 1000));
      if (signedIn) fetch('/api/age/dob', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ birthDate: iso }) }).catch(function() {});
      setError('SeeWhy LIVE is for people 18 and older.');
      return;
    }
    if (age < minAge) { setError('You must be ' + minAge + ' or older to host, co-host or go on camera. You can still watch.'); localStorage.setItem('sw_dob', iso); return; }
    localStorage.setItem('sw_dob', iso);
    var finish = function() {
      localStorage.setItem('sw_age_ok_' + (minAge === 21 ? 'host' : 'viewer'), '1');
      // Acceptance record: they ticked "I agree to the policies" (server/lib/legalRecord.js).
      if (signedIn) fetch('/api/legal/accept', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ from: 'age_gate' }) }).catch(function() {});
      onConfirm();
    };
    if (!signedIn) { finish(); return; }
    setBusy(true);
    fetch('/api/age/dob', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ birthDate: iso }) }).then(function(r) { return r.json().then(function(j) { return { s: r.status, j: j }; }); }).then(function(x) {
      setBusy(false);
      if (x.s === 200) { finish(); return; }
      if (x.s === 409) { setError('A different date of birth is already on your account. Verify your ID to change it.'); return; }
      setError((x.j && x.j.error) || 'Could not save your date of birth');
    }, function() { setBusy(false); finish(); });
  }

  var thisYear = new Date().getFullYear();
  var years = []; for (var yy = thisYear; yy >= thisYear - 110; yy--) years.push(yy);
  var days = []; for (var dd = 1; dd <= 31; dd++) days.push(dd);
  var sel = { flex: 1, minWidth: 0, background: CARD, border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 8, padding: '10px 8px', color: TEXT, fontFamily: "'Barlow Condensed',sans-serif", fontSize: 15, outline: 'none' };

  return (
    <div style={{ position: 'fixed', inset: 0, background: BG, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 24 }}>
      <style dangerouslySetInnerHTML={{ __html: '@keyframes ageFade{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:translateY(0)}}' }} />
      <div style={{ width: '100%', maxWidth: 380, animation: 'ageFade .4s ease' }}>

        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <div style={{ fontSize: 48, marginBottom: 8 }}>🔞</div>
          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 42, color: TEXT, letterSpacing: 2, lineHeight: 1 }}>SeeWhy LIVE</div>
          <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: MUTED, marginTop: 4, letterSpacing: 1.2 }}>AGE VERIFICATION REQUIRED</div>
        </div>

        {/* Card */}
        <div style={{ background: SURF, border: '1px solid ' + BORDER, borderRadius: 16, padding: 24, display: 'flex', flexDirection: 'column', gap: 18 }}>

          {/* Role badge */}
          <div style={{ background: 'rgba(128,0,32,.18)', border: '1px solid rgba(128,0,32,.4)', borderRadius: 8, padding: '8px 14px', textAlign: 'center' }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: MUTED, letterSpacing: 1.2, marginBottom: 2 }}>JOINING AS</div>
            <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, color: 'var(--gold-ink)', letterSpacing: 1.2 }}>{roleLabel}</div>
          </div>

          {/* Age requirement */}
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 52, color: 'var(--gold-ink)', lineHeight: 1 }}>{minAge}+</div>
            <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 14, color: TEXT, marginTop: 4 }}>
              You must be {minAge} or older to {minAge === 21 ? 'host, co-host or go on camera on' : 'watch'} SeeWhy LIVE
            </div>
          </div>

          {/* Date of birth (required) */}
          {deviceBlocked ? (
            <div data-testid="age-blocked" style={{ textAlign: 'center', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 15, color: '#FF6B81', lineHeight: 1.4 }}>
              SeeWhy LIVE is for people 18 and older.
            </div>
          ) : needsId ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 14, color: TEXT, lineHeight: 1.4, textAlign: 'center' }}>
                {reason === 'flagged_minor' ? 'Your account was flagged for an age check.' : reason === 'id_required' ? 'Going on camera needs a quick ID check.' : 'Your date of birth is already on file.'} Verify with a photo ID and a live selfie (handled by Stripe; SeeWhy only keeps your verified date of birth).
              </div>
              <button data-testid="age-verify-id" onClick={startIdCheck} disabled={busy || !signedIn}
                style={{ width: '100%', padding: 13, background: 'linear-gradient(135deg,var(--gold),#A07830)', border: 'none', borderRadius: 10, color: 'var(--on-gold)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, letterSpacing: 1.2, cursor: 'pointer' }}>
                {busy ? 'STARTING…' : '🪪 VERIFY MY ID'}
              </button>
              {!signedIn && <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: MUTED, textAlign: 'center' }}>Sign in first.</div>}
            </div>
          ) : (
            <div>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: MUTED, letterSpacing: 1, marginBottom: 6 }}>DATE OF BIRTH</div>
              <div style={{ display: 'flex', gap: 6 }}>
                <SwSelect aria-label="Birth month" data-testid="dob-month" value={dobMonth} onChange={function(e) { setDobMonth(e.target.value); setError(''); }} style={Object.assign({}, sel, { flex: 1.6 })}>
                  <option value="">Month</option>
                  {MONTHS.map(function(mn, i) { return <option key={mn} value={i + 1}>{mn}</option>; })}
                </SwSelect>
                <SwSelect aria-label="Birth day" data-testid="dob-day" value={dobDay} onChange={function(e) { setDobDay(e.target.value); setError(''); }} style={sel}>
                  <option value="">Day</option>
                  {days.map(function(n) { return <option key={n} value={n}>{n}</option>; })}
                </SwSelect>
                <SwSelect aria-label="Birth year" data-testid="dob-year" value={dobYear} onChange={function(e) { setDobYear(e.target.value); setError(''); }} style={sel}>
                  <option value="">Year</option>
                  {years.map(function(n) { return <option key={n} value={n}>{n}</option>; })}
                </SwSelect>
              </div>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: MUTED, marginTop: 6, lineHeight: 1.5 }}>
                {signedIn ? 'Saved to your account once. It can only be changed with an ID check.' : 'Checked every time you join.'}
              </div>
            </div>
          )}

          {/* Checkbox */}
          {!deviceBlocked && !needsId && <div
            onClick={function() { setChecked(function(v) { return !v; }); setError(''); }}
            style={{ display: 'flex', alignItems: 'flex-start', gap: 12, cursor: 'pointer', padding: '12px 14px', background: checked ? 'rgba(var(--gold-rgb),.08)' : CARD, border: '1px solid ' + (checked ? 'rgba(var(--gold-rgb),.4)' : 'rgba(var(--gold-rgb),.15)'), borderRadius: 10, transition: 'background .15s' }}>
            <div style={{ width: 20, height: 20, borderRadius: 4, border: '2px solid ' + (checked ? GOLD : MUTED), background: checked ? GOLD : 'transparent', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: 1, transition: 'background .15s' }}>
              {checked && <span style={{ fontSize: 13, color: 'var(--bg)', fontWeight: 900, lineHeight: 1 }}>✓</span>}
            </div>
            <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 14, color: TEXT, lineHeight: 1.4 }}>
              I confirm this is my real date of birth, that I am <strong style={{ color: 'var(--gold-ink)' }}>{minAge} or older</strong>, and I agree to SeeWhy LIVE's <a href="/legal.html#terms" target="_blank" rel="noopener noreferrer" onClick={function(e) { e.stopPropagation(); }} style={{ color: 'var(--gold-ink)' }}>Terms of Service</a> and <a href="/legal.html#guidelines" target="_blank" rel="noopener noreferrer" onClick={function(e) { e.stopPropagation(); }} style={{ color: 'var(--gold-ink)' }}>Community Guidelines</a>.
            </div>
          </div>}

          {/* Error */}
          {error && (
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8.5, color: '#FF6B81', letterSpacing: .5, textAlign: 'center' }}>⚠ {error}</div>
          )}

          {/* Confirm button */}
          {!deviceBlocked && !needsId && <button
            data-testid="age-confirm"
            onClick={handleConfirm}
            disabled={!checked || busy}
            style={{ width: '100%', padding: '14px', background: checked ? 'linear-gradient(135deg,#800020,#C01838)' : 'rgba(var(--surf-rgb),.5)', border: '1px solid ' + (checked ? '#C01838' : 'rgba(var(--gold-rgb),.15)'), borderRadius: 10, color: checked ? '#F3D27A' : MUTED, fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, letterSpacing: 1.5, cursor: checked ? 'pointer' : 'default', transition: 'background .2s' }}>
            {busy ? 'SAVING…' : 'ENTER SEEWHY LIVE'}
          </button>}

          <div style={{ textAlign: 'center', fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: MUTED, lineHeight: 1.6 }}>
            By continuing you certify that your age declaration is accurate.<br />
            Misrepresentation of age is a violation of our Terms of Service.
          </div>
        </div>
      </div>
    </div>
  );
}
