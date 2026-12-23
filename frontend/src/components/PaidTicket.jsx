import React from 'react';
import { ensureMotion } from '../motion.js';

// The "you're in" ticket a paid viewer sees for a moment before the room opens.
export default function PaidTicket(props) {
  var BG = 'var(--bg)';
  var label = props.label;
  ensureMotion();
  return (
    <div data-testid="ppv-ticket" className="sw-flip" role="status" style={{ position: 'relative', width: '100%', maxWidth: 340, background: 'var(--gold)', color: 'var(--on-gold)', borderRadius: 18, padding: '26px 22px 20px', textAlign: 'center', boxShadow: '0 18px 40px rgba(0,0,0,.25)' }}>
      {/* ticket notches */}
      <span aria-hidden="true" style={{ position: 'absolute', left: -12, top: '58%', width: 24, height: 24, borderRadius: '50%', background: BG }} />
      <span aria-hidden="true" style={{ position: 'absolute', right: -12, top: '58%', width: 24, height: 24, borderRadius: '50%', background: BG }} />
      <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}><span className="sw-okmark" style={{ background: 'var(--on-gold)', color: 'var(--gold)' }}>✓</span></div>
      <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 30, letterSpacing: 1.2, lineHeight: 1 }}>YOU&rsquo;RE IN</div>
      <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, letterSpacing: 1, marginTop: 6, opacity: .85 }}>ENTRY PASS · {label}</div>
      <div aria-hidden="true" style={{ borderTop: '2px dashed rgba(0,0,0,.25)', margin: '18px -22px 14px' }} />
      <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, lineHeight: 1.5, opacity: .85 }}>Works on any device you sign in on. Opening the room…</div>
    </div>
  );
}
