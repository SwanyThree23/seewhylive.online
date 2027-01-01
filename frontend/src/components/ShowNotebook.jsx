import NotebookMediaSheet from './NotebookMediaSheet.jsx';
import React, { useEffect, useRef, useState } from 'react';
import CustomisePodcastSheet from './CustomisePodcastSheet.jsx';
import VoiceTypeButton, { appendText } from './VoiceTypeButton.jsx';
import AddToNotebook from './AddToNotebook.jsx';

// Show notebooks: several of your shows and your own notes as the sources of
// one notebook. Ask questions across all of them, or make a briefing, FAQ,
// timeline, study guide or a podcast overview you can listen to.
// Server: /api/remix/notebooks (lib/showNotebook.js).

var FONT = "Inter,'DM Sans',system-ui,sans-serif";
var KINDS = [
  { id: 'briefing', icon: '🗂', label: 'Briefing', blurb: 'The big picture, themes and key facts.' },
  { id: 'faq', icon: '❓', label: 'FAQ', blurb: 'Questions a newcomer would ask, answered.' },
  { id: 'timeline', icon: '🕰', label: 'Timeline', blurb: 'What happened when, and who came up.' },
  { id: 'study', icon: '📒', label: 'Study guide', blurb: 'Key ideas, a quiz and words to know.' },
  { id: 'podcast', icon: '🎧', label: 'Podcast overview', blurb: 'Two AI hosts walk through all your sources.' },
  { id: 'panel', icon: '🎤', label: 'Panel discussion', blurb: 'A host and 2 panelists with different views. Voice it or make an avatar video.' },
  { id: 'panel3', icon: '🎤', label: 'Bigger panel', blurb: 'A host and 3 panelists.' },
];

// One tap adds these to a notebook's question list (asking uses the AI; saving doesn't).
var STARTERS = ['What were the main topics?', 'What did I promise my viewers?', 'Which moments would make the best clips?', 'What questions did viewers ask?', 'What should my next show be about?'];

function api(path, opts) {
  var o = opts || {};
  var tok = '';
  try { tok = localStorage.getItem('sw_token') || ''; } catch (e) { tok = ''; }
  var headers = { Authorization: 'Bearer ' + tok };
  if (o.body) headers['Content-Type'] = 'application/json';
  return fetch('/api/remix' + path, { method: o.method || 'GET', headers: headers, body: o.body ? JSON.stringify(o.body) : undefined })
    .then(function (r) {
      if (o.blob) return r.ok ? r.blob() : Promise.reject(new Error('Could not load the audio.'));
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong.'); return j; });
    });
}

var btn = { minHeight: 40, padding: '0 12px', borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'transparent', color: 'var(--text)', fontFamily: FONT, cursor: 'pointer' };
var primary = Object.assign({}, btn, { border: 'none', background: 'var(--gold)', color: 'var(--on-gold)', fontWeight: 600 });
var field = { minHeight: 44, borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'var(--bg)', color: 'var(--text)', padding: '0 12px', fontFamily: FONT, fontSize: 15 };
var chip = { minHeight: 44, padding: '10px 12px', borderRadius: 12, border: '1px solid rgba(var(--gold-rgb),.25)', background: 'var(--surf)', color: 'var(--text)', fontFamily: FONT, textAlign: 'left', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 3 };

function Player(props) {
  var [src, setSrc] = useState('');
  useEffect(function () {
    var url = ''; var off = false;
    api('/notebook-outputs/' + props.id + '/audio', { blob: true }).then(function (b) { if (off) return; url = URL.createObjectURL(b); setSrc(url); }).catch(function () {});
    return function () { off = true; if (url) URL.revokeObjectURL(url); };
  }, [props.id]);
  if (!src) return <div style={{ fontSize: 12, color: 'var(--muted)' }}>Loading audio…</div>;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <audio controls src={src} style={{ width: '100%', maxWidth: 420 }} data-testid="nb-audio" />
      <a href={src} download={'podcast-overview-' + props.id.slice(0, 8) + '.mp3'} style={{ fontSize: 13, color: 'var(--gold-ink)' }}>Download MP3</a>
    </div>
  );
}

function OutputCard(props) {
  var o = props.output;
  var [busy, setBusy] = useState(false);
  var [media, setMedia] = useState(false);
  var audio = function () {
    setBusy(true);
    api('/notebook-outputs/' + o.id + '/audio', { method: 'POST' }).then(props.onUpdate).catch(function (e) { props.addToast(e.message, 'error'); }).then(function () { setBusy(false); });
  };
  var copy = function () { try { navigator.clipboard.writeText(o.output); props.addToast('Copied', 'success'); } catch (e) { /* ignore */ } };
  return (
    <div data-testid={'nb-output-' + o.kind} style={{ background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <strong style={{ flex: 1 }}>{o.label}</strong>
        <button style={btn} onClick={copy}>Copy</button>
        <button style={Object.assign({}, btn, { color: '#FF1A3C', borderColor: 'rgba(255,26,60,.35)' })} onClick={props.onDelete}>Delete</button>
      </div>
      {o.kind === 'podcast' && (o.hasAudio ? <Player id={o.id} /> : (
        <button data-testid="nb-make-audio" style={Object.assign({}, primary, { alignSelf: 'flex-start', opacity: busy || !props.voices ? .5 : 1 })} disabled={busy || !props.voices} onClick={audio}>
          {busy ? 'Making the audio… (a minute or two)' : props.voices ? '🎧 Make the audio' : 'Voices are not switched on yet'}</button>
      ))}
      {(o.kind === 'podcast' || o.kind === 'panel') && (
        <button type="button" data-testid="nb-voices-video" onClick={function () { setMedia(true); }} style={Object.assign({}, btn, { alignSelf: 'flex-start' })}>
          🎙 Voices & video: ElevenLabs, HeyGen avatars or free options</button>
      )}
      {media && <NotebookMediaSheet output={o} notebookId={props.notebookId} siblings={props.siblings || []} addToast={props.addToast} onClose={function () { setMedia(false); }} />}
      <div style={{ whiteSpace: 'pre-wrap', fontSize: 14, lineHeight: 1.55, maxHeight: 420, overflow: 'auto' }}>{o.output}</div>
    </div>
  );
}

// Keep pastes: everything pasted here or sent from a room, newest first. Only the host sees them.
function PastesBox(props) {
  var [open, setOpen] = useState(false);
  var list = props.pastes || [];
  var del = function (p) {
    api('/pastes/' + p.id, { method: 'DELETE' }).then(props.reload).catch(function (e) { props.addToast(e.message, 'error'); });
  };
  return (
    <div data-testid="nb-pastes" style={{ background: 'var(--card)', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <button type="button" data-testid="nb-pastes-toggle" aria-expanded={open} onClick={function () { setOpen(!open); }}
        style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', padding: 0, minHeight: 40, color: 'var(--text)', fontSize: 15, fontWeight: 700, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
        📋 My pastes <span style={{ fontWeight: 400, color: 'var(--muted)', fontSize: 13 }}>({list.length})</span><span aria-hidden="true" style={{ marginLeft: 'auto', color: 'var(--muted)' }}>{open ? '▾' : '▸'}</span>
      </button>
      {open && list.length === 0 && <div style={{ fontSize: 13, color: 'var(--muted)' }}>Notes you paste into a notebook, and anything you keep from a room (More → Paste to notebook), are saved here to reuse.</div>}
      {open && list.map(function (p) {
        return (
          <div key={p.id} data-testid="nb-paste" style={{ borderTop: '1px solid rgba(var(--ink-rgb),.08)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 14 }}>{p.title}</strong>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>{p.sourceLabel} · {p.words.toLocaleString()} words · {new Date(p.createdAt).toLocaleDateString()}</span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--muted)', whiteSpace: 'pre-wrap', maxHeight: 60, overflow: 'hidden' }}>{p.preview}</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'flex-start' }}>
              <AddToNotebook payload={{ pasteId: p.id }} addToast={props.addToast} testid="nb-paste-add" defaultName={p.title} onDone={props.reload} />
              <button type="button" data-testid="nb-paste-delete" onClick={function () { del(p); }} aria-label={'Delete paste ' + p.title}
                style={{ minHeight: 36, padding: '0 12px', borderRadius: 10, border: '1px solid rgba(255,26,60,.35)', background: 'transparent', color: '#FF1A3C', fontSize: 13, cursor: 'pointer' }}>Delete</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function ShowNotebook(props) {
  var addToast = props.addToast || function () {};
  var shows = props.shows || [];
  var ai = props.ai;
  var [customise, setCustomise] = useState(false); // Customise podcast sheet
  var [list, setList] = useState(null);
  var [openId, setOpenId] = useState(null);
  var [nb, setNb] = useState(null);
  var [creating, setCreating] = useState(false);
  var [newTitle, setNewTitle] = useState('');
  var [picked, setPicked] = useState([]);
  var [noteOpen, setNoteOpen] = useState(false);
  var [noteTitle, setNoteTitle] = useState('');
  var [noteBody, setNoteBody] = useState('');
  var [making, setMaking] = useState('');
  var [question, setQuestion] = useState('');
  var [answer, setAnswer] = useState('');
  var [asking, setAsking] = useState(false);
  var openRef = useRef(null);
  var [openQ, setOpenQ] = useState(null); // question whose answer is shown
  var [exporting, setExporting] = useState(false);
  var [pastes, setPastes] = useState([]);
  var loadPastes = function () { api('/pastes').then(function (j) { setPastes(j.pastes || []); }).catch(function () {}); };
  useEffect(loadPastes, []); // eslint-disable-line react-hooks/exhaustive-deps

  var load = function () { api('/notebooks').then(setList).catch(function (e) { addToast(e.message, 'error'); }); };
  useEffect(load, []);
  useEffect(function () {
    openRef.current = openId; setNb(null); setAnswer(''); setQuestion(''); setNoteOpen(false);
    if (!openId) return;
    api('/notebooks/' + openId).then(function (j) { if (openRef.current === openId) setNb(j); }).catch(function (e) { addToast(e.message, 'error'); setOpenId(null); });
  }, [openId]); // eslint-disable-line react-hooks/exhaustive-deps

  var fail = function (e) { addToast(e.message, 'error'); };
  var create = function () {
    api('/notebooks', { method: 'POST', body: { title: newTitle, showIds: picked } })
      .then(function (j) { setCreating(false); setNewTitle(''); setPicked([]); load(); setOpenId(j.id); }).catch(fail);
  };
  var addShow = function (id) { if (id) api('/notebooks/' + nb.id + '/shows', { method: 'POST', body: { showId: id } }).then(setNb).catch(fail); };
  var addNote = function () {
    api('/notebooks/' + nb.id + '/notes', { method: 'POST', body: { title: noteTitle, body: noteBody } })
      .then(function (j) { setNb(j); setNoteOpen(false); setNoteTitle(''); setNoteBody(''); loadPastes(); }).catch(fail);
  };
  var removeSource = function (sid) { api('/notebooks/' + nb.id + '/sources/' + sid, { method: 'DELETE' }).then(setNb).catch(fail); };
  var make = function (kind, podcast) {
    if (making) return;
    setMaking(kind);
    var body = kind === 'panel3' ? { kind: 'panel', panel: { panelists: 3 } } : kind === 'panel' ? { kind: 'panel', panel: { panelists: 2 } } : podcast ? { kind: kind, podcast: podcast } : { kind: kind };
    api('/notebooks/' + nb.id + '/make', { method: 'POST', body: body })
      .then(function (o) { setCustomise(false); setNb(function (n) { return n && Object.assign({}, n, { outputs: [o].concat(n.outputs) }); }); if (props.onUsed) props.onUsed(); })
      .catch(fail).then(function () { setMaking(''); });
  };
  var ask = function () {
    if (asking || !question.trim()) return;
    setAsking(true); setAnswer('');
    askText(question);
  };
  var refresh = function () { if (nb) api('/notebooks/' + nb.id).then(function (j) { if (openRef.current === j.id) setNb(j); }).catch(function () {}); };
  var askText = function (q) {
    if (asking) return;
    setAsking(true); setAnswer(''); setQuestion(q);
    api('/notebooks/' + nb.id + '/ask', { method: 'POST', body: { question: q } })
      .then(function (j) { setAnswer(j.answer); refresh(); if (props.onUsed) props.onUsed(); }).catch(fail).then(function () { setAsking(false); });
  };
  var saveQ = function (q) {
    var t = String(q || '').trim(); if (t.length < 3) return;
    api('/notebooks/' + nb.id + '/questions', { method: 'POST', body: { question: t } })
      .then(function (j) { setNb(function (n) { return n && Object.assign({}, n, { questions: j.questions }); }); if (q === question) setQuestion(''); addToast('Added to your question list', 'success'); }).catch(fail);
  };
  var dropQ = function (qid) {
    api('/notebooks/' + nb.id + '/questions/' + qid, { method: 'DELETE' }).then(function (j) { setNb(function (n) { return n && Object.assign({}, n, { questions: j.questions }); }); }).catch(fail);
  };
  var shelf = function (on) {
    api('/notebooks/' + nb.id + '/shelf', { method: 'PUT', body: { on: on } }).then(function (j) { setNb(j); addToast(on ? 'Saved to your shelf' : 'Taken off your shelf', 'success'); }).catch(fail);
  };
  // Everything as one document, to paste into another notebook or research app.
  var exportNb = function (how) {
    if (exporting) return; setExporting(true);
    api('/notebooks/' + nb.id + '/export').then(function (j) {
      if (how === 'download') {
        var url = URL.createObjectURL(new Blob([j.text], { type: 'text/markdown' }));
        var a = document.createElement('a'); a.href = url; a.download = (j.title || 'notebook').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() + '.md';
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
        addToast('Downloaded (' + j.words.toLocaleString() + ' words)', 'success');
        return;
      }
      return navigator.clipboard.writeText(j.text).then(function () { addToast('Copied ' + j.words.toLocaleString() + ' words. Paste it as a source in your notebook app.', 'success'); },
        function () { addToast('Your browser blocked copying. Use Download instead.', 'error'); });
    }).catch(fail).then(function () { setExporting(false); });
  };
  var removeNb = function () {
    if (!window.confirm('Delete this notebook and everything made in it? Your shows stay.')) return;
    api('/notebooks/' + nb.id, { method: 'DELETE' }).then(function () { setOpenId(null); load(); }).catch(fail);
  };
  var updateOutput = function (u) { setNb(function (n) { return n && Object.assign({}, n, { outputs: n.outputs.map(function (x) { return x.id === u.id ? u : x; }) }); }); };
  var deleteOutput = function (id) {
    api('/notebook-outputs/' + id, { method: 'DELETE' }).then(function () { setNb(function (n) { return n && Object.assign({}, n, { outputs: n.outputs.filter(function (x) { return x.id !== id; }) }); }); }).catch(fail);
  };

  if (!openId) {
    return (
      <div data-testid="nb-list" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontSize: 14, color: 'var(--muted)', lineHeight: 1.5 }}>
          Put several shows (and your own notes) in one notebook. Ask questions across all of them, or make a briefing, FAQ, timeline, study guide or a podcast overview.
        </div>
        {!creating ? (
          <button data-testid="nb-new" style={Object.assign({}, primary, { alignSelf: 'flex-start' })} onClick={function () { setCreating(true); }}>+ New notebook</button>
        ) : (
          <div style={{ background: 'var(--card)', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input data-testid="nb-title" value={newTitle} maxLength={80} onChange={function (e) { setNewTitle(e.target.value); }} placeholder="Name it, e.g. Season one" style={field} aria-label="Notebook name" />
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>Pick shows to start with (up to {(list && list.maxSources) || 10}). You can add more and paste notes later.</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 240, overflow: 'auto' }}>
              {shows.length === 0 && <div style={{ fontSize: 13, color: 'var(--muted)' }}>No shows yet. You can still start with notes.</div>}
              {shows.map(function (s) {
                var on = picked.indexOf(s.id) !== -1;
                return (
                  <label key={s.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
                    <input type="checkbox" data-testid="nb-pick" checked={on} onChange={function () { setPicked(on ? picked.filter(function (x) { return x !== s.id; }) : picked.concat([s.id]).slice(0, 10)); }} />
                    {s.title} <span style={{ color: 'var(--muted)', fontSize: 12 }}>· {s.words.toLocaleString()} words</span>
                  </label>
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button data-testid="nb-create" style={primary} onClick={create}>Create notebook</button>
              <button style={btn} onClick={function () { setCreating(false); }}>Cancel</button>
            </div>
          </div>
        )}
        {list && list.notebooks.some(function (n) { return n.shelvedAt; }) && (
          <div data-testid="nb-shelf" style={{ background: 'linear-gradient(180deg, rgba(var(--gold-rgb),.06), rgba(var(--gold-rgb),.14))', borderRadius: 12, padding: '10px 10px 0', borderBottom: '6px solid rgba(var(--gold-rgb),.45)' }}>
            <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>📚 Your shelf</div>
            <div className="sw-scroll-x" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 10 }}>
              {list.notebooks.filter(function (n) { return n.shelvedAt; }).map(function (n, i) {
                var hues = ['#8B2E3C', '#2E5A8B', '#3C7A4A', '#7A5A2E', '#5A3C7A', '#2E7A7A'];
                return (
                  <button key={n.id} type="button" data-testid="nb-shelf-book" onClick={function () { setOpenId(n.id); }} title={n.title}
                    style={{ flex: '0 0 auto', width: 92, height: 124, borderRadius: '4px 8px 8px 4px', border: 'none', borderLeft: '8px solid rgba(0,0,0,.25)', background: hues[i % hues.length], color: '#fff', cursor: 'pointer', padding: '10px 8px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', textAlign: 'left', fontFamily: FONT, boxShadow: '0 4px 10px rgba(0,0,0,.18)' }}>
                    <span style={{ fontWeight: 700, fontSize: 13, lineHeight: 1.25, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical' }}>{n.title}</span>
                    <span style={{ fontSize: 11, opacity: .85 }}>{n.sources} source{n.sources === 1 ? '' : 's'}{n.questions ? ' · ' + n.questions + ' Q' : ''}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {list && list.notebooks.length > 0 && list.notebooks.some(function (n) { return n.shelvedAt; }) && <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--muted)', marginTop: 4 }}>All notebooks</div>}
        {list && list.notebooks.map(function (n) {
          return (
            <button key={n.id} data-testid="nb-open" onClick={function () { setOpenId(n.id); }} style={Object.assign({}, chip, { flexDirection: 'row', alignItems: 'center', gap: 12 })}>
              <span style={{ fontSize: 22 }} aria-hidden="true">📚</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontWeight: 600, fontSize: 15 }}>{n.title}</span>
                <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>{n.shelvedAt ? '★ On your shelf · ' : ''}{n.sources} source{n.sources === 1 ? '' : 's'}{n.outputs ? ' · ' + n.outputs + ' made' : ''}{n.questions ? ' · ' + n.questions + ' question' + (n.questions === 1 ? '' : 's') : ''}</span>
              </span>
              <span aria-hidden="true" style={{ color: 'var(--muted)' }}>›</span>
            </button>
          );
        })}
        <PastesBox pastes={pastes} addToast={addToast} reload={function () { loadPastes(); load(); }} />
      </div>
    );
  }

  var inNb = nb ? nb.sources.map(function (s) { return s.transcriptId; }) : [];
  var addable = shows.filter(function (s) { return inNb.indexOf(s.id) === -1; });
  return (
    <div data-testid="nb-open-view" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button style={btn} onClick={function () { setOpenId(null); load(); }}>‹ Notebooks</button>
        <strong style={{ flex: 1, minWidth: 0, fontSize: 17 }}>{nb ? nb.title : 'Loading…'}</strong>
        {nb && <button data-testid="nb-shelf-toggle" aria-pressed={!!nb.shelvedAt} style={Object.assign({}, btn, nb.shelvedAt ? { background: 'rgba(var(--gold-rgb),.15)', fontWeight: 600 } : {})} onClick={function () { shelf(!nb.shelvedAt); }}>{nb.shelvedAt ? '★ On shelf' : '☆ Save to shelf'}</button>}
        {nb && <button style={Object.assign({}, btn, { color: '#FF1A3C', borderColor: 'rgba(255,26,60,.4)' })} onClick={removeNb}>Delete</button>}
      </div>
      {nb && (
        <>
          <div style={{ background: 'var(--card)', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <strong style={{ fontSize: 14 }}>Sources ({nb.sources.length}/10)</strong>
            {nb.sources.length === 0 && <div style={{ fontSize: 13, color: 'var(--muted)' }}>Add a show or paste some notes to begin.</div>}
            {nb.sources.map(function (s) {
              return (
                <div key={s.id} data-testid="nb-source" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                  <span style={{ fontFamily: 'monospace', fontSize: 12, color: 'var(--gold-ink)' }}>S{s.n}</span>
                  <span aria-hidden="true">{s.kind === 'show' ? '🎙' : '📝'}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>{s.title}{s.missing ? ' (deleted)' : ''} <span style={{ color: 'var(--muted)', fontSize: 12 }}>· {s.words.toLocaleString()} words</span></span>
                  <button aria-label={'Remove ' + s.title} style={Object.assign({}, btn, { minHeight: 30 })} onClick={function () { removeSource(s.id); }}>✕</button>
                </div>
              );
            })}
            {nb.sources.length < 10 && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                {addable.length > 0 && (
                  <select data-testid="nb-add-show" value="" onChange={function (e) { addShow(e.target.value); }} style={Object.assign({}, field, { minHeight: 40 })} aria-label="Add a show">
                    <option value="">+ Add a show…</option>
                    {addable.map(function (s) { return <option key={s.id} value={s.id}>{s.title}</option>; })}
                  </select>
                )}
                <button data-testid="nb-add-note" style={btn} onClick={function () { setNoteOpen(!noteOpen); }}>+ Paste notes</button>
                {pastes.length > 0 && (
                  <select data-testid="nb-add-paste" value="" aria-label="Add one of my pastes" style={Object.assign({}, field, { flex: '1 1 180px' })}
                    onChange={function (e) { var pid = e.target.value; if (!pid) return; api('/to-notebook', { method: 'POST', body: { notebookId: nb.id, pasteId: pid } }).then(function (j) { setNb(j.notebook); addToast('Paste added', 'success'); }).catch(function (er) { addToast(er.message, 'error'); }); }}>
                    <option value="">+ Add one of my pastes…</option>
                    {pastes.map(function (p) { return <option key={p.id} value={p.id}>{p.title}</option>; })}
                  </select>
                )}
              </div>
            )}
            {noteOpen && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <input value={noteTitle} maxLength={80} onChange={function (e) { setNoteTitle(e.target.value); }} placeholder="Title (optional)" style={field} aria-label="Note title" />
                <textarea data-testid="nb-note-body" value={noteBody} maxLength={20000} onChange={function (e) { setNoteBody(e.target.value); }} rows={6}
                  placeholder="Paste show notes, a plan, an article you're discussing…" style={Object.assign({}, field, { padding: 10, minHeight: 120 })} aria-label="Notes" />
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <button data-testid="nb-note-save" style={primary} onClick={addNote}>Add notes</button>
                  <VoiceTypeButton testid="nb-note-voice" addToast={addToast} onText={function (t) { setNoteBody(function (b) { return appendText(b, t).slice(0, 20000); }); }} />
                </div>
              </div>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(200px,1fr))', gap: 8 }}>
            {KINDS.map(function (k) {
              var busy = making === k.id;
              var off = !!making || !ai || !nb.sources.length;
              return (
                <button key={k.id} data-testid={'nb-make-' + k.id} onClick={function () { make(k.id); }} disabled={off} style={Object.assign({}, chip, off && !busy ? { opacity: .5, cursor: 'not-allowed' } : null)}>
                  <span style={{ fontWeight: 600, fontSize: 15 }}>{k.icon} {busy ? 'Making…' : k.label}</span>
                  <span style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4 }}>{k.blurb}</span>
                </button>
              );
            })}
          </div>
          {props.podcast && (
            <button type="button" data-testid="nb-customise-podcast" onClick={function () { setCustomise(true); }} disabled={!!making || !ai || !nb.sources.length}
              style={Object.assign({}, chip, { flexDirection: 'row', alignItems: 'center', gap: 10 }, making || !ai || !nb.sources.length ? { opacity: .5, cursor: 'not-allowed' } : null)}>
              <span aria-hidden="true" style={{ fontSize: 20 }}>🎛</span>
              <span style={{ flex: 1 }}><span style={{ display: 'block', fontWeight: 600, fontSize: 15 }}>Customise a podcast from all sources</span>
                <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>Format, voices, tone, length, language and your own direction</span></span>
              <span aria-hidden="true" style={{ color: 'var(--muted)' }}>›</span>
            </button>
          )}
          {customise && props.podcast && (
            <CustomisePodcastSheet choices={props.podcast} usedToday={props.usedToday} dailyLimit={props.dailyLimit} voicesOn={!!props.voices}
              busy={making === 'podcast'} onClose={function () { setCustomise(false); }} onMake={function (o) { make('podcast', o); }} />
          )}

          <div style={{ display: 'flex', gap: 8 }}>
            <VoiceTypeButton testid="nb-question-voice" addToast={addToast} onText={function (t) { setQuestion(function (q) { return appendText(q, t).slice(0, 500); }); }} />
            <input data-testid="nb-question" value={question} onChange={function (e) { setQuestion(e.target.value); }} onKeyDown={function (e) { if (e.key === 'Enter') ask(); }}
              maxLength={500} placeholder="Ask across all your sources…" aria-label="Ask your notebook" style={Object.assign({}, field, { flex: 1, minWidth: 0 })} />
            <button style={Object.assign({}, primary, { minHeight: 44, opacity: asking || !question.trim() ? .5 : 1 })} onClick={ask} disabled={asking || !question.trim() || !ai || !nb.sources.length}>{asking ? '…' : 'Ask'}</button>
          </div>
          {answer && <div data-testid="nb-answer" style={{ background: 'var(--surf)', borderRadius: 12, padding: 12, fontSize: 14, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>{answer}</div>}
          {question.trim().length >= 3 && !asking && (
            <button type="button" data-testid="nb-save-question" onClick={function () { saveQ(question); }} style={Object.assign({}, btn, { alignSelf: 'flex-start', minHeight: 36, fontSize: 13 })}>＋ Save this question for later</button>
          )}

          <div data-testid="nb-questions" style={{ background: 'var(--card)', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <strong style={{ fontSize: 14 }}>❔ Question list{nb.questions && nb.questions.length ? ' (' + nb.questions.length + ')' : ''}</strong>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>Questions you asked (with their answers) and ones saved for later. Tap one to ask it.</div>
            {(function () {
              var have = (nb.questions || []).map(function (q) { return q.question.toLowerCase(); });
              var left = STARTERS.filter(function (q) { return have.indexOf(q.toLowerCase()) === -1; });
              return left.length ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {left.map(function (q) { return <button key={q} type="button" data-testid="nb-starter" onClick={function () { saveQ(q); }} style={Object.assign({}, btn, { minHeight: 32, fontSize: 12, borderRadius: 999, borderStyle: 'dashed' })}>＋ {q}</button>; })}
                </div>
              ) : null;
            })()}
            {(nb.questions || []).map(function (q) {
              var shown = openQ === q.id;
              return (
                <div key={q.id} data-testid="nb-q" style={{ borderTop: '1px solid rgba(var(--ink-rgb),.08)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6 }}>
                    <button type="button" onClick={function () { setOpenQ(shown ? null : q.id); }} aria-expanded={shown} disabled={!q.answer}
                      style={{ flex: 1, minWidth: 0, textAlign: 'left', background: 'none', border: 'none', padding: '4px 0', color: 'var(--text)', fontFamily: FONT, fontSize: 14, fontWeight: 600, cursor: q.answer ? 'pointer' : 'default' }}>
                      {q.question}<span style={{ display: 'block', fontWeight: 400, fontSize: 12, color: 'var(--muted)' }}>{q.answer ? (shown ? 'Hide answer' : 'Answered · tap to read') : 'Saved for later'}</span>
                    </button>
                    <button type="button" data-testid="nb-q-ask" onClick={function () { askText(q.question); setOpenQ(q.id); }} disabled={asking || !ai || !nb.sources.length}
                      style={Object.assign({}, btn, { minHeight: 34, fontSize: 12 }, asking || !ai || !nb.sources.length ? { opacity: .5 } : {})}>{q.answer ? 'Ask again' : 'Ask'}</button>
                    <button type="button" aria-label={'Delete question: ' + q.question} onClick={function () { dropQ(q.id); }} style={Object.assign({}, btn, { minHeight: 34, minWidth: 34, padding: 0, border: 'none' })}>✕</button>
                  </div>
                  {shown && q.answer && <div data-testid="nb-q-answer" style={{ background: 'var(--surf)', borderRadius: 10, padding: 10, fontSize: 14, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>{q.answer}</div>}
                </div>
              );
            })}
          </div>

          <div data-testid="nb-export" style={{ background: 'var(--card)', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <strong style={{ fontSize: 14 }}>📤 Use this notebook in another app</strong>
            <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.45 }}>Every source (full show transcripts with times, and your notes) plus answered questions, as one document. Paste it as a source in any notebook or research app. It’s your own words: nothing is sent to AI.</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" data-testid="nb-export-copy" onClick={function () { exportNb('copy'); }} disabled={exporting || !nb.sources.length} style={Object.assign({}, primary, !nb.sources.length ? { opacity: .5 } : {})}>📋 Copy everything</button>
              <button type="button" data-testid="nb-export-download" onClick={function () { exportNb('download'); }} disabled={exporting || !nb.sources.length} style={btn}>⬇ Download (.md)</button>
            </div>
          </div>

          {nb.outputs.map(function (o) {
            return <OutputCard key={o.id} output={o} notebookId={nb.id} siblings={nb.outputs.filter(function (x) { return x.kind === o.kind && x.id !== o.id; })} voices={props.voices} addToast={addToast} onUpdate={updateOutput} onDelete={function () { deleteOutput(o.id); }} />;
          })}
        </>
      )}
    </div>
  );
}
