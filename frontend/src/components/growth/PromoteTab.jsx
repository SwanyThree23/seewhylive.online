import React, { useEffect, useState } from 'react';
import { api, money, ui, copy } from './api.js';

var CH_LABEL = { x: 'X', instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook', youtube: 'YouTube', whatsapp: 'WhatsApp', email: 'Email', sms: 'Text message', qr: 'QR / print' };

export default function PromoteTab(props) {
  var addToast = props.addToast, roomId = props.roomId;
  var [pkgs, setPkgs] = useState([]);
  var [mine, setMine] = useState({ boosts: [], creditsLeft: 0 });
  var [code, setCode] = useState('');
  var [busy, setBusy] = useState('');
  var [campaign, setCampaign] = useState('live');
  var [kit, setKit] = useState([]);

  function load() {
    api('/boosts/packages').then(function (r) { setPkgs(r.packages); }).catch(function () {});
    api('/boosts/mine').then(setMine).catch(function () {});
  }
  function loadKit(c) {
    api('/marketing/share-kit?roomId=' + encodeURIComponent(roomId || '') + '&campaign=' + encodeURIComponent(c || 'live'))
      .then(function (r) { setKit(r.links); }).catch(function () {});
  }
  useEffect(function () {
    load(); loadKit('live');
    var q = new URLSearchParams(window.location.search).get('boost');
    if (q === 'success' && addToast) addToast('Boost paid. Your room moves to the top of Discover.', 'success');
  }, []);

  function boost(pkg, useCredit) {
    setBusy(pkg + (useCredit ? '-c' : ''));
    api('/boosts', { method: 'POST', body: { roomId: roomId, package: pkg, useCredit: !!useCredit, promoCode: code.trim() || undefined } })
      .then(function (r) {
        if (r.url) { window.location.href = r.url; return; }
        setBusy(''); load(); addToast && addToast('Boost is live!', 'success');
      })
      .catch(function (e) { setBusy(''); addToast && addToast(e.message, 'error'); });
  }

  var now = Date.now() / 1000;
  var running = mine.boosts.filter(function (b) { return b.status === 'active' && b.endsAt > now; });

  return (
    <div style={ui.page} data-testid="promote-tab">
      <div>
        <h1 style={ui.h1}>Promote your show</h1>
        <p style={ui.sub}>Get in front of more people: boost your room to the top of Discover, and share tagged links so you can see which posts bring viewers in.</p>
      </div>

      <div style={ui.card}>
        <h2 style={ui.h2}>Boost to the top of Discover</h2>
        <p style={ui.note}>Boosted rooms show first in Discover with a "Promoted" label while you are live. Boosts stack: buy another and it starts when the current one ends.</p>
        {running.length > 0 && <div data-testid="boost-running" style={{ margin: '10px 0', padding: 12, borderRadius: 12, background: 'rgba(var(--gold-rgb),.12)', fontWeight: 600 }}>
          🚀 Boost running until {new Date(Math.max.apply(null, running.map(function (b) { return b.endsAt; })) * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
        </div>}
        <div style={Object.assign({}, ui.grid(180), { marginTop: 12 })}>
          {pkgs.map(function (p) {
            return (
              <div key={p.id} data-testid={'boost-' + p.id} style={{ border: '1px solid rgba(var(--ink-rgb),.12)', borderRadius: 14, padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontWeight: 800, fontSize: 16 }}>{p.name}</div>
                <div style={ui.note}>{p.blurb}</div>
                <div style={{ fontSize: 24, fontWeight: 800 }}>{money(p.cents)}</div>
                <button style={ui.btn} disabled={!!busy || !roomId} onClick={function () { boost(p.id, false); }}>{busy === p.id ? 'Opening checkout…' : 'Boost'}</button>
                {mine.creditsLeft > 0 && <button style={ui.ghost} disabled={!!busy} onClick={function () { boost(p.id, true); }}>Use a free credit</button>}
              </div>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12, maxWidth: 360 }}>
          <input style={ui.input} placeholder="Promo code (optional)" value={code} onChange={function (e) { setCode(e.target.value.toUpperCase()); }} />
        </div>
        <p style={ui.note}>{mine.creditsLeft > 0 ? 'You have ' + mine.creditsLeft + ' free boost credit' + (mine.creditsLeft === 1 ? '' : 's') + ' this month from your plan.' : 'Creator, Pro and Studio plans include free boost credits every month.'}</p>
      </div>

      <div style={ui.card}>
        <h2 style={ui.h2}>Share kit</h2>
        <p style={ui.note}>One link per channel, each tagged so you can tell which posts work. Name the campaign after the show or the week.</p>
        <div style={{ display: 'flex', gap: 8, margin: '10px 0', maxWidth: 420 }}>
          <input style={ui.input} value={campaign} onChange={function (e) { setCampaign(e.target.value.replace(/[^\w-]/g, '').slice(0, 40)); }} aria-label="Campaign name" />
          <button style={ui.ghost} onClick={function () { loadKit(campaign); }}>Update links</button>
        </div>
        <div style={ui.grid(260)}>
          {kit.map(function (k) {
            return (
              <div key={k.channel} style={{ display: 'flex', alignItems: 'center', gap: 8, border: '1px solid rgba(var(--ink-rgb),.1)', borderRadius: 12, padding: '8px 10px' }}>
                <span style={{ fontWeight: 700, minWidth: 96 }}>{CH_LABEL[k.channel] || k.channel}</span>
                <span style={{ flex: 1, fontSize: 12, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{k.url}</span>
                <button style={Object.assign({}, ui.ghost, { padding: '6px 10px', minHeight: 36 })} onClick={function () { copy(k.url, addToast); }}>Copy</button>
              </div>
            );
          })}
        </div>
      </div>

      {mine.boosts.length > 0 && (
        <div style={Object.assign({}, ui.card, { overflowX: 'auto' })}>
          <h2 style={ui.h2}>Your boosts</h2>
          <table style={ui.table}>
            <thead><tr>{['Package', 'Status', 'When', 'Shown', 'Opened', 'Paid'].map(function (h) { return <th key={h} style={{ textAlign: 'left', padding: 8 }}>{h}</th>; })}</tr></thead>
            <tbody>
              {mine.boosts.map(function (b) {
                return <tr key={b.id} style={{ borderTop: '1px solid rgba(var(--ink-rgb),.08)' }}>
                  <td style={{ padding: 8, textTransform: 'capitalize' }}>{b.package}</td>
                  <td style={{ padding: 8 }}>{b.status === 'active' && b.endsAt <= now ? 'finished' : b.status}</td>
                  <td style={{ padding: 8 }}>{b.startsAt ? new Date(b.startsAt * 1000).toLocaleString() : '—'}</td>
                  <td style={{ padding: 8 }}>{b.impressions}</td>
                  <td style={{ padding: 8 }}>{b.clicks}</td>
                  <td style={{ padding: 8 }}>{b.source === 'paid' ? money(b.amountCents) : b.source}</td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
