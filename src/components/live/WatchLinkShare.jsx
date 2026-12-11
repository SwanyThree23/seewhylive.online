import React, { useEffect, useRef, useState } from 'react';
import { QRCodeSVG, QRCodeCanvas } from 'qrcode.react';
import { API_BASE as INGEST_API, ensureMediaToken, authHeaders } from '@/lib/ingestApi';
import WaitingScreenEditor from '@/components/live/WaitingScreenEditor';
import { useLinkViewers, ViewerCountBadge, ViewerStack } from '@/components/live/LinkViewers';
import { EXPIRY_OPTIONS, expiryHours, iframeSnippet, qrFileName, expiryNote } from '@/lib/watchLink';

// The viewer-link row: pick how long the link lasts, then copy it, copy an
// iframe, download the QR, or blow the QR up full screen for a crowd.
// QR codes are drawn in the browser (qrcode.react): the link never goes to a
// third-party QR service.

var COND = 'Barlow Condensed, sans-serif';
var MONO = 'DM Mono, Share Tech Mono, monospace';
var GOLD = '#d4af37';
var PINK = '#FF2D78';

function copyText(text) {
  try { return navigator.clipboard.writeText(text); } catch (e) { return Promise.reject(e); }
}

function SmallButton(props) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.disabled}
      data-testid={props.testId}
      style={{
        flex: '1 1 auto', padding: '6px 8px', borderRadius: 8, whiteSpace: 'nowrap',
        border: '1px solid ' + (props.done ? 'rgba(109,191,126,0.4)' : 'rgba(255,255,255,0.12)'),
        background: props.done ? 'rgba(109,191,126,0.1)' : 'rgba(255,255,255,0.04)',
        color: props.done ? '#6DBF7E' : 'rgba(255,255,255,0.75)',
        fontSize: 11, fontWeight: 700, cursor: props.disabled ? 'default' : 'pointer',
        fontFamily: COND, letterSpacing: '0.06em', opacity: props.disabled ? 0.5 : 1,
      }}
    >{props.children}</button>
  );
}

export function SharePhoneModal(props) {
  var closeRef = useRef(null);
  var [copied, setCopied] = useState(false);
  useEffect(function () {
    var prev = document.activeElement;
    if (closeRef.current) closeRef.current.focus();
    function onKey(e) { if (e.key === 'Escape') props.onClose(); }
    window.addEventListener('keydown', onKey);
    return function () {
      window.removeEventListener('keydown', onKey);
      if (prev && prev.focus) prev.focus();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  function copy() {
    copyText(props.url).then(function () {
      setCopied(true);
      setTimeout(function () { setCopied(false); }, 2000);
    }, function () {});
  }
  return (
    <div
      role="dialog" aria-modal="true" aria-label={'Scan to watch ' + props.roomName}
      data-testid="share-phone-modal"
      onClick={function (e) { if (e.target === e.currentTarget) props.onClose(); }}
      style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(7,5,10,0.97)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18, padding: 24, boxSizing: 'border-box' }}
    >
      <div style={{ fontFamily: 'Syne, sans-serif', fontWeight: 800, fontSize: 'clamp(22px, 4vw, 40px)', color: '#fff', textAlign: 'center', maxWidth: '90vw', overflowWrap: 'anywhere' }}>{props.roomName}</div>
      <div style={{ fontFamily: COND, fontSize: 'clamp(14px, 2vw, 20px)', letterSpacing: '0.12em', color: 'rgba(255,255,255,0.6)' }}>POINT YOUR PHONE CAMERA HERE TO WATCH</div>
      <div style={{ background: '#fff', borderRadius: 18, padding: 18, lineHeight: 0 }}>
        <QRCodeSVG value={props.url} size={512} level="M" marginSize={2} title={'Watch ' + props.roomName}
          style={{ width: 'min(62vh, 78vw)', height: 'min(62vh, 78vw)' }} />
      </div>
      <div style={{ fontFamily: MONO, fontSize: 13, color: GOLD, maxWidth: '90vw', overflowWrap: 'anywhere', textAlign: 'center' }}>{props.url}</div>
      {props.note && <div style={{ fontFamily: COND, fontSize: 13, color: 'rgba(255,255,255,0.5)' }}>{props.note}</div>}
      <div style={{ display: 'flex', gap: 10 }}>
        <button type="button" onClick={copy} data-testid="share-phone-copy"
          style={{ padding: '12px 26px', borderRadius: 10, border: 'none', background: copied ? '#6DBF7E' : PINK, color: '#fff', fontFamily: COND, fontWeight: 800, fontSize: 16, letterSpacing: '0.1em', cursor: 'pointer' }}>
          {copied ? '✓ COPIED' : 'COPY LINK'}
        </button>
        <button type="button" ref={closeRef} onClick={props.onClose}
          style={{ padding: '12px 22px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.25)', background: 'transparent', color: '#fff', fontFamily: COND, fontWeight: 700, fontSize: 16, letterSpacing: '0.1em', cursor: 'pointer' }}>
          CLOSE
        </button>
      </div>
    </div>
  );
}

export default function WatchLinkShare(props) {
  var plainUrl = props.watchUrl;
  var roomId = props.roomId;
  var roomName = props.roomName || 'My live stream';

  var [expiry, setExpiry] = useState('never');
  var [minted, setMinted] = useState({}); // expiry id -> { url, expiresAt }, per plain link
  var [minting, setMinting] = useState(false);
  var [error, setError] = useState('');
  var [copied, setCopied] = useState('');
  var [showPhone, setShowPhone] = useState(false);
  var [showWaiting, setShowWaiting] = useState(false);
  var canvasWrap = useRef(null);
  var watching = useLinkViewers(props.watchUrl ? roomId : null);

  // A rotated or different channel link makes old expiring links moot.
  useEffect(function () { setMinted({}); setExpiry('never'); setError(''); }, [plainUrl]);

  var current = expiry === 'never' ? { url: plainUrl, expiresAt: null } : minted[expiry];
  var url = current ? current.url : '';
  var note = current ? expiryNote(current.expiresAt) : '';

  function pick(id) {
    setError('');
    setExpiry(id);
    var hours = expiryHours(id);
    if (!hours || minted[id] || !roomId) return;
    setMinting(true);
    ensureMediaToken()
      .then(function () {
        return fetch(INGEST_API + '/embed/token', {
          method: 'POST',
          headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
          body: JSON.stringify({ roomId: roomId, hours: hours }),
        });
      })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (!res.ok || !res.j.embedPath) throw new Error(res.j.error || 'not available');
        var base = plainUrl.replace(/\/embed\/.*$/, '');
        setMinted(function (m) { var n = Object.assign({}, m); n[id] = { url: base + res.j.embedPath, expiresAt: res.j.expiresAt }; return n; });
      })
      .catch(function (e) {
        setExpiry('never');
        setError('Couldn’t make an expiring link (' + (e && e.message ? e.message : 'error') + '). The plain link below still works.');
      })
      .finally(function () { setMinting(false); });
  }

  function flash(what) {
    setCopied(what);
    setTimeout(function () { setCopied(function (c) { return c === what ? '' : c; }); }, 2000);
  }
  function copyLink() { if (url) copyText(url).then(function () { flash('link'); }, function () {}); }
  function copyIframe() { if (url) copyText(iframeSnippet(url, roomName)).then(function () { flash('iframe'); }, function () {}); }
  function downloadQr() {
    var canvas = canvasWrap.current && canvasWrap.current.querySelector('canvas');
    if (!canvas || !url) return;
    var a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = qrFileName(roomId);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    flash('png');
  }

  if (!plainUrl) return null;

  return (
    <div style={{ marginBottom: 8 }} data-testid="watch-link-share">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4, gap: 6, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: COND, letterSpacing: '0.1em' }}>VIEWER LINK<ViewerCountBadge count={watching.count} /></div>
        <div role="radiogroup" aria-label="Link expires after" style={{ display: 'flex', gap: 2, background: 'rgba(0,0,0,0.3)', borderRadius: 6, padding: 2 }}>
          {EXPIRY_OPTIONS.map(function (o) {
            var on = expiry === o.id;
            return (
              <button key={o.id} type="button" role="radio" aria-checked={on} onClick={function () { pick(o.id); }}
                disabled={minting} data-testid={'expiry-' + o.id}
                style={{ padding: '3px 8px', borderRadius: 4, border: 'none', background: on ? 'rgba(212,175,55,0.2)' : 'transparent', color: on ? GOLD : 'rgba(255,255,255,0.45)', fontSize: 10, fontWeight: 700, fontFamily: COND, letterSpacing: '0.06em', cursor: 'pointer' }}>
                {o.id === 'never' ? 'NEVER' : o.id.toUpperCase()}
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button type="button" onClick={function () { if (url) setShowPhone(true); }} title="Show this QR full screen"
          aria-label="Show QR code full screen" data-testid="watch-qr"
          style={{ background: '#fff', border: 'none', borderRadius: 6, padding: 3, lineHeight: 0, cursor: url ? 'zoom-in' : 'default', flexShrink: 0 }}>
          {url ? <QRCodeSVG value={url} size={52} level="M" marginSize={1} /> : <div style={{ width: 52, height: 52 }} />}
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 11, color: GOLD, background: 'rgba(0,0,0,0.3)', borderRadius: 6, padding: '6px 10px', fontFamily: MONO, wordBreak: 'break-all' }}>
            {minting ? 'Making a link…' : url}
          </div>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: COND, marginTop: 3, minHeight: 12 }}>
            {note || 'Never expires. Private and paid rooms need a 24h or 7d link.'}
          </div>
        </div>
        <button type="button" onClick={copyLink} disabled={!url} data-testid="watch-copy-link"
          style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid ' + (copied === 'link' ? 'rgba(109,191,126,0.4)' : 'rgba(212,175,55,0.3)'), background: copied === 'link' ? 'rgba(109,191,126,0.1)' : 'rgba(212,175,55,0.08)', color: copied === 'link' ? '#6DBF7E' : GOLD, fontSize: 11, cursor: 'pointer', fontFamily: COND, fontWeight: 700, whiteSpace: 'nowrap' }}>
          {copied === 'link' ? '✓ Copied' : 'Copy'}
        </button>
      </div>

      {error && <div role="alert" style={{ fontSize: 11, color: '#D4854A', fontFamily: COND, marginTop: 4 }}>{error}</div>}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
        <SmallButton onClick={copyIframe} disabled={!url} done={copied === 'iframe'} testId="watch-copy-iframe">
          {copied === 'iframe' ? '✓ Snippet copied' : '</> Copy iframe'}
        </SmallButton>
        <SmallButton onClick={downloadQr} disabled={!url} done={copied === 'png'} testId="watch-download-qr">
          {copied === 'png' ? '✓ Saved' : '⬇ QR as PNG'}
        </SmallButton>
        <SmallButton onClick={function () { setShowPhone(true); }} disabled={!url} testId="watch-share-phone">
          📱 Share to phone
        </SmallButton>
        <SmallButton onClick={function () { setShowWaiting(!showWaiting); }} disabled={!roomId} testId="watch-waiting-toggle">
          {showWaiting ? '✕ Close waiting screen' : '🖼 Waiting screen'}
        </SmallButton>
      </div>
      {showWaiting && roomId && <WaitingScreenEditor roomId={roomId} />}

      <ViewerStack viewers={watching.viewers} count={watching.count} />

      {/* Print-size QR for the PNG download (dark on white scans best). */}
      <div ref={canvasWrap} style={{ display: 'none' }} aria-hidden="true">
        {url && <QRCodeCanvas value={url} size={1024} level="M" marginSize={4} bgColor="#ffffff" fgColor="#000000" />}
      </div>

      {showPhone && url && (
        <SharePhoneModal url={url} roomName={roomName} note={note} onClose={function () { setShowPhone(false); }} />
      )}
    </div>
  );
}
