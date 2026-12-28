import React, { useEffect, useRef, useState } from 'react';
import { shrink } from '../autopilot/TelegramPost.jsx';

// 🖼 Room link with picture (server: lib/roomCard.js, /api/r/<room>). A link
// that shows a card with a picture when it's pasted into WhatsApp, iMessage,
// X, Telegram… Hosts can pick the picture; it's the same for all their rooms.
// props: roomId, title, hostName, isHost, privateRoom
var COND = '"Barlow Condensed", sans-serif';

var authHeaders = function (extra) {
  var t = ''; try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  return Object.assign(t ? { Authorization: 'Bearer ' + t } : {}, extra || {});
};

export var cardLink = function (origin, roomId) { return String(origin || '').replace(/\/+$/, '') + '/api/r/' + encodeURIComponent(roomId); };

export var cardTitle = function (title, hostName) {
  var t = String(title || '').trim(), h = String(hostName || '').trim();
  return '🔴 ' + (h ? h + ' is live' : 'Live now') + (t ? ': ' + t : '');
};

var LinkPictureCard = function (props) {
  var link = cardLink(window.location.origin, props.roomId);
  var [mine, setMine] = useState(null);   // host's own picture: { has, etag }
  var [busy, setBusy] = useState(false);
  var [msg, setMsg] = useState('');
  var [copied, setCopied] = useState(false);
  var fileRef = useRef(null);

  var load = function () {
    if (!props.isHost) return;
    fetch('/api/me/link-picture', { headers: authHeaders() })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d) setMine(d); })
      .catch(function () {});
  };
  useEffect(load, [props.isHost]);

  var img = '/og/room.png';
  if (!props.privateRoom) {
    if (props.isHost) { if (mine && mine.has) img = '/api/me/link-picture?raw=1&v=' + mine.etag; }
    else img = '/api/r/' + encodeURIComponent(props.roomId) + '/picture';
  }
  var [imgSrc, setImgSrc] = useState('');
  useEffect(function () {
    // The host's own picture needs their sign-in, so fetch it; others load the public one.
    if (img.indexOf('/api/me/') !== 0) { setImgSrc(img); return undefined; }
    var gone = false, obj = '';
    fetch(img, { headers: authHeaders() }).then(function (r) { if (!r.ok) throw new Error('x'); return r.blob(); })
      .then(function (b) { if (gone) return; obj = URL.createObjectURL(b); setImgSrc(obj); })
      .catch(function () { if (!gone) setImgSrc('/og/room.png'); });
    return function () { gone = true; if (obj) URL.revokeObjectURL(obj); };
  }, [img]);

  var pick = function (e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setBusy(true); setMsg('');
    shrink(f).then(function (blob) {
      return fetch('/api/me/link-picture', { method: 'PUT', headers: authHeaders({ 'Content-Type': 'image/jpeg' }), body: blob });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Upload failed'); return j; });
    }).then(function (j) { setMine({ has: true, etag: j.etag }); setMsg('Saved. New shares show this picture.'); })
      .catch(function (err) { setMsg(err.message); })
      .then(function () { setBusy(false); });
  };
  var remove = function () {
    fetch('/api/me/link-picture', { method: 'DELETE', headers: authHeaders() })
      .then(function () { setMine({ has: false, etag: null }); setMsg('Back to the SeeWhy LIVE picture.'); })
      .catch(function () {});
  };
  var copy = function () {
    var done = function () { setCopied(true); setTimeout(function () { setCopied(false); }, 1800); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(done, function () {});
  };

  var pill = { minHeight: 40, padding: '0 14px', borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.16)', background: 'transparent', color: 'var(--text)', fontFamily: COND, fontWeight: 700, fontSize: 14, cursor: 'pointer' };
  return (
    <div data-testid="link-picture" style={{ margin: '14px 0', padding: 12, borderRadius: 12, border: '1px solid rgba(var(--ink-rgb),.12)' }}>
      <div style={{ fontSize: 11, color: 'var(--muted)', letterSpacing: '0.12em', marginBottom: 8 }}>🖼 LINK WITH PICTURE</div>
      <div data-testid="link-picture-preview" style={{ borderRadius: 10, overflow: 'hidden', border: '1px solid rgba(var(--ink-rgb),.12)', background: 'rgba(var(--ink-rgb),.04)' }}>
        {imgSrc && <img src={imgSrc} alt="" data-testid="link-picture-img" style={{ display: 'block', width: '100%', aspectRatio: '1200 / 630', objectFit: 'cover' }} />}
        <div style={{ padding: '8px 10px' }}>
          <div style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase' }}>{window.location.host}</div>
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{props.privateRoom ? 'SeeWhy LIVE' : cardTitle(props.title, props.hostName)}</div>
        </div>
      </div>
      <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.35, margin: '8px 0' }}>
        {props.privateRoom ? 'This room is private, so the card shows only the SeeWhy LIVE picture, not your title.' : 'Paste this link into WhatsApp, iMessage, X or Telegram and it shows as a card like this, then opens the room.'}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" data-testid="link-picture-copy" onClick={copy} style={Object.assign({}, pill, { border: 'none', background: 'var(--gold)', color: 'var(--on-gold)' })}>{copied ? '✓ Copied' : 'Copy link with picture'}</button>
        {navigator.share && <button type="button" onClick={function () { navigator.share({ title: props.title || 'SeeWhy LIVE', url: link }).catch(function () {}); }} style={pill}>Share…</button>}
        {props.isHost && <>
          <input ref={fileRef} type="file" accept="image/*" onChange={pick} data-testid="link-picture-input" style={{ display: 'none' }} />
          <button type="button" data-testid="link-picture-pick" disabled={busy} onClick={function () { if (fileRef.current) fileRef.current.click(); }} style={pill}>{busy ? 'Saving…' : mine && mine.has ? 'Change picture' : 'Use my picture'}</button>
          {mine && mine.has && <button type="button" data-testid="link-picture-remove" onClick={remove} style={pill}>Remove</button>}
        </>}
      </div>
      {msg && <div role="status" data-testid="link-picture-msg" style={{ fontSize: 13, color: 'var(--muted)', marginTop: 6 }}>{msg}</div>}
    </div>
  );
};

export default LinkPictureCard;
