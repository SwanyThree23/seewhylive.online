import React, { useEffect, useState } from 'react';
import { PLANS, forKit, getFocus } from '../templates.js';

// Show plan (rundown) for the host and co-hosts: the show's segments with a
// running timer. Shared through the server, so every crew device shows the
// same plan. Viewers never see it.
export var MAX_ITEMS = 20, TITLE_MAX = 60;

export function fmt(sec) {
  var s = Math.abs(Math.round(sec)), m = Math.floor(s / 60);
  return m + ':' + String(s % 60).padStart(2, '0');
}

// The plan's state, kept in step with the server (clock skew corrected).
export function useShowPlan(socket, enabled) {
  var [plan, setPlan] = useState({ items: [], cur: -1, startedAt: 0, skew: 0 });
  var [tick, setTick] = useState(0);
  useEffect(function () {
    if (!socket || !enabled) return undefined;
    var apply = function (st) { if (st && Array.isArray(st.items)) setPlan(Object.assign({}, st, { skew: (st.now || Date.now()) - Date.now() })); };
    socket.on('show-plan', apply);
    socket.emit('show-plan', { op: 'get' }, function (r) { if (r && r.plan) apply(r.plan); });
    return function () { socket.off('show-plan', apply); };
  }, [socket, enabled]);
  var running = plan.cur >= 0 && plan.items[plan.cur];
  useEffect(function () {
    if (!running) return undefined;
    var t = setInterval(function () { setTick(function (n) { return n + 1; }); }, 1000);
    return function () { clearInterval(t); };
  }, [running]);
  var left = running ? running.min * 60 - (Date.now() + plan.skew - plan.startedAt) / 1000 : 0;
  var send = function (msg, cb) {
    if (!socket) return;
    socket.emit('show-plan', msg, function (r) { if (cb) cb(r || {}); });
  };
  return { plan: plan, running: running, left: left, send: send, tick: tick };
}

// The strip under the stage header while a plan is running.
export function ShowPlanStrip({ sp, onOpen }) {
  if (!sp.running) return null;
  var over = sp.left < 0, soon = !over && sp.left <= 60;
  var nextItem = sp.plan.items[sp.plan.cur + 1];
  var col = over ? '#C2334D' : soon ? '#B26A00' : 'var(--text)';
  return (
    <div data-testid="show-plan-strip" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px 6px 12px', marginBottom: 10, borderRadius: 12, border: '1px solid ' + (over ? 'rgba(194,51,77,.5)' : 'rgba(var(--ink-rgb),.15)'), background: over ? 'rgba(194,51,77,.08)' : 'rgba(var(--ink-rgb),.04)' }}>
      <button type="button" onClick={onOpen} aria-label="Open show plan" style={{ flex: 1, minWidth: 0, background: 'none', border: 'none', padding: 0, textAlign: 'left', color: 'var(--text)', cursor: 'pointer' }}>
        <div style={{ fontSize: 14, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', contain: 'inline-size' }}>
          <span style={{ color: 'var(--muted)', fontWeight: 600 }}>{(sp.plan.cur + 1) + '/' + sp.plan.items.length + ' '}</span>{sp.running.t}
        </div>
        <div style={{ fontSize: 12, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', contain: 'inline-size' }}>{nextItem ? 'Next: ' + nextItem.t : 'Last part'}</div>
      </button>
      <span data-testid="show-plan-time" aria-live="off" style={{ fontVariantNumeric: 'tabular-nums', fontSize: 16, fontWeight: 800, color: col, whiteSpace: 'nowrap' }}>
        {over ? '+' + fmt(sp.left) : fmt(sp.left)}<span style={{ fontSize: 11, fontWeight: 600 }}>{over ? ' over' : ' left'}</span>
      </span>
      <button type="button" data-testid="show-plan-next" onClick={function () { sp.send({ op: 'next' }); }}
        style={{ minHeight: 36, padding: '0 12px', borderRadius: 18, border: 'none', background: 'var(--gold)', color: '#1a1206', fontWeight: 800, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' }}>
        {nextItem ? 'Next ›' : 'Finish'}
      </button>
    </div>
  );
}

function toRows(items) { return items.map(function (it) { return { t: it.t, min: String(it.min) }; }); }

export default function ShowPlanSheet({ sp, onClose, addToast }) {
  var plan = sp.plan;
  var [rows, setRows] = useState(function () { return toRows(plan.items); });
  var [saving, setSaving] = useState(false);
  var f = getFocus();
  var starters = forKit(PLANS, f && f.kit);
  var dirty = JSON.stringify(rows.map(function (r) { return [r.t.trim(), Number(r.min) || 0]; })) !== JSON.stringify(plan.items.map(function (i) { return [i.t, i.min]; }));
  var total = rows.reduce(function (a, r) { return a + (Number(r.min) || 0); }, 0);

  var setRow = function (i, k, v) { setRows(rows.map(function (r, j) { return j === i ? Object.assign({}, r, { [k]: v }) : r; })); };
  var move = function (i, d) { var j = i + d; if (j < 0 || j >= rows.length) return; var n = rows.slice(); var x = n[i]; n[i] = n[j]; n[j] = x; setRows(n); };
  var save = function (then) {
    setSaving(true);
    sp.send({ op: 'set', items: rows.map(function (r) { return { t: r.t, min: Number(r.min) || 5 }; }) }, function (r) {
      setSaving(false);
      if (r.error) { if (addToast) addToast(r.error, 'error'); return; }
      if (r.plan) setRows(toRows(r.plan.items));
      if (then) then(r.plan); else if (addToast) addToast('Show plan saved for your crew', 'success');
    });
  };
  var start = function (i) {
    var go = function () { sp.send({ op: 'go', idx: i }, function (r) { if (r.error && addToast) addToast(r.error, 'error'); else onClose(); }); };
    if (dirty) save(go); else go();
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="plan-title" data-testid="show-plan-sheet"
      onClick={function (e) { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(0,0,0,.5)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: 520, maxHeight: '88dvh', overflowY: 'auto', background: 'var(--bg)', color: 'var(--text)', borderRadius: '18px 18px 0 0', padding: '18px 18px calc(22px + env(safe-area-inset-bottom))', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 id="plan-title" style={{ margin: 0, fontSize: 20 }}>Show plan</h2>
          <button type="button" onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', fontSize: 24, color: 'var(--muted)', cursor: 'pointer', minWidth: 44, minHeight: 44 }}>×</button>
        </div>
        <div style={{ fontSize: 14, color: 'var(--muted)', margin: '2px 0 12px', lineHeight: 1.45 }}>The parts of your show, with a timer. Your co-hosts see the same plan; viewers don't.</div>

        {rows.length === 0 && (
          <div data-testid="plan-starters">
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Start from a plan</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              {starters.map(function (p) {
                return <button key={p.id} type="button" data-testid={'plan-tpl-' + p.id}
                  onClick={function () { setRows(p.items.map(function (x) { return { t: x[0], min: String(x[1]) }; })); }}
                  style={{ minHeight: 36, padding: '0 12px', borderRadius: 18, border: '1px solid rgba(var(--gold-rgb),.4)', background: 'rgba(var(--gold-rgb),.08)', color: 'var(--text)', fontSize: 13, cursor: 'pointer' }}>{p.label}</button>;
              })}
            </div>
          </div>
        )}

        {rows.map(function (r, i) {
          var live = plan.cur === i && !dirty;
          return (
            <div key={i} data-testid="plan-row" style={{ padding: '8px 0', borderTop: '1px solid rgba(var(--ink-rgb),.08)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 20, fontSize: 13, color: live ? 'var(--gold-ink)' : 'var(--muted)', fontWeight: 700, textAlign: 'right', flexShrink: 0 }}>{live ? '▶' : i + 1}</span>
                <input aria-label={'Part ' + (i + 1)} data-testid="plan-title" value={r.t} maxLength={TITLE_MAX} placeholder="What happens"
                  onChange={function (e) { setRow(i, 't', e.target.value); }}
                  style={{ flex: 1, minWidth: 0, minHeight: 40, padding: '0 10px', borderRadius: 10, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'var(--bg)', color: 'var(--text)', fontSize: 15 }} />
                <button type="button" aria-label={'Remove part ' + (i + 1)} onClick={function () { setRows(rows.filter(function (_, j) { return j !== i; })); }}
                  style={{ minWidth: 36, minHeight: 40, border: 'none', background: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 20, flexShrink: 0 }}>×</button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, paddingLeft: 26 }}>
                <input aria-label={'Minutes for part ' + (i + 1)} data-testid="plan-min" value={r.min} inputMode="numeric"
                  onChange={function (e) { setRow(i, 'min', e.target.value.replace(/[^0-9]/g, '').slice(0, 3)); }}
                  style={{ width: 48, minHeight: 36, padding: '0 6px', textAlign: 'center', borderRadius: 10, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'var(--bg)', color: 'var(--text)', fontSize: 15 }} />
                <span style={{ fontSize: 13, color: 'var(--muted)' }}>min</span>
                <span style={{ flex: 1 }} />
                <button type="button" aria-label={'Move part ' + (i + 1) + ' up'} onClick={function () { move(i, -1); }} disabled={i === 0}
                  style={{ minWidth: 36, minHeight: 36, borderRadius: 18, border: '1px solid rgba(var(--ink-rgb),.15)', background: 'transparent', color: 'var(--muted)', cursor: 'pointer', fontSize: 12, opacity: i === 0 ? .4 : 1 }}>▲</button>
                <button type="button" aria-label={'Move part ' + (i + 1) + ' down'} onClick={function () { move(i, 1); }} disabled={i === rows.length - 1}
                  style={{ minWidth: 36, minHeight: 36, borderRadius: 18, border: '1px solid rgba(var(--ink-rgb),.15)', background: 'transparent', color: 'var(--muted)', cursor: 'pointer', fontSize: 12, opacity: i === rows.length - 1 ? .4 : 1 }}>▼</button>
                <button type="button" aria-label={'Start part ' + (i + 1)} data-testid="plan-go" onClick={function () { start(i); }} disabled={saving || !r.t.trim()}
                  style={{ minHeight: 36, padding: '0 12px', borderRadius: 18, border: '1px solid rgba(var(--gold-rgb),.5)', background: live ? 'rgba(var(--gold-rgb),.15)' : 'transparent', color: 'var(--gold-ink)', cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>{live ? '↺ Restart' : '▶ Start here'}</button>
              </div>
            </div>
          );
        })}

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          {rows.length < MAX_ITEMS && <button type="button" data-testid="plan-add" onClick={function () { setRows(rows.concat([{ t: '', min: '5' }])); }}
            style={{ minHeight: 40, padding: '0 14px', borderRadius: 20, border: '1px dashed rgba(var(--ink-rgb),.3)', background: 'transparent', color: 'var(--text)', fontSize: 14, cursor: 'pointer' }}>+ Add a part</button>}
          {rows.length > 0 && <span style={{ fontSize: 13, color: 'var(--muted)' }}>About {total} min in all</span>}
        </div>

        {rows.length > 0 && (
          <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
            {plan.cur < 0 || dirty
              ? <button type="button" data-testid="plan-start" disabled={saving} onClick={function () { start(plan.cur >= 0 && !dirty ? plan.cur : 0); }}
                  style={{ flex: 1, minHeight: 46, borderRadius: 23, border: 'none', background: 'var(--gold)', color: '#1a1206', fontWeight: 800, fontSize: 15, cursor: 'pointer' }}>{plan.cur >= 0 ? 'Save and restart from part 1' : '▶ Start the show plan'}</button>
              : <button type="button" data-testid="plan-stop" onClick={function () { sp.send({ op: 'go', idx: -1 }); }}
                  style={{ flex: 1, minHeight: 46, borderRadius: 23, border: '1px solid rgba(var(--ink-rgb),.25)', background: 'transparent', color: 'var(--text)', fontWeight: 700, fontSize: 15, cursor: 'pointer' }}>Stop the timer</button>}
            {dirty && plan.items.length > 0 && <button type="button" disabled={saving} onClick={function () { save(); }}
              style={{ minHeight: 46, padding: '0 16px', borderRadius: 23, border: '1px solid rgba(var(--ink-rgb),.25)', background: 'transparent', color: 'var(--text)', fontWeight: 700, cursor: 'pointer' }}>Save only</button>}
          </div>
        )}
        {plan.items.length > 0 && <button type="button" data-testid="plan-clear" onClick={function () { setRows([]); sp.send({ op: 'set', items: [] }); }}
          style={{ marginTop: 12, background: 'none', border: 'none', color: 'var(--muted)', textDecoration: 'underline', fontSize: 13, cursor: 'pointer', padding: 0 }}>Clear the plan</button>}
      </div>
    </div>
  );
}
