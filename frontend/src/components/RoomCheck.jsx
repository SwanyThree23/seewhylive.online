import React, { useEffect, useRef, useState } from 'react';
import { tileVerdict, overall, resultsText, deviceLabel, routeLabel } from '../roomCheck.js';
import rtcManager from '../webrtc.js';

// 🩺 Room check: on THIS device, is every camera in the room really coming
// through (moving picture, sound), how long did it take, and is the room in
// direct mode? Read from the room's own video tiles, nothing sent anywhere.
// Open it before a guest joins to time how long their video takes.
function sample(v) {
  var q = v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality() : null;
  return { frames: q ? q.totalVideoFrames : 0, time: v.currentTime || 0 };
}

export default function RoomCheck({ role, direct, onClose }) {
  var [tiles, setTiles] = useState([]);
  var [health, setHealth] = useState(null);
  var [route, setRoute] = useState(null); // { receive, send } from the browser's connection stats
  useEffect(function () {
    if (direct || !rtcManager.connectionRoute) return undefined;
    var live = true;
    var run = function () { rtcManager.connectionRoute().then(function (r) { if (live) setRoute(r); }).catch(function () {}); };
    run();
    var iv = setInterval(run, 3000);
    return function () { live = false; clearInterval(iv); };
  }, [direct]);
  var [copied, setCopied] = useState(false);
  var conn = typeof navigator !== 'undefined' && navigator.connection;
  var guessNet = conn && conn.type === 'cellular' ? 'mobile data' : conn && conn.type === 'wifi' ? 'Wi-Fi' : '';
  var [network, setNetwork] = useState(guessNet);
  var seen = useRef({});        // name -> { first, at }
  var prev = useRef(new Map()); // video el -> last sample
  var audio = useRef({ ctx: null, nodes: new Map() });

  useEffect(function () {
    fetch('/api/health').then(function (r) { return r.json(); }).then(function (d) { setHealth(d); }).catch(function () { setHealth({}); });
    try { audio.current.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audio.current.ctx = null; }
    var started = false;
    var tick = function () {
      var vids = Array.prototype.slice.call(document.querySelectorAll('video[data-tile-name]'));
      var now = performance.now(), out = [], names = {};
      vids.forEach(function (v) {
        var name = v.getAttribute('data-tile-name') || 'Someone';
        if (names[name]) return; // one row per person
        names[name] = 1;
        var own = v.getAttribute('data-own') === '1';
        var cur = sample(v), was = prev.current.get(v) || cur;
        prev.current.set(v, cur);
        var stream = v.srcObject, at = stream && stream.getAudioTracks ? stream.getAudioTracks() : [];
        var level = 0;
        if (!own && at.length && audio.current.ctx) {
          var node = audio.current.nodes.get(at[0].id);
          if (!node) {
            try {
              var src = audio.current.ctx.createMediaStreamSource(new MediaStream([at[0]]));
              var an = audio.current.ctx.createAnalyser(); an.fftSize = 512; src.connect(an);
              node = { an: an, buf: new Float32Array(512), peak: 0 }; audio.current.nodes.set(at[0].id, node);
            } catch (e) { node = null; }
          }
          if (node) {
            node.an.getFloatTimeDomainData(node.buf);
            var sum = 0; for (var i = 0; i < node.buf.length; i++) sum += node.buf[i] * node.buf[i];
            node.peak = Math.max(node.peak * 0.85, Math.sqrt(sum / node.buf.length));
            level = node.peak;
          }
        }
        var t = tileVerdict({ name: name, own: own, frames0: was.frames, frames1: cur.frames, time0: was.time, time1: cur.time,
          width: v.videoWidth, camOff: v.getAttribute('data-camoff') === '1', hasAudio: at.length > 0,
          audioLive: at.length > 0 && at[0].readyState === 'live' && at[0].enabled, level: level });
        var rec = seen.current[name];
        if (!rec) rec = seen.current[name] = { first: now, at: null, timed: started };
        if (t.picture === 'ok' && rec.at == null && rec.timed) rec.at = now;
        t.secs = rec.at != null ? Math.max(0, Math.round((rec.at - rec.first) / 1000)) : null;
        out.push(t);
      });
      started = true; // tiles already there when the check opened aren't timed
      setTiles(out);
    };
    tick();
    var iv = setInterval(tick, 1000);
    return function () { clearInterval(iv); try { if (audio.current.ctx) audio.current.ctx.close(); } catch (e) {} audio.current.nodes.clear(); };
  }, []);

  var res = overall(tiles);
  var copy = function () {
    var txt = resultsText({
      when: new Date().toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }),
      commit: health && health.commit ? String(health.commit).slice(0, 7) : '', turn: health ? health.turn : undefined,
      device: deviceLabel(navigator.userAgent), network: network || 'network not set', role: role || 'viewer', direct: !!direct,
      summary: res.text, tiles: tiles, route: route
    });
    if (navigator.clipboard) navigator.clipboard.writeText(txt).then(function () { setCopied(true); setTimeout(function () { setCopied(false); }, 1800); }).catch(function () {});
  };
  var PIC = { ok: ['🟢', 'Moving picture'], frozen: ['🟠', 'Frozen'], none: ['🔴', 'No picture'], off: ['⚪', 'Camera off'] };
  var SND = { ok: '🔊 Sound', quiet: '🔈 Quiet', none: '🔇 No sound' };
  var chip = function (on) { return { minHeight: 34, padding: '0 10px', borderRadius: 17, fontSize: 12, cursor: 'pointer', border: '1.5px solid ' + (on ? 'var(--gold)' : 'rgba(var(--ink-rgb),.2)'), background: on ? 'rgba(var(--gold-rgb),.15)' : 'transparent', color: 'var(--text)', fontWeight: on ? 700 : 500 }; };

  return (
    <div role="region" aria-label="Room check" data-testid="room-check"
      onClick={function () { var c = audio.current.ctx; if (c && c.state === 'suspended') c.resume().catch(function () {}); }}
      style={{ position: 'fixed', left: 8, right: 8, bottom: 'calc(8px + env(safe-area-inset-bottom))', zIndex: 260, maxWidth: 520, margin: '0 auto', maxHeight: '48dvh', overflowY: 'auto', background: 'var(--bg)', color: 'var(--text)', border: '1px solid rgba(var(--ink-rgb),.2)', borderRadius: 16, boxShadow: '0 10px 30px rgba(0,0,0,.25)', padding: '12px 14px', boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <strong style={{ fontSize: 16, flex: 1 }}>🩺 Room check</strong>
        {direct && <span data-testid="room-check-direct" style={{ fontSize: 11, fontWeight: 700, color: 'var(--gold-ink)' }}>⚡ DIRECT</span>}
        <button type="button" onClick={onClose} aria-label="Close room check" style={{ background: 'none', border: 'none', fontSize: 22, color: 'var(--muted)', cursor: 'pointer', minWidth: 40, minHeight: 40 }}>×</button>
      </div>
      <div data-testid="room-check-summary" style={{ fontSize: 14, fontWeight: 700, margin: '2px 0 8px', color: res.pass === false ? '#C2334D' : res.pass ? '#2E7D32' : 'var(--muted)' }}>
        {res.pass === false ? '✗ ' : res.pass ? '✓ ' : ''}{res.text}
      </div>
      {route && routeLabel(route.receive) && (
        <div data-testid="room-check-route" style={{ fontSize: 13, margin: '-4px 0 8px' }}>
          Connection: <b style={{ color: route.receive.route === 'relay' ? '#B9770E' : '#2E7D32' }}>{routeLabel(route.receive)}</b>
          {route.send && routeLabel(route.send) ? <span style={{ color: 'var(--muted)' }}> · your camera: {routeLabel(route.send)}</span> : null}
        </div>
      )}
      {tiles.map(function (t) {
        return (
          <div key={t.name} data-testid="room-check-row" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderTop: '1px solid rgba(var(--ink-rgb),.08)', fontSize: 13 }}>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>{t.name}{t.own ? ' (you)' : ''}</span>
            <span>{PIC[t.picture][0]} {PIC[t.picture][1]}{t.secs != null && !t.own ? ' · ' + t.secs + ' s' : ''}</span>
            {!t.own && <span style={{ color: t.sound === 'none' ? '#C2334D' : 'var(--muted)', whiteSpace: 'nowrap' }}>{SND[t.sound]}</span>}
          </div>
        );
      })}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>This device is on:</span>
        {['Wi-Fi', 'mobile data', 'other'].map(function (n) { return <button key={n} type="button" style={chip(network === n)} onClick={function () { setNetwork(n); }}>{n}</button>; })}
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" data-testid="room-check-copy" onClick={copy}
          style={{ minHeight: 40, padding: '0 14px', borderRadius: 20, border: 'none', background: 'var(--gold)', color: '#1a1206', fontWeight: 800, cursor: 'pointer' }}>{copied ? '✓ Copied' : 'Copy results'}</button>
        <span style={{ fontSize: 11, color: 'var(--muted)', flex: 1, minWidth: 160 }}>
          Server {health && health.commit ? String(health.commit).slice(0, 7) : '…'}{health && health.turn === false ? ' · relay off' : ''}. Open this before someone joins to time their video. Nothing here is sent anywhere.
        </span>
      </div>
    </div>
  );
}
