import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import UnifiedChatCard from './UnifiedChatCard.jsx';
import SwSelect from './SwSelect.jsx';

var PPV_PRICE_USD = 4.99;
var CREATOR_SPLIT = 0.90;
var PREVIEW_SECONDS = 120;
var SITE_ORIGIN = (typeof window !== 'undefined' && window.location) ? window.location.origin : 'https://seewhylive.online';

// <iframe> snippet for the player at `src` (already holding ?t= when signed).
function embedIframe(src, o) {
  var extra = [];
  if (o.latency) extra.push('latency=low');
  if (o.sound) extra.push('muted=0');
  if (extra.length) src += (src.indexOf('?') >= 0 ? '&' : '?') + extra.join('&');
  return '<iframe src="' + src + '" width="640" height="360" frameborder="0" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>';
}

var _lbl = { fontFamily: "'Barlow Condensed',sans-serif", fontSize: 13, color: 'var(--muted)' };
var _inp = { background: 'rgba(0,0,0,.35)', border: '1px solid rgba(var(--ink-rgb),.12)', borderRadius: 6, color: 'var(--text)', fontFamily: "'DM Mono',monospace", fontSize: 13, padding: '8px 10px', outline: 'none', boxSizing: 'border-box' };

// Signed watch links: the only way outsiders can watch a private, paid or
// subscribers-only room (and a way to share any room with an expiry).
function WatchLinkCard({ roomId }) {
  var hoursS = useState('24'); var hours = hoursS[0]; var setHours = hoursS[1];
  var siteS = useState(''); var site = siteS[0]; var setSite = siteS[1];
  var lowS = useState(false); var low = lowS[0]; var setLow = lowS[1];
  var busyS = useState(false); var busy = busyS[0]; var setBusy = busyS[1];
  var linkS = useState(null); var link = linkS[0]; var setLink = linkS[1];
  var msgS = useState(''); var msg = msgS[0]; var setMsg = msgS[1];

  function call(path, body) {
    return fetch(path, { method: 'POST', headers: _authHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify(body) })
      .then(function(r) { return r.json().then(function(j) { if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j; }); });
  }
  function create() {
    setBusy(true); setMsg('');
    call('/api/embed/token', { roomId: roomId, hours: parseInt(hours, 10), origin: site.trim() || undefined })
      .then(function(j) { setLink(j); })
      .catch(function(e) { setMsg(e.message); })
      .then(function() { setBusy(false); });
  }
  function revoke() {
    if (!window.confirm('Stop every watch link made for this room so far?')) return;
    call('/api/embed/revoke', { roomId: roomId })
      .then(function() { setLink(null); setMsg('All earlier links stopped working.'); })
      .catch(function(e) { setMsg(e.message); });
  }
  var code = link ? embedIframe(SITE_ORIGIN + link.embedPath, { latency: low }) : '';
  var btn = { fontFamily: "'Bebas Neue',sans-serif", fontSize: 15, letterSpacing: 1.2, border: 'none', borderRadius: 6, padding: '9px 18px', cursor: 'pointer' };
  return (
    <div data-testid="watch-link-card" style={{ marginBottom: 24, padding: 16, border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 8, background: 'rgba(var(--gold-rgb),.04)' }}>
      <h3 style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, letterSpacing: 1.2, color: 'var(--text)', margin: '0 0 4px 0' }}>SIGNED WATCH LINK</h3>
      <div style={Object.assign({}, _lbl, { marginBottom: 12 })}>Lets people outside the app watch, even when the room is private, paid or subscribers-only. Anyone with the link can watch until it expires.</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 10 }}>
        <label style={_lbl}>Expires after{' '}
          <SwSelect data-testid="watch-link-hours" value={hours} onChange={function(e) { setHours(e.target.value); }} style={_inp}>
            <option value="3">3 hours</option>
            <option value="24">1 day</option>
            <option value="168">7 days</option>
            <option value="720">30 days</option>
          </SwSelect>
        </label>
        <input data-testid="watch-link-site" placeholder="Only on this site (optional): https://yoursite.com" value={site} onChange={function(e) { setSite(e.target.value); }} style={Object.assign({}, _inp, { flex: '1 1 260px' })} />
        <label style={Object.assign({}, _lbl, { display: 'flex', alignItems: 'center', gap: 6 })}>
          <input type="checkbox" checked={low} onChange={function(e) { setLow(e.target.checked); }} /> Low latency (WebRTC)
        </label>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button data-testid="watch-link-create" disabled={busy} onClick={create} style={Object.assign({}, btn, { color: 'var(--on-gold)', background: 'var(--gold)' })}>{busy ? 'CREATING…' : 'CREATE LINK'}</button>
        <button data-testid="watch-link-revoke" onClick={revoke} style={Object.assign({}, btn, { color: '#FF1A3C', background: 'transparent', border: '1px solid rgba(255,26,60,.4)' })}>STOP ALL LINKS</button>
      </div>
      {msg && <div data-testid="watch-link-msg" style={Object.assign({}, _lbl, { marginTop: 10, color: 'var(--gold-hi)' })}>{msg}</div>}
      {link && (
        <div style={{ marginTop: 12 }}>
          <div style={Object.assign({}, _lbl, { marginBottom: 6 })}>
            Expires {new Date(link.expiresAt).toLocaleString()}{link.origin ? ' · only on ' + link.origin : ''}
          </div>
          <textarea data-testid="watch-link-code" readOnly value={code} rows={3} style={Object.assign({}, _inp, { width: '100%', resize: 'none', marginBottom: 8 })} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button onClick={function() { navigator.clipboard.writeText(code).catch(function() {}); }} style={Object.assign({}, btn, { color: 'var(--on-gold)', background: 'var(--gold)' })}>COPY EMBED CODE</button>
            <button onClick={function() { navigator.clipboard.writeText(SITE_ORIGIN + link.embedPath).catch(function() {}); }} style={Object.assign({}, btn, { color: 'var(--gold-ink)', background: 'rgba(var(--gold-rgb),.12)', border: '1px solid rgba(var(--gold-rgb),.35)' })}>COPY LINK</button>
          </div>
        </div>
      )}
    </div>
  );
}

// Tip jar: a small page any site can frame (/tipjar/<username>). Tips go
// through Stripe with the same 90/10 split as tips in a room.
export function tipJarCode(url, o) {
  var q = [];
  if (o.theme === 'light') q.push('theme=light');
  if (o.compact) q.push('compact=1');
  if (o.amounts) q.push('amounts=' + encodeURIComponent(o.amounts));
  var src = url + (q.length ? (url.indexOf('?') >= 0 ? '&' : '?') + q.join('&') : '');
  return '<iframe src="' + src + '" width="380" height="' + (o.compact ? 250 : 440) + '" frameborder="0" title="Tip jar" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"></iframe>';
}

export function TipJarCard() {
  var infoS = useState(null); var info = infoS[0]; var setInfo = infoS[1];
  var themeS = useState('dark'); var theme = themeS[0]; var setTheme = themeS[1];
  var compactS = useState(false); var compact = compactS[0]; var setCompact = compactS[1];
  var amountsS = useState(''); var amounts = amountsS[0]; var setAmounts = amountsS[1];
  var copiedS = useState(''); var copied = copiedS[0]; var setCopied = copiedS[1];
  useEffect(function() {
    var alive = true;
    fetch('/api/tipjar/me/link', { headers: _authHeaders() }).then(function(r) { return r.ok ? r.json() : null; })
      .then(function(j) { if (alive) setInfo(j || { username: null }); }).catch(function() { if (alive) setInfo({ username: null }); });
    return function() { alive = false; };
  }, []);
  if (!info) return null;
  var btn = { fontFamily: "'Bebas Neue',sans-serif", fontSize: 14, letterSpacing: 1.5, borderRadius: 6, padding: '8px 14px', cursor: 'pointer', border: '1px solid rgba(var(--gold-rgb),.35)', background: 'rgba(var(--gold-rgb),.12)', color: 'var(--gold-ink)', minHeight: 36 };
  var code = info.url ? tipJarCode(info.url, { theme: theme, compact: compact, amounts: amounts.replace(/[^0-9.,]/g, '') }) : '';
  function copy(what, text) {
    try { navigator.clipboard.writeText(text).then(function() { setCopied(what); setTimeout(function() { setCopied(''); }, 1800); }); } catch (e) {}
  }
  return (
    <div data-testid="tipjar-card" style={{ marginBottom: 24, padding: 16, border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 8, background: 'rgba(var(--gold-rgb),.04)' }}>
      <h3 style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, letterSpacing: 1.2, color: 'var(--text)', margin: '0 0 4px 0' }}>TIP JAR</h3>
      <div style={Object.assign({}, _lbl, { marginBottom: 12 })}>
        Put a tip jar on your site, link page or a room on another service. Payment opens on Stripe in a new tab; 90% goes to you, and each tip shows up in your earnings, your overlay and your tip.received webhook.
      </div>
      {!info.username && <div data-testid="tipjar-nousername" style={_lbl}>Set a username on your profile to get a tip jar link.</div>}
      {info.username && (
        <div>
          {!info.open && <div data-testid="tipjar-closed" style={Object.assign({}, _lbl, { color: 'var(--gold-hi)', marginBottom: 10 })}>Connect Stripe payouts first. Until then the tip jar shows, but tips aren't open.</div>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 10 }}>
            <SwSelect data-testid="tipjar-theme" aria-label="Tip jar theme" value={theme} onChange={function(e) { setTheme(e.target.value); }} style={_inp}>
              <option value="dark">Dark</option>
              <option value="light">Light</option>
            </SwSelect>
            <label style={Object.assign({}, _lbl, { display: 'flex', alignItems: 'center', gap: 6 })}>
              <input type="checkbox" data-testid="tipjar-compact" checked={compact} onChange={function(e) { setCompact(e.target.checked); }} /> Compact
            </label>
            <input data-testid="tipjar-amounts" aria-label="Preset amounts in dollars" placeholder="Amounts, e.g. 3,5,10,20" value={amounts} onChange={function(e) { setAmounts(e.target.value); }} style={Object.assign({}, _inp, { flex: '1 1 180px' })} />
          </div>
          <textarea data-testid="tipjar-code" readOnly value={code} rows={4} aria-label="Tip jar embed code" style={Object.assign({}, _inp, { width: '100%', resize: 'none', marginBottom: 8 })} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button data-testid="tipjar-copy-code" style={btn} onClick={function() { copy('code', code); }}>{copied === 'code' ? 'COPIED ✓' : 'COPY EMBED CODE'}</button>
            <button data-testid="tipjar-copy-link" style={btn} onClick={function() { copy('link', info.url); }}>{copied === 'link' ? 'COPIED ✓' : 'COPY LINK'}</button>
            <a data-testid="tipjar-preview" href={info.url + (theme === 'light' ? (info.url.indexOf('?') >= 0 ? '&' : '?') + 'theme=light' : '')} target="_blank" rel="noopener noreferrer" style={Object.assign({}, btn, { textDecoration: 'none', display: 'inline-flex', alignItems: 'center' })}>PREVIEW ↗</a>
          </div>
        </div>
      )}
    </div>
  );
}

function _authHeaders(extra) {
  var tok = localStorage.getItem('sw_token') || '';
  var h = tok ? { 'Authorization': 'Bearer ' + tok } : {};
  return Object.assign(h, extra || {});
}

function PaywallForm({ onUnlock, roomId, addToast, ppvPriceCents }) {
  var processingState = useState(false);
  var processing = processingState[0];
  var setProcessing = processingState[1];
  var errorState = useState(null);
  var error = errorState[0];
  var setError = errorState[1];

  var actualCents = ppvPriceCents && ppvPriceCents > 0 ? ppvPriceCents : 499;
  var creatorCents = Math.floor(actualCents * CREATOR_SPLIT);
  var creatorAmt = (creatorCents / 100).toFixed(2);

  var handleSubmit = async function(e) {
    e.preventDefault();
    setProcessing(true);
    setError(null);

    try {
      var res = await fetch('/api/ppv/create', {
        method: 'POST',
        headers: _authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ streamId: roomId, priceCents: actualCents })
      });
      if (!res.ok) { var errD = await res.json(); throw new Error((errD && errD.error) || 'Payment initiation failed'); }
      var data = await res.json();
      if (!data || !data.token) throw new Error('Access token not returned');

      var verifyRes = await fetch('/api/ppv/verify', {
        method: 'POST',
        headers: _authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ token: data.token, streamId: roomId })
      });
      if (!verifyRes.ok) { var errV = await verifyRes.json(); throw new Error((errV && errV.error) || 'Payment verification failed'); }
      var verifyData = await verifyRes.json();
      if (!verifyData || !verifyData.valid) throw new Error('Payment verification failed');

      onUnlock(data.token);
    } catch (err) {
      setError(err.message);
      setProcessing(false);
    }
  }

  return (
    <form
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        padding: '28px 24px',
        background: 'rgba(var(--surf-rgb),.95)',
        border: '1px solid rgba(var(--ink-rgb),.07)',
        borderRadius: '10px',
        width: '100%',
        maxWidth: '380px',
        margin: '0 auto',
        boxSizing: 'border-box'
      }}
      onSubmit={handleSubmit}
    >
      <div
        style={{
          fontFamily: "'Bebas Neue',sans-serif",
          fontSize: '22px',
          letterSpacing: '1.2px',
          color: 'var(--text)',
          textAlign: 'center'
        }}
      >
        UNLOCK FULL STREAM
      </div>
      <div
        style={{
          fontFamily: "'Bebas Neue',sans-serif",
          fontSize: '36px',
          color: 'var(--gold-hi)',
          textAlign: 'center',
          letterSpacing: '1px'
        }}
      >
        ${(actualCents / 100).toFixed(2)}
      </div>
      <div
        style={{
          fontFamily: "'Barlow Condensed',sans-serif",
          fontSize: '13px',
          color: 'var(--muted)',
          textAlign: 'center'
        }}
      >
        Creator receives: ${creatorAmt} (90%)
      </div>
      {error && (
        <div
          style={{
            fontFamily: "'Barlow Condensed',sans-serif",
            fontSize: '13px',
            color: '#ff6b6b',
            background: 'rgba(255,0,0,.08)',
            border: '1px solid rgba(255,0,0,.2)',
            borderRadius: '5px',
            padding: '8px 12px',
            textAlign: 'center'
          }}
        >
          {error}
        </div>
      )}
      <button
        type="submit"
        disabled={processing}
        style={{
          fontFamily: "'Bebas Neue',sans-serif",
          fontSize: '17px',
          letterSpacing: '1.2px',
          color: 'var(--on-gold)',
          background: processing ? 'var(--muted)' : 'var(--gold-hi)',
          border: 'none',
          borderRadius: '6px',
          padding: '12px 0',
          cursor: processing ? 'not-allowed' : 'pointer',
          width: '100%',
          transition: 'background .2s'
        }}
      >
        {processing ? 'Processing...' : 'UNLOCK NOW'}
      </button>
    </form>
  );
}

export default function EmbedTab({ roomId, ppvToken, setPpvToken, isLive, ppvEnabled, ppvPrice }) {
  var videoRef = useRef(null);
  var hlsRef = useRef(null);
  var showPaywallState = useState(false);
  var showPaywall = showPaywallState[0];
  var setShowPaywall = showPaywallState[1];
  var previewTimerState = useState(PREVIEW_SECONDS);
  var previewTimer = previewTimerState[0];
  var setPreviewTimer = previewTimerState[1];
  var previewExpiredState = useState(false);
  var previewExpired = previewExpiredState[0];
  var setPreviewExpired = previewExpiredState[1];
  var playerReadyState = useState(false);
  var setPlayerReady = playerReadyState[1];
  var embedCodeState = useState('');
  var embedCode = embedCodeState[0];
  var setEmbedCode = embedCodeState[1];
  var hlsErrorState = useState(false);
  var hlsError = hlsErrorState[0];
  var setHlsError = hlsErrorState[1];
  var retryingState = useState(false);
  var retrying = retryingState[0];
  var setRetrying = retryingState[1];
  var retryTimerRef = useRef(null);
  var previewTimerRef = useRef(PREVIEW_SECONDS);
  var retryKeyState = useState(0);
  var retryKey = retryKeyState[0];
  var setRetryKey = retryKeyState[1];

  // Token is passed as a request header (xhrSetup below) — never in the URL
  // so it is not written to CDN access logs or Referer headers.
  // MediaMTX remuxes every room's program feed to /hls/live/<roomId>/ (fMP4,
  // standard HLS — see deploy/mediamtx.yml). Same origin as the app.
  var HLS_ORIGIN = (typeof window !== 'undefined' && window.location) ? window.location.origin : 'https://seewhylive.online';
  var HLS_URL = HLS_ORIGIN + '/hls/live/' + roomId + '/index.m3u8';

  useEffect(function() {
    if (!isLive) return;
    if (!Hls.isSupported() && videoRef.current) {
      videoRef.current.src = HLS_URL;
      setPlayerReady(true);
      return;
    }
    var hlsCfg = { enableWorker: true, lowLatencyMode: false };
    // Private, paid and subscribers-only rooms: nginx asks the backend
    // (/api/hls/authorize) and lets the host and signed-in viewers in the
    // room through on their JWT.
    var _jwt = localStorage.getItem('sw_token') || '';
    var _tok = ppvToken;
    hlsCfg.xhrSetup = function(xhr) {
      if (_jwt) xhr.setRequestHeader('Authorization', 'Bearer ' + _jwt);
      if (_tok) xhr.setRequestHeader('X-PPV-Token', _tok);
    };
    var hls = new Hls(hlsCfg);
    hlsRef.current = hls;
    hls.loadSource(HLS_URL);
    if (videoRef.current) {
      hls.attachMedia(videoRef.current);
      hls.on(Hls.Events.MANIFEST_PARSED, function() {
        setPlayerReady(true);
        if (videoRef.current) videoRef.current.play().catch(function() {});
      });
      hls.on(Hls.Events.ERROR, function(event, data) {
        if (data.fatal) {
          setHlsError(true);
          setRetrying(true);
          hls.destroy();
          retryTimerRef.current = setTimeout(function() {
            setHlsError(false);
            setRetrying(false);
            // Bumping retryKey triggers the effect to re-run, creating a new hls instance.
            setRetryKey(function(k) { return k + 1; });
          }, 4000);
        }
      });
    }
    return function() { hls.destroy(); if (retryTimerRef.current) clearTimeout(retryTimerRef.current); };
  }, [isLive, ppvToken, retryKey, roomId]);

  useEffect(function() {
    if (ppvToken || !isLive || !ppvEnabled) return;
    previewTimerRef.current = PREVIEW_SECONDS;
    var interval = setInterval(function() {
      previewTimerRef.current -= 1;
      setPreviewTimer(previewTimerRef.current);
      if (previewTimerRef.current <= 0) {
        clearInterval(interval);
        setPreviewExpired(true);
        setShowPaywall(true);
        if (hlsRef.current) hlsRef.current.stopLoad();
      }
    }, 1000);
    return function() { clearInterval(interval); };
  }, [ppvToken, isLive, ppvEnabled]);

  useEffect(function() {
    setEmbedCode(embedIframe(SITE_ORIGIN + '/embed/' + roomId, {}));
  }, [roomId]);

  var handleUnlock = function(token) {
    setPpvToken(token);
    setShowPaywall(false);
    setPreviewExpired(false);
  }

  return (
    <div
      style={{
        padding: '20px',
        minHeight: '100%',
        background: 'var(--bg)',
        boxSizing: 'border-box'
      }}
    >
      <div
        style={{
          background: 'rgba(var(--surf-rgb),.8)',
          border: '1px solid rgba(var(--ink-rgb),.07)',
          borderRadius: '12px',
          padding: '24px',
          backdropFilter: 'blur(12px)'
        }}
      >
        <h2
          style={{
            fontFamily: "'Bebas Neue',sans-serif",
            fontSize: '26px',
            letterSpacing: '1.5px',
            color: 'var(--text)',
            margin: '0 0 20px 0'
          }}
        >
          EMBEDDED PLAYER
        </h2>

        <div
          style={{
            width: '100%',
            marginBottom: '24px',
            borderRadius: '8px',
            overflow: 'hidden'
          }}
        >
          {!isLive && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                height: '200px',
                background: 'rgba(0,0,0,.4)',
                border: '1px solid rgba(var(--ink-rgb),.07)',
                borderRadius: '8px',
                gap: '8px'
              }}
            >
              <div
                style={{
                  fontFamily: "'Bebas Neue',sans-serif",
                  fontSize: '22px',
                  letterSpacing: '1.2px',
                  color: 'var(--text)'
                }}
              >
                Stream Offline
              </div>
              <div
                style={{
                  fontFamily: "'Barlow Condensed',sans-serif",
                  fontSize: '14px',
                  color: 'var(--muted)'
                }}
              >
                Go live to begin streaming
              </div>
            </div>
          )}

          {isLive && (
            <div style={{ position: 'relative' }}>
              <video
                ref={videoRef}
                controls={!showPaywall}
                autoPlay
                playsInline
                style={{ width: '100%', maxHeight: 360, background: 'var(--bg)', display: 'block' }}
              />

              {!ppvToken && !previewExpired && isLive && ppvEnabled && (
                <div
                  style={{
                    position: 'absolute',
                    top: '10px',
                    right: '12px',
                    fontFamily: "'DM Mono',monospace",
                    fontSize: '12px',
                    color: 'var(--gold-hi)',
                    background: 'rgba(0,0,0,.65)',
                    padding: '4px 10px',
                    borderRadius: '4px',
                    pointerEvents: 'none'
                  }}
                >
                  Preview: {previewTimer}s remaining
                </div>
              )}

              {hlsError && (
                <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'rgba(var(--bg-rgb),.9)', gap: 10 }}>
                  <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, letterSpacing: 1.2, color: '#FF1A3C' }}>STREAM ERROR</div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--muted)' }}>{retrying ? 'Reconnecting...' : 'Connection lost'}</div>
                  {retrying && <div style={{ width: 40, height: 4, background: 'var(--dim)', borderRadius: 2, overflow: 'hidden' }}><div style={{ height: '100%', background: 'var(--gold)', borderRadius: 2, animation: 'none', width: '60%' }} /></div>}
                </div>
              )}

              {showPaywall && !ppvToken && ppvEnabled && (
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'rgba(var(--bg-rgb),.85)',
                    backdropFilter: 'blur(6px)',
                    padding: '20px',
                    boxSizing: 'border-box'
                  }}
                >
                  <PaywallForm onUnlock={handleUnlock} roomId={roomId} ppvPriceCents={ppvPrice} />
                </div>
              )}
            </div>
          )}
        </div>

        <div style={{ marginBottom: '24px' }}>
          <h3
            style={{
              fontFamily: "'Bebas Neue',sans-serif",
              fontSize: '18px',
              letterSpacing: '1.2px',
              color: 'var(--text)',
              margin: '0 0 10px 0'
            }}
          >
            EMBED CODE
          </h3>
          <div style={Object.assign({}, _lbl, { marginBottom: 8 })}>Works for public rooms. For private, paid or subscribers-only rooms, use a signed watch link below.</div>
          <textarea
            readOnly
            value={embedCode}
            rows={3}
            style={{
              width: '100%',
              background: 'rgba(0,0,0,.35)',
              border: '1px solid rgba(var(--ink-rgb),.07)',
              borderRadius: '6px',
              color: 'var(--text)',
              fontFamily: "'DM Mono',monospace",
              fontSize: '13px',
              padding: '10px 12px',
              resize: 'none',
              boxSizing: 'border-box',
              outline: 'none',
              marginBottom: '10px'
            }}
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={function() { navigator.clipboard.writeText(embedCode).then(function() {}).catch(function() {}); }}
              style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: '15px', letterSpacing: '1.2px', color: 'var(--on-gold)', background: 'var(--gold)', border: 'none', borderRadius: '6px', padding: '10px 22px', cursor: 'pointer' }}>
              COPY EMBED CODE
            </button>
            <button
              onClick={function() {
                var url = SITE_ORIGIN + '/embed/' + roomId;
                if (navigator.share) {
                  navigator.share({ title: 'SeeWhy LIVE', url: url }).catch(function() {});
                } else {
                  navigator.clipboard.writeText(url).then(function() {}).catch(function() {});
                }
              }}
              style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: '15px', letterSpacing: '1.2px', color: 'var(--gold-ink)', background: 'rgba(var(--gold-rgb),.12)', border: '1px solid rgba(var(--gold-rgb),.35)', borderRadius: '6px', padding: '10px 18px', cursor: 'pointer' }}>
              &#x1F517; SHARE
            </button>
          </div>
        </div>

        <WatchLinkCard roomId={roomId} />
        <TipJarCard />
        <UnifiedChatCard roomId={roomId} />

        <div style={{ marginBottom: '4px' }}>
          <h3
            style={{
              fontFamily: "'Bebas Neue',sans-serif",
              fontSize: '18px',
              letterSpacing: '1.2px',
              color: 'var(--text)',
              margin: '0 0 10px 0'
            }}
          >
            DIRECT STREAM URL
          </h3>
          <div
            style={{
              fontFamily: "'DM Mono',monospace",
              fontSize: '13px',
              color: 'var(--gold-ink)',
              background: 'rgba(0,0,0,.35)',
              border: '1px solid rgba(var(--ink-rgb),.07)',
              borderRadius: '6px',
              padding: '10px 12px',
              wordBreak: 'break-all'
            }}
          >
            {HLS_URL}
          </div>
        </div>
      </div>
    </div>
  );
}
