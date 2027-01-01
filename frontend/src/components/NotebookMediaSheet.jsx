import React, { useEffect, useRef, useState } from 'react';

// 🎙 Voices & video for a notebook's Podcast overview or Panel discussion.
// Paid: ElevenLabs voices, HeyGen talking avatars (your key, or one a co-host
// lent to your live panel). Free: your own open-source voice server, this
// device's voices (play now), and speaker-card videos made on our server.
// Server: /api/remix/media/* (lib/notebookMedia.js).

var FONT = "Inter,'DM Sans',system-ui,sans-serif";
var btn = { minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.35)', background: 'transparent', color: 'var(--text)', fontFamily: FONT, fontSize: 14, cursor: 'pointer' };
var primary = Object.assign({}, btn, { border: 'none', background: 'var(--gold)', color: '#1a1206', fontWeight: 800 });
var field = { minHeight: 44, borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'var(--bg)', color: 'var(--text)', padding: '0 10px', fontFamily: FONT, fontSize: 16, boxSizing: 'border-box', width: '100%' };
var OPENAI_VOICES = ['nova', 'onyx', 'shimmer', 'echo', 'alloy', 'ash', 'coral', 'fable', 'sage'];

export function api(path, opts) {
  var o = opts || {};
  var tok = '';
  try { tok = localStorage.getItem('sw_token') || ''; } catch (e) { tok = ''; }
  var headers = { Authorization: 'Bearer ' + tok };
  if (o.body) headers['Content-Type'] = 'application/json';
  return fetch('/api/remix' + path, { method: o.method || 'GET', headers: headers, body: o.body ? JSON.stringify(o.body) : undefined }).then(function (r) {
    if (o.blob) return r.ok ? r.blob() : Promise.reject(new Error('Could not load the file.'));
    return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong.'); return j; });
  });
}

// Same speakers the server reads (lib/notebookMedia.js turnsOf).
export function speakerLines(kind, text) {
  var names = kind === 'panel' ? ['Host', 'Ana', 'Raj', 'Lea'] : ['Ava', 'Ben'];
  var out = [];
  String(text || '').split('\n').forEach(function (l) {
    var m = /^\s*\**\s*([A-Za-z]{2,8})\s*\**\s*:\s*(.+)$/.exec(l);
    if (!m) return;
    var who = names.filter(function (n) { return n.toLowerCase() === m[1].toLowerCase(); })[0];
    if (who) out.push({ speaker: who, text: m[2].replace(/\*+/g, '').trim() });
  });
  return out;
}

function Option(props) {
  var on = props.on;
  return (
    <button type="button" data-testid={props.testid} aria-pressed={on} onClick={props.onClick} disabled={props.disabled}
      style={{ textAlign: 'left', minHeight: 56, padding: '8px 12px', borderRadius: 12, cursor: props.disabled ? 'not-allowed' : 'pointer', fontFamily: FONT, color: 'var(--text)',
        border: '1px solid ' + (on ? 'var(--gold)' : 'rgba(var(--gold-rgb),.25)'), background: on ? 'rgba(var(--gold-rgb),.14)' : 'var(--card)', opacity: props.disabled ? 0.55 : 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
      <span style={{ fontWeight: 700, fontSize: 14 }}>{props.title} {props.free && <span style={{ fontSize: 11, fontWeight: 800, color: '#0f7a4a', background: 'rgba(15,122,74,.12)', borderRadius: 6, padding: '1px 6px', marginLeft: 4 }}>FREE</span>}</span>
      <span style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.35 }}>{props.sub}</span>
    </button>
  );
}

function FilePlayer(props) {
  var [src, setSrc] = useState('');
  useEffect(function () {
    var url = '', off = false;
    api('/media/' + props.id + '/file', { blob: true }).then(function (b) { if (off) return; url = URL.createObjectURL(b); setSrc(url); }).catch(function () {});
    return function () { off = true; if (url) URL.revokeObjectURL(url); };
  }, [props.id]);
  if (!src) return <div style={{ fontSize: 12, color: 'var(--muted)' }}>Loading…</div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {props.video ? <video controls playsInline src={src} data-testid="nbm-video" style={{ width: '100%', borderRadius: 10, background: '#000' }} />
        : <audio controls src={src} data-testid="nbm-audio" style={{ width: '100%' }} />}
      <a href={src} download={'notebook-' + props.id.slice(0, 8) + (props.video ? '.mp4' : '.mp3')} style={{ fontSize: 13, color: 'var(--gold-ink)' }}>Download</a>
    </div>
  );
}

function VoiceServerForm(props) {
  var vs = props.current || {};
  var [url, setUrl] = useState(vs.url || '');
  var [model, setModel] = useState(vs.model || '');
  var [voices, setVoices] = useState((vs.voices || []).join(', '));
  var [key, setKey] = useState('');
  var [busy, setBusy] = useState(false);
  var save = function () {
    setBusy(true);
    api('/media/voice-server', { method: 'PUT', body: { url: url, model: model, voices: voices, key: key || undefined } })
      .then(function () { setKey(''); props.addToast('Voice server saved', 'success'); props.onSaved(); })
      .catch(function (e) { props.addToast(e.message, 'error'); }).then(function () { setBusy(false); });
  };
  return (
    <div data-testid="nbm-voice-server" style={{ background: 'var(--card)', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 13, lineHeight: 1.5 }}>
        <strong>Free and open source.</strong> Run an open-source voice engine (for example Kokoro or Piper) with a server that speaks the common
        <code> /v1/audio/speech</code> format, on your own computer or server, at a public <strong>https</strong> address. Your script goes only there.
      </div>
      <input data-testid="nbm-vs-url" value={url} onChange={function (e) { setUrl(e.target.value); }} placeholder="https://voices.example.com" aria-label="Voice server address" style={field} />
      <input value={model} onChange={function (e) { setModel(e.target.value); }} placeholder="Model name (optional), e.g. kokoro" aria-label="Model name" style={field} />
      <input data-testid="nbm-vs-voices" value={voices} onChange={function (e) { setVoices(e.target.value); }} placeholder="Voice names, comma separated, e.g. af_bella, am_adam" aria-label="Voice names" style={field} />
      <input type="password" autoComplete="off" value={key} onChange={function (e) { setKey(e.target.value); }} placeholder={vs.hasKey ? 'Key saved (type to replace)' : 'Key (optional, if your server asks for one)'} aria-label="Voice server key" style={field} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" data-testid="nbm-vs-save" onClick={save} disabled={busy || !url.trim()} style={primary}>{busy ? 'Saving…' : 'Save voice server'}</button>
        {vs.url && <button type="button" onClick={function () { api('/media/voice-server', { method: 'DELETE' }).then(props.onSaved); }} style={btn}>Remove</button>}
      </div>
    </div>
  );
}

export default function NotebookMediaSheet(props) {
  var o = props.output;
  var toast = props.addToast || function () {};
  var lines = speakerLines(o.kind, o.output);
  var speakers = lines.map(function (l) { return l.speaker; }).filter(function (s, i, a) { return a.indexOf(s) === i; });
  var [eng, setEng] = useState(null);
  var [jobs, setJobs] = useState([]);
  var [what, setWhat] = useState('audio');
  var [video, setVideo] = useState('cards');
  var [voice, setVoice] = useState('');
  var [cast, setCast] = useState({});
  var [cat, setCat] = useState({}); // provider -> catalog
  var [editServer, setEditServer] = useState(false);
  var [busy, setBusy] = useState(false);
  var [speaking, setSpeaking] = useState(false);
  var [deviceVoices, setDeviceVoices] = useState([]);
  var stopRef = useRef(false);

  var loadEngines = function () { return api('/media/engines').then(setEng).catch(function (e) { toast(e.message, 'error'); }); };
  var loadJobs = function () { return api('/notebook-outputs/' + o.id + '/media').then(function (j) { setJobs(j.jobs || []); }).catch(function () {}); };
  useEffect(function () { loadEngines(); loadJobs(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  var working = jobs.some(function (j) { return j.status === 'queued' || j.status === 'running' || j.status === 'processing'; });
  useEffect(function () {
    if (!working) return undefined;
    var t = setInterval(loadJobs, 5000);
    return function () { clearInterval(t); };
  }, [working]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(function () {
    if (typeof window === 'undefined' || !window.speechSynthesis) return undefined;
    var f = function () { setDeviceVoices(window.speechSynthesis.getVoices().slice(0, 60)); };
    f(); window.speechSynthesis.onvoiceschanged = f;
    return function () { window.speechSynthesis.onvoiceschanged = null; try { window.speechSynthesis.cancel(); } catch (e) { /* none */ } };
  }, []);

  var engineInfo = function (id) { return eng ? (eng.voices.concat(eng.videos)).filter(function (e) { return e.id === id; })[0] : null; };
  // Catalogs: ElevenLabs voices, HeyGen avatars and voices (from the key you'd use).
  var needCat = function (p) {
    if (cat[p] || !engineInfo(p) || !engineInfo(p).ready) return;
    setCat(function (c) { var n = Object.assign({}, c); n[p] = { loading: true }; return n; });
    api('/media/catalog/' + p).then(function (j) { setCat(function (c) { var n = Object.assign({}, c); n[p] = j; return n; }); })
      .catch(function (e) { toast(e.message, 'error'); setCat(function (c) { var n = Object.assign({}, c); n[p] = { error: e.message }; return n; }); });
  };
  useEffect(function () { if (voice === 'elevenlabs') needCat('elevenlabs'); if ((what === 'video' && video === 'heygen') || voice === 'heygen') needCat('heygen'); }, [voice, video, what, eng]); // eslint-disable-line react-hooks/exhaustive-deps

  var voiceChoices = function () {
    if (what === 'audio') return ['elevenlabs', 'openai', 'selfhosted', 'browser'];
    if (video === 'heygen') return ['heygen', 'elevenlabs', 'openai', 'selfhosted'];
    return ['elevenlabs', 'openai', 'selfhosted', 'none'];
  };
  var voiceList = function () {
    if (voice === 'elevenlabs') return ((cat.elevenlabs || {}).voices || []).map(function (v) { return { id: v.id, name: v.name }; });
    if (voice === 'heygen') return ((cat.heygen || {}).voices || []).map(function (v) { return { id: v.id, name: v.name + (v.lang ? ' · ' + v.lang : '') }; });
    if (voice === 'openai') return OPENAI_VOICES.map(function (v) { return { id: v, name: v[0].toUpperCase() + v.slice(1) }; });
    if (voice === 'selfhosted') return ((eng && eng.voiceServer && eng.voiceServer.voices) || []).map(function (v) { return { id: v, name: v }; });
    if (voice === 'browser') return deviceVoices.map(function (v) { return { id: v.voiceURI, name: v.name + ' · ' + v.lang }; });
    return [];
  };
  var setPart = function (s, k, v) { setCast(function (c) { var n = Object.assign({}, c); n[s] = Object.assign({}, n[s] || {}); n[s][k] = v; return n; }); };
  // Give each speaker a different voice when the list arrives.
  useEffect(function () {
    var list = voiceList();
    if (!list.length) return;
    setCast(function (c) {
      var n = Object.assign({}, c);
      speakers.forEach(function (s, i) { n[s] = Object.assign({}, n[s] || {}); if (!list.some(function (v) { return v.id === n[s].voice; })) n[s].voice = list[i % list.length].id; });
      return n;
    });
  }, [voice, cat, eng, deviceVoices.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(function () {
    var av = (cat.heygen || {}).avatars || [];
    if (!av.length) return;
    setCast(function (c) {
      var n = Object.assign({}, c);
      speakers.forEach(function (s, i) { n[s] = Object.assign({}, n[s] || {}); if (!n[s].avatar) n[s].avatar = av[i % av.length].id; });
      return n;
    });
  }, [cat.heygen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Free, on this device: read the script aloud now (nothing is sent anywhere).
  var playOnDevice = function () {
    var ss = window.speechSynthesis;
    if (!ss) { toast('This browser has no voices.', 'error'); return; }
    stopRef.current = false; setSpeaking(true);
    var i = 0;
    var next = function () {
      if (stopRef.current || i >= lines.length) { setSpeaking(false); return; }
      var L = lines[i++];
      var u = new window.SpeechSynthesisUtterance(L.text);
      var vid = cast[L.speaker] && cast[L.speaker].voice;
      var v = deviceVoices.filter(function (x) { return x.voiceURI === vid; })[0];
      if (v) u.voice = v;
      u.onend = next; u.onerror = next;
      ss.speak(u);
    };
    ss.cancel(); next();
  };
  var stopDevice = function () { stopRef.current = true; try { window.speechSynthesis.cancel(); } catch (e) { /* none */ } setSpeaking(false); };

  var make = function () {
    setBusy(true);
    api('/notebook-outputs/' + o.id + '/media', { method: 'POST', body: { what: what, video: what === 'video' ? video : undefined, voice: voice, cast: cast } })
      .then(function (j) { setJobs(function (x) { return [j].concat(x); }); toast(what === 'video' ? 'Making the video. It\u2019ll appear below.' : 'Making the audio. It\u2019ll appear below.', 'success'); })
      .catch(function (e) { toast(e.message, 'error'); }).then(function () { setBusy(false); });
  };
  var remove = function (j) { api('/media/' + j.id, { method: 'DELETE' }).then(loadJobs).catch(function (e) { toast(e.message, 'error'); }); };

  var vInfo = engineInfo(voice);
  var needsSetup = voice && voice !== 'none' && voice !== 'heygen' && vInfo && !vInfo.ready;
  var heygenReady = engineInfo('heygen') && engineInfo('heygen').ready;
  var canMake = voice && voice !== 'browser' && !needsSetup && !busy && !working && (what === 'audio' || video === 'cards' || heygenReady) &&
    speakers.every(function (s) { var c = cast[s] || {}; return (voice === 'none' || c.voice) && (!(what === 'video' && video === 'heygen') || c.avatar); });
  var label = function (id) {
    return { elevenlabs: 'ElevenLabs', openai: 'Built-in voices', selfhosted: 'My open-source voice server', browser: 'This device\u2019s voices', heygen: 'HeyGen\u2019s own voices', none: 'No voice (captions only)' }[id];
  };
  var sub = function (id) {
    if (id === 'none') return 'Just the lines as captions.';
    if (id === 'heygen') return heygenReady ? 'The avatars speak in HeyGen voices.' : 'Connect HeyGen first.';
    if (id === 'browser') return 'Plays now in the app. Nothing is sent anywhere. No file.';
    var e = engineInfo(id);
    if (!e) return '';
    if (id === 'selfhosted') return e.ready ? 'On ' + e.via + '. Free, your own server.' : 'Set up your own free voice server.';
    if (id === 'openai') return e.ready ? 'This server\u2019s voices.' : 'Not switched on for this server.';
    return e.ready ? 'Using ' + e.via + '.' : 'Connect your key in Settings \u2192 AI keys, or a co-host can lend theirs to your live panel.';
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Voices and video" data-testid="nbm-sheet" onClick={function (e) { if (e.target === e.currentTarget) { stopDevice(); props.onClose(); } }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', zIndex: 9000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div style={{ background: 'var(--bg)', color: 'var(--text)', width: '100%', maxWidth: 560, maxHeight: '92vh', overflow: 'auto', borderRadius: '18px 18px 0 0', padding: 16, boxSizing: 'border-box', fontFamily: FONT, display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 'calc(16px + env(safe-area-inset-bottom))' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <strong style={{ flex: 1, fontSize: 18 }}>🎙 Voices & video</strong>
          <button type="button" aria-label="Close" onClick={function () { stopDevice(); props.onClose(); }} style={Object.assign({}, btn, { minWidth: 44, padding: 0 })}>✕</button>
        </div>
        <div style={{ fontSize: 13, color: 'var(--muted)' }}>{o.label} · {speakers.length} speakers · {lines.length} lines</div>
        {!lines.length && <div role="alert" style={{ fontSize: 14 }}>This script has no speaker lines to read.</div>}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <Option testid="nbm-what-audio" on={what === 'audio'} onClick={function () { setWhat('audio'); setVoice(''); }} title="🎧 Audio" sub="An MP3 with a voice per speaker" />
          <Option testid="nbm-what-video" on={what === 'video'} onClick={function () { setWhat('video'); setVoice(''); }} title="🎬 Video" sub="Avatars or speaker cards" />
        </div>
        {what === 'video' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <Option testid="nbm-video-heygen" on={video === 'heygen'} onClick={function () { setVideo('heygen'); setVoice(''); }} title="🧑‍💼 HeyGen avatars"
              sub={heygenReady ? 'A talking avatar per speaker. Using ' + engineInfo('heygen').via + '.' : 'Connect HeyGen in Settings \u2192 AI keys, or a co-host lends theirs to your live panel.'} />
            <Option testid="nbm-video-cards" on={video === 'cards'} free onClick={function () { setVideo('cards'); setVoice(''); }} title="🪪 Speaker cards" sub="Made here with open-source tools. No account." />
          </div>
        )}

        <div style={{ fontWeight: 700, fontSize: 14 }}>Voice</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {eng && voiceChoices().map(function (id) {
            var e = engineInfo(id);
            var free = id === 'none' || (e && e.free);
            var off = what === 'video' && video === 'heygen' && id !== 'heygen' && !eng.canMixVoices;
            return <Option key={id} testid={'nbm-voice-' + id} on={voice === id} free={free} disabled={off} onClick={function () { setVoice(id); setEditServer(false); }} title={label(id)} sub={off ? 'Needs the live server.' : sub(id)} />;
          })}
        </div>

        {voice === 'selfhosted' && (needsSetup || editServer) && <VoiceServerForm current={eng && eng.voiceServer} addToast={toast} onSaved={function () { setEditServer(false); loadEngines(); }} />}
        {voice === 'selfhosted' && !needsSetup && !editServer && <button type="button" onClick={function () { setEditServer(true); }} style={Object.assign({}, btn, { alignSelf: 'flex-start', minHeight: 36 })}>Change voice server</button>}

        {voice && !needsSetup && speakers.length > 0 && (
          <div data-testid="nbm-cast" style={{ background: 'var(--card)', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <strong style={{ fontSize: 14 }}>Cast</strong>
            {(cat.elevenlabs && cat.elevenlabs.loading && voice === 'elevenlabs') || (cat.heygen && cat.heygen.loading) ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>Loading your voices and avatars…</div> : null}
            {speakers.map(function (s) {
              var c = cast[s] || {};
              var avatars = (cat.heygen || {}).avatars || [];
              var av = avatars.filter(function (a) { return a.id === c.avatar; })[0];
              return (
                <div key={s} data-testid="nbm-cast-row" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  {what === 'video' && video === 'heygen' && av && av.preview ? <img src={av.preview} alt="" width={44} height={44} style={{ borderRadius: 10, objectFit: 'cover' }} /> : null}
                  <strong style={{ width: 48, fontSize: 14 }}>{s}</strong>
                  {voice !== 'none' && (
                    <select data-testid="nbm-cast-voice" value={c.voice || ''} onChange={function (e) { setPart(s, 'voice', e.target.value); }} aria-label={s + ' voice'} style={Object.assign({}, field, { flex: '1 1 150px', width: 'auto' })}>
                      {voiceList().length === 0 && <option value="">No voices found</option>}
                      {voiceList().map(function (v) { return <option key={v.id} value={v.id}>{v.name}</option>; })}
                    </select>
                  )}
                  {what === 'video' && video === 'heygen' && (
                    <select data-testid="nbm-cast-avatar" value={c.avatar || ''} onChange={function (e) { setPart(s, 'avatar', e.target.value); }} aria-label={s + ' avatar'} style={Object.assign({}, field, { flex: '1 1 150px', width: 'auto' })}>
                      {avatars.length === 0 && <option value="">No avatars found</option>}
                      {avatars.map(function (a) { return <option key={a.id} value={a.id}>{a.name}</option>; })}
                    </select>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {voice === 'browser' ? (
          <button type="button" data-testid="nbm-play-device" onClick={speaking ? stopDevice : playOnDevice} disabled={!lines.length} style={primary}>{speaking ? '■ Stop' : '▶ Play now on this device'}</button>
        ) : (
          <button type="button" data-testid="nbm-make" onClick={make} disabled={!canMake} style={Object.assign({}, primary, { opacity: canMake ? 1 : 0.5 })}>
            {busy ? 'Starting…' : working ? 'One is being made…' : what === 'video' ? '🎬 Make the video' : '🎧 Make the audio'}</button>
        )}
        {(voice === 'elevenlabs' || voice === 'heygen' || (what === 'video' && video === 'heygen')) && (
          <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.45 }}>The script is sent to {voice === 'elevenlabs' ? 'ElevenLabs' : ''}{voice === 'elevenlabs' && video === 'heygen' && what === 'video' ? ' and ' : ''}{what === 'video' && video === 'heygen' ? 'HeyGen' : ''} and billed to the account whose key is used. Up to 30 lines for avatars, 60 otherwise.</div>
        )}

        {jobs.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <strong style={{ fontSize: 14 }}>Made from this script</strong>
            {jobs.map(function (j) {
              var name = (j.what === 'video' ? (j.video === 'heygen' ? '🧑‍💼 HeyGen video' : '🪪 Speaker-card video') : '🎧 Audio') + ' · ' + (label(j.voice) || '');
              return (
                <div key={j.id} data-testid="nbm-job" data-status={j.status} style={{ background: 'var(--card)', borderRadius: 12, padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <span style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>{name}</span>
                    {j.status !== 'running' && <button type="button" onClick={function () { remove(j); }} aria-label="Delete" style={Object.assign({}, btn, { minHeight: 32, fontSize: 12, color: '#FF1A3C', borderColor: 'rgba(255,26,60,.35)' })}>Delete</button>}
                  </div>
                  {j.status === 'failed' && <div role="alert" style={{ fontSize: 13, color: '#FF1A3C' }}>{j.error}</div>}
                  {(j.status === 'queued' || j.status === 'running' || j.status === 'processing') && <div role="status" style={{ fontSize: 13, color: 'var(--muted)' }}>⏳ {j.step || 'Working…'}</div>}
                  {j.ready && <FilePlayer id={j.id} video={j.what === 'video'} />}
                  {j.ready && j.what === 'video' && <div style={{ fontSize: 12, color: 'var(--muted)' }}>To show it to your viewers: in your live room, More → 🎬 Play a notebook video.</div>}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
