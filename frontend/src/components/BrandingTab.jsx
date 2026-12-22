import React, { useState, useEffect, useRef } from 'react';

var PRESETS = [
  { name: 'Washington Classic', gold: 'var(--gold)', burg: '#800020', desc: 'Official tournament palette' },
  { name: 'Midnight Domino',    gold: 'var(--gold-hi)', burg: '#C01838', desc: 'Deep red night mode' },
  { name: 'Cyber Teal',         gold: 'var(--gold)', burg: '#00FFFF', desc: 'Electric neon finish' },
  { name: 'Glitch Lime',        gold: '#E8FF47', burg: '#FF0040', desc: 'Fades battle mode' },
  { name: 'Royal Purple',       gold: 'var(--gold)', burg: '#5B2D8E', desc: 'Premium prestige' },
  { name: 'Monochrome',         gold: 'var(--text)', burg: 'var(--dim)', desc: 'Clean minimal' },
];

var FONT_OPTIONS = [
  { id: 'bebas',   label: 'Bebas Neue',       sample: 'SEEWHY LIVE' },
  { id: 'barlow',  label: 'Barlow Condensed',  sample: 'SEEWHY LIVE' },
  { id: 'mono',    label: 'DM Mono',           sample: 'SEEWHY LIVE' },
];

var OVERLAY_OPTS = [
  { key: 'showScoreBar',  label: 'Score Bar in FADES' },
  { key: 'showViewers',   label: 'Viewer Count HUD' },
  { key: 'showLowerThirds', label: 'Lower Thirds on Stage' },
  { key: 'showTimer',     label: 'Countdown Timer' },
  { key: 'showReactions', label: 'Gift Reactions' },
];

var FONT_FAMILIES = {
  bebas:  "'Bebas Neue',sans-serif",
  barlow: "'Barlow Condensed',sans-serif",
  mono:   "'DM Mono',monospace",
};

export default function BrandingTab({ branding, setBranding, isLive, streamInfo }) {
  var [tab, setTab] = useState('theme');
  var [logoUrl, setLogoUrl] = useState('');
  var [logoFile, setLogoFile] = useState(null);
  var [logoUploading, setLogoUploading] = useState(false);
  var [cssCopied, setCssCopied] = useState(false);
  var cssTimerRef = useRef(null);

  useEffect(function() {
    return function() { if (cssTimerRef.current) clearTimeout(cssTimerRef.current); };
  }, []);

  var copyCssVars = function() {
    var g = branding.gold || 'var(--gold)';
    var b = branding.burg || '#800020';
    var css = ':root {\n  --sw-gold: ' + g + ';\n  --sw-burg: ' + b + ';\n  --sw-bg: var(--bg);\n  --sw-text: var(--text);\n  --sw-teal: var(--gold);\n  --sw-muted: var(--muted);\n}';
    if (navigator.clipboard) {
      navigator.clipboard.writeText(css).then(function() {
        setCssCopied(true);
        if (cssTimerRef.current) clearTimeout(cssTimerRef.current);
        cssTimerRef.current = setTimeout(function() { setCssCopied(false); }, 2000);
      }).catch(function() {});
    }
  }

  var gold = branding.gold || 'var(--gold)';
  var burg = branding.burg || '#800020';
  var font = branding.font || 'bebas';
  var ff   = FONT_FAMILIES[font] || FONT_FAMILIES.bebas;

  var update = function(key, value) {
    setBranding(function(prev) { return Object.assign({}, prev, { [key]: value }); });
  }

  var applyPreset = function(p) {
    setBranding(function(prev) { return Object.assign({}, prev, { gold: p.gold, burg: p.burg }); });
  }

  var getToggle = function(key) {
    return branding[key] !== false;
  }

  var handleLogoUpload = function(e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setBranding(function(prev) { return prev; });
      return;
    }
    setLogoUploading(true);
    var reader = new FileReader();
    reader.onload = function(ev) {
      setLogoUrl(ev.target.result);
      setLogoFile(file.name);
      setLogoUploading(false);
      setBranding(function(prev) { return Object.assign({}, prev, { logoUrl: ev.target.result }); });
    };
    reader.readAsDataURL(file);
  }

  var TABS = [['theme', '🎨 THEME'], ['options', '⚙ OPTIONS'], ['preview', '👁 PREVIEW']];

  return (
    <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: 430 }}>

      {/* Header */}
      <div style={{ background: 'linear-gradient(135deg,rgba(var(--gold-rgb),.1),rgba(128,0,32,.1))', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 10, padding: '10px 14px' }}>
        <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 14, color: 'var(--gold-ink)', letterSpacing: 1.5 }}>🎨 BRANDING SYSTEM</div>
        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)' }}>Washington Classic × Domino Entertainment × VibeN'Bones</div>
      </div>

      {/* Sub-tabs */}
      <div style={{ display: 'flex', gap: 4, background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 8, padding: 3 }}>
        {TABS.map(function(t) {
          var active = tab === t[0];
          return (
            <button key={t[0]} onClick={function() { setTab(t[0]); }}
              style={{ flex: 1, padding: '7px 0', background: active ? 'rgba(var(--gold-rgb),.12)' : 'transparent', border: 'none', borderRadius: 6, color: active ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer', letterSpacing: 1 }}>
              {t[1]}
            </button>
          );
        })}
      </div>

      {/* ── THEME ── */}
      {tab === 'theme' && (
        <>
          {/* Color presets */}
          <div style={{ background: 'rgba(var(--surf-rgb),.7)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 8 }}>PRESETS</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              {PRESETS.map(function(p) {
                var isActive = gold === p.gold && burg === p.burg;
                return (
                  <button key={p.name} onClick={function() { applyPreset(p); }}
                    style={{ background: isActive ? 'rgba(var(--gold-rgb),.1)' : 'rgba(var(--bg-rgb),.7)', border: '1px solid ' + (isActive ? 'color-mix(in srgb,' + p.gold + ' 53%,transparent)' : 'var(--dim)'), borderRadius: 8, padding: '8px 10px', cursor: 'pointer', textAlign: 'left', display: 'flex', gap: 8, alignItems: 'center' }}>
                    <div style={{ width: 28, height: 28, borderRadius: 6, background: 'linear-gradient(135deg,' + p.gold + ',' + p.burg + ')', flexShrink: 0 }} />
                    <div>
                      <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, color: isActive ? p.gold : 'var(--text)', lineHeight: 1.2 }}>{p.name}</div>
                      <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)' }}>{p.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom color pickers */}
          <div style={{ background: 'rgba(var(--surf-rgb),.7)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 10 }}>CUSTOM COLORS</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {[['gold', 'Primary Gold', gold], ['burg', 'Accent Burgundy', burg]].map(function(row) {
                return (
                  <div key={row[0]} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 32, height: 32, borderRadius: 7, background: row[2], border: '2px solid rgba(var(--ink-rgb),.1)', flexShrink: 0 }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: 'var(--text)' }}>{row[1]}</div>
                      <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)' }}>{row[2].toUpperCase()}</div>
                    </div>
                    <input type="color" value={row[2]}
                      onChange={function(e) { update(row[0], e.target.value); }}
                      style={{ width: 36, height: 36, padding: 2, background: 'none', border: '1px solid var(--dim)', borderRadius: 7, cursor: 'pointer' }}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Font selection */}
          <div style={{ background: 'rgba(var(--surf-rgb),.7)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 8 }}>DISPLAY FONT</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {FONT_OPTIONS.map(function(fo) {
                var active = font === fo.id;
                return (
                  <button key={fo.id} onClick={function() { update('font', fo.id); }}
                    style={{ background: active ? 'rgba(var(--gold-rgb),.1)' : 'rgba(var(--bg-rgb),.6)', border: '1px solid ' + (active ? 'color-mix(in srgb,' + gold + ' 40%,transparent)' : 'var(--dim)'), borderRadius: 7, padding: '8px 12px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontFamily: FONT_FAMILIES[fo.id], fontSize: 15, color: active ? gold : 'var(--text)', letterSpacing: active ? 3 : 1 }}>{fo.sample}</span>
                    <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: active ? gold : 'var(--muted)' }}>{fo.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Brand logo upload */}
          <div style={{ background: 'rgba(var(--surf-rgb),.7)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 8 }}>BRAND LOGO</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 64, height: 64, borderRadius: 12, border: '2px dashed ' + (logoUrl ? gold : 'var(--dim)'), background: 'rgba(var(--bg-rgb),.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
                {logoUrl ? (
                  <img src={logoUrl} alt="logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                ) : (
                  <span style={{ fontSize: 22, opacity: 0.4 }}>🖼</span>
                )}
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ display: 'inline-block', background: 'rgba(var(--gold-rgb),.12)', border: '1px solid ' + 'color-mix(in srgb,' + gold + ' 33%,transparent)', borderRadius: 7, padding: '6px 12px', color: gold, fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer' }}>
                  {logoUploading ? '⏳ UPLOADING...' : logoFile ? '✓ CHANGE' : '📁 UPLOAD'}
                  <input type="file" accept="image/*" onChange={handleLogoUpload} style={{ display: 'none' }} />
                </label>
                {logoFile && <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{logoFile}</div>}
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--dim)', marginTop: logoFile ? 2 : 4 }}>PNG · SVG · max 2 MB</div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ── OPTIONS ── */}
      {tab === 'options' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {OVERLAY_OPTS.map(function(opt) {
            var on = getToggle(opt.key);
            return (
              <div key={opt.key} style={{ background: on ? 'rgba(var(--gold-rgb),.04)' : 'rgba(var(--surf-rgb),.5)', border: '1px solid ' + (on ? 'color-mix(in srgb,' + gold + ' 15%,transparent)' : 'var(--dim)'), borderRadius: 10, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: on ? 'var(--text)' : 'var(--muted)' }}>{opt.label}</div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: on ? gold : 'var(--dim)', letterSpacing: 1 }}>{on ? 'ENABLED' : 'HIDDEN'}</div>
                </div>
                <div onClick={function() { update(opt.key, !on); }}
                  style={{ width: 36, height: 20, borderRadius: 999, background: on ? 'color-mix(in srgb,' + gold + ' 80%,transparent)' : 'var(--dim)', position: 'relative', cursor: 'pointer', transition: 'background .2s', flexShrink: 0 }}>
                  <div style={{ position: 'absolute', top: 3, left: on ? 18 : 3, width: 14, height: 14, borderRadius: '50%', background: on ? 'var(--bg)' : 'var(--muted)', transition: 'left .18s' }} />
                </div>
              </div>
            );
          })}

          {/* Overlay opacity */}
          <div style={{ background: 'rgba(var(--surf-rgb),.7)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1 }}>OVERLAY OPACITY</div>
              <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 14, color: gold }}>{Math.floor((branding.overlayOpacity || 0.85) * 100)}%</div>
            </div>
            <input type="range" min={0} max={100} value={Math.floor((branding.overlayOpacity || 0.85) * 100)}
              onChange={function(e) { update('overlayOpacity', parseInt(e.target.value) / 100); }}
              style={{ width: '100%', accentColor: gold }}
            />
          </div>
        </div>
      )}

      {/* ── PREVIEW ── */}
      {tab === 'preview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* Live badge */}
          {isLive && (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: '#FF1A3C', letterSpacing: 1.2, background: 'rgba(255,26,60,.1)', border: '1px solid rgba(255,26,60,.3)', borderRadius: 6, padding: '3px 8px' }}>● LIVE PREVIEW</span>
            </div>
          )}
          {/* Stream preview card */}
          <div style={{ background: 'var(--bg)', border: '2px solid ' + 'color-mix(in srgb,' + gold + ' 27%,transparent)', borderRadius: 12, overflow: 'hidden' }}>
            {/* Stream header */}
            <div style={{ background: 'linear-gradient(135deg,' + 'color-mix(in srgb,' + burg + ' 13%,transparent),' + 'color-mix(in srgb,' + gold + ' 7%,transparent))', padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 8, borderBottom: '1px solid ' + 'color-mix(in srgb,' + gold + ' 13%,transparent)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1 }}>
                {(logoUrl || (branding && branding.logoUrl)) && (
                  <img src={logoUrl || branding.logoUrl} alt="logo" style={{ width: 22, height: 22, borderRadius: 4, objectFit: 'contain' }} />
                )}
                <div>
                  <span style={{ fontFamily: ff, fontSize: 16, color: gold, letterSpacing: 1.5 }}>{(streamInfo && streamInfo.title) ? streamInfo.title : 'SeeWhy LIVE'}</span>
                  {isLive && streamInfo && streamInfo.category ? <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', letterSpacing: 1, marginLeft: 6 }}>{streamInfo.category.toUpperCase()}</span> : null}
                </div>
                {isLive && <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: '#FF1A3C', letterSpacing: 1 }}>● LIVE</span>}
              </div>
              <div style={{ background: burg, borderRadius: 4, padding: '2px 8px', fontFamily: "'DM Mono',monospace", fontSize: 8, color: gold, letterSpacing: 1.2 }}>● LIVE</div>
              {getToggle('showViewers') && <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'color-mix(in srgb,' + gold + ' 80%,transparent)' }}>👁 2,847</div>}
            </div>
            {/* Stage area */}
            <div style={{ padding: 14, display: 'flex', gap: 6 }}>
              {[1, 2, 3, 4].map(function(n) {
                return (
                  <div key={n} style={{ flex: 1, aspectRatio: '1', borderRadius: 8, background: 'linear-gradient(135deg,' + 'color-mix(in srgb,' + burg + ' 20%,transparent),' + 'color-mix(in srgb,' + gold + ' 9%,transparent))', border: '1px solid ' + 'color-mix(in srgb,' + gold + ' 13%,transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 3 }}>
                    <div style={{ width: 22, height: 22, borderRadius: '50%', background: 'color-mix(in srgb,' + gold + ' 20%,transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10 }}>🎲</div>
                    {getToggle('showLowerThirds') && (
                      <div style={{ background: 'rgba(0,0,0,.7)', borderRadius: 3, padding: '1px 4px', borderLeft: '2px solid ' + gold }}>
                        <div style={{ fontFamily: ff, fontSize: 6, color: gold, letterSpacing: 1 }}>PLAYER {n}</div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {/* Score bar */}
            {getToggle('showScoreBar') && (
              <div style={{ background: 'rgba(0,0,0,.5)', padding: '5px 14px', display: 'flex', alignItems: 'center', gap: 8, borderTop: '1px solid ' + 'color-mix(in srgb,' + gold + ' 13%,transparent)' }}>
                <span style={{ fontFamily: ff, fontSize: 13, color: '#00FFFF' }}>ALPHA 3</span>
                <div style={{ flex: 1, height: 3, background: 'var(--dim)', borderRadius: 2, overflow: 'hidden', display: 'flex' }}>
                  <div style={{ width: '60%', background: gold }} />
                  <div style={{ flex: 1, background: '#FF0040' }} />
                </div>
                <span style={{ fontFamily: ff, fontSize: 13, color: '#FF0040' }}>2 OMEGA</span>
              </div>
            )}
            {/* Banner */}
            {getToggle('showTimer') && (
              <div style={{ background: 'color-mix(in srgb,' + burg + ' 93%,transparent)', padding: '4px 14px', textAlign: 'center', borderTop: '1px solid ' + 'color-mix(in srgb,' + gold + ' 20%,transparent)' }}>
                <span style={{ fontFamily: ff, fontSize: 10, color: gold, letterSpacing: 2 }}>STARTING IN 02:47</span>
              </div>
            )}
          </div>

          {/* Color swatch strip */}
          <div style={{ background: 'rgba(var(--surf-rgb),.7)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2 }}>ACTIVE PALETTE</div>
              <button onClick={copyCssVars}
                style={{ background: cssCopied ? 'rgba(var(--gold-rgb),.15)' : 'rgba(18,137,124,.1)', border: '1px solid ' + (cssCopied ? 'rgba(var(--gold-rgb),.4)' : 'rgba(18,137,124,.3)'), borderRadius: 6, padding: '3px 10px', color: cssCopied ? 'var(--gold)' : 'var(--gold)', fontFamily: "'DM Mono',monospace", fontSize: 8, cursor: 'pointer', letterSpacing: 1 }}>
                {cssCopied ? '✓ COPIED' : '&#x7B;&#x7D; CSS VARS'}
              </button>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {[gold, burg, 'color-mix(in srgb,' + gold + ' 33%,transparent)', 'color-mix(in srgb,' + burg + ' 20%,transparent)'].map(function(c, i) {
                var labels = ['Primary', 'Accent', 'Tint', 'Shade'];
                return (
                  <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'center' }}>
                    <div style={{ width: '100%', height: 32, borderRadius: 6, background: c, border: '1px solid rgba(var(--ink-rgb),.08)' }} />
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6, color: 'var(--muted)' }}>{labels[i]}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
