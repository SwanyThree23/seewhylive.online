import React, { useEffect, useState } from 'react';
import { ensureMotion } from '../motion.js';

// A creator's replays for sale, on their profile. One open at a time with its
// 1-minute preview playing right here and Buy; a strip of spines to switch, so
// fans stay on the page until they buy. Only replays everyone on stage
// allowed to be sold are listed (the server checks).
// Server: GET /api/replay-sales/by/<creatorId> (lib/replayShop.js).
var FONT = "Inter,'DM Sans',system-ui,sans-serif";
var HUES = ['#3E5C76', '#B4532A', '#5E6B3A', '#6B3E76', '#8C6A2E', '#C9A84C'];
function money(c) { return '$' + (c / 100).toFixed(2); }

export default function ReplayShelf(props) {
  var [list, setList] = useState(null);
  var [open, setOpen] = useState(0);
  useEffect(ensureMotion, []);
  useEffect(function () {
    var off = false;
    setList(null); setOpen(0);
    if (!props.creatorId) { setList([]); return; }
    fetch('/api/replay-sales/by/' + encodeURIComponent(props.creatorId)).then(function (r) { return r.ok ? r.json() : { replays: [] }; })
      .then(function (d) { if (!off) setList(d.replays || []); }, function () { if (!off) setList([]); });
    return function () { off = true; };
  }, [props.creatorId]);

  if (list === null) return <div style={{ padding: 16, fontFamily: FONT, fontSize: 13, color: 'var(--muted)' }}>Loading replays…</div>;
  if (!list.length) {
    return (
      <div data-testid="replay-shelf-empty" style={{ padding: '18px 4px', fontFamily: FONT, fontSize: 14, color: 'var(--muted)', lineHeight: 1.5 }}>
        No replays for sale yet.{props.isOwner ? ' Record a show under 📡 → Sellable replay, then put it on sale from Earn → Sell replays.' : ''}
      </div>
    );
  }
  var r = list[Math.min(open, list.length - 1)];
  return (
    <section data-testid="replay-shelf" aria-label="Replays" style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '12px 0', fontFamily: FONT }}>
      <div key={r.id} className="sw-flip" data-testid="replay-shelf-open" style={{ display: 'flex', flexDirection: 'column', gap: 10, background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 14, padding: 14 }}>
        <video data-testid="replay-shelf-preview" src={'/api/replay-sales/' + encodeURIComponent(r.id) + '/preview'} controls playsInline preload="metadata"
          style={{ width: '100%', aspectRatio: '16/9', borderRadius: 10, background: '#000' }} />
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 180 }}>
            <strong style={{ fontSize: 17, color: 'var(--text)' }} data-testid="replay-shelf-title">{r.title}</strong>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>Live replay · {r.date}{r.minutes ? ' · ' + r.minutes + ' min' : ''} · 1-minute preview</div>
          </div>
          <a data-testid="replay-shelf-buy" href={r.url} style={{ minHeight: 40, padding: '0 16px', borderRadius: 999, background: 'var(--gold)', color: 'var(--on-gold)', fontWeight: 700, fontSize: 14, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>
            Buy replay · {money(r.priceCents)}
          </a>
        </div>
      </div>
      {list.length > 1 && (
        <div role="tablist" aria-label="Replays" data-no-swipe="true" style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 4 }}>
          {list.map(function (x, i) {
            var on = i === open;
            return (
              <button key={x.id} type="button" role="tab" aria-selected={on} data-testid="replay-spine" onClick={function () { setOpen(i); }} title={x.title}
                style={{ flexShrink: 0, width: on ? 140 : 38, height: 96, borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.12)', background: HUES[i % HUES.length], color: '#fff', cursor: 'pointer', padding: 6, transition: 'width .25s ease', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <span style={{ writingMode: on ? 'horizontal-tb' : 'vertical-rl', transform: on ? 'none' : 'rotate(180deg)', fontWeight: 700, fontSize: 12, lineHeight: 1.2, whiteSpace: on ? 'normal' : 'nowrap', textAlign: 'center', textShadow: '0 1px 2px rgba(0,0,0,.35)' }}>{x.title}</span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
