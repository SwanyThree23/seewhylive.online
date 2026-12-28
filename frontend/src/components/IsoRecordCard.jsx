import React, { useState, useEffect } from 'react';

// Host: record every on-air participant as their own file (ISO recording).
// The server chunks each recording and uploads chunks as they close, so a
// crash loses at most one chunk. Everyone in the room sees a REC notice.
var GOLD = 'var(--gold)';
var BORDER = 'rgba(var(--gold-rgb),.22)';
var TEXT = 'var(--text)';
var MUTED = 'var(--muted)';
var GREEN = '#2ECC71';
var RED = '#FF1A3C';

function authHeaders() {
  var t = '';
  try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  return t ? { Authorization: 'Bearer ' + t } : {};
}
function mb(n) { return n ? (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' MB' : '0 MB'; }
function clock(ms) {
  var s = Math.max(0, Math.floor(ms / 1000));
  var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return (h ? h + ':' : '') + (m < 10 && h ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
}

export default function IsoRecordCard(props) {
  var socket = props.socket;
  var roomId = props.roomId;
  var addToast = props.addToast || function() {};
  var dataState = useState(null);
  var data = dataState[0], setData = dataState[1];
  var busyState = useState(false);
  var busy = busyState[0], setBusy = busyState[1];
  var activeState = useState(!!props.recording);
  var active = activeState[0], setActive = activeState[1];
  var tickState = useState(0);
  var setTick = tickState[1];

  var load = function() {
    if (!roomId) return;
    fetch('/api/recordings/iso/' + encodeURIComponent(roomId), { headers: authHeaders() })
      .then(function(r) { return r.ok ? r.json() : null; })
      .then(function(d) { if (d) { setData(d); setActive(!!(d.status && d.status.active)); } })
      .catch(function() {});
  };

  useEffect(function() {
    load();
    var iv = setInterval(function() { load(); setTick(function(n) { return n + 1; }); }, 5000);
    return function() { clearInterval(iv); };
  }, [roomId]);

  useEffect(function() {
    if (!socket) return undefined;
    var on = function(d) { setActive(!!(d && d.active)); setTimeout(load, 2500); };
    socket.on('iso-recording', on);
    return function() { socket.off('iso-recording', on); };
  }, [socket, roomId]);

  var toggle = function() {
    if (!socket || busy) return;
    setBusy(true);
    socket.timeout(15000).emit(active ? 'iso-record-stop' : 'iso-record-start', {}, function(err, res) {
      setBusy(false);
      if (err || !res || !res.ok) { addToast('Recording: ' + ((res && res.error) || 'no answer'), 'error'); return; }
      setActive(!active);
      addToast(active ? 'Recording stopped. Last chunks are uploading.' : 'Recording every guest separately', 'success');
      setTimeout(load, 1500);
    });
  };

  var st = data && data.status;
  var files = (data && data.files) || [];
  // Group by session → guest.
  var sessions = [];
  var bySess = {};
  files.forEach(function(f) {
    if (!bySess[f.sessionId]) { bySess[f.sessionId] = { id: f.sessionId, guests: {}, order: [] }; sessions.push(bySess[f.sessionId]); }
    var s = bySess[f.sessionId];
    if (!s.guests[f.guestId]) { s.guests[f.guestId] = { name: f.name, files: [] }; s.order.push(f.guestId); }
    s.guests[f.guestId].files.push(f);
  });
  sessions.forEach(function(s) { s.order.forEach(function(g) { s.guests[g].files.sort(function(a, b) { return a.take - b.take || a.seq - b.seq; }); }); });

  var label = { fontFamily: "'DM Mono',monospace", fontSize: 9, color: MUTED, letterSpacing: 1 };
  // ✏️ Name a recording; the name is used in downloaded file names too.
  var titles = (data && data.titles) || {};
  var whenOf = function(id) { return id.slice(0, 16).replace(/T(\d\d)-(\d\d)$/, ' $1:$2'); };
  var renameState = useState(null);
  var renaming = renameState[0], setRenaming = renameState[1];   // { id, text }
  var saveTitle = function(e) {
    if (e) e.preventDefault();
    if (!renaming) return;
    var r = renaming;
    fetch('/api/recordings/iso/' + encodeURIComponent(roomId) + '/title', {
      method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
      body: JSON.stringify({ sessionId: r.id, title: r.text })
    }).then(function(res) { return res.json().then(function(j) { return { ok: res.ok, j: j }; }); })
      .then(function(x) {
        if (!x.ok) { addToast((x.j && x.j.error) || 'Could not rename', 'error'); return; }
        setRenaming(null);
        setData(function(d) { if (!d) return d; var t = Object.assign({}, d.titles || {}); if (x.j.title) t[r.id] = x.j.title; else delete t[r.id]; return Object.assign({}, d, { titles: t }); });
        load();
      })
      .catch(function() { addToast('Could not rename', 'error'); });
  };
  // 🎧 one clean sound file per person per take (the server joins the parts).
  var soundFor = function(sessionId, guestId) {
    return ((data && data.takes) || []).filter(function(t) { return t.sessionId === sessionId && t.guestId === guestId; })
      .sort(function(a, b) { return a.take - b.take; });
  };

  return (
    <div data-testid="iso-record-card" style={{ borderTop: '1px solid ' + BORDER, paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, color: 'var(--gold-ink)', letterSpacing: 1.5 }}>RECORD EACH GUEST</div>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: MUTED }}>
            One file per person, saved in {st && st.segmentSeconds ? Math.round(st.segmentSeconds / 60) || 1 : 5}-minute chunks as you go
          </div>
        </div>
        <button data-testid="iso-record-toggle" onClick={toggle} disabled={busy}
          style={{ minHeight: 40, padding: '0 14px', borderRadius: 10, cursor: busy ? 'wait' : 'pointer', fontFamily: "'DM Mono',monospace", fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap',
            background: active ? 'rgba(255,26,60,.18)' : 'rgba(var(--gold-rgb),.12)', border: '1px solid ' + (active ? 'rgba(255,26,60,.55)' : 'rgba(var(--gold-rgb),.45)'), color: active ? RED : GOLD }}>
          {busy ? '…' : active ? '■ STOP' : '⏺ RECORD'}
        </button>
      </div>

      {active && st && st.active && (
        <div data-testid="iso-record-live" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: RED }}>● REC {clock(Date.now() - st.startedAt)}</div>
          {st.guests.map(function(g) {
            return (
              <div key={g.guestId} style={{ display: 'flex', gap: 8, fontFamily: "'DM Mono',monospace", fontSize: 10, color: TEXT }}>
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.recording ? '● ' : '○ '}{g.name}</span>
                <span style={{ color: g.failed ? RED : MUTED }}>{g.uploaded}/{g.chunks} saved{g.failed ? ' · ' + g.failed + ' failed' : ''} · {mb(g.bytes)}</span>
              </div>
            );
          })}
          {!st.guests.length && <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: MUTED }}>Waiting for cameras…</div>}
        </div>
      )}

      {data && data.storage === 'local' && (
        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: MUTED }}>Files are kept on the SeeWhy server (cloud storage isn't set up).</div>
      )}

      {sessions.length > 0 && (
        <div data-testid="iso-record-files" style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
          <div style={label}>RECORDINGS</div>
          {sessions.slice(0, 5).map(function(s) {
            return (
              <div key={s.id} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                {renaming && renaming.id === s.id ? (
                  <form onSubmit={saveTitle} data-testid="iso-rename-form" style={{ display: 'flex', gap: 5 }}>
                    <input autoFocus maxLength={80} value={renaming.text} placeholder="e.g. Episode 12 with Gus" aria-label="Recording name" data-testid="iso-rename-input"
                      onChange={function(e) { setRenaming({ id: s.id, text: e.target.value }); }}
                      onKeyDown={function(e) { if (e.key === 'Escape') setRenaming(null); }}
                      style={{ flex: 1, minWidth: 0, fontSize: 13, padding: '4px 7px', borderRadius: 5, border: '1px solid ' + BORDER, background: 'transparent', color: TEXT }} />
                    <button type="submit" data-testid="iso-rename-save" style={{ border: 0, borderRadius: 5, padding: '4px 10px', fontWeight: 700, background: GOLD, color: '#1a1a1a', cursor: 'pointer' }}>Save</button>
                  </form>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {titles[s.id]
                      ? <span data-testid="iso-session-title" style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 14, color: TEXT }}>{titles[s.id]} <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, fontWeight: 400, color: MUTED }}>{whenOf(s.id)}</span></span>
                      : <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: MUTED }}>{whenOf(s.id)}</span>}
                    <button type="button" data-testid="iso-rename" aria-label={titles[s.id] ? 'Rename recording' : 'Name this recording'} title="Name it: the name goes into the downloaded file names"
                      onClick={function() { setRenaming({ id: s.id, text: titles[s.id] || '' }); }}
                      style={{ border: 0, background: 'transparent', color: MUTED, cursor: 'pointer', fontSize: 11, padding: '2px 4px', minHeight: 24 }}>✏️{titles[s.id] ? '' : ' Name it'}</button>
                  </div>
                )}
                {s.order.map(function(gid) {
                  var g = s.guests[gid];
                  return (
                    <div key={gid} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 5 }}>
                      <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 600, fontSize: 13, color: TEXT, minWidth: 80 }}>{g.name}</span>
                      {soundFor(s.id, gid).map(function(t, i, all) {
                        return (
                          <a key={'snd' + t.take} href={t.audioUrl} download data-testid="iso-audio-link"
                            title="Their sound only, as one file from the start (.ogg). For podcast editing."
                            style={{ fontSize: 11, fontWeight: 700, color: TEXT, border: '1px solid ' + BORDER, borderRadius: 5, padding: '1px 7px', textDecoration: 'none', background: 'rgba(var(--gold-rgb),.1)' }}>
                            🎧 Sound{all.length > 1 ? ' ' + t.take : ''}
                          </a>
                        );
                      })}
                      {g.files.map(function(f) {
                        var lbl = (f.take > 1 ? 't' + f.take + '·' : '') + (f.seq + 1);
                        return f.url
                          ? <a key={f.take + '-' + f.seq} href={f.url} download data-testid="iso-file-link"
                              title={mb(f.bytes) + (f.status === 'failed' ? ' · upload failed, kept on server' : '')}
                              style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: f.status === 'failed' ? RED : GOLD, border: '1px solid ' + BORDER, borderRadius: 5, padding: '1px 6px', textDecoration: 'none' }}>{lbl}</a>
                          : <span key={f.take + '-' + f.seq} style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: MUTED, padding: '1px 6px' }}>{lbl}…</span>;
                      })}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
      <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: MUTED, lineHeight: 1.5 }}>
        Everyone in the room sees that you're recording. Backstage guests aren't recorded. Files are .mkv (original quality, no re-encode); chunks play back to back.
      </div>
    </div>
  );
}
