import React, { useEffect, useState } from 'react';
import { StatTile } from '../design/ui.jsx';

// The creator's fans: who supports them (gifts, Super Chats and store orders
// in their rooms), grouped by spend and recency, plus follower and
// going-live email counts. Names and totals only: no email addresses.
// Data: GET /api/creator/fans (server/lib/fanCrm.js).

var MONO = "'DM Mono',monospace";
var FONT = "'Barlow Condensed',sans-serif";

var GROUPS = [
  ['all', 'Everyone'],
  ['superfan', 'Superfans'],
  ['supporter', 'Last 90 days'],
  ['new', 'New'],
  ['lapsed', 'Lapsed'],
];
var TAG_LABEL = { superfan: 'SUPERFAN', supporter: 'SUPPORTER', new: 'NEW', lapsed: 'LAPSED' };

function money(c) { return '$' + ((c || 0) / 100).toFixed((c || 0) % 100 ? 2 : 0); }
function when(ms) { try { return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); } catch (e) { return ''; } }

export default function FansPanel() {
  var [data, setData] = useState(null);
  var [err, setErr] = useState('');
  var [group, setGroup] = useState('all');

  useEffect(function() {
    var t = '';
    try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
    fetch('/api/creator/fans', { headers: t ? { Authorization: 'Bearer ' + t } : {} })
      .then(function(r) { if (!r.ok) throw new Error(r.status === 401 ? 'Sign in to see your fans' : 'Could not load your fans'); return r.json(); })
      .then(setData).catch(function(e) { setErr(e.message); });
  }, []);

  var seg = (data && data.segments) || {};
  var rules = (data && data.rules) || {};
  var fans = ((data && data.fans) || []).filter(function(f) { return group === 'all' || f.tags.indexOf(group) >= 0; });

  return (
    <section data-testid="fans-panel" aria-labelledby="fans-h" style={{ marginTop: 18, background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.14)', borderRadius: 16, padding: 16 }}>
      <h3 id="fans-h" style={{ margin: 0, fontFamily: FONT, fontSize: 22, color: 'var(--text)' }}>Fans</h3>
      <div style={{ fontFamily: FONT, fontSize: 14, color: 'var(--muted)', marginBottom: 12 }}>Who backs you with gifts, Super Chats and store orders, and who wants an email when you go live.</div>

      {err && <div role="alert" style={{ fontFamily: FONT, fontSize: 15, color: 'var(--muted)' }}>{err}</div>}
      {!err && !data && <div style={{ fontFamily: MONO, fontSize: 10, color: 'var(--muted)', letterSpacing: 1 }}>LOADING…</div>}

      {data && (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10, marginBottom: 14 }}>
            <StatTile label="Followers" value={data.followers == null ? '—' : String(data.followers)} sub="get in-app and push alerts" />
            <StatTile label="Email alerts" value={String(data.emailAlerts || 0)} sub="emailed when you go live" />
            <StatTile label="Superfans" value={String(seg.superfans || 0)} sub={money(rules.superfanCents) + '+ in 90 days'} />
            <StatTile label="Lapsed" value={String(seg.lapsed || 0)} sub={'nothing in ' + (rules.lapsedDays || 30) + ' days'} />
          </div>

          <div role="group" aria-label="Fan group" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }} data-no-swipe="true">
            {GROUPS.map(function(g) {
              var on = group === g[0];
              var n = g[0] === 'all' ? data.totalFans : seg[g[0] === 'superfan' ? 'superfans' : g[0] === 'supporter' ? 'supporters' : g[0]];
              return (
                <button key={g[0]} aria-pressed={on} onClick={function() { setGroup(g[0]); }}
                  style={{ minHeight: 32, padding: '0 12px', borderRadius: 999, cursor: 'pointer', fontFamily: MONO, fontSize: 11, fontWeight: 700,
                    border: '1px solid rgba(var(--gold-rgb),.3)', background: on ? 'var(--gold)' : 'transparent', color: on ? 'var(--on-gold)' : 'var(--text)' }}>
                  {g[1] + ' · ' + (n || 0)}
                </button>
              );
            })}
          </div>

          {!data.totalFans && (
            <div style={{ fontFamily: FONT, fontSize: 15, color: 'var(--muted)', padding: '6px 0' }}>No gifts or Super Chats yet. When fans support you live, they show up here.</div>
          )}
          {data.totalFans > 0 && !fans.length && (
            <div style={{ fontFamily: FONT, fontSize: 15, color: 'var(--muted)', padding: '6px 0' }}>No one in this group right now.</div>
          )}

          {fans.length > 0 && (
            <div style={{ overflowX: 'auto' }} data-no-swipe="true">
              <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: FONT, fontSize: 15, color: 'var(--text)', minWidth: 440 }}>
                <thead>
                  <tr style={{ textAlign: 'left', fontFamily: MONO, fontSize: 10, color: 'var(--muted)', letterSpacing: .5 }}>
                    <th scope="col" style={{ padding: '6px 8px 6px 0', fontWeight: 400 }}>Fan</th>
                    <th scope="col" style={{ padding: 6, fontWeight: 400, textAlign: 'right' }}>90 days</th>
                    <th scope="col" style={{ padding: 6, fontWeight: 400, textAlign: 'right' }}>Year</th>
                    <th scope="col" style={{ padding: '6px 0 6px 6px', fontWeight: 400, textAlign: 'right' }}>Last</th>
                  </tr>
                </thead>
                <tbody>
                  {fans.map(function(f, i) {
                    return (
                      <tr key={(f.key || f.name) + i} data-testid="fan-row" style={{ borderTop: '1px solid rgba(var(--ink-rgb),.08)' }}>
                        <td style={{ padding: '8px 8px 8px 0' }}>
                          <div style={{ fontWeight: 700 }}>{f.name}</div>
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 2 }}>
                            {f.tags.map(function(t) {
                              return <span key={t} style={{ fontFamily: MONO, fontSize: 9, letterSpacing: .5, padding: '1px 6px', borderRadius: 999,
                                border: '1px solid rgba(var(--ink-rgb),.15)', color: t === 'superfan' ? 'var(--gold-ink, var(--gold))' : 'var(--muted)' }}>{TAG_LABEL[t]}</span>;
                            })}
                          </div>
                        </td>
                        <td style={{ padding: 6, textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: f.cents90 ? 700 : 400 }}>{f.cents90 ? money(f.cents90) : '—'}</td>
                        <td style={{ padding: 6, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{money(f.totalCents)}<div style={{ fontSize: 12, color: 'var(--muted)' }}>{f.count + (f.count === 1 ? ' time' : ' times')}</div></td>
                        <td style={{ padding: '6px 0 6px 6px', textAlign: 'right', color: 'var(--muted)' }}>{when(f.lastAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
