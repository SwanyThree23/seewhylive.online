import React, { useState } from 'react';

// "📓 Add to notebook": puts a show, a Remix Studio result or a kept paste into
// one of the host's notebooks, or a new one (POST /api/remix/to-notebook).
// props: payload { showId | remixId | pasteId }, addToast, label, testid, compact, defaultName

function api(path, opts) {
  var o = opts || {};
  var tok = ''; try { tok = localStorage.getItem('sw_token') || ''; } catch (e) {}
  var headers = { Authorization: 'Bearer ' + tok };
  if (o.body) headers['Content-Type'] = 'application/json';
  return fetch('/api/remix' + path, { method: o.method || 'GET', headers: headers, body: o.body ? JSON.stringify(o.body) : undefined })
    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong.'); return j; }); });
}
export { api as remixApi };

var FONT = "Inter,'DM Sans',system-ui,sans-serif";
var btn = { minHeight: 36, padding: '0 12px', borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'transparent', color: 'var(--text)', fontFamily: FONT, fontSize: 13, cursor: 'pointer' };

export default function AddToNotebook(props) {
  var toast = props.addToast || function () {};
  var [open, setOpen] = useState(false);
  var [list, setList] = useState(null);
  var [name, setName] = useState('');
  var [busy, setBusy] = useState(false);
  var show = function () {
    setOpen(!open);
    if (!open) api('/notebooks').then(function (j) { setList(j.notebooks || []); }).catch(function (e) { toast(e.message, 'error'); setList([]); });
  };
  var send = function (body) {
    setBusy(true);
    api('/to-notebook', { method: 'POST', body: Object.assign({}, props.payload, body) })
      .then(function (j) { toast('Added to “' + j.notebook.title + '”' + (j.created ? ' (new notebook)' : ''), 'success'); setOpen(false); setName(''); if (props.onDone) props.onDone(j); })
      .catch(function (e) { toast(e.message, 'error'); }).then(function () { setBusy(false); });
  };
  return (
    <div style={{ display: 'inline-flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start', maxWidth: '100%' }}>
      <button type="button" data-testid={props.testid || 'add-to-notebook'} onClick={show} aria-expanded={open} style={btn}>📓 {props.label || 'Add to notebook'}</button>
      {open && (
        <div data-testid="atn-picker" style={{ background: 'var(--surf)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 12, padding: 10, display: 'flex', flexDirection: 'column', gap: 6, minWidth: 240, maxWidth: '100%' }}>
          {list === null && <div style={{ fontSize: 13, color: 'var(--muted)' }}>Loading your notebooks…</div>}
          {list && list.length > 0 && <div style={{ fontSize: 12, color: 'var(--muted)' }}>Add to:</div>}
          {list && list.map(function (n) {
            return <button key={n.id} type="button" data-testid="atn-notebook" disabled={busy} onClick={function () { send({ notebookId: n.id }); }} style={Object.assign({}, btn, { textAlign: 'left', minHeight: 40 })}>{n.shelvedAt ? '★ ' : '📚 '}{n.title}</button>;
          })}
          <div style={{ display: 'flex', gap: 6 }}>
            <input data-testid="atn-new-name" value={name} maxLength={80} onChange={function (e) { setName(e.target.value); }} placeholder={props.defaultName || 'New notebook name'}
              aria-label="New notebook name" style={{ flex: 1, minWidth: 0, minHeight: 40, borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'var(--bg)', color: 'var(--text)', padding: '0 10px', fontSize: 16, fontFamily: FONT }} />
            <button type="button" data-testid="atn-create" disabled={busy || !(name.trim() || props.defaultName)} onClick={function () { send({ newTitle: name.trim() || props.defaultName }); }} style={btn}>+ New</button>
          </div>
        </div>
      )}
    </div>
  );
}
