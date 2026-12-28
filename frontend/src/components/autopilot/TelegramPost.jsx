import React, { useEffect, useRef, useState } from 'react';
import { ui } from '../growth/api.js';

// Autopilot's Telegram post: pick a photo (optional) and see the post as it
// will look in the channel. The photo is shrunk here (longest side 1280 px,
// JPEG), stored for this host only, and sent to Telegram as an upload.
// props: action { text, photoId }, onPhoto(id|null), addToast

var auth = function(extra) {
  var t = ''; try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  return Object.assign(t ? { Authorization: 'Bearer ' + t } : {}, extra || {});
};

// Sample values so the preview reads like a real post.
var SAMPLE = { name: 'Sam', title: 'Friday Night Dominoes', viewers: '42', host: 'you', when: 'in 15 min' };
export var previewText = function(tpl) {
  return String(tpl || '').replace(/\{(name|title|viewers|host|when)\}/g, function(_, k) { return SAMPLE[k]; }).replace(/\s+/g, ' ').trim();
};

export var shrink = function(file) {
  return new Promise(function(resolve, reject) {
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function() {
      var max = 1280, w = img.naturalWidth, h = img.naturalHeight;
      var k = Math.min(1, max / Math.max(w, h));
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(function(b) { if (b) resolve(b); else reject(new Error('Couldn’t read that photo')); }, 'image/jpeg', 0.85);
    };
    img.onerror = function() { URL.revokeObjectURL(url); reject(new Error('That file isn’t a photo we can read')); };
    img.src = url;
  });
};

export default function TelegramPost(props) {
  var a = props.action || {};
  var addToast = props.addToast || function() {};
  var [thumb, setThumb] = useState('');
  var [busy, setBusy] = useState(false);
  var fileRef = useRef(null);

  useEffect(function() {
    var gone = false, obj = '';
    if (!a.photoId) { setThumb(''); return undefined; }
    fetch('/api/autopilot/photos/' + encodeURIComponent(a.photoId), { headers: auth() })
      .then(function(r) { if (!r.ok) throw new Error('gone'); return r.blob(); })
      .then(function(b) { if (gone) return; obj = URL.createObjectURL(b); setThumb(obj); })
      .catch(function() { if (!gone) setThumb(''); });
    return function() { gone = true; if (obj) URL.revokeObjectURL(obj); };
  }, [a.photoId]);

  var pick = function(e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setBusy(true);
    shrink(f).then(function(blob) {
      return fetch('/api/autopilot/photos', { method: 'POST', headers: auth({ 'Content-Type': 'image/jpeg' }), body: blob });
    }).then(function(r) {
      return r.json().catch(function() { return {}; }).then(function(j) { if (!r.ok) throw new Error(j.error || 'Upload failed'); return j; });
    }).then(function(j) { props.onPhoto(j.id); })
      .catch(function(err) { addToast(err.message, 'error'); })
      .then(function() { setBusy(false); });
  };

  var bubble = { background: '#ffffff', color: '#000000', borderRadius: 12, overflow: 'hidden', maxWidth: 320, boxShadow: '0 1px 2px rgba(0,0,0,.25)', fontFamily: "-apple-system,'Segoe UI',Roboto,sans-serif" };
  return (
    <div data-testid="ap-telegram" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div>
        <span style={ui.label}>Photo (optional)</span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input ref={fileRef} type="file" accept="image/*" onChange={pick} data-testid="ap-photo-input" style={{ display: 'none' }} />
          <button type="button" data-testid="ap-photo-pick" style={ui.ghost} disabled={busy} onClick={function() { if (fileRef.current) fileRef.current.click(); }}>
            {busy ? 'Adding…' : a.photoId ? '🖼 Change photo' : '🖼 Add a photo'}
          </button>
          {a.photoId && <button type="button" data-testid="ap-photo-remove" style={ui.ghost} onClick={function() { props.onPhoto(null); }}>Remove photo</button>}
        </div>
        <span style={ui.note}>With a photo, the post goes out as a picture with your message under it and the ▶ Watch button linking to your room.</span>
      </div>
      <div>
        <span style={ui.label}>Preview in your channel</span>
        <div data-testid="ap-telegram-preview" style={{ background: '#8fb2c9', backgroundImage: 'linear-gradient(160deg,#a7c4d6,#7fa3bb)', borderRadius: 14, padding: 12 }}>
          <div style={bubble}>
            {thumb && <img data-testid="ap-preview-photo" src={thumb} alt="" style={{ display: 'block', width: '100%', maxHeight: 260, objectFit: 'cover' }} />}
            <div style={{ padding: '8px 10px 6px', fontSize: 14, lineHeight: 1.4, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
              {previewText(a.text) || <span style={{ color: '#8a8a8a' }}>Write the post above</span>}
              <div style={{ textAlign: 'right', fontSize: 11, color: '#8a8a8a', marginTop: 2 }}>now</div>
            </div>
          </div>
          <div data-testid="ap-preview-button" style={{ maxWidth: 320, marginTop: 4, background: 'rgba(0,0,0,.22)', color: '#fff', borderRadius: 10, textAlign: 'center', padding: '8px 0', fontSize: 14, fontWeight: 600 }}>▶ Watch live</div>
        </div>
        <span style={ui.note}>Words in braces are filled in when it posts, e.g. {'{title}'} becomes your show’s title.</span>
      </div>
    </div>
  );
}
