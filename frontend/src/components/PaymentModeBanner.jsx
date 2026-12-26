import React, { useEffect, useState } from 'react';

// Tells creators when payments are not real yet (server: /api/payments/mode).
// test: a clear TEST MODE strip with the test card to try checkout.
// off: payments are not connected. live / unknown: nothing.
var cached = null;
var pending = null;
export function loadPaymentMode() {
  if (cached) return Promise.resolve(cached);
  if (!pending) {
    pending = fetch('/api/payments/mode').then(function(r) { return r.ok ? r.json() : null; })
      .then(function(j) { cached = (j && j.mode) || 'unknown'; return cached; })
      .catch(function() { pending = null; return 'unknown'; });
  }
  return pending;
}

export default function PaymentModeBanner(props) {
  var [mode, setMode] = useState(cached);
  useEffect(function() { var on = true; loadPaymentMode().then(function(m) { if (on) setMode(m); }); return function() { on = false; }; }, []);
  if (mode !== 'test' && mode !== 'off') return null;
  var test = mode === 'test';
  return (
    <div data-testid="payment-mode-banner" data-mode={mode} role="status"
      style={Object.assign({ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 12px', borderRadius: 12, margin: '0 0 12px',
        background: test ? 'rgba(255,170,0,.12)' : 'rgba(var(--ink-rgb),.05)', border: '1px solid ' + (test ? 'rgba(255,170,0,.55)' : 'rgba(var(--ink-rgb),.15)'),
        fontFamily: "Inter,'DM Sans',system-ui,sans-serif" }, props.style || {})}>
      <span aria-hidden="true" style={{ fontSize: 18, lineHeight: '20px' }}>{test ? '🧪' : '💤'}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{test ? 'Test mode: no real money moves' : 'Payments aren’t connected yet'}</div>
        <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.4 }}>
          {test
            ? <>Tips, subscriptions and sales here are practice runs. To try checkout, use card <b style={{ fontFamily: "'DM Mono',monospace", color: 'var(--text)' }}>4242 4242 4242 4242</b>, any future date and any CVC.</>
            : 'Fans can’t pay yet. Totals show what you would earn once payments are on.'}
        </div>
      </div>
    </div>
  );
}
