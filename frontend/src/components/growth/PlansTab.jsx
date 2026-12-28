import React, { useEffect, useState } from 'react';
import PaymentModeBanner from '../PaymentModeBanner.jsx';
import { api, money, ui } from './api.js';

var FEATURE_ROWS = [
  ['Keep 90% of every tip, gift, sub and PPV sale', function () { return true; }],
  ['Guests on stage', function (p) { return p.limits.stageGuests; }],
  ['Panel seats', function (p) { return p.limits.panels; }],
  ['Multistream destinations', function (p) { return p.limits.destinations; }],
  ['Boost credits every month', function (p) { return p.limits.boostCredits || '—'; }],
  ['Replay storage (hours)', function (p) { return p.limits.vodHours; }],
  ['Team seats (co-hosts, mods)', function (p) { return p.limits.teamSeats; }],
  ['Full analytics', function (p) { return p.features.analytics === 'full'; }],
  ['Custom branding', function (p) { return p.features.customBranding; }],
  ['Ad-free rooms', function (p) { return p.features.adFree; }],
  ['Per-guest ISO recording', function (p) { return p.features.isoRecording; }],
  ['Remix Studio AI: podcasts, songs, dramas, comic storyboards', function (p) { return !!p.features.aiRemix; }],
  ['Comics drawn as pictures (a day)', function (p) { return p.limits.comicsPerDay || '—'; }],
  ['AI co-host in your live chat', function (p) { return !!p.features.aiCohost; }],
  ['🤖 Autopilot: AI runs routine jobs in your rooms', function (p) { return !!p.features.aiAutopilot; }],
  ['API and MCP access', function (p) { return p.features.apiAccess; }],
  ['White-label embeds', function (p) { return !!p.features.whiteLabel; }],
  ['Priority support', function (p) { return p.features.prioritySupport; }],
];

function cell(v) { return v === true ? '✓' : v === false ? '—' : v; }

export default function PlansTab(props) {
  var addToast = props.addToast;
  var [cat, setCat] = useState(null);
  var [me, setMe] = useState(null);
  var [yearly, setYearly] = useState(false);
  var [code, setCode] = useState('');
  var [promo, setPromo] = useState(null);
  var [busy, setBusy] = useState('');

  useEffect(function () {
    api('/billing/plans').then(setCat).catch(function () {});
    api('/billing/me').then(setMe).catch(function () {});
    var q = new URLSearchParams(window.location.search).get('plan');
    if (q === 'success' && addToast) addToast('Welcome aboard! Your plan is being activated.', 'success');
  }, []);

  function checkPromo() {
    if (!code.trim()) return;
    api('/promo/check', { method: 'POST', body: { code: code.trim(), what: 'plans' } })
      .then(function (r) { setPromo(r.promo); addToast && addToast('Code applied', 'success'); })
      .catch(function (e) { setPromo(null); addToast && addToast(e.message, 'error'); });
  }
  function choose(plan) {
    setBusy(plan);
    api('/billing/checkout', { method: 'POST', body: { plan: plan, interval: yearly ? 'year' : 'month', promoCode: promo ? promo.code : undefined } })
      .then(function (r) { window.location.href = r.url; })
      .catch(function (e) { setBusy(''); addToast && addToast(e.status === 401 ? 'Sign in to choose a plan' : e.message, 'error'); });
  }
  function portal() {
    setBusy('portal');
    api('/billing/portal', { method: 'POST' }).then(function (r) { window.location.href = r.url; })
      .catch(function (e) { setBusy(''); addToast && addToast(e.message, 'error'); });
  }

  if (!cat) return <div style={ui.page}><div style={ui.sub}>Loading plans…</div></div>;
  var current = me ? me.plan : 'free';
  var trial = me ? me.trialAvailable : true;

  return (
    <div style={ui.page} data-testid="plans-tab">
      <div>
        <h1 style={ui.h1}>Plans &amp; billing</h1>
        <p style={ui.sub}>Every plan keeps <b>90%</b> of what your fans spend. Plans add capacity and pro tools, never a bigger cut.</p>
      </div>
      <PaymentModeBanner style={{ margin: 0 }} />

      {me && (
        <div style={Object.assign({}, ui.card, { display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', justifyContent: 'space-between' })} data-testid="current-plan">
          <div>
            <div style={ui.label}>YOUR PLAN</div>
            <div style={{ fontSize: 20, fontWeight: 800 }}>{me.name}{me.status === 'trialing' ? ' · free trial' : ''}{me.status === 'past_due' ? ' · payment due' : ''}</div>
            {me.periodEnd && <div style={ui.note}>{me.cancelAtPeriodEnd ? 'Ends' : 'Renews'} {new Date(me.periodEnd * 1000).toLocaleDateString()}</div>}
            {me.limits.boostCredits > 0 && <div style={ui.note}>{me.boostCreditsLeft} boost credit{me.boostCreditsLeft === 1 ? '' : 's'} left this month</div>}
          </div>
          {current !== 'free' && <button style={ui.ghost} onClick={portal} disabled={busy === 'portal'}>{busy === 'portal' ? 'Opening…' : 'Manage billing'}</button>}
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
        <div role="radiogroup" aria-label="Billing period" style={{ display: 'flex', gap: 6 }}>
          <button role="radio" aria-checked={!yearly} style={ui.pill(!yearly)} onClick={function () { setYearly(false); }}>Monthly</button>
          <button role="radio" aria-checked={yearly} data-testid="yearly" style={ui.pill(yearly)} onClick={function () { setYearly(true); }}>Yearly · 2 months free</button>
        </div>
        <div style={{ display: 'flex', gap: 6, flex: '1 1 260px', maxWidth: 360 }}>
          <input style={ui.input} placeholder="Promo code" value={code} onChange={function (e) { setCode(e.target.value.toUpperCase()); setPromo(null); }} data-testid="promo-input" />
          <button style={ui.ghost} onClick={checkPromo}>Apply</button>
        </div>
      </div>
      {promo && <div style={Object.assign({}, ui.note, { color: 'var(--gold-ink)', fontWeight: 600 })}>
        {promo.code}: {promo.kind === 'percent' ? promo.value + '% off your first payment' : promo.kind === 'amount' ? money(promo.value) + ' off your first payment' : promo.value + '-day free trial'}
      </div>}

      <div style={ui.grid(220)}>
        {cat.plans.map(function (p) {
          var price = yearly ? p.yearlyCents : p.monthlyCents;
          var isCur = p.id === current;
          return (
            <div key={p.id} data-testid={'plan-' + p.id} style={Object.assign({}, ui.card, { display: 'flex', flexDirection: 'column', gap: 10, position: 'relative',
              border: p.popular ? '2px solid var(--gold)' : ui.card.border })}>
              {p.popular && <div style={{ position: 'absolute', top: -11, left: 16, background: 'var(--gold)', color: 'var(--on-gold)', fontSize: 11, fontWeight: 800, borderRadius: 999, padding: '3px 10px' }}>MOST POPULAR</div>}
              <div style={{ fontSize: 18, fontWeight: 800 }}>{p.name}</div>
              <div style={ui.note}>{p.tagline}</div>
              <div><span style={{ fontSize: 32, fontWeight: 800 }}>{price ? money(price) : '$0'}</span><span style={ui.note}>{price ? (yearly ? ' / year' : ' / month') : ' forever'}</span></div>
              {price > 0 && yearly && <div style={ui.note}>{money(Math.round(price / 12))} a month, billed yearly</div>}
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, flex: 1 }}>
                <li>✓ Keep 90% of fan payments</li>
                <li>✓ {p.limits.stageGuests} guests on stage · {p.limits.panels} panel seats</li>
                <li>{p.features.multistream ? '✓' : '—'} Multistream to {p.limits.destinations} destination{p.limits.destinations === 1 ? '' : 's'}</li>
                {p.limits.boostCredits > 0 && <li>✓ {p.limits.boostCredits} Discover boost{p.limits.boostCredits === 1 ? '' : 's'} a month</li>}
                {p.features.adFree && <li>✓ Ad-free rooms</li>}
                {p.features.apiAccess && <li>✓ API and MCP access</li>}
                {p.features.whiteLabel && <li>✓ White-label embeds and priority support</li>}
              </ul>
              {p.id === 'free'
                ? <button style={ui.ghost} disabled>{isCur ? 'Your plan' : 'Included'}</button>
                : <button style={isCur ? ui.ghost : ui.btn} disabled={isCur || !!busy} onClick={function () { choose(p.id); }} data-testid={'choose-' + p.id}>
                    {isCur ? 'Your plan' : busy === p.id ? 'Opening checkout…' : trial ? 'Start 14-day free trial' : 'Choose ' + p.name}
                  </button>}
            </div>
          );
        })}
      </div>

      <div style={Object.assign({}, ui.card, { overflowX: 'auto' })}>
        <h2 style={ui.h2}>Compare plans</h2>
        <table style={ui.table}>
          <thead><tr><th style={{ textAlign: 'left', padding: 8 }}></th>{cat.plans.map(function (p) { return <th key={p.id} style={{ padding: 8 }}>{p.name}</th>; })}</tr></thead>
          <tbody>
            {FEATURE_ROWS.map(function (row) {
              return <tr key={row[0]} style={{ borderTop: '1px solid rgba(var(--ink-rgb),.08)' }}>
                <td style={{ padding: 8 }}>{row[0]}</td>
                {cat.plans.map(function (p) { return <td key={p.id} style={{ padding: 8, textAlign: 'center' }}>{cell(row[1](p))}</td>; })}
              </tr>;
            })}
          </tbody>
        </table>
        <p style={ui.note}>Cancel any time from Manage billing. Taxes may apply. Payments are processed by Stripe.</p>
      </div>
    </div>
  );
}
