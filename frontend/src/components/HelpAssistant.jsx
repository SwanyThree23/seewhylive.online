import React, { useEffect, useRef, useState } from 'react';

// Help assistant: answers "how do I…" questions and can point at the right
// button with a gold ring. It explains only; it never presses anything.

var GOLD = 'var(--gold)';
var INK = 'var(--text)';
var MUTED = 'var(--muted)';
var BG = 'var(--bg)';
var FONT = "'Barlow Condensed',sans-serif";
var MONO = "'DM Mono',monospace";

var QUICK = [
  { id: 'go_live', title: 'Go live' },
  { id: 'replays', title: 'Replays' },
  { id: 'hand', title: 'Join the stage' },
  { id: 'mute', title: 'Mute my mic' },
  { id: 'voice', title: 'Change my voice' },
  { id: 'earn', title: 'Payouts' }
];

function isVisible(el) {
  if (!el) return false;
  var r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
}

// First target on screen; the "MORE" fallback means the real button is in the drawer.
export function findTarget(targets) {
  for (var i = 0; i < (targets || []).length; i++) {
    var els = document.querySelectorAll('[data-help="' + targets[i] + '"]');
    for (var j = 0; j < els.length; j++) {
      if (isVisible(els[j])) return { el: els[j], id: targets[i], first: i === 0 };
    }
  }
  return null;
}

export default function HelpAssistant({ inRoom }) {
  var [open, setOpen] = useState(false);
  var [q, setQ] = useState('');
  var [busy, setBusy] = useState(false);
  var [reply, setReply] = useState(null);
  var [ring, setRing] = useState(null);
  var ringTimer = useRef(null);

  useEffect(function() {
    return function() { clearTimeout(ringTimer.current); };
  }, []);

  var ask = function(payload) {
    setBusy(true);
    setReply(null);
    fetch('/api/help/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
      .then(function(r) { return r.json(); })
      .then(function(d) {
        setReply(d && d.answer ? d : { answer: (d && d.error) || 'Help is unavailable right now.', targets: [] });
      })
      .catch(function() { setReply({ answer: 'Help is unavailable right now.', targets: [] }); })
      .finally(function() { setBusy(false); });
  };

  var submit = function(e) {
    if (e) e.preventDefault();
    var text = q.trim();
    if (text && !busy) ask({ question: text });
  };

  var showMe = function() {
    var hit = findTarget(reply && reply.targets);
    if (!hit) return;
    setOpen(false);
    hit.el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
    setTimeout(function() {
      var r = hit.el.getBoundingClientRect();
      setRing({ top: r.top - 6, left: r.left - 6, width: r.width + 12, height: r.height + 12, viaMore: !hit.first && hit.id === 'nav-__more__' });
      clearTimeout(ringTimer.current);
      ringTimer.current = setTimeout(function() { setRing(null); }, 5000);
    }, 350);
  };

  var hit = open && reply ? findTarget(reply.targets) : null;
  var roomOnly = reply && !hit && reply.targets && reply.targets.length && reply.targets[0].indexOf('room-') === 0;

  return (
    <>
      <style>{'@keyframes helpRing{0%,100%{box-shadow:0 0 0 0 rgba(var(--gold-rgb),.6)}50%{box-shadow:0 0 0 10px rgba(var(--gold-rgb),0)}}'}</style>
      <button
        data-testid="help-fab"
        data-fab="help"
        className={inRoom ? 'sw-hide-sm' : undefined}
        aria-label="Help"
        onClick={function() { setOpen(true); }}
        style={{
          position: 'fixed', right: 12, bottom: inRoom ? 216 : 'calc(92px + var(--sw-mini-lift, 0px))', zIndex: 900, transition: 'bottom .2s ease',
          width: 40, height: 40, borderRadius: '50%', cursor: 'pointer',
          background: 'rgba(var(--bg-rgb),.92)', border: '1px solid rgba(var(--gold-rgb),.5)',
          color: 'var(--gold-ink)', fontFamily: FONT, fontSize: 20, fontWeight: 700
        }}
      >?</button>

      {ring && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1001, pointerEvents: 'none' }}>
          <div data-testid="help-ring" style={{
            position: 'fixed', top: ring.top, left: ring.left, width: ring.width, height: ring.height,
            borderRadius: 14, border: '2px solid ' + GOLD, animation: 'helpRing 1.2s ease infinite', pointerEvents: 'none'
          }} />
          {ring.viaMore && (
            <div style={{
              position: 'fixed', left: Math.max(8, ring.left - 60), top: Math.max(8, ring.top - 40),
              background: GOLD, color: 'var(--on-gold)', fontFamily: MONO, fontSize: 11, fontWeight: 700, padding: '6px 10px', borderRadius: 8
            }}>Open MORE first</div>
          )}
        </div>
      )}

      {open && (
        <div onClick={function() { setOpen(false); }} style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,.55)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div
            data-testid="help-sheet"
            role="dialog"
            aria-label="Help"
            onClick={function(e) { e.stopPropagation(); }}
            style={{ width: '100%', maxWidth: 520, background: BG, borderTop: '1px solid rgba(var(--gold-rgb),.35)', borderRadius: '20px 20px 0 0', padding: '16px 16px calc(16px + env(safe-area-inset-bottom))' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', marginBottom: 10 }}>
              <span style={{ flex: 1, fontFamily: FONT, fontSize: 22, fontWeight: 700, color: INK, letterSpacing: .5 }}>How can we help?</span>
              <button aria-label="Close" onClick={function() { setOpen(false); }} style={{ background: 'none', border: 'none', color: MUTED, fontSize: 18, cursor: 'pointer', minWidth: 40, minHeight: 40 }}>✕</button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              {QUICK.map(function(t) {
                return (
                  <button key={t.id} onClick={function() { setQ(''); ask({ topic: t.id }); }} style={{
                    background: 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.3)', color: INK,
                    borderRadius: 999, padding: '6px 12px', fontFamily: MONO, fontSize: 11, cursor: 'pointer'
                  }}>{t.title}</button>
                );
              })}
            </div>

            <form onSubmit={submit} style={{ display: 'flex', gap: 8 }}>
              <input
                value={q}
                maxLength={300}
                onChange={function(e) { setQ(e.target.value); }}
                placeholder="Ask how to do something…"
                aria-label="Your question"
                style={{ flex: 1, background: 'rgba(var(--ink-rgb),.05)', border: '1px solid rgba(var(--ink-rgb),.12)', borderRadius: 12, color: INK, padding: '10px 12px', fontSize: 15, outline: 'none' }}
              />
              <button type="submit" disabled={busy || !q.trim()} style={{
                background: GOLD, color: 'var(--on-gold)', border: 'none', borderRadius: 12, padding: '0 16px',
                fontFamily: FONT, fontSize: 16, fontWeight: 700, cursor: 'pointer', opacity: busy || !q.trim() ? .5 : 1
              }}>{busy ? '…' : 'Ask'}</button>
            </form>

            {reply && (
              <div data-testid="help-answer" aria-live="polite" style={{ marginTop: 12, padding: 12, borderRadius: 14, background: 'rgba(var(--ink-rgb),.04)', border: '1px solid rgba(var(--ink-rgb),.08)' }}>
                <div style={{ color: INK, fontSize: 15, lineHeight: 1.4, fontFamily: "system-ui,-apple-system,'Segoe UI',sans-serif" }}>{reply.answer}</div>
                {hit && (
                  <button data-testid="help-show-me" onClick={showMe} style={{
                    marginTop: 10, background: 'none', border: '1px solid ' + GOLD, color: 'var(--gold-ink)', borderRadius: 999,
                    padding: '6px 14px', fontFamily: MONO, fontSize: 11, fontWeight: 700, cursor: 'pointer'
                  }}>SHOW ME ›</button>
                )}
                {roomOnly && (
                  <div style={{ marginTop: 8, color: MUTED, fontFamily: MONO, fontSize: 11 }}>This button is in the control bar once you're in a room.</div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
