import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { API_BASE, ensureMediaToken, authHeaders } from '@/lib/ingestApi';
import SplitBar from '@/components/monetization/SplitBar';
import { money, TYPE_LABELS, streamLabel, typeSummary, PAYOUT_STATUS, dailyBars, monthLabel, monthStep, deltaText, dashboardQuery, sparkPaths } from '@/lib/earnings';

// Earnings, payouts and the split bar per stream (GET /api/creator/dashboard).

var COND = 'Barlow Condensed, sans-serif';
var MONO = 'DM Mono, monospace';
var GOLD = '#FFB800';
var TEXT2 = 'rgba(255,255,255,0.6)';
var TEXT3 = 'rgba(255,255,255,0.4)';
var card = { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, padding: 16 };
var RANGES = [{ d: 7, l: '7 days' }, { d: 30, l: '30 days' }, { d: 90, l: '90 days' }];

function DailyChart(props) {
  var bars = dailyBars(props.daily);
  var [hover, setHover] = useState(null);
  if (!bars.length) return null;
  var total = bars.reduce(function (a, b) { return a + b.cents; }, 0);
  var h = hover != null ? bars[hover] : null;
  return (
    <div style={{ position: 'relative', marginTop: 14 }}>
      <div style={{ fontFamily: COND, fontSize: 12, color: TEXT3, letterSpacing: '0.08em', marginBottom: 6, minHeight: 16 }}>
        {h ? new Date(h.day).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) + ' · ' + money(h.cents) : 'YOUR SHARE PER DAY'}
      </div>
      <div role="img" aria-label={'Your share per day over ' + bars.length + ' days, ' + money(total) + ' in total'} data-testid="earnings-daily"
        onMouseLeave={function () { setHover(null); }}
        style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 72, borderBottom: '1px solid rgba(255,255,255,0.12)' }}>
        {bars.map(function (b, i) {
          return (
            <div key={b.day} onMouseEnter={function () { setHover(i); }} style={{ flex: 1, height: '100%', display: 'flex', alignItems: 'flex-end', cursor: 'default' }}>
              <div style={{ width: '100%', height: b.cents ? Math.max(3, b.h * 100) + '%' : 0, background: GOLD, opacity: hover == null || hover === i ? 1 : 0.45, borderRadius: '4px 4px 0 0' }} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

// One stream's share over its own timeline: a single gold line, peak marked.
function StreamSpark(props) {
  var W = 84, H = 22;
  var p = sparkPaths(props.values, W, H);
  if (!p || !p.peak) return null;
  var label = 'Your share over this stream, ' + props.values.length + ' slices, busiest ' + money(p.peak.cents);
  return (
    <svg width={W} height={H} viewBox={'0 0 ' + W + ' ' + H} role="img" aria-label={label} data-testid="earnings-spark" style={{ flexShrink: 0, overflow: 'visible' }}>
      <title>{label}</title>
      <path d={p.area} fill="rgba(255,184,0,0.14)" />
      <path d={p.line} fill="none" stroke={GOLD} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={p.peak.x} cy={p.peak.y} r="2.5" fill={GOLD} stroke="#07050A" strokeWidth="1.5" />
    </svg>
  );
}

function MonthSwitcher(props) {
  var months = props.months || [];
  var cur = props.month || months[0];
  if (!cur) return null;
  var step = monthStep(months, cur);
  var arrow = function (enabled) {
    return { width: 30, height: 30, borderRadius: 6, border: 'none', background: 'transparent', color: enabled ? '#fff' : 'rgba(255,255,255,0.2)', fontSize: 16, cursor: enabled ? 'pointer' : 'default' };
  };
  var on = !!props.month;
  return (
    <div data-testid="month-switcher" style={{ display: 'flex', alignItems: 'center', background: 'rgba(0,0,0,0.35)', borderRadius: 8, padding: 2 }}>
      <button type="button" aria-label="Older month" disabled={!step.older} onClick={function () { props.onPick(step.older); }} style={arrow(!!step.older)}>‹</button>
      <button type="button" aria-pressed={on} onClick={function () { props.onPick(cur); }} data-testid="month-current"
        style={{ minWidth: 112, padding: '5px 8px', borderRadius: 6, border: 'none', background: on ? 'rgba(255,184,0,0.18)' : 'transparent', color: on ? GOLD : TEXT2, fontFamily: COND, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
        {monthLabel(cur)}
      </button>
      <button type="button" aria-label="Newer month" disabled={!on || !step.newer} onClick={function () { props.onPick(step.newer); }} style={arrow(on && !!step.newer)}>›</button>
    </div>
  );
}

function Payouts(props) {
  var p = props.payouts || {};
  if (!p.connected) {
    return (
      <div style={card} data-testid="payouts">
        <div style={{ fontFamily: COND, fontWeight: 800, fontSize: 16, color: '#fff' }}>Payouts</div>
        <p style={{ fontFamily: COND, fontSize: 14, color: TEXT2, margin: '6px 0 10px' }}>Connect Stripe to get paid. Your 90% goes straight to your own Stripe account.</p>
        <Link to={createPageUrl('Monetization')} style={{ display: 'inline-block', padding: '9px 16px', borderRadius: 8, background: '#FF2D78', color: '#fff', fontFamily: COND, fontWeight: 800, letterSpacing: '0.06em', textDecoration: 'none' }}>Connect Stripe</Link>
      </div>
    );
  }
  if (!p.available) {
    return (
      <div style={card} data-testid="payouts">
        <div style={{ fontFamily: COND, fontWeight: 800, fontSize: 16, color: '#fff' }}>Payouts</div>
        <p style={{ fontFamily: COND, fontSize: 14, color: TEXT2, margin: '6px 0 0' }}>Stripe isn’t answering right now, so we can’t show your balance. Your money is safe in your Stripe account; try again in a moment.</p>
      </div>
    );
  }
  return (
    <div style={card} data-testid="payouts">
      <div style={{ fontFamily: COND, fontWeight: 800, fontSize: 16, color: '#fff' }}>Payouts</div>
      <div style={{ display: 'flex', gap: 18, marginTop: 8, flexWrap: 'wrap' }}>
        <div><div style={{ fontFamily: MONO, fontSize: 22, color: '#fff' }}>{money(p.balance.availableCents)}</div><div style={{ fontFamily: COND, fontSize: 12, color: TEXT3 }}>Ready to pay out</div></div>
        <div><div style={{ fontFamily: MONO, fontSize: 22, color: TEXT2 }}>{money(p.balance.pendingCents)}</div><div style={{ fontFamily: COND, fontSize: 12, color: TEXT3 }}>Arriving soon</div></div>
      </div>
      <div style={{ marginTop: 12 }}>
        {!p.payouts.length && <div style={{ fontFamily: COND, fontSize: 13, color: TEXT3 }}>No payouts yet. Stripe pays out on your account’s schedule.</div>}
        {p.payouts.map(function (x) {
          return (
            <div key={x.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderTop: '1px solid rgba(255,255,255,0.06)', fontFamily: COND, fontSize: 14 }}>
              <span style={{ color: TEXT2 }}>{x.arrivalDate ? new Date(x.arrivalDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '—'} · {PAYOUT_STATUS[x.status] || x.status}</span>
              <span style={{ fontFamily: MONO, color: '#fff' }}>{money(x.amountCents)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function EarningsPanel(props) {
  // { days: 30 } (rolling) or { month: 'YYYY-MM' } (calendar month)
  var [period, setPeriod] = useState({ days: 30 });
  var tz = new Date().getTimezoneOffset();
  var q = useQuery({
    queryKey: ['creatorDashboard', props.userId, period.month || period.days],
    queryFn: function () {
      return ensureMediaToken()
        .then(function () { return fetch(API_BASE + '/creator/dashboard?' + dashboardQuery(period, tz), { headers: authHeaders() }); })
        .then(function (r) { if (!r.ok) throw new Error('error ' + r.status); return r.json(); });
    },
    enabled: !!props.userId,
    staleTime: 60000,
    placeholderData: function (prev) { return prev; },
  });
  var [months, setMonths] = useState([]);
  var d = q.data;
  var monthsKey = d && d.months ? d.months.join() : '';
  useEffect(function () { if (monthsKey) setMonths(monthsKey.split(',')); }, [monthsKey]);
  return (
    <section data-testid="earnings-panel" style={{ display: 'grid', gap: 12, marginBottom: 16, fontFamily: COND }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <h2 style={{ fontFamily: 'Syne, sans-serif', fontWeight: 800, fontSize: 22, margin: 0, color: '#fff' }}>Earnings</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <div role="radiogroup" aria-label="Period" style={{ display: 'flex', gap: 2, background: 'rgba(0,0,0,0.35)', borderRadius: 8, padding: 2 }}>
            {RANGES.map(function (r) {
              var on = !period.month && r.d === period.days;
              return <button key={r.d} type="button" role="radio" aria-checked={on} onClick={function () { setPeriod({ days: r.d }); }} data-testid={'range-' + r.d}
                style={{ padding: '5px 10px', borderRadius: 6, border: 'none', background: on ? 'rgba(255,184,0,0.18)' : 'transparent', color: on ? GOLD : TEXT2, fontFamily: COND, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>{r.l}</button>;
            })}
          </div>
          <MonthSwitcher months={months} month={period.month} onPick={function (m) { if (m) setPeriod({ month: m }); }} />
        </div>
      </div>

      {q.isLoading && !d && <div style={{ fontFamily: COND, color: TEXT3 }}>Loading your earnings…</div>}
      {q.isError && <div role="alert" style={{ fontFamily: COND, color: '#D4854A' }}>Couldn’t load your earnings. <button type="button" onClick={function () { q.refetch(); }} style={{ background: 'none', border: 'none', color: GOLD, cursor: 'pointer', fontFamily: COND }}>Try again</button></div>}

      {d && (
        <>
          <div style={card}>
            <div style={{ fontFamily: COND, fontSize: 12, color: TEXT3, letterSpacing: '0.08em' }}>{d.month ? 'YOUR SHARE · ' + monthLabel(d.month).toUpperCase() : 'YOUR SHARE · LAST ' + d.days + ' DAYS'}</div>
            <div data-testid="earnings-total" style={{ fontFamily: MONO, fontSize: 34, color: '#fff', marginTop: 2 }}>{money(d.totals.creatorCents)}</div>
            {d.previous && <div data-testid="earnings-delta" style={{ fontFamily: COND, fontSize: 13, color: TEXT2 }}>{deltaText(d.totals.creatorCents, d.previous)}</div>}
            <div style={{ fontFamily: COND, fontSize: 13, color: TEXT2 }}>from {money(d.totals.grossCents)} fans paid · {d.totals.count} {d.totals.count === 1 ? 'payment' : 'payments'}</div>
            <SplitBar creatorCents={d.totals.creatorCents} platformCents={d.totals.platformCents} creatorName="you" trust={null} style={{ marginTop: 10 }} />
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 12 }}>
              {Object.keys(TYPE_LABELS).map(function (k) {
                return <div key={k} style={{ fontFamily: COND, fontSize: 13, color: TEXT2 }}>{TYPE_LABELS[k]} <span style={{ fontFamily: MONO, color: '#fff' }}>{money(d.byType[k] || 0)}</span></div>;
              })}
            </div>
            <DailyChart daily={d.daily} />
          </div>

          <Payouts payouts={d.payouts} />

          <div style={card}>
            <div style={{ fontFamily: COND, fontWeight: 800, fontSize: 16, color: '#fff' }}>By stream</div>
            {!d.streams.length && <div style={{ fontFamily: COND, fontSize: 14, color: TEXT3, marginTop: 6 }}>No earnings in this period yet. Tips, gifts and pay-per-view from your streams show up here.</div>}
            <div style={{ display: 'grid', gap: 12, marginTop: 8 }}>
              {d.streams.map(function (s) {
                return (
                  <div key={s.streamId || 'none'} data-testid="earnings-stream" style={{ paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <span style={{ fontFamily: COND, fontWeight: 700, fontSize: 15, color: '#fff', minWidth: 0, flex: 1 }}>{streamLabel(s)}</span>
                      {s.spark && <StreamSpark values={s.spark} />}
                      <span style={{ fontFamily: MONO, fontSize: 15, color: '#fff' }}>{money(s.grossCents)}</span>
                    </div>
                    <div style={{ fontFamily: COND, fontSize: 12, color: TEXT3, margin: '2px 0 6px' }}>{typeSummary(s.byType)}</div>
                    <SplitBar creatorCents={s.creatorCents} platformCents={s.platformCents} creatorName="you" trust={null} />
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
