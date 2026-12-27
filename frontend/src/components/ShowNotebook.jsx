import React, { useEffect, useRef, useState } from 'react';
import CustomisePodcastSheet from './CustomisePodcastSheet.jsx';
import VoiceTypeButton, { appendText } from './VoiceTypeButton.jsx';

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
];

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
      <div style={{ whiteSpace: 'pre-wrap', fontSize: 14, lineHeight: 1.55, maxHeight: 420, overflow: 'auto' }}>{o.output}</div>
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
      .then(function (j) { setNb(j); setNoteOpen(false); setNoteTitle(''); setNoteBody(''); }).catch(fail);
  };
  var removeSource = function (sid) { api('/notebooks/' + nb.id + '/sources/' + sid, { method: 'DELETE' }).then(setNb).catch(fail); };
  var make = function (kind, podcast) {
    if (making) return;
    setMaking(kind);
    api('/notebooks/' + nb.id + '/make', { method: 'POST', body: podcast ? { kind: kind, podcast: podcast } : { kind: kind } })
      .then(function (o) { setCustomise(false); setNb(function (n) { return n && Object.assign({}, n, { outputs: [o].concat(n.outputs) }); }); if (props.onUsed) props.onUsed(); })
      .catch(fail).then(function () { setMaking(''); });
  };
  var ask = function () {
    if (asking || !question.trim()) return;
    setAsking(true); setAnswer('');
    api('/notebooks/' + nb.id + '/ask', { method: 'POST', body: { question: question } }).then(function (j) { setAnswer(j.answer); }).catch(fail).then(function () { setAsking(false); });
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
        {list && list.notebooks.map(function (n) {
          return (
            <button key={n.id} data-testid="nb-open" onClick={function () { setOpenId(n.id); }} style={Object.assign({}, chip, { flexDirection: 'row', alignItems: 'center', gap: 12 })}>
              <span style={{ fontSize: 22 }} aria-hidden="true">📚</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontWeight: 600, fontSize: 15 }}>{n.title}</span>
                <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>{n.sources} source{n.sources === 1 ? '' : 's'}{n.outputs ? ' · ' + n.outputs + ' made' : ''}</span>
              </span>
              <span aria-hidden="true" style={{ color: 'var(--muted)' }}>›</span>
            </button>
          );
        })}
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

          {nb.outputs.map(function (o) {
            return <OutputCard key={o.id} output={o} voices={props.voices} addToast={addToast} onUpdate={updateOutput} onDelete={function () { deleteOutput(o.id); }} />;
          })}
        </>
      )}
    </div>
  );
}
