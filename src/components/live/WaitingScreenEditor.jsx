import React, { useEffect, useState } from 'react';
import { API_BASE as INGEST_API, ensureMediaToken, authHeaders } from '@/lib/ingestApi';
import { toLocalInput, fromLocalInput, fitWithin, previewUrl } from '@/lib/watchLink';

// What people see on the watch link before you're live: your cover art,
// a title and a countdown (server/lib/embedWaiting.js). With no start time
// set here, the countdown uses your next scheduled stream.

var COND = 'Barlow Condensed, sans-serif';
var PINK = '#FF2D78';
var MAX_BYTES = 600 * 1024;

function api(path, init) {
  return ensureMediaToken().then(function () {
    var h = Object.assign({}, authHeaders(), init && init.body ? { 'Content-Type': 'application/json' } : {});
    return fetch(INGEST_API + path, Object.assign({}, init, { headers: h }));
  }).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (j) {
      if (!r.ok) throw new Error(j.error || ('error ' + r.status));
      return j;
    });
  });
}

// File -> JPEG data URL, at most 1280×720 and 600 KB.
function shrink(file) {
  return new Promise(function (resolve, reject) {
    var img = new Image();
    var url = URL.createObjectURL(file);
    img.onload = function () {
      URL.revokeObjectURL(url);
      var size = fitWithin(img.naturalWidth, img.naturalHeight, 1280, 720);
      var c = document.createElement('canvas');
      c.width = size.w; c.height = size.h;
      c.getContext('2d').drawImage(img, 0, 0, size.w, size.h);
      var q = 0.85;
      var out = c.toDataURL('image/jpeg', q);
      while (out.length * 0.75 > MAX_BYTES && q > 0.4) { q -= 0.15; out = c.toDataURL('image/jpeg', q); }
      if (out.length * 0.75 > MAX_BYTES) reject(new Error('That image is too big even after shrinking.'));
      else resolve(out);
    };
    img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('That file isn’t an image we can read.')); };
    img.src = url;
  });
}

var inputStyle = { width: '100%', boxSizing: 'border-box', padding: '7px 9px', borderRadius: 7, border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(0,0,0,0.35)', color: '#fff', fontFamily: COND, fontSize: 13, colorScheme: 'dark' };
var labelStyle = { display: 'block', fontSize: 10, color: 'rgba(255,255,255,0.45)', fontFamily: COND, letterSpacing: '0.1em', margin: '8px 0 3px' };

export default function WaitingScreenEditor(props) {
  var roomId = props.roomId;
  var [title, setTitle] = useState('');
  var [startsAt, setStartsAt] = useState('');
  var [preview, setPreview] = useState('');
  var [hasCover, setHasCover] = useState(false);
  var [busy, setBusy] = useState(false);
  var [msg, setMsg] = useState('');
  var [showPreview, setShowPreview] = useState(false);
  var [previewKey, setPreviewKey] = useState(0);

  function loadCover(has) {
    setHasCover(has);
    if (!has) { setPreview(''); return; }
    ensureMediaToken()
      .then(function () { return fetch(INGEST_API + '/embed/cover/' + encodeURIComponent(roomId) + '?v=' + Date.now(), { headers: authHeaders() }); })
      .then(function (r) { return r.ok ? r.blob() : null; })
      .then(function (b) { if (b) setPreview(URL.createObjectURL(b)); })
      .catch(function () {});
  }

  useEffect(function () {
    if (!roomId) return;
    api('/embed/waiting/' + encodeURIComponent(roomId))
      .then(function (s) { setTitle(s.title || ''); setStartsAt(toLocalInput(s.startsAt)); loadCover(s.hasCover); })
      .catch(function (e) { setMsg('Couldn’t load your waiting screen (' + e.message + ').'); });
  }, [roomId]); // eslint-disable-line react-hooks/exhaustive-deps

  function save(thenCopy) {
    setBusy(true); setMsg('');
    return api('/embed/waiting/' + encodeURIComponent(roomId), { method: 'PUT', body: JSON.stringify({ title: title, startsAt: fromLocalInput(startsAt) }) })
      .then(function () {
        setPreviewKey(function (k) { return k + 1; });
        if (!thenCopy || !props.shareUrl) { setMsg('Saved. The watch link shows it until you go live.'); return; }
        return navigator.clipboard.writeText(props.shareUrl).then(
          function () { setMsg('Saved and copied. Anyone opening the link sees the countdown until you go live.'); },
          function () { setMsg('Saved, but copying failed. Use Copy above.'); });
      })
      .catch(function (e) { setMsg('Not saved: ' + e.message); })
      .finally(function () { setBusy(false); });
  }
  function pickCover(e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setBusy(true); setMsg('');
    shrink(f)
      .then(function (dataUrl) {
        return api('/embed/waiting/' + encodeURIComponent(roomId) + '/cover', { method: 'PUT', body: JSON.stringify({ image: dataUrl }) })
          .then(function () { setPreview(dataUrl); setHasCover(true); setMsg('Cover saved.'); });
      })
      .catch(function (err) { setMsg('Cover not saved: ' + err.message); })
      .finally(function () { setBusy(false); });
  }
  function removeCover() {
    setBusy(true); setMsg('');
    api('/embed/waiting/' + encodeURIComponent(roomId) + '/cover', { method: 'DELETE' })
      .then(function () { loadCover(false); setMsg('Cover removed.'); })
      .catch(function (e) { setMsg('Not removed: ' + e.message); })
      .finally(function () { setBusy(false); });
  }

  return (
    <div data-testid="waiting-editor" style={{ marginTop: 8, padding: 10, borderRadius: 10, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(0,0,0,0.2)' }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: '#d4af37', letterSpacing: '0.12em', fontFamily: COND }}>WAITING SCREEN</div>
      <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)', fontFamily: COND, marginTop: 2 }}>What people see on your link before you go live.</div>

      <div style={{ position: 'relative', marginTop: 8, aspectRatio: '16 / 9', borderRadius: 8, overflow: 'hidden', background: preview ? '#0E0C09 center/cover no-repeat url("' + preview + '")' : 'repeating-linear-gradient(45deg, rgba(255,255,255,0.03) 0 10px, transparent 10px 20px)', border: '1px solid rgba(255,255,255,0.08)' }}>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', padding: 8, background: 'linear-gradient(to top, rgba(14,12,9,.9), rgba(14,12,9,.2))', textAlign: 'center' }}>
          <div style={{ color: '#C9A84C', fontWeight: 800, fontSize: 15, fontFamily: 'system-ui, sans-serif' }}>{startsAt ? 'Starts in …' : ''}</div>
          <div style={{ color: '#F0E8D4', fontWeight: 800, fontSize: 13, fontFamily: 'system-ui, sans-serif' }}>{title || 'Not live yet'}</div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
        <label style={{ flex: 1, textAlign: 'center', padding: '6px 8px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.75)', fontSize: 11, fontWeight: 700, fontFamily: COND, letterSpacing: '0.06em', cursor: busy ? 'default' : 'pointer' }}>
          {hasCover ? 'Change cover art' : 'Add cover art'}
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={pickCover} disabled={busy} data-testid="waiting-cover-input" style={{ display: 'none' }} />
        </label>
        {hasCover && (
          <button type="button" onClick={removeCover} disabled={busy} style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.12)', background: 'transparent', color: 'rgba(255,255,255,0.55)', fontSize: 11, fontFamily: COND, cursor: 'pointer' }}>Remove</button>
        )}
      </div>

      <label style={labelStyle} htmlFor="waiting-title">TITLE</label>
      <input id="waiting-title" value={title} maxLength={80} placeholder="Not live yet" onChange={function (e) { setTitle(e.target.value); }} style={inputStyle} />

      <label style={labelStyle} htmlFor="waiting-starts">STARTS AT <span style={{ textTransform: 'none', letterSpacing: 0 }}>(empty = your next scheduled stream)</span></label>
      <input id="waiting-starts" type="datetime-local" value={startsAt} onChange={function (e) { setStartsAt(e.target.value); }} style={inputStyle} />

      <button type="button" onClick={function () { save(true); }} disabled={busy || !startsAt || !props.shareUrl} data-testid="waiting-copy-countdown"
        title={startsAt ? 'Saves this start time and copies your watch link' : 'Pick a start time first'}
        style={{ width: '100%', marginTop: 10, padding: '8px', borderRadius: 8, border: '1px solid rgba(212,175,55,0.35)', background: 'rgba(212,175,55,0.08)', color: '#d4af37', fontFamily: COND, fontWeight: 800, fontSize: 12, letterSpacing: '0.1em', cursor: busy || !startsAt ? 'default' : 'pointer', opacity: !startsAt ? 0.5 : 1 }}>
        ⏱ SAVE &amp; COPY COUNTDOWN LINK
      </button>
      <button type="button" onClick={function () { save(false); }} disabled={busy} data-testid="waiting-save"
        style={{ width: '100%', marginTop: 6, padding: '9px', borderRadius: 8, border: 'none', background: PINK, color: '#fff', fontFamily: COND, fontWeight: 800, fontSize: 13, letterSpacing: '0.1em', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 }}>
        {busy ? 'SAVING…' : 'SAVE WAITING SCREEN'}
      </button>
      {msg && <div role="status" style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', fontFamily: COND, marginTop: 6 }}>{msg}</div>}

      {props.shareUrl && (
        <button type="button" onClick={function () { setShowPreview(!showPreview); }} data-testid="waiting-preview-toggle"
          style={{ width: '100%', marginTop: 8, padding: '6px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.12)', background: 'transparent', color: 'rgba(255,255,255,0.65)', fontFamily: COND, fontWeight: 700, fontSize: 11, letterSpacing: '0.08em', cursor: 'pointer' }}>
          {showPreview ? 'HIDE PREVIEW' : '👁 PREVIEW AS VIEWERS SEE IT'}
        </button>
      )}
      {showPreview && props.shareUrl && (
        <div style={{ marginTop: 6 }}>
          <iframe key={previewKey} src={previewUrl(props.shareUrl)} title="Watch link preview" data-testid="waiting-preview"
            style={{ width: '100%', aspectRatio: '16 / 9', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, background: '#0E0C09', display: 'block' }} />
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: COND, marginTop: 3 }}>The real watch page. Your preview isn’t counted as a viewer.</div>
        </div>
      )}
    </div>
  );
}
