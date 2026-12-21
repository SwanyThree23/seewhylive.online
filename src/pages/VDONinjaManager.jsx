import React, { useState } from 'react';
import {
  Video, Copy, Plus, Trash2, RefreshCw, Settings,
  ExternalLink,
} from 'lucide-react';
import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
import AppSelect from '@/components/ui/AppSelect';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var BG    = '#07050A';
var GOLD  = '#C9A84C';
var BURG  = '#6B1F2A';
var GREEN = '#6DBF7E';
var DIM   = 'rgba(255,255,255,0.45)';
var FONT_FAMILY = 'Barlow Condensed, sans-serif';

var BASE = 'https://vdo.ninja';

var GUEST_ROLES = [
  { id: 'guest',    label: 'Guest (Camera)',    desc: 'Standard video/audio guest' },
  { id: 'director', label: 'Director',          desc: 'Control room — no camera shown' },
  { id: 'view',     label: 'Viewer Only',       desc: 'Watch-only, no camera access' },
  { id: 'push',     label: 'Push (Screenshare)', desc: 'Share screen as source' },
];

var QUALITY_PRESETS = [
  { id: 'low',    label: '480p Low',    videoWidth: 640,  videoHeight: 480,  bitrate: 500  },
  { id: 'medium', label: '720p Medium', videoWidth: 1280, videoHeight: 720,  bitrate: 2000 },
  { id: 'high',   label: '1080p High',  videoWidth: 1920, videoHeight: 1080, bitrate: 4000 },
  { id: 'ultra',  label: '4K Ultra',   videoWidth: 3840, videoHeight: 2160, bitrate: 8000 },
];

var STORAGE_KEY = 'swl_vdo_sessions';

function loadSessions() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); } catch(e) { return []; }
}
function saveSessions(s) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch(e) {}
}

function randomId(len) {
  var l = len || 6;
  return Math.random().toString(36).slice(2, 2 + l).toUpperCase();
}

function buildGuestLink(roomId, options) {
  var opts = options || {};
  var params = new URLSearchParams();
  if (opts.quality) {
    var q = QUALITY_PRESETS.find(function(p) { return p.id === opts.quality; });
    if (q) {
      params.set('width', q.videoWidth);
      params.set('height', q.videoHeight);
      params.set('videobitrate', q.bitrate);
    }
  }
  if (opts.noAudio) params.set('noaudio', '1');
  if (opts.noVideo) params.set('novideo', '1');
  if (opts.audioOnly) { params.set('novideo', '1'); }
  if (opts.effects) params.set('effects', '1');
  if (opts.record) params.set('record', '1');
  if (opts.label) params.set('label', encodeURIComponent(opts.label));
  if (opts.muted) params.set('muted', '1');

  var paramStr = params.toString();
  var base = BASE + '/?push=' + roomId;
  return paramStr ? base + '&' + paramStr : base;
}

function buildViewLink(roomId, options) {
  var opts = options || {};
  var params = new URLSearchParams();
  if (opts.label) params.set('label', encodeURIComponent(opts.label));
  var paramStr = params.toString();
  var base = BASE + '/?view=' + roomId;
  return paramStr ? base + '&' + paramStr : base;
}

function buildDirectorLink(roomId) {
  return BASE + '/?director=' + roomId;
}

function buildRoomLink(roomId) {
  return BASE + '/?room=' + roomId;
}

var inp = {
  width: '100%', padding: '8px 12px', borderRadius: 8,
  background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(201,168,76,0.22)',
  color: 'rgba(255,255,255,0.9)', fontSize: 13, fontFamily: FONT_FAMILY,
  outline: 'none', boxSizing: 'border-box',
};

function GuestCard(props) {
  var guest = props.guest;
  var roomId = props.roomId;
  var onRemove = props.onRemove;
  var onUpdate = props.onUpdate;
  var [showOptions, setShowOptions] = useState(false);
  var guestLink = buildGuestLink(roomId, { quality: guest.quality, label: guest.name, muted: guest.muted, noAudio: guest.noAudio, effects: guest.effects });
  var viewLink = buildViewLink(guest.streamId || roomId, { label: guest.name });

  function copy(url) {
    navigator.clipboard.writeText(url).then(function() { toast.success('Link copied!'); }).catch(function() {});
  }

  var roleMatch = GUEST_ROLES.find(function(r) { return r.id === guest.role; });
  var qualMatch = QUALITY_PRESETS.find(function(q) { return q.id === guest.quality; });

  return (
    <div style={{ borderRadius: 12, background: 'rgba(13,6,24,0.8)', border: '1px solid rgba(255,255,255,0.07)', overflow: 'hidden' }}>
      <div style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ width: 8, height: 8, borderRadius: '50%', background: guest.connected ? GREEN : 'rgba(255,255,255,0.2)', flexShrink: 0 }} />
        <Video style={{ width: 14, height: 14, color: GOLD, flexShrink: 0 }} />
        <div style={{ flex: 1 }}>
          <p style={{ fontSize: 13, fontWeight: 800, color: '#fff', fontFamily: FONT_FAMILY }}>{guest.name || 'Unnamed Guest'}</p>
          <p style={{ fontSize: 10, color: DIM, fontFamily: FONT_FAMILY }}>{(roleMatch && roleMatch.label) || 'Guest'} · {(qualMatch && qualMatch.label) || '720p'}</p>
        </div>
        <button onClick={function() { copy(guestLink); }} title="Copy guest link" style={{ padding: '5px 10px', borderRadius: 6, background: GOLD + '15', border: '1px solid ' + GOLD + '35', color: GOLD, cursor: 'pointer', fontSize: 10, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4, fontFamily: FONT_FAMILY }}>
          <Copy style={{ width: 11, height: 11 }} /> Guest Link
        </button>
        <button onClick={function() { setShowOptions(!showOptions); }} style={{ padding: '5px 7px', borderRadius: 6, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)', color: DIM, cursor: 'pointer' }}>
          <Settings style={{ width: 13, height: 13 }} />
        </button>
        <button onClick={onRemove} style={{ padding: '5px 7px', borderRadius: 6, background: 'rgba(107,31,42,0.08)', border: '1px solid rgba(107,31,42,0.2)', color: BURG, cursor: 'pointer' }}>
          <Trash2 style={{ width: 12, height: 12 }} />
        </button>
      </div>

      {/* Link preview */}
      <div style={{ padding: '0 14px 10px', display: 'flex', gap: 6 }}>
        <div style={{ flex: 1, padding: '5px 8px', borderRadius: 7, background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.04)', fontSize: 9, color: DIM, fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {guestLink}
        </div>
        <button onClick={function() { window.open(guestLink, '_blank', 'noopener,noreferrer'); }} title="Open guest link" style={{ padding: '5px 7px', borderRadius: 6, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.06)', color: DIM, cursor: 'pointer' }}>
          <ExternalLink style={{ width: 11, height: 11 }} />
        </button>
      </div>

      {showOptions && (
        <div style={{ padding: '10px 14px', borderTop: '1px solid rgba(255,255,255,0.05)', background: 'rgba(0,0,0,0.2)', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div>
              <label style={{ fontSize: 9, color: DIM, fontFamily: FONT_FAMILY }}>Guest Name (label)</label>
              <input value={guest.name} onChange={function(e) { onUpdate(Object.assign({}, guest, { name: e.target.value })); }}
                placeholder="Guest label" style={Object.assign({}, inp, { marginTop: 4, fontSize: 11 })} />
            </div>
            <div>
              <label style={{ fontSize: 9, color: DIM, fontFamily: FONT_FAMILY }}>Quality</label>
              <AppSelect value={guest.quality} onChange={function(e) { onUpdate(Object.assign({}, guest, { quality: e.target.value })); }}
                style={Object.assign({}, inp, { marginTop: 4, fontSize: 11 })}>
                {QUALITY_PRESETS.map(function(q) { return <option key={q.id} value={q.id}>{q.label}</option>; })}
              </AppSelect>
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {[
              { key: 'muted', label: '🔇 Start Muted' },
              { key: 'noVideo', label: '📵 Audio Only' },
              { key: 'effects', label: '✨ Video Effects' },
              { key: 'record', label: '🔴 Auto Record' },
            ].map(function(opt) {
              var patch = {};
              patch[opt.key] = !guest[opt.key];
              return (
                <button key={opt.key} onClick={function() { onUpdate(Object.assign({}, guest, patch)); }} style={{
                  padding: '4px 10px', borderRadius: 20, cursor: 'pointer', fontSize: 10, fontWeight: 700, fontFamily: FONT_FAMILY,
                  background: guest[opt.key] ? GOLD + '20' : 'rgba(0,0,0,0.3)',
                  border: '1px solid ' + (guest[opt.key] ? GOLD + '50' : 'rgba(255,255,255,0.07)'),
                  color: guest[opt.key] ? GOLD : DIM,
                }}>{opt.label}</button>
              );
            })}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button onClick={function() { copy(guestLink); }} style={{ flex: 1, padding: '7px 0', borderRadius: 8, cursor: 'pointer', background: GOLD + '18', border: '1px solid ' + GOLD + '40', color: GOLD, fontSize: 11, fontWeight: 800, fontFamily: FONT_FAMILY }}>
              📋 Copy Guest Link
            </button>
            <button onClick={function() { copy(viewLink); }} style={{ flex: 1, padding: '7px 0', borderRadius: 8, cursor: 'pointer', background: 'rgba(109,191,126,0.08)', border: '1px solid rgba(109,191,126,0.25)', color: GREEN, fontSize: 11, fontWeight: 800, fontFamily: FONT_FAMILY }}>
              👁 Copy View Link
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function VDONinjaManager() {
  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });
  var [sessions, setSessions] = useState(loadSessions);
  var [activeSessionId, setActiveSessionId] = useState(null);
  var [newSessionName, setNewSessionName] = useState('');
  var [customRoomId, setCustomRoomId] = useState('');

  var activeSession = sessions.find(function(s) { return s.id === activeSessionId; });

  function createSession() {
    var name = newSessionName.trim() || ('Session ' + (sessions.length + 1));
    var roomId = customRoomId.trim() || randomId(8);
    var session = {
      id: Date.now().toString(36),
      name: name,
      roomId: roomId,
      guests: [],
      createdAt: Date.now(),
    };
    var updated = sessions.concat([session]);
    setSessions(updated);
    saveSessions(updated);
    setActiveSessionId(session.id);
    setNewSessionName('');
    setCustomRoomId('');
    toast.success('Session "' + name + '" created.');
  }

  function deleteSession(id) {
    var updated = sessions.filter(function(s) { return s.id !== id; });
    setSessions(updated);
    saveSessions(updated);
    if (activeSessionId === id) setActiveSessionId(null);
  }

  function addGuest() {
    if (!activeSession) return;
    var guest = {
      id: Date.now().toString(36),
      name: 'Guest ' + (((activeSession.guests && activeSession.guests.length) || 0) + 1),
      role: 'guest',
      quality: 'medium',
      streamId: randomId(6),
      muted: false,
      noVideo: false,
      effects: false,
      record: false,
      connected: false,
    };
    updateSession(activeSessionId, { guests: (activeSession.guests || []).concat([guest]) });
    toast.success('Guest slot added.');
  }

  function updateSession(id, patch) {
    var updated = sessions.map(function(s) { return s.id === id ? Object.assign({}, s, patch) : s; });
    setSessions(updated);
    saveSessions(updated);
  }

  function updateGuest(guestId, guestPatch) {
    if (!activeSession) return;
    var guests = activeSession.guests.map(function(g) { return g.id === guestId ? Object.assign({}, g, guestPatch) : g; });
    updateSession(activeSessionId, { guests: guests });
  }

  function removeGuest(guestId) {
    if (!activeSession) return;
    var guests = activeSession.guests.filter(function(g) { return g.id !== guestId; });
    updateSession(activeSessionId, { guests: guests });
  }

  function copy(url) {
    navigator.clipboard.writeText(url).then(function() { toast.success('Copied!'); }).catch(function() {});
  }

  return (
    <div style={{ minHeight: '100vh', background: BG, fontFamily: FONT_FAMILY, paddingBottom: 40 }}>

      {/* Header */}
      <div style={{ position: 'sticky', top: 0, zIndex: 20, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(7,5,10,0.97)', borderBottom: '1px solid rgba(201,168,76,0.12)', backdropFilter: 'blur(12px)' }}>
        <div style={{ width: 32, height: 32, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', background: GOLD + '20', border: '1px solid ' + GOLD + '40' }}>
          <Video style={{ width: 16, height: 16, color: GOLD }} />
        </div>
        <div style={{ flex: 1 }}>
          <h1 style={{ fontSize: 18, fontWeight: 900, color: '#fff', lineHeight: 1, fontFamily: FONT_FAMILY }}>VDO.ninja Manager</h1>
          <p style={{ fontSize: 11, color: DIM, fontFamily: FONT_FAMILY }}>Generate and manage guest links for browser-based WebRTC streaming</p>
        </div>
      </div>

      <div style={{ maxWidth: 1000, margin: '0 auto', padding: '16px', display: 'flex', gap: 16 }}>

        {/* Left: Sessions list */}
        <div style={{ width: 240, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ borderRadius: 12, background: 'rgba(13,6,24,0.8)', border: '1px solid rgba(255,255,255,0.07)', padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <p style={{ fontSize: 10, fontWeight: 700, color: GOLD, letterSpacing: 1, textTransform: 'uppercase' }}>New Session</p>
            <input value={newSessionName} onChange={function(e) { setNewSessionName(e.target.value); }}
              placeholder="Session name" style={Object.assign({}, inp, { fontSize: 12 })} />
            <div style={{ display: 'flex', gap: 6 }}>
              <input value={customRoomId} onChange={function(e) { setCustomRoomId(e.target.value); }}
                placeholder="Room ID (auto)" style={Object.assign({}, inp, { fontSize: 11, flex: 1 })} />
              <button onClick={function() { setCustomRoomId(randomId(8)); }} title="Generate ID" style={{ padding: '7px 9px', borderRadius: 7, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: DIM, cursor: 'pointer' }}>
                <RefreshCw style={{ width: 12, height: 12 }} />
              </button>
            </div>
            <button onClick={createSession} style={{ padding: '8px 0', borderRadius: 8, cursor: 'pointer', background: GOLD + '20', border: '1px solid ' + GOLD + '50', color: GOLD, fontSize: 12, fontWeight: 800, textTransform: 'uppercase', fontFamily: FONT_FAMILY }}>
              <Plus style={{ width: 12, height: 12, display: 'inline', marginRight: 4 }} /> Create Session
            </button>
          </div>

          {sessions.map(function(s) {
            return (
              <button key={s.id} onClick={function() { setActiveSessionId(s.id); }} style={{
                width: '100%', padding: '10px 12px', borderRadius: 10, textAlign: 'left', cursor: 'pointer',
                background: activeSessionId === s.id ? GOLD + '16' : 'rgba(13,6,24,0.8)',
                border: '1px solid ' + (activeSessionId === s.id ? GOLD + '45' : 'rgba(255,255,255,0.06)'),
                display: 'flex', alignItems: 'center', gap: 8,
              }}>
                <div style={{ flex: 1 }}>
                  <p style={{ fontSize: 12, fontWeight: 800, color: activeSessionId === s.id ? GOLD : '#fff', fontFamily: FONT_FAMILY }}>{s.name}</p>
                  <p style={{ fontSize: 9, color: DIM, fontFamily: FONT_FAMILY }}>Room: {s.roomId} · {(s.guests && s.guests.length) || 0} guests</p>
                </div>
                <button onClick={function(e) { e.stopPropagation(); deleteSession(s.id); }} style={{ padding: '3px 5px', borderRadius: 5, background: 'rgba(107,31,42,0.08)', border: '1px solid rgba(107,31,42,0.15)', color: BURG, cursor: 'pointer' }}>
                  <Trash2 style={{ width: 10, height: 10 }} />
                </button>
              </button>
            );
          })}

          {sessions.length === 0 && (
            <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.2)', textAlign: 'center', padding: '20px 0', fontFamily: FONT_FAMILY }}>
              No sessions yet. Create one above.
            </p>
          )}
        </div>

        {/* Right: Session detail */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {activeSession ? (
            <React.Fragment>
              {/* Session info */}
              <div style={{ borderRadius: 12, background: 'rgba(13,6,24,0.8)', border: '1px solid rgba(201,168,76,0.2)', padding: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                  <div>
                    <h2 style={{ fontSize: 16, fontWeight: 900, color: '#fff', fontFamily: FONT_FAMILY }}>{activeSession.name}</h2>
                    <p style={{ fontSize: 11, color: DIM, fontFamily: FONT_FAMILY }}>Room ID: <span style={{ color: GOLD, fontFamily: 'monospace' }}>{activeSession.roomId}</span></p>
                  </div>
                  <button onClick={addGuest} style={{ padding: '7px 14px', borderRadius: 8, cursor: 'pointer', background: GOLD + '20', border: '1px solid ' + GOLD + '50', color: GOLD, fontSize: 11, fontWeight: 800, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 4, fontFamily: FONT_FAMILY }}>
                    <Plus style={{ width: 12, height: 12 }} /> Add Guest
                  </button>
                </div>

                {/* Quick links */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                  {[
                    { label: 'Director Link', url: buildDirectorLink(activeSession.roomId), desc: 'Full control room', color: GOLD },
                    { label: 'Room Link', url: buildRoomLink(activeSession.roomId), desc: 'All guests in one room', color: GREEN },
                    { label: 'View Link', url: buildViewLink(activeSession.roomId), desc: 'Watch-only output', color: '#3B82F6' },
                  ].map(function(link) {
                    return (
                      <div key={link.label} style={{ borderRadius: 9, background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.06)', padding: '10px 12px' }}>
                        <p style={{ fontSize: 11, fontWeight: 800, color: link.color, fontFamily: FONT_FAMILY, marginBottom: 2 }}>{link.label}</p>
                        <p style={{ fontSize: 9, color: DIM, fontFamily: FONT_FAMILY, marginBottom: 8 }}>{link.desc}</p>
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button onClick={function() { copy(link.url); }} style={{ flex: 1, padding: '5px 0', borderRadius: 6, cursor: 'pointer', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)', color: DIM, fontSize: 9, fontWeight: 700, fontFamily: FONT_FAMILY }}>
                            Copy
                          </button>
                          <button onClick={function() { window.open(link.url, '_blank', 'noopener,noreferrer'); }} style={{ padding: '5px 7px', borderRadius: 6, cursor: 'pointer', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)', color: DIM }}>
                            <ExternalLink style={{ width: 10, height: 10 }} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Guest slots */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {((activeSession.guests && activeSession.guests.length) || 0) === 0 && (
                  <div style={{ textAlign: 'center', padding: '30px 0', color: 'rgba(255,255,255,0.2)', fontSize: 12, fontFamily: FONT_FAMILY }}>
                    No guest slots yet. Hit <strong style={{ color: GOLD }}>Add Guest</strong> to create one.
                  </div>
                )}
                {(activeSession.guests || []).map(function(guest) {
                  return (
                    <GuestCard key={guest.id} guest={guest} roomId={activeSession.roomId}
                      onRemove={function() { removeGuest(guest.id); }}
                      onUpdate={function(g) { updateGuest(guest.id, g); }} />
                  );
                })}
              </div>

              {/* VDO.ninja info */}
              <div style={{ borderRadius: 10, padding: '10px 14px', background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.05)', fontSize: 11, color: DIM, fontFamily: FONT_FAMILY }}>
                <strong style={{ color: GOLD }}>How it works:</strong> VDO.ninja is a free, browser-based WebRTC tool. Send the Guest Link to panelists — they open it in Chrome/Firefox, allow camera access, and their video appears in your OBS/studio via the View link or Director room. No downloads required.
              </div>
            </React.Fragment>
          ) : (
            <div style={{ textAlign: 'center', padding: '60px 20px', color: 'rgba(255,255,255,0.2)', fontSize: 14, fontFamily: FONT_FAMILY }}>
              <Video style={{ width: 40, height: 40, margin: '0 auto 16px', opacity: 0.2 }} />
              Select or create a session to manage VDO.ninja guest links.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
