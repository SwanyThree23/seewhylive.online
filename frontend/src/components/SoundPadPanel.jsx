import React, { useEffect, useRef, useState } from 'react';
import { SOUNDS, renderSound } from '../utils/soundFx.js';
import { acceptSounds, keyIndex, niceLabel, listMySounds, saveMySound, deleteMySound } from '../soundPad.js';

// Sounds pad sheet. props: music (useMusicBed: its mixer carries the
// sounds), onClose
var COND = "'Barlow Condensed',sans-serif";
var MONO = "'DM Mono',monospace";
var AC = 'var(--ac, #FF1564)';
var VOL_KEY = 'sw_sound_pad_volume';

function loadVol() {
  try { var v = Number(localStorage.getItem(VOL_KEY)); return isFinite(v) && localStorage.getItem(VOL_KEY) != null ? Math.max(0, Math.min(100, v)) : 70; } catch (e) { return 70; }
}

function Pad(props) {
  return (
    <button type="button" onClick={props.onPlay} data-testid={'pad-' + props.id} aria-label={'Play ' + props.label}
      style={{ position: 'relative', minHeight: 64, borderRadius: 10, border: '1px solid ' + (props.hot ? AC : 'rgba(var(--ink-rgb),.12)'), background: props.hot ? 'rgba(255,21,100,.12)' : 'rgba(var(--ink-rgb),.03)', color: 'var(--text)', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, padding: '6px 4px', fontFamily: COND, transition: 'background .15s, border-color .15s' }}>
      {props.shortcut && <span aria-hidden="true" style={{ position: 'absolute', top: 3, left: 5, fontFamily: MONO, fontSize: 9, color: 'var(--muted)' }}>{props.shortcut}</span>}
      {props.onRemove && (
        <span role="button" tabIndex={0} aria-label={'Remove ' + props.label} onClick={function (e) { e.stopPropagation(); props.onRemove(); }}
          onKeyDown={function (e) { if (e.key === 'Enter') { e.stopPropagation(); props.onRemove(); } }}
          style={{ position: 'absolute', top: 1, right: 4, fontSize: 11, color: 'var(--muted)', padding: 2 }}>✕</span>
      )}
      <span style={{ fontSize: 20, lineHeight: 1 }}>{props.emoji}</span>
      <span style={{ fontSize: 12, fontWeight: 700, maxWidth: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{props.label}</span>
    </button>
  );
}

export default function SoundPadPanel(props) {
  var music = props.music;
  var [mine, setMine] = useState([]);
  var [account, setAccount] = useState([]);
  var [vol, setVol] = useState(loadVol);
  var [hot, setHot] = useState(null);
  var [skipped, setSkipped] = useState([]);
  // 🎧 Preview: play to your own speakers only, to audition before the room hears it.
  var [preview, setPreview] = useState(false);
  var previewRef = useRef(false); previewRef.current = preview;
  var fileRef = useRef(null);
  var cache = useRef({ mix: null, buffers: {} });
  var hotTimer = useRef(null);

  useEffect(function () { listMySounds().then(setMine); }, []);
  useEffect(function () {
    var tok = '';
    try { tok = localStorage.getItem('sw_token') || ''; } catch (e) { /* none */ }
    if (!tok) return;
    fetch('/api/sounds', { headers: { Authorization: 'Bearer ' + tok } })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (list) { if (Array.isArray(list)) setAccount(list.filter(function (s) { return s && s.playback_url; }).slice(0, 24)); })
      .catch(function () {});
  }, []);
  useEffect(function () { try { localStorage.setItem(VOL_KEY, String(vol)); } catch (e) { /* private */ } }, [vol]);

  function mixer() {
    var mix = music.ensure();
    if (!mix) return null;
    if (cache.current.mix !== mix) cache.current = { mix: mix, buffers: {} }; // buffers belong to one AudioContext
    mix.setSfxVolume(vol);
    mix.resume();
    return mix;
  }
  function flash(id) {
    setHot(id);
    if (hotTimer.current) clearTimeout(hotTimer.current);
    hotTimer.current = setTimeout(function () { setHot(null); }, 500);
  }
  function playBuiltIn(sfx) {
    var mix = mixer();
    if (!mix) return;
    var draw = function (ctx, out) { renderSound(ctx, out, sfx, 1); };
    if (previewRef.current && mix.previewSynth) mix.previewSynth(draw); else mix.playSynth(draw);
    flash(sfx.id);
  }
  function playClip(id, getBytes) {
    var mix = mixer();
    if (!mix) return;
    flash(id);
    var have = cache.current.buffers[id];
    var play = function (buf) { if (previewRef.current && mix.previewBuffer) mix.previewBuffer(buf); else mix.playBuffer(buf); };
    if (have) { play(have); return; }
    getBytes().then(function (ab) { return mix.decode(ab); }).then(function (buf) {
      if (cache.current.mix === mix) cache.current.buffers[id] = buf;
      play(buf);
    }).catch(function () {
      if (props.notify) props.notify("That sound couldn't be played", 'error');
    });
  }
  function playMine(row) { playClip(row.id, function () { return row.blob.arrayBuffer(); }); }
  function playAccount(s) {
    playClip('acct_' + s.id, function () { return fetch(s.playback_url).then(function (r) { if (!r.ok) throw new Error('fetch'); return r.arrayBuffer(); }); });
  }

  var all = SOUNDS.map(function (s) { return { kind: 'built', s: s }; })
    .concat(mine.map(function (m) { return { kind: 'mine', s: m }; }));

  // 1–9, 0 fire the first ten pads while the sheet is open.
  var allRef = useRef(all); allRef.current = all;
  useEffect(function () {
    function onKey(e) {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === 'Escape') { props.onClose(); return; }
      var i = keyIndex(e.key);
      var it = i >= 0 ? allRef.current[i] : null;
      if (!it) return;
      e.preventDefault();
      if (it.kind === 'built') playBuiltIn(it.s); else playMine(it.s);
    }
    window.addEventListener('keydown', onKey);
    return function () { window.removeEventListener('keydown', onKey); };
  });

  function addFiles(files) {
    var r = acceptSounds(files, mine.length);
    setSkipped(r.skipped);
    Promise.all(r.ok.map(saveMySound)).then(function (rows) { setMine(function (prev) { return prev.concat(rows); }); })
      .catch(function () { if (props.notify) props.notify("Couldn't save that sound in this browser", 'error'); });
  }
  function removeMine(row) {
    deleteMySound(row.id);
    delete cache.current.buffers[row.id];
    setMine(function (prev) { return prev.filter(function (x) { return x.id !== row.id; }); });
  }

  var head = { fontWeight: 800, fontSize: 14, margin: '12px 0 6px' };
  var grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))', gap: 6 };
  return (
    <div data-testid="sound-pad" role="dialog" aria-label="Sounds"
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={props.onClose}>
      <div onClick={function (e) { e.stopPropagation(); }}
        style={{ width: '100%', maxWidth: 560, maxHeight: '88vh', boxSizing: 'border-box', overflowY: 'auto', background: 'var(--bg)', color: 'var(--text)', borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: '16px 16px calc(16px + env(safe-area-inset-bottom))', fontFamily: COND }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <div style={{ fontWeight: 800, fontSize: 18 }}>Sounds</div>
          <button type="button" onClick={props.onClose} aria-label="Close" style={{ background: 'none', border: 'none', fontSize: 18, color: 'var(--muted)', cursor: 'pointer' }}>✕</button>
        </div>
        <button type="button" role="switch" aria-checked={preview} data-testid="pad-preview" onClick={function () { setPreview(!preview); }}
          style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', marginTop: 8, minHeight: 44, padding: '8px 12px', borderRadius: 10, cursor: 'pointer', textAlign: 'left',
            border: '1px solid ' + (preview ? '#2a9d8f' : 'rgba(var(--ink-rgb),.15)'), background: preview ? 'rgba(42,157,143,.12)' : 'transparent', color: 'var(--text)', fontFamily: 'inherit' }}>
          <span aria-hidden="true" style={{ fontSize: 20 }}>🎧</span>
          <span style={{ flex: 1 }}>
            <span style={{ display: 'block', fontWeight: 800, fontSize: 14 }}>Preview: only you hear</span>
            <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>{preview ? 'On: try sounds without the room hearing them' : 'Off: sounds go out to the room'}</span>
          </span>
          <span aria-hidden="true" style={{ width: 40, height: 24, borderRadius: 12, background: preview ? '#2a9d8f' : 'rgba(var(--ink-rgb),.2)', position: 'relative', flexShrink: 0 }}>
            <span style={{ position: 'absolute', top: 3, left: preview ? 19 : 3, width: 18, height: 18, borderRadius: 9, background: '#fff', transition: 'left .15s' }} />
          </span>
        </button>
        <div data-testid="pad-where" style={{ fontSize: 12, color: preview ? '#2a9d8f' : 'var(--muted)', marginTop: 6 }}>
          {preview
            ? '🎧 Only you hear these right now. Turn Preview off to play them to the room.'
            : 'Goes out with your mic, so everyone hears it once, restreams and recordings too. Keys 1–9 and 0 play the first ten.'}
        </div>
        <label style={{ display: 'grid', gridTemplateColumns: '64px 1fr 34px auto', alignItems: 'center', gap: 8, fontSize: 13, marginTop: 10 }}>
          <span>Volume</span>
          <input type="range" min={0} max={100} value={vol} aria-label="Sound volume"
            onChange={function (e) { var v = Number(e.target.value); setVol(v); var m = music.ensure && cache.current.mix; if (m) m.setSfxVolume(v); }}
            style={{ width: '100%', accentColor: AC }} />
          <span style={{ fontFamily: MONO, fontSize: 11, color: 'var(--muted)', textAlign: 'right' }}>{vol}</span>
          <button type="button" onClick={function () { if (cache.current.mix) cache.current.mix.stopSounds(); }} data-testid="pad-stop"
            style={{ minHeight: 32, padding: '0 10px', borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'transparent', color: 'var(--text)', fontFamily: COND, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Stop all</button>
        </label>

        <div style={head}>Built in</div>
        <div style={grid}>
          {SOUNDS.map(function (s, i) {
            return <Pad key={s.id} id={s.id} emoji={s.emoji} label={niceLabel(s.label)} hot={hot === s.id} shortcut={i < 10 ? String((i + 1) % 10) : null} onPlay={function () { playBuiltIn(s); }} />;
          })}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '12px 0 6px' }}>
          <div style={Object.assign({}, head, { margin: 0 })}>My sounds</div>
          <button type="button" onClick={function () { fileRef.current && fileRef.current.click(); }} data-testid="pad-add"
            style={{ minHeight: 34, padding: '0 12px', borderRadius: 8, border: '1px solid ' + AC, background: 'transparent', color: AC, fontFamily: COND, fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>+ Add sound</button>
          <input ref={fileRef} type="file" accept="audio/*" multiple hidden data-testid="pad-file"
            onChange={function (e) { addFiles(e.target.files); e.target.value = ''; }} />
        </div>
        {skipped.length > 0 && (
          <div role="status" style={{ fontSize: 12, color: '#B86E0A', marginBottom: 6 }}>
            Skipped {skipped.map(function (s) { return s.name + ' (' + s.why + ')'; }).join(', ')}
          </div>
        )}
        {mine.length === 0
          ? <div style={{ fontSize: 13, color: 'var(--muted)', padding: '8px 0' }}>Add short clips (up to 5 MB each). They stay saved in this browser.</div>
          : <div style={grid}>
              {mine.map(function (m) {
                return <Pad key={m.id} id={m.id} emoji="🎙" label={m.label} hot={hot === m.id} onPlay={function () { playMine(m); }} onRemove={function () { removeMine(m); }} />;
              })}
            </div>}

        {account.length > 0 && (
          <>
            <div style={head}>Saved to your account</div>
            <div style={grid}>
              {account.map(function (s) {
                return <Pad key={s.id} id={'acct_' + s.id} emoji="🎵" label={s.label || 'Sound'} hot={hot === 'acct_' + s.id} onPlay={function () { playAccount(s); }} />;
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
