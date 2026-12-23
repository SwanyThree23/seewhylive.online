import React, { useEffect, useRef, useState } from 'react';
import { ensureMotion } from '../motion.js';

// A creator's songs for sale, on their profile. One song open at a time
// (title, story, a 30-second preview you can play right here, Buy), with a
// strip of song spines to switch: you stay on the page until you buy.
// Server: GET /api/songs/by/<creatorId> (lib/songShop.js).

var FONT = "Inter,'DM Sans',system-ui,sans-serif";
var HUES = ['#C9A84C', '#8C6A2E', '#B4532A', '#5E6B3A', '#3E5C76', '#6B3E76'];

function money(c) { return '$' + (c / 100).toFixed(2); }

export default function MusicShelf(props) {
  var [songs, setSongs] = useState(null);
  var [open, setOpen] = useState(0);
  var [playing, setPlaying] = useState(false);
  var audioRef = useRef(null);
  useEffect(ensureMotion, []);
  useEffect(function () {
    var off = false;
    setSongs(null); setOpen(0);
    if (!props.creatorId) { setSongs([]); return; }
    fetch('/api/songs/by/' + encodeURIComponent(props.creatorId)).then(function (r) { return r.ok ? r.json() : { songs: [] }; })
      .then(function (d) { if (!off) setSongs(d.songs || []); }, function () { if (!off) setSongs([]); });
    return function () { off = true; };
  }, [props.creatorId]);
  // Switching songs stops the preview.
  useEffect(function () { if (audioRef.current) { audioRef.current.pause(); } setPlaying(false); }, [open]);

  if (songs === null) return <div style={{ padding: 16, fontFamily: FONT, fontSize: 13, color: 'var(--muted)' }}>Loading music…</div>;
  if (!songs.length) {
    return (
      <div data-testid="music-empty" style={{ padding: '18px 4px', fontFamily: FONT, fontSize: 14, color: 'var(--muted)', lineHeight: 1.5 }}>
        No songs or episodes yet.{props.isOwner ? ' Make a song or a mini drama from one of your shows in Remix Studio, then release it there.' : ''}
      </div>
    );
  }
  var s = songs[Math.min(open, songs.length - 1)];
  var toggle = function () {
    var a = audioRef.current;
    if (!a) return;
    if (a.paused) { a.play().then(function () { setPlaying(true); }, function () { setPlaying(false); }); } else { a.pause(); setPlaying(false); }
  };
  return (
    <section data-testid="music-shelf" aria-label="Music" style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '12px 0', fontFamily: FONT }}>
      <div key={s.id} className="sw-flip" data-testid="music-open" style={{ display: 'flex', gap: 14, alignItems: 'stretch', background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 14, padding: 14, flexWrap: 'wrap' }}>
        <div aria-hidden="true" style={{ width: 112, height: 112, flexShrink: 0, borderRadius: 12, background: 'radial-gradient(circle at 30% 25%, ' + HUES[open % HUES.length] + ', transparent 60%), var(--surf)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 40 }}>🎵</div>
        <div style={{ flex: 1, minWidth: 200, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {s.kind === 'drama' && s.series && <span data-testid="music-ep" style={{ fontSize: 12, color: 'var(--muted)' }}>🎬 Episode {s.episode} · {s.series}</span>}
          <strong style={{ fontSize: 18, color: 'var(--text)' }} data-testid="music-title">{s.title}</strong>
          {s.story
            ? <p data-testid="music-story" style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: 'var(--text)', whiteSpace: 'pre-line', maxHeight: 110, overflow: 'auto' }}>{s.story}</p>
            : <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>Made from a live show on SeeWhy LIVE.</p>}
          <audio ref={audioRef} src={'/api/songs/' + encodeURIComponent(s.id) + (s.free ? '/listen' : '/preview')} preload="none" onEnded={function () { setPlaying(false); }} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 'auto' }}>
            <button type="button" data-testid="music-play" onClick={toggle} aria-pressed={playing}
              style={{ minHeight: 40, padding: '0 14px', borderRadius: 999, border: '1px solid rgba(var(--gold-rgb),.4)', background: 'transparent', color: 'var(--text)', fontFamily: FONT, fontWeight: 600, fontSize: 14, cursor: 'pointer' }}>
              {s.free ? (playing ? '❚❚ Pause' : '▶ Play free episode') : (playing ? '❚❚ Pause preview' : '▶ Play preview')}
            </button>
            <a data-testid="music-buy" href={s.url} style={{ minHeight: 40, padding: '0 16px', borderRadius: 999, background: 'var(--gold)', color: 'var(--on-gold)', fontFamily: FONT, fontWeight: 700, fontSize: 14, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>
              {s.free ? 'Open episode' : (s.kind === 'drama' ? 'Buy episode · ' : 'Buy MP3 · ') + money(s.priceCents)}
            </a>
          </div>
        </div>
      </div>
      {songs.length > 1 && (
        <div role="tablist" aria-label="Songs" data-no-swipe="true" style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 4 }}>
          {songs.map(function (x, i) {
            var on = i === open;
            return (
              <button key={x.id} type="button" role="tab" aria-selected={on} data-testid="music-spine" onClick={function () { setOpen(i); }} title={x.title}
                style={{ flexShrink: 0, width: on ? 120 : 38, height: 120, borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.12)', background: HUES[i % HUES.length], color: '#fff', cursor: 'pointer', padding: 6, transition: 'width .25s ease', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <span style={{ writingMode: on ? 'horizontal-tb' : 'vertical-rl', transform: on ? 'none' : 'rotate(180deg)', fontFamily: FONT, fontWeight: 700, fontSize: 12, lineHeight: 1.2, whiteSpace: on ? 'normal' : 'nowrap', textAlign: 'center', textShadow: '0 1px 2px rgba(0,0,0,.35)' }}>{x.title}</span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
