import React, { useState } from 'react';

// Report someone in the room (a chat message or a person on stage). Reports
// go to the hosts right away and to the platform's safety queue. Hosts and
// co-hosts also get "Flag as under 18", which takes the person out of the
// room until an ID check.
var CATS = [
  { id: 'minor_safety',       label: 'May be under 18' },
  { id: 'child_exploitation', label: 'Child sexual exploitation' },
  { id: 'self_harm',          label: 'Self-harm or suicide risk' },
  { id: 'violence',           label: 'Violence or threats' },
  { id: 'harassment',         label: 'Harassment or bullying' },
  { id: 'hate',               label: 'Hate speech' },
  { id: 'sexual',             label: 'Sexual content' },
  { id: 'scam',               label: 'Scam or fraud' },
  { id: 'impersonation',      label: 'Impersonation' },
  { id: 'spam',               label: 'Spam' },
  { id: 'other',              label: 'Something else' },
];

export default function ReportSheet(props) {
  // props: socket, target { messageId?, userId?, name, excerpt? }, canFlag, onClose, addToast
  var t = props.target || {};
  var [cat, setCat] = useState('');
  var [details, setDetails] = useState('');
  var [busy, setBusy] = useState(false);
  var toast = function(m, k) { if (props.addToast) props.addToast(m, k); };

  var send = function() {
    if (!cat || busy || !props.socket) return;
    setBusy(true);
    props.socket.emit('safety:report', { messageId: t.messageId, targetUserId: t.userId, targetName: t.name, category: cat, details: details }, function(ack) {
      setBusy(false);
      if (ack && ack.ok) { toast('Report sent. Thank you for keeping SeeWhy safe.', 'success'); props.onClose(); }
      else toast(ack && ack.error === 'rate_limited' ? 'You have sent a lot of reports. Try again later.' : 'Could not send the report', 'error');
    });
  };
  var flag = function() {
    if (busy || !props.socket) return;
    setBusy(true);
    props.socket.emit('safety:flag-minor', { messageId: t.messageId, userId: t.userId }, function(ack) {
      setBusy(false);
      if (ack && ack.ok) { toast((t.name || 'They') + ' was removed pending an ID check.', 'success'); props.onClose(); }
      else toast(ack && ack.error === 'id_verified_adult' ? 'They have already proven they are an adult with ID.' : 'Could not flag them', 'error');
    });
  };

  return (
    <div data-testid="report-sheet" onClick={function(e) { if (e.target === e.currentTarget) props.onClose(); }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.8)', zIndex: 9600, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: 460, background: 'var(--surf)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: '18px 18px 0 0', padding: '18px 18px 28px', maxHeight: '85vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 22, color: 'var(--text)', letterSpacing: 1 }}>⚑ Report {t.name || 'this person'}</div>
          <button onClick={props.onClose} style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 20, cursor: 'pointer' }}>✕</button>
        </div>
        {t.excerpt ? <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--muted)', background: 'var(--bg)', borderRadius: 8, padding: '8px 10px', marginBottom: 10, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>“{t.excerpt}”</div> : null}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
          {CATS.map(function(c) {
            var on = cat === c.id;
            return (
              <button key={c.id} data-testid={'report-cat-' + c.id} onClick={function() { setCat(c.id); }}
                style={{ textAlign: 'left', background: on ? 'rgba(var(--gold-rgb),.15)' : 'rgba(var(--ink-rgb),.03)', border: '1px solid ' + (on ? 'var(--gold)' : 'rgba(var(--ink-rgb),.08)'), borderRadius: 10, padding: '10px 12px', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 15, cursor: 'pointer' }}>
                {c.label}
              </button>
            );
          })}
        </div>
        <textarea value={details} onChange={function(e) { setDetails(e.target.value.slice(0, 1000)); }} placeholder="What happened? (optional)"
          style={{ width: '100%', boxSizing: 'border-box', minHeight: 64, background: 'var(--bg)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 10, padding: 10, color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 14, outline: 'none', marginBottom: 10 }} />
        <button data-testid="report-send" onClick={send} disabled={!cat || busy}
          style={{ width: '100%', background: cat ? 'linear-gradient(135deg,#800020,#C01838)' : 'var(--card2)', border: 'none', borderRadius: 12, padding: 13, color: 'var(--text)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, letterSpacing: 1.2, cursor: cat ? 'pointer' : 'default' }}>
          {busy ? 'SENDING…' : 'SEND REPORT'}
        </button>
        {props.canFlag ? (
          <button data-testid="report-flag-minor" onClick={flag} disabled={busy}
            style={{ width: '100%', marginTop: 8, background: 'transparent', border: '1px solid #FF6B81', borderRadius: 12, padding: 11, color: '#FF6B81', fontFamily: "'Bebas Neue',sans-serif", fontSize: 16, letterSpacing: 1.5, cursor: 'pointer' }}>
            🔞 FLAG AS UNDER 18 · REMOVE PENDING ID CHECK
          </button>
        ) : null}
        <div style={{ marginTop: 10, fontFamily: "'DM Mono',monospace", fontSize: 10, color: 'var(--muted)', lineHeight: 1.5 }}>
          If someone is in immediate danger, call your local emergency number. In the US, call or text 988 for the Suicide &amp; Crisis Lifeline.
        </div>
      </div>
    </div>
  );
}
