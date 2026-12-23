import React, { useState } from 'react';
import { KITS, TEXT, splitSubject, fillName } from '../templates.js';
import { savedName } from '../displayName.js';

// "Start from a template" right where you write. `use` picks the set:
//   newsletter → { subject, body }   schedule → { title, desc, cat, recur }   story → { text }
// Replaces nothing silently: if the box has text, it asks first.

function options(use, kind) {
  var name = savedName();
  if (use === 'newsletter') {
    return KITS.map(function (k) { return { id: 'kit-' + k.id, label: k.emoji + ' ' + k.label, value: { subject: k.newsletter.subject, body: fillName(k.newsletter.body, name) } }; })
      .concat(TEXT.filter(function (t) { return t.use === 'newsletter'; }).map(function (t) { return { id: t.id, label: '✉️ ' + t.label, value: splitSubject(fillName(t.text, name)) }; }));
  }
  if (use === 'schedule') {
    return KITS.map(function (k) { return { id: 'kit-' + k.id, label: k.emoji + ' ' + k.label, value: k.show }; })
      .concat(TEXT.filter(function (t) { return t.use === 'schedule'; }).map(function (t) { return { id: t.id, label: '📝 ' + t.label, value: { desc: t.text } }; }));
  }
  if (use === 'story') {
    return TEXT.filter(function (t) { return t.group === 'Song and episode stories'; })
      .sort(function (a, b) { return (kind === 'drama') === (a.id === 'story-episode') ? -1 : (kind === 'drama') === (b.id === 'story-episode') ? 1 : 0; })
      .map(function (t) { return { id: t.id, label: t.label, value: { text: t.text } }; });
  }
  return [];
}

export default function TemplatePicker(props) {
  var [v, setV] = useState('');
  var opts = options(props.use, props.kind);
  if (!opts.length) return null;
  var pick = function (id) {
    var o = opts.filter(function (x) { return x.id === id; })[0];
    setV('');
    if (!o) return;
    if (props.hasText && !window.confirm('Replace what you\u2019ve written with this template?')) return;
    props.onPick(o.value);
  };
  return (
    <select data-testid={props.testid || 'template-picker'} value={v} aria-label="Start from a template" onChange={function (e) { pick(e.target.value); }}
      style={Object.assign({ minHeight: 36, borderRadius: 8, border: '1px solid rgba(var(--gold-rgb),.35)', background: 'var(--surf)', color: 'var(--text)', padding: '0 8px', fontSize: 13, maxWidth: '100%' }, props.style)}>
      <option value="">🧩 Start from a template…</option>
      {opts.map(function (o) { return <option key={o.id} value={o.id}>{o.label}</option>; })}
    </select>
  );
}
