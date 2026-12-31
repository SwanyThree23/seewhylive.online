import React, { useEffect, useState } from 'react';

// Owner setup wizard: the launch checklist (GET /api/admin/launch) one step at a
// time, in plain words. Things that need attention come first, then what's left.
// "I did this" ticks a step only a person can confirm; settings the server can
// see are re-checked with "Check again". Skips are remembered on this device.

function auth(extra) {
  var t = ''; try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  return Object.assign(t ? { Authorization: 'Bearer ' + t } : {}, extra || {});
}
var SKIP_KEY = 'sw_setup_skipped';
function skipped() { try { var a = JSON.parse(localStorage.getItem(SKIP_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
var KIND = { auto: 'The server checks this by itself.', proof: 'This turns green by itself the first time it really happens.', check: 'Only you can confirm this: tap “I did this” when it’s done.' };
var btn = { minHeight: 48, padding: '0 16px', borderRadius: 12, cursor: 'pointer', fontSize: 15, fontWeight: 700, fontFamily: 'inherit', border: '1px solid rgba(var(--gold-rgb),.45)', background: 'transparent', color: 'var(--text)' };
var main = Object.assign({}, btn, { background: 'var(--gold)', color: '#1a1206', border: 'none' });

// The steps still to do, attention first; optional ones last.
export function stepsFrom(data) {
  var all = [];
  (data && data.groups || []).forEach(function (g) { g.items.forEach(function (i) { if (i.state !== 'ok') all.push(Object.assign({ group: g.title }, i)); }); });
  var rank = function (i) { return i.state === 'warn' ? 0 : i.optional ? 2 : 1; };
  return all.map(function (i, n) { return [i, n]; }).sort(function (a, b) { return rank(a[0]) - rank(b[0]) || a[1] - b[1]; }).map(function (x) { return x[0]; });
}

export default function OwnerSetupWizard(props) {
  var [data, setData] = useState(null);
  var [err, setErr] = useState('');
  var [at, setAt] = useState(-1); // -1: welcome screen
  var [skips, setSkips] = useState(skipped);
  var [busy, setBusy] = useState(false);
  var load = function () {
    return fetch('/api/admin/launch', { headers: auth() })
      .then(function (r) { if (!r.ok) throw new Error('Could not load your setup steps (' + r.status + ')'); return r.json(); })
      .then(function (d) { setData(d); setErr(''); return d; })
      .catch(function (e) { setErr(e.message); });
  };
  useEffect(function () { load(); }, []);
  useEffect(function () {
    var k = function (e) { if (e.key === 'Escape') props.onClose(); };
    document.addEventListener('keydown', k); return function () { document.removeEventListener('keydown', k); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  var steps = stepsFrom(data);
  var todo = steps.filter(function (s) { return skips.indexOf(s.id) === -1; });
  var cur = at >= 0 ? todo[at] : null;
  var finished = data && at >= 0 && !cur;

  var skip = function () {
    var next = skips.concat([cur.id]); setSkips(next);
    try { localStorage.setItem(SKIP_KEY, JSON.stringify(next)); } catch (e) {}
    // the list shrinks, so the same index is now the next step
  };
  var tick = function () {
    setBusy(true);
    fetch('/api/admin/launch/' + encodeURIComponent(cur.id), { method: 'POST', headers: auth({ 'Content-Type': 'application/json' }), body: JSON.stringify({ done: true }) })
      .then(function (r) { if (!r.ok) throw new Error('Could not save'); return load(); })
      .then(function () { if (props.onChange) props.onChange(); })
      .catch(function (e) { setErr(e.message); })
      .then(function () { setBusy(false); });
  };
  var recheck = function () {
    var id = cur.id; setBusy(true);
    load().then(function (d) {
      var still = stepsFrom(d).some(function (s) { return s.id === id; });
      setErr(still ? 'Not done yet. Follow the steps above, then check again (after a restart if it says so).' : '');
      if (!still && props.onChange) props.onChange();
    }).then(function () { setBusy(false); });
  };
  var unskip = function () { setSkips([]); try { localStorage.removeItem(SKIP_KEY); } catch (e) {} setAt(0); };
  var goKeys = function () { props.onClose(); setTimeout(function () { var el = document.getElementById('server-keys'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 120); };

  var total = data ? data.total : 0, done = data ? data.done : 0;
  return (
    <div role="dialog" aria-modal="true" aria-label="Set up SeeWhy LIVE" data-testid="owner-wizard"
      style={{ position: 'fixed', inset: 0, zIndex: 9600, background: 'rgba(0,0,0,.55)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={function (e) { if (e.target === e.currentTarget) props.onClose(); }}>
      <div style={{ width: '100%', maxWidth: 560, maxHeight: '92vh', overflowY: 'auto', background: 'var(--card)', color: 'var(--text)', borderRadius: '20px 20px 0 0', padding: '18px 18px calc(18px + env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box', fontFamily: "Inter,'DM Sans',system-ui,sans-serif" }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ fontWeight: 800, fontSize: 18 }}>🚀 Set up SeeWhy LIVE</div>
          <button type="button" aria-label="Close" onClick={props.onClose} style={{ background: 'none', border: 'none', fontSize: 20, color: 'var(--muted)', cursor: 'pointer', minWidth: 44, minHeight: 44 }}>✕</button>
        </div>
        {data && (
          <>
            <div style={{ height: 6, borderRadius: 3, background: 'rgba(127,127,127,.2)', margin: '6px 0 4px', overflow: 'hidden' }}><div style={{ width: Math.round(done / Math.max(1, total) * 100) + '%', height: '100%', background: '#2E8B57' }} /></div>
            <div data-testid="wizard-progress" style={{ fontSize: 13, color: 'var(--muted)' }}>{done} of {total} done{cur ? ' · step ' + (at + 1) + ' of ' + todo.length + ' left' : ''}</div>
          </>
        )}
        {err && <div role="alert" data-testid="wizard-error" style={{ fontSize: 14, color: '#C0392B', marginTop: 10 }}>{err}</div>}
        {!data && !err && <div style={{ padding: '30px 0', color: 'var(--muted)' }}>Loading…</div>}

        {data && at < 0 && (
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 16, lineHeight: 1.5 }}>
              {steps.length === 0 ? 'Everything on your launch checklist is done. 🎉' :
                'We’ll go through what’s left one step at a time: ' + steps.length + ' step' + (steps.length > 1 ? 's' : '') + '. Each one says exactly where to tap. You can skip any step and come back later.'}
            </div>
            {steps.length > 0 && <div style={{ fontSize: 14, color: 'var(--muted)' }}>Keys and passwords go only in Admin → Server keys, never in a chat or a screenshot.</div>}
            {steps.length > 0 ? <button type="button" data-testid="wizard-start" onClick={function () { setAt(0); }} style={main}>Start</button>
              : <button type="button" onClick={props.onClose} style={main}>Close</button>}
          </div>
        )}

        {cur && (
          <div data-testid={'wizard-step-' + cur.id} style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase', color: cur.state === 'warn' ? '#B9770E' : 'var(--muted)' }}>{cur.state === 'warn' ? '! Needs attention · ' : ''}{cur.group}{cur.optional ? ' · optional' : ''}</div>
            <div data-testid="wizard-title" style={{ fontSize: 19, fontWeight: 800, lineHeight: 1.3 }}>{cur.label}</div>
            {cur.how && <div data-testid="wizard-how" style={{ fontSize: 16, lineHeight: 1.55, background: 'rgba(var(--gold-rgb),.08)', borderRadius: 12, padding: 12 }}>{cur.how}</div>}
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>{KIND[cur.kind] || ''}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {/Server keys/.test(cur.how || '') && <button type="button" data-testid="wizard-keys" onClick={goKeys} style={main}>Open Server keys</button>}
              {cur.kind === 'check' && <button type="button" data-testid="wizard-done" disabled={busy} onClick={tick} style={/Server keys/.test(cur.how || '') ? btn : main}>✓ I did this</button>}
              {cur.kind !== 'check' && <button type="button" data-testid="wizard-recheck" disabled={busy} onClick={recheck} style={/Server keys/.test(cur.how || '') ? btn : main}>{busy ? 'Checking…' : '↻ Check again'}</button>}
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" data-testid="wizard-back" disabled={at === 0} onClick={function () { setErr(''); setAt(at - 1); }} style={Object.assign({}, btn, { flex: 1 }, at === 0 ? { opacity: .4 } : {})}>‹ Back</button>
                <button type="button" data-testid="wizard-skip" onClick={function () { setErr(''); skip(); }} style={Object.assign({}, btn, { flex: 1 })}>Skip for now ›</button>
              </div>
            </div>
          </div>
        )}

        {finished && (
          <div data-testid="wizard-finished" style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 18, fontWeight: 800 }}>{steps.length === 0 ? 'All done 🎉' : 'That’s every step for now'}</div>
            <div style={{ fontSize: 15, lineHeight: 1.5 }}>{steps.length === 0 ? 'Your launch checklist is complete.' : steps.length + ' step' + (steps.length > 1 ? 's are' : ' is') + ' still open. Skipped steps stay on the checklist in Admin.'}</div>
            {skips.length > 0 && steps.length > 0 && <button type="button" data-testid="wizard-unskip" onClick={unskip} style={main}>Go through skipped steps</button>}
            <button type="button" onClick={props.onClose} style={btn}>Close</button>
          </div>
        )}
      </div>
    </div>
  );
}
