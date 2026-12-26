import React, { useEffect, useState } from 'react';

// Your discount codes for replays and songs (server: /api/fan-codes,
// lib/fanCodes.js). Fans enter one on the sale page, or open a link with
// ?code=. You keep 90% of the discounted price, like any sale.

function auth(extra) {
  var t = '';
  try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  return Object.assign(t ? { Authorization: 'Bearer ' + t } : {}, extra || {});
}
function api(url, opts) {
  return fetch(url, Object.assign({ headers: auth({ 'Content-Type': 'application/json' }) }, opts || {}))
    .then(function(r) { return r.json().catch(function() { return {}; }).then(function(j) { if (!r.ok) throw new Error(j.error || 'Something went wrong.'); return j; }); });
}
var STATE = { on: ['Active', '#2E8B57'], off: ['Off', 'var(--muted)'], expired: ['Ended', 'var(--muted)'], 'used-up': ['Used up', 'var(--muted)'] };
var field = { minHeight: 44, boxSizing: 'border-box', borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'var(--bg)', color: 'var(--text)', padding: '0 12px', fontSize: 15, fontFamily: 'inherit' };
var btn = function(primary) {
  return { minHeight: 44, padding: '0 14px', borderRadius: 10, cursor: 'pointer', fontSize: 14, fontWeight: 600,
    background: primary ? 'var(--gold)' : 'transparent', color: primary ? 'var(--on-gold)' : 'var(--text)', border: '1px solid ' + (primary ? 'var(--gold)' : 'rgba(var(--gold-rgb),.3)') };
};

export default function FanCodesCard(props) {
  var addToast = props.addToast || function() {};
  var [codes, setCodes] = useState(null);
  var [code, setCode] = useState('');
  var [pct, setPct] = useState(20);
  var [max, setMax] = useState('');
  var [days, setDays] = useState('');
  var [busy, setBusy] = useState(false);
  var [error, setError] = useState('');
  var load = function() { api('/api/fan-codes').then(function(j) { setCodes(j.codes || []); }).catch(function(e) { setError(e.message); setCodes([]); }); };
  useEffect(load, []);
  var make = function(e) {
    e.preventDefault();
    setBusy(true); setError('');
    api('/api/fan-codes', { method: 'POST', body: JSON.stringify({ code: code, percentOff: pct, maxUses: max || null, days: days || null }) })
      .then(function(j) { setCode(''); setMax(''); setDays(''); addToast('Code ' + j.code.code + ' is ready', 'success'); load(); })
      .catch(function(er) { setError(er.message); })
      .then(function() { setBusy(false); });
  };
  var toggle = function(c) { api('/api/fan-codes/' + c.id, { method: 'PATCH', body: JSON.stringify({ active: !c.active }) }).then(load).catch(function(er) { addToast(er.message, 'error'); }); };
  var remove = function(c) { api('/api/fan-codes/' + c.id, { method: 'DELETE' }).then(load).catch(function(er) { addToast(er.message, 'error'); }); };
  return (
    <div data-testid="fan-codes" style={{ background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 10, margin: '0 0 12px', fontFamily: "Inter,'DM Sans',system-ui,sans-serif" }}>
      <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, letterSpacing: 1.5, color: 'var(--gold-ink)' }}>🏷️ DISCOUNT CODES</div>
      <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.45 }}>
        Give fans a code for your replays and songs, like FRIDAY20 for 20% off. They type it on the sale page, or you share a link ending in <b style={{ color: 'var(--text)' }}>&amp;code=FRIDAY20</b>. You keep 90% of the lower price, like any sale.
      </div>
      <form onSubmit={make} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input data-testid="fan-code-input" aria-label="Code" placeholder="FRIDAY20" value={code} maxLength={20} autoCapitalize="characters" spellCheck={false}
            onChange={function(e) { setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')); }} style={Object.assign({}, field, { flex: '1 1 140px', minWidth: 0, textTransform: 'uppercase' })} />
          <select data-testid="fan-code-pct" aria-label="Discount" value={pct} onChange={function(e) { setPct(parseInt(e.target.value, 10)); }} style={Object.assign({}, field, { flex: '0 0 auto' })}>
            {[10, 15, 20, 25, 30, 40, 50].map(function(n) { return <option key={n} value={n}>{n}% off</option>; })}
          </select>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select aria-label="How many uses" value={max} onChange={function(e) { setMax(e.target.value); }} style={Object.assign({}, field, { flex: '1 1 130px' })}>
            <option value="">Any number of uses</option>{[10, 25, 50, 100, 500].map(function(n) { return <option key={n} value={n}>First {n} buyers</option>; })}
          </select>
          <select aria-label="How long" value={days} onChange={function(e) { setDays(e.target.value); }} style={Object.assign({}, field, { flex: '1 1 130px' })}>
            <option value="">No end date</option>{[1, 3, 7, 14, 30].map(function(n) { return <option key={n} value={n}>For {n} day{n > 1 ? 's' : ''}</option>; })}
          </select>
        </div>
        {error && <div role="alert" style={{ fontSize: 13, color: '#C0392B' }}>{error}</div>}
        <button data-testid="fan-code-make" type="submit" disabled={busy || code.length < 3} style={btn(true)}>{busy ? 'Making…' : 'Make code'}</button>
      </form>
      {codes && codes.length === 0 && <div style={{ fontSize: 13, color: 'var(--muted)' }}>No codes yet.</div>}
      {(codes || []).map(function(c) {
        var st = STATE[c.state] || STATE.off;
        return (
          <div key={c.id} data-testid="fan-code-row" style={{ display: 'flex', alignItems: 'center', gap: 8, borderTop: '1px solid rgba(var(--gold-rgb),.15)', paddingTop: 8, flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 160px', minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)', fontFamily: "'DM Mono',monospace" }}>{c.code} <span style={{ fontFamily: 'inherit', fontWeight: 400 }}>· {c.percentOff}% off</span></div>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                <span style={{ color: st[1] }}>{st[0]}</span> · used {c.uses}{c.maxUses ? ' of ' + c.maxUses : ''}{c.expiresAt ? ' · ends ' + new Date(c.expiresAt).toLocaleDateString() : ''}
              </div>
            </div>
            <button style={btn(false)} onClick={function() { toggle(c); }} aria-label={(c.active ? 'Switch off ' : 'Switch on ') + c.code}>{c.active ? 'Switch off' : 'Switch on'}</button>
            <button style={btn(false)} onClick={function() { remove(c); }} aria-label={'Delete ' + c.code}>Delete</button>
          </div>
        );
      })}
    </div>
  );
}
