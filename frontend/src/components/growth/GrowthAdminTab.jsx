import React, { useEffect, useState } from 'react';
import { api, money, ui } from './api.js';
import SwSelect from '../SwSelect.jsx';

var SECTIONS = [['revenue', 'Revenue'], ['promos', 'Promo codes'], ['ads', 'Ads'], ['campaigns', 'Campaigns'], ['payouts', 'Affiliate payouts'], ['limits', 'Plan limits preview']];
// What each cap means, for the preview table.
var LIMIT_LABEL = { stageGuests: 'Guests on stage', destinations: 'Multistream destinations', analyticsDays: 'Analytics history (days)' };
function day(ts) { return ts ? new Date(ts * 1000).toLocaleDateString() : '—'; }
function toTs(v) { return v ? Math.floor(new Date(v).getTime() / 1000) : undefined; }

export default function GrowthAdminTab(props) {
  var addToast = props.addToast;
  var [sec, setSec] = useState('revenue');
  var [rev, setRev] = useState(null);
  var [promos, setPromos] = useState([]);
  var [ads, setAds] = useState([]);
  var [camps, setCamps] = useState([]);
  var [pay, setPay] = useState([]);
  var [preview, setPreview] = useState(null);
  var [pf, setPf] = useState({ code: '', kind: 'percent', value: 20, appliesTo: 'all', maxRedemptions: '', expiresAt: '' });
  var [af, setAf] = useState({ placement: 'discover', advertiser: '', title: '', body: '', linkUrl: '', imageUrl: '', cta: 'Learn more', startsAt: '', endsAt: '', weight: 1 });

  function err(e) { addToast && addToast(e.message, 'error'); }
  function load() {
    api('/admin/revenue').then(setRev).catch(err);
    api('/admin/promos').then(function (r) { setPromos(r.promos); }).catch(function () {});
    api('/admin/ads').then(function (r) { setAds(r.ads); }).catch(function () {});
    api('/admin/campaigns?days=30').then(function (r) { setCamps(r.rows); }).catch(function () {});
    api('/admin/affiliates/payable').then(function (r) { setPay(r.payable); }).catch(function () {});
    api('/admin/plan-preview?days=30').then(setPreview).catch(function () {});
  }
  useEffect(load, []);

  function createPromo(e) {
    e.preventDefault();
    api('/admin/promos', { method: 'POST', body: { code: pf.code, kind: pf.kind, value: Number(pf.value), appliesTo: pf.appliesTo,
      maxRedemptions: Number(pf.maxRedemptions) || 0, expiresAt: toTs(pf.expiresAt) } })
      .then(function () { addToast && addToast('Code created', 'success'); setPf(Object.assign({}, pf, { code: '' })); load(); }).catch(err);
  }
  function createAd(e) {
    e.preventDefault();
    api('/admin/ads', { method: 'POST', body: Object.assign({}, af, { startsAt: toTs(af.startsAt), endsAt: toTs(af.endsAt), weight: Number(af.weight) }) })
      .then(function () { addToast && addToast('Ad scheduled', 'success'); load(); }).catch(err);
  }
  function payout(ownerId, method) {
    var ref = method === 'manual' ? window.prompt('Reference for this manual payment (check no., transfer id)') : null;
    if (method === 'manual' && ref === null) return;
    api('/admin/affiliates/' + encodeURIComponent(ownerId) + '/payout', { method: 'POST', body: { method: method, ref: ref } })
      .then(function (r) { addToast && addToast('Paid ' + money(r.payout.cents), 'success'); load(); }).catch(err);
  }
  function field(label, el) { return <label style={{ display: 'block' }}><span style={ui.label}>{label}</span>{el}</label>; }
  function set(f, setter, k) { return function (e) { var o = {}; o[k] = e.target.value; setter(Object.assign({}, f, o)); }; }
  function row(cells, key) { return <tr key={key} style={{ borderTop: '1px solid rgba(var(--ink-rgb),.08)' }}>{cells.map(function (c, i) { return <td key={i} style={{ padding: 8 }}>{c}</td>; })}</tr>; }
  function head(cols) { return <thead><tr>{cols.map(function (c) { return <th key={c} style={{ textAlign: 'left', padding: 8 }}>{c}</th>; })}</tr></thead>; }

  return (
    <div style={ui.page} data-testid="growth-admin">
      <div><h1 style={ui.h1}>Growth &amp; revenue</h1><p style={ui.sub}>Plans, promotions, ads, campaigns and affiliate payouts for the whole platform.</p></div>
      <div className="sw-scroll-x" style={{ display: 'flex', gap: 6, overflowX: 'auto' }}>
        {SECTIONS.map(function (s) { return <button key={s[0]} style={ui.pill(sec === s[0])} onClick={function () { setSec(s[0]); }}>{s[1]}</button>; })}
      </div>

      {sec === 'revenue' && rev && (
        <div style={ui.grid(200)}>
          <div style={ui.card}><div style={ui.label}>MONTHLY RECURRING REVENUE</div><div style={ui.stat}>{money(rev.plans.mrrCents)}</div><div style={ui.note}>{rev.plans.subscribers} paid · {rev.plans.trialing} on trial</div></div>
          {['creator', 'pro', 'studio'].map(function (p) { return <div key={p} style={ui.card}><div style={ui.label}>{p.toUpperCase()}</div><div style={ui.stat}>{rev.plans.byPlan[p] || 0}</div><div style={ui.note}>subscribers</div></div>; })}
          <div style={ui.card}><div style={ui.label}>BOOSTS (30 DAYS)</div><div style={ui.stat}>{money(rev.boosts30d.cents)}</div><div style={ui.note}>{rev.boosts30d.count} paid boosts</div></div>
          <div style={ui.card}><div style={ui.label}>ADS</div><div style={ui.stat}>{rev.ads.clicks}</div><div style={ui.note}>clicks from {rev.ads.impressions} views</div></div>
          <div style={ui.card}><div style={ui.label}>PLAN LIMITS</div><div style={ui.stat}>{rev.enforced ? 'On' : 'Off'}</div><div style={ui.note}>Set PLAN_ENFORCEMENT=on on the server to enforce caps.</div></div>
        </div>
      )}

      {sec === 'promos' && (
        <>
          <form onSubmit={createPromo} style={Object.assign({}, ui.card, ui.grid(160), { alignItems: 'end' })}>
            {field('CODE', <input required style={ui.input} value={pf.code} onChange={function (e) { setPf(Object.assign({}, pf, { code: e.target.value.toUpperCase() })); }} placeholder="LAUNCH50" />)}
            {field('TYPE', <SwSelect style={ui.input} value={pf.kind} onChange={set(pf, setPf, 'kind')}><option value="percent">% off</option><option value="amount">Cents off</option><option value="trial_days">Trial days</option></SwSelect>)}
            {field('VALUE', <input required type="number" min="1" style={ui.input} value={pf.value} onChange={set(pf, setPf, 'value')} />)}
            {field('FOR', <SwSelect style={ui.input} value={pf.appliesTo} onChange={set(pf, setPf, 'appliesTo')}><option value="all">Plans and boosts</option><option value="plans">Plans</option><option value="boosts">Boosts</option></SwSelect>)}
            {field('MAX USES (0 = ∞)', <input type="number" min="0" style={ui.input} value={pf.maxRedemptions} onChange={set(pf, setPf, 'maxRedemptions')} />)}
            {field('EXPIRES', <input type="date" style={ui.input} value={pf.expiresAt} onChange={set(pf, setPf, 'expiresAt')} />)}
            <button style={ui.btn} type="submit">Create code</button>
          </form>
          <div style={Object.assign({}, ui.card, { overflowX: 'auto' })}><table style={ui.table}>{head(['Code', 'Discount', 'For', 'Used', 'Expires', 'Stripe', ''])}<tbody>
            {promos.map(function (p) { return row([<b>{p.code}</b>, p.kind === 'percent' ? p.value + '%' : p.kind === 'amount' ? money(p.value) : p.value + ' trial days', p.appliesTo,
              p.redeemed + (p.maxRedemptions ? ' / ' + p.maxRedemptions : ''), day(p.expiresAt), p.stripe ? '✓' : '—',
              <button style={Object.assign({}, ui.ghost, { minHeight: 32, padding: '4px 10px' })} onClick={function () { api('/admin/promos/' + p.code + '/active', { method: 'POST', body: { active: !p.active } }).then(load); }}>{p.active ? 'Disable' : 'Enable'}</button>], p.code); })}
          </tbody></table></div>
        </>
      )}

      {sec === 'ads' && (
        <>
          <form onSubmit={createAd} style={Object.assign({}, ui.card, ui.grid(180), { alignItems: 'end' })}>
            {field('WHERE', <SwSelect style={ui.input} value={af.placement} onChange={set(af, setAf, 'placement')}><option value="discover">Discover</option><option value="room_banner">Room banner</option><option value="replay">Replays</option></SwSelect>)}
            {field('ADVERTISER', <input style={ui.input} value={af.advertiser} onChange={set(af, setAf, 'advertiser')} />)}
            {field('HEADLINE', <input required style={ui.input} value={af.title} onChange={set(af, setAf, 'title')} />)}
            {field('TEXT', <input style={ui.input} value={af.body} onChange={set(af, setAf, 'body')} />)}
            {field('LINK (HTTPS)', <input required type="url" style={ui.input} value={af.linkUrl} onChange={set(af, setAf, 'linkUrl')} />)}
            {field('IMAGE (HTTPS)', <input type="url" style={ui.input} value={af.imageUrl} onChange={set(af, setAf, 'imageUrl')} />)}
            {field('BUTTON', <input style={ui.input} value={af.cta} onChange={set(af, setAf, 'cta')} />)}
            {field('STARTS', <input type="date" style={ui.input} value={af.startsAt} onChange={set(af, setAf, 'startsAt')} />)}
            {field('ENDS', <input required type="date" style={ui.input} value={af.endsAt} onChange={set(af, setAf, 'endsAt')} />)}
            {field('WEIGHT', <input type="number" min="1" max="100" style={ui.input} value={af.weight} onChange={set(af, setAf, 'weight')} />)}
            <button style={ui.btn} type="submit">Schedule ad</button>
          </form>
          <p style={ui.note}>Ads are labelled "Sponsored". Pro and Studio creators' rooms are ad-free.</p>
          <div style={Object.assign({}, ui.card, { overflowX: 'auto' })}><table style={ui.table}>{head(['Headline', 'Where', 'Runs', 'Views', 'Clicks', 'CTR', ''])}<tbody>
            {ads.map(function (a) { return row([<b>{a.title}</b>, a.placement, day(a.startsAt) + ' – ' + day(a.endsAt), a.impressions, a.clicks, a.ctr + '%',
              <button style={Object.assign({}, ui.ghost, { minHeight: 32, padding: '4px 10px' })} onClick={function () { api('/admin/ads/' + a.id + '/active', { method: 'POST', body: { active: !a.active } }).then(load); }}>{a.active ? 'Pause' : 'Resume'}</button>], a.id); })}
          </tbody></table></div>
        </>
      )}

      {sec === 'campaigns' && (
        <div style={Object.assign({}, ui.card, { overflowX: 'auto' })}>
          <h2 style={ui.h2}>Last 30 days, first-touch attribution</h2>
          <table style={ui.table}>{head(['Source', 'Campaign', 'Visitors', 'Plans', 'Boosts', 'Revenue'])}<tbody>
            {camps.map(function (c, i) { return row([c.source, c.campaign, c.visitors, c.plans, c.boosts, money(c.revenueCents)], i); })}
          </tbody></table>
          {!camps.length && <p style={ui.note}>No tagged visits yet. Creators' share-kit links and ?utm_source= links show up here.</p>}
        </div>
      )}

      {sec === 'limits' && preview && (
        <div style={Object.assign({}, ui.card, { overflowX: 'auto' })} data-testid="plan-preview">
          <h2 style={ui.h2}>Who turning plan limits on would affect</h2>
          <p style={ui.note}>
            Plan limits are <b>{preview.enforced ? 'on' : 'off'}</b>. {preview.enforced ? 'These people were stopped at their plan\'s cap' : 'Nobody is stopped today; these people went past their plan\'s cap'} in the last {preview.days} days. People who have since upgraded are left out.
          </p>
          <table style={ui.table}>{head(['Limit', 'People', 'By plan', 'Most wanted'])}<tbody>
            {Object.keys(LIMIT_LABEL).map(function (k) {
              var l = preview.limits[k] || { people: 0, byPlan: {}, top: [] };
              var most = l.top.reduce(function (m, t) { return !m || t.wanted > m.wanted ? t : m; }, null);
              return row([LIMIT_LABEL[k], <b>{l.people}</b>, Object.keys(l.byPlan).map(function (p) { return p + ' ' + l.byPlan[p]; }).join(' · ') || '—', most ? most.wanted + ' on ' + most.plan + ' (cap ' + most.cap + ')' : '—'], k);
            })}
          </tbody></table>
          {Object.keys(LIMIT_LABEL).every(function (k) { return !(preview.limits[k] && preview.limits[k].people); }) && <p style={ui.note}>No one has gone past a cap yet. Leave this running for a couple of weeks before deciding.</p>}
          <p style={ui.note}>Panels, replay hours and team seats are not measured yet.</p>
        </div>
      )}

      {sec === 'payouts' && (
        <div style={Object.assign({}, ui.card, { overflowX: 'auto' })}>
          <h2 style={ui.h2}>Approved commissions ready to pay</h2>
          <table style={ui.table}>{head(['Affiliate', 'Sales', 'Amount', ''])}<tbody>
            {pay.map(function (p) { return row([p.owner_id, p.n, money(p.cents), <span style={{ display: 'flex', gap: 6 }}>
              {p.stripeReady && <button style={Object.assign({}, ui.btn, { minHeight: 34, padding: '4px 12px' })} onClick={function () { payout(p.owner_id, 'stripe'); }}>Pay via Stripe</button>}
              <button style={Object.assign({}, ui.ghost, { minHeight: 34, padding: '4px 12px' })} onClick={function () { payout(p.owner_id, 'manual'); }}>Mark paid</button></span>], p.owner_id); })}
          </tbody></table>
          {!pay.length && <p style={ui.note}>Nothing to pay yet. Commissions become payable after the refund hold.</p>}
        </div>
      )}
    </div>
  );
}
