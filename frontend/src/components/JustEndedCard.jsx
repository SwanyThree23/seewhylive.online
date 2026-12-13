import React, { useEffect, useRef, useState } from 'react';
import { fmtLength, fmtCount, whenText, replayLink } from './justEnded.js';

// Discover's "just ended" card: a muted, looping preview of the newest public
// replay, how many people were there, and one clear way to watch it.

function Chip(props) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 999, fontSize: 14, fontWeight: 600,
      background: props.accent ? 'rgba(var(--gold-rgb),.16)' : 'rgba(0,0,0,.45)', border: '1px solid ' + (props.accent ? 'rgba(var(--gold-rgb),.5)' : 'rgba(255,255,255,.18)'),
      color: props.accent ? 'var(--gold)' : '#fff', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)' }}>{props.children}</span>
  );
}

function ShareBtn(props) {
  return (
    <button onClick={props.onClick} aria-label={props.label} title={props.label}
      style={{ flex: 1, minHeight: 48, borderRadius: 14, border: '1px solid rgba(255,255,255,.16)', background: 'rgba(0,0,0,.45)', color: '#fff', fontSize: 16, fontWeight: 700, cursor: 'pointer' }}>
      {props.children}
    </button>
  );
}

export default function JustEndedCard(props) {
  var vod = props.vod; var att = props.attendance;
  var [muted, setMuted] = useState(true);
  var videoRef = useRef(null);
  var reduceMotion = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var link = replayLink(window.location.origin, vod);
  var title = vod.title || 'Replay';

  useEffect(function() { if (videoRef.current) videoRef.current.muted = muted; }, [muted]);

  function watch() { if (props.onWatch) props.onWatch(vod); else window.location.assign('/?vod=' + encodeURIComponent(vod.id)); }
  function copy() {
    var say = function(t, k) { if (props.addToast) props.addToast(t, k); };
    try {
      navigator.clipboard.writeText(link).then(function() { say('Replay link copied', 'success'); }, function() { say('Copy this link: ' + link, 'info'); });
    } catch (e) { say('Copy this link: ' + link, 'info'); }
  }
  function share() {
    if (navigator.share) navigator.share({ title: title, url: link }).catch(function() {});
    else copy();
  }
  function shareX() {
    window.open('https://x.com/intent/post?text=' + encodeURIComponent('Watch the replay: ' + title) + '&url=' + encodeURIComponent(link), '_blank', 'noopener,noreferrer');
  }

  return (
    <section aria-label={'Replay of ' + title} style={{ position: 'relative', overflow: 'hidden', borderRadius: 28, margin: '0 0 14px', minHeight: 460,
      background: '#0b0b0d', border: '1px solid rgba(var(--ink-rgb),.1)', color: '#fff', display: 'flex', flexDirection: 'column' }}>
      {!reduceMotion ? (
        <video ref={videoRef} src={vod.playback_url + '#t=30'} poster={vod.thumbnail_url || undefined} autoPlay muted loop playsInline preload="metadata"
          aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: .85 }} />
      ) : vod.thumbnail_url ? (
        <img src={vod.thumbnail_url} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: .85 }} />
      ) : null}
      <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(0,0,0,.78) 0%, rgba(0,0,0,.15) 38%, rgba(0,0,0,.2) 55%, rgba(0,0,0,.88) 100%)' }} />
      <div style={{ position: 'relative', padding: '22px 76px 0 20px' }}>
        <h2 style={{ margin: 0, fontSize: 26, lineHeight: 1.2, fontWeight: 700 }}>{title}</h2>
        {vod.creator_name && <div style={{ marginTop: 10, fontSize: 15, opacity: .85 }}>{vod.creator_name}</div>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
          <Chip accent>▶ Replay · {fmtLength(vod.duration_seconds)}</Chip>
          {att && att.wereThere > 0 && <Chip>{fmtCount(att.wereThere)} were there</Chip>}
        </div>
      </div>
      {!reduceMotion && (
        <button onClick={function() { setMuted(!muted); }} aria-label={muted ? 'Turn preview sound on' : 'Mute preview'} aria-pressed={!muted}
          style={{ position: 'absolute', right: 16, top: 16, width: 48, height: 48, borderRadius: 48, border: '1px solid rgba(255,255,255,.35)', background: 'rgba(0,0,0,.45)', color: '#fff', fontSize: 18, cursor: 'pointer' }}>
          {muted ? '🔇' : '🔊'}
        </button>
      )}
      <div style={{ position: 'relative', marginTop: 'auto', padding: '0 20px 20px' }}>
        <p style={{ margin: 0, fontSize: 28, fontWeight: 800, letterSpacing: -.3 }}>The replay is up.</p>
        <p style={{ margin: '4px 0 14px', fontSize: 15, opacity: .8 }}>{whenText(vod.created_at)} · in case you missed it</p>
        <button onClick={watch} style={{ width: '100%', minHeight: 56, borderRadius: 18, border: 'none', background: 'var(--gold)', color: 'var(--on-gold)', fontSize: 18, fontWeight: 800, cursor: 'pointer' }}>
          Watch the replay ▶
        </button>
        <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
          <ShareBtn label="Post on X" onClick={shareX}>𝕏</ShareBtn>
          <ShareBtn label="Copy link" onClick={copy}>🔗</ShareBtn>
          <ShareBtn label="Share" onClick={share}>⇪</ShareBtn>
        </div>
      </div>
    </section>
  );
}
