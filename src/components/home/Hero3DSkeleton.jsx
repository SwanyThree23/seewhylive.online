import React from 'react';

var GOLD = '#FFB800';

/**
 * Placeholder shown while the 3D hero scene chunk loads on slow connections.
 * Same footprint as Hero3DScene so nothing jumps when it swaps in.
 */
export default function Hero3DSkeleton() {
  return (
    <div style={{
      margin: '12px 16px 4px',
      height: 176,
      borderRadius: 18,
      position: 'relative',
      overflow: 'hidden',
      background: 'rgba(7,7,15,0.9)',
      border: '1px solid rgba(255,184,0,0.12)',
    }}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{
          width: 88,
          height: 88,
          borderRadius: '50%',
          border: '1px solid rgba(255,184,0,0.18)',
          background: 'radial-gradient(circle, rgba(255,184,0,0.10), transparent 70%)',
        }} />
      </div>

      <div style={{
        position: 'absolute',
        inset: 0,
        background: 'linear-gradient(100deg, transparent 20%, rgba(255,255,255,0.055) 50%, transparent 80%)',
        animation: 'hero3dShimmer 1.6s linear infinite',
      }} />

      <div style={{ position: 'absolute', left: 14, top: 12 }}>
        <div style={{ width: 92, height: 8, borderRadius: 4, background: 'rgba(255,184,0,0.18)', marginBottom: 6 }} />
        <div style={{ width: 132, height: 6, borderRadius: 3, background: 'rgba(255,255,255,0.06)' }} />
      </div>

      <div style={{
        position: 'absolute', right: 14, bottom: 12,
        fontFamily: 'DM Mono, monospace', fontSize: 9, letterSpacing: '0.14em',
        color: 'rgba(255,255,255,0.22)',
      }}>
        LOADING 3D
      </div>

      <style>{'@keyframes hero3dShimmer { 0% { transform: translateX(-100%); } 100% { transform: translateX(100%); } }'}</style>
    </div>
  );
}