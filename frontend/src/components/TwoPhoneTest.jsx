import React, { useEffect, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';

// Guided two-phone test, inside the launch checklist (Admin). Opens the admin's
// own room on this phone and shows a QR for the second phone. The "Two or more
// cameras on one stage" proof turns green by itself when it really works, so
// the card checks the checklist every 10 seconds while it's open.
// props: proofOk (bool), onRefresh()

function auth() {
  var t = ''; try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  return t ? { Authorization: 'Bearer ' + t } : {};
}

var STEPS = [
  'On this phone (or computer): tap Open my room, then Go live with your camera on.',
  'On the second phone: turn Wi\u2011Fi off so it uses mobile data, then scan the code or tap the link under it.',
  'On the second phone: tap Raise hand. On this phone: bring them on stage with their camera.',
  'Talk for a minute. On this phone, tap 🩺 (Room check) at the top of the room: it should say every camera is coming through, with sound. Tap Copy results to keep a record.',
  'When "Two or more cameras on one stage" turns green, tap Mark done above.'
];

export default function TwoPhoneTest(props) {
  var [path, setPath] = useState('');
  var [error, setError] = useState('');
  var [copied, setCopied] = useState(false);
  useEffect(function() {
    fetch('/api/rooms/mine', { headers: auth() })
      .then(function(r) { if (!r.ok) throw new Error('Could not find your room (' + r.status + ')'); return r.json(); })
      .then(function(d) { setPath(d && d.path ? d.path : '/'); })
      .catch(function(e) { setError(e.message); });
  }, []);
  useEffect(function() {
    if (props.proofOk || !props.onRefresh) return undefined;
    var iv = setInterval(props.onRefresh, 10000);
    return function() { clearInterval(iv); };
  }, [props.proofOk]);
  // &check=1 opens the 🩺 Room check on phone 2: it shows whether your camera really arrives.
  var link = path ? window.location.origin + path + (path.indexOf('?') >= 0 ? '&' : '?') + 'check=1' : '';
  var copy = function() {
    if (!link || !navigator.clipboard) return;
    navigator.clipboard.writeText(link).then(function() { setCopied(true); setTimeout(function() { setCopied(false); }, 1500); }).catch(function() {});
  };
  var btn = { minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.35)', font: 'inherit', fontWeight: 700, cursor: 'pointer', textDecoration: 'none', display: 'inline-flex', alignItems: 'center' };
  return (
    <div data-testid="two-phone-test" style={{ marginTop: 8, padding: 12, borderRadius: 10, background: 'rgba(var(--gold-rgb),.06)', border: '1px solid rgba(var(--gold-rgb),.2)', color: 'var(--text)' }}>
      <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>📱📱 Run the two-phone test</div>
      <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.55 }}>
        {STEPS.map(function(s) { return <li key={s}>{s}</li>; })}
      </ol>
      {error && <div role="alert" style={{ fontSize: 13, color: '#C0392B', marginTop: 6 }}>{error}</div>}
      {link && (
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, maxWidth: 160 }}>
            <div data-testid="two-phone-qr" title={link} style={{ background: '#fff', padding: 6, borderRadius: 8, lineHeight: 0 }}>
              <QRCodeCanvas value={link} size={112} level="M" marginSize={0} />
            </div>
            {/* Same address as the QR: tap it on phone 2 instead of scanning. */}
            <a data-testid="two-phone-link" href={link} target="_blank" rel="noopener noreferrer"
              style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--gold)', textDecoration: 'underline', wordBreak: 'break-all', textAlign: 'center', minHeight: 24 }}>
              {link.replace(/^https?:\/\//, '')}
            </a>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <a data-testid="two-phone-open" href={path} style={Object.assign({}, btn, { background: 'var(--gold)', color: '#0E0C09' })}>Open my room</a>
            <button type="button" data-testid="two-phone-copy" onClick={copy} style={Object.assign({}, btn, { background: 'transparent', color: 'var(--text)' })}>{copied ? '\u2713 Copied' : 'Copy link for phone 2'}</button>
          </div>
        </div>
      )}
      <div data-testid="two-phone-status" aria-live="polite" style={{ fontSize: 13, marginTop: 10, color: props.proofOk ? '#2E8B57' : 'var(--muted)' }}>
        {props.proofOk ? '\u2713 Two cameras were seen on one stage on this server.' : 'Waiting to see two cameras on one stage\u2026 (checks every 10 seconds)'}
      </div>
    </div>
  );
}
