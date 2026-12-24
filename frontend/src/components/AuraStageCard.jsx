import React, { useEffect, useState } from 'react';
import VoiceTypeButton from './VoiceTypeButton.jsx';
import { speak } from './AuraVoice.jsx';

// AURA on stage (server/lib/auraStage.js). AuraStageToggle is the host's
// button; AuraStageCard is AURA's tile, which everyone in the room sees while
// AURA is on stage: its latest answer as a caption, read aloud on this device
// unless muted here. Anyone asks with "@aura" in chat; the host and co-hosts
// can also type or say a question right on the tile.

var MONO = "'DM Mono',monospace";
var MUTE_KEY = 'sw_aura_stage_muted';

export function AuraStageToggle({ socket, on, addToast }) {
  var [busy, setBusy] = useState(false);
  return (
    <button data-testid="aura-stage-toggle" disabled={busy} aria-pressed={!!on}
      title={on ? 'Take AURA off stage' : 'Put AURA, your AI co-host, on stage: people ask it questions with @aura in chat'}
      onClick={function() {
        if (!socket || busy) return;
        setBusy(true);
        socket.timeout(8000).emit('aura-stage:set', { on: !on }, function(err, r) {
          setBusy(false);
          if (err || !r || !r.ok) { if (addToast) addToast((r && r.error) || 'Could not change AURA', 'error'); return; }
          if (addToast) addToast(!on ? 'AURA is on stage. Anyone can ask with @aura in chat.' : 'AURA left the stage', 'info');
        });
      }}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: on ? 'rgba(var(--gold-rgb),.2)' : 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 999, padding: '0 10px', minHeight: 30, fontFamily: MONO, fontSize: 10, color: 'var(--gold-ink)', cursor: busy ? 'wait' : 'pointer', letterSpacing: .5 }}>
      ✨ AURA{on ? ' ON' : ''}
    </button>
  );
}

export function AuraStageCard({ socket, line, thinking, mode, crew, addToast }) {
  var [muted, setMuted] = useState(function() { try { return localStorage.getItem(MUTE_KEY) === '1'; } catch (e) { return false; } });
  var [q, setQ] = useState('');
  var [sending, setSending] = useState(false);

  // Read each new answer aloud on this device (the device's own voice).
  useEffect(function() {
    if (!line || !line.text || muted) return;
    speak(line.text, mode || line.mode);
  }, [line && line.ts, line && line.text]);

  var ask = function(text, spoken) {
    var t = String(text || '').trim();
    if (!t || !socket || sending) return;
    setSending(true);
    socket.timeout(30000).emit('aura:ask', { text: t, spoken: !!spoken }, function(err, r) {
      setSending(false);
      if (err || !r || !r.ok) {
        var why = r && r.reason === 'room_busy' ? 'AURA is still answering: try again in a few seconds'
          : r && r.reason === 'resting' ? 'AURA is resting: it has answered a lot this hour'
          : 'AURA couldn\u2019t answer that';
        if (addToast) addToast(why, 'info');
        return;
      }
      setQ('');
    });
  };

  var toggleMute = function() {
    var next = !muted; setMuted(next);
    try { localStorage.setItem(MUTE_KEY, next ? '1' : '0'); } catch (e) {}
    if (next && typeof window !== 'undefined' && window.speechSynthesis) { try { window.speechSynthesis.cancel(); } catch (e) {} }
  };

  return (
    <div data-testid="aura-stage-card" role="region" aria-label="AURA, AI co-host"
      style={{ margin: '0 14px 10px', display: 'flex', gap: 12, alignItems: 'flex-start', padding: '10px 12px', borderRadius: 12, background: 'linear-gradient(135deg,rgba(var(--gold-rgb),.14),rgba(var(--gold-rgb),.04))', border: '1px solid rgba(var(--gold-rgb),.35)' }}>
      <div aria-hidden="true" style={{ width: 44, height: 44, flexShrink: 0, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, background: 'rgba(var(--gold-rgb),.2)', boxShadow: thinking ? '0 0 0 3px rgba(var(--gold-rgb),.55)' : 'none', transition: 'box-shadow .3s' }}>✨</div>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: 14 }}>AURA</strong>
          <span style={{ fontFamily: MONO, fontSize: 9, letterSpacing: .5, color: 'var(--gold-ink)' }}>AI CO-HOST</span>
          <button data-testid="aura-stage-mute" onClick={toggleMute} aria-pressed={muted} title={muted ? 'Read AURA\u2019s answers aloud on this device' : 'Don\u2019t read AURA aloud on this device'}
            style={{ marginLeft: 'auto', background: 'none', border: '1px solid rgba(var(--ink-rgb),.15)', borderRadius: 999, padding: '0 8px', minHeight: 26, fontSize: 11, cursor: 'pointer', color: 'inherit' }}>
            {muted ? '🔇 Muted here' : '🔊 Voice on'}
          </button>
        </div>
        <div data-testid="aura-stage-caption" aria-live="polite" style={{ fontSize: 13, lineHeight: 1.45 }}>
          {thinking ? <span style={{ opacity: .7 }}>Thinking{thinking.username ? ' about ' + thinking.username + '\u2019s question' : ''}…</span>
            : line ? <span>{line.answerTo && line.answerTo.username ? <span style={{ opacity: .65 }}>@{line.answerTo.username}: </span> : null}{line.text}</span>
            : <span style={{ opacity: .7 }}>Ask me anything: type <b>@aura</b> and your question in chat.</span>}
        </div>
        {crew && (
          <form onSubmit={function(e) { e.preventDefault(); ask(q, false); }} style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 2 }}>
            <input data-testid="aura-ask-input" value={q} maxLength={240} placeholder="Ask AURA…" aria-label="Ask AURA a question" onChange={function(e) { setQ(e.target.value); }}
              style={{ flex: 1, minWidth: 0, minHeight: 32, borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.15)', padding: '0 10px', background: 'var(--card, transparent)', color: 'inherit', fontSize: 13 }} />
            <VoiceTypeButton onText={function(t) { ask(t, true); }} addToast={addToast} />
            <button data-testid="aura-ask-send" type="submit" disabled={sending || !q.trim()}
              style={{ minHeight: 32, borderRadius: 8, border: 'none', padding: '0 12px', background: 'var(--gold)', color: 'var(--on-gold)', fontWeight: 700, fontSize: 12, cursor: 'pointer', opacity: sending || !q.trim() ? .6 : 1 }}>ASK</button>
          </form>
        )}
      </div>
    </div>
  );
}
