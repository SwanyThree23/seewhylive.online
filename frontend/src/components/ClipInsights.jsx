import React, { useEffect, useState } from 'react';
import { StatTile } from '../design/ui.jsx';
import { money, clipName, pullRate, shortCount } from '../clipEvents';

// Clip insights for the creator: how each clipped moment did in the moments
// feed (views, likes, shares, replay opens) and what was earned around it,
// plus earnings per broadcast split into tips and store orders.
// Data: GET /api/creator/clip-insights (server/lib/clipInsights.js).

var MONO = "'DM Mono',monospace";
var FONT = "'Barlow Condensed',sans-serif";
var PERIODS = [7, 30, 90];

function when(ms) {
  if (!ms) return '';
  try { return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); } catch (e) { return ''; }
}

export default function ClipInsights() {
  var [days, setDays] = useState(30);
  var [data, setData] = useState(null);
  var [err, setErr] = useState('');

  useEffect(function() {
    var cancelled = false;
    var token = '';
    try { token = localStorage.getItem('sw_token') || ''; } catch (e) {}
    setErr('');
    fetch('/api/creator/clip-insights?days=' + days, { headers: token ? { Authorization: 'Bearer ' + token } : {} })
      .then(function(r) { return r.ok ? r.json() : Promise.reject(new Error(r.status === 401 ? 'Sign in to see your clip insights' : 'Could not load clip insights')); })
      .then(function(d) { if (!cancelled) setData(d); })
      .catch(function(e) { if (!cancelled) { setErr(e.message); setData(null); } });
    return function() { cancelled = true; };
  }, [days]);

  var t = data && data.totals;
  var clips = (data && data.clips) || [];
  var maxViews = clips.reduce(function(m, c) { return Math.max(m, c.views); }, 0) || 1;

  return (
    <section data-testid="clip-insights" aria-labelledby="clip-insights-h" style={{ marginTop: 18, background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.14)', borderRadius: 16, padding: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <div>
          <h3 id="clip-insights-h" style={{ margin: 0, fontFamily: FONT, fontSize: 22, color: 'var(--text)' }}>Clip insights</h3>
          <div style={{ fontFamily: FONT, fontSize: 14, color: 'var(--muted)' }}>How your clipped moments do in the feed, and what you earned around them.</div>
        </div>
        <div role="group" aria-label="Period" style={{ display: 'inline-flex', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 999, overflow: 'hidden' }}>
          {PERIODS.map(function(p) {
            var on = p === days;
            return (
              <button key={p} aria-pressed={on} onClick={function() { setDays(p); }}
                style={{ border: 'none', background: on ? 'var(--gold)' : 'transparent', color: on ? 'var(--bg)' : 'var(--text)', fontFamily: MONO, fontSize: 11, fontWeight: 700, padding: '0 12px', minHeight: 32, cursor: 'pointer' }}>
                {p}D
              </button>
            );
          })}
        </div>
      </div>

      {err && <div role="alert" style={{ fontFamily: FONT, fontSize: 15, color: 'var(--muted)', padding: '12px 0' }}>{err}</div>}
      {!err && !data && <div style={{ fontFamily: MONO, fontSize: 10, color: 'var(--muted)', padding: '12px 0', letterSpacing: 1 }}>LOADING…</div>}

      {t && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10, marginBottom: 14 }}>
          <StatTile label="Clips" value={String(t.clips)} sub={t.broadcasts + (t.broadcasts === 1 ? ' broadcast' : ' broadcasts')} />
          <StatTile label="Views" value={shortCount(t.views)} sub={shortCount(t.shares) + (t.shares === 1 ? ' share' : ' shares')} />
          <StatTile label="Likes" value={shortCount(t.likes)} sub={shortCount(t.opens) + (t.opens === 1 ? ' replay open' : ' replay opens')} />
          <StatTile label="Earned around clips" value={money(t.clipEarnedCents)} sub={'of ' + money(t.earnedCents) + ' live'} />
        </div>
      )}

      {t && !clips.length && (
        <div style={{ fontFamily: FONT, fontSize: 15, color: 'var(--muted)', lineHeight: 1.4, padding: '6px 0 2px' }}>
          No clips in the last {data.days} days. Type <b style={{ color: 'var(--gold-ink)' }}>!clip</b> in chat while you're live (or let viewers do it) to mark a moment. It shows up in the moments feed once the replay is public.
        </div>
      )}

      {clips.length > 0 && (
        <div style={{ overflowX: 'auto' }} data-no-swipe="true">
          <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: FONT, fontSize: 15, color: 'var(--text)', minWidth: 520 }}>
            <caption style={{ textAlign: 'left', fontFamily: MONO, fontSize: 10, color: 'var(--muted)', letterSpacing: 1, padding: '0 0 6px' }}>TOP CLIPS · MOST VIEWED FIRST</caption>
            <thead>
              <tr style={{ textAlign: 'left', fontFamily: MONO, fontSize: 10, color: 'var(--muted)', letterSpacing: .5 }}>
                <th scope="col" style={{ padding: '6px 8px 6px 0', fontWeight: 400 }}>Moment</th>
                <th scope="col" style={{ padding: 6, fontWeight: 400, textAlign: 'right' }}>Views</th>
                <th scope="col" style={{ padding: 6, fontWeight: 400, textAlign: 'right' }}>Likes</th>
                <th scope="col" style={{ padding: 6, fontWeight: 400, textAlign: 'right' }}>Shares</th>
                <th scope="col" style={{ padding: 6, fontWeight: 400, textAlign: 'right' }} title="Replay opens per 100 views">To replay</th>
                <th scope="col" style={{ padding: '6px 0 6px 6px', fontWeight: 400, textAlign: 'right' }} title="Tips, gifts, Super Chats and store orders in the 30 seconds around the moment">Earned</th>
              </tr>
            </thead>
            <tbody>
              {clips.slice(0, 25).map(function(c) {
                var pr = pullRate(c);
                return (
                  <tr key={c.id} data-testid="clip-row" style={{ borderTop: '1px solid rgba(var(--ink-rgb),.08)' }}>
                    <td style={{ padding: '8px 8px 8px 0', maxWidth: 260 }}>
                      <div style={{ fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{clipName(c)}</div>
                      <div style={{ fontSize: 13, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{(c.title || 'Live') + ' · ' + when(c.at)}</div>
                      <div aria-hidden="true" style={{ marginTop: 4, height: 4, borderRadius: 4, background: 'rgba(var(--ink-rgb),.08)' }}>
                        <div style={{ width: Math.max(2, Math.round(100 * c.views / maxViews)) + '%', height: '100%', borderRadius: 4, background: 'var(--gold)' }} />
                      </div>
                    </td>
                    <td style={{ padding: 6, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{shortCount(c.views)}</td>
                    <td style={{ padding: 6, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{shortCount(c.likes)}</td>
                    <td style={{ padding: 6, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{shortCount(c.shares)}</td>
                    <td style={{ padding: 6, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{pr == null ? '—' : pr + '%'}</td>
                    <td style={{ padding: '6px 0 6px 6px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: c.earnedCents ? 700 : 400 }}>{c.earnedCents ? money(c.earnedCents) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {data && data.broadcasts && data.broadcasts.length > 0 && (
        <details style={{ marginTop: 12 }}>
          <summary style={{ cursor: 'pointer', fontFamily: MONO, fontSize: 11, color: 'var(--gold-ink)', letterSpacing: .5, minHeight: 32, display: 'flex', alignItems: 'center' }}>EARNINGS BY BROADCAST ({data.broadcasts.length})</summary>
          <div style={{ display: 'grid', gap: 6, marginTop: 6 }}>
            {data.broadcasts.slice(0, 30).map(function(b) {
              return (
                <div key={b.id} data-testid="bc-row" style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'space-between', fontFamily: FONT, fontSize: 15, padding: '6px 0', borderTop: '1px solid rgba(var(--ink-rgb),.06)' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.title || 'Live'}</div>
                    <div style={{ fontSize: 13, color: 'var(--muted)' }}>{when(b.startedAt) + ' · ' + b.clips + (b.clips === 1 ? ' clip' : ' clips')}</div>
                  </div>
                  <div style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                    <div style={{ fontWeight: 700 }}>{money(b.earnedCents)}</div>
                    <div style={{ fontSize: 13, color: 'var(--muted)' }}>{'tips ' + money(b.tipCents) + ' · store ' + money(b.storeCents)}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </details>
      )}
    </section>
  );
}
