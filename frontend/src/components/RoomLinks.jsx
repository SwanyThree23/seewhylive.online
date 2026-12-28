import React, { useState } from 'react';

// 📎 Links the crew pinned for everyone (slides, a sign-up form, merch).
// Each opens in a new tab and shows its real domain, so nobody is fooled
// about where a link goes. The crew can add (max 5) and remove.
export default function RoomLinks({ links, canEdit, socket, addToast }) {
  var [adding, setAdding] = useState(false);
  var [url, setUrl] = useState('');
  var [title, setTitle] = useState('');
  var [busy, setBusy] = useState(false);
  links = links || [];
  if (!links.length && !canEdit) return null;

  var add = function(e) {
    e.preventDefault();
    if (!socket || busy || !url.trim()) return;
    setBusy(true);
    socket.emit('room-link-add', { url: url, title: title }, function(r) {
      setBusy(false);
      if (r && r.ok) { setUrl(''); setTitle(''); setAdding(false); if (addToast) addToast('📎 Link pinned for everyone', 'success'); }
      else if (addToast) addToast((r && r.error) || 'Could not pin that link', 'error');
    });
  };
  var remove = function(id) { if (socket) socket.emit('room-link-remove', { id: id }); };

  var chip = { display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: '100%', border: '1px solid var(--border, rgba(0,0,0,.12))', borderRadius: 8, padding: '4px 8px', background: 'rgba(var(--gold-rgb),.08)', textDecoration: 'none', color: 'var(--text, inherit)' };
  var input = { flex: 1, minWidth: 0, fontSize: 13, padding: '6px 8px', borderRadius: 6, border: '1px solid rgba(var(--ink-rgb),.18)', background: 'transparent', color: 'inherit' };

  return (
    <div data-testid="room-links" style={{ padding: '6px 12px', borderBottom: '1px solid rgba(var(--ink-rgb),.08)', display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, letterSpacing: 1, opacity: .6 }}>📎 LINKS</span>
        {links.map(function(l) {
          return (
            <span key={l.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 2, maxWidth: '100%' }}>
              <a href={l.url} target="_blank" rel="noopener noreferrer nofollow ugc" data-testid="room-link" title={'Opens ' + l.url + ' in a new tab'} style={chip}>
                <span style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 160 }}>{l.title}</span>
                {l.title !== l.host && <span style={{ fontSize: 10, opacity: .6, whiteSpace: 'nowrap' }}>{l.host} ↗</span>}
                {l.title === l.host && <span style={{ fontSize: 10, opacity: .6 }}>↗</span>}
              </a>
              {canEdit && <button type="button" data-testid="room-link-remove" aria-label={'Remove ' + l.title} onClick={function() { remove(l.id); }}
                style={{ border: 0, background: 'transparent', color: 'inherit', opacity: .55, cursor: 'pointer', fontSize: 14, minWidth: 28, minHeight: 28 }}>×</button>}
            </span>
          );
        })}
        {canEdit && !adding && links.length < 5 && (
          <button type="button" data-testid="room-link-open" onClick={function() { setAdding(true); }}
            style={{ border: '1px dashed rgba(var(--ink-rgb),.3)', background: 'transparent', color: 'inherit', borderRadius: 8, padding: '4px 8px', fontSize: 12, cursor: 'pointer', minHeight: 28 }}>
            + Pin a link
          </button>
        )}
      </div>
      {canEdit && adding && (
        <form onSubmit={add} data-testid="room-link-form" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <input autoFocus type="text" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="https://… (slides, a form, your shop)" value={url} onChange={function(e) { setUrl(e.target.value); }} aria-label="Link" data-testid="room-link-url" style={input} />
          <div style={{ display: 'flex', gap: 6 }}>
            <input type="text" maxLength={60} placeholder="Name (optional)" value={title} onChange={function(e) { setTitle(e.target.value); }} aria-label="Link name" data-testid="room-link-title" style={input} />
            <button type="submit" disabled={busy || !url.trim()} data-testid="room-link-save" style={{ border: 0, borderRadius: 6, padding: '6px 12px', fontWeight: 700, background: 'var(--gold, #E8B04B)', color: '#1a1a1a', cursor: 'pointer', opacity: busy || !url.trim() ? .5 : 1 }}>Pin</button>
            <button type="button" onClick={function() { setAdding(false); }} style={{ border: 0, background: 'transparent', color: 'inherit', opacity: .7, cursor: 'pointer' }}>Cancel</button>
          </div>
          <div style={{ fontSize: 11, opacity: .6 }}>Everyone in the room sees it above chat. It opens in a new tab.</div>
        </form>
      )}
    </div>
  );
}
