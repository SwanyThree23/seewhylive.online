import React, { useEffect, useState } from 'react';
import { remixApi as api } from './AddToNotebook.jsx';

// 📖 Series (Remix Studio): a story bible for Mini drama and Comic storyboard.
// Lock the cast (look, personality, voice) and the places once; every episode
// made "in this series" keeps them the same. /api/remix/bibles.

var FONT = "Inter,'DM Sans',system-ui,sans-serif";
var btn = { minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.35)', background: 'transparent', color: 'var(--text)', fontFamily: FONT, fontSize: 14, cursor: 'pointer' };
var primary = Object.assign({}, btn, { border: 'none', background: 'var(--gold)', color: '#1a1206', fontWeight: 800 });
var field = { minHeight: 44, borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'var(--bg)', color: 'var(--text)', padding: '0 10px', fontFamily: FONT, fontSize: 16, boxSizing: 'border-box', width: '100%' };
var card = { background: 'var(--card)', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 };
var EMPTY = { title: '', premise: '', tone: '', cast: [{ name: '', look: '', personality: '', voice: '' }], places: [] };

function Editor(props) {
  var [b, setB] = useState(props.start);
  var [busy, setBusy] = useState(false);
  var voices = props.voices || [];
  var set = function (k, v) { setB(function (x) { var n = Object.assign({}, x); n[k] = v; return n; }); };
  var setRow = function (list, i, k, v) { setB(function (x) { var rows = x[list].slice(); rows[i] = Object.assign({}, rows[i]); rows[i][k] = v; var n = Object.assign({}, x); n[list] = rows; return n; }); };
  var addRow = function (list, row) { setB(function (x) { var n = Object.assign({}, x); n[list] = x[list].concat([row]); return n; }); };
  var delRow = function (list, i) { setB(function (x) { var n = Object.assign({}, x); n[list] = x[list].filter(function (_, j) { return j !== i; }); return n; }); };
  var save = function () {
    setBusy(true);
    api(b.id ? '/bibles/' + b.id : '/bibles', { method: b.id ? 'PUT' : 'POST', body: { title: b.title, premise: b.premise, tone: b.tone, cast: b.cast, places: b.places } })
      .then(function (j) { props.addToast('Series saved', 'success'); props.onSaved(j); })
      .catch(function (e) { props.addToast(e.message, 'error'); }).then(function () { setBusy(false); });
  };
  return (
    <div data-testid="bible-editor" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={card}>
        <label style={{ fontSize: 13, fontWeight: 600 }}>Series name
          <input data-testid="bible-title" value={b.title} maxLength={80} onChange={function (e) { set('title', e.target.value); }} placeholder="e.g. Kitchen Wars" style={Object.assign({}, field, { marginTop: 4 })} /></label>
        <label style={{ fontSize: 13, fontWeight: 600 }}>What it's about (optional)
          <textarea value={b.premise} maxLength={400} rows={2} onChange={function (e) { set('premise', e.target.value); }} placeholder="Two rival cooks share one small diner." style={Object.assign({}, field, { marginTop: 4, padding: 10 })} /></label>
        <label style={{ fontSize: 13, fontWeight: 600 }}>Tone (optional)
          <input value={b.tone} maxLength={120} onChange={function (e) { set('tone', e.target.value); }} placeholder="warm comedy, a little drama" style={Object.assign({}, field, { marginTop: 4 })} /></label>
      </div>
      <div style={card}>
        <strong style={{ fontSize: 15 }}>🎭 Cast</strong>
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>The look is used for every picture, so the same person looks the same in every episode. Be specific: age, hair, clothes, one detail.</div>
        {b.cast.map(function (c, i) {
          return (
            <div key={i} data-testid="bible-cast-row" style={{ borderTop: i ? '1px solid rgba(var(--ink-rgb),.08)' : 'none', paddingTop: i ? 8 : 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', gap: 6 }}>
                <input data-testid="bible-cast-name" value={c.name} maxLength={24} onChange={function (e) { setRow('cast', i, 'name', e.target.value); }} placeholder="Name" aria-label={'Character ' + (i + 1) + ' name'} style={Object.assign({}, field, { flex: 1 })} />
                <select data-testid="bible-cast-voice" value={c.voice || ''} onChange={function (e) { setRow('cast', i, 'voice', e.target.value); }} aria-label={'Character ' + (i + 1) + ' voice'} style={Object.assign({}, field, { width: 130 })}>
                  <option value="">Voice: auto</option>
                  {voices.map(function (v) { return <option key={v.id} value={v.id}>🗣 {v.label}</option>; })}
                </select>
                {b.cast.length > 1 && <button type="button" onClick={function () { delRow('cast', i); }} aria-label={'Remove ' + (c.name || 'character')} style={Object.assign({}, btn, { minWidth: 44, padding: 0 })}>✕</button>}
              </div>
              <input data-testid="bible-cast-look" value={c.look} maxLength={300} onChange={function (e) { setRow('cast', i, 'look', e.target.value); }} placeholder="Look: woman in her 30s, short red hair, green apron" aria-label={'Character ' + (i + 1) + ' look'} style={field} />
              <input value={c.personality} maxLength={200} onChange={function (e) { setRow('cast', i, 'personality', e.target.value); }} placeholder="Personality: bossy but kind" aria-label={'Character ' + (i + 1) + ' personality'} style={field} />
            </div>
          );
        })}
        {b.cast.length < 8 && <button type="button" data-testid="bible-add-cast" onClick={function () { addRow('cast', { name: '', look: '', personality: '', voice: '' }); }} style={Object.assign({}, btn, { alignSelf: 'flex-start' })}>+ Add a character</button>}
      </div>
      <div style={card}>
        <strong style={{ fontSize: 15 }}>📍 Places</strong>
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>Scenes are set only in these, so your people stay in the same rooms.</div>
        {b.places.map(function (p, i) {
          return (
            <div key={i} data-testid="bible-place-row" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <input value={p.name} maxLength={40} onChange={function (e) { setRow('places', i, 'name', e.target.value); }} placeholder="Name: The Diner" aria-label={'Place ' + (i + 1) + ' name'} style={Object.assign({}, field, { flex: '1 1 140px' })} />
              <input value={p.look} maxLength={300} onChange={function (e) { setRow('places', i, 'look', e.target.value); }} placeholder="Look: neon sign, red booths" aria-label={'Place ' + (i + 1) + ' look'} style={Object.assign({}, field, { flex: '2 1 200px' })} />
              <button type="button" onClick={function () { delRow('places', i); }} aria-label={'Remove ' + (p.name || 'place')} style={Object.assign({}, btn, { minWidth: 44, padding: 0 })}>✕</button>
            </div>
          );
        })}
        {b.places.length < 8 && <button type="button" data-testid="bible-add-place" onClick={function () { addRow('places', { name: '', look: '' }); }} style={Object.assign({}, btn, { alignSelf: 'flex-start' })}>+ Add a place</button>}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" data-testid="bible-save" disabled={busy} onClick={save} style={primary}>{busy ? 'Saving…' : 'Save series'}</button>
        <button type="button" onClick={props.onCancel} style={btn}>Cancel</button>
      </div>
    </div>
  );
}

export default function StoryBibleStudio(props) {
  var toast = props.addToast || function () {};
  var shows = props.shows || [];
  var [data, setData] = useState(null);
  var [edit, setEdit] = useState(null);
  var [suggestFrom, setSuggestFrom] = useState('');
  var [suggesting, setSuggesting] = useState(false);
  var load = function () { api('/bibles').then(setData).catch(function (e) { toast(e.message, 'error'); }); };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps
  var open = function (id) { api('/bibles/' + id).then(setEdit).catch(function (e) { toast(e.message, 'error'); }); };
  var remove = function (b) {
    if (!window.confirm('Delete the series "' + b.title + '"? Episodes you already made stay.')) return;
    api('/bibles/' + b.id, { method: 'DELETE' }).then(function () { load(); if (props.onChange) props.onChange(); }).catch(function (e) { toast(e.message, 'error'); });
  };
  var suggest = function () {
    if (!suggestFrom) return;
    setSuggesting(true);
    api('/bibles/suggest', { method: 'POST', body: { showId: suggestFrom } })
      .then(function (j) { setEdit(Object.assign({}, EMPTY, j, { cast: j.cast.length ? j.cast : EMPTY.cast })); if (props.onUsed) props.onUsed(); })
      .catch(function (e) { toast(e.message, 'error'); }).then(function () { setSuggesting(false); });
  };
  if (edit) return <Editor start={edit} voices={data && data.voices} addToast={toast} onCancel={function () { setEdit(null); }} onSaved={function () { setEdit(null); load(); if (props.onChange) props.onChange(); }} />;
  var list = (data && data.bibles) || [];
  return (
    <div data-testid="bible-list" style={{ display: 'flex', flexDirection: 'column', gap: 10, fontFamily: FONT }}>
      <div style={{ fontSize: 14, color: 'var(--muted)', lineHeight: 1.5 }}>
        A series keeps the same people, voices and places in every Mini drama and Comic storyboard you make. Set it up once, then pick it when you make an episode.
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" data-testid="bible-new" onClick={function () { setEdit(EMPTY); }} style={primary}>+ New series</button>
      </div>
      {shows.length > 0 && props.ai && (
        <div style={Object.assign({}, card, { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' })}>
          <span style={{ fontSize: 14, flex: '1 1 100%' }}>✨ Or let AI suggest a cast and places from one of your shows (you edit before saving):</span>
          <select data-testid="bible-suggest-show" value={suggestFrom} onChange={function (e) { setSuggestFrom(e.target.value); }} aria-label="Show to suggest from" style={Object.assign({}, field, { flex: '1 1 200px', width: 'auto' })}>
            <option value="">Pick a show…</option>
            {shows.map(function (s) { return <option key={s.id} value={s.id}>{s.title}</option>; })}
          </select>
          <button type="button" data-testid="bible-suggest" disabled={!suggestFrom || suggesting} onClick={suggest} style={btn}>{suggesting ? 'Thinking…' : 'Suggest'}</button>
        </div>
      )}
      {data && list.length === 0 && <div data-testid="bible-empty" style={{ fontSize: 13, color: 'var(--muted)' }}>No series yet.</div>}
      {list.map(function (b) {
        return (
          <div key={b.id} data-testid="bible-row" style={Object.assign({}, card, { flexDirection: 'row', alignItems: 'center' })}>
            <button type="button" data-testid="bible-open" onClick={function () { open(b.id); }} style={{ flex: 1, minWidth: 0, textAlign: 'left', background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontFamily: FONT, minHeight: 44, padding: 0 }}>
              <strong style={{ display: 'block', fontSize: 15 }}>📖 {b.title}</strong>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>{b.cast} character{b.cast === 1 ? '' : 's'} · {b.places} place{b.places === 1 ? '' : 's'} · {b.episodes} episode{b.episodes === 1 ? '' : 's'}</span>
            </button>
            <button type="button" onClick={function () { remove(b); }} aria-label={'Delete series ' + b.title} style={Object.assign({}, btn, { minHeight: 36, color: '#FF1A3C', borderColor: 'rgba(255,26,60,.35)' })}>Delete</button>
          </div>
        );
      })}
    </div>
  );
}
