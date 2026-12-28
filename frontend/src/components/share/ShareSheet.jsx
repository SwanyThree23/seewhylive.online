import React, { useState, useEffect, useRef } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { viewerShareTargets, isPhoneUA, roomQrFileName, targetAction, visibleTargets, copiedNote } from '../../viewerShare.js';
import { guestLinksText, linkCount, fetchCohostTokens } from '../../guestLinks.js';
import LinkPictureCard from './LinkPictureCard.jsx';

// Viewer-room share sheet: QR, the same X / Instagram / TikTok / DM targets as
// the host's Go Live share row, and a copy-link row.
// props: shareUrl, title, hostName, isHost, roomId, privateRoom, onClose
var COND = '"Barlow Condensed", sans-serif';

var ShareSheet = function (props) {
  var shareUrl = props.shareUrl;
  var title = props.title || '';
  var onClose = props.onClose;
  var [done, setDone] = useState('');
  var [moreApps, setMoreApps] = useState(false);
  var qrWrap = useRef(null);
  // "Send to" people I already talk with in DMs (server: /api/share/*).
  var [people, setPeople] = useState(null);
  var [picked, setPicked] = useState([]);
  var [sending, setSending] = useState(false);
  var [sendMsg, setSendMsg] = useState('');
  var token = (function () { try { return localStorage.getItem('sw_token') || ''; } catch (e) { return ''; } })();
  // Host/co-host: every guest link in one copy (room or invite link + co-host links).
  var [cohostTokens, setCohostTokens] = useState([]);
  useEffect(function () {
    if (!props.isHost || !props.roomId) return;
    var gone = false;
    fetchCohostTokens(props.roomId).then(function (t) { if (!gone) setCohostTokens(t); });
    return function () { gone = true; };
  }, [props.isHost, props.roomId]);
  var bundle = { title: title, roomId: props.roomId, roomUrl: shareUrl, inviteUrl: props.inviteUrl || '', cohostTokens: cohostTokens };
  useEffect(function () {
    if (!token || !props.roomId) return;
    var gone = false;
    fetch('/api/share/people', { headers: { Authorization: 'Bearer ' + token } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (!gone && d && Array.isArray(d.people)) setPeople(d.people); })
      .catch(function () {});
    return function () { gone = true; };
  }, [token, props.roomId]);
  function togglePick(id) {
    setSendMsg('');
    setPicked(function (p) { return p.indexOf(id) >= 0 ? p.filter(function (x) { return x !== id; }) : p.length >= 10 ? p : p.concat([id]); });
  }
  function sendToPicked() {
    if (!picked.length || sending) return;
    setSending(true); setSendMsg('');
    fetch('/api/share/room', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ roomId: props.roomId, to: picked, title: title }) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (!x.ok) { setSendMsg((x.j && x.j.error) || 'Could not send'); return; }
        setSendMsg(x.j.sent ? 'Sent to ' + x.j.sent + (x.j.sent === 1 ? ' person' : ' people') : 'Nobody could be sent this');
        if (x.j.sent) setPicked([]);
      }, function () { setSendMsg('Could not send. Check your connection.'); })
      .then(function () { setSending(false); });
  }

  // Push to history on mount — Android back button dismisses the sheet
  var pushedRef = useRef(false);
  useEffect(function() {
    window.history.pushState({ swOverlay: 'share' }, '');
    pushedRef.current = true;
    var onPop = function() {
      if (pushedRef.current) { pushedRef.current = false; onClose(); }
    };
    var onKey = function(e) { if (e.key === 'Escape') handleClose(); };
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey);
    return function() {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('keydown', onKey);
      if (pushedRef.current) { pushedRef.current = false; }
    };
  }, [onClose]); // eslint-disable-line react-hooks/exhaustive-deps

  var handleClose = function() {
    if (pushedRef.current) { window.history.back(); }
    else { onClose(); }
  };

  function flash(id) {
    setDone(id);
    setTimeout(function () { setDone(function (d) { return d === id ? '' : d; }); }, 2000);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return Promise.reject(new Error('no clipboard'));
  }

  function shareTo(t) {
    var act = targetAction(t, { canNativeShare: !!navigator.share, isPhone: isPhoneUA(navigator.userAgent) });
    if (act === 'open') { window.open(t.href, '_blank', 'noopener,noreferrer,width=620,height=520'); return; }
    if (act === 'go') { window.location.href = t.app || t.href; return; }
    if (act === 'native') { navigator.share({ title: title, text: t.copy, url: shareUrl }).catch(function () {}); return; }
    copyText(t.copy).then(function () {
      flash('share-' + t.id);
      if (act === 'copy-open') window.open(t.site, '_blank', 'noopener,noreferrer');
    }, function () {});
  }

  function saveQr() {
    var c = qrWrap.current && qrWrap.current.querySelector('canvas');
    if (!c) return;
    var a = document.createElement('a');
    a.href = c.toDataURL('image/png');
    a.download = roomQrFileName(props.roomId);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    flash('qr');
  }

  var pill = function (on) {
    return { minHeight: 36, padding: '0 14px', borderRadius: 18, border: '1px solid ' + (on ? 'rgba(109,191,126,0.5)' : 'rgba(var(--ink-rgb),.16)'), background: on ? 'rgba(109,191,126,0.12)' : 'rgba(var(--ink-rgb),.05)', color: on ? '#3F9A55' : 'var(--text)', fontFamily: COND, fontSize: 14, fontWeight: 700, letterSpacing: '0.03em', cursor: 'pointer' };
  };

  return (
    <div data-testid="viewer-share-sheet" role="dialog" aria-modal="true" aria-label="Share this room"
      style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', zIndex: 1000, overscrollBehavior: 'contain' }}
      onClick={handleClose}>
      <div onClick={function (e) { e.stopPropagation(); }}
        style={{ backgroundColor: 'var(--bg)', color: 'var(--text)', borderTopLeftRadius: 16, borderTopRightRadius: 16, width: '100%', maxWidth: 480, padding: '18px 20px calc(18px + env(safe-area-inset-bottom, 16px))', fontFamily: COND }}>
        <div style={{ fontFamily: '"Bebas Neue", sans-serif', fontSize: 22, letterSpacing: 1, textAlign: 'center' }}>Share this room</div>
        {title && <div style={{ fontSize: 13, color: 'var(--muted)', textAlign: 'center', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</div>}

        {people && people.length > 0 && (
          <div data-testid="share-people" style={{ margin: '14px 0 4px' }}>
            <div style={{ fontSize: 11, color: 'var(--muted)', letterSpacing: '0.12em', marginBottom: 8 }}>SEND TO</div>
            <div role="group" aria-label="People you message" style={{ display: 'flex', gap: 12, overflowX: 'auto', padding: '4px 4px 4px', scrollbarWidth: 'none' }}>
              {people.map(function (p) {
                var on = picked.indexOf(p.id) >= 0;
                var initial = (p.name || '?').trim().charAt(0).toUpperCase();
                return (
                  <button key={p.id} type="button" aria-pressed={on} onClick={function () { togglePick(p.id); }}
                    style={{ flex: '0 0 auto', width: 72, background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--text)', fontFamily: COND }}>
                    <span style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', width: 56, height: 56, margin: '0 auto', borderRadius: 56, fontSize: p.avatar ? 26 : 22, fontWeight: 700,
                      background: 'rgba(var(--gold-rgb),.14)', boxShadow: on ? '0 0 0 3px var(--gold)' : '0 0 0 1px rgba(var(--ink-rgb),.14)' }}>
                      {p.avatar || initial}
                      {on && <span aria-hidden="true" style={{ position: 'absolute', right: -2, bottom: -2, width: 20, height: 20, borderRadius: 20, background: 'var(--gold)', color: 'var(--on-gold)', fontSize: 12, lineHeight: '20px', textAlign: 'center' }}>✓</span>}
                    </span>
                    <span style={{ display: 'block', marginTop: 6, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                  </button>
                );
              })}
            </div>
            <button type="button" data-testid="share-send" onClick={sendToPicked} disabled={!picked.length || sending}
              style={{ width: '100%', minHeight: 44, marginTop: 8, borderRadius: 22, border: 'none', fontFamily: COND, fontSize: 15, fontWeight: 700, cursor: picked.length ? 'pointer' : 'default',
                background: picked.length ? 'var(--gold)' : 'rgba(var(--ink-rgb),.08)', color: picked.length ? 'var(--on-gold)' : 'var(--muted)' }}>
              {sending ? 'Sending…' : picked.length ? 'Send to ' + picked.length + (picked.length === 1 ? ' person' : ' people') : 'Pick people to send it to'}
            </button>
            {sendMsg && <div role="status" style={{ fontSize: 13, color: 'var(--muted)', textAlign: 'center', marginTop: 6 }}>{sendMsg}</div>}
          </div>
        )}

        <div style={{ display: 'flex', gap: 14, alignItems: 'center', margin: '14px 0' }}>
          <div ref={qrWrap} data-testid="viewer-share-qr" style={{ background: '#fff', padding: 8, borderRadius: 10, lineHeight: 0, flexShrink: 0 }}>
            <QRCodeCanvas value={shareUrl} size={132} level="M" marginSize={0} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
            <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.3 }}>Point a phone camera at the code to open this room.</div>
            <button type="button" onClick={saveQr} data-testid="viewer-share-save-qr" style={pill(done === 'qr')}>{done === 'qr' ? '✓ Saved' : '⬇ Save QR'}</button>
          </div>
        </div>

        {props.roomId && <LinkPictureCard roomId={props.roomId} title={title} hostName={props.hostName} isHost={props.isHost} privateRoom={!!(props.privateRoom || props.inviteUrl)} />}

        <div style={{ fontSize: 11, color: 'var(--muted)', letterSpacing: '0.12em', marginBottom: 6 }}>SHARE TO</div>
        <div data-testid="viewer-share-to" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
          {navigator.share && isPhoneUA(navigator.userAgent) && (
            <button type="button" onClick={function () { navigator.share({ title: title, url: shareUrl }).catch(function () {}); }} style={pill(false)}>More…</button>
          )}
          {(function () {
            var all = visibleTargets(viewerShareTargets(shareUrl, title, props.hostName, props.isHost), { isPhone: isPhoneUA(navigator.userAgent) });
            var shown = moreApps ? all : all.filter(function (t) { return t.primary; });
            return shown.map(function (t) {
              var on = done === 'share-' + t.id;
              return (
                <button key={t.id} type="button" data-testid={'viewer-share-' + t.id} onClick={function () { shareTo(t); }}
                  title={t.copy && !t.href ? 'Copies a message with the link' + (t.site ? ', then opens ' + t.label : '') : undefined}
                  style={pill(on)}>
                  {on ? copiedNote(t) : t.label}
                </button>
              );
            }).concat([
              <button key="more-apps" type="button" data-testid="viewer-share-more-apps" aria-expanded={moreApps} onClick={function () { setMoreApps(!moreApps); }} style={pill(false)}>
                {moreApps ? 'Fewer' : '+ More apps'}
              </button>
            ]);
          })()}
        </div>

        <div style={{ display: 'flex', gap: 8, minHeight: 44 }}>
          <input aria-label="Room link" value={shareUrl} readOnly onFocus={function (e) { e.target.select(); }}
            style={{ flex: 1, minWidth: 0, minHeight: 44, padding: '0 12px', borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.16)', backgroundColor: 'rgba(var(--ink-rgb),.04)', color: 'var(--text)', fontFamily: '"DM Mono", monospace', fontSize: 12 }} />
          <button type="button" data-testid="viewer-share-copy" onClick={function () { copyText(shareUrl).then(function () { flash('link'); }, function () {}); }}
            style={{ minHeight: 44, minWidth: 84, padding: '0 16px', borderRadius: 8, border: 'none', backgroundColor: 'var(--gold)', color: 'var(--on-gold)', fontFamily: COND, fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>
            {done === 'link' ? '✓ Copied' : 'Copy link'}
          </button>
        </div>
        {props.isHost && (
          <div data-testid="share-guest-links" style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12, padding: '10px 12px', borderRadius: 10, border: '1px dashed rgba(var(--gold-rgb),.45)', background: 'rgba(var(--gold-rgb),.06)' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 700 }}>All guest links</div>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                {props.inviteUrl ? 'Invite link' : 'Room link'}{cohostTokens.length ? ' + ' + cohostTokens.length + ' co-host link' + (cohostTokens.length === 1 ? '' : 's') : ''}, ready to paste
              </div>
            </div>
            <button type="button" data-testid="share-copy-all" disabled={!linkCount(bundle)}
              onClick={function () { copyText(guestLinksText(bundle)).then(function () { flash('all'); }, function () {}); }}
              style={pill(done === 'all')}>
              {done === 'all' ? '✓ Copied ' + linkCount(bundle) : 'Copy all'}
            </button>
          </div>
        )}
        <button type="button" onClick={handleClose} style={{ minHeight: 44, width: '100%', marginTop: 12, borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.16)', backgroundColor: 'transparent', color: 'var(--text)', fontFamily: COND, fontSize: 14, cursor: 'pointer' }}>Close</button>
      </div>
    </div>
  );
};

export default ShareSheet;
