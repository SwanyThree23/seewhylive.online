import React, { useState, useEffect } from 'react';

// 🌙 Video maker: topic → 10 specific titles → an editable script with one
// shot per sentence → a 7-day launch plan. Server: lib/videoPlan.js.
// Faceless formats; never film/TV clips; says when YouTube's AI label is needed.

function auth(extra) {
  var tok = localStorage.getItem('sw_token') || '';
  return Object.assign(tok ? { Authorization: 'Bearer ' + tok } : {}, extra || {});
}
function api(path, method, body) {
  return fetch('/api/remix' + path, { method: method || 'GET', headers: auth(body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined })
    .then(function(r) { return r.json().catch(function() { return {}; }).then(function(d) { if (!r.ok) { var e = new Error(d.error || 'Something went wrong. Try again.'); e.upgrade = d.upgrade; throw e; } return d; }); });
}

var FORMATS = [
  { id: '', label: 'Any' },
  { id: 'answer', label: '✋ Answer a question', hint: 'Film your hands and the object. No face needed.' },
  { id: 'story', label: '👤 A story about a person', hint: 'Your own photos, ones you have rights to, or AI pictures. Never film or TV clips.' },
  { id: 'unseen', label: '🔭 Show what you can’t film', hint: 'Deep space, history, inside things: shown with AI pictures.' },
];
var SHOT_LABEL = { film: '🎥 You film', photo: '🖼 Photo', ai: '✨ AI picture', text: '🔤 Text' };
var DAYS = [
  ['Pick your title', 'Choose one of your 10 titles. Search it on YouTube to see what is already there and find your own angle.'],
  ['Finish the script', 'Read it out loud. Cut anything that doesn’t move the story. Double-check every fact.'],
  ['Record the voice', 'Your own voice, an AI voice, or just text and music.'],
  ['Gather the visuals', 'Film your shots, collect photos you have the rights to, make AI pictures.'],
  ['Edit', 'Put it together in any editor. Keep the first 5 seconds tight.'],
  ['Thumbnail', 'One clear idea, big and readable on a phone.'],
  ['Upload', 'Paste the description, answer the AI-content question, and post.'],
];

var ui = {
  h: { fontWeight: 800, fontSize: 20, color: 'var(--text)', margin: '0 0 4px' },
  note: { fontSize: 13, color: 'var(--muted)', lineHeight: 1.55, margin: '0 0 10px' },
  card: { background: 'var(--card)', border: '1px solid var(--dim)', borderRadius: 14, padding: 14, marginBottom: 12 },
  input: { width: '100%', boxSizing: 'border-box', background: 'var(--bg)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px', color: 'var(--text)', fontSize: 14, fontFamily: 'inherit' },
  btn: { minHeight: 46, borderRadius: 12, border: 'none', background: 'var(--gold)', color: 'var(--on-gold)', fontWeight: 800, fontSize: 15, cursor: 'pointer', padding: '0 18px' },
  ghost: { minHeight: 36, borderRadius: 10, border: '1px solid var(--dim)', background: 'transparent', color: 'var(--text)', fontSize: 13, padding: '0 12px', cursor: 'pointer' },
  pill: function(on) { return { minHeight: 36, borderRadius: 999, border: '1px solid ' + (on ? 'var(--gold)' : 'var(--dim)'), background: on ? 'rgba(var(--gold-rgb),.15)' : 'transparent', color: on ? 'var(--gold-ink)' : 'var(--text)', fontSize: 13, padding: '0 12px', cursor: 'pointer', fontWeight: on ? 700 : 500 }; },
  label: { fontSize: 12, fontWeight: 700, color: 'var(--muted)', margin: '12px 0 6px' },
};

var STEP = { voice: 'Recording the voice', pictures: 'Making AI pictures', render: 'Putting it together', done: 'Done' };

// Step 2: make the MP4 in the background (server: lib/videoRender.js).
function MakeVideo(props) {
  var planId = props.planId;
  var [st, setSt] = useState(null);
  var [jobs, setJobs] = useState([]);
  var [songs, setSongs] = useState([]);
  var [voice, setVoice] = useState('nova');
  var [pictures, setPictures] = useState(true);
  var [songId, setSongId] = useState('');
  var [shape, setShape] = useState('vertical');
  var [busy, setBusy] = useState(false);
  var [urls, setUrls] = useState({});
  var load = function() {
    return api('/video/render?plan=' + encodeURIComponent(planId)).then(function(d) { setSt(d); setJobs(d.renders || []); if (!d.voice) setVoice('none'); return d; }, function() {});
  };
  useEffect(function() {
    load();
    api('/studio/songs').then(function(d) { setSongs(d.songs || []); }, function() {});
  }, [planId]);
  var active = jobs.some(function(j) { return j.status === 'queued' || j.status === 'running'; });
  useEffect(function() {
    if (!active) return;
    var t = setInterval(load, 3000);
    return function() { clearInterval(t); };
  }, [active, planId]);
  useEffect(function() { return function() { Object.keys(urls).forEach(function(k) { URL.revokeObjectURL(urls[k]); }); }; }, []);
  var start = function() {
    if (props.dirty) { props.toast && props.toast('Save your script changes first', 'error'); return; }
    setBusy(true);
    api('/video/plans/' + encodeURIComponent(planId) + '/render', 'POST', { voice: voice, pictures: pictures, songId: songId || null, shape: shape })
      .then(function() { setBusy(false); load(); props.toast && props.toast('Started. You can close this page: it keeps going.', 'success'); }, function(e) { setBusy(false); props.toast && props.toast(e.upgrade ? 'The video maker comes with the Creator plan and up.' : e.message, 'error'); });
  };
  var act = function(j, what) {
    var req = what === 'delete' ? api('/video/render/' + encodeURIComponent(j.id), 'DELETE') : api('/video/render/' + encodeURIComponent(j.id) + '/' + what, 'POST');
    req.then(load, function(e) { props.toast && props.toast(e.message, 'error'); });
  };
  var watch = function(j) {
    fetch('/api/remix/video/render/' + encodeURIComponent(j.id) + '/video', { headers: auth() }).then(function(r) { if (!r.ok) throw new Error(); return r.blob(); })
      .then(function(b) { setUrls(function(u) { var n = Object.assign({}, u); n[j.id] = URL.createObjectURL(b); return n; }); }, function() { props.toast && props.toast('Couldn’t load the video. Try again.', 'error'); });
  };
  return (
    <div style={ui.card} data-testid="vm-make">
      <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)' }}>🌙 Make the video</div>
      <p style={Object.assign({}, ui.note, { margin: '4px 0 8px' })}>Makes a rough cut in the background: the voice, AI pictures for ✨ shots, and captions. Shots you film or bring show as labelled cards to swap in your editor. You can close this page, pause any time, change the script and resume.</p>
      {st && (
        <div>
          <div style={ui.label}>Voice</div>
          <select data-testid="vm-voice" value={voice} onChange={function(e) { setVoice(e.target.value); }} style={Object.assign({}, ui.input, { width: 'auto' })}>
            <option value="none">No voice (text and music)</option>
            {st.voice && (st.voices || []).map(function(v) { return <option key={v} value={v}>AI voice: {v}</option>; })}
          </select>
          {!st.voice && <div style={Object.assign({}, ui.note, { margin: '6px 0 0' })}>AI voices aren’t switched on for this server yet.</div>}
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '10px 0 0', fontSize: 14, color: st.pictures ? 'var(--text)' : 'var(--muted)' }}>
            <input type="checkbox" data-testid="vm-pictures" disabled={!st.pictures} checked={st.pictures && pictures} onChange={function(e) { setPictures(e.target.checked); }} style={{ width: 20, height: 20 }} />
            Make AI pictures for ✨ shots (up to {st.maxPictures})
          </label>
          {!st.pictures && <div style={Object.assign({}, ui.note, { margin: '4px 0 0 28px' })}>{st.picturesNote} ✨ shots will show as described cards.</div>}
          <div style={ui.label}>Music</div>
          <select data-testid="vm-song" value={songId} onChange={function(e) { setSongId(e.target.value); }} style={Object.assign({}, ui.input, { width: 'auto' })}>
            <option value="">No music</option>
            {songs.map(function(x) { return <option key={x.id} value={x.id}>🎵 {x.title}</option>; })}
          </select>
          {songs.length === 0 && <div style={Object.assign({}, ui.note, { margin: '6px 0 0' })}>Make a song in Music Studio to put your own music under it.</div>}
          <div style={ui.label}>Shape</div>
          <div style={{ display: 'flex', gap: 6 }}>
            {[['vertical', '📱 Vertical (Shorts, Reels)'], ['wide', '🖥 Wide (YouTube)']].map(function(x) { return <button key={x[0]} type="button" style={ui.pill(shape === x[0])} onClick={function() { setShape(x[0]); }}>{x[1]}</button>; })}
          </div>
          <div style={{ height: 12 }} />
          <button type="button" data-testid="vm-start" style={Object.assign({}, ui.btn, { width: '100%' }, busy ? { opacity: .6 } : {})} disabled={busy} onClick={start}>🌙 Make it</button>
          <div style={Object.assign({}, ui.note, { margin: '6px 0 0', textAlign: 'center' })}>{st.left} of {st.perDay} videos left today.</div>
        </div>
      )}
      {jobs.map(function(j) {
        var pct = j.total ? Math.round(j.done / j.total * 100) : 0;
        return (
          <div key={j.id} data-testid="vm-job" style={{ borderTop: '1px solid var(--dim)', marginTop: 12, paddingTop: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div data-testid="vm-job-status" style={{ flex: 1, fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>
                {j.status === 'done' ? '✓ Ready' : j.status === 'failed' ? '⚠ Stopped' : j.status === 'paused' ? '⏸ Paused' : j.status === 'queued' ? '⏳ Waiting its turn' : (STEP[j.step] || 'Working') + '… ' + j.done + ' of ' + j.total}
              </div>
              {(j.status === 'running' || j.status === 'queued') && <button type="button" data-testid="vm-pause" style={ui.ghost} onClick={function() { act(j, 'pause'); }}>Pause</button>}
              {(j.status === 'paused' || j.status === 'failed') && <button type="button" data-testid="vm-resume" style={ui.ghost} onClick={function() { act(j, 'resume'); }}>Resume</button>}
              <button type="button" aria-label="Delete this video" style={ui.ghost} onClick={function() { if (window.confirm('Delete this video?')) act(j, 'delete'); }}>🗑</button>
            </div>
            {j.status === 'running' && <div style={{ height: 6, borderRadius: 3, background: 'var(--dim)', marginTop: 8, overflow: 'hidden' }}><div style={{ width: pct + '%', height: '100%', background: 'var(--gold)', transition: 'width .4s' }} /></div>}
            {(j.error || j.note) && <div style={Object.assign({}, ui.note, { margin: '6px 0 0' })}>{j.error || j.note}</div>}
            {j.status === 'paused' && <div style={Object.assign({}, ui.note, { margin: '6px 0 0' })}>Change the script above if you like, save, then Resume: unchanged lines are kept.</div>}
            {j.hasVideo && (urls[j.id] ? (
              <div style={{ marginTop: 8 }}>
                <video data-testid="vm-video" src={urls[j.id]} controls playsInline style={{ width: '100%', maxHeight: 520, borderRadius: 10, background: '#000' }} />
                <a href={urls[j.id]} download="video.mp4" style={Object.assign({}, ui.ghost, { display: 'inline-flex', alignItems: 'center', marginTop: 6, textDecoration: 'none' })}>⬇ Download</a>
              </div>
            ) : <button type="button" data-testid="vm-watch" style={Object.assign({}, ui.ghost, { marginTop: 8 })} onClick={function() { watch(j); }}>▶ Watch</button>)}
          </div>
        );
      })}
    </div>
  );
}

function LaunchPlan(props) {
  var key = 'sw_video_days_' + props.planId;
  var [done, setDone] = useState(function() { try { return JSON.parse(localStorage.getItem(key) || '{}'); } catch (e) { return {}; } });
  var flip = function(i) { var n = Object.assign({}, done); n[i] = !n[i]; setDone(n); try { localStorage.setItem(key, JSON.stringify(n)); } catch (e) {} };
  var count = DAYS.filter(function(_, i) { return done[i]; }).length;
  return (
    <div style={ui.card} data-testid="vm-launch">
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)', flex: 1 }}>🗓 Your 7-day launch</div>
        <div data-testid="vm-launch-count" style={{ fontSize: 13, color: 'var(--muted)' }}>{count} of 7 done</div>
      </div>
      <ol style={{ margin: '10px 0 0', padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {DAYS.map(function(d, i) {
          return (
            <li key={i}>
              <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                <input type="checkbox" data-testid={'vm-day-' + (i + 1)} checked={!!done[i]} onChange={function() { flip(i); }} style={{ width: 20, height: 20, flex: '0 0 20px', marginTop: 2 }} />
                <span style={{ fontSize: 14, color: 'var(--text)', lineHeight: 1.45, textDecoration: done[i] ? 'line-through' : 'none', opacity: done[i] ? .6 : 1 }}><b>Day {i + 1}: {d[0]}.</b> <span style={{ color: 'var(--muted)' }}>{d[1]}</span></span>
              </label>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function ScriptEditor(props) {
  var p = props.plan;
  var [lines, setLines] = useState(p.lines);
  var [desc, setDesc] = useState(p.description || '');
  var [dirty, setDirty] = useState(false);
  var [saving, setSaving] = useState(false);
  useEffect(function() { setLines(p.lines); setDesc(p.description || ''); setDirty(false); }, [p.id]);
  var change = function(i, k, v) { setLines(function(ls) { return ls.map(function(l, j) { if (j !== i) return l; var o = Object.assign({}, l); o[k] = v; if (k === 'shot' && v !== 'ai') o.realistic = false; return o; }); }); setDirty(true); };
  var removeLine = function(i) { setLines(function(ls) { return ls.filter(function(_, j) { return j !== i; }); }); setDirty(true); };
  var save = function() {
    setSaving(true);
    api('/video/plans/' + encodeURIComponent(p.id), 'PUT', { lines: lines, description: desc }).then(function(np) { setSaving(false); setDirty(false); props.onSaved(np); props.toast && props.toast('Script saved', 'success'); },
      function(e) { setSaving(false); props.toast && props.toast(e.message, 'error'); });
  };
  var words = lines.reduce(function(n, l) { return n + l.text.split(/\s+/).filter(Boolean).length; }, 0);
  var copy = function(text, what) { if (navigator.clipboard) navigator.clipboard.writeText(text).then(function() { props.toast && props.toast(what + ' copied', 'success'); }); };
  var d = p.disclosure || {};
  return (
    <div>
      <div style={ui.card}>
        <div style={{ fontWeight: 800, fontSize: 17, color: 'var(--text)' }}>{p.title}</div>
        <div style={{ fontSize: 13, color: 'var(--muted)', margin: '4px 0 0' }}>{lines.length} shots · about {Math.max(1, Math.round(words / 140))} min · {words} words
          {' · '}<a href={'https://www.youtube.com/results?search_query=' + encodeURIComponent(p.title)} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--gold-ink)' }}>See what’s on YouTube</a></div>
      </div>
      <div data-testid="vm-disclosure" style={Object.assign({}, ui.card, { borderColor: d.needed ? 'var(--gold)' : 'var(--dim)' })}>
        <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--text)' }}>{d.needed ? '🏷 Label it as AI when you upload' : '✓ No AI label needed'}</div>
        <p style={Object.assign({}, ui.note, { margin: '4px 0 0' })}>{d.why}</p>
      </div>
      {p.check && p.check.length > 0 && (
        <div style={ui.card}>
          <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--text)' }}>🔎 Double-check before you post</div>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{p.check.map(function(c, i) { return <li key={i} style={{ fontSize: 13, color: 'var(--text)', lineHeight: 1.5 }}>{c}</li>; })}</ul>
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '4px 0 8px' }}>
        <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)', flex: 1 }}>Script: one shot per line</div>
        <button type="button" style={ui.ghost} onClick={function() { copy(lines.map(function(l) { return l.text; }).join('\n'), 'Script'); }}>Copy script</button>
      </div>
      <p style={ui.note}>Change anything you don’t like before you make the video: reword a line, switch its shot, or remove it.</p>
      <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {lines.map(function(l, i) {
          return (
            <li key={i} data-testid="vm-line" style={Object.assign({}, ui.card, { marginBottom: 0, padding: 10 })}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--muted)', minWidth: 20, paddingTop: 10 }}>{i + 1}</span>
                <textarea aria-label={'Line ' + (i + 1)} rows={2} value={l.text} maxLength={300} onChange={function(e) { change(i, 'text', e.target.value); }} style={Object.assign({}, ui.input, { flex: 1 })} />
                <button type="button" aria-label={'Remove line ' + (i + 1)} onClick={function() { removeLine(i); }} style={Object.assign({}, ui.ghost, { minWidth: 36, padding: 0 })}>✕</button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', margin: '8px 0 0 28px' }}>
                <select aria-label={'Shot for line ' + (i + 1)} value={l.shot} onChange={function(e) { change(i, 'shot', e.target.value); }} style={Object.assign({}, ui.input, { width: 'auto', padding: '6px 8px' })}>
                  {Object.keys(SHOT_LABEL).map(function(k) { return <option key={k} value={k}>{SHOT_LABEL[k]}</option>; })}
                </select>
                {l.shot === 'ai' && (
                  <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, color: 'var(--text)' }}>
                    <input type="checkbox" checked={!!l.realistic} onChange={function(e) { change(i, 'realistic', e.target.checked); }} /> Looks real
                  </label>
                )}
                <input aria-label={'What we see in line ' + (i + 1)} value={l.what} maxLength={200} placeholder="What the viewer sees" onChange={function(e) { change(i, 'what', e.target.value); }} style={Object.assign({}, ui.input, { flex: '1 1 180px', padding: '6px 10px', fontSize: 13 })} />
              </div>
            </li>
          );
        })}
      </ol>
      <div style={ui.label}>Description</div>
      <textarea rows={3} value={desc} maxLength={600} onChange={function(e) { setDesc(e.target.value); setDirty(true); }} style={ui.input} />
      <div style={{ display: 'flex', gap: 8, margin: '10px 0 14px' }}>
        <button type="button" data-testid="vm-save" style={Object.assign({}, ui.btn, { flex: 1 }, dirty ? {} : { opacity: .55 })} disabled={!dirty || saving} onClick={save}>{saving ? 'Saving…' : dirty ? 'Save changes' : 'Saved'}</button>
        <button type="button" style={ui.ghost} onClick={function() { copy(desc, 'Description'); }}>Copy description</button>
      </div>
      <MakeVideo planId={p.id} dirty={dirty} toast={props.toast} />
      <LaunchPlan planId={p.id} />
    </div>
  );
}

export default function VideoMakerTab(props) {
  var toast = props.addToast;
  var [topic, setTopic] = useState('');
  var [format, setFormat] = useState('');
  var [minutes, setMinutes] = useState(3);
  var [ideas, setIdeas] = useState([]);
  var [busy, setBusy] = useState('');
  var [plans, setPlans] = useState([]);
  var [open, setOpen] = useState(null);
  var [custom, setCustom] = useState('');

  useEffect(function() { if (localStorage.getItem('sw_token')) api('/video/plans').then(function(d) { setPlans(d.plans || []); }, function() {}); }, []);

  var fail = function(e) { setBusy(''); toast && toast(e.upgrade ? 'The video maker comes with the Creator plan and up.' : e.message, 'error'); };
  var getIdeas = function() {
    if (topic.trim().length < 3) { toast && toast('Type what your channel or video is about', 'error'); return; }
    setBusy('ideas');
    api('/video/ideas', 'POST', { topic: topic, format: format }).then(function(d) { setBusy(''); setIdeas(d.ideas || []); }, fail);
  };
  var makeScript = function(title, fmt) {
    setBusy('script:' + title);
    api('/video/plans', 'POST', { title: title, format: fmt || format || 'answer', minutes: minutes, notes: topic }).then(function(p) { setBusy(''); setPlans(function(ps) { return [p].concat(ps); }); setOpen(p); }, fail);
  };
  var del = function(id) {
    api('/video/plans/' + encodeURIComponent(id), 'DELETE').catch(function() {});
    setPlans(function(ps) { return ps.filter(function(p) { return p.id !== id; }); });
    if (open && open.id === id) setOpen(null);
  };

  if (open) {
    return (
      <div style={{ padding: 16, maxWidth: 760, margin: '0 auto' }}>
        <button type="button" data-testid="vm-back" style={Object.assign({}, ui.ghost, { marginBottom: 12 })} onClick={function() { setOpen(null); }}>← All videos</button>
        <ScriptEditor plan={open} toast={toast} onSaved={function(np) { setOpen(np); setPlans(function(ps) { return ps.map(function(p) { return p.id === np.id ? np : p; }); }); }} />
      </div>
    );
  }

  return (
    <div style={{ padding: 16, maxWidth: 760, margin: '0 auto' }}>
      <h2 style={ui.h}>🌙 Video maker</h2>
      <p style={ui.note}>Start a channel without showing your face. Type what it’s about, get 10 specific titles, then a script with one shot per sentence that you can change before you make anything.</p>
      <div style={ui.card}>
        <div style={Object.assign({}, ui.label, { marginTop: 0 })}>What’s it about?</div>
        <input data-testid="vm-topic" value={topic} maxLength={300} onChange={function(e) { setTopic(e.target.value); }} style={ui.input} placeholder="e.g. car care myths, strange world records, how everyday things work" />
        <div style={ui.label}>Format</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {FORMATS.map(function(f) { return <button key={f.id || 'any'} type="button" data-testid={'vm-format-' + (f.id || 'any')} style={ui.pill(format === f.id)} onClick={function() { setFormat(f.id); }}>{f.label}</button>; })}
        </div>
        {format && <p style={Object.assign({}, ui.note, { margin: '8px 0 0' })}>{FORMATS.filter(function(f) { return f.id === format; })[0].hint}</p>}
        <div style={ui.label}>Length</div>
        <div style={{ display: 'flex', gap: 6 }}>
          {[1, 3, 5, 8].map(function(m) { return <button key={m} type="button" style={ui.pill(minutes === m)} onClick={function() { setMinutes(m); }}>{m} min</button>; })}
        </div>
        <div style={{ height: 12 }} />
        <button type="button" data-testid="vm-ideas" style={Object.assign({}, ui.btn, { width: '100%' }, busy === 'ideas' ? { opacity: .6 } : {})} disabled={!!busy} onClick={getIdeas}>{busy === 'ideas' ? 'Finding ideas…' : '💡 Get 10 titles'}</button>
      </div>

      {ideas.length > 0 && (
        <div style={ui.card} data-testid="vm-idea-list">
          <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)', marginBottom: 6 }}>Pick a title</div>
          {ideas.map(function(x, i) {
            var b = busy === 'script:' + x.title;
            return (
              <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 0', borderTop: i ? '1px solid var(--dim)' : 'none' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{x.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>{(FORMATS.filter(function(f) { return f.id === x.format; })[0] || {}).label}{x.why ? ' · ' + x.why : ''}</div>
                </div>
                <button type="button" data-testid="vm-write" style={ui.ghost} disabled={!!busy} onClick={function() { makeScript(x.title, x.format); }}>{b ? 'Writing…' : 'Write it'}</button>
              </div>
            );
          })}
        </div>
      )}

      <div style={ui.card}>
        <div style={Object.assign({}, ui.label, { marginTop: 0 })}>Have your own title?</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input data-testid="vm-own-title" value={custom} maxLength={100} onChange={function(e) { setCustom(e.target.value); }} style={ui.input} placeholder="e.g. Your new tires might already be 3 years old" />
          <button type="button" style={ui.ghost} disabled={!!busy || custom.trim().length < 3} onClick={function() { makeScript(custom.trim(), format || 'answer'); }}>{busy === 'script:' + custom.trim() ? 'Writing…' : 'Write it'}</button>
        </div>
      </div>

      {plans.length > 0 && (
        <div>
          <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)', margin: '6px 0 8px' }}>Your videos</div>
          {plans.map(function(p) {
            return (
              <div key={p.id} data-testid="vm-plan" style={Object.assign({}, ui.card, { display: 'flex', gap: 10, alignItems: 'center' })}>
                <button type="button" onClick={function() { setOpen(p); }} style={{ flex: 1, textAlign: 'left', background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--text)' }}>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>{p.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>{(p.lines || []).length} shots{p.disclosure && p.disclosure.needed ? ' · 🏷 needs AI label' : ''}</div>
                </button>
                <button type="button" aria-label={'Delete ' + p.title} style={ui.ghost} onClick={function() { if (window.confirm('Delete this video plan?')) del(p.id); }}>🗑</button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
