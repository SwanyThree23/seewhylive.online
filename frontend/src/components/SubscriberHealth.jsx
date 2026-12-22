import React, { useEffect, useState } from 'react';
import { StatTile } from '../design/ui.jsx';

// Fan-subscription health: recurring revenue, who's cancelling, monthly churn,
// retention by join month and lifetime value.
// Data: GET /api/creator/subscriber-metrics (server/lib/subscriberMetrics.js).

var MONO = "'DM Mono',monospace";
var FONT = "'Barlow Condensed',sans-serif";
var NEW_C = 'var(--gold)';
var END_C = 'rgba(var(--ink-rgb),.45)';

function money(c) { var v = (c || 0) / 100; return '$' + (v >= 1000 ? Math.round(v).toLocaleString() : v.toFixed(v % 1 ? 2 : 0)); }
function day(ms) { try { return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); } catch (e) { return ''; } }
function monthName(k) { var p = k.split('-'); try { return new Date(Date.UTC(+p[0], +p[1] - 1, 15)).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }); } catch (e) { return k; } }

function Flow(props) {
  var w = props.windows;
  var [hover, setHover] = useState(null);
  var max = w.reduce(function(m, x) { return Math.max(m, x.started, x.ended); }, 0) || 1;
  var H = 70;
  return (
    <div>
      <div style={{ display: 'flex', gap: 14, fontFamily: MONO, fontSize: 11, color: 'var(--muted)', marginBottom: 6 }}>
        <span><span aria-hidden="true" style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: NEW_C, marginRight: 5, verticalAlign: -1 }} />New</span>
        <span><span aria-hidden="true" style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: END_C, marginRight: 5, verticalAlign: -1 }} />Ended</span>
      </div>
      <div data-testid="sub-flow" style={{ display: 'grid', gridTemplateColumns: 'repeat(' + w.length + ', 1fr)', gap: 6, position: 'relative' }}>
        {w.map(function(x, i) {
          var up = Math.round(H * x.started / max), down = Math.round(H * x.ended / max);
          return (
            <div key={i} onMouseEnter={function() { setHover(i); }} onMouseLeave={function() { setHover(null); }} onClick={function() { setHover(hover === i ? null : i); }}
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', cursor: 'default', background: hover === i ? 'rgba(var(--ink-rgb),.04)' : 'transparent', borderRadius: 6 }}>
              <div style={{ height: H + 14, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center' }}>
                {x.started > 0 && <span style={{ fontFamily: MONO, fontSize: 10, color: 'var(--text)' }}>{x.started}</span>}
                <div style={{ width: 18, height: up, background: NEW_C, borderRadius: '4px 4px 0 0' }} />
              </div>
              <div style={{ width: '100%', height: 1, background: 'rgba(var(--ink-rgb),.25)' }} />
              <div style={{ height: H + 14, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <div style={{ width: 18, height: down, background: END_C, borderRadius: '0 0 4px 4px' }} />
                {x.ended > 0 && <span style={{ fontFamily: MONO, fontSize: 10, color: 'var(--text)' }}>{x.ended}</span>}
              </div>
              <div style={{ fontFamily: MONO, fontSize: 10, color: 'var(--muted)', textAlign: 'center' }}>{day(x.to)}</div>
              <div style={{ fontFamily: MONO, fontSize: 10, color: 'var(--text)', textAlign: 'center' }}>{x.churnPct == null ? '—' : x.churnPct + '%'}</div>
            </div>
          );
        })}
        {hover != null && (
          <div data-testid="sub-flow-tip" style={{ position: 'absolute', top: 0, left: Math.min(70, (100 * hover / w.length)) + '%', pointerEvents: 'none', background: 'var(--surf)', border: '1px solid rgba(var(--ink-rgb),.15)', borderRadius: 8, padding: '6px 9px', fontFamily: FONT, fontSize: 14, color: 'var(--text)', boxShadow: '0 4px 14px rgba(0,0,0,.12)', whiteSpace: 'nowrap' }}>
            <div style={{ fontFamily: MONO, fontSize: 11, color: 'var(--muted)' }}>{day(w[hover].from) + ' – ' + day(w[hover].to)}</div>
            <div>{w[hover].started + ' new · ' + w[hover].ended + ' ended'}</div>
            <div style={{ color: 'var(--muted)' }}>{w[hover].churnPct == null ? 'no subscribers at the start' : w[hover].churnPct + '% of ' + w[hover].activeAtStart + ' left'}</div>
          </div>
        )}
      </div>
      <div style={{ fontFamily: MONO, fontSize: 10, color: 'var(--muted)', marginTop: 4 }}>EACH COLUMN IS 30 DAYS, ENDING ON THE DATE SHOWN · % = CHURN</div>
    </div>
  );
}

export default function SubscriberHealth() {
  var [d, setD] = useState(null);
  var [err, setErr] = useState('');
  useEffect(function() {
    var t = '';
    try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
    fetch('/api/creator/subscriber-metrics', { headers: t ? { Authorization: 'Bearer ' + t } : {} })
      .then(function(r) { if (!r.ok) throw new Error(r.status === 401 ? 'Sign in to see your subscribers' : 'Could not load subscriber health'); return r.json(); })
      .then(setD).catch(function(e) { setErr(e.message); });
  }, []);

  return (
    <section data-testid="subscriber-health" aria-labelledby="sub-health-h" style={{ marginTop: 18, background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.14)', borderRadius: 16, padding: 16 }}>
      <h3 id="sub-health-h" style={{ margin: 0, fontFamily: FONT, fontSize: 22, color: 'var(--text)' }}>Subscribers</h3>
      <div style={{ fontFamily: FONT, fontSize: 14, color: 'var(--muted)', marginBottom: 12 }}>Recurring revenue, who's leaving, and what a subscriber is worth.</div>
      {err && <div role="alert" style={{ fontFamily: FONT, fontSize: 15, color: 'var(--muted)' }}>{err}</div>}
      {!err && !d && <div style={{ fontFamily: MONO, fontSize: 10, color: 'var(--muted)', letterSpacing: 1 }}>LOADING…</div>}
      {d && !d.everCount && (
        <div style={{ fontFamily: FONT, fontSize: 15, color: 'var(--muted)' }}>No fan subscriptions yet. Once fans subscribe to your tiers, their numbers show up here.</div>
      )}
      {d && d.everCount > 0 && (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10, marginBottom: 16 }}>
            <StatTile label="Monthly recurring" value={money(d.mrrCents)} sub={d.activeCount + (d.activeCount === 1 ? ' subscriber' : ' subscribers')} />
            <StatTile label="Cancelling" value={String(d.cancellingCount)} sub={d.cancellingCount ? money(d.atRiskCents) + '/mo ends at period end' : 'no one is leaving'} />
            <StatTile label="Monthly churn" value={d.churnPct == null ? '—' : d.churnPct + '%'} sub={'average of the last ' + d.windows.length + ' months'} />
            <StatTile label="Lifetime value" value={money(d.ltv.collectedPerSubscriberCents)} sub={d.ltv.projectedCents ? 'paid so far · ' + money(d.ltv.projectedCents) + ' if churn holds' : 'paid so far · ' + d.ltv.avgMonths + ' mo average'} />
          </div>

          <Flow windows={d.windows} />

          {d.cohorts.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 10, color: 'var(--muted)', letterSpacing: 1, marginBottom: 6 }}>STILL SUBSCRIBED, BY THE MONTH THEY JOINED</div>
              <div style={{ display: 'grid', gap: 5 }}>
                {d.cohorts.map(function(c) {
                  return (
                    <div key={c.month} data-testid="cohort-row" style={{ display: 'grid', gridTemplateColumns: '78px 1fr 92px', gap: 8, alignItems: 'center', fontFamily: FONT, fontSize: 14, color: 'var(--text)' }}>
                      <span style={{ fontFamily: MONO, fontSize: 11 }}>{monthName(c.month)}</span>
                      <div aria-hidden="true" style={{ height: 10, borderRadius: 4, background: 'rgba(var(--ink-rgb),.08)' }}>
                        <div style={{ width: Math.max(c.retainedPct ? 2 : 0, c.retainedPct) + '%', height: '100%', borderRadius: 4, background: NEW_C }} />
                      </div>
                      <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{c.stillActive + ' of ' + c.joined + ' · ' + c.retainedPct + '%'}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {d.tiers.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 10, color: 'var(--muted)', letterSpacing: 1, marginBottom: 4 }}>BY TIER</div>
              {d.tiers.map(function(t) {
                return (
                  <div key={t.tier} data-testid="tier-row" style={{ display: 'flex', justifyContent: 'space-between', fontFamily: FONT, fontSize: 15, color: 'var(--text)', padding: '5px 0', borderTop: '1px solid rgba(var(--ink-rgb),.06)' }}>
                    <span><b>{t.name}</b>{' · ' + t.active + (t.active === 1 ? ' subscriber' : ' subscribers')}</span>
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>{money(t.mrrCents)}/mo</span>
                  </div>
                );
              })}
            </div>
          )}
          <div style={{ fontFamily: FONT, fontSize: 13, color: 'var(--muted)', marginTop: 10 }}>{'Fans have paid ' + money(d.collectedCents) + ' for subscriptions in total (refunds taken off), across ' + d.everCount + (d.everCount === 1 ? ' subscriber.' : ' subscribers.')}</div>
        </div>
      )}
    </section>
  );
}
