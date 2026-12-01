import React, { useState, lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { MoveHorizontal } from 'lucide-react';
import { createPageUrl } from '@/utils';
import Hero3DSkeleton from './Hero3DSkeleton';
import useHero3D from '@/hooks/useHero3D';

var Hero3DScene = lazy(function() { return import('./Hero3DScene'); });

var GOLD = '#FFB800';
var CRIMSON = '#FF1564';
var STAGE = '#07070F';
var TEXT = '#F4ECE4';
var MUTED = '#B9A99A';

var GLASS = {
  background: 'rgba(22,13,15,0.45)',
  backdropFilter: 'blur(18px) saturate(140%)',
  WebkitBackdropFilter: 'blur(18px) saturate(140%)',
  border: '1px solid rgba(255,184,0,0.22)',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)',
};

var GRAIN = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='2'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)' opacity='0.5'/%3E%3C/svg%3E\")";

var STAGE_CSS = [
  '.hero-stage { position: relative; width: 100%; aspect-ratio: 4 / 5; background: ' + STAGE + '; overflow: hidden; }',
  '.hero-stage-badge { position: absolute; top: calc(16px + env(safe-area-inset-top)); left: 16px; z-index: 3; }',
  '.hero-stage-hint { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(104px + env(safe-area-inset-bottom)); z-index: 3; }',
  '.hero-stage-panel { position: absolute; left: 16px; right: 16px; bottom: calc(16px + env(safe-area-inset-bottom)); z-index: 4; }',
  '.hero-stage-cta { height: 52px; width: 100%; }',
  '@media (min-width: 640px) {',
  '  .hero-stage { aspect-ratio: 3 / 2; }',
  '  .hero-stage-badge { left: 32px; }',
  '  .hero-stage-hint { left: auto; right: 32px; transform: none; bottom: 120px; }',
  '  .hero-stage-panel { left: 32px; right: auto; bottom: 32px; min-width: 320px; }',
  '  .hero-stage-cta { height: 48px; width: auto; padding: 0 28px; }',
  '}',
  '@media (min-width: 1024px) {',
  '  .hero-stage { aspect-ratio: 21 / 9; max-width: 120rem; margin: 0 auto; }',
  '}',
  '@keyframes heroLivePulse { 0% { box-shadow: 0 0 0 0 rgba(255,21,100,0.5); } 100% { box-shadow: 0 0 0 10px rgba(255,21,100,0); } }',
].join('\n');

/**
 * The home-feed hero: one full-bleed broadcast stage.
 * 3D scene behind frosted-glass controls, dissolving into the feed below.
 */
export default function HeroStage({ liveCount }) {
  var pref = useHero3D();
  var hero3dEnabled = pref[0];

  var readyState = useState(false);
  var ready = readyState[0];
  var setReady = readyState[1];

  var hintState = useState(false);
  var hintGone = hintState[0];
  var setHintGone = hintState[1];

  var count = liveCount || 0;
  var live = count > 0;

  return (
    <div style={{ overflow: 'hidden', width: '100%' }}>
      <style>{STAGE_CSS}</style>
      <motion.section
        className="hero-stage"
        initial={{ opacity: 0, scale: 1.06 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
        aria-label="SeeWhy LIVE"
      >
        {/* ── Scene layer ── */}
        <div style={{ position: 'absolute', inset: 0 }}>
          {hero3dEnabled ? (
            <React.Fragment>
              <Suspense fallback={null}>
                <Hero3DScene
                  calm={!live}
                  onReady={function() { setReady(true); }}
                  onDragStart={function() { setHintGone(true); }}
                />
              </Suspense>
              <Hero3DSkeleton fading={ready} />
            </React.Fragment>
          ) : (
            <div style={{
              position: 'absolute', inset: 0,
              background: 'radial-gradient(circle at 50% 42%, rgba(255,184,0,0.16), transparent 55%), radial-gradient(circle at 70% 66%, rgba(255,21,100,0.2), transparent 58%)',
            }} />
          )}
        </div>

        {/* ── Film grain ── */}
        <div style={{
          position: 'absolute', inset: 0, opacity: 0.04, pointerEvents: 'none',
          mixBlendMode: 'overlay', backgroundImage: GRAIN,
        }} />

        {/* ── Fade into the feed ── */}
        <div style={{
          position: 'absolute', left: 0, right: 0, bottom: 0, height: 120, pointerEvents: 'none',
          background: 'linear-gradient(to bottom, rgba(7,7,15,0) 0%, ' + STAGE + ' 100%)',
        }} />

        {/* ── Live count ── */}
        <div className="hero-stage-badge">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.3, ease: 'easeOut' }}
            style={{
              height: 36, padding: '0 14px', borderRadius: 99,
              display: 'inline-flex', alignItems: 'center', gap: 8, ...GLASS,
            }}
          >
            <span style={{
              width: 8, height: 8, borderRadius: '50%', flexShrink: 0,
              background: live ? CRIMSON : '#8A7A6C',
              animation: live ? 'heroLivePulse 2s ease-out infinite' : 'none',
            }} />
            <span style={{
              fontFamily: 'DM Mono, monospace', fontSize: 12, fontWeight: 600,
              letterSpacing: '0.14em', textTransform: 'uppercase', color: MUTED,
            }}>
              <motion.span
                key={count}
                initial={{ y: 8, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.12 }}
                style={{
                  display: 'inline-block', fontVariantNumeric: 'tabular-nums',
                  color: live ? GOLD : MUTED,
                }}
              >
                {count}
              </motion.span>
              {' LIVE'}
            </span>
          </motion.div>
        </div>

        {/* ── Drag hint ── */}
        <div className="hero-stage-hint">
          <AnimatePresence>
            {!hintGone && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.5, delay: 0.38, ease: 'easeOut' }}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '6px 12px', borderRadius: 99, ...GLASS,
                }}
              >
                <MoveHorizontal style={{ width: 12, height: 12, color: MUTED }} />
                <span style={{
                  fontSize: 11, color: MUTED, letterSpacing: '0.08em',
                  fontFamily: 'Barlow Condensed, sans-serif',
                }}>
                  Drag to explore
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* ── Controls ── */}
        <div className="hero-stage-panel">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.46, ease: 'easeOut' }}
            style={{ borderRadius: 20, padding: 16, ...GLASS }}
          >
            {!live && (
              <p style={{
                margin: '0 0 10px', fontSize: 14, color: MUTED,
                fontFamily: 'Barlow Condensed, sans-serif',
              }}>
                No streams yet
              </p>
            )}
            <Link to={createPageUrl('GoLive')} style={{ textDecoration: 'none', display: 'block' }}>
              <motion.div
                className="hero-stage-cta"
                whileTap={{ scale: 0.98 }}
                style={{
                  borderRadius: 14, background: CRIMSON, color: TEXT,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontWeight: 600, fontSize: 16, letterSpacing: '0.06em',
                  fontFamily: 'Barlow Condensed, sans-serif', cursor: 'pointer',
                  boxShadow: '0 8px 32px rgba(255,21,100,0.35), inset 0 1px 0 rgba(255,255,255,0.18)',
                }}
              >
                Go Live →
              </motion.div>
            </Link>
          </motion.div>
        </div>
      </motion.section>
    </div>
  );
}