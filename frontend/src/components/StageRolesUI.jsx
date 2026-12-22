import React, { useState, useEffect } from 'react';
import { ROLE_INFO, LEGEND_ORDER, roleDiff, auditPhrase } from '../stageRoles.js';

var MONO = "'DM Mono',monospace";

function ago(at) {
  var d = Math.max(0, Math.floor((Date.now() - at) / 1000));
  if (d < 45) return 'just now';
  if (d < 3600) return Math.max(1, Math.round(d / 60)) + 'm ago';
  return Math.round(d / 3600) + 'h ago';
}

// "Who can do what": every stage tier and its powers. Your own tier is marked.
export function RolesLegend(props) {
  var [open, setOpen] = useState(false);
  var mine = props.myRole === 'owner' || props.myRole === 'admin' ? 'host' : props.myRole;
  return (
    <div data-testid="roles-legend" style={{ marginBottom: 10 }}>
      <button data-testid="roles-legend-toggle" onClick={function() { setOpen(!open); }} aria-expanded={open}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'transparent', border: '1px solid rgba(var(--ink-rgb),.15)', borderRadius: 999, padding: '0 12px', minHeight: 32, color: 'var(--muted)', fontFamily: MONO, fontSize: 10, fontWeight: 700, letterSpacing: .5, cursor: 'pointer' }}>
        ⓘ STAGE ROLES {ROLE_INFO[mine] ? '· YOU: ' + ROLE_INFO[mine].label.toUpperCase() : ''} {open ? '▴' : '▾'}
      </button>
      {open && (
        <div style={{ marginTop: 8, display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(210px,1fr))', gap: 8 }}>
          {LEGEND_ORDER.map(function(r) {
            var info = ROLE_INFO[r];
            var me = r === mine;
            return (
              <div key={r} data-testid={'legend-' + r} style={{ background: 'var(--surf)', border: '1px solid ' + (me ? 'rgba(var(--gold-rgb),.6)' : 'rgba(var(--ink-rgb),.08)'), borderRadius: 10, padding: '10px 12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span aria-hidden="true">{info.icon}</span>
                  <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--text)' }}>{info.label}</span>
                  {me && <span style={{ marginLeft: 'auto', fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--gold-ink)', letterSpacing: 1 }}>YOU</span>}
                </div>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 4 }}>{info.blurb}</div>
                <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12, color: 'var(--text)', lineHeight: 1.45 }}>
                  {info.powers.map(function(p) { return <li key={p.id}>{p.label}</li>; })}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Confirm a co-host hand-off: who gains and who loses which controls.
// props: name, fromRole, toRole, actorRole, onConfirm, onCancel
export function HandoffSheet(props) {
  var d = roleDiff(props.fromRole || 'guest', props.toRole);
  var up = props.toRole === 'cohost';
  var actorIsHost = props.actorRole === 'host' || props.actorRole === 'owner' || props.actorRole === 'admin';
  var list = function(items, sign, color) {
    return (
      <ul style={{ margin: '4px 0 0', paddingLeft: 0, listStyle: 'none', fontSize: 14, lineHeight: 1.5 }}>
        {items.map(function(p) { return <li key={p.id} style={{ color: 'var(--text)' }}><span aria-hidden="true" style={{ color: color, fontWeight: 700, display: 'inline-block', width: 16 }}>{sign}</span>{p.label}</li>; })}
      </ul>
    );
  };
  return (
    <div role="dialog" aria-modal="true" aria-label="Confirm role change" data-testid="handoff-sheet"
      onClick={function(e) { if (e.target === e.currentTarget) props.onCancel(); }}
      style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: 440, background: 'var(--surf)', borderRadius: '16px 16px 0 0', padding: '18px 18px calc(18px + env(safe-area-inset-bottom))', boxShadow: '0 -8px 30px rgba(0,0,0,.25)' }}>
        <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 24, letterSpacing: 1.2, color: 'var(--text)' }}>
          {up ? 'MAKE ' + props.name.toUpperCase() + ' A CO-HOST?' : 'REMOVE ' + props.name.toUpperCase() + ' AS CO-HOST?'}
        </div>
        <div style={{ marginTop: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text)' }}>{props.name} {up ? 'gains' : 'loses'}</div>
          {list(up ? d.gains : d.loses, up ? '+' : '−', up ? '#2ECC71' : '#C01838')}
          {up ? null : <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>They stay on stage as a guest.</div>}
        </div>
        <div style={{ marginTop: 10, fontSize: 13, color: 'var(--muted)' }}>
          {actorIsHost ? 'You keep every host control, including going live and payouts. You can undo this any time.' : 'You keep your co-host controls. The host keeps every control.'}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
          <button data-testid="handoff-cancel" onClick={props.onCancel} style={{ flex: 1, minHeight: 46, borderRadius: 10, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'transparent', color: 'var(--text)', fontWeight: 700, fontSize: 15, cursor: 'pointer' }}>Cancel</button>
          <button data-testid="handoff-confirm" onClick={props.onConfirm} style={{ flex: 2, minHeight: 46, borderRadius: 10, border: '1px solid #C01838', background: 'linear-gradient(135deg,#800020,#C01838)', color: 'var(--gold)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, letterSpacing: 1.2, cursor: 'pointer' }}>{up ? 'MAKE CO-HOST' : 'REMOVE CO-HOST'}</button>
        </div>
      </div>
    </div>
  );
}

// Crew only: every role change in this room, newest first.
export function RoleAuditStrip(props) {
  var socket = props.socket;
  var [entries, setEntries] = useState([]);
  var [, tick] = useState(0);
  useEffect(function() {
    if (!socket) return undefined;
    socket.emit('role-audit-get', {}, function(r) { if (r && r.ok && Array.isArray(r.entries)) setEntries(r.entries); });
    var on = function(e) { if (e && e.id) setEntries(function(prev) { return prev.some(function(x) { return x.id === e.id; }) ? prev : prev.concat([e]).slice(-50); }); };
    socket.on('role-audit', on);
    var iv = setInterval(function() { tick(function(n) { return n + 1; }); }, 30000);
    return function() { socket.off('role-audit', on); clearInterval(iv); };
  }, [socket]);
  if (!entries.length) return null;
  var shown = entries.slice().reverse();
  return (
    <div data-testid="role-audit-strip" aria-label="Role changes" style={{ display: 'flex', alignItems: 'center', gap: 8, overflowX: 'auto', padding: '6px 2px', marginBottom: 8, scrollbarWidth: 'none' }}>
      <span style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, letterSpacing: 1, color: 'var(--muted)', flexShrink: 0 }}>ROLE CHANGES</span>
      {shown.map(function(e) {
        return (
          <span key={e.id} data-testid="role-audit-entry" title={new Date(e.at).toLocaleTimeString()}
            style={{ flexShrink: 0, background: 'var(--surf)', border: '1px solid rgba(var(--ink-rgb),.08)', borderRadius: 999, padding: '4px 10px', fontSize: 12, color: 'var(--text)', whiteSpace: 'nowrap' }}>
            <b>{e.targetName}</b> {auditPhrase(e)} <span style={{ color: 'var(--muted)' }}>· by {e.actorName} · {ago(e.at)}</span>
          </span>
        );
      })}
    </div>
  );
}
