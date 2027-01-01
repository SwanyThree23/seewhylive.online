import React, { useEffect, useState } from 'react';
import { consent, setConsent } from './growth/track.js';

// Cookie notice. Essential storage (sign-in, settings) is always on. The only
// optional item is campaign measurement (growth/track.js); nothing is sent for
// it until "Allow". Reopen with window.dispatchEvent(new Event('sw-cookies')).
export default function CookieBanner() {
  var [open, setOpen] = useState(function () { return !consent(); });
  useEffect(function () {
    var on = function () { setOpen(true); };
    window.addEventListener('sw-cookies', on);
    return function () { window.removeEventListener('sw-cookies', on); };
  }, []);
  if (!open) return null;
  var now = consent(); // '' on first visit; 'essential' | 'all' when reopened from Cookie settings
  var choose = function (v) { setConsent(v); setOpen(false); };
  var btn = { minHeight: 44, padding: '0 14px', borderRadius: 10, fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit', flex: '1 1 140px' };
  return (
    <div data-testid="cookie-banner" className="sw-cookie-banner" role="region" aria-label="Cookie notice"
      style={{ position: 'fixed', left: 12, right: 12, bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))', zIndex: 10000, maxWidth: 560, margin: '0 auto',
        background: 'var(--card)', color: 'var(--text)', border: '1px solid rgba(var(--ink-rgb),.15)', borderRadius: 14, padding: 14, boxShadow: '0 10px 30px rgba(0,0,0,.25)' }}>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 4 }}>
        <div style={{ fontWeight: 800, fontSize: 15, flex: 1 }}>🍪 {now ? 'Cookie settings' : 'Cookies'}</div>
        {now && <button type="button" data-testid="cookie-close" aria-label="Close cookie settings" onClick={function () { setOpen(false); }} style={{ background: 'none', border: 'none', fontSize: 18, color: 'var(--muted)', minWidth: 44, minHeight: 36, cursor: 'pointer' }}>✕</button>}
      </div>
      {now && <div data-testid="cookie-current" style={{ fontSize: 13, marginBottom: 4 }}>Your choice now: <strong>{now === 'all' ? 'Allow campaign measurement' : 'Essential only'}</strong></div>}
      <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.45 }}>
        We use only what the site needs to work, like keeping you signed in. With your OK, we also note which campaign or referral link brought you here. No ad trackers. <a href="/legal.html#privacy" target="_blank" rel="noopener">Privacy</a>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        <button type="button" data-testid="cookie-essential" onClick={function () { choose('essential'); }} style={Object.assign({}, btn, { background: 'transparent', color: 'var(--text)', border: '1px solid rgba(var(--ink-rgb),.25)' })}>Only essential</button>
        <button type="button" data-testid="cookie-all" onClick={function () { choose('all'); }} style={Object.assign({}, btn, { background: 'var(--gold)', color: '#1a1206', border: 'none' })}>Allow</button>
      </div>
    </div>
  );
}
