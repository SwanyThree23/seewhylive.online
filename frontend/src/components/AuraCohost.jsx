// AURA as a talking AI co-host in the room (always shown as AI).
// The host turns it on; then saying "AURA ..." on camera and pausing gets a
// short spoken answer. Each device speaks the line with its own voice engine
// (no audio is streamed), shows it in a bubble marked AI, and stops talking
// the moment the server says someone spoke over it. Anyone can mute AURA's
// voice on their own device.
// props: socket, role ('host' gets the switch), onState(state)
import React, { useEffect, useRef, useState } from 'react';

var GOLD = '#C9A84C';
var CREAM = '#F0E8D4';
var MODES = [
  { id: 'kind', label: 'Kind' },
  { id: 'hype', label: 'Hype' },
  { id: 'calm', label: 'Calm' },
  { id: 'sassy', label: 'Sassy' }
];

function readMuted() { try { return localStorage.getItem('sw_aura_voice_muted') === '1'; } catch (e) { return false; } }

export default function AuraCohost(props) {
  var socket = props.socket;
  var isHost = props.role === 'host';
  var [state, setState] = useState({ on: false });
  var [line, setLine] = useState(null);
  var [thinking, setThinking] = useState(false);
  var [muted, setMuted] = useState(readMuted());
  var [mode, setMode] = useState('kind');
  var [busy, setBusy] = useState(false);
  var [note, setNote] = useState('');
  var mutedRef = useRef(muted);
  var hideRef = useRef(null);
  var onStateRef = useRef(props.onState);
  onStateRef.current = props.onState;
  mutedRef.current = muted;

  useEffect(function() {
    if (!socket) return;
    function apply(st) {
      var s = st || { on: false };
      setState(s);
      if (s.mode) setMode(s.mode);
      if (onStateRef.current) onStateRef.current(s);
      if (!s.on) { setLine(null); setThinking(false); stopVoice(); }
    }
    function stopVoice() { try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {} }
    function onSay(d) {
      if (!d || !d.text) return;
      setThinking(false);
      setLine({ id: d.id, text: String(d.text).slice(0, 300) });
      if (hideRef.current) clearTimeout(hideRef.current);
      hideRef.current = setTimeout(function() { setLine(null); }, Math.max(4000, (d.durationMs || 0) + 2500));
      if (!mutedRef.current && window.speechSynthesis && window.SpeechSynthesisUtterance) {
        try {
          window.speechSynthesis.cancel();
          var u = new window.SpeechSynthesisUtterance(String(d.text));
          u.rate = 1.05;
          window.speechSynthesis.speak(u);
        } catch (e) {}
      }
    }
    function onStop(d) {
      setThinking(false);
      stopVoice();
      if (d && d.reason === 'interrupted') setLine(function(l) { return l ? Object.assign({}, l, { cut: true }) : l; });
    }
    function onThinking() { setThinking(true); }
    function onResting() { setThinking(false); setNote('AURA is resting: the hourly limit is reached.'); setTimeout(function() { setNote(''); }, 6000); }
    socket.on('aura-cohost:state', apply);
    socket.on('aura-cohost:say', onSay);
    socket.on('aura-cohost:stop', onStop);
    socket.on('aura-cohost:thinking', onThinking);
    socket.on('aura-cohost:resting', onResting);
    socket.emit('aura-cohost:state', {}, function(res) { if (res && res.state) apply(res.state); });
    return function() {
      socket.off('aura-cohost:state', apply);
      socket.off('aura-cohost:say', onSay);
      socket.off('aura-cohost:stop', onStop);
      socket.off('aura-cohost:thinking', onThinking);
      socket.off('aura-cohost:resting', onResting);
      if (hideRef.current) clearTimeout(hideRef.current);
      stopVoice();
    };
  }, [socket]);

  function toggle(nextOn, nextMode) {
    if (!socket || busy) return;
    setBusy(true);
    socket.emit('aura-cohost:set', { on: nextOn, mode: nextMode || mode }, function(res) {
      setBusy(false);
      if (!res || !res.ok) { setNote((res && res.error) || 'Could not change the AI co-host'); setTimeout(function() { setNote(''); }, 5000); return; }
      if (res.state) { setState(res.state); if (onStateRef.current) onStateRef.current(res.state); }
    });
  }

  function toggleMute() {
    var n = !muted;
    setMuted(n);
    try { localStorage.setItem('sw_aura_voice_muted', n ? '1' : '0'); } catch (e) {}
    if (n) { try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {} }
  }

  var chip = { fontFamily: "'DM Mono',monospace", fontSize: 10, letterSpacing: 1, borderRadius: 999, padding: '5px 10px', cursor: 'pointer', border: '1px solid rgba(201,168,76,.5)', background: 'rgba(14,12,9,.85)', color: CREAM };

  return (
    <div data-testid="aura-cohost" style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
      {isHost && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <button type="button" data-testid="aura-cohost-toggle" disabled={busy}
            onClick={function() { toggle(!state.on); }}
            style={Object.assign({}, chip, state.on ? { background: GOLD, color: '#0E0C09', borderColor: GOLD } : {})}>
            {state.on ? 'AI CO-HOST ON' : 'AI CO-HOST OFF'}
          </button>
          {state.on && MODES.map(function(m) {
            return (
              <button key={m.id} type="button" disabled={busy} onClick={function() { setMode(m.id); toggle(true, m.id); }}
                style={Object.assign({}, chip, { padding: '4px 8px', opacity: mode === m.id ? 1 : 0.6, borderColor: mode === m.id ? GOLD : 'rgba(201,168,76,.25)' })}>
                {m.label}
              </button>
            );
          })}
        </div>
      )}
      {isHost && state.on && (
        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: 'rgba(240,232,212,.7)', maxWidth: 320, lineHeight: 1.5 }}>
          Say "AURA" and your question, then pause. It listens through your mic's captions while it is on. Viewers can ask too, with @aura in chat.
        </div>
      )}
      {!isHost && state.on && (
        <div data-testid="aura-chat-hint" style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: 'rgba(240,232,212,.7)', maxWidth: 320, lineHeight: 1.5 }}>
          Ask AURA: type @aura and your question in chat.
        </div>
      )}
      {state.on && (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, letterSpacing: 1, color: GOLD }}>
            AURA · AI CO-HOST{thinking ? ' · thinking…' : ''}
          </span>
          <button type="button" data-testid="aura-voice-mute" onClick={toggleMute} style={Object.assign({}, chip, { padding: '3px 8px' })}>
            {muted ? 'Voice off here' : 'Voice on'}
          </button>
        </div>
      )}
      {line && (
        <div data-testid="aura-cohost-line" role="status" aria-live="polite"
          style={{ maxWidth: 360, background: 'rgba(14,12,9,.92)', border: '1px solid ' + GOLD, borderRadius: 10, padding: '8px 12px', color: CREAM, fontSize: 13, lineHeight: 1.45, opacity: line.cut ? 0.6 : 1 }}>
          <span style={{ display: 'inline-block', fontFamily: "'DM Mono',monospace", fontSize: 9, letterSpacing: 1, background: GOLD, color: '#0E0C09', borderRadius: 4, padding: '1px 5px', marginRight: 6 }}>AI</span>
          {line.text}
        </div>
      )}
      {note && <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: '#FF1A3C' }}>{note}</div>}
    </div>
  );
}
