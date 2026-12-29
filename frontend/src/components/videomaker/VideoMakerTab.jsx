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
// Little drawn thumbnails for each format, so the choice is visual (CSS only, no images).
function FormatThumb(props) {
  var box = { position: 'relative', height: 74, borderRadius: 10, overflow: 'hidden', marginBottom: 8 };
  if (props.id === 'answer') return (
    <div aria-hidden="true" style={Object.assign({}, box, { background: 'linear-gradient(160deg,#f6e7c8,#e9cf98)' })}>
      <div style={{ position: 'absolute', left: '38%', top: 16, width: 22, height: 40, borderRadius: 6, background: '#c0392b', boxShadow: 'inset 0 -8px 0 #922b21' }} />
      <div style={{ position: 'absolute', left: '38%', top: 10, width: 22, height: 8, borderRadius: 3, background: '#555' }} />
      <div style={{ position: 'absolute', left: '14%', bottom: -6, width: 34, height: 30, borderRadius: '50% 50% 8px 8px', background: '#d9a273' }} />
      <div style={{ position: 'absolute', right: '14%', bottom: -6, width: 34, height: 30, borderRadius: '50% 50% 8px 8px', background: '#d9a273' }} />
      <div style={{ position: 'absolute', right: 8, top: 8, background: 'rgba(0,0,0,.65)', color: '#fff', fontSize: 9, fontWeight: 800, borderRadius: 4, padding: '2px 5px' }}>WHAT DOES 3 MEAN?</div>
    </div>
  );
  if (props.id === 'story') return (
    <div aria-hidden="true" style={Object.assign({}, box, { background: 'linear-gradient(160deg,#2c3e50,#4a6380)' })}>
      <div style={{ position: 'absolute', left: 10, top: 10, width: 46, height: 56, background: '#f4ecdc', transform: 'rotate(-6deg)', boxShadow: '0 2px 6px rgba(0,0,0,.4)' }}>
        <div style={{ position: 'absolute', left: 13, top: 8, width: 20, height: 20, borderRadius: '50%', background: '#7f8c8d' }} />
        <div style={{ position: 'absolute', left: 8, top: 30, width: 30, height: 18, borderRadius: '14px 14px 0 0', background: '#7f8c8d' }} />
      </div>
      <div style={{ position: 'absolute', right: 8, top: 12, width: '44%', color: '#fff', fontSize: 10, fontWeight: 800, lineHeight: 1.2, textAlign: 'right' }}>He won in a language he didn’t speak</div>
    </div>
  );
  if (props.id === 'unseen') return (
    <div aria-hidden="true" style={Object.assign({}, box, { background: 'radial-gradient(circle at 70% 30%,#3b2a6b,#0b0b1f 70%)' })}>
      {[[12, 10], [30, 50], [80, 20], [120, 60], [150, 14], [60, 30]].map(function(p, i) { return <div key={i} style={{ position: 'absolute', left: p[0], top: p[1], width: 2, height: 2, borderRadius: 1, background: '#fff', opacity: .8 }} />; })}
      <div style={{ position: 'absolute', right: 18, bottom: -18, width: 64, height: 64, borderRadius: '50%', background: 'radial-gradient(circle at 35% 35%,#5dade2,#1b4f72)' }} />
      <div style={{ position: 'absolute', left: 30, top: 14, width: 14, height: 14, borderRadius: '50%', background: '#e67e22', boxShadow: '-14px -8px 14px 2px rgba(230,126,34,.45)' }} />
    </div>
  );
  return (
    <div aria-hidden="true" style={Object.assign({}, box, { background: 'var(--bg)', border: '1px dashed var(--dim)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 26 })}>🎲</div>
  );
}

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

// Quality (smaller files for testing many ads) and pacing (snappy cuts the
// silence around each spoken line).
function QualityPacing(props) {
  return (
    <div>
      <div style={ui.label}>Quality</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {[['1080', '1080p'], ['720', '720p'], ['480', '480p (fast test)']].map(function(x) { return <button key={x[0]} type="button" data-testid={'vm-q-' + x[0]} style={ui.pill(props.quality === x[0])} onClick={function() { props.setQuality(x[0]); }}>{x[1]}</button>; })}
      </div>
      <div style={ui.label}>Pacing</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {[['normal', 'Normal'], ['snappy', '⚡ Snappy (cut pauses)']].map(function(x) { return <button key={x[0]} type="button" data-testid={'vm-pace-' + x[0]} style={ui.pill(props.pacing === x[0])} onClick={function() { props.setPacing(x[0]); }}>{x[1]}</button>; })}
      </div>
    </div>
  );
}

function download(id, name, toast) {
  return fetch('/api/remix/video/render/' + encodeURIComponent(id) + '/video', { headers: auth() }).then(function(r) { if (!r.ok) throw new Error(); return r.blob(); })
    .then(function(b) { var u = URL.createObjectURL(b); var a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function() { URL.revokeObjectURL(u); }, 4000); },
      function() { toast && toast('Couldn’t download ' + name, 'error'); });
}
function fileName(s) { return (String(s || 'ad').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 50) || 'ad') + '.mp4'; }

var AD_STATUS = function(j) {
  if (!j) return '';
  return j.status === 'done' ? '✓ Ready' : j.status === 'failed' ? '⚠ Stopped' : j.status === 'paused' ? '⏸ Paused' : j.status === 'queued' ? '⏳ Waiting' : (STEP[j.step] || 'Working') + '… ' + j.done + '/' + j.total;
};

// 📣 Ad maker: describe your product → the problems and wanted results of
// the people it's for → several ads with different angles → make them all.
function AdMaker(props) {
  var toast = props.toast;
  var [product, setProduct] = useState('');
  var [audience, setAudience] = useState('');
  var [offer, setOffer] = useState('');
  var [count, setCount] = useState(3);
  var [seconds, setSeconds] = useState(30);
  var [style, setStyle] = useState('direct');
  var [busy, setBusy] = useState(false);
  var [sets, setSets] = useState([]);
  var [set, setSet] = useState(null);
  var [plans, setPlans] = useState([]);
  var [jobs, setJobs] = useState([]);
  var [st, setSt] = useState(null);
  var [voice, setVoice] = useState('nova');
  var [shape, setShape] = useState('vertical');
  var [quality, setQuality] = useState('720');
  var [pacing, setPacing] = useState('snappy');
  var loadJobs = function() { return api('/video/render').then(function(d) { setJobs(d.renders || []); setSt(d); if (!d.voice) setVoice('none'); }, function() {}); };
  useEffect(function() { api('/video/ads').then(function(d) { setSets(d.sets || []); }, function() {}); loadJobs(); }, []);
  var openSet = function(x) {
    api('/video/ads/' + encodeURIComponent(x.id)).then(function(full) {
      setSet(full);
      api('/video/plans').then(function(d) { setPlans((d.plans || []).filter(function(p) { return full.planIds.indexOf(p.id) >= 0; })); });
    }, function(e) { toast && toast(e.message, 'error'); });
  };
  var write = function() {
    if (product.trim().length < 10) { toast && toast('Describe what you’re advertising in a sentence or two', 'error'); return; }
    setBusy(true);
    api('/video/ads', 'POST', { product: product, audience: audience, offer: offer, count: count, seconds: seconds, style: style }).then(function(d) {
      setBusy(false); setSet(d); setPlans(d.plans); setSets(function(xs) { return [d].concat(xs); }); props.onPlans && props.onPlans(d.plans);
    }, function(e) { setBusy(false); toast && toast(e.upgrade ? 'The ad maker comes with the Creator plan and up.' : e.message, 'error'); });
  };
  var latest = function(planId) { return jobs.filter(function(j) { return j.planId === planId; })[0]; };
  var active = set && plans.some(function(p) { var j = latest(p.id); return j && (j.status === 'queued' || j.status === 'running'); });
  useEffect(function() { if (!active) return; var t = setInterval(loadJobs, 3000); return function() { clearInterval(t); }; }, [active]);
  var makeAll = function() {
    setBusy(true);
    api('/video/ads/' + encodeURIComponent(set.id) + '/render', 'POST', { voice: voice, shape: shape, quality: quality, pacing: pacing, pictures: true }).then(function(d) {
      setBusy(false); loadJobs();
      var lim = d.skipped.filter(function(x) { return x.why === 'daily limit'; }).length;
      if (!d.started.length && d.skipped.every(function(x) { return x.why === 'already made'; })) { toast && toast('All of these are already made. Edit an ad to make a new version.', 'info'); return; }
      toast && toast(d.started.length + ' ad' + (d.started.length === 1 ? '' : 's') + ' started' + (lim ? '. Daily limit reached: tap Make all again tomorrow for the other ' + lim + '.' : '. You can close this page.'), d.started.length ? 'success' : 'error');
    }, function(e) { setBusy(false); toast && toast(e.message, 'error'); });
  };
  var ready = plans.map(function(p) { return { p: p, j: latest(p.id) }; }).filter(function(x) { return x.j && x.j.status === 'done' && x.j.hasVideo; });
  var downloadAll = function() {
    // One after another, so the phone doesn't block them as pop-ups.
    ready.reduce(function(chain, x) { return chain.then(function() { return download(x.j.id, fileName(x.p.angle), toast); }).then(function() { return new Promise(function(r) { setTimeout(r, 700); }); }); }, Promise.resolve());
  };

  if (set) {
    return (
      <div data-testid="vm-adset">
        <button type="button" style={Object.assign({}, ui.ghost, { marginBottom: 12 })} onClick={function() { setSet(null); }}>← All ad sets</button>
        <div style={ui.card}>
          <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)' }}>📣 {set.product.slice(0, 80)}</div>
          {set.audience && <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2 }}>For: {set.audience}</div>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10, marginTop: 10 }}>
            {[['😣 Their problems', set.pains], ['🎯 What they want', set.outcomes]].map(function(c) {
              return (
                <div key={c[0]} data-testid="vm-research">
                  <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--muted)', marginBottom: 4 }}>{c[0]}</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>{(c[1] || []).map(function(t, i) { return <span key={i} style={{ fontSize: 12, borderRadius: 999, border: '1px solid var(--dim)', padding: '3px 9px', color: 'var(--text)' }}>{t}</span>; })}</div>
                </div>
              );
            })}
          </div>
        </div>
        {plans.map(function(p) {
          var j = latest(p.id);
          return (
            <div key={p.id} data-testid="vm-ad" style={Object.assign({}, ui.card, { display: 'flex', gap: 10, alignItems: 'center' })}>
              <button type="button" onClick={function() { props.onOpen(p); }} style={{ flex: 1, minWidth: 0, textAlign: 'left', background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--text)' }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--gold-ink)' }}>{p.angle}</div>
                <div style={{ fontSize: 14, fontWeight: 700 }}>“{p.hook || (p.lines[0] || {}).text}”</div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>{p.lines.length} shots · ~{p.seconds || 30}s{p.disclosure && p.disclosure.needed ? ' · 🏷 AI label' : ''} · tap to edit</div>
              </button>
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                {j && <div data-testid="vm-ad-status" style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>{AD_STATUS(j)}</div>}
                {j && j.status === 'done' && j.hasVideo && <button type="button" style={Object.assign({}, ui.ghost, { marginTop: 4 })} onClick={function() { download(j.id, fileName(p.angle), toast); }}>⬇</button>}
              </div>
            </div>
          );
        })}
        <div style={ui.card} data-testid="vm-make-all">
          <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)' }}>🌙 Make all {plans.length}</div>
          <p style={Object.assign({}, ui.note, { margin: '4px 0 0' })}>Same settings for every ad, so you can test them side by side. Edit any ad first if you like.
            {st ? (st.left >= plans.length ? ' Uses ' + plans.length + ' of your ' + st.left + ' videos left today.' : ' You have ' + st.left + ' video' + (st.left === 1 ? '' : 's') + ' left today: ' + (st.left ? 'the first ' + st.left + ' will be made, then tap again tomorrow for the rest.' : 'come back tomorrow.')) : ''}</p>
          <div style={ui.label}>Voice</div>
          <select value={voice} onChange={function(e) { setVoice(e.target.value); }} style={Object.assign({}, ui.input, { width: 'auto' })}>
            <option value="none">No voice (text and music)</option>
            {st && st.voice && (st.voices || []).map(function(v) { return <option key={v} value={v}>AI voice: {v}</option>; })}
          </select>
          <div style={ui.label}>Shape</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[['vertical', '📱 Vertical'], ['wide', '🖥 Wide']].map(function(x) { return <button key={x[0]} type="button" style={ui.pill(shape === x[0])} onClick={function() { setShape(x[0]); }}>{x[1]}</button>; })}
          </div>
          <QualityPacing quality={quality} setQuality={setQuality} pacing={pacing} setPacing={setPacing} />
          <div style={{ height: 12 }} />
          <button type="button" data-testid="vm-make-all-go" style={Object.assign({}, ui.btn, { width: '100%' }, busy ? { opacity: .6 } : {})} disabled={busy || !plans.length} onClick={makeAll}>🌙 Make all {plans.length}</button>
          {ready.length > 0 && <button type="button" data-testid="vm-download-all" style={Object.assign({}, ui.ghost, { width: '100%', marginTop: 8, minHeight: 44 })} onClick={downloadAll}>⬇ Download all ready ({ready.length})</button>}
        </div>
      </div>
    );
  }

  return (
    <div>
      <div style={ui.card}>
        <p style={Object.assign({}, ui.note, { marginTop: 0 })}>Describe what you’re selling or promoting. The AI works out the problems your audience has and the results they want, then writes several short ads with different angles to test. Spoken by you or a narrator: never made-up customer reviews.</p>
        <div style={Object.assign({}, ui.label, { marginTop: 0 })}>What are you advertising?</div>
        <textarea data-testid="vm-ad-product" rows={3} value={product} maxLength={600} onChange={function(e) { setProduct(e.target.value); }} style={ui.input} placeholder="e.g. My Friday night live show: beat-making with viewers, giveaways every week" />
        <div style={ui.label}>Who is it for? (optional)</div>
        <input data-testid="vm-ad-audience" value={audience} maxLength={300} onChange={function(e) { setAudience(e.target.value); }} style={ui.input} placeholder="e.g. bedroom producers starting out" />
        <div style={ui.label}>Offer or call to action (optional)</div>
        <input data-testid="vm-ad-offer" value={offer} maxLength={200} onChange={function(e) { setOffer(e.target.value); }} style={ui.input} placeholder="e.g. Join free this Friday at 8pm" />
        <div style={ui.label}>Style</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[['direct', '🎯 Straight to the point'], ['story', '📖 Story (mini-drama)']].map(function(x) { return <button key={x[0]} type="button" data-testid={'vm-ad-style-' + x[0]} style={ui.pill(style === x[0])} onClick={function() { setStyle(x[0]); }}>{x[1]}</button>; })}
        </div>
        {style === 'story' && <p style={Object.assign({}, ui.note, { margin: '6px 0 0' })}>A short made-up skit that ends on your product: someone with a hidden skill, a doubter proven wrong, a ticking clock, a big reveal. Stories hold attention longer. Original characters only, and the caption says “Dramatization”.</p>}
        <div style={ui.label}>How many ads</div>
        <div style={{ display: 'flex', gap: 6 }}>{[3, 5].map(function(n) { return <button key={n} type="button" style={ui.pill(count === n)} onClick={function() { setCount(n); }}>{n} ads</button>; })}</div>
        <div style={ui.label}>Length</div>
        <div style={{ display: 'flex', gap: 6 }}>{[15, 30, 45].map(function(n) { return <button key={n} type="button" style={ui.pill(seconds === n)} onClick={function() { setSeconds(n); }}>{n}s</button>; })}</div>
        <div style={{ height: 12 }} />
        <button type="button" data-testid="vm-ad-write" style={Object.assign({}, ui.btn, { width: '100%' }, busy ? { opacity: .6 } : {})} disabled={busy} onClick={write}>{busy ? 'Researching and writing…' : '✍️ Write ' + count + ' ads'}</button>
      </div>
      {sets.length > 0 && (
        <div>
          <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)', margin: '6px 0 8px' }}>Your ad sets</div>
          {sets.map(function(x) {
            return (
              <div key={x.id} data-testid="vm-adset-row" style={Object.assign({}, ui.card, { display: 'flex', gap: 10, alignItems: 'center' })}>
                <button type="button" onClick={function() { openSet(x); }} style={{ flex: 1, textAlign: 'left', background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--text)' }}>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>📣 {String(x.product || '').slice(0, 70)}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>{x.style === 'story' ? '📖 Story · ' : ''}{(x.planIds || []).length} ads · {x.seconds || 30}s</div>
                </button>
                <button type="button" aria-label="Delete this ad set" style={ui.ghost} onClick={function() { if (window.confirm('Delete this ad set? The ads stay in Your videos.')) { api('/video/ads/' + encodeURIComponent(x.id), 'DELETE').catch(function() {}); setSets(function(xs) { return xs.filter(function(y) { return y.id !== x.id; }); }); } }}>🗑</button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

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
  var [quality, setQuality] = useState('1080');
  var [pacing, setPacing] = useState('normal');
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
    api('/video/plans/' + encodeURIComponent(planId) + '/render', 'POST', { voice: voice, pictures: pictures, songId: songId || null, shape: shape, quality: quality, pacing: pacing })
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
      <p style={Object.assign({}, ui.note, { margin: '4px 0 8px' })}>Makes a rough cut in the background: the voice, AI pictures for ✨ shots, and captions. Shots you film or bring show as labelled cards unless you swap in your own footage above. You can close this page, pause any time, change the script and resume.</p>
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
          <QualityPacing quality={quality} setQuality={setQuality} pacing={pacing} setPacing={setPacing} />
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

// A strip of every shot in order. Tap one to swap in your own photo or clip;
// the video uses it instead of the card or AI picture. Server: lib/videoRender.js media.
function ShotStrip(props) {
  var lines = props.lines;
  var [thumbs, setThumbs] = useState({});
  var [busy, setBusy] = useState(-1);
  var input = React.useRef(null), target = React.useRef(-1);
  useEffect(function() {
    lines.forEach(function(l) {
      if (!l.media || thumbs[l.media]) return;
      fetch('/api/remix/video/media/' + encodeURIComponent(l.media) + '?thumb=1', { headers: auth() }).then(function(r) { if (!r.ok) throw new Error(); return r.blob(); })
        .then(function(b) { setThumbs(function(t) { var n = Object.assign({}, t); n[l.media] = URL.createObjectURL(b); return n; }); }, function() {});
    });
  }, [lines]);
  useEffect(function() { return function() { Object.keys(thumbs).forEach(function(k) { URL.revokeObjectURL(thumbs[k]); }); }; }, []);
  var pick = function(i) { target.current = i; if (input.current) { input.current.value = ''; input.current.click(); } };
  var upload = function(file) {
    var i = target.current; if (!file || i < 0) return;
    setBusy(i);
    fetch('/api/remix/video/plans/' + encodeURIComponent(props.planId) + '/media', { method: 'POST', headers: auth({ 'Content-Type': file.type || 'application/octet-stream' }), body: file })
      .then(function(r) { return r.json().catch(function() { return {}; }).then(function(d) { if (!r.ok) throw new Error(d.error || 'Upload failed. Try again.'); return d; }); })
      .then(function(m) { setBusy(-1); props.onSwap(i, m.id); }, function(e) { setBusy(-1); props.toast && props.toast(e.message, 'error'); });
  };
  var unswap = function(i) {
    var mid = lines[i].media;
    props.onSwap(i, null);
    if (mid && !lines.some(function(l, j) { return j !== i && l.media === mid; })) api('/video/media/' + encodeURIComponent(mid), 'DELETE').catch(function() {});
  };
  var swapped = lines.filter(function(l) { return l.media; }).length;
  return (
    <div style={ui.card} data-testid="vm-strip">
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--text)', flex: 1 }}>🎞 Shots</div>
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>{swapped} of {lines.length} with your own footage</div>
      </div>
      <p style={Object.assign({}, ui.note, { margin: '4px 0 8px' })}>Tap a shot to swap in your own photo or clip (clips up to 48 MB). The video uses it instead of the card or AI picture.</p>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm" style={{ display: 'none' }} data-testid="vm-strip-file" onChange={function(e) { upload(e.target.files && e.target.files[0]); }} />
      <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 6, scrollSnapType: 'x mandatory' }}>
        {lines.map(function(l, i) {
          var t = l.media && thumbs[l.media];
          return (
            <div key={i} data-testid="vm-shot" style={{ flex: '0 0 104px', scrollSnapAlign: 'start' }}>
              <button type="button" aria-label={(l.media ? 'Change your footage for shot ' : 'Swap in your own photo or clip for shot ') + (i + 1)} disabled={busy >= 0} onClick={function() { pick(i); }}
                style={{ position: 'relative', width: 104, height: 104, borderRadius: 10, overflow: 'hidden', cursor: 'pointer', padding: 0, border: '2px solid ' + (l.media ? 'var(--gold)' : 'var(--dim)'),
                  background: t ? 'center/cover no-repeat url(' + t + ')' : l.shot === 'ai' ? 'linear-gradient(160deg,#2a2550,#15151f)' : '#15151f', color: '#fff' }}>
                <span style={{ position: 'absolute', left: 5, top: 4, fontSize: 11, fontWeight: 800, background: 'rgba(0,0,0,.6)', borderRadius: 4, padding: '1px 5px' }}>{i + 1}</span>
                {!t && <span style={{ position: 'absolute', left: 6, right: 6, top: 26, fontSize: 10, lineHeight: 1.25, textAlign: 'center', color: '#F3D27A' }}>{SHOT_LABEL[l.shot]}<br /><span style={{ color: '#ddd' }}>{(l.what || l.text).slice(0, 40)}</span></span>}
                <span style={{ position: 'absolute', left: 0, right: 0, bottom: 0, fontSize: 10, fontWeight: 700, background: 'rgba(0,0,0,.65)', padding: '3px 0' }}>{busy === i ? 'Uploading…' : l.media ? '✓ Yours · change' : '⇄ Swap'}</span>
              </button>
              {l.media && <button type="button" data-testid="vm-unswap" aria-label={'Remove your footage from shot ' + (i + 1)} onClick={function() { unswap(i); }} style={Object.assign({}, ui.ghost, { width: '100%', minHeight: 28, marginTop: 4, fontSize: 11, padding: 0 })}>Remove</button>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Before you post: everything YouTube will ask, in order, with copy buttons.
// 🖼 Still ad: a picture for feeds and stories, made from this script (hook on
// top, your own photo if a shot has one, call to action at the bottom).
function StillAd(props) {
  var [shape, setShape] = useState('square');
  var [url, setUrl] = useState('');
  var [busy, setBusy] = useState(false);
  var make = function(sh) {
    setBusy(true);
    fetch('/api/remix/video/plans/' + encodeURIComponent(props.planId) + '/poster?shape=' + sh, { headers: auth() })
      .then(function(r) { if (!r.ok) return r.json().then(function(d) { throw new Error(d.error || 'Couldn’t make the picture'); }); return r.blob(); })
      .then(function(b) { setUrl(function(old) { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(b); }); setBusy(false); },
        function(e) { setBusy(false); props.toast && props.toast(e.message, 'error'); });
  };
  useEffect(function() { return function() { if (url) URL.revokeObjectURL(url); }; }, [url]);
  var save = function() {
    var a = document.createElement('a'); a.href = url; a.download = fileName(props.name).replace(/\.mp4$/, '-' + shape + '.png');
    document.body.appendChild(a); a.click(); a.remove();
  };
  return (
    <div style={ui.card} data-testid="vm-still">
      <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)' }}>🖼 Still ad</div>
      <p style={Object.assign({}, ui.note, { margin: '4px 0 8px' })}>A picture for feeds and stories: your hook on top, your call to action at the bottom, over your own photo or clip if a shot has one. {props.dirty ? 'Save your changes first.' : ''}</p>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {[['square', '⬛ Square (feed)'], ['portrait', '▯ Portrait 4:5'], ['story', '📱 Story 9:16']].map(function(x) {
          return <button key={x[0]} type="button" data-testid={'vm-still-' + x[0]} style={ui.pill(shape === x[0])} onClick={function() { setShape(x[0]); if (url) make(x[0]); }}>{x[1]}</button>;
        })}
      </div>
      <div style={{ height: 10 }} />
      <button type="button" data-testid="vm-still-make" style={Object.assign({}, ui.btn, { width: '100%' }, busy || props.dirty ? { opacity: .6 } : {})} disabled={busy || props.dirty} onClick={function() { make(shape); }}>{busy ? 'Making…' : url ? '↻ Make again' : '🖼 Make the picture'}</button>
      {url && (
        <div style={{ marginTop: 10, textAlign: 'center' }}>
          <img data-testid="vm-still-img" src={url} alt="Your still ad" style={{ maxWidth: '100%', maxHeight: 420, borderRadius: 10, border: '1px solid var(--dim)' }} />
          <button type="button" data-testid="vm-still-save" style={Object.assign({}, ui.ghost, { width: '100%', marginTop: 8, minHeight: 44 })} onClick={save}>⬇ Download picture</button>
        </div>
      )}
    </div>
  );
}

// 🎠 Carousel: several pictures for one swipeable post (made on the server).
function Carousel(props) {
  var [shape, setShape] = useState('portrait');
  var [slides, setSlides] = useState([]);   // [{ url, blob }]
  var [caption, setCaption] = useState('');
  var [busy, setBusy] = useState(false);
  var [ix, setIx] = useState(0);
  var base = '/api/remix/video/plans/' + encodeURIComponent(props.planId) + '/carousel';
  var clear = function() { setSlides(function(old) { old.forEach(function(x) { URL.revokeObjectURL(x.url); }); return []; }); };
  useEffect(function() { return clear; }, []);
  var make = function() {
    setBusy(true);
    fetch(base, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth()), body: JSON.stringify({ shape: shape }) })
      .then(function(r) { return r.json().then(function(d) { if (!r.ok) throw new Error(d.error || 'Couldn’t make the slides'); return d; }); })
      .then(function(d) {
        setCaption(d.caption || '');
        var all = []; for (var i = 1; i <= d.count; i++) all.push(i);
        return Promise.all(all.map(function(n) { return fetch(base + '/' + n, { headers: auth() }).then(function(r) { if (!r.ok) throw new Error('Couldn’t load slide ' + n); return r.blob(); }); }));
      })
      .then(function(blobs) { clear(); setSlides(blobs.map(function(b) { return { blob: b, url: URL.createObjectURL(b) }; })); setIx(0); setBusy(false); },
        function(e) { setBusy(false); props.toast && props.toast(e.message, 'error'); });
  };
  var stem = fileName(props.name).replace(/\.mp4$/, '');
  var saveAll = function() {
    slides.forEach(function(sl, i) { setTimeout(function() { var a = document.createElement('a'); a.href = sl.url; a.download = stem + '-' + (i + 1) + '.png'; document.body.appendChild(a); a.click(); a.remove(); }, i * 300); });
  };
  var files = slides.map(function(sl, i) { return typeof File === 'function' ? new File([sl.blob], stem + '-' + (i + 1) + '.png', { type: 'image/png' }) : null; }).filter(Boolean);
  var canShare = files.length && navigator.canShare && navigator.canShare({ files: files });
  var share = function() {
    navigator.share({ files: files, text: caption }).catch(function(e) { if (e && e.name !== 'AbortError') props.toast && props.toast('Couldn’t open sharing. Download them instead.', 'error'); });
  };
  var copyCaption = function() { if (navigator.clipboard) navigator.clipboard.writeText(caption).then(function() { props.toast && props.toast('Caption copied', 'success'); }); };
  var cur = slides[ix];
  return (
    <div style={ui.card} data-testid="vm-carousel">
      <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)' }}>🎠 Carousel</div>
      <p style={Object.assign({}, ui.note, { margin: '4px 0 8px' })}>A swipeable post: a cover with your hook, one slide per point, and your call to action last (up to 10). Slides use your own photo or clip when a shot has one. {props.dirty ? 'Save your changes first.' : ''}</p>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {[['portrait', '▯ Portrait 4:5'], ['square', '⬛ Square']].map(function(x) {
          return <button key={x[0]} type="button" data-testid={'vm-car-' + x[0]} style={ui.pill(shape === x[0])} onClick={function() { setShape(x[0]); }}>{x[1]}</button>;
        })}
      </div>
      <div style={{ height: 10 }} />
      <button type="button" data-testid="vm-car-make" style={Object.assign({}, ui.btn, { width: '100%' }, busy || props.dirty ? { opacity: .6 } : {})} disabled={busy || props.dirty} onClick={make}>{busy ? 'Making slides…' : slides.length ? '↻ Make again' : '🎠 Make the slides'}</button>
      {cur && (
        <div style={{ marginTop: 10 }}>
          <div style={{ position: 'relative', textAlign: 'center' }}>
            <img data-testid="vm-car-img" src={cur.url} alt={'Slide ' + (ix + 1) + ' of ' + slides.length} style={{ maxWidth: '100%', maxHeight: 420, borderRadius: 10, border: '1px solid var(--dim)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 6 }}>
            <button type="button" aria-label="Previous slide" data-testid="vm-car-prev" style={Object.assign({}, ui.ghost, { minWidth: 44, minHeight: 44 })} disabled={ix === 0} onClick={function() { setIx(ix - 1); }}>‹</button>
            <span data-testid="vm-car-count" style={ui.note}>{ix + 1} / {slides.length}</span>
            <button type="button" aria-label="Next slide" data-testid="vm-car-next" style={Object.assign({}, ui.ghost, { minWidth: 44, minHeight: 44 })} disabled={ix === slides.length - 1} onClick={function() { setIx(ix + 1); }}>›</button>
          </div>
          {caption && <label style={{ display: 'block', marginTop: 8 }}><span style={ui.note}>Caption</span>
            <textarea data-testid="vm-car-caption" value={caption} onChange={function(e) { setCaption(e.target.value); }} rows={4} style={{ width: '100%', boxSizing: 'border-box', borderRadius: 8, border: '1px solid var(--dim)', padding: 8, background: 'var(--surface)', color: 'var(--text)', fontSize: 14, fontFamily: 'inherit' }} /></label>}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            {canShare ? <button type="button" data-testid="vm-car-share" style={Object.assign({}, ui.btn, { flex: 1, minHeight: 44 })} onClick={share}>📤 Share all {slides.length}</button> : null}
            <button type="button" data-testid="vm-car-save" style={Object.assign({}, ui.ghost, { flex: 1, minHeight: 44 })} onClick={saveAll}>⬇ Download all {slides.length}</button>
            {caption && <button type="button" data-testid="vm-car-copy" style={Object.assign({}, ui.ghost, { flex: 1, minHeight: 44 })} onClick={copyCaption}>📋 Copy caption</button>}
          </div>
        </div>
      )}
    </div>
  );
}

function PublishChecklist(props) {
  var p = props.plan, d = p.disclosure || {};
  var key = 'sw_video_publish_' + p.id;
  var [done, setDone] = useState(function() { try { return JSON.parse(localStorage.getItem(key) || '{}'); } catch (e) { return {}; } });
  var flip = function(k) { var n = Object.assign({}, done); n[k] = !n[k]; setDone(n); try { localStorage.setItem(key, JSON.stringify(n)); } catch (e) {} };
  var desc = (p.description || '') + (d.needed && !/\bAI\b/.test(p.description || '') ? '\n\nSome pictures in this video were made with AI.' : '');
  var copy = function(text, what, k) { if (navigator.clipboard) navigator.clipboard.writeText(text).then(function() { props.toast && props.toast(what + ' copied', 'success'); if (k && !done[k]) flip(k); }); };
  var words = p.title.split(/\s+/).filter(function(w) { return w.length > 2; });
  var items = [
    ['video', '⬇ Download your video', 'From “Make the video” above, or your own edit.'],
    ['title', '🔤 Title', p.title, <button key="c" type="button" style={ui.ghost} onClick={function() { copy(p.title, 'Title', 'title'); }}>Copy</button>],
    ['desc', '📝 Description', d.needed ? 'Includes a line saying AI pictures were used.' : 'Ready to paste.', <button key="c" type="button" style={ui.ghost} onClick={function() { copy(desc, 'Description', 'desc'); }}>Copy</button>],
    ['thumb', '🖼 Thumbnail', 'One clear idea, big text that reads on a phone. Try: “' + words.slice(0, 4).join(' ').toUpperCase() + '”.'],
    ['ai', '🏷 Altered or synthetic content', d.needed ? 'Answer “Yes”: an AI picture looks real.' : 'Answer “No”, unless a picture ends up looking real.'],
    ['kids', '👶 Made for kids?', 'Answer honestly. “Yes” turns off comments and some features.'],
    ['original', '✨ It’s your own', 'Not a near-copy of your last video with small text changes: those can lose monetization.'],
  ];
  var count = items.filter(function(it) { return done[it[0]]; }).length;
  return (
    <div style={ui.card} data-testid="vm-publish">
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)', flex: 1 }}>🚀 Before you post</div>
        <div data-testid="vm-publish-count" style={{ fontSize: 13, color: 'var(--muted)' }}>{count} of {items.length}</div>
      </div>
      <ul style={{ listStyle: 'none', margin: '10px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {items.map(function(it) {
          return (
            <li key={it[0]} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <input type="checkbox" data-testid={'vm-pub-' + it[0]} aria-label={it[1]} checked={!!done[it[0]]} onChange={function() { flip(it[0]); }} style={{ width: 20, height: 20, flex: '0 0 20px', marginTop: 2 }} />
              <div style={{ flex: 1, fontSize: 14, color: 'var(--text)', lineHeight: 1.4, opacity: done[it[0]] ? .6 : 1 }}><b>{it[1]}</b><div style={{ fontSize: 13, color: 'var(--muted)' }}>{it[2]}</div></div>
              {it[3] || null}
            </li>
          );
        })}
      </ul>
      <button type="button" data-testid="vm-yt-upload" style={Object.assign({}, ui.btn, { width: '100%', marginTop: 12 }, count < items.length ? { opacity: .75 } : {})}
        onClick={function() { window.open('https://www.youtube.com/upload', '_blank', 'noopener'); }}>{count < items.length ? 'Open YouTube upload (' + (items.length - count) + ' left)' : '▶ Open YouTube upload'}</button>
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
  var save = function(withLines, msg) {
    setSaving(true);
    api('/video/plans/' + encodeURIComponent(p.id), 'PUT', { lines: withLines || lines, description: desc }).then(function(np) { setSaving(false); setDirty(false); setLines(np.lines); props.onSaved(np); props.toast && props.toast(msg || 'Script saved', 'success'); },
      function(e) { setSaving(false); props.toast && props.toast(e.message, 'error'); });
  };
  // Swapping footage saves straight away (with any other edits), so it's never lost.
  var swap = function(i, mid) {
    var next = lines.map(function(l, j) { if (j !== i) return l; var o = Object.assign({}, l); if (mid) o.media = mid; else delete o.media; return o; });
    setLines(next); save(next, mid ? 'Your footage is in shot ' + (i + 1) : 'Shot ' + (i + 1) + ' is back to the card');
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
      <ShotStrip planId={p.id} lines={lines} onSwap={swap} toast={props.toast} />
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
        <button type="button" data-testid="vm-save" style={Object.assign({}, ui.btn, { flex: 1 }, dirty ? {} : { opacity: .55 })} disabled={!dirty || saving} onClick={function() { save(); }}>{saving ? 'Saving…' : dirty ? 'Save changes' : 'Saved'}</button>
        <button type="button" style={ui.ghost} onClick={function() { copy(desc, 'Description'); }}>Copy description</button>
      </div>
      <MakeVideo planId={p.id} dirty={dirty} toast={props.toast} />
      <StillAd planId={p.id} name={p.angle || p.title} dirty={dirty} toast={props.toast} />
      <Carousel planId={p.id} name={p.angle || p.title} dirty={dirty} toast={props.toast} />
      <PublishChecklist plan={p} toast={props.toast} />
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
  var [mode, setMode] = useState('channel');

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
      <div role="tablist" style={{ display: 'flex', gap: 6, margin: '6px 0 12px' }}>
        {[['channel', '🎥 Channel videos'], ['ads', '📣 Ads']].map(function(x) { return <button key={x[0]} type="button" role="tab" aria-selected={mode === x[0]} data-testid={'vm-mode-' + x[0]} style={ui.pill(mode === x[0])} onClick={function() { setMode(x[0]); }}>{x[1]}</button>; })}
      </div>
      {mode === 'ads' ? <AdMaker toast={toast} onOpen={function(p) { setOpen(p); }} onPlans={function(ps) { setPlans(function(old) { return ps.concat(old); }); }} /> : (
      <div>
      <p style={ui.note}>Start a channel without showing your face. Type what it’s about, get 10 specific titles, then a script with one shot per sentence that you can change before you make anything.</p>
      <div style={ui.card}>
        <div style={Object.assign({}, ui.label, { marginTop: 0 })}>What’s it about?</div>
        <input data-testid="vm-topic" value={topic} maxLength={300} onChange={function(e) { setTopic(e.target.value); }} style={ui.input} placeholder="e.g. car care myths, strange world records, how everyday things work" />
        <div style={ui.label}>Format</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(128px,1fr))', gap: 8 }}>
          {FORMATS.map(function(f) {
            var on = format === f.id;
            return (
              <button key={f.id || 'any'} type="button" aria-pressed={on} data-testid={'vm-format-' + (f.id || 'any')} onClick={function() { setFormat(f.id); }}
                style={{ textAlign: 'left', padding: 8, borderRadius: 12, cursor: 'pointer', background: on ? 'rgba(var(--gold-rgb),.12)' : 'transparent', border: '2px solid ' + (on ? 'var(--gold)' : 'var(--dim)'), color: 'var(--text)' }}>
                <FormatThumb id={f.id} />
                <div style={{ fontSize: 13, fontWeight: 700 }}>{f.id ? f.label : '🎲 Any format'}</div>
              </button>
            );
          })}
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

      </div>
      )}

      {plans.length > 0 && (
        <div>
          <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)', margin: '6px 0 8px' }}>Your videos</div>
          {plans.map(function(p) {
            return (
              <div key={p.id} data-testid="vm-plan" style={Object.assign({}, ui.card, { display: 'flex', gap: 10, alignItems: 'center' })}>
                <button type="button" onClick={function() { setOpen(p); }} style={{ flex: 1, textAlign: 'left', background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--text)' }}>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>{p.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>{p.format === 'ad' ? '📣 Ad · ' : ''}{(p.lines || []).length} shots{p.disclosure && p.disclosure.needed ? ' · 🏷 needs AI label' : ''}</div>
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
