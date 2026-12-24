import React, { useState, useEffect } from 'react';

// Sell replays: the host's recorded shows, who on them has allowed selling,
// and a price to put each on sale. Plus "Replays I'm in", where anyone who
// was on stage turns "Allow selling" on or off. The server enforces both.
function auth(extra) {
  var t = '';
  try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  return Object.assign(t ? { Authorization: 'Bearer ' + t } : {}, extra || {});
}
function api(url, opts) {
  return fetch(url, Object.assign({ headers: auth({ 'Content-Type': 'application/json' }) }, opts || {}))
    .then(function(r) { return r.json().catch(function() { return {}; }).then(function(j) { if (!r.ok) throw new Error(j.error || 'Something went wrong.'); return j; }); });
}
var card = { background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.22)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 };
var btn = function(primary) {
  return { minHeight: 38, padding: '0 14px', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600,
    background: primary ? 'var(--gold)' : 'transparent', color: primary ? 'var(--on-gold)' : 'var(--text)', border: '1px solid ' + (primary ? 'var(--gold)' : 'rgba(var(--gold-rgb),.35)') };
};
function when(ts) { return ts ? new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''; }
function mins(r) { return r.endedAt ? Math.max(1, Math.round((r.endedAt - r.startedAt) / 60000)) + ' min' : ''; }
var STATUS = { recording: '● Recording', processing: 'Preparing…', ready: 'Ready', failed: 'Didn\u2019t finish' };

function Mine(props) {
  var r = props.r, addToast = props.addToast;
  var [price, setPrice] = useState(r.priceCents ? (r.priceCents / 100).toFixed(2) : '4.99');
  var [title, setTitle] = useState(r.title);
  var [rights, setRights] = useState(false);
  var [busy, setBusy] = useState(false);
  var waiting = r.people.filter(function(p) { return !p.allow; });
  var run = function(p, ok) {
    setBusy(true);
    p.then(function(j) { setBusy(false); if (ok) addToast(ok, 'success'); props.reload(); }, function(e) { setBusy(false); addToast(e.message, 'error'); });
  };
  return (
    <div data-testid="replay-mine" style={card}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <strong style={{ flex: 1, minWidth: 160 }}>{r.title}</strong>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>{when(r.startedAt)} {mins(r) && '· ' + mins(r)} · {STATUS[r.status] || r.status}</span>
      </div>
      {r.status === 'ready' && (
        <button data-testid="replay-download" disabled={busy} style={Object.assign(btn(false), { alignSelf: 'flex-start' })}
          onClick={function() {
            setBusy(true);
            api('/api/replay-sales/mine/' + r.id + '/link', { method: 'POST' }).then(function(j) {
              setBusy(false);
              var a = document.createElement('a'); a.href = j.url; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
            }, function(e) { setBusy(false); addToast(e.message, 'error'); });
          }}>⬇ Download MP4</button>
      )}
      <div data-testid="replay-people" style={{ fontSize: 13, lineHeight: 1.6 }}>
        {r.people.length === 0 ? <span style={{ color: 'var(--muted)' }}>No one else was on stage: it’s all yours.</span> : r.people.map(function(p, i) {
          return <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginRight: 10, color: p.allow ? '#2E8B57' : 'var(--muted)' }}>{p.allow ? '✓' : '…'} {p.name}{p.allow ? '' : (p.decided ? ' (said no)' : ' (hasn\u2019t allowed)')}</span>;
        })}
      </div>
      {r.status === 'ready' && (r.forSale ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 13 }}>
            {r.selling ? <span>On sale for <strong>${(r.priceCents / 100).toFixed(2)}</strong> · {r.sales} sold</span>
              : <span style={{ color: '#B5651D' }}>Paused: someone on it no longer allows selling. People who already bought it keep their copy.</span>}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button style={btn(false)} onClick={function() { try { navigator.clipboard.writeText(r.url); addToast('Link copied', 'success'); } catch (e) {} }}>Copy sale link</button>
            <button data-testid="replay-unlist" disabled={busy} style={btn(false)} onClick={function() { run(api('/api/replay-sales/mine/' + r.id, { method: 'DELETE' }), 'Stopped selling'); }}>Stop selling</button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {waiting.length > 0 && <div data-testid="replay-waiting" style={{ fontSize: 12, color: '#B5651D' }}>It can go on sale once {waiting.map(function(p) { return p.name; }).join(', ')} {waiting.length === 1 ? 'allows' : 'allow'} selling. They can do it in the room or under “Replays I’m in”.</div>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input aria-label="Title" value={title} maxLength={80} onChange={function(e) { setTitle(e.target.value); }} style={{ flex: '1 1 200px', minHeight: 38, borderRadius: 8, border: '1px solid rgba(var(--gold-rgb),.35)', background: 'var(--surf)', color: 'var(--text)', padding: '0 10px' }} />
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 13 }}>$
              <input data-testid="replay-price" aria-label="Price in dollars" inputMode="decimal" value={price} onChange={function(e) { setPrice(e.target.value); }} style={{ width: 80, minHeight: 38, borderRadius: 8, border: '1px solid rgba(var(--gold-rgb),.35)', background: 'var(--surf)', color: 'var(--text)', padding: '0 8px' }} />
            </label>
          </div>
          <label style={{ display: 'flex', gap: 8, fontSize: 12, alignItems: 'flex-start', lineHeight: 1.45 }}>
            <input type="checkbox" data-testid="replay-rights" checked={rights} onChange={function(e) { setRights(e.target.checked); }} />
            <span>Apart from the people above, everything in this replay (music, clips, images) is mine to sell.</span>
          </label>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button data-testid="replay-list" disabled={busy || !rights || waiting.length > 0} style={btn(true)}
              onClick={function() { run(api('/api/replay-sales/mine/' + r.id, { method: 'POST', body: JSON.stringify({ price: price, title: title, rights: true }) }), 'On sale! Share the link with your fans.'); }}>Put on sale</button>
            <button disabled={busy} style={btn(false)} onClick={function() { if (window.confirm('Delete this recording for good?')) run(api('/api/replay-sales/mine/' + r.id + '/file', { method: 'DELETE' }), 'Deleted'); }}>Delete</button>
          </div>
          <div style={{ fontSize: 11, color: 'var(--muted)' }}>Fans see a 1-minute preview and get the full MP4 after paying (5 downloads, 30 days). You keep 90%.</div>
        </div>
      ))}
      {r.status === 'failed' && <button style={Object.assign(btn(false), { alignSelf: 'flex-start' })} onClick={function() { run(api('/api/replay-sales/mine/' + r.id + '/file', { method: 'DELETE' }), 'Removed'); }}>Remove</button>}
    </div>
  );
}

export default function ReplaySalesTab(props) {
  var addToast = props.addToast || function() {};
  var [mine, setMine] = useState(null);
  var [inList, setIn] = useState(null);
  var [err, setErr] = useState('');
  var load = function() {
    api('/api/replay-sales/mine').then(function(j) { setMine(j.replays || []); setErr(''); }, function(e) { setErr(e.message); setMine([]); });
    api('/api/replay-sales/in').then(function(j) { setIn(j.replays || []); }, function() { setIn([]); });
  };
  useEffect(load, []);
  var flip = function(id, v) { setIn(function(l) { return (l || []).map(function(x) { return x.id === id ? Object.assign({}, x, { allow: v }) : x; }); }); };
  var setAllow = function(r, v) {
    flip(r.id, v);   // show it now; undo if the server refuses
    api('/api/replay-sales/in/' + r.id, { method: 'POST', body: JSON.stringify({ allow: v }) })
      .then(function() { addToast(v ? 'You allowed this replay to be sold.' : 'This replay won\u2019t sell while you\u2019re on it.', 'info'); }, function(e) { flip(r.id, !v); addToast(e.message, 'error'); });
  };
  return (
    <div data-testid="replay-sales" style={{ padding: 16, maxWidth: 760, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 14, color: 'var(--text)' }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 20 }}>Recordings &amp; replays</h2>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted)', lineHeight: 1.5 }}>
          While you’re live, tap <strong>⏺ REC</strong> in your room. When you stop, the recording appears here: download the MP4, or sell it as a replay.
          Being on stage means agreeing to be recorded, not to have the replay sold, so each guest has to tap <strong>Allow selling</strong> first.
        </p>
      </div>
      {err && <div role="alert" style={{ fontSize: 13, color: '#C0392B' }}>{err}</div>}
      {mine === null ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>Loading…</div>
        : mine.length === 0 ? <div style={card}><span style={{ fontSize: 13, color: 'var(--muted)' }}>No recorded replays yet.</span></div>
        : mine.map(function(r) { return <Mine key={r.id} r={r} addToast={addToast} reload={load} />; })}

      <div>
        <h3 style={{ margin: '8px 0 4px', fontSize: 16 }}>Replays I’m in</h3>
        <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>Shows you were on stage in that the host recorded to sell. Nothing sells without your OK, and you can change your mind: new sales stop, people who already bought keep their copy.</p>
      </div>
      {inList === null ? null : inList.length === 0 ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>None.</div> : inList.map(function(r) {
        return (
          <div key={r.id} data-testid="replay-in" style={Object.assign({}, card, { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' })}>
            <div style={{ flex: 1, minWidth: 180 }}><strong>{r.title}</strong><div style={{ fontSize: 12, color: 'var(--muted)' }}>{when(r.startedAt)}{r.forSale ? ' · listed by the host' : ''}</div></div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, color: r.allow ? '#2E8B57' : 'var(--text)', cursor: 'pointer' }}>
              <input type="checkbox" data-testid="replay-in-allow" checked={!!r.allow} onChange={function(e) { setAllow(r, e.target.checked); }} /> Allow selling
            </label>
          </div>
        );
      })}
    </div>
  );
}
