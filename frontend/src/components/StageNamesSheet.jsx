import React, { useState } from 'react';

// Host / co-host: the label under each person's name on their stage tile
// ("Economist, LSE", "Caller from Leeds"). Everyone watching sees it.
export var LABEL_MAX = 40;

export default function StageNamesSheet({ socket, people, labels, onClose, addToast }) {
  var [draft, setDraft] = useState(function() { return Object.assign({}, labels || {}); });
  var [saving, setSaving] = useState('');

  var save = function(gid) {
    if (!socket) return;
    var v = String(draft[gid] || '').trim().slice(0, LABEL_MAX);
    if (v === ((labels && labels[gid]) || '')) return;
    setSaving(gid);
    socket.emit('tile-label', { guestId: gid, label: v }, function(r) {
      setSaving('');
      if (r && r.error) { if (addToast) addToast(r.error, 'error'); return; }
      if (addToast) addToast(v ? 'Label saved. Everyone sees it.' : 'Label removed', 'success');
    });
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="names-title" data-testid="stage-names-sheet"
      onClick={function(e) { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(0,0,0,.5)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: 520, maxHeight: '88dvh', overflowY: 'auto', background: 'var(--bg)', color: 'var(--text)', borderRadius: '18px 18px 0 0', padding: '18px 18px calc(22px + env(safe-area-inset-bottom))' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 id="names-title" style={{ margin: 0, fontSize: 20 }}>Names on screen</h2>
          <button type="button" onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', fontSize: 24, color: 'var(--muted)', cursor: 'pointer', minWidth: 44, minHeight: 44 }}>×</button>
        </div>
        <div style={{ fontSize: 14, color: 'var(--muted)', margin: '2px 0 12px' }}>Add a short label to each tile, like a job title or where they're calling from. Everyone watching sees it.</div>
        {(!people || people.length === 0) && <div style={{ fontSize: 14, color: 'var(--muted)' }}>No one is on stage yet.</div>}
        {(people || []).map(function(p) {
          var v = draft[p.id] || '';
          return (
            <div key={p.id} data-testid="names-row" style={{ padding: '10px 0', borderTop: '1px solid rgba(var(--ink-rgb),.08)' }}>
              <label htmlFor={'tl-' + p.id} style={{ display: 'block', fontSize: 15, fontWeight: 700, marginBottom: 6 }}>{p.name}</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input id={'tl-' + p.id} data-testid="names-input" value={v} maxLength={LABEL_MAX} placeholder="Label (optional)"
                  onChange={function(e) { var x = e.target.value; setDraft(function(d) { var n = Object.assign({}, d); n[p.id] = x; return n; }); }}
                  onKeyDown={function(e) { if (e.key === 'Enter') save(p.id); }}
                  style={{ flex: 1, minWidth: 0, minHeight: 44, padding: '0 12px', borderRadius: 10, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'var(--bg)', color: 'var(--text)', fontSize: 15 }} />
                <button type="button" data-testid="names-save" onClick={function() { save(p.id); }} disabled={saving === p.id || v.trim() === ((labels && labels[p.id]) || '')}
                  style={{ minHeight: 44, padding: '0 14px', borderRadius: 10, border: 'none', background: 'var(--text)', color: 'var(--bg)', fontSize: 14, fontWeight: 600, cursor: 'pointer', opacity: v.trim() === ((labels && labels[p.id]) || '') ? .45 : 1 }}>
                  {saving === p.id ? 'Saving…' : 'Save'}
                </button>
              </div>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4, textAlign: 'right' }}>{v.length}/{LABEL_MAX}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
