import NewsletterSignup from './NewsletterSignup.jsx';
import React, { useState } from 'react';

// "That's a wrap" — shown to viewers when the host ends the stream.
// Offers a next step (the room's saved conversation) instead of a dead end.

var GOLD = 'var(--gold)';
var INK = 'var(--text)';
var MUTED = 'var(--muted)';
var FONT = "'Barlow Condensed',sans-serif";
var MONO = "'DM Mono',monospace";

function possessive(name) {
  if (!name) return 'the host’s';
  return name + (/s$/i.test(name) ? '’' : '’s');
}

function timeOf(ts) {
  if (!ts) return '';
  var d = new Date(ts > 1e12 ? ts : ts * 1000);
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export default function WrapScreen(props) {
  var info = props.info || {};
  var [thread, setThread] = useState(null);
  var [loading, setLoading] = useState(false);
  var [error, setError] = useState('');

  var where = possessive(info.hostName) + ' community';
  var canContinue = !!info.threadAvailable;

  var openThread = function() {
    if (!info.roomId) return;
    setLoading(true); setError('');
    fetch('/api/rooms/' + encodeURIComponent(info.roomId) + '/thread')
      .then(function(r) { if (!r.ok) throw new Error('unavailable'); return r.json(); })
      .then(function(d) { setThread(d); })
      .catch(function() { setError('The conversation isn’t available right now.'); })
      .then(function() { setLoading(false); });
  };

  var overlay = {
    position: 'fixed', inset: 0, zIndex: 9500, background: 'rgba(var(--bg-rgb),.94)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 18
  };
  var card = {
    width: '100%', maxWidth: 420, maxHeight: '88vh', display: 'flex', flexDirection: 'column',
    background: 'linear-gradient(180deg,var(--surf),var(--bg))', border: '1px solid rgba(var(--gold-rgb),.25)',
    borderRadius: 26, padding: '26px 22px', boxShadow: '0 10px 40px rgba(0,0,0,.6)'
  };
  var primary = {
    width: '100%', padding: '16px 18px', borderRadius: 999, border: 'none', cursor: 'pointer',
    background: 'linear-gradient(90deg,var(--gold),#E2C46E)', color: 'var(--on-gold)',
    fontFamily: FONT, fontSize: 19, fontWeight: 700
  };
  var secondary = {
    width: '100%', padding: '15px 18px', borderRadius: 999, cursor: 'pointer', marginTop: 12,
    background: 'transparent', border: '1px solid rgba(var(--ink-rgb),.22)', color: INK,
    fontFamily: FONT, fontSize: 19, fontWeight: 700
  };

  if (thread) {
    return (
      <div style={overlay} role="dialog" aria-label={where}>
        <div style={card}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button onClick={function() { setThread(null); }} aria-label="Back"
              style={{ background: 'none', border: 'none', color: 'var(--gold-ink)', fontSize: 22, cursor: 'pointer', padding: 0 }}>←</button>
            <div style={{ fontFamily: FONT, fontSize: 22, fontWeight: 700, color: INK }}>{where}</div>
          </div>
          {thread.title && <div style={{ fontFamily: MONO, fontSize: 10, color: MUTED, marginTop: 4 }}>From: {thread.title}</div>}
          <div style={{ marginTop: 14, overflowY: 'auto', flex: 1, minHeight: 120 }}>
            {(thread.announcements || []).map(function(a) {
              return (
                <div key={'a' + a.id} style={{ background: 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 14, padding: '10px 12px', marginBottom: 10 }}>
                  <div style={{ fontFamily: MONO, fontSize: 9, color: 'var(--gold-ink)', letterSpacing: 1 }}>📌 {a.author}</div>
                  <div style={{ fontFamily: FONT, fontSize: 16, color: INK, marginTop: 4, whiteSpace: 'pre-wrap' }}>{a.body}</div>
                </div>
              );
            })}
            {(thread.messages || []).length === 0 && (
              <div style={{ fontFamily: FONT, fontSize: 15, color: MUTED, textAlign: 'center', padding: 20 }}>No messages were saved from this room.</div>
            )}
            {(thread.messages || []).map(function(m) {
              return (
                <div key={'m' + m.id} style={{ padding: '7px 2px', borderBottom: '1px solid rgba(var(--ink-rgb),.04)' }}>
                  <span style={{ fontFamily: FONT, fontSize: 15, color: 'var(--gold-ink)', fontWeight: 700 }}>{m.user}</span>
                  <span style={{ fontFamily: MONO, fontSize: 9, color: MUTED, marginLeft: 8 }}>{timeOf(m.ts)}</span>
                  <div style={{ fontFamily: FONT, fontSize: 15, color: INK, wordBreak: 'break-word' }}>{m.text}</div>
                </div>
              );
            })}
          </div>
          <button style={secondary} onClick={props.onHome}>Back to Live Home</button>
        </div>
      </div>
    );
  }

  return (
    <div style={overlay} role="dialog" aria-label="The stream has ended">
      <div style={card}>
        <div style={{ width: 64, height: 64, borderRadius: 999, background: 'rgba(var(--gold-rgb),.12)', border: '1px solid rgba(var(--gold-rgb),.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--gold-ink)', fontSize: 28 }} aria-hidden="true">✓✓</div>
        <div style={{ fontFamily: FONT, fontSize: 36, fontWeight: 700, color: INK, marginTop: 18 }}>That's a wrap</div>
        <div style={{ fontFamily: FONT, fontSize: 18, color: INK, opacity: .85, marginTop: 8, lineHeight: 1.35 }}>
          {canContinue
            ? 'The stream has ended, but the conversation carries on in ' + where + '.' +
              (info.chatCount > 0 ? ' Everything said here is saved.' : '')
            : 'The stream has ended. Thanks for being here' + (info.hostName ? ' with ' + info.hostName : '') + '.'}
        </div>
        {error && <div style={{ fontFamily: MONO, fontSize: 10, color: '#FF6B81', marginTop: 12 }}>{error}</div>}
        {info.roomId && <NewsletterSignup roomId={info.roomId} style={{ alignItems: 'center', marginTop: 16 }} />}
        <div style={{ marginTop: 22 }}>
          {canContinue && (
            <button style={primary} onClick={openThread} disabled={loading}>
              {loading ? 'Opening…' : 'Continue in ' + where}
            </button>
          )}
          <button style={canContinue ? secondary : Object.assign({}, primary, { marginTop: 0 })} onClick={props.onHome}>Back to Live Home</button>
          <button onClick={props.onClose}
            style={{ width: '100%', marginTop: 10, background: 'none', border: 'none', color: MUTED, fontFamily: MONO, fontSize: 10, cursor: 'pointer', letterSpacing: 1 }}>
            STAY ON THIS PAGE
          </button>
        </div>
      </div>
    </div>
  );
}
