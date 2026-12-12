import React, { useRef, useState } from 'react';
import { formatTime, timeLeft, progress, seekTo } from '../musicBed.js';

// Background music sheet. props: music (from useMusicBed), onClose
var COND = "'Barlow Condensed',sans-serif";
var MONO = "'DM Mono',monospace";
var AC = 'var(--ac, #FF1564)';

function SeekBar(props) {
  var ref = useRef(null);
  var [drag, setDrag] = useState(null);
  var shown = drag != null ? drag : props.current;
  function at(e) {
    var r = ref.current.getBoundingClientRect();
    return seekTo(e.clientX - r.left, r.width, props.duration);
  }
  var pct = progress(shown, props.duration) * 100;
  var off = !props.duration;
  return (
    <div>
      <div ref={ref} role="slider" tabIndex={off ? -1 : 0} aria-label="Seek" aria-valuemin={0} aria-valuemax={Math.round(props.duration || 0)} aria-valuenow={Math.round(shown || 0)}
        aria-valuetext={formatTime(shown) + ' of ' + formatTime(props.duration)} data-testid="music-seek"
        onPointerDown={function (e) { if (off) return; e.currentTarget.setPointerCapture(e.pointerId); setDrag(at(e)); }}
        onPointerMove={function (e) { if (drag != null) setDrag(at(e)); }}
        onPointerUp={function (e) { if (drag == null) return; props.onSeek(at(e)); setDrag(null); }}
        onKeyDown={function (e) {
          if (off) return;
          if (e.key === 'ArrowRight') { e.preventDefault(); props.onSeek(Math.min(props.duration, props.current + 5)); }
          if (e.key === 'ArrowLeft') { e.preventDefault(); props.onSeek(Math.max(0, props.current - 5)); }
        }}
        style={{ position: 'relative', height: 24, cursor: off ? 'default' : 'pointer', touchAction: 'none' }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 10, height: 4, borderRadius: 2, background: 'rgba(var(--ink-rgb),.12)' }} />
        <div style={{ position: 'absolute', left: 0, width: pct + '%', top: 10, height: 4, borderRadius: 2, background: AC }} />
        {!off && <div style={{ position: 'absolute', left: 'calc(' + pct + '% - 7px)', top: 5, width: 14, height: 14, borderRadius: 7, background: AC, boxShadow: '0 0 0 3px var(--bg)' }} />}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: MONO, fontSize: 11, color: 'var(--muted)' }}>
        <span data-testid="music-elapsed">{formatTime(shown || 0)}</span>
        <span>{props.duration ? formatTime(props.duration) : ''}</span>
        <span data-testid="music-left">{timeLeft(shown, props.duration)}</span>
      </div>
    </div>
  );
}

function RoundBtn(props) {
  return (
    <button type="button" onClick={props.onClick} aria-label={props.label} disabled={props.disabled} data-testid={props.testid}
      style={{ width: props.big ? 56 : 42, height: props.big ? 56 : 42, borderRadius: '50%', border: props.big ? 'none' : '1px solid rgba(var(--ink-rgb),.15)', background: props.big ? AC : 'transparent', color: props.big ? '#fff' : 'var(--text)', fontSize: props.big ? 22 : 16, cursor: props.disabled ? 'default' : 'pointer', opacity: props.disabled ? 0.4 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {props.children}
    </button>
  );
}

var REPEAT_LABEL = { off: 'Repeat off', all: 'Repeat all', one: 'Repeat one' };

export default function MusicBedPanel(props) {
  var m = props.music;
  var fileRef = useRef(null);
  var [skipped, setSkipped] = useState([]);
  var has = m.tracks.length > 0;
  return (
    <div data-testid="music-bed" role="dialog" aria-label="Background music"
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={props.onClose}>
      <div onClick={function (e) { e.stopPropagation(); }}
        style={{ width: '100%', maxWidth: 520, maxHeight: '88vh', boxSizing: 'border-box', overflowY: 'auto', background: 'var(--bg)', color: 'var(--text)', borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: '16px 16px calc(16px + env(safe-area-inset-bottom))', fontFamily: COND }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <div style={{ fontWeight: 800, fontSize: 18 }}>Background music</div>
          <button type="button" onClick={props.onClose} aria-label="Close" style={{ background: 'none', border: 'none', fontSize: 18, color: 'var(--muted)', cursor: 'pointer' }}>✕</button>
        </div>
        <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 12 }}>
          Plays under your voice for everyone watching, restreams included. Files stay on your device. Muting your mic mutes the music too. Only play music you have the rights to.
        </div>

        <div style={{ border: '1px solid rgba(var(--ink-rgb),.1)', borderRadius: 12, padding: 12, marginBottom: 12 }}>
          <div data-testid="music-now" style={{ fontWeight: 800, fontSize: 16, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {m.track ? m.track.title : has ? 'Pick a track' : 'No music yet'}
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>
            {m.track ? (m.playing ? 'Playing to the room' : 'Paused') : has ? m.tracks.length + (m.tracks.length === 1 ? ' track' : ' tracks') : 'Add audio files to start'}
          </div>
          <SeekBar current={m.current} duration={m.duration} onSeek={m.seek} />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, marginTop: 8 }}>
            <RoundBtn label={REPEAT_LABEL[m.repeat]} onClick={m.cycleRepeat} testid="music-repeat">
              <span style={{ fontSize: 13, color: m.repeat === 'off' ? 'var(--muted)' : AC, fontWeight: 800 }}>{m.repeat === 'one' ? '↻1' : '↻'}</span>
            </RoundBtn>
            <RoundBtn label="Previous" onClick={m.prev} disabled={!has}>⏮</RoundBtn>
            <RoundBtn big label={m.playing ? 'Pause' : 'Play'} onClick={m.toggle} disabled={!has} testid="music-play">{m.playing ? '❚❚' : '▶'}</RoundBtn>
            <RoundBtn label="Next" onClick={m.next} disabled={!has}>⏭</RoundBtn>
            <RoundBtn label="Stop" onClick={m.stop} disabled={!m.track}>■</RoundBtn>
          </div>
          <label style={{ display: 'grid', gridTemplateColumns: '112px 1fr 34px', alignItems: 'center', gap: 8, fontSize: 13, marginTop: 10 }}>
            <span>Room volume</span>
            <input type="range" min={0} max={100} value={m.volume} onChange={function (e) { m.setVolume(Number(e.target.value)); }} aria-label="Music volume for the room" style={{ width: '100%', accentColor: AC }} />
            <span style={{ fontFamily: MONO, fontSize: 11, color: 'var(--muted)', textAlign: 'right' }}>{m.volume}</span>
          </label>
          <label style={{ display: 'grid', gridTemplateColumns: '112px 1fr 34px', alignItems: 'center', gap: 8, fontSize: 13, marginTop: 4 }}>
            <span>In my headphones</span>
            <input type="range" min={0} max={100} value={m.monitorVolume} onChange={function (e) { m.setMonitorVolume(Number(e.target.value)); }} aria-label="Music volume in my headphones" style={{ width: '100%', accentColor: AC }} />
            <span style={{ fontFamily: MONO, fontSize: 11, color: 'var(--muted)', textAlign: 'right' }}>{m.monitorVolume}</span>
          </label>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <div style={{ fontWeight: 800, fontSize: 14 }}>Playlist</div>
          <button type="button" onClick={function () { fileRef.current && fileRef.current.click(); }} data-testid="music-add"
            style={{ minHeight: 36, padding: '0 14px', borderRadius: 8, border: '1px solid ' + AC, background: 'transparent', color: AC, fontFamily: COND, fontWeight: 800, fontSize: 14, cursor: 'pointer' }}>+ Add music</button>
          <input ref={fileRef} type="file" accept="audio/*" multiple hidden data-testid="music-file"
            onChange={function (e) { var r = m.add(e.target.files); setSkipped(r.skipped); e.target.value = ''; }} />
        </div>
        {skipped.length > 0 && (
          <div role="status" style={{ fontSize: 12, color: '#B86E0A', marginBottom: 6 }}>
            Skipped {skipped.map(function (s) { return s.name + ' (' + s.why + ')'; }).join(', ')}
          </div>
        )}
        {!has && <div style={{ fontSize: 13, color: 'var(--muted)', padding: '14px 0', textAlign: 'center' }}>MP3, M4A, WAV, OGG or FLAC, up to 200 MB each.</div>}
        <div role="list">
          {m.tracks.map(function (t, i) {
            var on = i === m.index;
            return (
              <div key={t.id} role="listitem" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 4px', borderRadius: 8, background: on ? 'rgba(var(--ink-rgb),.05)' : 'transparent' }}>
                <button type="button" onClick={function () { m.playAt(i); }} aria-label={'Play ' + t.title}
                  style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', padding: '4px 0', cursor: 'pointer', color: 'var(--text)', textAlign: 'left', fontFamily: COND }}>
                  <span style={{ width: 18, fontSize: 12, color: on ? AC : 'var(--muted)' }}>{on && m.playing ? '♪' : i + 1}</span>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: on ? 800 : 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.title}</span>
                  <span style={{ fontFamily: MONO, fontSize: 11, color: 'var(--muted)' }}>{t.duration ? formatTime(t.duration) : ''}</span>
                </button>
                <button type="button" onClick={function () { m.remove(i); }} aria-label={'Remove ' + t.title}
                  style={{ width: 32, height: 32, background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 14 }}>✕</button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
