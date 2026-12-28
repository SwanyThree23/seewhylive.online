import React, { useEffect, useRef, useState } from 'react';
import { shrink } from '../autopilot/TelegramPost.jsx';

// 📷 Photos in live-room chat (server: lib/chatPhotos.js). Each viewer photo
// waits for the host (or a co-host) to approve it; nobody else sees it until
// then. A host's own photo shows at once.

var GOLD = 'var(--gold)';
var authHeaders = function (extra) {
  var t = ''; try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  return Object.assign(t ? { Authorization: 'Bearer ' + t } : {}, extra || {});
};
var PHOTO_URL_RE = /^\/api\/chat-photos\/[a-f0-9]{32}$/;
export var safePhotoUrl = function (u) { return PHOTO_URL_RE.test(String(u || '')) ? u : null; };

// 📷 in the chat composer. props: roomId, socket, canModChat, addToast, disabled
export var ChatPhotoButton = function (props) {
  var addToast = props.addToast || function () {};
  var [busy, setBusy] = useState(false);
  var fileRef = useRef(null);
  useEffect(function () {
    var s = props.socket; if (!s) return undefined;
    var onDecided = function (d) {
      if (d && d.approved) addToast('📷 The host showed your photo in chat', 'success');
      else addToast('The host didn’t show your photo', 'info');
    };
    s.on('chat-photo:decided', onDecided);
    return function () { s.off('chat-photo:decided', onDecided); };
  }, [props.socket]);
  var pick = function (e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setBusy(true);
    shrink(f).then(function (blob) {
      return fetch('/api/rooms/' + encodeURIComponent(props.roomId) + '/chat-photos', { method: 'POST', headers: authHeaders({ 'Content-Type': 'image/jpeg' }), body: blob });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Couldn’t send the photo'); return j; });
    }).then(function (j) {
      addToast(j.shown ? '📷 Photo shown in chat' : '📷 Sent to the host. It shows in chat once they approve it.', 'info');
    }).catch(function (err) { addToast(err.message, 'error'); })
      .then(function () { setBusy(false); });
  };
  return (
    <>
      <input ref={fileRef} type="file" accept="image/*" onChange={pick} data-testid="chat-photo-input" style={{ display: 'none' }} />
      <button type="button" data-testid="chat-photo-pick" aria-label="Send a photo" title={props.canModChat ? 'Send a photo' : 'Send a photo (the host approves it first)'}
        disabled={busy || props.disabled} onClick={function () { if (fileRef.current) fileRef.current.click(); }}
        style={{ flexShrink: 0, width: 38, height: 38, borderRadius: 999, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'transparent', fontSize: 16, cursor: 'pointer', opacity: busy ? 0.5 : 1 }}>
        {busy ? '…' : '📷'}
      </button>
    </>
  );
};

var QueueThumb = function (props) {
  var [src, setSrc] = useState('');
  useEffect(function () {
    var gone = false, obj = '';
    fetch('/api/chat-photos/' + props.id, { headers: authHeaders() }).then(function (r) { if (!r.ok) throw new Error('x'); return r.blob(); })
      .then(function (b) { if (gone) return; obj = URL.createObjectURL(b); setSrc(obj); }).catch(function () {});
    return function () { gone = true; if (obj) URL.revokeObjectURL(obj); };
  }, [props.id]);
  return src ? <img src={src} alt={'Photo from ' + props.username} style={{ width: 120, height: 90, objectFit: 'cover', borderRadius: 8, display: 'block' }} />
    : <div style={{ width: 120, height: 90, borderRadius: 8, background: 'rgba(var(--ink-rgb),.08)' }} />;
};

// Host / co-host tray above the composer. props: socket, addToast
export var ChatPhotoQueue = function (props) {
  var [queue, setQueue] = useState([]);
  var [busy, setBusy] = useState('');
  useEffect(function () {
    var s = props.socket; if (!s) return undefined;
    var onQ = function (d) { setQueue((d && d.queue) || []); };
    s.on('chat-photo:queue', onQ);
    s.emit('chat-photo:list', {}, function (d) { if (d && d.queue) setQueue(d.queue); });
    return function () { s.off('chat-photo:queue', onQ); };
  }, [props.socket]);
  if (!queue.length) return null;
  var decide = function (id, approve) {
    setBusy(id);
    props.socket.emit('chat-photo:decide', { id: id, approve: approve }, function (r) {
      setBusy('');
      if (r && r.error && props.addToast) props.addToast(r.error === 'already' ? 'Someone already decided on that photo' : 'Couldn’t do that', 'warning');
    });
  };
  var btn = function (on) { return { minHeight: 34, padding: '0 12px', borderRadius: 999, border: on ? 'none' : '1px solid rgba(var(--ink-rgb),.2)', background: on ? GOLD : 'transparent', color: on ? 'var(--on-gold)' : 'var(--text)', fontWeight: 700, fontSize: 12, cursor: 'pointer' }; };
  return (
    <div data-testid="chat-photo-queue" style={{ padding: '8px 12px', borderTop: '1px solid rgba(var(--ink-rgb),.08)', background: 'rgba(var(--gold-rgb),.06)', flexShrink: 0 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--gold-ink)', marginBottom: 6 }}>📷 {queue.length} {queue.length === 1 ? 'photo waits' : 'photos wait'} for you. Only you and co-hosts see them.</div>
      <div style={{ display: 'flex', gap: 10, overflowX: 'auto' }}>
        {queue.map(function (p) {
          return (
            <div key={p.id} data-testid="chat-photo-item" style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <QueueThumb id={p.id} username={p.username} />
              <div style={{ fontSize: 11, color: 'var(--muted)', maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>from {p.username}</div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" data-testid="chat-photo-show" disabled={busy === p.id} onClick={function () { decide(p.id, true); }} style={btn(true)}>Show</button>
                <button type="button" data-testid="chat-photo-decline" disabled={busy === p.id} onClick={function () { decide(p.id, false); }} style={btn(false)}>Don’t</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// A shown photo in the chat list. props: m, nameColor
export var ChatPhotoMessage = function (props) {
  var m = props.m;
  var url = safePhotoUrl(m.photoUrl);
  if (!url) return null;
  return (
    <div data-testid="chat-photo-msg" style={{ marginBottom: 12, animation: 'fadeSlideIn .2s ease' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 4 }}>
        <span style={{ fontWeight: 700, fontSize: 13, color: props.nameColor || GOLD }}>{m.username || 'Guest'}</span>
        <span style={{ fontWeight: 600, fontSize: 9, color: 'var(--muted)' }}>PHOTO · OK’d BY HOST</span>
      </div>
      <img src={url} alt={'Photo from ' + (m.username || 'a viewer')} loading="lazy" style={{ maxWidth: '100%', maxHeight: 220, borderRadius: 8, display: 'block' }} onError={function (e) { e.target.style.display = 'none'; }} />
    </div>
  );
};
