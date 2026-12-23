import React, { useEffect, useRef, useState } from 'react';

// Voice typing: tap the mic, talk, tap again (or wait a minute). The audio is
// turned into tidy text on the server (/api/voice/dictate, lib/dictation.js)
// and handed to onText. Hidden when the site hasn't switched it on or the
// browser can't record.

var statusCache = null;
function voiceStatus() {
  if (!statusCache) statusCache = fetch('/api/voice/status').then(function (r) { return r.ok ? r.json() : { ready: false }; }).catch(function () { return { ready: false }; });
  return statusCache;
}
function pickType() {
  var MR = window.MediaRecorder;
  if (!MR || !MR.isTypeSupported) return '';
  var opts = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  for (var i = 0; i < opts.length; i++) if (MR.isTypeSupported(opts[i])) return opts[i];
  return '';
}

// Join dictated text onto what's already in a field.
export function appendText(prev, text) {
  var p = String(prev || '');
  if (!text) return p;
  if (!p.trim()) return text;
  var head = p.replace(/[ \t]*$/, '');
  // Mid-sentence (no . ! ? or new line before it): carry on in lower case, except "I".
  var t = /[.!?\n]$/.test(head) || /^I\b/.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1);
  return head + (/\n$/.test(head) ? '' : ' ') + t;
}

export default function VoiceTypeButton(props) {
  var [ready, setReady] = useState(false);
  var [state, setState] = useState('idle'); // idle | rec | busy
  var [secs, setSecs] = useState(0);
  var rec = useRef(null);
  var timer = useRef(null);
  var stopAt = useRef(null);

  useEffect(function () {
    var off = false;
    if (!navigator.mediaDevices || !pickType()) return;
    voiceStatus().then(function (s) { if (!off) setReady(!!s.ready); });
    return function () { off = true; };
  }, []);
  useEffect(function () { return function () { clearInterval(timer.current); clearTimeout(stopAt.current); if (rec.current && rec.current.state !== 'inactive') rec.current.stop(); }; }, []);

  if (!ready) return null;
  var toast = props.addToast || function () {};

  var send = function (blob, type) {
    setState('busy');
    var tok = ''; try { tok = localStorage.getItem('sw_token') || ''; } catch (e) { tok = ''; }
    fetch('/api/voice/dictate', { method: 'POST', headers: { 'Content-Type': type.split(';')[0], Authorization: 'Bearer ' + tok }, body: blob })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Could not hear that'); return j; }); })
      .then(function (j) { if (j.text) props.onText(j.text); else toast('Didn\u2019t catch anything. Try again.', 'info'); })
      .catch(function (e) { toast(e.message, 'error'); })
      .then(function () { setState('idle'); });
  };

  var start = function () {
    var type = pickType();
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then(function (stream) {
      var chunks = [];
      var r = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32000 });
      r.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      r.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        clearInterval(timer.current); clearTimeout(stopAt.current);
        send(new Blob(chunks, { type: type }), type);
      };
      rec.current = r; r.start(); setState('rec'); setSecs(0);
      timer.current = setInterval(function () { setSecs(function (s) { return s + 1; }); }, 1000);
      stopAt.current = setTimeout(function () { if (r.state !== 'inactive') r.stop(); }, 60000);
    }).catch(function () { toast('Allow the microphone to use voice typing.', 'error'); });
  };
  var stop = function () { if (rec.current && rec.current.state !== 'inactive') rec.current.stop(); };

  var on = state === 'rec';
  var label = on ? 'Stop and type it (' + secs + 's)' : state === 'busy' ? 'Turning your voice into text' : 'Voice typing: tap and talk';
  return (
    <button type="button" data-testid={props.testid || 'voice-type'} aria-label={label} title={label} aria-pressed={on}
      disabled={state === 'busy' || props.disabled} onClick={on ? stop : start}
      style={Object.assign({ flexShrink: 0, minWidth: 44, minHeight: 44, borderRadius: 10, cursor: state === 'busy' ? 'wait' : 'pointer', fontSize: 16,
        border: '1px solid ' + (on ? '#FF1A3C' : 'rgba(var(--gold-rgb),.3)'), background: on ? 'rgba(255,26,60,.12)' : 'transparent', color: on ? '#FF1A3C' : 'var(--text)',
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4, padding: '0 8px' }, props.style)}>
      <span aria-hidden="true">{state === 'busy' ? '⏳' : on ? '⏺' : '🎤'}</span>
      {on && <span style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>{secs}s</span>}
    </button>
  );
}
