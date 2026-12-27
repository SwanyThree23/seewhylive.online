import React, { useEffect, useState } from 'react';

// Gift cards for your shop (server: /api/gift-cards/mine, lib/giftCards.js).
// Fans buy one on your song or replay pages and send the link to a friend.
// You're paid 90% when the card is bought; it never expires and works only
// in your shop.

function auth(extra) {
  var t = '';
  try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  return Object.assign(t ? { Authorization: 'Bearer ' + t } : {}, extra || {});
}
function api(url, opts) {
  return fetch(url, Object.assign({ headers: auth({ 'Content-Type': 'application/json' }) }, opts || {}))
    .then(function(r) { return r.json().catch(function() { return {}; }).then(function(j) { if (!r.ok) throw new Error(j.error || 'Something went wrong.'); return j; }); });
}
function dollars(c) { return '$' + (c / 100).toFixed(c % 100 ? 2 : 0); }

export default function GiftCardsCard(props) {
  var addToast = props.addToast || function() {};
  var [info, setInfo] = useState(null);
  var [error, setError] = useState('');
  var load = function() { api('/api/gift-cards/mine').then(setInfo).catch(function(e) { setError(e.message); }); };
  useEffect(load, []);
  var toggle = function() {
    api('/api/gift-cards/mine', { method: 'PATCH', body: JSON.stringify({ enabled: !info.enabled }) })
      .then(function(j) { addToast(j.enabled ? 'Gift cards are on' : 'Gift cards are off. Cards already sold still work.', 'success'); load(); })
      .catch(function(e) { addToast(e.message, 'error'); });
  };
  var stat = function(label, value, testid) {
    return (
      <div data-testid={testid} style={{ flex: '1 1 90px', background: 'var(--bg)', borderRadius: 10, padding: '8px 10px' }}>
        <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)' }}>{value}</div>
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>{label}</div>
      </div>
    );
  };
  return (
    <div data-testid="gift-cards" style={{ background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 10, margin: '0 0 12px', fontFamily: 'inherit' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ flex: 1, fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, letterSpacing: 1.5, color: 'var(--gold-ink)' }}>🎁 GIFT CARDS</div>
        {info && (
          <button type="button" role="switch" aria-checked={info.enabled} aria-label="Sell gift cards" data-testid="gift-cards-toggle" onClick={toggle}
            style={{ minHeight: 36, padding: '0 12px', borderRadius: 18, cursor: 'pointer', fontSize: 13, fontWeight: 700, border: '1px solid ' + (info.enabled ? 'var(--gold)' : 'rgba(var(--gold-rgb),.3)'),
              background: info.enabled ? 'var(--gold)' : 'transparent', color: info.enabled ? 'var(--on-gold)' : 'var(--text)' }}>
            {info.enabled ? 'On' : 'Off'}
          </button>
        )}
      </div>
      <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.45 }}>
        Fans can buy a gift card ({info ? info.amounts.map(dollars).join(', ') : '$5 to $50'}) on your song and replay pages and send it to a friend.
        You get 90% as soon as it’s bought. Cards never expire and only work in your shop.
      </div>
      {error && <div role="alert" style={{ fontSize: 13, color: '#C0392B' }}>{error}</div>}
      {info && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {stat('cards sold', String(info.sold), 'gift-cards-sold')}
          {stat('sold in total', dollars(info.soldCents), 'gift-cards-total')}
          {stat('still to spend', dollars(info.leftCents), 'gift-cards-left')}
        </div>
      )}
      {info && info.cards.length > 0 && (
        <details>
          <summary style={{ cursor: 'pointer', fontSize: 13, minHeight: 32, display: 'flex', alignItems: 'center' }}>Recent cards</summary>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
            {info.cards.map(function(c) {
              return (
                <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--text)' }}>
                  <span>{dollars(c.cents)} card · {new Date(c.createdAt).toLocaleDateString()}</span>
                  <span style={{ color: 'var(--muted)' }}>{c.balanceCents ? dollars(c.balanceCents) + ' left' : 'Spent'}</span>
                </div>
              );
            })}
          </div>
        </details>
      )}
    </div>
  );
}
