import React, { useState, useEffect, useRef } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { viewerShareTargets, isPhoneUA, roomQrFileName, targetAction } from '../../viewerShare.js';

// Viewer-room share sheet: QR, the same X / Instagram / TikTok / DM targets as
// the host's Go Live share row, and a copy-link row.
// props: shareUrl, title, hostName, isHost, roomId, onClose
var COND = '"Barlow Condensed", sans-serif';

var ShareSheet = function (props) {
  var shareUrl = props.shareUrl;
  var title = props.title || '';
  var onClose = props.onClose;
  var [done, setDone] = useState('');
  var qrWrap = useRef(null);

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

        <div style={{ display: 'flex', gap: 14, alignItems: 'center', margin: '14px 0' }}>
          <div ref={qrWrap} data-testid="viewer-share-qr" style={{ background: '#fff', padding: 8, borderRadius: 10, lineHeight: 0, flexShrink: 0 }}>
            <QRCodeCanvas value={shareUrl} size={132} level="M" marginSize={0} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
            <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.3 }}>Point a phone camera at the code to open this room.</div>
            <button type="button" onClick={saveQr} data-testid="viewer-share-save-qr" style={pill(done === 'qr')}>{done === 'qr' ? '✓ Saved' : '⬇ Save QR'}</button>
          </div>
        </div>

        <div style={{ fontSize: 11, color: 'var(--muted)', letterSpacing: '0.12em', marginBottom: 6 }}>SHARE TO</div>
        <div data-testid="viewer-share-to" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
          {navigator.share && isPhoneUA(navigator.userAgent) && (
            <button type="button" onClick={function () { navigator.share({ title: title, url: shareUrl }).catch(function () {}); }} style={pill(false)}>More…</button>
          )}
          {viewerShareTargets(shareUrl, title, props.hostName, props.isHost).map(function (t) {
            var on = done === 'share-' + t.id;
            return (
              <button key={t.id} type="button" data-testid={'viewer-share-' + t.id} onClick={function () { shareTo(t); }}
                title={t.site ? 'Copies a caption with the link, then opens ' + t.label : undefined}
                style={pill(on)}>
                {on ? '✓ Caption copied' : t.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', gap: 8, minHeight: 44 }}>
          <input aria-label="Room link" value={shareUrl} readOnly onFocus={function (e) { e.target.select(); }}
            style={{ flex: 1, minWidth: 0, minHeight: 44, padding: '0 12px', borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.16)', backgroundColor: 'rgba(var(--ink-rgb),.04)', color: 'var(--text)', fontFamily: '"DM Mono", monospace', fontSize: 12 }} />
          <button type="button" data-testid="viewer-share-copy" onClick={function () { copyText(shareUrl).then(function () { flash('link'); }, function () {}); }}
            style={{ minHeight: 44, minWidth: 84, padding: '0 16px', borderRadius: 8, border: 'none', backgroundColor: 'var(--gold)', color: 'var(--on-gold)', fontFamily: COND, fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>
            {done === 'link' ? '✓ Copied' : 'Copy link'}
          </button>
        </div>
        <button type="button" onClick={handleClose} style={{ minHeight: 44, width: '100%', marginTop: 12, borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.16)', backgroundColor: 'transparent', color: 'var(--text)', fontFamily: COND, fontSize: 14, cursor: 'pointer' }}>Close</button>
      </div>
    </div>
  );
};

export default ShareSheet;
