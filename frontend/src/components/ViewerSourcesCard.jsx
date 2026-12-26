import React, { useEffect, useState } from 'react';

// Where your viewers came from (server: /api/me/viewer-sources). One count per
// visit to your room links: source site, device and broad region. No viewer
// is identified; only these counts are kept.

var NAMES = {
  direct: 'Direct or app', seewhy: 'SeeWhy (Discover, profiles)', youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', x: 'X',
  facebook: 'Facebook', discord: 'Discord', whatsapp: 'WhatsApp', telegram: 'Telegram', reddit: 'Reddit', twitch: 'Twitch', google: 'Google search',
  email: 'Email', qr: 'QR code', other: 'Other sites',
  phone: '📱 Phone', tablet: '📲 Tablet', computer: '💻 Computer',
  americas: 'Americas', europe: 'Europe', africa: 'Africa', asia: 'Asia', oceania: 'Australia & Pacific'
};

function auth() {
  var t = '';
  try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  return t ? { Authorization: 'Bearer ' + t } : {};
}

function Bars(props) {
  var rows = (props.rows || []).filter(function(r) { return r.key !== 'other' || props.keepOther; });
  var max = rows.reduce(function(m, r) { return Math.max(m, r.visits); }, 0) || 1;
  var total = props.total || 1;
  if (!rows.length) return null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>{props.title}</div>
      {rows.slice(0, props.limit || 6).map(function(r) {
        var pct = Math.round((r.visits / total) * 100);
        return (
          <div key={r.key} data-testid={'vs-row-' + r.key} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: '2px 10px', alignItems: 'center' }}>
            <span style={{ fontSize: 13, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{NAMES[r.key] || r.key}</span>
            <span style={{ fontSize: 13, color: 'var(--muted)', fontVariantNumeric: 'tabular-nums' }}>{r.visits.toLocaleString()} · {pct}%</span>
            <div aria-hidden="true" style={{ gridColumn: '1 / -1', height: 8, borderRadius: 4, background: 'rgba(var(--ink-rgb),.06)', overflow: 'hidden' }}>
              <div style={{ width: Math.max(2, (r.visits / max) * 100) + '%', height: '100%', borderRadius: 4, background: 'var(--gold)' }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function ViewerSourcesCard() {
  var [days, setDays] = useState(30);
  var [data, setData] = useState(null);
  var [error, setError] = useState('');
  useEffect(function() {
    var on = true;
    setData(null);
    fetch('/api/me/viewer-sources?days=' + days, { headers: auth() })
      .then(function(r) { return r.json().then(function(j) { if (!r.ok) throw new Error(j.error === 'unauthorized' ? 'Sign in to see where your viewers came from.' : (j.error || 'Could not load.')); return j; }); })
      .then(function(j) { if (on) { setData(j); setError(''); } })
      .catch(function(e) { if (on) setError(e.message); });
    return function() { on = false; };
  }, [days]);
  var top = data && data.sources && data.sources[0];
  return (
    <div data-testid="viewer-sources" style={{ background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 12, margin: '0 0 12px', fontFamily: "Inter,'DM Sans',system-ui,sans-serif" }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 180, fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, letterSpacing: 1.5, color: 'var(--gold-ink)' }}>🧭 WHERE YOUR VIEWERS CAME FROM</div>
        <div role="group" aria-label="Time range" style={{ display: 'flex', gap: 4 }}>
          {[7, 30, 90].map(function(d) {
            var on = d === days;
            return <button key={d} data-testid={'vs-days-' + d} aria-pressed={on} onClick={function() { setDays(d); }}
              style={{ minHeight: 36, padding: '0 10px', borderRadius: 999, cursor: 'pointer', fontSize: 13, border: '1px solid rgba(var(--gold-rgb),.35)', background: on ? 'var(--gold)' : 'transparent', color: on ? 'var(--on-gold)' : 'var(--text)' }}>{d}d</button>;
          })}
        </div>
      </div>
      {error && <div role="alert" style={{ fontSize: 13, color: '#C0392B' }}>{error}</div>}
      {!data && !error && <div style={{ fontSize: 13, color: 'var(--muted)' }}>Loading…</div>}
      {data && data.total === 0 && (
        <div data-testid="vs-empty" style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.45 }}>
          No visits in the last {data.days} days yet. Share your room link (in your room: More → Share room link) and you'll see here which sites, devices and regions your viewers come from.
        </div>
      )}
      {data && data.total > 0 && (
        <>
          <div style={{ fontSize: 14, color: 'var(--text)' }}>
            <b data-testid="vs-total">{data.total.toLocaleString()}</b> visit{data.total === 1 ? '' : 's'} to your room links in the last {data.days} days
            {top ? <> · most from <b>{NAMES[top.key] || top.key}</b></> : null}
          </div>
          <Bars title="Sources" rows={data.sources} total={data.total} keepOther limit={8} />
          <Bars title="Devices" rows={data.devices} total={data.total} />
          <Bars title="Regions" rows={data.regions} total={data.total} />
        </>
      )}
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>Counts only: no viewer is identified, and no IP address or link is kept.</div>
    </div>
  );
}
