import React from 'react';
import { READINESS_COLORS } from '@/lib/readiness';

// One readiness dot + label (docs/DESIGN_SPEC_LIVE.md). state: off | pending | on.
export default function ReadinessLight({ state, label }) {
  var color = READINESS_COLORS[state] || READINESS_COLORS.off;
  var lit = state !== 'off';
  return (
    <div
      role="status"
      aria-live="polite"
      data-state={state}
      style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '3px 8px', borderRadius: 20, border: '1px solid ' + (lit ? color + '66' : 'rgba(255,255,255,0.15)'), background: lit ? color + '1a' : 'rgba(255,255,255,0.05)' }}
    >
      <div style={{ width: 7, height: 7, borderRadius: '50%', background: color, boxShadow: state === 'on' ? '0 0 6px ' + color : 'none' }} />
      <span style={{ fontSize: 10, fontWeight: 700, color: color, fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.08em' }}>{label}</span>
    </div>
  );
}
