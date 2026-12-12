import { useEffect, useRef, useState } from 'react';
import { createMusicMixer, acceptFiles, titleOf, nextIndex, prevIndex, nextRepeat, loadPrefs, savePrefs } from '../musicBed.js';

// Background music state for the live room. The live room owns it (so music
// keeps playing while the panel is closed); MusicBedPanel only draws it.
//   mixRef           ref the live room reads to route voice changes into the mix
//   getVoiceTrack()  your current voice track (after NS / voice changer)
//   getSentTrack()   the track the audio producer is sending right now
//   swapOut(track)   put a track on the audio producer
//   notify(msg, kind)
export default function useMusicBed(opts) {
  var o = useRef(opts); o.current = opts;
  var prefs0 = useRef(null);
  if (!prefs0.current) prefs0.current = loadPrefs();
  var [tracks, setTracks] = useState([]);
  var [index, setIndex] = useState(-1);
  var [playing, setPlaying] = useState(false);
  var [current, setCurrent] = useState(0);
  var [duration, setDuration] = useState(0);
  var [volume, setVolumeS] = useState(prefs0.current.volume);
  var [monitorVolume, setMonitorS] = useState(prefs0.current.monitorVolume);
  var [repeat, setRepeatS] = useState(prefs0.current.repeat);
  var st = useRef({}); st.current = { tracks: tracks, index: index, repeat: repeat, volume: volume, monitorVolume: monitorVolume };
  var elRef = useRef(null);

  // An <audio> can feed only one AudioContext ever, so a new mixer gets a
  // new element.
  function element() {
    if (elRef.current) return elRef.current;
    var el = new Audio();
    el.preload = 'auto';
    el.addEventListener('timeupdate', function () { setCurrent(el.currentTime || 0); });
    el.addEventListener('loadedmetadata', function () { setDuration(isFinite(el.duration) ? el.duration : 0); });
    el.addEventListener('play', function () { setPlaying(true); });
    el.addEventListener('pause', function () { setPlaying(false); });
    el.addEventListener('ended', function () {
      var s = st.current;
      var n = nextIndex(s.tracks.length, s.index, s.repeat);
      if (n == null) { setPlaying(false); return; }
      load(n, true);
    });
    el.addEventListener('error', function () {
      setPlaying(false);
      if (o.current.notify) o.current.notify("That track couldn't be played", 'error');
    });
    elRef.current = el;
    return el;
  }

  function ensureMixer() {
    var mix = o.current.mixRef.current;
    if (mix) return mix;
    var voice = o.current.getVoiceTrack();
    if (!voice) {
      if (o.current.notify) o.current.notify('Turn your mic on to play music to the room', 'error');
      return null;
    }
    try {
      mix = createMusicMixer(voice, element(), { volume: st.current.volume, monitorVolume: st.current.monitorVolume });
    } catch (e) {
      if (o.current.notify) o.current.notify('Music needs a newer browser', 'error');
      return null;
    }
    o.current.mixRef.current = mix;
    o.current.swapOut(mix.track);
    return mix;
  }

  function teardown() {
    var mix = o.current.mixRef.current;
    var el = elRef.current;
    if (el) { el.pause(); el.removeAttribute('src'); el.load(); }
    elRef.current = null;
    if (!mix) return;
    o.current.mixRef.current = null;
    if (mix.input) o.current.swapOut(mix.input);
    mix.close();
  }

  function load(i, autoplay) {
    var t = st.current.tracks[i];
    if (!t) return;
    var mix = ensureMixer();
    if (!mix) return;
    var el = element();
    setIndex(i); setCurrent(0); setDuration(t.duration || 0);
    el.src = t.url;
    if (autoplay) mix.resume().then(function () { return el.play(); }).catch(function () { setPlaying(false); });
  }

  // Self-heal: if something else put a new track on the producer (a mic
  // switch elsewhere, a reconnect), take it as the voice and resend the mix.
  useEffect(function () {
    var id = setInterval(function () {
      var mix = o.current.mixRef.current;
      if (!mix || !o.current.getSentTrack) return;
      var sent = o.current.getSentTrack();
      if (sent && sent !== mix.track && sent !== mix.input) {
        mix.setInput(sent);
        o.current.swapOut(mix.track);
      }
    }, 2000);
    return function () { clearInterval(id); };
  }, []);

  useEffect(function () {
    savePrefs({ volume: volume, monitorVolume: monitorVolume, repeat: repeat });
  }, [volume, monitorVolume, repeat]);

  // Leaving the room: stop and give the mic back, free the files.
  useEffect(function () {
    return function () {
      teardown();
      st.current.tracks.forEach(function (t) { try { URL.revokeObjectURL(t.url); } catch (e) { /* gone */ } });
    };
  }, []);

  return {
    tracks: tracks, index: index, playing: playing, current: current, duration: duration,
    volume: volume, monitorVolume: monitorVolume, repeat: repeat,
    track: tracks[index] || null,
    add: function (files) {
      var r = acceptFiles(files, tracks.length);
      var added = r.ok.map(function (f) {
        return { id: Math.random().toString(36).slice(2), title: titleOf(f.name), url: URL.createObjectURL(f), duration: 0 };
      });
      added.forEach(function (t) {
        var probe = new Audio();
        probe.preload = 'metadata';
        probe.onloadedmetadata = function () {
          var d = isFinite(probe.duration) ? probe.duration : 0;
          setTracks(function (prev) { return prev.map(function (x) { return x.id === t.id ? Object.assign({}, x, { duration: d }) : x; }); });
          probe.removeAttribute('src');
        };
        probe.src = t.url;
      });
      setTracks(function (prev) { return prev.concat(added); });
      return r;
    },
    remove: function (i) {
      var t = tracks[i];
      if (!t) return;
      if (i === index) { teardown(); setIndex(-1); setPlaying(false); setCurrent(0); setDuration(0); }
      else if (i < index) setIndex(index - 1);
      try { URL.revokeObjectURL(t.url); } catch (e) { /* gone */ }
      setTracks(tracks.filter(function (_, j) { return j !== i; }));
    },
    playAt: function (i) { load(i, true); },
    toggle: function () {
      var el = elRef.current;
      if (index < 0 || !el || !el.src) { if (tracks.length) load(index < 0 ? 0 : index, true); return; }
      if (el.paused) {
        var mix = ensureMixer();
        if (mix) mix.resume().then(function () { return el.play(); }).catch(function () {});
      } else el.pause();
    },
    next: function () { var n = nextIndex(tracks.length, index, repeat === 'one' ? 'all' : repeat) ; if (n != null) load(n, true); else if (tracks.length) load(0, false); },
    prev: function () { var p = prevIndex(tracks.length, index, current); if (p != null) load(p, playing); },
    seek: function (sec) { var el = elRef.current; if (el && isFinite(sec)) { el.currentTime = sec; setCurrent(sec); } },
    // The shared mixer (the Sounds pad plays through it too). null + a toast
    // when there's no mic to mix with.
    ensure: function () { return ensureMixer(); },
    stop: function () { teardown(); setPlaying(false); setCurrent(0); },
    setVolume: function (v) { setVolumeS(v); var m = o.current.mixRef.current; if (m) m.setVolume(v); },
    setMonitorVolume: function (v) { setMonitorS(v); var m = o.current.mixRef.current; if (m) m.setMonitor(v); },
    cycleRepeat: function () { setRepeatS(nextRepeat(repeat)); }
  };
}
