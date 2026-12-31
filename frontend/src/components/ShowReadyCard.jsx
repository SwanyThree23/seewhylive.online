import React from 'react';

// After a live show ends: "Your show is transcribed" with one-tap ways to turn
// it into something (server emits remix:show-ready; Remix Studio does the work).
var MAKES = [
  { id: 'podcast', icon: '🎙', label: 'Podcast' },
  { id: 'song', icon: '🎵', label: 'Song' },
  { id: 'drama', icon: '🎭', label: 'Mini drama' },
  { id: 'notebook', icon: '📓', label: 'Notebook' },
];
var NAMES = { podcast: 'a podcast', song: 'a song', drama: 'a mini drama', study: 'a study guide', social: 'social posts', clean: 'a clean transcript' };

export default function ShowReadyCard(props) {
  var d = props.data;
  if (!d) return null;
  var auto = (d.auto || []).map(function (k) { return NAMES[k] || k; });
  var pick = function (make) {
    try { sessionStorage.setItem('sw_remix_open', JSON.stringify({ id: d.id, make: make || '' })); } catch (e) {}
    props.onOpen();
  };
  var chip = { flex: '1 1 0', minWidth: 0, minHeight: 64, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 12,
    border: '1px solid rgba(var(--gold-rgb),.35)', background: 'rgba(var(--gold-rgb),.08)', color: 'var(--text)', fontFamily: 'inherit', fontWeight: 700, fontSize: 13, cursor: 'pointer' };
  return (
    <div data-testid="show-ready" role="dialog" aria-label="Your show is transcribed" className="sw-show-ready"
      style={{ position: 'fixed', left: 12, right: 12, bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))', zIndex: 9500, maxWidth: 520, margin: '0 auto', background: 'var(--card)', color: 'var(--text)',
        border: '1px solid rgba(var(--gold-rgb),.35)', borderRadius: 16, padding: 14, boxShadow: '0 12px 32px rgba(0,0,0,.3)' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 800, fontSize: 16 }}>✨ Your show is transcribed</div>
          <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2 }}>
            {(d.title ? '“' + d.title + '” · ' : '') + (d.words ? d.words.toLocaleString() + ' words. ' : '') + (auto.length ? 'Making ' + auto.join(', ') + ' for you now. ' : '') + 'Turn it into:'}
          </div>
        </div>
        <button type="button" aria-label="Close" onClick={props.onClose} style={{ background: 'none', border: 'none', fontSize: 18, color: 'var(--muted)', cursor: 'pointer', minWidth: 32, minHeight: 32 }}>✕</button>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        {MAKES.map(function (m) {
          return <button key={m.id} type="button" data-testid={'show-ready-' + m.id} onClick={function () { pick(m.id); }} style={chip}><span aria-hidden="true" style={{ fontSize: 22 }}>{m.icon}</span>{m.label}</button>;
        })}
      </div>
      <button type="button" data-testid="show-ready-open" onClick={function () { pick(''); }} style={{ marginTop: 8, width: '100%', minHeight: 40, background: 'none', border: 'none', color: 'var(--gold-ink)', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>
        Open in Remix Studio ›
      </button>
    </div>
  );
}
