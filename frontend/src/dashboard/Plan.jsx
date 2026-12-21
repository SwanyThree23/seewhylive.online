/* Team dashboard → Plan: what the team is making, from idea to published.
   Board (one column per stage), Calendar (by due date) and a "Needs you now"
   strip on top. Everyone on the team sees it; editors and up change it. The
   server checks every call (server/routes/workspaces.js, lib/contentPlan.js). */
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { api, ui } from '../components/growth/api.js';
import {
  STAGES, STAGE_LABEL, KINDS, KIND_LABEL, KIND_ICON, planToday, monthGrid, stageStep,
  isOverdue, dateToMs, msToDate, startOfDay, checklistText, errorText,
} from './model.js';
import SwSelect from '../components/SwSelect.jsx';

var VIEW_KEY = 'seewhy.dash.planview';

function fmtDue(ms) {
  if (ms == null) return '';
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function initials(m) {
  var n = String((m && (m.display_name || m.username)) || '?').trim();
  var p = n.split(/\s+/).filter(Boolean);
  return ((p[0] || '?')[0] + (p[1] ? p[1][0] : '')).toUpperCase();
}

function Avatar(props) {
  var m = props.member;
  if (!m) return null;
  return (
    <span title={m.display_name || m.username} aria-label={'Assigned to ' + (m.display_name || m.username)}
      style={{ width: 24, height: 24, borderRadius: 24, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 800, background: 'rgba(var(--gold-rgb),.2)', color: 'var(--gold-ink)' }}>
      {initials(m)}
    </span>
  );
}

function DueChip(props) {
  var it = props.item;
  if (it.due_at == null) return null;
  var late = isOverdue(it, props.now);
  return (
    <span style={{ fontSize: 12, fontWeight: 600, color: late ? '#C0392B' : 'var(--muted)' }}>
      {late ? 'Overdue · ' : 'Due '}{fmtDue(it.due_at)}
    </span>
  );
}

function ItemCard(props) {
  var it = props.item;
  var back = stageStep(it.stage, -1), fwd = stageStep(it.stage, 1);
  var steps = checklistText(it.checklist);
  var arrow = { minWidth: 36, minHeight: 36, borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.15)', background: 'transparent', color: 'var(--text)', cursor: 'pointer', fontSize: 14 };
  return (
    <div style={{ background: 'var(--card)', border: '1px solid rgba(var(--ink-rgb),.1)', borderRadius: 12, padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <button type="button" onClick={function () { props.onOpen(it); }}
        style={{ all: 'unset', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 4 }} aria-label={'Open ' + it.title}>
        <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', letterSpacing: '.04em' }}>
          <span aria-hidden="true">{KIND_ICON[it.kind]} </span>{KIND_LABEL[it.kind].toUpperCase()}
        </span>
        <span style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.3, color: 'var(--text)', wordBreak: 'break-word' }}>{it.title}</span>
      </button>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <DueChip item={it} now={props.now} />
        {steps && <span style={{ fontSize: 12, color: 'var(--muted)' }} aria-label={steps + ' steps done'}>☑ {steps}</span>}
        <span style={{ flex: 1 }} />
        <Avatar member={props.assignee} />
      </div>
      {props.canEdit && (
        <div style={{ display: 'flex', gap: 6 }}>
          {back && <button type="button" style={arrow} aria-label={'Move back to ' + STAGE_LABEL[back]} title={'Back to ' + STAGE_LABEL[back]} onClick={function () { props.onMove(it, back); }}>◀</button>}
          <span style={{ flex: 1 }} />
          {fwd && <button type="button" style={arrow} aria-label={'Move to ' + STAGE_LABEL[fwd]} title={'Move to ' + STAGE_LABEL[fwd]} onClick={function () { props.onMove(it, fwd); }}>▶</button>}
        </div>
      )}
    </div>
  );
}

function Board(props) {
  return (
    <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 8, alignItems: 'flex-start' }}>
      {STAGES.map(function (st) {
        var col = props.items.filter(function (i) { return i.stage === st; });
        return (
          <section key={st} aria-label={STAGE_LABEL[st]} style={{ flex: '0 0 220px', background: 'rgba(var(--ink-rgb),.035)', borderRadius: 14, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h3 style={{ margin: '2px 4px 2px', fontSize: 13, fontWeight: 700, display: 'flex', justifyContent: 'space-between' }}>
              <span>{STAGE_LABEL[st]}</span><span style={{ color: 'var(--muted)', fontWeight: 600 }}>{col.length}</span>
            </h3>
            {col.map(function (it) {
              return <ItemCard key={it.id} item={it} now={props.now} canEdit={props.canEdit} assignee={props.memberById[it.assignee_id]} onOpen={props.onOpen} onMove={props.onMove} />;
            })}
            {props.canEdit && (st === 'idea' || !col.length) && (
              <button type="button" onClick={function () { props.onNew(st); }}
                style={{ minHeight: 40, borderRadius: 10, border: '1px dashed rgba(var(--ink-rgb),.22)', background: 'transparent', color: 'var(--muted)', cursor: 'pointer', fontSize: 13 }}>+ Add</button>
            )}
          </section>
        );
      })}
    </div>
  );
}

var DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function Calendar(props) {
  var [cursor, setCursor] = useState(function () { var d = new Date(props.now); return { y: d.getFullYear(), m: d.getMonth() }; });
  var weeks = monthGrid(cursor.y, cursor.m, props.items);
  var today = startOfDay(props.now);
  var title = new Date(cursor.y, cursor.m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  function shift(n) { var d = new Date(cursor.y, cursor.m + n, 1); setCursor({ y: d.getFullYear(), m: d.getMonth() }); }
  var undated = props.items.filter(function (i) { return i.due_at == null && i.stage !== 'published'; });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button type="button" style={Object.assign({}, ui.ghost, { padding: '8px 12px' })} aria-label="Previous month" onClick={function () { shift(-1); }}>‹</button>
        <h2 style={Object.assign({}, ui.h2, { margin: 0, minWidth: 170, textAlign: 'center' })} aria-live="polite">{title}</h2>
        <button type="button" style={Object.assign({}, ui.ghost, { padding: '8px 12px' })} aria-label="Next month" onClick={function () { shift(1); }}>›</button>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', minWidth: 640, borderCollapse: 'separate', borderSpacing: 4, tableLayout: 'fixed' }}>
          <thead><tr>{DOW.map(function (d) { return <th key={d} style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600, padding: 4 }}>{d}</th>; })}</tr></thead>
          <tbody>{weeks.map(function (w, wi) {
            return (
              <tr key={wi}>{w.map(function (day) {
                var isToday = day.ms === today;
                return (
                  <td key={day.ms} style={{ verticalAlign: 'top', height: 92, padding: 6, borderRadius: 10, background: day.inMonth ? 'rgba(var(--ink-rgb),.035)' : 'transparent', border: isToday ? '2px solid var(--gold)' : '1px solid rgba(var(--ink-rgb),.06)' }}>
                    <div style={{ fontSize: 12, fontWeight: isToday ? 800 : 600, color: day.inMonth ? 'var(--text)' : 'var(--dim)', marginBottom: 4 }}>{new Date(day.ms).getDate()}</div>
                    {day.items.slice(0, 3).map(function (it) {
                      var late = isOverdue(it, props.now);
                      return (
                        <button key={it.id} type="button" onClick={function () { props.onOpen(it); }} title={it.title + ' · ' + STAGE_LABEL[it.stage]}
                          style={{ display: 'block', width: '100%', textAlign: 'left', marginBottom: 3, padding: '3px 6px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                            background: it.stage === 'published' ? 'rgba(var(--ink-rgb),.07)' : late ? 'rgba(192,57,43,.14)' : 'rgba(var(--gold-rgb),.18)',
                            color: it.stage === 'published' ? 'var(--muted)' : late ? '#C0392B' : 'var(--gold-ink)', textDecoration: it.stage === 'published' ? 'line-through' : 'none' }}>
                          <span aria-hidden="true">{KIND_ICON[it.kind]} </span>{it.title}
                        </button>
                      );
                    })}
                    {day.items.length > 3 && <div style={{ fontSize: 11, color: 'var(--muted)' }}>+{day.items.length - 3} more</div>}
                  </td>
                );
              })}</tr>
            );
          })}</tbody>
        </table>
      </div>
      {undated.length > 0 && (
        <p style={ui.note}>{undated.length} open {undated.length === 1 ? 'item has' : 'items have'} no date yet. Find {undated.length === 1 ? 'it' : 'them'} on the board.</p>
      )}
    </div>
  );
}

function NowStrip(props) {
  var t = props.today;
  var groups = [
    ['Overdue', t.overdue, '#C0392B'],
    ['Due today', t.today, null],
    ['Next 7 days', t.week, null],
    ['Waiting for review', t.review, null],
  ];
  if (props.showMine) groups.push(['Assigned to you', t.mine, null]);
  return (
    <div style={ui.grid(180)}>
      {groups.map(function (g) {
        return (
          <div key={g[0]} style={Object.assign({}, ui.card, { padding: 14 })}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
              <span style={ui.note}>{g[0]}</span>
              <span style={{ marginLeft: 'auto', fontSize: 20, fontWeight: 800, color: g[1].length && g[2] ? g[2] : 'var(--text)' }}>{g[1].length}</span>
            </div>
            {g[1].slice(0, 3).map(function (it) {
              return (
                <button key={it.id} type="button" onClick={function () { props.onOpen(it); }}
                  style={{ display: 'block', width: '100%', textAlign: 'left', marginTop: 6, padding: 0, border: 'none', background: 'transparent', color: 'var(--text)', cursor: 'pointer', fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  <span aria-hidden="true" style={{ color: 'var(--muted)' }}>{KIND_ICON[it.kind]} </span>{it.title}
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function Editor(props) {
  var it = props.item;
  var isNew = !it.id;
  var ro = !props.canEdit;
  var [f, setF] = useState(function () {
    return { title: it.title || '', kind: it.kind || 'video', stage: it.stage || 'idea', due: msToDate(it.due_at), assignee_id: it.assignee_id || '', link: it.link || '', notes: it.notes || '', checklist: (it.checklist || []).slice() };
  });
  var [step, setStep] = useState('');
  var [busy, setBusy] = useState(false);
  var [error, setError] = useState(null);
  var first = useRef(null);
  useEffect(function () { if (first.current) first.current.focus(); }, []);
  useEffect(function () {
    function onKey(e) { if (e.key === 'Escape') props.onClose(); }
    window.addEventListener('keydown', onKey);
    return function () { window.removeEventListener('keydown', onKey); };
  }, [props]);

  function set(k, v) { setF(function (o) { var n = Object.assign({}, o); n[k] = v; return n; }); }
  function addStep() {
    var t = step.trim();
    if (!t || f.checklist.length >= 20) return;
    set('checklist', f.checklist.concat([{ text: t, done: false }])); setStep('');
  }

  function save(e) {
    e.preventDefault();
    setBusy(true); setError(null);
    var body = { title: f.title, kind: f.kind, stage: f.stage, due_at: dateToMs(f.due), assignee_id: f.assignee_id || null, link: f.link.trim() || null, notes: f.notes, checklist: f.checklist };
    var p = isNew ? api('/w/' + props.slug + '/plan', { method: 'POST', body: body }) : api('/w/' + props.slug + '/plan/' + it.id, { method: 'PATCH', body: body });
    p.then(function (r) { props.onSaved(r.item, isNew); }, function (err) { setBusy(false); setError(err); });
  }

  function remove() {
    if (!window.confirm('Remove “' + it.title + '” from the plan?')) return;
    setBusy(true);
    api('/w/' + props.slug + '/plan/' + it.id, { method: 'DELETE' }).then(function () { props.onRemoved(it); }, function (err) { setBusy(false); setError(err); });
  }

  var field = function (label, id, el) {
    return <div><label style={ui.label} htmlFor={id}>{label}</label>{el}</div>;
  };
  return (
    <div role="presentation" onClick={function (e) { if (e.target === e.currentTarget) props.onClose(); }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 40, display: 'flex', justifyContent: 'flex-end' }}>
      <form role="dialog" aria-modal="true" aria-label={isNew ? 'New plan item' : it.title} onSubmit={save}
        style={{ width: 'min(460px, 100%)', height: '100%', overflowY: 'auto', background: 'var(--bg)', color: 'var(--text)', padding: 20, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <h2 style={Object.assign({}, ui.h2, { margin: 0, flex: 1 })}>{isNew ? 'New item' : ro ? 'Plan item' : 'Edit item'}</h2>
          <button type="button" aria-label="Close" style={Object.assign({}, ui.ghost, { padding: '8px 12px' })} onClick={props.onClose}>✕</button>
        </div>
        {field('Title', 'pi-title', <input id="pi-title" ref={first} style={ui.input} value={f.title} maxLength={140} required readOnly={ro} onChange={function (e) { set('title', e.target.value); }} />)}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {field('Type', 'pi-kind', <SwSelect id="pi-kind" style={ui.input} value={f.kind} disabled={ro} onChange={function (e) { set('kind', e.target.value); }}>{KINDS.map(function (k) { return <option key={k} value={k}>{KIND_LABEL[k]}</option>; })}</SwSelect>)}
          {field('Stage', 'pi-stage', <SwSelect id="pi-stage" style={ui.input} value={f.stage} disabled={ro} onChange={function (e) { set('stage', e.target.value); }}>{STAGES.map(function (s) { return <option key={s} value={s}>{STAGE_LABEL[s]}</option>; })}</SwSelect>)}
          {field('Due', 'pi-due', <input id="pi-due" type="date" style={ui.input} value={f.due} readOnly={ro} onChange={function (e) { set('due', e.target.value); }} />)}
          {field('Assigned to', 'pi-who', <SwSelect id="pi-who" style={ui.input} value={f.assignee_id} disabled={ro} onChange={function (e) { set('assignee_id', e.target.value); }}>
            <option value="">Nobody yet</option>
            {props.members.map(function (m) { return <option key={m.user_id} value={m.user_id}>{m.display_name || m.username}</option>; })}
          </SwSelect>)}
        </div>
        {field('Checklist', 'pi-step', (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {f.checklist.map(function (c, i) {
              return (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 36 }}>
                  <input type="checkbox" id={'pi-c' + i} checked={c.done} disabled={ro} style={{ width: 18, height: 18 }}
                    onChange={function () { set('checklist', f.checklist.map(function (x, j) { return j === i ? { text: x.text, done: !x.done } : x; })); }} />
                  <label htmlFor={'pi-c' + i} style={{ flex: 1, fontSize: 14, textDecoration: c.done ? 'line-through' : 'none', color: c.done ? 'var(--muted)' : 'var(--text)' }}>{c.text}</label>
                  {!ro && <button type="button" aria-label={'Remove step ' + c.text} style={{ border: 'none', background: 'transparent', color: 'var(--muted)', cursor: 'pointer', minWidth: 32, minHeight: 32 }}
                    onClick={function () { set('checklist', f.checklist.filter(function (_x, j) { return j !== i; })); }}>✕</button>}
                </div>
              );
            })}
            {!ro && f.checklist.length < 20 && (
              <div style={{ display: 'flex', gap: 6 }}>
                <input id="pi-step" style={ui.input} value={step} maxLength={140} placeholder="Add a step, like “Record voiceover”"
                  onChange={function (e) { setStep(e.target.value); }} onKeyDown={function (e) { if (e.key === 'Enter') { e.preventDefault(); addStep(); } }} />
                <button type="button" style={ui.ghost} onClick={addStep} disabled={!step.trim()}>Add</button>
              </div>
            )}
            {ro && !f.checklist.length && <span style={ui.note}>No steps.</span>}
          </div>
        ))}
        {field('Link (script, draft or final file)', 'pi-link', <input id="pi-link" type="url" inputMode="url" style={ui.input} value={f.link} maxLength={500} placeholder="https://" readOnly={ro} onChange={function (e) { set('link', e.target.value); }} />)}
        {ro && f.link && /^https:\/\//.test(f.link) && <a href={f.link} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13 }}>Open link ↗</a>}
        {field('Notes', 'pi-notes', <textarea id="pi-notes" style={Object.assign({}, ui.input, { minHeight: 110, resize: 'vertical' })} value={f.notes} maxLength={2000} readOnly={ro} onChange={function (e) { set('notes', e.target.value); }} />)}
        {error && <p role="alert" style={{ color: '#C0392B', fontSize: 13, margin: 0 }}>{errorText(error)}</p>}
        {!ro && (
          <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
            <button type="submit" style={ui.btn} disabled={busy || !f.title.trim()}>{busy ? 'Saving…' : isNew ? 'Add to plan' : 'Save'}</button>
            <button type="button" style={ui.ghost} onClick={props.onClose}>Cancel</button>
            <span style={{ flex: 1 }} />
            {!isNew && <button type="button" style={Object.assign({}, ui.ghost, { color: '#C0392B' })} onClick={remove} disabled={busy}>Remove</button>}
          </div>
        )}
      </form>
    </div>
  );
}

export default function Plan(props) {
  var slug = props.slug;
  var [items, setItems] = useState(null);
  var [canEdit, setCanEdit] = useState(false);
  var [members, setMembers] = useState([]);
  var [error, setError] = useState(null);
  var [open, setOpen] = useState(null);
  var [view, setView] = useState(function () { try { return localStorage.getItem(VIEW_KEY) === 'calendar' ? 'calendar' : 'board'; } catch (e) { return 'board'; } });
  var now = Date.now();

  var load = useCallback(function () {
    api('/w/' + slug + '/plan').then(function (r) { setItems(r.items || []); setCanEdit(!!r.canEdit); }, setError);
    api('/w/' + slug + '/members').then(function (r) { setMembers(r.members || []); }, function () {});
  }, [slug]);
  useEffect(load, [load]);

  function pickView(v) { setView(v); try { localStorage.setItem(VIEW_KEY, v); } catch (e) {} }

  function move(it, stage) {
    var prev = items;
    setItems(items.map(function (x) { return x.id === it.id ? Object.assign({}, x, { stage: stage }) : x; }));
    api('/w/' + slug + '/plan/' + it.id, { method: 'PATCH', body: { stage: stage } }).then(function () {
      props.say('Moved to ' + STAGE_LABEL[stage]);
    }, function (err) { setItems(prev); props.say(errorText(err)); });
  }

  if (error) return <div><h1 style={ui.h1}>Plan</h1><p role="alert" style={{ color: '#C0392B', fontSize: 13 }}>{errorText(error)}</p></div>;
  if (!items) return <p style={ui.sub}>Loading…</p>;

  var memberById = {};
  members.forEach(function (m) { memberById[m.user_id] = m; });
  var today = planToday(items, now, props.me.user_id);
  var showMine = members.length > 1;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <h1 style={ui.h1}>Plan</h1>
          <p style={ui.sub}>What {props.me.workspace.name} is making, from idea to published.{canEdit ? '' : ' You can view it; editors and up make changes.'}</p>
        </div>
        <div role="group" aria-label="View" style={{ display: 'flex', gap: 6 }}>
          <button type="button" style={ui.pill(view === 'board')} aria-pressed={view === 'board'} onClick={function () { pickView('board'); }}>Board</button>
          <button type="button" style={ui.pill(view === 'calendar')} aria-pressed={view === 'calendar'} onClick={function () { pickView('calendar'); }}>Calendar</button>
        </div>
        {canEdit && <button type="button" style={ui.btn} onClick={function () { setOpen({ stage: 'idea' }); }}>+ New item</button>}
      </div>

      {items.length > 0 && <NowStrip today={today} showMine={showMine} onOpen={setOpen} />}

      {!items.length ? (
        <div style={Object.assign({}, ui.card, { textAlign: 'center', padding: 32 })}>
          <h2 style={ui.h2}>Nothing planned yet</h2>
          <p style={ui.sub}>Add your next stream, video or post. Give it a date and it shows on the calendar; move it along as it’s scripted, shot, edited and approved.</p>
          {canEdit && <button type="button" style={Object.assign({}, ui.btn, { marginTop: 12 })} onClick={function () { setOpen({ stage: 'idea' }); }}>+ Add the first item</button>}
        </div>
      ) : view === 'board' ? (
        <Board items={items} now={now} canEdit={canEdit} memberById={memberById} onOpen={setOpen} onMove={move} onNew={function (st) { setOpen({ stage: st }); }} />
      ) : (
        <Calendar items={items} now={now} onOpen={setOpen} />
      )}

      {open && (
        <Editor item={open} slug={slug} canEdit={canEdit} members={members}
          onClose={function () { setOpen(null); }}
          onSaved={function (item, isNew) {
            setItems(isNew ? items.concat([item]) : items.map(function (x) { return x.id === item.id ? item : x; }));
            setOpen(null); props.say(isNew ? 'Added to the plan' : 'Saved');
          }}
          onRemoved={function (item) { setItems(items.filter(function (x) { return x.id !== item.id; })); setOpen(null); props.say('Removed'); }} />
      )}
    </div>
  );
}

/* Overview card: what needs doing now, linking to the Plan section. */
export function PlanSummary(props) {
  var [items, setItems] = useState(null);
  useEffect(function () {
    var stop = false;
    api('/w/' + props.slug + '/plan').then(function (r) { if (!stop) setItems(r.items || []); }, function () { if (!stop) setItems([]); });
    return function () { stop = true; };
  }, [props.slug]);
  if (!items) return <p style={ui.note}>Loading…</p>;
  if (!items.length) return <p style={ui.note}>Nothing planned yet. <a href={props.planHref} onClick={props.onGo}>Start a plan</a>.</p>;
  var t = planToday(items, Date.now(), props.myId);
  var list = t.overdue.concat(t.today, t.review.filter(function (i) { return t.overdue.indexOf(i) === -1 && t.today.indexOf(i) === -1; })).slice(0, 5);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <p style={Object.assign({}, ui.note, { margin: 0 })}>
        {t.overdue.length} overdue · {t.today.length} due today · {t.week.length} in the next 7 days · {t.review.length} waiting for review
      </p>
      {list.map(function (it) {
        var late = isOverdue(it, Date.now());
        return (
          <div key={it.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
            <span aria-hidden="true" style={{ color: 'var(--muted)', width: 16 }}>{KIND_ICON[it.kind]}</span>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.title}</span>
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>{STAGE_LABEL[it.stage]}</span>
            {it.due_at != null && <span style={{ fontSize: 12, fontWeight: 600, color: late ? '#C0392B' : 'var(--muted)' }}>{late ? 'Overdue ' : ''}{fmtDue(it.due_at)}</span>}
          </div>
        );
      })}
      <a href={props.planHref} onClick={props.onGo} style={{ fontSize: 13 }}>Open the plan →</a>
    </div>
  );
}
