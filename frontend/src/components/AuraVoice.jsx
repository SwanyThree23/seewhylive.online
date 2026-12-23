import React, { useEffect, useRef, useState } from 'react';

// AURA extras for the host's AURA tab:
//  - PersonalityPreview: a sample line for each personality, and "Hear it"
//    in that personality's voice (this device's built-in speech, no AI call).
//  - AuraFeed: what AURA said in the room, newest first, with a voice toggle
//    that reads new lines aloud on this device only, and Copy.
export var SAMPLES = {
  hype: { line: 'LET\u2019S GOOO! Welcome in, everybody \u2014 we are LIVE and it\u2019s about to be electric!', rate: 1.12, pitch: 1.15 },
  sassy: { line: 'Oh, you made it? Fashionably late, I see. Grab a seat, the good part\u2019s starting.', rate: 1.0, pitch: 1.05 },
  calm: { line: 'Welcome. 42 people are here, chat is up 20% since the start. Let\u2019s take the next question.', rate: 0.92, pitch: 0.95 },
  kind: { line: 'So glad you\u2019re here tonight. Every one of you makes this community what it is.', rate: 0.95, pitch: 1.0 },
};
var VOICE_KEY = 'sw_aura_voice';

function canSpeak() { return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function'; }
export function speak(text, mode) {
  if (!canSpeak() || !text) return false;
  var s = SAMPLES[mode] || SAMPLES.hype;
  try {
    var u = new window.SpeechSynthesisUtterance(String(text).replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/gu, '').slice(0, 300));
    u.rate = s.rate; u.pitch = s.pitch;
    window.speechSynthesis.speak(u);
    return true;
  } catch (e) { return false; }
}

var MONO = "'DM Mono',monospace";
var small = { minHeight: 32, padding: '0 10px', borderRadius: 999, border: '1px solid rgba(var(--gold-rgb),.35)', background: 'transparent', color: 'var(--text)', fontSize: 12, cursor: 'pointer' };

export function PersonalityPreview(props) {
  var s = SAMPLES[props.mode] || SAMPLES.hype;
  return (
    <div data-testid="aura-preview" style={{ background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 10, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontFamily: MONO, fontSize: 9, color: 'var(--muted)', letterSpacing: 1 }}>SOUNDS LIKE · {String(props.mode || 'hype').toUpperCase()}</div>
      <div data-testid="aura-preview-line" style={{ fontSize: 14, lineHeight: 1.45, color: 'var(--text)' }}>“{s.line}”</div>
      {canSpeak() && <button type="button" data-testid="aura-preview-hear" style={Object.assign({}, small, { alignSelf: 'flex-start' })} onClick={function () { try { window.speechSynthesis.cancel(); } catch (e) {} speak(s.line, props.mode); }}>▶ Hear it</button>}
    </div>
  );
}

export function AuraFeed(props) {
  var list = props.messages || [];
  var [voice, setVoice] = useState(function () { try { return localStorage.getItem(VOICE_KEY) === '1'; } catch (e) { return false; } });
  var last = useRef(list[0] && list[0].ts);
  useEffect(function () {
    var top = list[0];
    if (!top || top.ts === last.current) return;
    last.current = top.ts;
    if (voice) speak(top.text, top.mode);
  }, [list, voice]);
  var toggle = function () {
    var v = !voice;
    setVoice(v);
    try { localStorage.setItem(VOICE_KEY, v ? '1' : '0'); } catch (e) {}
    if (!v) { try { window.speechSynthesis.cancel(); } catch (e) {} }
  };
  var copy = function () {
    var t = list.slice().reverse().map(function (m) { return '[' + new Date(m.ts).toLocaleTimeString() + '] AURA (' + m.mode + '): ' + m.text; }).join('\n');
    try { navigator.clipboard.writeText(t); if (props.addToast) props.addToast('AURA feed copied', 'success'); } catch (e) {}
  };
  return (
    <div data-testid="aura-feed" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, fontFamily: MONO, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2 }}>AURA IN YOUR ROOM</div>
        {canSpeak() && <button type="button" data-testid="aura-voice-toggle" aria-pressed={voice} onClick={toggle}
          style={Object.assign({}, small, voice ? { background: 'rgba(var(--gold-rgb),.16)', borderColor: 'var(--gold)', color: 'var(--gold-ink)' } : {})}>{voice ? '🔊 Voice on' : '🔈 Voice off'}</button>}
        {list.length > 0 && <button type="button" style={small} onClick={copy}>Copy</button>}
      </div>
      {list.length === 0 ? <div style={{ fontSize: 12, color: 'var(--muted)' }}>When AURA speaks in your live room (welcomes, thank-yous, milestones, the recap), it shows up here.</div> : (
        <ol data-testid="aura-feed-list" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 220, overflowY: 'auto' }}>
          {list.map(function (m, i) {
            return (
              <li key={m.ts + ':' + i} style={{ fontSize: 13, lineHeight: 1.4, padding: '6px 8px', borderRadius: 8, background: 'rgba(var(--gold-rgb),.06)', color: 'var(--text)' }}>
                <span style={{ fontFamily: MONO, fontSize: 9, color: 'var(--muted)', marginRight: 6 }}>{new Date(m.ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} · {String(m.mode).toUpperCase()}</span>{m.text}
              </li>
            );
          })}
        </ol>
      )}
      <div style={{ fontSize: 10, color: 'var(--muted)' }}>Voice reads new lines aloud on this device only, with its built-in speech. Viewers don’t hear it.</div>
    </div>
  );
}
