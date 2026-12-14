/* Overview card: this month's goals and progress (server/lib/workspaceGoals.js).
   Each bar has a pace tick where you'd be if progress were even through the
   month; the status is in words and an icon, never colour alone. */
import React, { useEffect, useState, useCallback } from 'react';
import { api, ui } from '../components/growth/api.js';
import { GOAL_METRICS, GOAL_LABEL, fmtGoal, goalStatus, goalsFromForm, errorText } from './model.js';

var ICON = { done: '✓', on_track: '↗', behind: '!', missed: '–' };
var TONE = { done: 'var(--gold-ink)', on_track: 'var(--text)', behind: '#C0392B', missed: 'var(--muted)' };

export default function Goals(props) {
  var slug = props.slug;
  var [data, setData] = useState(null);
  var [error, setError] = useState(null);
  var [editing, setEditing] = useState(false);
  var [form, setForm] = useState({});
  var [busy, setBusy] = useState(false);

  var load = useCallback(function () {
    api('/w/' + slug + '/goals?tz=' + new Date().getTimezoneOffset()).then(setData, setError);
  }, [slug]);
  useEffect(load, [load]);

  if (error) return <p role="alert" style={{ color: '#C0392B', fontSize: 13 }}>{errorText(error)}</p>;
  if (!data) return <p style={ui.note}>Loading…</p>;

  var metrics = GOAL_METRICS.filter(function (k) { return k in data.totals; });
  var set = metrics.filter(function (k) { return data.goals[k] > 0; });
  var monthName = new Date(+data.month.slice(0, 4), +data.month.slice(5, 7) - 1, 1).toLocaleDateString(undefined, { month: 'long' });

  function startEdit() {
    var f = {};
    metrics.forEach(function (k) { var g = data.goals[k]; f[k] = g ? (k === 'earningsCents' ? String(g / 100) : String(g)) : ''; });
    setForm(f); setEditing(true); setError(null);
  }
  function save(e) {
    e.preventDefault();
    setBusy(true);
    api('/w/' + slug + '/goals', { method: 'PUT', body: { goals: goalsFromForm(form) } }).then(function () {
      setBusy(false); setEditing(false); props.say && props.say('Goals saved'); load();
    }, function (err) { setBusy(false); props.say && props.say(errorText(err)); });
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <h2 style={Object.assign({}, ui.h2, { margin: 0, flex: 1 })}>Goals for {monthName}</h2>
        {data.canEdit && !editing && <button type="button" style={Object.assign({}, ui.ghost, { padding: '6px 12px', minHeight: 36 })} onClick={startEdit}>{set.length ? 'Edit' : 'Set goals'}</button>}
      </div>

      {editing ? (
        <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p style={Object.assign({}, ui.note, { margin: 0 })}>Monthly targets. Leave a box empty for no goal.</p>
          <div style={ui.grid(150)}>
            {metrics.map(function (k) {
              return (
                <div key={k}>
                  <label style={ui.label} htmlFor={'goal-' + k}>{GOAL_LABEL[k]}{k === 'earningsCents' ? ' ($)' : ''}</label>
                  <input id={'goal-' + k} type="number" inputMode="decimal" min="0" step={k === 'earningsCents' ? '0.01' : k === 'hoursStreamed' || k === 'watchHours' ? '0.5' : '1'}
                    style={ui.input} value={form[k]} onChange={function (e) { var v = e.target.value; setForm(function (f) { var n = Object.assign({}, f); n[k] = v; return n; }); }} />
                </div>
              );
            })}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" style={ui.btn} disabled={busy}>{busy ? 'Saving…' : 'Save goals'}</button>
            <button type="button" style={ui.ghost} onClick={function () { setEditing(false); }}>Cancel</button>
          </div>
        </form>
      ) : !set.length ? (
        <p style={Object.assign({}, ui.note, { margin: 0 })}>{data.canEdit ? 'Set a few monthly targets, like streams or new follows, and track them here.' : 'No goals set yet.'}</p>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {set.map(function (k) {
            var st = goalStatus(data.totals[k], data.goals[k], data.elapsed);
            return (
              <li key={k}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 14 }}>
                  <span style={{ fontWeight: 600 }}>{GOAL_LABEL[k]}</span>
                  <span style={{ marginLeft: 'auto', fontVariantNumeric: 'tabular-nums' }}><strong>{fmtGoal(k, data.totals[k])}</strong><span style={{ color: 'var(--muted)' }}> / {fmtGoal(k, data.goals[k])}</span></span>
                </div>
                <div role="progressbar" aria-label={GOAL_LABEL[k]} aria-valuemin={0} aria-valuemax={100} aria-valuenow={st.pct} aria-valuetext={st.pct + '%, ' + st.text}
                  style={{ position: 'relative', height: 8, borderRadius: 8, background: 'rgba(var(--ink-rgb),.08)', margin: '6px 0 4px' }}>
                  <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: st.pct + '%', borderRadius: 8, background: st.state === 'behind' ? '#C0392B' : 'var(--gold)' }} />
                  {data.elapsed > 0 && data.elapsed < 1 && st.state !== 'done' && (
                    <span title="Even pace for today" aria-hidden="true" style={{ position: 'absolute', top: -3, bottom: -3, left: 'calc(' + (data.elapsed * 100) + '% - 1px)', width: 2, borderRadius: 2, background: 'var(--text)', opacity: .55 }} />
                  )}
                </div>
                <div style={{ fontSize: 12, fontWeight: 600, color: TONE[st.state] }}>
                  <span aria-hidden="true">{ICON[st.state]} </span>{st.text}{st.state === 'behind' ? ' · ' + fmtGoal(k, st.left) + ' to go' : ''}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
