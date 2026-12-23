import React from 'react';
import { POLLS, VERSUS, forKit, getFocus } from '../templates.js';

// One-tap starters above the room's poll and VS creators. Fills the form; the
// host still edits [brackets] and presses launch.
var chip = { minHeight: 30, padding: '0 10px', borderRadius: 999, border: '1px solid rgba(var(--gold-rgb),.35)', background: 'rgba(var(--gold-rgb),.08)', color: 'var(--text)', fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0 };

export function PollStarters(props) {
  var f = getFocus();
  var list = forKit(POLLS, f && f.kit).slice(0, 8);
  return (
    <div data-testid="poll-starters" role="group" aria-label="Poll templates" style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 6, marginBottom: 6 }}>
      {list.map(function (p) {
        return <button key={p.id} type="button" data-testid={'poll-tpl-' + p.id} style={chip} title={p.opts.join(' · ')}
          onClick={function () { var o = p.opts.slice(0, 4); while (o.length < 4) o.push(''); props.onPick({ q: p.q, opts: o }); }}>{p.q}</button>;
      })}
    </div>
  );
}

export function VersusStarters(props) {
  var f = getFocus();
  var list = forKit(VERSUS, f && f.kit).slice(0, 6);
  return (
    <div data-testid="vs-starters" role="group" aria-label="Head-to-head templates" style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 6, marginBottom: 6 }}>
      {list.map(function (v) {
        return <button key={v.id} type="button" data-testid={'vs-tpl-' + v.id} style={chip}
          onClick={function () { props.onPick({ sideA: v.a, sideB: v.b, duration: String(v.sec) }); }}>{v.a} vs {v.b}</button>;
      })}
    </div>
  );
}
