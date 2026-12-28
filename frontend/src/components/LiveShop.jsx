import React, { useEffect, useState } from 'react';
import BottomSheet from './BottomSheet.jsx';

// 🛍 Live shopping (server: lib/liveShop.js).
// LiveShopStrip: what everyone sees above the chat (the product being shown,
//   a live-only offer with its countdown, and "shown so far").
// LiveShopSheet: the host/crew controls (pick a product, chat word, offer).

var LINE = '1px solid rgba(var(--ink-rgb),.1)';
var MUTED = 'var(--muted)';

function ack(socket, ev, data) {
  return new Promise(function(resolve) {
    if (!socket) return resolve({ ok: false, error: 'Not connected' });
    var done = false;
    var t = setTimeout(function() { if (!done) { done = true; resolve({ ok: false, error: 'No answer. Try again.' }); } }, 6000);
    socket.emit(ev, data || {}, function(r) { if (!done) { done = true; clearTimeout(t); resolve(r || { ok: false }); } });
  });
}
function left(ms) {
  if (ms <= 0) return '0:00';
  var s = Math.ceil(ms / 1000), m = Math.floor(s / 60);
  return m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + ':' + String(s % 60).padStart(2, '0');
}
function useNow(on) {
  var [n, setN] = useState(Date.now());
  useEffect(function() { if (!on) return; var t = setInterval(function() { setN(Date.now()); }, 1000); return function() { clearInterval(t); }; }, [on]);
  return n;
}

export function ProductCard(props) {
  var p = props.product;
  return (
    <div data-testid={props.testid || 'shop-card'} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: 10, borderRadius: 12, background: 'var(--card)', border: '1px solid ' + (props.live ? 'var(--gold)' : 'rgba(var(--ink-rgb),.12)') }}>
      {p.imageUrl ? <img src={p.imageUrl} alt="" width={48} height={48} style={{ borderRadius: 8, objectFit: 'cover', flexShrink: 0 }} referrerPolicy="no-referrer" /> : <span aria-hidden="true" style={{ fontSize: 26 }}>🛍</span>}
      <div style={{ flex: 1, minWidth: 0 }}>
        {props.live && <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: .6, color: 'var(--gold-ink)' }}>● SHOWING NOW</div>}
        <div style={{ fontWeight: 700, fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.title}</div>
        <div style={{ fontSize: 12, color: MUTED }}>{[p.priceText, p.merchant].filter(Boolean).join(' · ')}</div>
        {props.hint && <div style={{ fontSize: 11, color: MUTED, marginTop: 2 }}>{props.hint}</div>}
      </div>
      <a href={p.buyUrl} target="_blank" rel="sponsored noopener noreferrer" data-testid="shop-buy"
        style={{ flexShrink: 0, background: 'var(--gold)', color: 'var(--on-gold)', borderRadius: 10, padding: '9px 14px', fontWeight: 800, fontSize: 13, textDecoration: 'none', minHeight: 40, display: 'inline-flex', alignItems: 'center' }}>Buy</a>
    </div>
  );
}

export function LiveShopStrip(props) {
  var shop = props.shop || {};
  var [recap, setRecap] = useState(false);
  var [copied, setCopied] = useState(false);
  var now = useNow(!!shop.offer);
  var offer = shop.offer && shop.offer.endsAt > now ? shop.offer : null;
  var earlier = (shop.shown || []).filter(function(p) { return !shop.now || p.id !== shop.now.product.id; });
  if (!shop.now && !offer && !earlier.length) return null;
  return (
    <div data-testid="shop-strip" style={{ background: 'var(--bg)', position: 'relative', zIndex: 1, padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 8, borderBottom: LINE, flexShrink: 0 }}>
      {offer && (
        <div data-testid="shop-offer" role="status" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 10px', borderRadius: 10, background: 'rgba(var(--gold-rgb),.14)', border: '1px dashed var(--gold)' }}>
          <span style={{ fontWeight: 800, fontSize: 13 }}>⚡ {offer.text}</span>
          {offer.code && <button type="button" data-testid="shop-offer-code" onClick={function() { try { navigator.clipboard.writeText(offer.code); setCopied(true); setTimeout(function() { setCopied(false); }, 1500); } catch (e) {} }}
            style={{ fontFamily: "'DM Mono',monospace", fontWeight: 800, fontSize: 13, padding: '3px 8px', borderRadius: 6, border: '1px solid var(--gold)', background: 'var(--card)', color: 'var(--text)', cursor: 'pointer' }}>{copied ? 'Copied ✓' : offer.code}</button>}
          <span style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 700 }} aria-label={'Ends in ' + left(offer.endsAt - now)}>ends in {left(offer.endsAt - now)}</span>
        </div>
      )}
      {shop.now && <ProductCard product={shop.now.product} live={true}
        hint={'Type ' + shop.now.keyword + ' in chat to get this link' + (shop.now.asks ? ' · ' + shop.now.asks + (shop.now.asks === 1 ? ' person asked' : ' people asked') : '')} />}
      {earlier.length > 0 && (
        <div>
          <button type="button" data-testid="shop-recap-toggle" onClick={function() { setRecap(!recap); }} aria-expanded={recap}
            style={{ background: 'none', border: 'none', padding: 0, color: MUTED, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{recap ? '▾' : '▸'} Shown so far ({earlier.length})</button>
          {recap && <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }} data-testid="shop-recap">
            {earlier.map(function(p) { return <ProductCard key={p.id} product={p} testid="shop-recap-card" />; })}</div>}
        </div>
      )}
    </div>
  );
}

export function LiveShopSheet(props) {
  var socket = props.socket, shop = props.shop || {};
  var [products, setProducts] = useState(null);
  var [keyword, setKeyword] = useState('LINK');
  var [offer, setOffer] = useState({ text: '', code: '', minutes: '15' });
  var [err, setErr] = useState('');
  var [busy, setBusy] = useState('');
  var now = useNow(!!shop.offer);

  useEffect(function() { ack(socket, 'shop:get').then(function(r) { setProducts((r && r.products) || []); }); }, [socket]);
  function run(ev, data, tag) {
    setBusy(tag); setErr('');
    return ack(socket, ev, data).then(function(r) { setBusy(''); if (!r.ok) setErr(r.error || 'That didn\u2019t work'); return r; });
  }
  var input = { width: '100%', boxSizing: 'border-box', background: 'var(--surf)', color: 'var(--text)', border: '1px solid rgba(var(--ink-rgb),.15)', borderRadius: 10, padding: '9px 11px', fontSize: 15, minHeight: 42 };
  var btn = { background: 'var(--gold)', color: 'var(--on-gold)', border: 'none', borderRadius: 10, padding: '9px 14px', fontWeight: 800, fontSize: 13, cursor: 'pointer', minHeight: 40 };
  var ghost = Object.assign({}, btn, { background: 'transparent', color: 'var(--text)', border: '1px solid rgba(var(--ink-rgb),.18)' });

  return (
    <BottomSheet open={true} onClose={props.onClose} title="🛍 Live shopping">
      <div data-testid="shop-sheet" style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '4px 2px 12px' }}>
        {err && <div role="alert" style={{ color: '#C2334D', fontSize: 13 }}>{err}</div>}

        <section>
          <div style={{ fontWeight: 800, marginBottom: 6 }}>Show a product</div>
          {shop.now ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <ProductCard product={shop.now.product} live={true} hint={'Chat word: ' + shop.now.keyword + ' · ' + shop.now.asks + ' asked for the link'} />
              <button type="button" data-testid="shop-stop" style={ghost} disabled={busy === 'clear'} onClick={function() { run('shop:clear', {}, 'clear'); }}>Stop showing it</button>
            </div>
          ) : <div style={{ fontSize: 13, color: MUTED }}>Nothing is being shown. Pick a product below and everyone sees its card with a Buy button.</div>}
          <label style={{ display: 'block', marginTop: 10 }}><span style={{ fontSize: 12, fontWeight: 700, color: MUTED }}>Chat word</span>
            <input data-testid="shop-keyword" style={input} value={keyword} maxLength={20} onChange={function(e) { setKeyword(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')); }} />
            <span style={{ fontSize: 11, color: MUTED }}>Viewers who type this in chat get the link sent to them. Say it on camera: “type {keyword || 'LINK'} for the link”.</span></label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
            {products === null && <div style={{ fontSize: 13, color: MUTED }}>Loading your products…</div>}
            {products && !products.length && <div style={{ fontSize: 13, color: MUTED }}>No product links yet. Add them in Earn → Affiliates → “Shop your show”, then come back.</div>}
            {(products || []).map(function(p) {
              var on = shop.now && shop.now.product.id === p.id;
              return (
                <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderTop: LINE }}>
                  {p.imageUrl ? <img src={p.imageUrl} alt="" width={36} height={36} style={{ borderRadius: 6, objectFit: 'cover' }} referrerPolicy="no-referrer" /> : <span aria-hidden="true">🛍</span>}
                  <span style={{ flex: 1, minWidth: 0, fontSize: 14 }}><b>{p.title}</b> <span style={{ color: MUTED }}>{p.priceText || ''}</span></span>
                  <button type="button" data-testid="shop-show" style={on ? ghost : btn} disabled={on || busy === p.id}
                    onClick={function() { run('shop:spotlight', { linkId: p.id, keyword: keyword }, p.id); }}>{on ? 'Showing' : 'Show now'}</button>
                </div>
              );
            })}
          </div>
        </section>

        <section style={{ borderTop: LINE, paddingTop: 12 }}>
          <div style={{ fontWeight: 800, marginBottom: 6 }}>Live-only offer</div>
          {shop.offer && shop.offer.endsAt > now ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span>⚡ {shop.offer.text}{shop.offer.code ? ' · ' + shop.offer.code : ''} · ends in {left(shop.offer.endsAt - now)}</span>
              <button type="button" data-testid="shop-offer-end" style={ghost} onClick={function() { run('shop:offer', { clear: true }, 'offer'); }}>End offer</button>
            </div>
          ) : (
            <form onSubmit={function(e) { e.preventDefault(); run('shop:offer', offer, 'offer').then(function(r) { if (r.ok) setOffer({ text: '', code: '', minutes: '15' }); }); }} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <input data-testid="shop-offer-text" style={input} value={offer.text} maxLength={80} placeholder="20% off while we’re live" onChange={function(e) { setOffer(Object.assign({}, offer, { text: e.target.value })); }} aria-label="Offer" />
              <div style={{ display: 'flex', gap: 8 }}>
                <input data-testid="shop-offer-code-input" style={input} value={offer.code} maxLength={24} placeholder="Code (optional)" onChange={function(e) { setOffer(Object.assign({}, offer, { code: e.target.value.toUpperCase() })); }} aria-label="Discount code" />
                <select data-testid="shop-offer-minutes" style={Object.assign({}, input, { width: 130 })} value={offer.minutes} onChange={function(e) { setOffer(Object.assign({}, offer, { minutes: e.target.value })); }} aria-label="How long">
                  {['5', '10', '15', '30', '60', '120'].map(function(m) { return <option key={m} value={m}>{m} min</option>; })}
                </select>
              </div>
              <span style={{ fontSize: 11, color: MUTED }}>Make the code in your own store first. The countdown makes it clear it’s only for people watching now.</span>
              <button type="submit" data-testid="shop-offer-start" style={btn} disabled={!offer.text.trim() || busy === 'offer'}>Start offer</button>
            </form>
          )}
        </section>
        <div style={{ fontSize: 11, color: MUTED, lineHeight: 1.5 }}>Tips: show one product at a time, say the price and the chat word out loud, and recap the offer every 10 minutes for people who just joined. Products you showed stay under “Shown so far”.</div>
      </div>
    </BottomSheet>
  );
}
