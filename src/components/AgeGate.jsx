import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Radio, ShieldCheck } from 'lucide-react';
import { calcAge, setStoredDob } from '@/lib/ageVerification';
import NativeSelect from '@/components/shared/NativeSelect';

var GOLD    = '#FFB800';
var CRIMSON = '#FF1564';
var BG      = '#03030A';
var FONT    = 'Barlow Condensed, sans-serif';

var MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
var DAYS   = Array.from({ length: 31 }, function(_, i) { return i + 1; });
var YEARS  = Array.from({ length: 100 }, function(_, i) { return new Date().getFullYear() - i; });

var selSty = {
  flex: 1, height: 46, background: 'rgba(255,255,255,0.06)',
  border: '1px solid rgba(255,255,255,0.12)',
  borderRadius: 10, color: '#fff', fontSize: 13,
  outline: 'none', cursor: 'pointer',
  fontFamily: FONT,
  paddingLeft: 10,
  WebkitAppearance: 'none',
};

export default function AgeGate({ minAge, feature, onPass, onDeny, onSkip, overlay }) {
  if (minAge === undefined) minAge = 18;
  if (feature === undefined) feature = 'access this feature';
  if (overlay === undefined) overlay = true;

  var month = useState('');
  var setMonth = month[1]; month = month[0];
  var day = useState('');
  var setDay = day[1]; day = day[0];
  var year = useState('');
  var setYear = year[1]; year = year[0];
  var statusArr = useState('idle');
  var setStatus = statusArr[1];
  var status = statusArr[0];

  var handleConfirm = function() {
    if (!month || !day || !year) return;
    var dob = year + '-' + String(Number(month)).padStart(2, '0') + '-' + String(Number(day)).padStart(2, '0');
    var age = calcAge(dob);
    if (age === null || age < 0) return;

    if (age < 18) {
      setStatus('denied_under18');
      return;
    }
    if (age < minAge) {
      setStatus('denied_under21');
      if (onDeny) onDeny();
      return;
    }
    setStoredDob(dob);
    setStatus('pass');
    if (onPass) onPass(age);
  };

  var ready = month && day && year;

  var inner = (
    <div style={{ minHeight: overlay ? '100vh' : 'auto', background: overlay ? BG : 'transparent', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '32px 24px' }}>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 28 }}>
        <Radio style={{ width: 28, height: 28, color: GOLD }} />
        <span style={{ fontSize: 26, fontWeight: 900, color: GOLD, letterSpacing: '0.04em', fontFamily: FONT }}>SeeWhy LIVE</span>
      </div>

      <div style={{ width: '100%', maxWidth: 380, borderRadius: 20, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,184,0,0.2)', padding: '28px 26px' }}>

        {status === 'denied_under18' && (
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>🚫</div>
            <h2 style={{ fontFamily: FONT, color: '#fff', fontSize: 22, fontWeight: 900, margin: '0 0 10px' }}>Access Restricted</h2>
            <p style={{ fontFamily: FONT, color: 'rgba(255,255,255,0.45)', fontSize: 14, lineHeight: 1.6, margin: '0 0 24px' }}>
              You must be 18 or older to use SeeWhy LIVE.
            </p>
            {onSkip && (
              <button onClick={onSkip}
                style={{ fontFamily: FONT, width: '100%', height: 42, borderRadius: 10, background: 'transparent', border: '1px solid rgba(255,255,255,0.12)', color: 'rgba(255,255,255,0.4)', fontSize: 13, cursor: 'pointer' }}>
                Watch Anonymously (18+ content may be visible)
              </button>
            )}
          </div>
        )}

        {status === 'denied_under21' && (
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>⚠️</div>
            <h2 style={{ fontFamily: FONT, color: GOLD, fontSize: 22, fontWeight: 900, margin: '0 0 10px' }}>21+ Required to {feature === 'host a room' ? 'Host' : feature}</h2>
            <p style={{ fontFamily: FONT, color: 'rgba(255,255,255,0.45)', fontSize: 14, lineHeight: 1.6, margin: '0 0 8px' }}>
              You must be 21 or older to host or co-host on SeeWhy LIVE.
            </p>
            <p style={{ fontFamily: FONT, color: 'rgba(255,255,255,0.3)', fontSize: 13, marginBottom: 24 }}>
              You can still watch streams and join as an audience member (18+).
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {onSkip && (
                <button onClick={onSkip}
                  style={{ fontFamily: FONT, width: '100%', height: 46, borderRadius: 10, background: 'rgba(255,184,0,0.1)', border: '1px solid rgba(255,184,0,0.3)', color: GOLD, fontSize: 13, fontWeight: 900, cursor: 'pointer', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Join as Audience Member
                </button>
              )}
            </div>
          </div>
        )}

        {(status === 'idle' || status === 'pass') && (
          <>
            <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'rgba(255,184,0,0.1)', border: '1px solid rgba(255,184,0,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
              <ShieldCheck style={{ width: 24, height: 24, color: GOLD }} />
            </div>

            <h2 style={{ fontFamily: FONT, color: '#fff', fontSize: 22, fontWeight: 900, textAlign: 'center', margin: '0 0 6px' }}>
              Age Verification Required
            </h2>
            <p style={{ fontFamily: FONT, color: 'rgba(255,255,255,0.4)', fontSize: 13, textAlign: 'center', margin: '0 0 4px', lineHeight: 1.5 }}>
              You must be <strong style={{ color: GOLD }}>{minAge}+</strong> to {feature}.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, margin: '16px 0 22px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 10, padding: '12px 14px' }}>
              {[
                { emoji: '👁', label: 'Anyone',  desc: 'Public viewing (no account)' },
                { emoji: '🎤', label: '18+',     desc: 'Audience, guest speaker, invited participant', highlight: minAge === 18 },
                { emoji: '👑', label: '21+',     desc: 'Host or Co-host a room',                       highlight: minAge === 21 },
              ].map(function(r) {
                return (
                  <div key={r.label} style={{ display: 'flex', alignItems: 'center', gap: 10, opacity: r.highlight ? 1 : 0.5 }}>
                    <span style={{ fontSize: 14 }}>{r.emoji}</span>
                    <span style={{ fontFamily: FONT, color: r.highlight ? GOLD : '#fff', fontSize: 12, fontWeight: 900, width: 36 }}>{r.label}</span>
                    <span style={{ fontFamily: FONT, color: 'rgba(255,255,255,0.5)', fontSize: 11 }}>{r.desc}</span>
                    {r.highlight && <div style={{ marginLeft: 'auto', width: 6, height: 6, borderRadius: '50%', background: GOLD }} />}
                  </div>
                );
              })}
            </div>

            <p style={{ fontFamily: FONT, color: 'rgba(255,255,255,0.3)', fontSize: 12, textAlign: 'center', margin: '0 0 14px' }}>Enter your date of birth to continue</p>

            <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
              <NativeSelect value={month} onChange={function(val) { setMonth(val); }} style={selSty}
                options={[{value: '', label: 'Month'}].concat(MONTHS.map(function(m, i) { return {value: i + 1, label: m}; }))} />
              <NativeSelect value={day} onChange={function(val) { setDay(val); }} style={Object.assign({}, selSty, {flex: '0 0 70px'})}
                options={[{value: '', label: 'Day'}].concat(DAYS.map(function(d) { return {value: d, label: d}; }))} />
              <NativeSelect value={year} onChange={function(val) { setYear(val); }} style={selSty}
                options={[{value: '', label: 'Year'}].concat(YEARS.map(function(y) { return {value: y, label: y}; }))} />
            </div>

            <button onClick={handleConfirm} disabled={!ready}
              style={{ fontFamily: FONT, width: '100%', height: 46, borderRadius: 10, background: ready ? 'linear-gradient(135deg,' + CRIMSON + ',#A0003A)' : 'rgba(255,255,255,0.06)', border: '1px solid ' + (ready ? 'rgba(255,184,0,0.35)' : 'rgba(255,255,255,0.08)'), color: ready ? GOLD : 'rgba(255,255,255,0.25)', fontSize: 14, fontWeight: 900, letterSpacing: '0.06em', textTransform: 'uppercase', cursor: ready ? 'pointer' : 'not-allowed' }}>
              Confirm My Age
            </button>

            {onSkip && (
              <button onClick={onSkip}
                style={{ fontFamily: FONT, width: '100%', marginTop: 10, background: 'none', border: 'none', color: 'rgba(255,255,255,0.3)', fontSize: 12, cursor: 'pointer', textDecoration: 'underline' }}>
                Browse as anonymous viewer instead
              </button>
            )}
          </>
        )}

        <p style={{ fontFamily: FONT, fontSize: 10, color: 'rgba(255,255,255,0.12)', textAlign: 'center', marginTop: 18 }}>
          Your date of birth is stored locally and never shared.
        </p>
      </div>
    </div>
  );

  if (!overlay) return inner;

  return (
    <motion.div
      className="fixed inset-0 z-[100]"
      style={{ background: BG, overflowY: 'auto' }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      {inner}
    </motion.div>
  );
}
