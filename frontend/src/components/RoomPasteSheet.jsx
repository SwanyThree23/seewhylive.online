import React, { useEffect, useState } from 'react';
import { remixApi as api } from './AddToNotebook.jsx';

// Paste from room (host): keep part of this show in your pastes, and add it to a
// notebook if you like. Captions (the last few minutes or the whole show), the
// chat so far, or anything you type or paste. POST /api/remix/pastes (+ /to-notebook).

var FONT = "Inter,'DM Sans',system-ui,sans-serif";
var btn = { minHeight: 44, padding: '0 14px', borderRadius: 12, border: '1px solid rgba(var(--gold-rgb),.35)', background: 'transparent', color: 'var(--text)', fontFamily: FONT, fontSize: 14, cursor: 'pointer' };
var clock = function (ms) { return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };

export default function RoomPasteSheet(props) {
  var toast = props.addToast || function () {};
  var [pick, setPick] = useState('cc5');
  var [lines, setLines] = useState(null); // caption lines { ts, text }
  var [text, setText] = useState('');
  var [dest, setDest] = useState('');     // '' = pastes only, notebook id, or 'new'
  var [newName, setNewName] = useState(props.title || '');
  var [notebooks, setNotebooks] = useState([]);
  var [busy, setBusy] = useState(false);
  useEffect(function () {
    if (props.socket) props.socket.emit('caption-history', {}, function (res) { setLines(res && res.ok ? (res.lines || []) : []); });
    else setLines([]);
    api('/notebooks').then(function (j) { setNotebooks(j.notebooks || []); }).catch(function () {});
    var k = function (e) { if (e.key === 'Escape') props.onClose(); };
    document.addEventListener('keydown', k); return function () { document.removeEventListener('keydown', k); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  var cc = lines || [];
  var since = Date.now() - 5 * 60000;
  var chat = (props.chat || []).filter(function (m) { return m && m.message && !m.isSystem; });
  var CHOICES = {
    cc5: { label: '📝 Captions: last 5 minutes', body: function () { return cc.filter(function (l) { return l.ts >= since; }).map(function (l) { return '[' + clock(l.ts) + '] ' + l.text; }).join('\n'); } },
    ccAll: { label: '📝 Captions: the whole show', body: function () { return cc.map(function (l) { return '[' + clock(l.ts) + '] ' + l.text; }).join('\n'); } },
    chat: { label: '💬 Chat so far', body: function () { return chat.map(function (m) { var t = m.ts ? (m.ts < 1e11 ? m.ts * 1000 : m.ts) : 0; return (t ? '[' + clock(t) + '] ' : '') + (m.username || 'Guest') + ': ' + m.message; }).join('\n'); } },
    text: { label: '✍️ Type or paste', body: function () { return text; } },
  };
  var body = CHOICES[pick].body().slice(0, 20000);
  var words = body.split(/\s+/).filter(Boolean).length;
  var titleFor = function () {
    var what = pick === 'chat' ? 'Chat' : pick === 'text' ? 'Notes' : 'Captions';
    return (what + (props.title ? ' · ' + props.title : '') + ' · ' + clock(Date.now())).slice(0, 80);
  };
  var save = function () {
    if (words < 3) return;
    setBusy(true);
    api('/pastes', { method: 'POST', body: { title: titleFor(), body: body, source: 'room', roomId: props.roomId } })
      .then(function (p) {
        if (!dest) { toast('Kept in your pastes (Remix Studio → Notebooks)', 'success'); props.onClose(); return; }
        return api('/to-notebook', { method: 'POST', body: dest === 'new' ? { pasteId: p.id, newTitle: newName.trim() || props.title || 'From my show' } : { pasteId: p.id, notebookId: dest } })
          .then(function (j) { toast('Kept, and added to “' + j.notebook.title + '”', 'success'); props.onClose(); });
      })
      .catch(function (e) { toast(e.message, 'error'); }).then(function () { setBusy(false); });
  };
  return (
    <div data-testid="room-paste" role="dialog" aria-modal="true" aria-label="Paste from this room" onClick={props.onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 3100, background: 'rgba(0,0,0,.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div onClick={function (e) { e.stopPropagation(); }} style={{ width: '100%', maxWidth: 560, maxHeight: '88dvh', overflowY: 'auto', background: 'var(--surf)', color: 'var(--text)', borderRadius: '18px 18px 0 0', padding: '14px 16px calc(16px + env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box', fontFamily: FONT, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <strong style={{ flex: 1, fontSize: 17 }}>📋 Paste from this room</strong>
          <button type="button" aria-label="Close" onClick={props.onClose} style={{ background: 'none', border: 'none', fontSize: 20, color: 'var(--muted)', minWidth: 44, minHeight: 44, cursor: 'pointer' }}>✕</button>
        </div>
        <div style={{ fontSize: 13, color: 'var(--muted)' }}>Keep part of this show in your pastes. Only you can see them. Use them in any notebook later.</div>
        <div role="radiogroup" aria-label="What to keep" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {Object.keys(CHOICES).map(function (k) {
            var on = pick === k;
            var n = k === 'text' ? null : CHOICES[k].body().split('\n').filter(Boolean).length;
            return (
              <button key={k} type="button" role="radio" aria-checked={on} data-testid={'paste-pick-' + k} onClick={function () { setPick(k); }}
                style={Object.assign({}, btn, { textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }, on ? { background: 'rgba(var(--gold-rgb),.15)', fontWeight: 700, borderColor: 'rgba(var(--gold-rgb),.6)' } : {})}>
                <span>{CHOICES[k].label}</span>{n != null && <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 400 }}>{lines === null && k !== 'chat' ? '…' : n + ' line' + (n === 1 ? '' : 's')}</span>}
              </button>
            );
          })}
        </div>
        {pick === 'text'
          ? <textarea data-testid="paste-text" value={text} onChange={function (e) { setText(e.target.value); }} rows={5} maxLength={20000} placeholder="Type or paste anything: a link list, a guest's bio, show notes…"
              style={{ width: '100%', boxSizing: 'border-box', padding: 10, borderRadius: 10, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'var(--bg)', color: 'var(--text)', fontSize: 16, fontFamily: FONT }} />
          : <div data-testid="paste-preview" style={{ maxHeight: 140, overflowY: 'auto', whiteSpace: 'pre-wrap', fontSize: 13, background: 'var(--bg)', borderRadius: 10, padding: 10, color: body ? 'var(--text)' : 'var(--muted)' }}>
              {body || (pick === 'chat' ? 'No chat yet.' : 'No captions yet. Captions are saved while you talk (turn on Transcribe in Remix Studio).')}</div>}
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
          Also add it to a notebook
          <select data-testid="paste-dest" value={dest} onChange={function (e) { setDest(e.target.value); }}
            style={{ minHeight: 44, borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'var(--bg)', color: 'var(--text)', padding: '0 10px', fontSize: 16, fontFamily: FONT }}>
            <option value="">No, just keep it in my pastes</option>
            {notebooks.map(function (n) { return <option key={n.id} value={n.id}>{n.title}</option>; })}
            <option value="new">+ A new notebook…</option>
          </select>
        </label>
        {dest === 'new' && <input data-testid="paste-new-name" value={newName} maxLength={80} onChange={function (e) { setNewName(e.target.value); }} placeholder="New notebook name" aria-label="New notebook name"
          style={{ minHeight: 44, borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'var(--bg)', color: 'var(--text)', padding: '0 10px', fontSize: 16, fontFamily: FONT }} />}
        <button type="button" data-testid="paste-save" disabled={busy || words < 3} onClick={save}
          style={Object.assign({}, btn, { border: 'none', background: 'var(--gold)', color: '#1a1206', fontWeight: 800, opacity: busy || words < 3 ? .5 : 1 })}>
          {busy ? 'Saving…' : 'Keep it' + (words ? ' (' + words.toLocaleString() + ' words)' : '')}</button>
      </div>
    </div>
  );
}
