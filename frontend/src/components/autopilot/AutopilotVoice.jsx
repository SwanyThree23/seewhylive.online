import React, { useEffect, useRef, useState } from 'react';

// 🔊 Autopilot's spoken lines, read aloud by this device's own voice (any
// language it has). Not on the host's or co-host's device, so the mic doesn't
// pick it up twice. Viewers can mute it; the lines are in chat too.
var KEY = 'sw_autopilot_voice_off';
var BCP = { en: 'en-US', es: 'es-ES', fr: 'fr-FR', pt: 'pt-BR', de: 'de-DE', ar: 'ar-SA', ru: 'ru-RU', hi: 'hi-IN', zh: 'zh-CN', ja: 'ja-JP', ko: 'ko-KR', it: 'it-IT' };

export function voiceFor(lang, voices) {
  var tag = BCP[lang] || lang;
  var list = voices || [];
  return list.filter(function (v) { return v.lang === tag; })[0] || list.filter(function (v) { return String(v.lang || '').slice(0, 2) === lang; })[0] || null;
}

export default function AutopilotVoice(props) {
  var [off, setOff] = useState(function () { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } });
  var [speaking, setSpeaking] = useState(false);
  var offRef = useRef(off); offRef.current = off;
  var crew = props.role === 'host' || props.role === 'cohost';
  useEffect(function () {
    if (!props.socket || crew) return undefined;
    var synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    function onSpeak(m) {
      if (!m || !Array.isArray(m.lines) || offRef.current || !synth || !window.SpeechSynthesisUtterance) return;
      var voices = synth.getVoices ? synth.getVoices() : [];
      m.lines.slice(0, 5).forEach(function (l, i) {
        var u = new window.SpeechSynthesisUtterance(String(l.text || '').slice(0, 200));
        u.lang = BCP[l.lang] || 'en-US';
        var v = voiceFor(l.lang, voices); if (v) u.voice = v;
        u.onstart = function () { setSpeaking(true); };
        if (i === m.lines.length - 1) u.onend = u.onerror = function () { setSpeaking(false); };
        synth.speak(u);
      });
    }
    props.socket.on('autopilot:speak', onSpeak);
    return function () { props.socket.off('autopilot:speak', onSpeak); };
  }, [props.socket, crew]);
  if (crew || !speaking) return null;
  var mute = function () {
    setOff(true); setSpeaking(false);
    try { localStorage.setItem(KEY, '1'); window.speechSynthesis.cancel(); } catch (e) {}
  };
  return (
    <div data-testid="ap-voice" role="status" style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 'calc(96px + env(safe-area-inset-bottom, 0px))', zIndex: 60,
      display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px 8px 14px', borderRadius: 999, background: 'var(--card, #fff)', color: 'var(--text)', boxShadow: '0 6px 24px rgba(0,0,0,.18)', fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap' }}>
      🔊 Autopilot is speaking
      <button type="button" data-testid="ap-voice-mute" onClick={mute} style={{ border: '1px solid rgba(var(--ink-rgb),.2)', background: 'transparent', color: 'inherit', borderRadius: 999, padding: '6px 12px', minHeight: 36, fontWeight: 700, cursor: 'pointer' }}>Mute</button>
    </div>
  );
}
