// Voice changer: a Web Audio graph between the mic track and the producer.
// The output track never changes — switching presets only rewires the graph,
// so nobody has to reconnect. "Hear myself" plays the output locally.

export var VOICE_PRESETS = [
  { id: 'none',       label: 'Off',        icon: '🎙' },
  { id: 'robot',      label: 'Robot',      icon: '🤖' },
  { id: 'deep',       label: 'Deep',       icon: '🐻' },
  { id: 'chipmunk',   label: 'Chipmunk',   icon: '🐿' },
  { id: 'monster',    label: 'Monster',    icon: '👹' },
  { id: 'ghost',      label: 'Ghost',      icon: '👻' },
  { id: 'cave',       label: 'Cave',       icon: '🕳' },
  { id: 'underwater', label: 'Underwater', icon: '🌊' },
  { id: 'radio',      label: 'Radio',      icon: '📻' },
];

var PITCH = { deep: 0.72, chipmunk: 1.7, monster: 0.55, ghost: 0.88 };

// Two-tap crossfaded delay-line pitch shifter.
var WORKLET_SRC = [
  "class SwPitchShift extends AudioWorkletProcessor {",
  "  static get parameterDescriptors() { return [{ name: 'ratio', defaultValue: 1, minValue: 0.25, maxValue: 4 }]; }",
  "  constructor() { super(); this.size = 16384; this.buf = new Float32Array(this.size); this.w = 0; this.phase = 0; this.win = Math.floor(sampleRate * 0.06); }",
  "  read(pos) { var s = this.size; pos = ((pos % s) + s) % s; var i = Math.floor(pos), f = pos - i; return this.buf[i] * (1 - f) + this.buf[(i + 1) % s] * f; }",
  "  process(inputs, outputs, params) {",
  "    var inp = inputs[0] && inputs[0][0], out = outputs[0][0]; if (!out) return true;",
  "    var ratio = params.ratio[0], step = (1 - ratio) / this.win;",
  "    for (var n = 0; n < out.length; n++) {",
  "      this.buf[this.w] = inp ? inp[n] : 0;",
  "      var p0 = this.phase, p1 = (this.phase + 0.5) % 1;",
  "      var y = this.read(this.w - p0 * this.win) * Math.sin(Math.PI * p0) + this.read(this.w - p1 * this.win) * Math.sin(Math.PI * p1);",
  "      out[n] = y;",
  "      this.phase = ((this.phase + step) % 1 + 1) % 1; this.w = (this.w + 1) % this.size;",
  "    }",
  "    for (var c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);",
  "    return true;",
  "  }",
  "}",
  "registerProcessor('sw-pitch-shift', SwPitchShift);"
].join('\n');

function makeImpulse(ctx, seconds, decay) {
  var len = Math.floor(ctx.sampleRate * seconds);
  var buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (var c = 0; c < 2; c++) {
    var d = buf.getChannelData(c);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

function makeCurve(amount) {
  var n = 1024, curve = new Float32Array(n);
  for (var i = 0; i < n; i++) {
    var x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

export function createVoiceFx(inputTrack) {
  var Ctx = window.AudioContext || window.webkitAudioContext;
  var ctx = new Ctx();
  var src = ctx.createMediaStreamSource(new MediaStream([inputTrack]));
  var out = ctx.createGain();
  var dest = ctx.createMediaStreamDestination();
  out.connect(dest);
  var monitor = ctx.createGain();
  monitor.gain.value = 0;
  out.connect(monitor);
  monitor.connect(ctx.destination);

  var live = [];       // nodes of the current preset
  var stoppers = [];   // oscillators to stop
  var workletReady = null;
  var current = 'none';

  if (ctx.audioWorklet && typeof Blob !== 'undefined') {
    var url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
    workletReady = ctx.audioWorklet.addModule(url).then(function() { URL.revokeObjectURL(url); return true; })
      .catch(function() { return false; });
  } else {
    workletReady = Promise.resolve(false);
  }

  function node(n) { live.push(n); return n; }

  function teardown() {
    try { src.disconnect(); } catch (e) {}
    stoppers.forEach(function(o) { try { o.stop(); } catch (e) {} });
    live.forEach(function(n) { try { n.disconnect(); } catch (e) {} });
    live = []; stoppers = [];
  }

  function chain(list) {
    var prev = src;
    list.forEach(function(n) { prev.connect(n); prev = n; });
    prev.connect(out);
  }

  function pitch(ratio) {
    var p = node(new AudioWorkletNode(ctx, 'sw-pitch-shift'));
    p.parameters.get('ratio').value = ratio;
    return p;
  }

  function build(id, canPitch) {
    teardown();
    if (id === 'robot') {
      var ring = node(ctx.createGain()); ring.gain.value = 0;
      var osc = node(ctx.createOscillator()); osc.frequency.value = 42; osc.connect(ring.gain); osc.start(); stoppers.push(osc);
      var comp = node(ctx.createDynamicsCompressor());
      chain([ring, comp]);
    } else if (PITCH[id] && canPitch) {
      var list = [pitch(PITCH[id])];
      if (id === 'monster') { var ws = node(ctx.createWaveShaper()); ws.curve = makeCurve(30); list.push(ws); }
      if (id === 'ghost') {
        var g = list[0];
        chain(list);
        var dl = node(ctx.createDelay(1)); dl.delayTime.value = 0.23;
        var fb = node(ctx.createGain()); fb.gain.value = 0.38;
        var rv = node(ctx.createConvolver()); rv.buffer = makeImpulse(ctx, 2.5, 2);
        var wet = node(ctx.createGain()); wet.gain.value = 0.55;
        g.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(rv); rv.connect(wet); wet.connect(out);
        return;
      }
      chain(list);
    } else if (id === 'cave') {
      var cv = node(ctx.createConvolver()); cv.buffer = makeImpulse(ctx, 3.2, 2.5);
      var cw = node(ctx.createGain()); cw.gain.value = 0.7;
      src.connect(out); src.connect(cv); cv.connect(cw); cw.connect(out);
    } else if (id === 'underwater') {
      var lp = node(ctx.createBiquadFilter()); lp.type = 'lowpass'; lp.frequency.value = 450; lp.Q.value = 4;
      var trim = node(ctx.createGain()); trim.gain.value = 0.55; // resonance boosts level — keep it from clipping
      var lfo = node(ctx.createOscillator()); lfo.frequency.value = 0.7;
      var depth = node(ctx.createGain()); depth.gain.value = 150;
      lfo.connect(depth); depth.connect(lp.frequency); lfo.start(); stoppers.push(lfo);
      chain([lp, trim]);
    } else if (id === 'radio') {
      var hp = node(ctx.createBiquadFilter()); hp.type = 'highpass'; hp.frequency.value = 600;
      var lp2 = node(ctx.createBiquadFilter()); lp2.type = 'lowpass'; lp2.frequency.value = 3200;
      var dist = node(ctx.createWaveShaper()); dist.curve = makeCurve(12);
      chain([hp, lp2, dist]);
    } else {
      src.connect(out); // 'none' or pitch presets without AudioWorklet support
    }
  }

  return {
    track: dest.stream.getAudioTracks()[0],
    inputTrack: inputTrack,
    get preset() { return current; },
    setPreset: function(id) {
      current = id;
      return workletReady.then(function(ok) {
        if (current !== id) return ok;
        if (ctx.state === 'suspended') ctx.resume().catch(function() {});
        build(id, ok);
        return ok || !PITCH[id];
      });
    },
    setMonitor: function(on) { monitor.gain.value = on ? 1 : 0; },
    close: function() { teardown(); try { ctx.close(); } catch (e) {} }
  };
}
