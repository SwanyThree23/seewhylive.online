import React, { useEffect, useState } from 'react';

// Slim promo banner with a live countdown (admin-set via PUT /api/promo-banner).
// After entries close it switches to "<closed text> · draw <date>", then hides.

var GOLD = 'var(--gold)';
var INK = 'var(--text)';
var FONT = "'Barlow Condensed',sans-serif";
var MONO = "'DM Mono',monospace";

export function fmtCountdown(secs) {
  secs = Math.max(0, Math.floor(secs));
  var d = Math.floor(secs / 86400);
  var h = Math.floor((secs % 86400) / 3600);
  var m = Math.floor((secs % 3600) / 60);
  var s = secs % 60;
  if (d > 0) return d + 'd ' + h + 'h';
  return h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

export function fmtDraw(unix) {
  var dt = new Date(unix * 1000);
  return dt.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }) + ', ' +
    dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export default function PromoBanner() {
  var [banner, setBanner] = useState(null);
  var [now, setNow] = useState(Math.floor(Date.now() / 1000));

  var load = function() {
    fetch('/api/promo-banner')
      .then(function(r) { return r.ok ? r.json() : null; })
      .then(function(d) { setBanner(d && d.banner ? d.banner : null); })
      .catch(function() {});
  };

  useEffect(function() {
    load();
    var iv = setInterval(load, 5 * 60 * 1000);
    return function() { clearInterval(iv); };
  }, []);

  useEffect(function() {
    if (!banner) return;
    var t = setInterval(function() { setNow(Math.floor(Date.now() / 1000)); }, 1000);
    return function() { clearInterval(t); };
  }, [banner]);

  // Flip to the closed / hidden state on time, then re-check with the server.
  useEffect(function() {
    if (banner && banner.phase === 'open' && now >= banner.endsAt) load();
    if (banner && banner.phase === 'closed' && now >= banner.drawAt) setBanner(null);
  }, [now, banner]);

  if (!banner) return null;
  var open = banner.phase === 'open' && now < banner.endsAt;

  var go = function() {
    if (!banner.link) return;
    if (/^https:\/\//.test(banner.link)) window.open(banner.link, '_blank', 'noopener,noreferrer');
    else window.location.href = banner.link;
  };

  return (
    <div
      data-testid="promo-banner"
      role={banner.link ? 'button' : undefined}
      tabIndex={banner.link ? 0 : undefined}
      onClick={go}
      onKeyDown={function(e) { if (e.key === 'Enter') go(); }}
      style={{
        display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', marginBottom: 12,
        borderRadius: 18, cursor: banner.link ? 'pointer' : 'default',
        border: '1px solid ' + (open ? 'rgba(var(--gold-rgb),.55)' : 'rgba(95,184,168,.5)'),
        background: open ? 'linear-gradient(90deg, rgba(var(--gold-rgb),.12), rgba(var(--bg-rgb),.9))' : 'rgba(var(--bg-rgb),.9)'
      }}
    >
      <span aria-hidden="true" style={{ fontSize: 20, color: open ? GOLD : '#5FB8A8' }}>{open ? '🏆' : '⏱'}</span>
      <span style={{ flex: 1, minWidth: 0, fontFamily: FONT, fontSize: 18, fontWeight: 700, color: INK, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {open ? banner.text : banner.text + ' · draw ' + fmtDraw(banner.drawAt)}
      </span>
      {open && (
        <span aria-label="Time left" style={{ fontFamily: MONO, fontSize: 15, fontWeight: 700, color: 'var(--gold-ink)', fontVariantNumeric: 'tabular-nums' }}>
          {fmtCountdown(banner.endsAt - now)}
        </span>
      )}
      {banner.link && <span aria-hidden="true" style={{ color: INK, opacity: .7, fontSize: 18 }}>›</span>}
    </div>
  );
}
