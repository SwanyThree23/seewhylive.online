// AI transcript of the whole stage (server/lib/stageTranscriber.js).
// Host: a switch. When it's on, everyone else on stage is asked first and is
// transcribed only after they tap Allow; they can stop at any time, which also
// removes their lines. The transcript feeds the host's Remix Studio
// (AI podcasts, songs, mini dramas) and notebooks.
// props: socket, role, initial ({ on, allowed, mine } from the join state)
import React, { useEffect, useState } from 'react';

var GOLD = '#C9A84C';

export default function StageTranscript(props) {
  var socket = props.socket;
  var role = props.role;
  var isHost = role === 'host';
  var onStage = role === 'host' || role === 'cohost' || role === 'guest';
  var [st, setSt] = useState(props.initial || { on: false, allowed: [], mine: false });
  var [busy, setBusy] = useState(false);
  var [note, setNote] = useState('');
  var [later, setLater] = useState(false);

  useEffect(function() { if (props.initial) setSt(props.initial); }, [props.initial]);
  useEffect(function() {
    if (!socket) return;
    var on = function(s) { if (s) setSt(s); };
    socket.on('stage-transcribe', on);
    socket.emit('stage-transcribe:state', {}, on);
    return function() { socket.off('stage-transcribe', on); };
  }, [socket]);

  if (!socket || !onStage) return null;

  var setOn = function(v, always) {
    setBusy(true); setNote('');
    var msg = { on: v };
    if (typeof always === 'boolean') msg.always = always;
    var send = function(retry) {
      socket.emit('stage-transcribe:set', msg, function(r) {
        // Tapped while the room was still reconnecting: the server doesn't know
        // this device is the host yet. Try once more after a moment.
        if (r && !r.ok && /Only the host/.test(r.error || '') && retry) { setTimeout(function() { send(false); }, 2000); return; }
        setBusy(false);
        if (!r || !r.ok) {
          setNote(/Only the host/.test((r && r.error) || '') ? 'This device isn’t connected as the room’s host yet. Wait a moment, or sign in as the host, and try again.' : ((r && r.error) || 'Could not change it.'));
          return;
        }
        setSt(r.state);
      });
    };
    send(true);
  };
  var choose = function(allow) {
    setBusy(true); setNote('');
    socket.emit('stage-transcribe:consent', { allow: allow }, function(r) {
      setBusy(false);
      if (!r || !r.ok) { setNote((r && r.error) || 'Could not save your choice.'); return; }
      setSt(r.state);
      if (!allow) { setLater(true); setNote(r.removed ? 'Stopped. Your ' + r.removed + ' line' + (r.removed === 1 ? '' : 's') + ' were removed from the transcript.' : 'You won\u2019t be transcribed.'); }
    });
  };

  var box = { background: 'rgba(201,168,76,.08)', border: '1px solid rgba(201,168,76,.35)', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 8, color: 'var(--text)', fontSize: 13, lineHeight: 1.45 };
  var btn = function(primary) {
    return { minHeight: 40, padding: '0 14px', borderRadius: 10, cursor: busy ? 'default' : 'pointer', fontWeight: 700, fontSize: 13,
      background: primary ? GOLD : 'transparent', color: primary ? '#0E0C09' : 'var(--text)', border: '1px solid ' + (primary ? GOLD : 'rgba(201,168,76,.45)') };
  };

  if (isHost) {
    return (
      <div data-testid="stage-transcript" style={box}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <strong>📝 AI transcript of the whole stage</strong>
          <button data-testid="stage-transcript-toggle" disabled={busy} style={btn(!st.on)} onClick={function() { setOn(!st.on); }}>{st.on ? 'Turn off' : 'Turn on'}</button>
        </div>
        <div style={{ color: 'var(--muted)', fontSize: 12 }}>
          Everyone on stage, with their names, goes into this show’s transcript for your Remix Studio: AI podcasts, songs, mini dramas and notebooks.
          Each guest is asked first and only transcribed after they tap Allow. Audio isn’t kept.
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer', minHeight: 32 }}>
          <input data-testid="stage-transcript-always" type="checkbox" disabled={busy} checked={!!st.always}
            onChange={function(e) { setOn(e.target.checked ? true : st.on, e.target.checked); }} style={{ width: 18, height: 18, accentColor: GOLD }} />
          Always on for my shows (guests are still asked each time)
        </label>
        {st.on && <div data-testid="stage-transcript-allowed" style={{ fontSize: 12 }}>Transcribing: {st.allowed && st.allowed.length ? st.allowed.join(', ') : 'nobody yet'}</div>}
        {note && <div role="alert" style={{ fontSize: 12, color: '#FF6B6B' }}>{note}</div>}
      </div>
    );
  }

  if (!st.on) return null;
  if (st.mine) {
    return (
      <div data-testid="stage-transcript" style={Object.assign({}, box, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' })}>
        <span>📝 You’re in the host’s AI transcript.</span>
        <button data-testid="stage-transcript-stop" disabled={busy} style={btn(false)} onClick={function() { choose(false); }}>Stop</button>
      </div>
    );
  }
  if (later) return note ? <div data-testid="stage-transcript" role="status" style={Object.assign({}, box, { fontSize: 12 })}>{note}</div> : null;
  return (
    <div data-testid="stage-transcript-ask" role="dialog" aria-label="AI transcript" style={box}>
      <strong>📝 The host is making an AI transcript of this show</strong>
      <div>
        It turns what’s said into AI-made podcasts, songs and mini dramas, labelled as AI. May your voice be included, with your name?
        Your audio isn’t kept, and you can stop at any time, which removes your lines. This is separate from recording and from selling the replay.
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button data-testid="stage-transcript-allow" disabled={busy} style={btn(true)} onClick={function() { choose(true); }}>Allow</button>
        <button data-testid="stage-transcript-no" disabled={busy} style={btn(false)} onClick={function() { setLater(true); }}>No thanks</button>
      </div>
      {note && <div role="alert" style={{ fontSize: 12, color: '#FF6B6B' }}>{note}</div>}
    </div>
  );
}
