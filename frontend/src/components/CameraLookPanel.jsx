import React, { useEffect, useRef } from 'react';
import { CONTROLS, PRESETS, lookFilter, presetFor, neutral } from '../cameraLook.js';

// The Look sheet: 10 presets with a live preview of your own camera, and 10
// manual controls. props: controls, onChange(controls), track (raw camera),
// onClose
var COND = "'Barlow Condensed',sans-serif";
var MONO = "'DM Mono',monospace";

function Preview(props) {
  var ref = useRef(null);
  useEffect(function () {
    var v = ref.current;
    if (!v) return;
    v.srcObject = props.track ? new MediaStream([props.track]) : null;
    if (props.track) v.play().catch(function () {});
  }, [props.track]);
  return <video ref={ref} muted playsInline autoPlay aria-hidden="true" style={Object.assign({ width: '100%', height: '100%', objectFit: 'cover', display: 'block', background: '#111', filter: props.filter, transform: 'scaleX(-1)' }, props.style || {})} />;
}

export default function CameraLookPanel(props) {
  var c = props.controls;
  var current = presetFor(c);
  function set(id, v) {
    var next = Object.assign({}, c);
    next[id] = Number(v);
    props.onChange(next);
  }
  return (
    <div data-testid="camera-look" role="dialog" aria-label="Camera look"
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={props.onClose}>
      <div onClick={function (e) { e.stopPropagation(); }}
        style={{ width: '100%', maxWidth: 520, maxHeight: '88vh', boxSizing: 'border-box', overflowY: 'auto', background: 'var(--bg)', color: 'var(--text)', borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: '16px 16px calc(16px + env(safe-area-inset-bottom))', fontFamily: COND }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <div style={{ fontWeight: 800, fontSize: 18 }}>Your camera look</div>
          <button type="button" onClick={props.onClose} aria-label="Close" style={{ background: 'none', border: 'none', fontSize: 18, color: 'var(--muted)', cursor: 'pointer' }}>✕</button>
        </div>
        <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>Changes apply live, without restarting your stream. Only your camera changes: guests pick their own look.</div>

        <div style={{ borderRadius: 10, overflow: 'hidden', aspectRatio: '16/9', position: 'relative', marginBottom: 10 }}>
          <Preview track={props.track} filter={lookFilter(c)} />
          {c.vignette > 0 && <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,' + (c.vignette / 100) + ') 100%)' }} />}
          {c.temperature !== 0 && <div aria-hidden="true" style={{ position: 'absolute', inset: 0, mixBlendMode: 'soft-light', background: c.temperature > 0 ? 'rgba(255,150,60,' + Math.abs(c.temperature) / 400 + ')' : 'rgba(60,140,255,' + Math.abs(c.temperature) / 400 + ')' }} />}
          {!props.track && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 13 }}>Turn your camera on to see a preview</div>}
        </div>

        <div role="radiogroup" aria-label="Presets" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6, marginBottom: 12 }}>
          {PRESETS.map(function (p) {
            var on = current === p.id;
            return (
              <button key={p.id} type="button" role="radio" aria-checked={on} data-testid={'look-' + p.id} onClick={function () { props.onChange(Object.assign({}, p.controls)); }}
                style={{ padding: 0, border: '2px solid ' + (on ? 'var(--ac, #FF1564)' : 'transparent'), borderRadius: 8, background: 'transparent', cursor: 'pointer', overflow: 'hidden' }}>
                <div style={{ aspectRatio: '1', overflow: 'hidden' }}>
                  <Preview track={props.track} filter={lookFilter(p.controls)} />
                </div>
                <div style={{ fontSize: 11, fontWeight: 700, padding: '3px 2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: on ? 'var(--text)' : 'var(--muted)' }}>{p.label}</div>
              </button>
            );
          })}
        </div>

        <div style={{ display: 'grid', gap: 8 }}>
          {CONTROLS.map(function (d) {
            return (
              <label key={d.id} style={{ display: 'grid', gridTemplateColumns: '96px 1fr 38px', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <span>{d.label}</span>
                <input type="range" min={d.min} max={d.max} value={c[d.id]} onChange={function (e) { set(d.id, e.target.value); }} aria-label={d.label} style={{ width: '100%', accentColor: 'var(--ac, #FF1564)' }} />
                <span style={{ fontFamily: MONO, fontSize: 11, color: 'var(--muted)', textAlign: 'right' }}>{c[d.id] > 0 && d.min < 0 ? '+' : ''}{c[d.id]}</span>
              </label>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
          <button type="button" onClick={function () { props.onChange(neutral()); }} style={{ flex: 1, minHeight: 42, borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'transparent', color: 'var(--text)', fontFamily: COND, fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>Reset</button>
          <button type="button" onClick={props.onClose} style={{ flex: 2, minHeight: 42, borderRadius: 8, border: 'none', background: 'var(--ac, #FF1564)', color: '#fff', fontFamily: COND, fontWeight: 800, fontSize: 15, cursor: 'pointer' }}>Done</button>
        </div>
      </div>
    </div>
  );
}
