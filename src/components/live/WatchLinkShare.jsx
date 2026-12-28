import React, { useEffect, useRef, useState } from 'react';
import { QRCodeSVG, QRCodeCanvas } from 'qrcode.react';
import { API_BASE as INGEST_API, ensureMediaToken, authHeaders } from '@/lib/ingestApi';
import WaitingScreenEditor from '@/components/live/WaitingScreenEditor';
import { useLinkViewers, ViewerCountBadge, ViewerStack } from '@/components/live/LinkViewers';
import { EXPIRY_OPTIONS, expiryHours, iframeSnippet, qrFileName, expiryNote, shareTargets, initials, targetAction, visibleTargets, copiedNote, isPhoneUA } from '@/lib/watchLink';
import { drawBrandedQr } from '@/lib/brandedQr';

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

export function HostAvatar(props) {
  var size = props.size || 32;
  return (
    <div aria-hidden="true" style={{ width: size, height: size, borderRadius: size / 2, flexShrink: 0, background: 'rgba(255,45,120,0.18)', border: '2px solid ' + GOLD, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'Syne, sans-serif', fontWeight: 800, fontSize: Math.round(size * 0.38) }}>
      {props.emoji || initials(props.name)}
    </div>
  );
}

// Is the room on air right now? The same answer viewers get from the player.
function useRoomLive(roomId) {
  var [live, setLive] = useState(null);
  useEffect(function () {
    if (!roomId) return undefined;
    var stop = false;
    var timer = null;
    function poll() {
      ensureMediaToken()
        .then(function () { return fetch(INGEST_API + '/embed/info/' + encodeURIComponent(roomId), { headers: authHeaders(), cache: 'no-store' }); })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { if (!stop) setLive(j && j.ok ? !!j.live : null); })
        .catch(function () { if (!stop) setLive(null); })
        .finally(function () { if (!stop) timer = setTimeout(poll, document.hidden ? 30000 : 10000); });
    }
    poll();
    return function () { stop = true; clearTimeout(timer); };
  }, [roomId]);
  return live;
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
      <HostAvatar name={props.hostName} size={56} />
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

// Green only on the server's word that the room is on air (DESIGN_SPEC_LIVE.md).
function LivePill(props) {
  if (props.live == null) return null; // unknown: say nothing rather than guess
  var on = props.live === true;
  return (
    <span data-testid="watch-live-pill" data-live={on ? 'on' : 'off'}
      title={on ? 'People opening your link see you live' : 'People opening your link see the waiting screen'}
      style={{ marginLeft: 6, display: 'inline-flex', alignItems: 'center', gap: 4, padding: '1px 7px', borderRadius: 10, background: on ? 'rgba(109,191,126,0.16)' : 'rgba(255,255,255,0.06)', color: on ? '#6DBF7E' : 'rgba(255,255,255,0.45)', fontWeight: 700, letterSpacing: '0.06em' }}>
      <span style={{ width: 6, height: 6, borderRadius: 3, background: on ? '#6DBF7E' : 'rgba(255,255,255,0.35)' }} />
      {on ? 'LIVE NOW' : 'NOT LIVE'}
    </span>
  );
}

export default function WatchLinkShare(props) {
  var plainUrl = props.watchUrl;
  var roomId = props.roomId;
  var roomName = props.roomName || 'My live stream';

  var [expiry, setExpiry] = useState('never');
  var [moreApps, setMoreApps] = useState(false);
  var [minted, setMinted] = useState({}); // expiry id -> { url, expiresAt }, per plain link
  var [minting, setMinting] = useState(false);
  var [error, setError] = useState('');
  var [copied, setCopied] = useState('');
  var [showPhone, setShowPhone] = useState(false);
  var [showWaiting, setShowWaiting] = useState(false);
  var canvasWrap = useRef(null);
  var watching = useLinkViewers(props.watchUrl ? roomId : null);
  var live = useRoomLive(props.watchUrl ? roomId : null);
  var [revoking, setRevoking] = useState(false);
  var [revokeMsg, setRevokeMsg] = useState('');

  // A rotated or different channel link makes old expiring links moot.
  useEffect(function () { setMinted({}); setExpiry('never'); setError(''); setRevokeMsg(''); }, [plainUrl]);

  var current = expiry === 'never' ? { url: plainUrl, expiresAt: null } : minted[expiry];
  var url = current ? current.url : '';
  var note = current ? expiryNote(current.expiresAt) : '';

  function pick(id) {
    setError('');
    setRevokeMsg('');
    setExpiry(id);
    if (!expiryHours(id) || minted[id] || !roomId) return;
    mint(id);
  }
  function mint(id) {
    var hours = expiryHours(id);
    setMinting(true);
    return ensureMediaToken()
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
        return true;
      })
      .catch(function (e) {
        setExpiry('never');
        setError('Couldn’t make an expiring link (' + (e && e.message ? e.message : 'error') + '). The plain link below still works.');
        return false;
      })
      .finally(function () { setMinting(false); });
  }

  function flash(what) {
    setCopied(what);
    setTimeout(function () { setCopied(function (c) { return c === what ? '' : c; }); }, 2000);
  }
  function copyLink() { if (url) copyText(url).then(function () { flash('link'); }, function () {}); }
  function copyIframe() { if (url) copyText(iframeSnippet(url, roomName)).then(function () { flash('iframe'); }, function () {}); }
  // Kill every signed link for this room now, prove the old one is dead,
  // then hand out a fresh one with the same lifetime.
  function revoke() {
    if (!current || !current.expiresAt || revoking) return;
    if (!window.confirm('Revoke this link? It stops working right away, along with every other 24h or 7d link you made for this room. You get a new link to share.')) return;
    var oldTok = (/[?&]t=([A-Za-z0-9._-]+)/.exec(url) || [])[1] || '';
    var id = expiry;
    setRevoking(true); setRevokeMsg(''); setError('');
    ensureMediaToken()
      .then(function () {
        return fetch(INGEST_API + '/embed/revoke', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()), body: JSON.stringify({ roomId: roomId }) });
      })
      .then(function (r) { if (!r.ok) throw new Error('revoke failed (' + r.status + ')'); })
      // Ask the server exactly what a viewer holding the old link would get.
      .then(function () { return fetch(INGEST_API + '/embed/info/' + encodeURIComponent(roomId), { headers: { 'X-Embed-Token': oldTok }, cache: 'no-store' }); })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return r.status === 403 && j.reason === 'token'; }); })
      .then(function (dead) {
        setMinted(function (m) { var n = Object.assign({}, m); delete n[id]; return n; });
        return mint(id).then(function (ok) {
          setRevokeMsg(dead
            ? '✓ Old link checked: it no longer plays.' + (ok ? ' Share the new link below.' : '')
            : 'Revoked, but the check couldn’t confirm the old link is dead. Try again in a moment.');
        });
      })
      .catch(function (e) { setRevokeMsg('Not revoked: ' + (e && e.message ? e.message : 'error') + '.'); })
      .finally(function () { setRevoking(false); });
  }

  function shareTo(t) {
    if (!url) return;
    var act = targetAction(t, { canNativeShare: !!navigator.share, isPhone: isPhoneUA(navigator.userAgent) });
    if (act === 'open') { window.open(t.href, '_blank', 'noopener,noreferrer,width=620,height=520'); return; }
    if (act === 'go') { window.location.href = t.app || t.href; return; }
    // Phones: the system share sheet reaches Signal, Instagram, TikTok and the rest.
    if (act === 'native') { navigator.share({ title: roomName, text: t.copy, url: url }).catch(function () {}); return; }
    copyText(t.copy).then(function () {
      flash('share-' + t.id);
      if (act === 'copy-open') window.open(t.site, '_blank', 'noopener,noreferrer');
    }, function () {});
  }

  function downloadQr() {
    var qr = canvasWrap.current && canvasWrap.current.querySelector('canvas');
    if (!qr || !url) return;
    var canvas = drawBrandedQr(document.createElement('canvas'), qr, { roomName: roomName, hostName: props.hostName, emoji: props.hostEmoji, url: url, note: note });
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
        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: COND, letterSpacing: '0.1em' }}>VIEWER LINK<ViewerCountBadge count={watching.count} history={watching.history} /><LivePill live={live} /></div>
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
      {current && current.expiresAt && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
          <button type="button" onClick={revoke} disabled={revoking} data-testid="watch-revoke"
            style={{ padding: '3px 9px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.18)', background: 'transparent', color: 'rgba(255,255,255,0.7)', fontSize: 10, fontWeight: 700, fontFamily: COND, letterSpacing: '0.08em', cursor: revoking ? 'default' : 'pointer' }}>
            {revoking ? 'REVOKING…' : 'REVOKE LINK'}
          </button>
          {revokeMsg && <span role="status" data-testid="watch-revoke-msg" style={{ fontSize: 11, fontFamily: COND, color: revokeMsg.charAt(0) === '✓' ? '#6DBF7E' : '#D4854A' }}>{revokeMsg}</span>}
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, flexWrap: 'wrap' }} data-testid="watch-share-to">
        <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: COND, letterSpacing: '0.1em' }}>SHARE TO</span>
        {visibleTargets(shareTargets(url || plainUrl, props.streamTitle), { isPhone: isPhoneUA(navigator.userAgent) }).filter(function (t) { return moreApps || t.primary; }).map(function (t) {
          var done = copied === 'share-' + t.id;
          return (
            <button key={t.id} type="button" onClick={function () { shareTo(t); }} disabled={!url} data-testid={'share-' + t.id}
              title={t.copy && !t.href ? 'Copies a message with your link' + (t.site ? ', then opens ' + t.label : '') : undefined}
              style={{ padding: '4px 10px', borderRadius: 14, border: '1px solid ' + (done ? 'rgba(109,191,126,0.4)' : 'rgba(255,255,255,0.14)'), background: done ? 'rgba(109,191,126,0.1)' : 'rgba(255,255,255,0.04)', color: done ? '#6DBF7E' : 'rgba(255,255,255,0.8)', fontSize: 11, fontWeight: 700, fontFamily: COND, letterSpacing: '0.04em', cursor: 'pointer' }}>
              {done ? copiedNote(t) : t.label}
            </button>
          );
        })}
        <button type="button" data-testid="share-more-apps" aria-expanded={moreApps} onClick={function () { setMoreApps(!moreApps); }}
          style={{ padding: '4px 10px', borderRadius: 14, border: '1px dashed rgba(255,255,255,0.2)', background: 'transparent', color: 'rgba(255,255,255,0.7)', fontSize: 11, fontWeight: 700, fontFamily: COND, letterSpacing: '0.04em', cursor: 'pointer' }}>
          {moreApps ? 'Fewer' : '+ More apps'}
        </button>
      </div>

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
      {showWaiting && roomId && <WaitingScreenEditor roomId={roomId} shareUrl={url} />}

      <ViewerStack viewers={watching.viewers} count={watching.count} />

      {/* Print-size QR for the PNG download (dark on white scans best). */}
      <div ref={canvasWrap} style={{ display: 'none' }} aria-hidden="true">
        {url && <QRCodeCanvas value={url} size={1024} level="M" marginSize={4} bgColor="#ffffff" fgColor="#000000" />}
      </div>

      {showPhone && url && (
        <SharePhoneModal url={url} roomName={roomName} hostName={props.hostName} note={note} onClose={function () { setShowPhone(false); }} />
      )}
    </div>
  );
}
