import React, { useEffect, useState } from 'react';
import { keyTestView, testIngestKey, TONE_COLOR } from '@/lib/keyTest';
import { goLiveBarState, PHONE_QUERY } from '@/lib/goLiveBar';

var FONT = 'Barlow Condensed, sans-serif';

// ── Stage toast ─────────────────────────────────────────────────────────────
// Anything can announce a short line on the stage preview; the stage mounts
// <StageToast /> and shows the latest one for a couple of seconds.
var STAGE_EVENT = 'sw-stage-toast';

export function notifyStage(text) {
  try { window.dispatchEvent(new CustomEvent(STAGE_EVENT, { detail: { text: String(text || ''), at: Date.now() } })); } catch (_) { /* old browser */ }
}

export function StageToast() {
  var [msg, setMsg] = useState(null);
  useEffect(function () {
    var timer = null;
    function on(e) {
      setMsg(e.detail);
      clearTimeout(timer);
      timer = setTimeout(function () { setMsg(null); }, 2400);
    }
    window.addEventListener(STAGE_EVENT, on);
    return function () { window.removeEventListener(STAGE_EVENT, on); clearTimeout(timer); };
  }, []);
  if (!msg) return null;
  return (
    <div role="status" aria-live="polite" key={msg.at} style={{ position: 'absolute', top: 12, left: '50%', transform: 'translateX(-50%)', zIndex: 5, pointerEvents: 'none', display: 'flex', alignItems: 'center', gap: 8, padding: '7px 14px', borderRadius: 999, background: 'rgba(7,5,10,0.88)', border: '1px solid rgba(109,191,126,0.45)', color: '#fff', fontFamily: FONT, fontSize: 13, fontWeight: 700, letterSpacing: '0.03em', whiteSpace: 'nowrap', boxShadow: '0 6px 20px rgba(0,0,0,0.4)', animation: 'swStageToast 2.4s ease forwards' }}>
      <style>{'@keyframes swStageToast{0%{opacity:0;transform:translate(-50%,-6px)}10%{opacity:1;transform:translate(-50%,0)}85%{opacity:1}100%{opacity:0}}@media (prefers-reduced-motion: reduce){[role=status]{animation:none!important}}'}</style>
      <span style={{ color: '#6DBF7E' }}>✓</span> {msg.text}
    </div>
  );
}

// ── Test my key ─────────────────────────────────────────────────────────────
// props: apiBase, getHeaders() → headers (may return a Promise), streamKey
export function KeyTestButton(props) {
  var [testing, setTesting] = useState(false);
  var [result, setResult] = useState(null);
  // A new key (rotation) makes the old verdict meaningless.
  useEffect(function () { setResult(null); }, [props.streamKey]);
  function run() {
    if (testing || !props.streamKey) return;
    setTesting(true);
    Promise.resolve(props.getHeaders ? props.getHeaders() : {})
      .then(function (h) { return testIngestKey(props.apiBase, h, props.streamKey, props.fetchImpl); })
      .then(function (r) { setResult(r); if (props.onResult) props.onResult(r); })
      .finally(function () { setTesting(false); });
  }
  var view = keyTestView(result, testing);
  return (
    <div data-testid="key-test" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
      <button onClick={run} disabled={testing || !props.streamKey} style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.18)', background: 'rgba(255,255,255,0.05)', color: '#fff', fontSize: 12, fontWeight: 700, fontFamily: FONT, letterSpacing: '0.06em', cursor: testing || !props.streamKey ? 'not-allowed' : 'pointer', opacity: !props.streamKey ? 0.5 : 1 }}>
        {testing ? 'Testing…' : 'Test my key'}
      </button>
      {view.tone !== 'idle' && view.tone !== 'testing' && (
        <span data-tone={view.tone} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontFamily: FONT, fontWeight: 700, color: TONE_COLOR[view.tone] }}>
          {view.tone === 'ok' && <span aria-hidden="true" style={{ width: 16, height: 16, borderRadius: '50%', background: '#6DBF7E', color: '#07050A', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 11 }}>✓</span>}
          {view.text}
        </span>
      )}
    </div>
  );
}

// ── "Same key as …" cross-link ──────────────────────────────────────────────
export function SameKeyLink(props) {
  return (
    <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)', fontFamily: FONT, margin: '2px 0 6px', display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      <span>🔗 {props.text}</span>
      <a href={props.href} target="_blank" rel="noopener noreferrer" style={{ color: '#d4af37', fontWeight: 700, textDecoration: 'none' }}>{props.linkText} ↗</a>
    </div>
  );
}

// ── Phone sticky "Go live" bar ──────────────────────────────────────────────
export function usePhone() {
  var [phone, setPhone] = useState(function () {
    try { return window.matchMedia(PHONE_QUERY).matches; } catch (_) { return false; }
  });
  useEffect(function () {
    var mq;
    try { mq = window.matchMedia(PHONE_QUERY); } catch (_) { return undefined; }
    function on(e) { setPhone(e.matches); }
    if (mq.addEventListener) mq.addEventListener('change', on); else mq.addListener(on);
    return function () { if (mq.removeEventListener) mq.removeEventListener('change', on); else mq.removeListener(on); };
  }, []);
  return phone;
}

// props: phase, allChecked, done, total, wizardStep, onGo, onStep, onEnd
export function StickyGoLiveBar(props) {
  var s = goLiveBarState(props);
  if (!s) return null;
  function click() {
    if (s.action === 'go') props.onGo();
    else if (s.action === 'step') props.onStep();
    else if (s.action === 'end') { if (window.confirm('End your stream for everyone?')) props.onEnd(); }
  }
  var bg = s.tone === 'primary' ? 'var(--ac, #FF1564)' : s.tone === 'live' ? 'rgba(255,255,255,0.08)' : 'rgba(212,175,55,0.18)';
  var color = s.tone === 'muted' ? '#d4af37' : '#fff';
  return (
    <div data-testid="sticky-go-live" style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 60, padding: '10px 14px calc(10px + env(safe-area-inset-bottom))', background: 'rgba(7,5,10,0.94)', borderTop: '1px solid rgba(212,175,55,0.2)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ flex: 1, minWidth: 0, fontFamily: FONT }}>
        {s.tone === 'live'
          ? <div style={{ fontSize: 13, fontWeight: 900, color: 'var(--ac, #FF1564)', letterSpacing: '0.08em' }}>● {s.sub}</div>
          : <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.55)' }}>{s.sub}</div>}
      </div>
      <button onClick={click} disabled={!s.action} style={{ minHeight: 48, padding: '0 22px', borderRadius: 12, border: s.tone === 'live' ? '1px solid rgba(255,255,255,0.2)' : 'none', background: bg, color: color, fontSize: 17, fontWeight: 900, fontFamily: FONT, letterSpacing: '0.08em', cursor: s.action ? 'pointer' : 'default', flexShrink: 0 }}>
        {s.label}
      </button>
    </div>
  );
}
