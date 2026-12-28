import React, { useEffect, useRef, useState } from 'react';

// "Ready check" before joining a stage on camera: see yourself, see the mic
// move, and test the connection, including the TURN relay that guests on
// mobile data or strict Wi-Fi need. Nothing here is sent anywhere except the
// test's own relay request; the preview stops when the sheet closes.
// props: { socket, onJoin(), onClose(), addToast, title?, joinLabel?, note?,
//   setup? (first-run check: no skip box, and a camera problem doesn't block Next) }

var SKIP_KEY = 'sw_ready_skip';
export function readyCheckSkipped() { try { return localStorage.getItem(SKIP_KEY) === '1'; } catch (e) { return false; } }

function askTurn(socket) {
  var once = function() {
    return new Promise(function(resolve) {
      var done = false;
      var t = setTimeout(function() { if (!done) { done = true; resolve(null); } }, 4000);
      try { socket.emit('turn-credentials', {}, function(d) { if (!done) { done = true; clearTimeout(t); resolve(d); } }); } catch (e) { clearTimeout(t); resolve(null); }
    });
  };
  var t0 = Date.now();
  return once().then(function(r) {
    if (r && r.error === 'rate') return new Promise(function(ok) { setTimeout(ok, 2100); }).then(function() { t0 = Date.now(); return once(); });
    return r;
  }).then(function(r) { return { r: r, rtt: Date.now() - t0 }; });
}

// Can this device reach the relay? Resolves 'ok' | 'blocked' | 'none' (no relay set up).
function relayTest(iceServers) {
  return new Promise(function(resolve) {
    var pc;
    try { pc = new RTCPeerConnection({ iceServers: iceServers, iceTransportPolicy: 'relay' }); } catch (e) { return resolve('blocked'); }
    var done = false;
    var finish = function(v) { if (done) return; done = true; try { pc.close(); } catch (e) {} resolve(v); };
    pc.onicecandidate = function(ev) {
      if (ev.candidate && / typ relay /.test(ev.candidate.candidate)) finish('ok');
      if (!ev.candidate) finish('blocked');
    };
    pc.createDataChannel('ready-check');
    pc.createOffer().then(function(o) { return pc.setLocalDescription(o); }).catch(function() { finish('blocked'); });
    setTimeout(function() { finish('blocked'); }, 8000);
  });
}

var ROW = { display: 'flex', alignItems: 'flex-start', gap: 10, padding: '8px 0', borderTop: '1px solid rgba(127,127,127,.15)' };
function Dot(props) {
  var c = props.s === 'ok' ? '#2E8B57' : props.s === 'warn' ? '#D68910' : props.s === 'bad' ? '#C0392B' : 'var(--muted)';
  var ch = props.s === 'ok' ? '✓' : props.s === 'warn' || props.s === 'bad' ? '!' : '…';
  return <span aria-hidden="true" style={{ width: 22, height: 22, flex: '0 0 22px', borderRadius: 11, background: props.s === 'wait' ? 'transparent' : c, border: '2px solid ' + c, color: props.s === 'wait' ? c : '#fff', fontSize: 12, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{ch}</span>;
}

export default function ReadyCheckSheet(props) {
  var videoRef = useRef(null);
  var streamRef = useRef(null);
  var audioRef = useRef(null);
  var [cams, setCams] = useState([]);
  var [camIdx, setCamIdx] = useState(0);
  var [cam, setCam] = useState('wait');   // wait | ok | bad
  var [camMsg, setCamMsg] = useState('');
  var [level, setLevel] = useState(0);
  var [heard, setHeard] = useState(false);
  var [net, setNet] = useState({ s: 'wait', text: 'Testing your connection…' });
  var [skip, setSkip] = useState(false);

  var stop = function() {
    if (streamRef.current) streamRef.current.getTracks().forEach(function(t) { t.stop(); });
    streamRef.current = null;
    if (audioRef.current) { try { cancelAnimationFrame(audioRef.current.raf); audioRef.current.ctx.close(); } catch (e) {} audioRef.current = null; }
  };

  // Camera + mic preview (again when switching cameras).
  useEffect(function() {
    var md = navigator.mediaDevices;
    if (!md || !md.getUserMedia) { setCam('bad'); setCamMsg('This browser can’t use a camera here. Try Chrome or Safari.'); return; }
    stop();
    var video = cams[camIdx] ? { deviceId: { exact: cams[camIdx].deviceId } } : { facingMode: 'user' };
    var live = true;
    md.getUserMedia({ video: video, audio: true }).then(function(st) {
      if (!live) { st.getTracks().forEach(function(t) { t.stop(); }); return; }
      streamRef.current = st;
      if (videoRef.current) { videoRef.current.srcObject = st; videoRef.current.play().catch(function() {}); }
      setCam('ok'); setCamMsg('');
      if (!cams.length && md.enumerateDevices) md.enumerateDevices().then(function(ds) { setCams(ds.filter(function(d) { return d.kind === 'videoinput'; })); }).catch(function() {});
      try {
        var Ctx = window.AudioContext || window.webkitAudioContext;
        var ctx = new Ctx();
        if (ctx.resume) ctx.resume();
        var an = ctx.createAnalyser(); an.fftSize = 512;
        ctx.createMediaStreamSource(st).connect(an);
        var buf = new Uint8Array(an.fftSize);
        var a = { ctx: ctx, raf: 0 };
        audioRef.current = a;
        var tick = function() {
          an.getByteTimeDomainData(buf);
          var peak = 0; for (var i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i] - 128));
          var v = Math.min(1, peak / 64);
          setLevel(v);
          if (v > 0.12) setHeard(true);
          a.raf = requestAnimationFrame(tick);
        };
        tick();
      } catch (e) {}
    }, function(e) {
      if (!live) return;
      setCam('bad');
      setCamMsg(e && e.name === 'NotAllowedError' ? 'Allow camera and microphone for this site (the 🔒 or ⓘ next to the address), then try again.'
        : e && e.name === 'NotReadableError' ? 'Another app is using your camera. Close it and try again.'
        : 'No camera or microphone found.');
    });
    return function() { live = false; };
  }, [camIdx]);
  useEffect(function() { return stop; }, []);

  // Connection: server round trip + relay reachability.
  useEffect(function() {
    if (!props.socket) { setNet({ s: 'bad', text: 'Not connected to the room. Reload the page.' }); return; }
    var live = true;
    askTurn(props.socket).then(function(x) {
      if (!live) return;
      var slow = x.rtt > 600;
      if (!x.r) return setNet({ s: 'bad', text: 'The server didn’t answer. Check your internet, then try again.' });
      if (!x.r.ok) return setNet({ s: slow ? 'warn' : 'ok', text: slow ? 'Slow connection (' + x.rtt + ' ms). Move closer to Wi-Fi if video stutters.' : 'Connection looks good.' });
      setNet({ s: 'wait', text: 'Checking the relay for mobile data and strict Wi-Fi…' });
      return relayTest(x.r.iceServers).then(function(v) {
        if (!live) return;
        if (v === 'ok') setNet({ s: slow ? 'warn' : 'ok', text: (slow ? 'Works, but slow (' + x.rtt + ' ms).' : 'Connection looks good.') + ' Works on mobile data and strict Wi-Fi.' });
        else setNet({ s: 'warn', text: 'This network may block video calls. If others can’t see you, switch between Wi-Fi and mobile data.' });
      });
    });
    return function() { live = false; };
  }, []);

  var join = function() {
    try { if (skip) localStorage.setItem(SKIP_KEY, '1'); } catch (e) {}
    stop();
    props.onJoin();
  };
  var close = function() { stop(); props.onClose(); };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="ready-title" data-testid="ready-check"
      style={{ position: 'fixed', inset: 0, zIndex: 3000, background: 'rgba(0,0,0,.55)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={function(e) { if (e.target === e.currentTarget) close(); }}>
      <div style={{ width: '100%', maxWidth: 440, maxHeight: '92vh', overflowY: 'auto', background: 'var(--card)', color: 'var(--text)', borderRadius: '16px 16px 0 0', padding: '16px 16px calc(16px + env(safe-area-inset-bottom))', fontFamily: "Inter,'DM Sans',system-ui,sans-serif" }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div id="ready-title" style={{ fontSize: 18, fontWeight: 700 }}>{props.title || 'Ready to go on camera?'}</div>
          <button type="button" onClick={close} aria-label="Close" style={{ minWidth: 44, minHeight: 44, background: 'none', border: 0, color: 'var(--text)', fontSize: 20, cursor: 'pointer' }}>✕</button>
        </div>
        <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', background: '#000', aspectRatio: '4 / 3', margin: '6px 0 4px' }}>
          <video ref={videoRef} data-testid="ready-preview" muted playsInline autoPlay style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }} />
          {cams.length > 1 && (
            <button type="button" data-testid="ready-switch-cam" onClick={function() { setCamIdx((camIdx + 1) % cams.length); }}
              style={{ position: 'absolute', right: 8, bottom: 8, minHeight: 44, padding: '0 12px', borderRadius: 22, border: 0, background: 'rgba(0,0,0,.6)', color: '#fff', fontSize: 14, cursor: 'pointer' }}>🔄 Switch camera</button>
          )}
        </div>
        <div style={ROW}><Dot s={cam} /><div style={{ fontSize: 14 }}>{cam === 'ok' ? 'Camera works' : cam === 'bad' ? camMsg : 'Starting your camera…'}</div></div>
        <div style={ROW}>
          <Dot s={cam === 'bad' ? 'bad' : heard ? 'ok' : 'wait'} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14 }}>{heard ? 'We can hear you' : 'Say something to test your mic'}</div>
            <div aria-hidden="true" style={{ height: 6, borderRadius: 3, background: 'rgba(127,127,127,.25)', marginTop: 6, overflow: 'hidden' }}>
              <div data-testid="ready-mic-level" style={{ width: Math.round(level * 100) + '%', height: '100%', background: '#2E8B57', transition: 'width 80ms linear' }} />
            </div>
          </div>
        </div>
        <div style={ROW}><Dot s={net.s} /><div data-testid="ready-net" style={{ fontSize: 14 }}>{net.text}</div></div>
        {props.note && <div style={{ fontSize: 13, color: 'var(--muted)', margin: '6px 0' }}>{props.note}</div>}
        {!props.setup && <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--muted)', minHeight: 44 }}>
          <input type="checkbox" checked={skip} onChange={function(e) { setSkip(e.target.checked); }} style={{ width: 20, height: 20 }} /> Skip this check next time
        </label>}
        <button type="button" data-testid="ready-join" disabled={cam === 'bad' && !props.setup} onClick={join}
          style={{ width: '100%', minHeight: 48, borderRadius: 12, border: 0, background: cam === 'bad' && !props.setup ? 'rgba(127,127,127,.3)' : '#2E8B57', color: '#fff', fontSize: 16, fontWeight: 700, cursor: cam === 'bad' && !props.setup ? 'default' : 'pointer' }}>
          {props.joinLabel || '📷 Join on camera'}
        </button>
      </div>
    </div>
  );
}
