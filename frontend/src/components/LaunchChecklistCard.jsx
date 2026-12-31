import React, { useEffect, useState } from 'react';
import TwoPhoneTest from './TwoPhoneTest.jsx';
import OwnerSetupWizard from './OwnerSetupWizard.jsx';

// Admin launch checklist (GET /api/admin/launch, lib/launchChecklist.js).
// Green: done. Amber: needs attention now. Grey: still to do.
// "Proof" items turn green by themselves the first time it really happens on
// this server; "check" items are ticked by an admin after testing.

function auth(extra) {
  var t = ''; try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  return Object.assign(t ? { Authorization: 'Bearer ' + t } : {}, extra || {});
}
var MARK = { ok: ['✓', '#2E8B57'], warn: ['!', '#D68910'], todo: ['○', 'var(--muted)'] };
var KIND = { auto: 'checked by the server', proof: 'turns green when it really happens', check: 'tick after you test it' };
var HIDDEN = { position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0,0,0,0)', whiteSpace: 'nowrap', border: 0 };
function when(ts) { return ts ? new Date(ts).toLocaleDateString() : ''; }

export default function LaunchChecklistCard() {
  var [data, setData] = useState(null);
  var [error, setError] = useState('');
  var [open, setOpen] = useState(null);
  // The step-by-step wizard. Opens by itself the first time an owner visits Admin with steps left.
  var [wizard, setWizard] = useState(false);
  var load = function() {
    fetch('/api/admin/launch', { headers: auth() })
      .then(function(r) { if (!r.ok) throw new Error('Could not load the checklist (' + r.status + ')'); return r.json(); })
      .then(function(d) { setData(d); setError(''); })
      .catch(function(e) { setError(e.message); });
  };
  useEffect(load, []);
  useEffect(function() {
    if (!data || data.done >= data.total) return;
    try { if (localStorage.getItem('sw_owner_wizard_seen')) return; localStorage.setItem('sw_owner_wizard_seen', '1'); } catch (e) { return; }
    setWizard(true);
  }, [data]);
  var tick = function(item) {
    fetch('/api/admin/launch/' + encodeURIComponent(item.id), { method: 'POST', headers: auth({ 'Content-Type': 'application/json' }), body: JSON.stringify({ done: !item.ticked }) })
      .then(function(r) { if (!r.ok) throw new Error('Could not save'); load(); })
      .catch(function(e) { setError(e.message); });
  };
  if (error && !data) return <div role="alert" data-testid="launch-error" style={{ fontSize: 13, color: '#C0392B', marginBottom: 12 }}>{error}</div>;
  if (!data) return null;
  var pct = Math.round(data.done / Math.max(1, data.total) * 100);
  var proofOk = data.groups.some(function(g) { return g.items.some(function(i) { return i.id === 'multi-camera' && i.state === 'ok'; }); });
  return (
    <div data-testid="launch-checklist" style={{ background: 'var(--surf)', border: '1px solid ' + (data.warnings ? 'rgba(214,137,16,.5)' : 'rgba(var(--gold-rgb),.25)'), borderRadius: 12, padding: 14, marginBottom: 12, fontFamily: "Inter,'DM Sans',system-ui,sans-serif" }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, letterSpacing: 1.5, color: 'var(--text)' }}>🚀 LAUNCH CHECKLIST</div>
        <div data-testid="launch-progress" style={{ whiteSpace: 'nowrap', fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{data.done} of {data.total} done</div>
      </div>
      <div style={{ height: 6, borderRadius: 3, background: 'rgba(127,127,127,.2)', margin: '8px 0 4px', overflow: 'hidden' }}>
        <div style={{ width: pct + '%', height: '100%', background: '#2E8B57' }} />
      </div>
      {wizard && <OwnerSetupWizard onClose={function() { setWizard(false); load(); }} onChange={load} />}
      {data.done < data.total && (
        <button type="button" data-testid="wizard-open" onClick={function() { setWizard(true); }}
          style={{ width: '100%', minHeight: 48, margin: '8px 0 4px', borderRadius: 12, border: 'none', background: 'var(--gold)', color: '#1a1206', fontWeight: 800, fontSize: 15, cursor: 'pointer', fontFamily: "Inter,'DM Sans',system-ui,sans-serif" }}>
          ▶ Set up step by step ({data.total - data.done} left)
        </button>
      )}
      {data.warnings > 0 && <div style={{ fontSize: 13, color: '#B9770E', margin: '6px 0' }}>{data.warnings} item{data.warnings > 1 ? 's need' : ' needs'} attention now (marked !).</div>}
      {error && <div role="alert" style={{ fontSize: 13, color: '#C0392B' }}>{error}</div>}
      {data.groups.map(function(g) {
        return (
          <div key={g.title} style={{ marginTop: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 4 }}>{g.title}</div>
            {g.items.map(function(i) {
              var m = MARK[i.state] || MARK.todo;
              var isOpen = open === i.id;
              var sub = i.kind === 'proof' && i.state === 'ok' ? 'First ' + when(i.firstAt) + (i.best > 1 ? ' · up to ' + i.best + ' cameras' : '') + ' · last ' + when(i.lastAt)
                : i.kind === 'check' && i.ticked ? 'Ticked by ' + (i.by || 'admin') + ' · ' + when(i.at)
                : i.auto ? 'Confirmed by the server' : i.optional ? 'Optional for now' : '';
              return (
                <div key={i.id} data-testid={'launch-item-' + i.id} style={{ borderTop: '1px solid rgba(127,127,127,.15)', padding: '6px 0' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44 }}>
                    <span aria-hidden="true" style={{ width: 24, height: 24, flex: '0 0 24px', borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 13, color: i.state === 'todo' ? m[1] : '#fff', background: i.state === 'todo' ? 'transparent' : m[1], border: '2px solid ' + m[1] }}>{m[0]}</span>
                    <button type="button" onClick={function() { setOpen(isOpen ? null : i.id); }} aria-expanded={isOpen}
                      style={{ flex: 1, minWidth: 0, textAlign: 'left', background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'var(--text)', font: 'inherit' }}>
                      <div style={{ fontSize: 14, lineHeight: 1.35 }}><span style={HIDDEN}>{i.state === 'ok' ? 'Done: ' : i.state === 'warn' ? 'Needs attention: ' : 'To do: '}</span>{i.label}</div>
                      {sub && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{sub}</div>}
                    </button>
                    {i.kind === 'check' && !i.auto && (
                      <button type="button" data-testid={'launch-tick-' + i.id} onClick={function() { tick(i); }}
                        style={{ minHeight: 44, padding: '0 12px', borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.35)', background: i.ticked ? 'transparent' : 'var(--gold)', color: i.ticked ? 'var(--text)' : 'var(--on-gold)', fontWeight: 600, fontSize: 13, cursor: 'pointer', flex: '0 0 auto' }}>
                        {i.ticked ? 'Undo' : 'Mark done'}
                      </button>
                    )}
                  </div>
                  {isOpen && (
                    <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.5, padding: '2px 0 6px 34px' }}>
                      {i.how ? <div style={{ color: 'var(--text)' }}>{i.how}</div> : <div>Nothing to do.</div>}
                      <div style={{ fontSize: 12, marginTop: 2 }}>This one is {KIND[i.kind] || KIND.auto}.</div>
                      {i.id === 'two-phone-test' && <TwoPhoneTest proofOk={proofOk} onRefresh={load} />}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
      <button type="button" onClick={load} style={{ marginTop: 10, minHeight: 44, width: '100%', borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'transparent', color: 'var(--text)', fontSize: 14, cursor: 'pointer' }}>Check again</button>
    </div>
  );
}
