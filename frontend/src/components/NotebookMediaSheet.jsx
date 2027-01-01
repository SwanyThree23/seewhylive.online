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
  if (o.file) headers['Content-Type'] = o.file.type || 'application/octet-stream';
  else if (o.body) headers['Content-Type'] = 'application/json';
  return fetch('/api/remix' + path, { method: o.method || 'GET', headers: headers, body: o.file ? o.file : o.body ? JSON.stringify(o.body) : undefined }).then(function (r) {
    if (o.blob && r.ok) return r.blob();
    if (o.blob) return r.json().catch(function () { return {}; }).then(function (j) { throw new Error(j.error || 'Could not load the file.'); });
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

// A safe file name from the notebook's label, e.g. "Season one - Panel discussion.mp4".
export function fileName(label, video) {
  var base = String(label || 'notebook').replace(/[\u00b7]/g, '-').replace(/[^\w .()-]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'notebook';
  return base + (video ? '.mp4' : '.mp3');
}

function FilePlayer(props) {
  var [src, setSrc] = useState('');
  var [blob, setBlob] = useState(null);
  useEffect(function () {
    var url = '', off = false;
    api('/media/' + props.id + '/file', { blob: true }).then(function (b) { if (off) return; url = URL.createObjectURL(b); setBlob(b); setSrc(url); }).catch(function () {});
    return function () { off = true; if (url) URL.revokeObjectURL(url); };
  }, [props.id]);
  if (!src) return <div style={{ fontSize: 12, color: 'var(--muted)' }}>Loading…</div>;
  var name = fileName(props.label, props.video);
  // Phones: the share sheet has "Save video" (iPhone) or "Save to Files / Photos" (Android).
  // Elsewhere, a normal download.
  var save = function () {
    var type = props.video ? 'video/mp4' : 'audio/mpeg';
    var file = null;
    try { file = new File([blob], name, { type: type }); } catch (e) { file = null; }
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).catch(function (e) { if (e && e.name !== 'AbortError' && props.onError) props.onError('Couldn\u2019t open the share sheet. Use Download instead.'); });
      return;
    }
    var a = document.createElement('a'); a.href = src; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {props.video ? <video controls playsInline src={src} data-testid="nbm-video" style={{ width: '100%', borderRadius: 10, background: '#000' }} />
        : <audio controls src={src} data-testid="nbm-audio" style={{ width: '100%' }} />}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" data-testid="nbm-save" onClick={save} style={Object.assign({}, primary, { minHeight: 40 })}>{props.video ? '💾 Save video' : '💾 Save audio'}</button>
        <a href={src} download={name} data-testid="nbm-download" style={{ fontSize: 13, color: 'var(--gold-ink)' }}>Download</a>
      </div>
      <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4 }}>On a phone, Save opens the share sheet: pick <strong>Save Video</strong> (iPhone) or <strong>Save to Photos / Files</strong> (Android). It also stays here until you delete it.</div>
    </div>
  );
}

// One picture from the creator's own stills (server-cropped to a square).
function StillThumb(props) {
  var [src, setSrc] = useState('');
  useEffect(function () {
    var url = '', off = false;
    api('/media/stills/' + props.id, { blob: true }).then(function (b) { if (off) return; url = URL.createObjectURL(b); setSrc(url); }).catch(function () {});
    return function () { off = true; if (url) URL.revokeObjectURL(url); };
  }, [props.id]);
  return src ? <img src={src} alt={props.alt || ''} width={props.size || 44} height={props.size || 44} style={{ borderRadius: 10, objectFit: 'cover', display: 'block' }} />
    : <div style={{ width: props.size || 44, height: props.size || 44, borderRadius: 10, background: 'rgba(var(--gold-rgb),.15)' }} />;
}

// Pick a still picture for one speaker's card: one you've added, a new one
// from the phone, or none (a coloured square with their initial).
function StillPicker(props) {
  var [open, setOpen] = useState(false);
  var [busy, setBusy] = useState(false);
  var inputRef = useRef(null);
  var pick = function (id) { props.onPick(id); setOpen(false); };
  var upload = function (e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) { props.addToast('Pictures can be up to 10 MB.', 'error'); return; }
    setBusy(true);
    api('/media/stills', { method: 'POST', file: f })
      .then(function (st) { props.onAdded(st); pick(st.id); })
      .catch(function (err) { props.addToast(err.message, 'error'); }).then(function () { setBusy(false); });
  };
  var remove = function (id) {
    api('/media/stills/' + id, { method: 'DELETE' }).then(function () { props.onRemoved(id); }).catch(function (err) { props.addToast(err.message, 'error'); });
  };
  return (
    <div style={{ position: 'relative' }}>
      <button type="button" data-testid="nbm-still-pick" aria-label={'Picture for ' + props.speaker} onClick={function () { setOpen(!open); }}
        style={Object.assign({}, btn, { minHeight: 44, padding: props.value ? 0 : '0 10px', overflow: 'hidden', fontSize: 13 })}>
        {props.value ? <StillThumb id={props.value} alt={props.speaker} /> : '🖼 Pick a still'}
      </button>
      {open && (
        <div data-testid="nbm-still-menu" style={{ marginTop: 6, background: 'var(--bg)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 12, padding: 10, display: 'flex', flexDirection: 'column', gap: 8, minWidth: 220 }}>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>A still picture on {props.speaker}\u2019s cards. Use your own photo or one you have the rights to.</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {props.stills.map(function (st) {
              return (
                <div key={st.id} style={{ position: 'relative' }}>
                  <button type="button" data-testid="nbm-still-option" aria-pressed={props.value === st.id} onClick={function () { pick(st.id); }}
                    style={{ padding: 0, border: '2px solid ' + (props.value === st.id ? 'var(--gold)' : 'transparent'), borderRadius: 12, background: 'none', cursor: 'pointer' }}>
                    <StillThumb id={st.id} size={52} />
                  </button>
                  <button type="button" aria-label="Remove picture" onClick={function () { remove(st.id); }}
                    style={{ position: 'absolute', top: -6, right: -6, width: 24, height: 24, borderRadius: 12, border: 'none', background: '#FF1A3C', color: '#fff', fontSize: 12, cursor: 'pointer' }}>✕</button>
                </div>
              );
            })}
          </div>
          <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" data-testid="nbm-still-file" onChange={upload} style={{ display: 'none' }} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" data-testid="nbm-still-upload" disabled={busy} onClick={function () { inputRef.current && inputRef.current.click(); }} style={Object.assign({}, primary, { minHeight: 40 })}>{busy ? 'Adding…' : '📷 From my phone'}</button>
            {props.value && <button type="button" data-testid="nbm-still-none" onClick={function () { pick(''); }} style={Object.assign({}, btn, { minHeight: 40 })}>No picture</button>}
          </div>
        </div>
      )}
    </div>
  );
}

// HeyGen avatar picker: the avatars on the HeyGen account in use, as
// pictures, with a search box. Tap one to give it to this speaker.
export function matchAvatars(list, q) {
  var t = String(q || '').trim().toLowerCase();
  if (!t) return list;
  return list.filter(function (a) { return String(a.name || '').toLowerCase().indexOf(t) !== -1; });
}
function AvatarPicker(props) {
  var [open, setOpen] = useState(false);
  var [q, setQ] = useState('');
  var list = props.avatars || [];
  var cur = list.filter(function (a) { return a.id === props.value; })[0];
  var shown = matchAvatars(list, q);
  return (
    <div style={{ flex: '1 1 100%' }}>
      <button type="button" data-testid="nbm-avatar-pick" aria-expanded={open} aria-label={'Avatar for ' + props.speaker + (cur ? ': ' + cur.name : '')} onClick={function () { setOpen(!open); }}
        style={Object.assign({}, btn, { display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '4px 10px', fontSize: 14, textAlign: 'left' })}>
        {cur && cur.preview ? <img src={cur.preview} alt="" width={40} height={40} referrerPolicy="no-referrer" style={{ borderRadius: 8, objectFit: 'cover' }} />
          : <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 8, background: 'rgba(var(--gold-rgb),.15)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>🧑‍💼</span>}
        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cur ? cur.name : list.length ? 'Pick an avatar' : 'No avatars found'}</span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div data-testid="nbm-avatar-menu" style={{ marginTop: 6, background: 'var(--bg)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 12, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <input data-testid="nbm-avatar-search" value={q} onChange={function (e) { setQ(e.target.value); }} placeholder={'Search ' + list.length + ' avatars'} aria-label="Search avatars" style={field} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(88px,1fr))', gap: 8, maxHeight: 320, overflowY: 'auto' }}>
            {shown.map(function (a) {
              var on = a.id === props.value;
              return (
                <button key={a.id} type="button" data-testid="nbm-avatar-option" aria-pressed={on} onClick={function () { props.onPick(a.id); setOpen(false); setQ(''); }}
                  style={{ padding: 4, borderRadius: 12, border: '2px solid ' + (on ? 'var(--gold)' : 'transparent'), background: 'var(--card)', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, color: 'var(--text)', fontFamily: FONT }}>
                  {a.preview ? <img src={a.preview} alt="" loading="lazy" referrerPolicy="no-referrer" width={76} height={76} style={{ borderRadius: 10, objectFit: 'cover', width: '100%', height: 'auto', aspectRatio: '1' }} />
                    : <span aria-hidden="true" style={{ width: '100%', aspectRatio: '1', borderRadius: 10, background: 'rgba(var(--gold-rgb),.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28 }}>🧑‍💼</span>}
                  <span style={{ fontSize: 11, lineHeight: 1.2, textAlign: 'center', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{a.name}</span>
                </button>
              );
            })}
          </div>
          {shown.length === 0 && <div style={{ fontSize: 13, color: 'var(--muted)' }}>No avatar matches “{q}”.</div>}
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>These are the avatars on the HeyGen account being used. Make your own in HeyGen and it shows up here within 10 minutes.</div>
        </div>
      )}
    </div>
  );
}

// Free voice server, step by step (open-source Kokoro voices + a free tunnel).
var SETUP_STEPS = [
  ['You need a computer', 'A Windows, Mac or Linux computer that stays on while you make audio. Your phone can\u2019t run it. Voices are made on that computer, so your script never leaves it (apart from the trip to our server).'],
  ['Install Docker Desktop (free)', 'Download it from docker.com, install it, open it and wait until it says it\u2019s running.'],
  ['Start the open-source voices', 'Open Terminal (Mac/Linux) or PowerShell (Windows) and paste this. The first start downloads a few gigabytes and takes a few minutes.', 'docker run -d --name voices --restart unless-stopped -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-cpu:latest'],
  ['Give it a public https address', 'Install cloudflared (free, from Cloudflare\u2019s website; no account needed for this), then paste this. It prints an address ending in trycloudflare.com: copy it.', 'cloudflared tunnel --url http://localhost:8880'],
  ['Fill in the form below', 'Address: the trycloudflare.com address. Model: kokoro. Voices: af_bella, am_adam, bf_emma, bm_george (more are listed in the Kokoro project). Key: leave empty. Then Save and tap Test.'],
  ['Each time you use it', 'Start Docker and the tunnel again. The quick tunnel gets a new address every time it starts, so paste the new one here. For an address that stays the same, set up a named Cloudflare tunnel (free account).'],
];
function SetupSteps() {
  var [open, setOpen] = useState(false);
  var copy = function (t) { try { navigator.clipboard.writeText(t); } catch (e) { /* none */ } };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <button type="button" data-testid="nbm-setup-toggle" aria-expanded={open} onClick={function () { setOpen(!open); }} style={Object.assign({}, btn, { alignSelf: 'flex-start', minHeight: 40 })}>
        {open ? '▾' : '▸'} How to set it up (free, about 15 minutes)
      </button>
      {open && (
        <ol data-testid="nbm-setup-steps" style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13, lineHeight: 1.5 }}>
          {SETUP_STEPS.map(function (st) {
            return (
              <li key={st[0]}>
                <strong>{st[0]}.</strong> {st[1]}
                {st[2] && (
                  <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start', marginTop: 6 }}>
                    <code style={{ flex: 1, display: 'block', fontSize: 12, background: 'var(--bg)', borderRadius: 8, padding: 8, wordBreak: 'break-all' }}>{st[2]}</code>
                    <button type="button" aria-label="Copy command" onClick={function () { copy(st[2]); }} style={Object.assign({}, btn, { minHeight: 36, padding: '0 10px', fontSize: 12 })}>Copy</button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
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
  var [testing, setTesting] = useState(false);
  var [testMsg, setTestMsg] = useState(null); // { ok, text }
  var test = function () {
    setTesting(true); setTestMsg(null);
    api('/media/voice-server/test', { method: 'POST', body: { voice: (vs.voices || [])[0] }, blob: true })
      .then(function (b) {
        var u = URL.createObjectURL(b); var au = new Audio(u);
        au.onended = function () { URL.revokeObjectURL(u); };
        au.play().catch(function () { /* autoplay blocked: the message still says it worked */ });
        setTestMsg({ ok: true, text: 'It works: you should hear a short sample.' });
      })
      .catch(function (e) { setTestMsg({ ok: false, text: e.message }); }).then(function () { setTesting(false); });
  };
  return (
    <div data-testid="nbm-voice-server" style={{ background: 'var(--card)', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 13, lineHeight: 1.5 }}>
        <strong>Free and open source.</strong> Run an open-source voice engine (for example Kokoro or Piper) with a server that speaks the common
        <code> /v1/audio/speech</code> format, on your own computer or server, at a public <strong>https</strong> address. Your script goes only there.
      </div>
      <SetupSteps />
      <input data-testid="nbm-vs-url" value={url} onChange={function (e) { setUrl(e.target.value); }} placeholder="https://voices.example.com" aria-label="Voice server address" style={field} />
      <input value={model} onChange={function (e) { setModel(e.target.value); }} placeholder="Model name (optional), e.g. kokoro" aria-label="Model name" style={field} />
      <input data-testid="nbm-vs-voices" value={voices} onChange={function (e) { setVoices(e.target.value); }} placeholder="Voice names, comma separated, e.g. af_bella, am_adam" aria-label="Voice names" style={field} />
      <input type="password" autoComplete="off" value={key} onChange={function (e) { setKey(e.target.value); }} placeholder={vs.hasKey ? 'Key saved (type to replace)' : 'Key (optional, if your server asks for one)'} aria-label="Voice server key" style={field} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" data-testid="nbm-vs-save" onClick={save} disabled={busy || !url.trim()} style={primary}>{busy ? 'Saving…' : 'Save voice server'}</button>
        {vs.url && <button type="button" data-testid="nbm-vs-test" onClick={test} disabled={testing} style={btn}>{testing ? 'Testing…' : '▶ Test'}</button>}
        {vs.url && <button type="button" onClick={function () { api('/media/voice-server', { method: 'DELETE' }).then(props.onSaved); }} style={btn}>Remove</button>}
      </div>
      {testMsg && <div role={testMsg.ok ? 'status' : 'alert'} data-testid="nbm-vs-test-msg" style={{ fontSize: 13, color: testMsg.ok ? '#0f7a4a' : '#FF1A3C' }}>{testMsg.ok ? '✅ ' : ''}{testMsg.text}</div>}
    </div>
  );
}

export default function NotebookMediaSheet(props) {
  var o = props.output;
  var toast = props.addToast || function () {};
  var lines = speakerLines(o.kind, o.output);
  var siblings = props.siblings || [];
  var [all, setAll] = useState(false); // make it for every panel / podcast in this notebook
  var scripts = all ? [o].concat(siblings) : [o];
  var speakers = [];
  scripts.forEach(function (x) { speakerLines(x.kind, x.output).forEach(function (l) { if (speakers.indexOf(l.speaker) === -1) speakers.push(l.speaker); }); });
  var grp = o.kind === 'podcast' ? 'podcast' : 'panel';
  var [saved, setSaved] = useState(null);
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
  var [stills, setStills] = useState([]);
  var stopRef = useRef(false);

  var loadEngines = function () { return api('/media/engines').then(setEng).catch(function (e) { toast(e.message, 'error'); }); };
  var loadJobs = function () { return api('/notebook-outputs/' + o.id + '/media').then(function (j) { setJobs(j.jobs || []); }).catch(function () {}); };
  useEffect(function () {
    loadEngines(); loadJobs();
    api('/media/stills').then(function (j) { setStills(j.stills || []); }).catch(function () {});
    // Your saved cast: the same choices as last time.
    api('/media/cast/' + grp).then(function (j) {
      var c = j.cast; if (!c) return;
      setSaved(c); setWhat(c.what); setVideo(c.video); setVoice(c.voice || ''); setCast(c.cast || {});
    }).catch(function () {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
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
  }, [voice, cat, eng, deviceVoices.length, all]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(function () {
    var av = (cat.heygen || {}).avatars || [];
    if (!av.length) return;
    setCast(function (c) {
      var n = Object.assign({}, c);
      speakers.forEach(function (s, i) { n[s] = Object.assign({}, n[s] || {}); if (!n[s].avatar) n[s].avatar = av[i % av.length].id; });
      return n;
    });
  }, [cat.heygen, all]); // eslint-disable-line react-hooks/exhaustive-deps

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
    var body = { what: what, video: what === 'video' ? video : undefined, voice: voice, cast: cast };
    var req = all && props.notebookId
      ? api('/notebooks/' + props.notebookId + '/media-all', { method: 'POST', body: Object.assign({ kind: o.kind }, body) }).then(function (r) {
        var mine = r.jobs.filter(function (j) { return j.outputId === o.id; });
        setJobs(function (x) { return mine.concat(x); });
        toast('Making ' + r.jobs.length + ' of ' + r.total + (r.skipped ? '. The other ' + r.skipped + ' didn\u2019t fit today\u2019s limit: make them tomorrow.' : '. Each appears under its own script.'), r.skipped ? 'info' : 'success');
      })
      : api('/notebook-outputs/' + o.id + '/media', { method: 'POST', body: body }).then(function (j) {
        setJobs(function (x) { return [j].concat(x); });
        toast(what === 'video' ? 'Making the video. It\u2019ll appear below.' : 'Making the audio. It\u2019ll appear below.', 'success');
      });
    req.catch(function (e) { toast(e.message, 'error'); }).then(function () { setBusy(false); });
  };
  var saveCast = function () {
    api('/media/cast/' + grp, { method: 'PUT', body: { what: what, video: video, voice: voice, cast: cast } })
      .then(function (j) { setSaved(j.cast); toast('Cast saved. It\u2019s used next time for every ' + (grp === 'panel' ? 'panel' : 'podcast') + ', on any device.', 'success'); })
      .catch(function (e) { toast(e.message, 'error'); });
  };
  var forgetCast = function () { api('/media/cast/' + grp, { method: 'DELETE' }).then(function () { setSaved(null); toast('Saved cast removed', 'success'); }).catch(function (e) { toast(e.message, 'error'); }); };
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
              return (
                <div key={s} data-testid="nbm-cast-row" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <strong style={{ width: 48, fontSize: 14 }}>{s}</strong>
                  {voice !== 'none' && (
                    <select data-testid="nbm-cast-voice" value={c.voice || ''} onChange={function (e) { setPart(s, 'voice', e.target.value); }} aria-label={s + ' voice'} style={Object.assign({}, field, { flex: '1 1 150px', width: 'auto' })}>
                      {voiceList().length === 0 && <option value="">No voices found</option>}
                      {voiceList().map(function (v) { return <option key={v.id} value={v.id}>{v.name}</option>; })}
                    </select>
                  )}
                  {what === 'video' && video === 'cards' && (
                    <StillPicker speaker={s} value={c.still || ''} stills={stills} addToast={toast} onPick={function (id) { setPart(s, 'still', id); }}
                      onAdded={function (st) { setStills(function (x) { return [st].concat(x); }); }}
                      onRemoved={function (id) { setStills(function (x) { return x.filter(function (y) { return y.id !== id; }); }); setCast(function (cc) { var n = Object.assign({}, cc); Object.keys(n).forEach(function (k) { if (n[k] && n[k].still === id) n[k] = Object.assign({}, n[k], { still: '' }); }); return n; }); }} />
                  )}
                  {what === 'video' && video === 'heygen' && (
                    <AvatarPicker speaker={s} value={c.avatar || ''} avatars={avatars} onPick={function (id) { setPart(s, 'avatar', id); }} />
                  )}
                </div>
              );
            })}
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <button type="button" data-testid="nbm-cast-save" onClick={saveCast} style={Object.assign({}, btn, { minHeight: 40 })}>💾 Save this cast</button>
              {saved && <span data-testid="nbm-cast-saved" style={{ fontSize: 12, color: 'var(--muted)' }}>Saved cast in use · <button type="button" onClick={forgetCast} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--gold-ink)', fontSize: 12, cursor: 'pointer', textDecoration: 'underline' }}>forget it</button></span>}
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>Saving keeps these voices{what === 'video' ? (video === 'heygen' ? ', avatars' : ', pictures') : ''} and choices for every {grp === 'panel' ? 'panel discussion' : 'podcast overview'}, on any device.</div>
          </div>
        )}

        {siblings.length > 0 && voice !== 'browser' && props.notebookId && (
          <label data-testid="nbm-all" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14, cursor: 'pointer', background: 'var(--card)', borderRadius: 12, padding: 12 }}>
            <input type="checkbox" data-testid="nbm-all-toggle" checked={all} onChange={function (e) { setAll(e.target.checked); }} style={{ width: 22, height: 22, flexShrink: 0 }} />
            <span>
              <strong>Make it for all {siblings.length + 1} {grp === 'panel' ? 'panel discussions' : 'podcast overviews'} in this notebook</strong>
              <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)', lineHeight: 1.4, marginTop: 2 }}>Same cast for each. One file per script, made one after another. Each counts toward the 8 a day{(voice === 'elevenlabs' || voice === 'heygen' || (what === 'video' && video === 'heygen')) ? ' and is billed to the key in use' : ''}.</span>
            </span>
          </label>
        )}

        {voice === 'browser' ? (
          <button type="button" data-testid="nbm-play-device" onClick={speaking ? stopDevice : playOnDevice} disabled={!lines.length} style={primary}>{speaking ? '■ Stop' : '▶ Play now on this device'}</button>
        ) : (
          <button type="button" data-testid="nbm-make" onClick={make} disabled={!canMake} style={Object.assign({}, primary, { opacity: canMake ? 1 : 0.5 })}>
            {busy ? 'Starting…' : working ? 'One is being made…' : (what === 'video' ? '🎬 Make the video' : '🎧 Make the audio') + (all ? 's (' + (siblings.length + 1) + ')' : '')}</button>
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
                  {j.ready && <FilePlayer id={j.id} video={j.what === 'video'} label={o.label} onError={function (m) { toast(m, 'error'); }} />}
                  {j.ready && <div style={{ fontSize: 12, color: 'var(--muted)' }}>To {j.what === 'video' ? 'show it to' : 'play it for'} your viewers: in your live room, More → 🎬 Play a notebook video or audio.</div>}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
