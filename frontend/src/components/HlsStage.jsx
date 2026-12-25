import React, { useEffect, useRef, useState } from 'react';

// Big-crowd viewing (server/lib/audienceMode.js): the room's broadcast feed
// over HLS, from a CDN when one is set up. A few seconds behind the stage;
// chat, gifts and raising a hand work as usual. If it doesn't start within
// 15 s, onFail() moves this viewer to a direct connection.

var START_TIMEOUT_MS = 15000;

export default function HlsStage(props) {
  var url = props.url;
  // The site's own /hls/ checks who you are: send the sign-in on every request,
  // so the feed keeps playing if the room turns private mid-show. Never to a CDN.
  var auth = !props.cdn;
  var onFail = props.onFail;
  var videoRef = useRef(null);
  var [state, setState] = useState('loading'); // loading | playing | muted
  var failedRef = useRef(false);

  useEffect(function() {
    var video = videoRef.current;
    if (!video || !url) return undefined;
    var hls = null;
    var dead = false;
    failedRef.current = false;
    var fail = function(why) {
      if (dead || failedRef.current) return;
      failedRef.current = true;
      if (onFail) onFail(why);
    };
    var timer = setTimeout(function() { if (video.readyState < 2) fail('timeout'); }, START_TIMEOUT_MS);
    var onPlaying = function() { clearTimeout(timer); setState(video.muted ? 'muted' : 'playing'); };
    video.addEventListener('playing', onPlaying);
    var tryPlay = function() {
      var p = video.play();
      if (p && p.catch) p.catch(function() { video.muted = true; video.play().catch(function() {}); });
    };
    var token = '';
    try { token = localStorage.getItem('sw_token') || ''; } catch (e) {}
    var native = video.canPlayType('application/vnd.apple.mpegurl');
    // Safari plays HLS itself but can't add a header: use hls.js where it
    // works, native only for public feeds (no sign-in needed).
    import('hls.js').then(function(mod) {
      if (dead) return;
      var Hls = mod.default;
      if (Hls && Hls.isSupported()) {
        hls = new Hls({
          lowLatencyMode: true,
          liveSyncDurationCount: 3,
          maxLiveSyncPlaybackRate: 1.2,
          xhrSetup: auth && token ? function(xhr) { xhr.setRequestHeader('Authorization', 'Bearer ' + token); } : undefined,
        });
        var netErrors = 0;
        hls.on(Hls.Events.ERROR, function(_e, d) {
          if (!d || !d.fatal) return;
          if (d.type === Hls.ErrorTypes.NETWORK_ERROR && ++netErrors <= 3) { hls.startLoad(); return; }
          if (d.type === Hls.ErrorTypes.MEDIA_ERROR) { hls.recoverMediaError(); return; }
          fail('hls_' + d.type);
        });
        hls.loadSource(url);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, tryPlay);
      } else if (native && !auth) {
        video.src = url;
        video.addEventListener('loadedmetadata', tryPlay, { once: true });
        video.addEventListener('error', function() { fail('native'); }, { once: true });
      } else {
        fail('unsupported');
      }
    }, function() { fail('load'); });
    return function() {
      dead = true;
      clearTimeout(timer);
      video.removeEventListener('playing', onPlaying);
      if (hls) { try { hls.destroy(); } catch (e) {} }
      try { video.removeAttribute('src'); video.load(); } catch (e) {}
    };
  }, [url, auth]);

  return (
    <div data-testid="hls-stage" style={{ position: 'relative', width: '100%', background: '#000', borderRadius: 16, overflow: 'hidden' }}>
      <div style={{ position: 'relative', width: '100%', paddingBottom: '56.25%' }}>
        <video ref={videoRef} playsInline autoPlay data-testid="hls-video"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', background: '#000' }} />
        {state === 'loading' && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 14 }}>Joining the broadcast…</div>
        )}
        {state === 'muted' && (
          <button data-testid="hls-unmute" onClick={function() { var v = videoRef.current; if (v) { v.muted = false; v.play().catch(function() {}); setState('playing'); } }}
            style={{ position: 'absolute', left: 12, bottom: 12, minHeight: 44, padding: '0 14px', borderRadius: 22, border: 'none', background: 'rgba(0,0,0,.7)', color: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
            🔇 Tap for sound
          </button>
        )}
      </div>
      <div data-testid="hls-note" style={{ padding: '8px 12px', fontSize: 12, color: 'rgba(255,255,255,.75)', background: '#111' }}>
        Big crowd tonight: you’re watching the broadcast feed, a few seconds behind the stage. Chat, gifts and raising your hand work as usual.
      </div>
    </div>
  );
}
