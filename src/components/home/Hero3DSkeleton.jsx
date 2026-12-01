import React from 'react';

var GOLD = '#FFB800';
var CRIMSON = '#FF1564';

/**
 * First-frame placeholder for the hero stage. Fills the stage wrapper exactly
 * (no layout shift) and crossfades out once the canvas renders.
 */
export default function Hero3DSkeleton({ fading }) {
  return (
    <div style={{
      position: 'absolute',
      inset: 0,
      background: '#07070F',
      opacity: fading ? 0 : 1,
      transition: 'opacity 600ms ease',
      pointerEvents: 'none',
      overflow: 'hidden',
    }}>
      <div style={{
        position: 'absolute',
        left: '50%',
        top: '46%',
        width: '55%',
        aspectRatio: '1 / 1',
        transform: 'translate(-50%, -50%)',
        borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(255,21,100,0.55) 0%, rgba(255,21,100,0) 70%)',
        animation: 'heroStageBreath 2s ease-in-out infinite',
      }} />
      <div style={{
        position: 'absolute',
        left: '50%',
        top: '46%',
        width: '55%',
        aspectRatio: '1 / 1',
        transform: 'translate(-50%, -50%)',
        borderRadius: '50%',
        border: '1px solid rgba(255,184,0,0.3)',
      }} />
      <style>{'@keyframes heroStageBreath { 0%,100% { opacity: 0.5; } 50% { opacity: 0.8; } }'}</style>
    </div>
  );
}