// Standalone panel room accessible via /panel/:slug
// Renders the full PanelGrid for viewers and panelists who navigate directly to a panel URL.
import React, { useState, useEffect, useRef, Suspense } from 'react';
import { getSocket } from '../socket.js';
import rtcManager from '../webrtc.js';
import { cleanName, isRealName, savedName } from '../displayName.js';

var PanelGrid = React.lazy(function() { return import('../components/panel/PanelGrid.jsx'); });

var GOLD = 'var(--gold)';
var CREAM = 'var(--text)';
var BG = 'var(--bg)';
var RED = '#FF1A3C';

var API = (typeof window !== 'undefined' && window.location.hostname === 'localhost')
  ? 'http://localhost:3001'
  : 'https://api.seewhylive.online';

export default function PanelStandalonePage(props) {
  var slug = props.slug;
  var [streamInfo, setStreamInfo] = useState(null);
  var [error, setError] = useState(null);
  var [loading, setLoading] = useState(true);
  var [socketReady, setSocketReady] = useState(false);
  var [toasts, setToasts] = useState([]);
  var [userId, setUserId] = useState('viewer-' + Math.random().toString(36).slice(2, 8));
  // No anonymous viewers or panel guests: a display name is required.
  var [username, setUsername] = useState(function() { return savedName(); });
  var [nameInput, setNameInput] = useState('');
  var [nameError, setNameError] = useState('');
  var submitName = function() {
    var n = cleanName(nameInput);
    if (!isRealName(n)) { setNameError('Pick a name people will see (not Guest, Viewer or Anonymous).'); return; }
    try { localStorage.setItem('sw_username', n); } catch (e) {}
    setUsername(n);
  };
  var socketRef = useRef(null);

  var addToast = function(msg, type) {
    var id = Date.now() + Math.random();
    setToasts(function(t) { return t.concat([{ id: id, msg: msg, type: type || 'info' }]); });
    setTimeout(function() {
      setToasts(function(t) { return t.filter(function(x) { return x.id !== id; }); });
    }, 4000);
  };

  useEffect(function() {
    if (!slug) { setError('No panel slug provided'); setLoading(false); return; }
    fetch(API + '/api/rooms/by-slug/' + encodeURIComponent(slug))
      .then(function(r) {
        if (!r.ok) throw new Error('Panel not found (HTTP ' + r.status + ')');
        return r.json();
      })
      .then(function(data) {
        setStreamInfo(data);
        setLoading(false);
      })
      .catch(function(err) {
        setError(err.message);
        setLoading(false);
      });
  }, [slug]);

  useEffect(function() {
    if (!streamInfo || !username) return;
    var socket = getSocket();
    socketRef.current = socket;

    var token = typeof window !== 'undefined' ? (localStorage.getItem('sw_token') || '') : '';
    socket.emit('join-room', {
      roomId: streamInfo.id,
      role: 'viewer',
      token: token,
      userId: userId,
      username: username,
    }, function(ack) {
      if (ack && ack.nameRequired) { setUsername(''); return; }
      if (ack && ack.error) addToast('Could not join: ' + ack.error, 'error');
    });

    socket.on('connect', function() { setSocketReady(true); });
    setSocketReady(socket.connected);

    rtcManager.connect(socket, streamInfo.id, userId, 'viewer').catch(function() {});

    return function() {
      rtcManager.disconnect && rtcManager.disconnect();
    };
  }, [streamInfo, username]);

  if (!loading && !error && !username) {
    return (
      <div style={{ background: BG, minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <div style={{ width: '100%', maxWidth: 360, background: 'var(--surf)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 14, padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ fontFamily: '"Bebas Neue", sans-serif', fontSize: 24, color: 'var(--gold-ink)', letterSpacing: 1.2, textAlign: 'center' }}>WHAT'S YOUR DISPLAY NAME?</div>
          <div style={{ color: 'var(--muted)', fontFamily: '"DM Mono", monospace', fontSize: 11, textAlign: 'center' }}>Everyone on a panel shows a name.</div>
          <input data-testid="panel-name-input" autoFocus maxLength={32} value={nameInput} placeholder="Enter your name..."
            onChange={function(e) { setNameInput(e.target.value); if (nameError) setNameError(''); }}
            onKeyDown={function(e) { if (e.key === 'Enter') submitName(); }}
            style={{ background: BG, border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 9, padding: '12px 14px', color: CREAM, fontSize: 17, outline: 'none' }} />
          {nameError ? <div style={{ color: '#FF6B81', fontFamily: '"DM Mono", monospace', fontSize: 11 }}>{nameError}</div> : null}
          <button data-testid="panel-name-join" onClick={submitName} disabled={!nameInput.trim()}
            style={{ background: nameInput.trim() ? 'linear-gradient(135deg,var(--gold),#A07830)' : 'var(--card2)', border: 'none', borderRadius: 9, padding: 12, color: 'var(--on-gold)', fontFamily: '"Bebas Neue", sans-serif', fontSize: 18, letterSpacing: 1.2, cursor: nameInput.trim() ? 'pointer' : 'default' }}>
            JOIN THE PANEL
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div style={{ background: BG, minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: CREAM, fontFamily: '"DM Sans", sans-serif', fontSize: 16 }}>Loading panel...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ background: BG, minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center', color: CREAM, fontFamily: '"DM Sans", sans-serif' }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}>📡</div>
          <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>Panel Not Found</div>
          <div style={{ color: '#888', fontSize: 14 }}>{error}</div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: BG, minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* Header */}
      <div style={{ padding: '12px 16px', borderBottom: '1px solid #222', display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ fontFamily: '"Bebas Neue", sans-serif', fontSize: 22, color: 'var(--gold-ink)', letterSpacing: 1.2 }}>SEEWHY</span>
        {streamInfo && (
          <span style={{ color: CREAM, fontFamily: '"DM Sans", sans-serif', fontSize: 14, fontWeight: 600, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {streamInfo.title || 'Live Panel'}
          </span>
        )}
        {streamInfo && streamInfo.is_live && (
          <span style={{ background: RED, color: CREAM, fontFamily: '"DM Sans", sans-serif', fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 4, letterSpacing: 1 }}>LIVE</span>
        )}
      </div>

      {/* Panel Grid */}
      <div style={{ flex: 1, padding: '8px 8px 0 8px', minHeight: 0 }}>
        <Suspense fallback={<div style={{ color: CREAM, padding: 24, fontFamily: '"DM Sans", sans-serif' }}>Loading panel grid...</div>}>
          {streamInfo && socketRef.current && (
            <PanelGrid
              socket={socketRef.current}
              roomId={streamInfo.id}
              userId={userId}
              username={username}
              isHost={false}
              rtcManager={rtcManager}
              guests={[]}
              addToast={addToast}
              panelInvite={null}
              setPanelInvite={function() {}}
              viewerCount={streamInfo.viewer_count || 0}
              isLive={streamInfo.is_live || false}
              uptime={0}
              streamTitle={streamInfo.title || ''}
            />
          )}
        </Suspense>
      </div>

      {/* Toast notifications */}
      <div style={{ position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)', zIndex: 9999, display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center', pointerEvents: 'none' }}>
        {toasts.map(function(t) {
          return (
            <div key={t.id} style={{ background: t.type === 'error' ? RED : 'var(--surf)', color: CREAM, padding: '8px 16px', borderRadius: 8, fontFamily: '"DM Sans", sans-serif', fontSize: 13, boxShadow: '0 4px 16px rgba(0,0,0,0.5)', border: '1px solid #333' }}>
              {t.msg}
            </div>
          );
        })}
      </div>
    </div>
  );
}
