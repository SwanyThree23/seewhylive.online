import React, { useState } from 'react';

// "What's new" carousel — shown once per release. Bump WHATS_NEW_VERSION and
// edit SLIDES when shipping new features worth announcing.

export var WHATS_NEW_VERSION = '2026-12-stage-replays-voice';
var STORAGE_KEY = 'sw_whats_new_seen';

var GOLD = 'var(--gold)';
var INK = 'var(--text)';
var MUTED = 'var(--muted)';
var FONT = "'Barlow Condensed',sans-serif";
var MONO = "'DM Mono',monospace";

export var SLIDES = [
  { art: '🟢', title: 'See who’s live — and who’s talking',
    body: 'Discover now shows live room cards: who is on stage, who is speaking, and how many people are there. One tap to Enter Room.',
    cta: 'Open Discover', tab: 'discover' },
  { art: '✓✓', title: 'That’s a wrap — but not goodbye',
    body: 'When a stream ends, viewers can keep the conversation going in the host’s community. The room chat is saved.',
    cta: null },
  { art: '📈', title: 'Replays that show the best bits',
    body: 'The replay timeline lights up where chat and gifts spiked. Jump to chapters, change speed, bookmark moments, and share.',
    cta: 'Watch replays', tab: 'vod' },
  { art: '✂️', title: 'Moments',
    body: 'Type !clip in chat to mark a moment. It shows up in the Moments feed once the replay is published — with a Full replay button.',
    cta: 'See Moments', tab: 'vod' },
  { art: '🎭', title: 'Voice changer',
    body: 'Robot, Deep, Chipmunk, Monster, Ghost, Cave, Underwater, Radio — switch in one tap, no reconnect. Hit Hear myself to check before you scare anyone. On stage: tap 🎭 VOICE.',
    cta: null },
  { art: '🔇', title: 'Know who’s muted',
    body: 'Stage tiles now show a mic-off badge and each person’s role, so everyone can see who’s talking and who’s on mute.',
    cta: null },
];

export function shouldShowWhatsNew(storage) {
  try { return (storage || window.localStorage).getItem(STORAGE_KEY) !== WHATS_NEW_VERSION; }
  catch (e) { return false; }
}

export function markWhatsNewSeen(storage) {
  try { (storage || window.localStorage).setItem(STORAGE_KEY, WHATS_NEW_VERSION); } catch (e) {}
}

export default function WhatsNew(props) {
  var [i, setI] = useState(0);
  var slide = SLIDES[i];
  var last = i === SLIDES.length - 1;

  var close = function() { markWhatsNewSeen(); props.onClose(); };
  var go = function(tab) { markWhatsNewSeen(); props.onClose(); if (tab && props.onNavigate) props.onNavigate(tab); };

  return (
    <div role="dialog" aria-label="What's new" data-testid="whats-new"
      style={{ position: 'fixed', inset: 0, zIndex: 9400, background: 'rgba(var(--bg-rgb),.86)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ width: '100%', maxWidth: 420, background: 'linear-gradient(180deg,var(--surf),var(--bg))', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 22, padding: '20px 20px 18px', boxShadow: '0 10px 40px rgba(0,0,0,.6)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <div>
            <div style={{ fontFamily: MONO, fontSize: 9, letterSpacing: 2, color: 'var(--gold-ink)' }}>WHAT'S NEW · {i + 1}/{SLIDES.length}</div>
            <div style={{ fontFamily: FONT, fontSize: 26, fontWeight: 700, color: INK, lineHeight: 1.1, marginTop: 4 }}>{slide.title}</div>
          </div>
          <button onClick={close} aria-label="Close" style={{ background: 'none', border: 'none', color: MUTED, fontSize: 22, cursor: 'pointer', lineHeight: 1 }}>✕</button>
        </div>

        <div aria-hidden="true" style={{ marginTop: 14, height: 150, borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 64, color: 'var(--gold-ink)', background: 'radial-gradient(ellipse at 50% 40%, rgba(var(--gold-rgb),.22), rgba(var(--bg-rgb),.9) 70%)', border: '1px solid rgba(var(--gold-rgb),.15)' }}>
          {slide.art}
        </div>

        <div style={{ fontFamily: FONT, fontSize: 17, color: INK, opacity: .9, lineHeight: 1.4, marginTop: 14, minHeight: 72 }}>{slide.body}</div>

        {slide.cta && (
          <button onClick={function() { go(slide.tab); }}
            style={{ display: 'block', margin: '12px auto 0', padding: '10px 22px', borderRadius: 999, border: 'none', background: 'linear-gradient(90deg,var(--gold),#E2C46E)', color: 'var(--on-gold)', fontFamily: FONT, fontSize: 17, fontWeight: 700, cursor: 'pointer' }}>
            {slide.cta}
          </button>
        )}

        <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
          <button onClick={i === 0 ? close : function() { setI(i - 1); }}
            style={{ flex: 1, padding: '13px 0', borderRadius: 14, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'transparent', color: INK, fontFamily: FONT, fontSize: 17, fontWeight: 700, cursor: 'pointer' }}>
            {i === 0 ? 'Close' : 'Back'}
          </button>
          <button onClick={last ? close : function() { setI(i + 1); }}
            style={{ flex: 1, padding: '13px 0', borderRadius: 14, border: '1px solid rgba(var(--gold-rgb),.6)', background: 'rgba(var(--gold-rgb),.16)', color: 'var(--gold-ink)', fontFamily: FONT, fontSize: 17, fontWeight: 700, cursor: 'pointer' }}>
            {last ? 'Finish' : 'Next'}
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 14 }} role="tablist">
          {SLIDES.map(function(_, k) {
            return <button key={k} role="tab" aria-selected={k === i} aria-label={'Slide ' + (k + 1)} onClick={function() { setI(k); }}
              style={{ width: 10, height: 10, borderRadius: 999, padding: 0, cursor: 'pointer', border: '1px solid ' + (k === i ? GOLD : 'rgba(var(--ink-rgb),.3)'), background: k === i ? GOLD : (k < i ? 'rgba(var(--ink-rgb),.3)' : 'transparent') }} />;
          })}
        </div>
      </div>
    </div>
  );
}
