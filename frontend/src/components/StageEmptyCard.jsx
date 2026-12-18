import React, { useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';

// Shown to the crew while nobody but the host is on stage: a small empty-stage
// drawing and a QR a guest can scan to join, with a one-tap copy of the link.
// props: link (guest link), onDismiss?, compact?
export default function StageEmptyCard(props) {
  var link = props.link;
  var [copied, setCopied] = useState(false);
  var [showQr, setShowQr] = useState(!props.compact);
  if (!link) return null;
  function copy() {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(link).then(function () {
      setCopied(true);
      setTimeout(function () { setCopied(false); }, 2000);
    }, function () {});
  }
  return (
    <div data-testid="stage-empty-card" style={{ position: 'relative', display: 'flex', gap: 12, alignItems: 'center', background: 'rgba(var(--gold-rgb),.06)', border: '1px dashed rgba(var(--gold-rgb),.4)', borderRadius: 12, padding: props.onDismiss ? '10px 30px 10px 12px' : '10px 12px' }}>
      <svg aria-hidden="true" width="56" height="44" viewBox="0 0 56 44" style={{ flexShrink: 0 }}>
        <path d="M4 36 H52" stroke="currentColor" strokeOpacity=".35" strokeWidth="2" strokeLinecap="round" />
        <path d="M8 36 L12 8 H44 L48 36" fill="rgba(212,133,74,.08)" stroke="currentColor" strokeOpacity=".25" strokeWidth="1.5" />
        <circle cx="21" cy="21" r="4" fill="none" stroke="currentColor" strokeOpacity=".45" strokeWidth="1.5" strokeDasharray="2 2" />
        <path d="M15 33 q6 -8 12 0" fill="none" stroke="currentColor" strokeOpacity=".45" strokeWidth="1.5" strokeDasharray="2 2" />
        <circle cx="35" cy="21" r="4" fill="none" stroke="currentColor" strokeOpacity=".45" strokeWidth="1.5" strokeDasharray="2 2" />
        <path d="M29 33 q6 -8 12 0" fill="none" stroke="currentColor" strokeOpacity=".45" strokeWidth="1.5" strokeDasharray="2 2" />
        <path d="M45 6 v6 M42 9 h6" stroke="var(--gold)" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 15, color: 'var(--text)' }}>The stage is all yours</div>
        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--muted)', marginTop: 2, lineHeight: 1.4 }}>Guests scan the code or open the link, then raise a hand.</div>
        <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
          <button type="button" data-testid="stage-empty-copy" onClick={copy}
            style={{ minHeight: 32, padding: '0 12px', borderRadius: 8, border: 'none', background: 'var(--gold)', color: 'var(--on-gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
            {copied ? '✓ Copied' : 'Copy guest link'}
          </button>
          {props.compact && (
            <button type="button" data-testid="stage-empty-qr-toggle" aria-expanded={showQr} onClick={function () { setShowQr(function (v) { return !v; }); }}
              style={{ minHeight: 32, padding: '0 12px', borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.18)', background: 'transparent', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
              {showQr ? 'Hide QR' : 'Show QR'}
            </button>
          )}
        </div>
      </div>
      {showQr && (
        <div data-testid="stage-empty-qr" title={link} style={{ background: '#fff', padding: 6, borderRadius: 8, lineHeight: 0, flexShrink: 0 }}>
          <QRCodeCanvas value={link} size={84} level="M" marginSize={0} />
        </div>
      )}
      {props.onDismiss && (
        <button type="button" aria-label="Hide this card" onClick={props.onDismiss}
          style={{ position: 'absolute', top: 2, right: 4, width: 24, height: 24, background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 14, lineHeight: 1 }}>×</button>
      )}
    </div>
  );
}
