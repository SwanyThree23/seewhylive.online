import React, { useState, useEffect } from 'react';

// First run after sign-up: pick a @handle and follow the host whose room
// brought you here. Both are optional; "Skip" closes it.
// Props: roomId, onDone(handle|null), addToast

var MONO = "'DM Mono',monospace";
var HANDLE_RE = /^[a-z0-9_]{3,20}$/;

function suggest(name) {
  var s = String(name || '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 20);
  return s.length >= 3 ? s : '';
}

export default function WelcomeCard(props) {
  var [handle, setHandle] = useState(function() { try { return suggest(localStorage.getItem('sw_username')); } catch (e) { return ''; } });
  var [host, setHost] = useState(null);
  var [follow, setFollow] = useState(true);
  var [busy, setBusy] = useState(false);
  var [err, setErr] = useState('');

  useEffect(function() {
    if (!props.roomId) return;
    fetch('/api/rooms/' + encodeURIComponent(props.roomId) + '/host-card')
      .then(function(r) { return r.ok ? r.json() : null; })
      .then(function(d) {
        var me = ''; try { me = localStorage.getItem('sw_userId') || ''; } catch (e) {}
        if (d && d.hostId && d.hostId !== me) setHost(d);
      })
      .catch(function() {});
  }, [props.roomId]);

  var auth = function() { var t = ''; try { t = localStorage.getItem('sw_token') || ''; } catch (e) {} return { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }; };
  var clean = handle.trim().replace(/^@/, '').toLowerCase();
  var handleOk = HANDLE_RE.test(clean);

  var save = function() {
    if (busy) return;
    if (clean && !handleOk) { setErr('3–20 letters, numbers or _'); return; }
    setBusy(true); setErr('');
    var steps = [];
    var saved = null;
    if (clean) {
      steps.push(fetch('/api/users/me/handle', { method: 'PUT', headers: auth(), body: JSON.stringify({ handle: clean }) })
        .then(function(r) { return r.json().catch(function() { return {}; }).then(function(d) { if (!r.ok) throw new Error(d.error || 'Could not save your handle'); saved = d.handle; }); }));
    }
    Promise.all(steps).then(function() {
      if (saved) { try { localStorage.setItem('sw_username', saved); localStorage.setItem('sw_handle', saved); } catch (e) {} }
      if (host && follow) {
        return fetch('/api/follows/' + encodeURIComponent(host.hostId), { method: 'POST', headers: auth() })
          .then(function(r) { if (r.ok && props.addToast) props.addToast('Following ' + (host.name || 'the host'), 'success'); })
          .catch(function() {});
      }
    }).then(function() {
      setBusy(false);
      props.onDone(saved);
    }).catch(function(e) { setBusy(false); setErr(e.message); });
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Welcome" data-testid="welcome-card" style={{ position: 'fixed', inset: 0, background: 'rgba(var(--bg-rgb),.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 24 }}>
      <div style={{ width: '100%', maxWidth: 360, background: 'rgba(var(--surf-rgb),.97)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 14, padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ textAlign: 'center' }}>
          <div aria-hidden="true" style={{ fontSize: 34 }}>👋</div>
          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 30, color: 'var(--text)', letterSpacing: 1.5 }}>YOU'RE IN</div>
          <div style={{ fontFamily: MONO, fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>Two quick things, both optional.</div>
        </div>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--text)' }}>Pick your @handle</span>
          <div style={{ display: 'flex', alignItems: 'center', background: 'var(--bg)', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 9, padding: '0 12px' }}>
            <span style={{ color: 'var(--muted)', fontWeight: 700, fontSize: 18 }}>@</span>
            <input data-testid="welcome-handle" value={handle} maxLength={21} placeholder="yourname" autoCapitalize="none" autoCorrect="off"
              onChange={function(e) { setHandle(e.target.value.replace(/\s/g, '')); if (err) setErr(''); }}
              onKeyDown={function(e) { if (e.key === 'Enter') save(); }}
              style={{ flex: 1, minWidth: 0, background: 'transparent', border: 'none', outline: 'none', padding: '12px 4px', color: 'var(--text)', fontWeight: 700, fontSize: 18, fontFamily: "'Barlow Condensed',sans-serif" }} />
          </div>
          <span style={{ fontFamily: MONO, fontSize: 10, color: 'var(--muted)' }}>How people find and mention you. Letters, numbers, _</span>
        </label>
        {host && (
          <label data-testid="welcome-follow" style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, cursor: 'pointer', background: 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 10, padding: '8px 12px' }}>
            <input type="checkbox" checked={follow} onChange={function(e) { setFollow(e.target.checked); }} style={{ width: 20, height: 20 }} />
            <span style={{ flex: 1, fontSize: 15, color: 'var(--text)' }}>Follow <b>{host.name || 'the host'}</b>, who brought you here</span>
          </label>
        )}
        {err ? <div role="alert" style={{ fontFamily: MONO, fontSize: 11, color: '#C01838', textAlign: 'center' }}>{err}</div> : null}
        <button data-testid="welcome-save" onClick={save} disabled={busy}
          style={{ width: '100%', minHeight: 48, background: 'linear-gradient(135deg,#800020,#C01838)', border: '1px solid #C01838', borderRadius: 9, color: 'var(--gold)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, letterSpacing: 1.5, cursor: busy ? 'default' : 'pointer' }}>
          {busy ? 'SAVING…' : "LET'S GO"}
        </button>
        <button data-testid="welcome-skip" onClick={function() { props.onDone(null); }} style={{ background: 'none', border: 'none', color: 'var(--muted)', fontFamily: MONO, fontSize: 11, cursor: 'pointer', textDecoration: 'underline' }}>Skip for now</button>
      </div>
    </div>
  );
}
