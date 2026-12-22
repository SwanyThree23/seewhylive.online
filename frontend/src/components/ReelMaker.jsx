import React, { useEffect, useMemo, useRef, useState } from 'react';
import { loadClip, saveClip } from '../clipStore.js';
import { FORMATS, MOTIONS, DEFAULTS, planReel, settingsOf } from '../reelEngine.js';
import { analyseMusic, playReel, canRecord } from '../reelRender.js';

// Reel Maker: pick saved clips, tune the look with sliders and switches,
// preview it live, then render one video to My Clips. Settings are kept
// for next time.

var KEY = 'sw_reel_settings';
var SWATCHES = ['#D4AF37', '#FF1A3C', '#2EC4B6', '#9B5DE5', '#FFFFFF'];
var fM = "'DM Mono',monospace";
var fU = "'Barlow Condensed',sans-serif";

function loadSettings() {
  try { return settingsOf(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return settingsOf({}); }
}

function Row({ label, children, hint }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span style={{ fontFamily: fU, fontWeight: 700, fontSize: 14, color: 'var(--text)' }}>{label}</span>
        {hint && <span style={{ fontFamily: fM, fontSize: 11, color: 'var(--muted)' }}>{hint}</span>}
      </div>
      {children}
    </div>
  );
}

function Chips({ value, options, onChange, name }) {
  return (
    <div role="radiogroup" aria-label={name} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {options.map(function(o) {
        var on = o.id === value;
        return (
          <button key={o.id} type="button" role="radio" aria-checked={on} onClick={function() { onChange(o.id); }}
            style={{ minHeight: 36, padding: '6px 12px', borderRadius: 999, cursor: 'pointer', fontFamily: fU, fontWeight: 700, fontSize: 13,
              background: on ? 'var(--gold)' : 'var(--card2)', color: on ? '#140e08' : 'var(--text)', border: '1px solid ' + (on ? 'var(--gold)' : 'rgba(var(--gold-rgb),.2)') }}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function Switch({ on, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={function() { onChange(!on); }}
      style={{ width: 46, height: 26, borderRadius: 13, border: 'none', cursor: 'pointer', position: 'relative', flexShrink: 0, background: on ? 'var(--gold)' : 'var(--card2)' }}>
      <span style={{ position: 'absolute', top: 3, left: on ? 23 : 3, width: 20, height: 20, borderRadius: '50%', background: '#fff', transition: 'left .15s' }} />
    </button>
  );
}

export default function ReelMaker({ clips, onClose, onSaved, addToast }) {
  var [settings, setSettings] = useState(loadSettings);
  var [picked, setPicked] = useState(function() { return (clips || []).slice(0, 8).map(function(c) { return c.id; }); });
  var [music, setMusic] = useState(null);       // { name, buffer, beats, bpm, duration }
  var [musicBusy, setMusicBusy] = useState(false);
  var [mode, setMode] = useState('idle');       // idle | preview | render
  var [progress, setProgress] = useState(0);
  var [result, setResult] = useState(null);     // { url, id }
  var canvasRef = useRef(null);
  var runRef = useRef(null);
  var blobsRef = useRef({});

  function set(k, v) { setSettings(function(prev) { var n = settingsOf(Object.assign({}, prev, { [k]: v })); try { localStorage.setItem(KEY, JSON.stringify(n)); } catch (e) { void e; } return n; }); }

  var chosen = useMemo(function() {
    var byId = {}; (clips || []).forEach(function(c) { byId[c.id] = c; });
    return picked.map(function(id) { return byId[id]; }).filter(Boolean);
  }, [clips, picked]);

  var plan = useMemo(function() {
    return planReel(chosen, settings, music && music.beats);
  }, [chosen, settings, music]);
  var clipSegs = plan.segments.filter(function(g) { return g.kind === 'clip'; }).length;

  useEffect(function() { return function() { if (runRef.current) runRef.current.stop(); if (result) URL.revokeObjectURL(result.url); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function toggle(id) {
    setPicked(function(prev) { return prev.indexOf(id) >= 0 ? prev.filter(function(x) { return x !== id; }) : prev.concat([id]); });
  }
  function move(id, d) {
    setPicked(function(prev) {
      var i = prev.indexOf(id), j = i + d;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      var n = prev.slice(); n[i] = prev[j]; n[j] = id; return n;
    });
  }

  async function onMusic(e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setMusicBusy(true);
    try {
      var m = await analyseMusic(f);
      setMusic(Object.assign({ name: f.name }, m));
      if (!m.beats.length && addToast) addToast('No clear beat found; cuts will use your clip length.', 'info');
    } catch (err) {
      if (addToast) addToast('Couldn\u2019t read that audio file.', 'error');
    }
    setMusicBusy(false);
  }

  async function loadBlobs() {
    var need = chosen.filter(function(c) { return !blobsRef.current[c.id]; });
    await Promise.all(need.map(function(c) { return loadClip(c.id).then(function(b) { if (b) blobsRef.current[c.id] = b; }); }));
    return blobsRef.current;
  }

  async function run(record) {
    if (runRef.current) { runRef.current.stop(); runRef.current = null; }
    if (!clipSegs) { if (addToast) addToast('Pick at least one clip.', 'info'); return; }
    setMode(record ? 'render' : 'preview');
    setProgress(0);
    var blobs = await loadBlobs();
    var r = playReel(canvasRef.current, { plan: plan, blobs: blobs, music: music, record: record, onProgress: function(t, total) { setProgress(total ? t / total : 0); } });
    runRef.current = r;
    var blob = await r.done;
    if (runRef.current === r) runRef.current = null;
    setMode('idle');
    if (record && blob && blob.size) {
      var id = 'reel-' + Date.now();
      var title = (settings.title || 'Highlight reel').slice(0, 80);
      try {
        await saveClip(id, blob, { title: title, duration: Math.round(plan.total), ts: Date.now(), size: blob.size, kind: 'reel' });
      } catch (e) { void e; }
      if (result) URL.revokeObjectURL(result.url);
      setResult({ id: id, url: URL.createObjectURL(blob), title: title });
      if (addToast) addToast('Reel saved to My Clips', 'success');
      if (onSaved) onSaved();
    }
  }

  function stop() { if (runRef.current) runRef.current.stop(); runRef.current = null; setMode('idle'); }

  var fmt = FORMATS[settings.format];
  var previewW = fmt.w >= fmt.h ? 320 : 180;
  var previewH = Math.round(previewW * fmt.h / fmt.w);
  var recordable = canRecord();
  var busy = mode !== 'idle';

  return (
    <div role="dialog" aria-modal="true" aria-label="Make a reel" onClick={function(e) { if (e.target === e.currentTarget && !busy) onClose(); }}
      style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(0,0,0,.7)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div data-testid="reel-maker" style={{ width: '100%', maxWidth: 760, maxHeight: '92vh', overflowY: 'auto', background: 'var(--surf, var(--bg))', borderRadius: '18px 18px 0 0', padding: '16px 16px calc(16px + env(safe-area-inset-bottom, 0px))', color: 'var(--text)', animation: 'swSheetIn .22s ease-out' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div>
            <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 24, letterSpacing: 1 }}>Make a reel</div>
            <div style={{ fontFamily: fM, fontSize: 11, color: 'var(--muted)' }}>{clipSegs} clip{clipSegs === 1 ? '' : 's'} · {Math.round(plan.total)}s{music && music.bpm && settings.onBeat ? ' · cuts on the beat' : ''}</div>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" style={{ minWidth: 44, minHeight: 44, background: 'none', border: 'none', color: 'var(--muted)', fontSize: 22, cursor: busy ? 'default' : 'pointer' }}>✕</button>
        </div>

        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          {/* Preview */}
          <div style={{ flex: '0 0 auto', display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center', margin: '0 auto' }}>
            <div style={{ width: previewW, height: previewH, borderRadius: 12, overflow: 'hidden', background: '#000', position: 'relative', border: '1px solid rgba(var(--gold-rgb),.2)' }}>
              <canvas ref={canvasRef} data-testid="reel-canvas" style={{ width: '100%', height: '100%', display: 'block' }} />
              {mode === 'idle' && !result && (
                <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: fM, fontSize: 11, color: 'rgba(255,255,255,.6)', textAlign: 'center', padding: 12 }}>Tap Preview to watch it</div>
              )}
            </div>
            <div style={{ width: previewW, height: 4, borderRadius: 2, background: 'var(--card2)', overflow: 'hidden' }}>
              <div data-testid="reel-progress" style={{ width: Math.round(progress * 100) + '%', height: '100%', background: settings.accent }} />
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {busy ? (
                <button type="button" onClick={stop} style={btn(false)}>{mode === 'render' ? 'Cancel' : 'Stop'}</button>
              ) : (
                <>
                  <button type="button" onClick={function() { run(false); }} style={btn(false)}>▶ Preview</button>
                  <button type="button" data-testid="reel-render" onClick={function() { run(true); }} disabled={!recordable} title={recordable ? '' : 'This browser can\u2019t record video'} style={btn(true, !recordable)}>Render & save</button>
                </>
              )}
            </div>
            {mode === 'render' && <div style={{ fontFamily: fM, fontSize: 11, color: 'var(--muted)', maxWidth: previewW, textAlign: 'center' }}>Recording in real time. Keep this tab open.</div>}
            {result && mode === 'idle' && (
              <a data-testid="reel-download" href={result.url} download={(result.title || 'reel').replace(/[^\w\- ]+/g, '') + '.webm'} style={{ fontFamily: fU, fontWeight: 700, fontSize: 14, color: 'var(--gold-ink, var(--gold))' }}>⬇ Download reel</a>
            )}
          </div>

          {/* Tweak panel */}
          <div style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
            <Row label="Clips" hint="tap to include · arrows to reorder">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 180, overflowY: 'auto' }}>
                {(clips || []).map(function(c) {
                  var idx = picked.indexOf(c.id);
                  return (
                    <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'var(--card)', borderRadius: 8, padding: '4px 6px' }}>
                      <button type="button" aria-pressed={idx >= 0} onClick={function() { toggle(c.id); }} disabled={busy}
                        style={{ flex: 1, minHeight: 36, display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', color: 'var(--text)', cursor: 'pointer', textAlign: 'left', minWidth: 0 }}>
                        <span style={{ width: 22, height: 22, borderRadius: 6, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: fM, fontSize: 11, background: idx >= 0 ? 'var(--gold)' : 'transparent', color: '#140e08', border: '1px solid rgba(var(--gold-rgb),.4)' }}>{idx >= 0 ? idx + 1 : ''}</span>
                        <span style={{ fontFamily: fU, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.title || 'Untitled clip'}</span>
                        <span style={{ fontFamily: fM, fontSize: 11, color: 'var(--muted)', marginLeft: 'auto', flexShrink: 0 }}>{Math.round(c.duration || 0)}s</span>
                      </button>
                      {idx >= 0 && (
                        <>
                          <button type="button" aria-label="Move earlier" onClick={function() { move(c.id, -1); }} disabled={busy || idx === 0} style={arrow}>↑</button>
                          <button type="button" aria-label="Move later" onClick={function() { move(c.id, 1); }} disabled={busy || idx === picked.length - 1} style={arrow}>↓</button>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </Row>

            <Row label="Shape">
              <Chips name="Shape" value={settings.format} onChange={function(v) { set('format', v); }} options={Object.keys(FORMATS).map(function(k) { return { id: k, label: FORMATS[k].label }; })} />
            </Row>

            <Row label="Seconds per clip" hint={settings.perClip + 's'}>
              <input type="range" aria-label="Seconds per clip" min="1" max="15" step="0.5" value={settings.perClip} onChange={function(e) { set('perClip', e.target.value); }} style={{ width: '100%', accentColor: settings.accent }} />
            </Row>

            <Row label="Speed" hint={settings.speed + '×'}>
              <input type="range" aria-label="Speed" min="0.5" max="2" step="0.25" value={settings.speed} onChange={function(e) { set('speed', e.target.value); }} style={{ width: '100%', accentColor: settings.accent }} />
            </Row>

            <Row label="Motion">
              <Chips name="Motion" value={settings.motion} onChange={function(v) { set('motion', v); }} options={Object.keys(MOTIONS).map(function(k) { return MOTIONS[k]; })} />
            </Row>

            <Row label="Colour">
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                {SWATCHES.map(function(c) {
                  return <button key={c} type="button" aria-label={'Colour ' + c} aria-pressed={settings.accent.toLowerCase() === c.toLowerCase()} onClick={function() { set('accent', c); }}
                    style={{ width: 32, height: 32, borderRadius: '50%', background: c, cursor: 'pointer', border: settings.accent.toLowerCase() === c.toLowerCase() ? '3px solid var(--text)' : '1px solid rgba(var(--gold-rgb),.3)' }} />;
                })}
                <input type="color" aria-label="Custom colour" value={settings.accent} onChange={function(e) { set('accent', e.target.value); }} style={{ width: 36, height: 32, border: 'none', background: 'none', padding: 0, cursor: 'pointer' }} />
              </div>
            </Row>

            <Row label="Title card" hint="optional">
              <input type="text" maxLength={60} value={settings.title} placeholder="e.g. Friday night highlights" onChange={function(e) { set('title', e.target.value); }} style={field} />
            </Row>
            <Row label="End card" hint="optional">
              <input type="text" maxLength={60} value={settings.endCard} placeholder="e.g. Live every Friday · @yourname" onChange={function(e) { set('endCard', e.target.value); }} style={field} />
            </Row>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <span style={{ fontFamily: fU, fontWeight: 700, fontSize: 14 }}>Clip names as captions</span>
              <Switch label="Clip names as captions" on={settings.captions} onChange={function(v) { set('captions', v); }} />
            </div>

            <Row label="Music" hint={music ? (music.bpm ? music.bpm + ' BPM · ' : '') + music.beats.length + ' beats' : 'optional'}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <label style={Object.assign({}, btn(false), { display: 'inline-flex', alignItems: 'center' })}>
                  {musicBusy ? 'Reading…' : music ? 'Change song' : 'Add a song'}
                  <input type="file" accept="audio/*" data-testid="reel-music" onChange={onMusic} disabled={busy || musicBusy} style={{ display: 'none' }} />
                </label>
                {music && <span style={{ fontFamily: fM, fontSize: 11, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 160 }}>{music.name}</span>}
                {music && <button type="button" onClick={function() { setMusic(null); }} disabled={busy} style={Object.assign({}, btn(false), { padding: '6px 10px' })}>Remove</button>}
              </div>
              {music && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 4 }}>
                  <span style={{ fontFamily: fU, fontSize: 14 }}>Cut on the beat</span>
                  <Switch label="Cut on the beat" on={settings.onBeat} onChange={function(v) { set('onBeat', v); }} />
                </div>
              )}
              <div style={{ fontFamily: fM, fontSize: 11, color: 'var(--muted)' }}>Only use music you have the rights to share.</div>
            </Row>

            <button type="button" onClick={function() { var d = settingsOf(DEFAULTS); setSettings(d); try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { void e; } }} disabled={busy}
              style={{ alignSelf: 'flex-start', background: 'none', border: 'none', color: 'var(--muted)', fontFamily: fM, fontSize: 11, cursor: 'pointer', textDecoration: 'underline', padding: 0 }}>Reset settings</button>
          </div>
        </div>
      </div>
    </div>
  );
}

var field = { width: '100%', boxSizing: 'border-box', minHeight: 40, padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(var(--gold-rgb),.25)', background: 'var(--card)', color: 'var(--text)', fontFamily: fU, fontSize: 16 };
var arrow = { minWidth: 32, minHeight: 32, borderRadius: 6, border: '1px solid rgba(var(--gold-rgb),.25)', background: 'var(--card2)', color: 'var(--text)', cursor: 'pointer' };
function btn(primary, disabled) {
  return { minHeight: 40, padding: '8px 14px', borderRadius: 10, cursor: disabled ? 'default' : 'pointer', fontFamily: fU, fontWeight: 700, fontSize: 14, opacity: disabled ? 0.5 : 1,
    background: primary ? 'var(--gold)' : 'var(--card2)', color: primary ? '#140e08' : 'var(--text)', border: '1px solid ' + (primary ? 'var(--gold)' : 'rgba(var(--gold-rgb),.25)') };
}
