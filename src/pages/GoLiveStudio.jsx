import React, { useReducer, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalMedia } from '../hooks/useLocalMedia';
import { readiness } from '@/lib/readiness';
import ReadinessLight from '@/components/live/ReadinessLight';
import WatchLinkShare from '@/components/live/WatchLinkShare';
import { StageToast, notifyStage, KeyTestButton, SameKeyLink, StickyGoLiveBar, usePhone } from '@/components/live/KeyTools';
import { rtmpTabUrl } from '@/lib/keyTest';
import { API_BASE as INGEST_API, API_ORIGIN as INGEST_ORIGIN, ensureMediaToken, fetchIngestCredentials, authHeaders as ingestAuthHeaders } from '@/lib/ingestApi';
import PipCameraTile from '../components/live/PipCameraTile';
import VoiceModulator from '../components/live/VoiceModulator';
import CueSoundboard from '../components/live/CueSoundboard';
import HarmonicGate from '../components/live/HarmonicGate';
import InstantReelSyndication from '../components/live/InstantReelSyndication';
import PreJoinSettingsModal from '../components/live/PreJoinSettingsModal';
import LiveCaptionOverlay from '../components/live/LiveCaptionOverlay';
import StreamHealthDashboard from '../components/streaming/StreamHealthDashboard';
import BitratePresets from '../components/streaming/BitratePresets';
import DestinationsManager from '../components/streaming/DestinationsManager';
import ChatModeration from '../components/live/ChatModeration';
import CameraSourcePicker from '../components/streaming/CameraSourcePicker';
import MultiGuestPanel from '../components/streaming/MultiGuestPanel';
import GreenroomQueue from '../components/streaming/GreenroomQueue';
import StreamMetadataEditor from '../components/streaming/StreamMetadataEditor';
import EnhancedIngestPanel from '../components/streaming/EnhancedIngestPanel';
import StreamingPresets from '../components/streaming/StreamingPresets';
import StreamAnalyticsDashboard from '../components/streaming/StreamAnalyticsDashboard';
import RTMPFanoutPanel from '../components/streaming/RTMPFanoutPanel';
import GuestInviteGenerator from '../components/streaming/GuestInviteGenerator';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import ContentRecommendations from '../components/social/ContentRecommendations';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import ShareToSocial from '../components/social/ShareToSocial';
import {
  Radio, Mic, Shield, ChevronRight,
  AlertTriangle, Square, Volume2, Activity, Youtube, Twitch, Facebook,
  ToggleLeft, ToggleRight, Eye, Settings, Download, RefreshCw
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var RTMP_URL = 'rtmp://ingest.seewhylive.online/live'; // until the API answers
var CREATOR_SPLIT = 0.90;

var SCENES = [
  { id: 'main', label: 'Main Broadcast', icon: '📺' },
  { id: 'facecam', label: 'Face Cam Only', icon: '🎥' },
  { id: 'game', label: 'Game Focus', icon: '🁣' },
  { id: 'splitpk', label: 'Split Screen PK', icon: '⚔️' },
  { id: 'bracket', label: 'Tournament Bracket', icon: '🏆' },
  { id: 'brb', label: 'Be Right Back', icon: '☕' },
  { id: 'outro', label: 'Outro', icon: '👋' },
];

var DESTINATIONS = [
  { id: 'seewhy', label: 'SeeWhy LIVE', color: '#d4af37', required: true },
  { id: 'youtube', label: 'YouTube', color: '#FF0000', icon: Youtube },
  { id: 'twitch', label: 'Twitch', color: '#9146FF', icon: Twitch },
  { id: 'facebook', label: 'Facebook', color: '#1877F2', icon: Facebook },
];

var initState = {
  phase: 'preflight', // preflight | countdown | live | ended
  countdown: null,
  scene: 'main',
  lowerThirdText: 'SeeWhy LIVE — Washington Classic',
  showLowerThird: false,
  micVol: 80,
  streamVol: 100,
  destinations: { seewhy: true, youtube: false, twitch: false, facebook: false },
  uptime: 0,
  bitrate: 0,
  fps: 0,
  droppedFrames: 0,
  latency: 0,
  viewerCount: 0,
  peakViewers: 0,
  guardianStatus: 'ARMED',
  checklist: {
    camera: false,
    mic: false,
    rtmp: false,
    streamKey: true,
    network: false,
    guardian: true,
    overlay: false,
  },
};

function reducer(state, action) {
  switch (action.type) {
    case 'SET_PHASE': return { ...state, phase: action.payload };
    case 'SET_COUNTDOWN': return { ...state, countdown: action.payload };
    case 'SET_SCENE': return { ...state, scene: action.payload };
    case 'SET_LOWER_THIRD_TEXT': return { ...state, lowerThirdText: action.payload };
    case 'TOGGLE_LOWER_THIRD': return { ...state, showLowerThird: !state.showLowerThird };
    case 'SET_MIC_VOL': return { ...state, micVol: action.payload };
    case 'SET_STREAM_VOL': return { ...state, streamVol: action.payload };
    case 'TOGGLE_DESTINATION':
      if (action.payload === 'seewhy') return state;
      return { ...state, destinations: { ...state.destinations, [action.payload]: !state.destinations[action.payload] } };
    case 'TICK_UPTIME': return { ...state, uptime: state.uptime + 1 };
    case 'UPDATE_HEALTH':
      return {
        ...state,
        bitrate: action.payload.bitrate,
        fps: action.payload.fps,
        droppedFrames: action.payload.droppedFrames,
        latency: action.payload.latency,
        viewerCount: action.payload.viewerCount,
        peakViewers: Math.max(state.peakViewers, action.payload.viewerCount),
      };
    case 'CHECK_ITEM':
      return { ...state, checklist: { ...state.checklist, [action.payload]: true } };
    case 'UNCHECK_ITEM':
      return { ...state, checklist: { ...state.checklist, [action.payload]: false } };
    case 'PANIC': return { ...state, scene: 'brb', showLowerThird: false };
    default: return state;
  }
}

function formatUptime(secs) {
  var h = Math.floor(secs / 3600);
  var m = Math.floor((secs % 3600) / 60);
  var s = secs % 60;
  return (h > 0 ? String(h).padStart(2, '0') + ':' : '') +
    String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

function CheckRow({ label, checked, onCheck, onUncheck }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
      <span style={{ color: checked ? '#d4af37' : 'rgba(255,255,255,0.5)', fontSize: 13, fontFamily: 'Barlow Condensed, sans-serif' }}>{label}</span>
      <button
        onClick={function() { if (checked) { onUncheck(); } else { onCheck(); } }}
        style={{ width: 28, height: 28, borderRadius: 6, border: checked ? '1px solid #d4af37' : '1px solid rgba(255,255,255,0.2)', background: checked ? 'rgba(212,175,55,0.15)' : 'rgba(255,255,255,0.05)', cursor: 'pointer', color: checked ? '#d4af37' : 'rgba(255,255,255,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}
      >
        {checked ? '✓' : ''}
      </button>
    </div>
  );
}

function StatBox({ label, value, unit, color, warn }) {
  return (
    <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: '10px 14px', minWidth: 90 }}>
      <div style={{ fontSize: 20, fontWeight: 900, color: warn ? '#ff4444' : (color || '#d4af37'), fontFamily: 'Barlow Condensed, sans-serif', lineHeight: 1 }}>{value}<span style={{ fontSize: 11, fontWeight: 400, color: 'rgba(255,255,255,0.4)', marginLeft: 2 }}>{unit}</span></div>
      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.35)', marginTop: 2, fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.06em' }}>{label}</div>
    </div>
  );
}

// Is an encoder publishing to the creator's channel? (MediaMTX ready/done hooks)
// Shown as the readiness light: grey / amber / green (docs/DESIGN_SPEC_LIVE.md).
function IngressPill(props) {
  var channelId = props.channelId;
  var [status, setStatus] = useState({ connected: false });
  var [lastOnAt, setLastOnAt] = useState(0);
  var [now, setNow] = useState(Date.now());
  useEffect(function() {
    if (!channelId) return;
    function poll() {
      fetch(INGEST_API + '/ingest-status?roomId=' + encodeURIComponent(channelId), { headers: ingestAuthHeaders() })
        .then(function(r) { if (!r.ok) throw new Error('status ' + r.status); return r.json(); })
        .then(function(d) {
          setStatus(d || { connected: false });
          if (d && d.connected) setLastOnAt(Date.now());
        })
        .catch(function() { setStatus(null); })
        .finally(function() { setNow(Date.now()); });
    }
    poll();
    var id = setInterval(poll, 5000);
    return function() { clearInterval(id); };
  }, [channelId]);
  var r = readiness(status, lastOnAt, now);
  var onState = props.onState;
  useEffect(function() { if (onState) onState(r.state); }, [r.state, onState]);
  return <ReadinessLight state={r.state} label={r.label} />;
}

function CopyField(props) {
  var label = props.label;
  var value = props.value;
  var secret = props.secret;
  var [copied, setCopied] = useState(false);
  var [revealed, setRevealed] = useState(false);
  function handleCopy() {
    if (!value || value === 'Loading…') return;
    try { navigator.clipboard.writeText(value); } catch (_) {}
    if (props.stageNote) notifyStage(props.stageNote);
    setCopied(true);
    setTimeout(function() { setCopied(false); }, 2000);
  }
  var display = (secret && !revealed) ? '••••••••••••••••' : value;
  return (
    <div style={{ marginBottom: 6 }}>
      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.1em', marginBottom: 2 }}>{label}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        <div style={{ flex: 1, fontSize: 11, color: '#d4af37', background: 'rgba(0,0,0,0.3)', borderRadius: 6, padding: '6px 10px', fontFamily: 'Share Tech Mono, monospace', letterSpacing: '0.03em', wordBreak: 'break-all' }}>{display}</div>
        {secret && (
          <button onClick={function() { setRevealed(!revealed); }} style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.4)', fontSize: 11, cursor: 'pointer' }}>{revealed ? '🙈' : '👁'}</button>
        )}
        <button onClick={handleCopy} style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid ' + (copied ? 'rgba(109,191,126,0.4)' : 'rgba(212,175,55,0.3)'), background: copied ? 'rgba(109,191,126,0.1)' : 'rgba(212,175,55,0.08)', color: copied ? '#6DBF7E' : '#d4af37', fontSize: 11, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, whiteSpace: 'nowrap' }}>{copied ? '✓ Copied' : 'Copy'}</button>
      </div>
    </div>
  );
}

export default function GoLiveStudio() {
  var [state, dispatch] = useReducer(reducer, initState);
  var uptimeRef = useRef(null);
  var healthRef = useRef(null);
  var countdownRef = useRef(null);
  var [showCamSettings, setShowCamSettings] = useState(false);
  var [wizardStep, setWizardStep] = useState(1);
  var isPhone = usePhone();
  var [rotatingKey, setRotatingKey] = useState(false);
  var queryClient = useQueryClient();

  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });
  var { data: activeRoom } = useQuery({
    queryKey: ['activeRoom', (user && user.id)],
    queryFn: function() { return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
    enabled: !!(user && user.id),
    refetchInterval: 30000,
  });
  var activeRoomId = (activeRoom && activeRoom.id) || null;

  var { data: ingestCred } = useQuery({
    queryKey: ['ingestCred', (user && user.id)],
    queryFn: function() {
      return ensureMediaToken().then(fetchIngestCredentials).catch(function() { return {}; });
    },
    enabled: !!(user && user.id),
  });
  // OBS: Server = obs_server, Stream key = <channel>?key=<secret> (lib/personalIngest.js).
  var streamKey = (ingestCred && ingestCred.obs_stream_key) || '';
  var rtmpServer = (ingestCred && ingestCred.obs_server) || RTMP_URL;
  var channelId = (ingestCred && ingestCred.channel_id) || '';
  var watchUrl = ingestCred && ingestCred.watch_path ? INGEST_ORIGIN + ingestCred.watch_path : '';
  var channelName = ((user && (user.display_name || user.full_name || user.username)) || 'My') + '’s live stream';
  // Setup folds away once OBS is on air, and opens again if it drops
  // (docs/DESIGN_SPEC_LIVE.md: setup folds away).
  var [encoderState, setEncoderState] = useState('off');
  var [showSetup, setShowSetup] = useState(false);
  var setupFolded = encoderState === 'on' && !showSetup;

  var prefCam = (function() { try { return localStorage.getItem('swl_pref_cam') || undefined; } catch(_) { return undefined; } })();
  var prefMic = (function() { try { return localStorage.getItem('swl_pref_mic') || undefined; } catch(_) { return undefined; } })();
  var { localStream, videoEnabled, reacquire: reacquireMedia } = useLocalMedia({ audio: true, video: true, videoDeviceId: prefCam, audioDeviceId: prefMic });

  function handleCamChange(deviceId) {
    try { if (deviceId) localStorage.setItem('swl_pref_cam', deviceId); } catch {}
    reacquireMedia({ videoDeviceId: deviceId });
  }

  var allChecked = Object.values(state.checklist).every(Boolean);

  // Tick uptime while live
  useEffect(function() {
    if (state.phase !== 'live') return;
    uptimeRef.current = setInterval(function() { dispatch({ type: 'TICK_UPTIME' }); }, 1000);
    return function() { clearInterval(uptimeRef.current); };
  }, [state.phase]);

  // Sync viewer count from Room entity every 30s
  useEffect(function() {
    if (state.phase !== 'live' || !activeRoomId) return;
    function syncViewers() {
      fetch(API_BASE + '/streams/' + encodeURIComponent(activeRoomId) + '/participants', { headers: { 'Authorization': 'Bearer ' + getToken() } }).catch(function() {});
    }
    syncViewers();
    healthRef.current = setInterval(syncViewers, 30000);
    return function() { clearInterval(healthRef.current); };
  }, [state.phase, activeRoomId]);

  function startGoLive() {
    if (!allChecked) return;
    dispatch({ type: 'SET_PHASE', payload: 'countdown' });
    dispatch({ type: 'SET_COUNTDOWN', payload: 3 });
    var count = 3;
    countdownRef.current = setInterval(function() {
      count -= 1;
      if (count <= 0) {
        clearInterval(countdownRef.current);
        dispatch({ type: 'SET_COUNTDOWN', payload: null });
        dispatch({ type: 'SET_PHASE', payload: 'live' });
      } else {
        dispatch({ type: 'SET_COUNTDOWN', payload: count });
      }
    }, 1000);
  }

  function endStream() {
    clearInterval(uptimeRef.current);
    clearInterval(healthRef.current);
    dispatch({ type: 'SET_PHASE', payload: 'ended' });
  }

  function sendToOBS() {
    var config = JSON.stringify({ settings: { server: rtmpServer, key: streamKey }, type: 'rtmp_custom' }, null, 2);
    var blob = new Blob([config], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'seewhy-obs-profile.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function rotateKey() {
    if (rotatingKey) return;
    if (!window.confirm('Rotate your stream key? Your current OBS/encoder configuration will stop working until updated.')) return;
    setRotatingKey(true);
    ensureMediaToken()
      .then(function() { return fetch(INGEST_API + '/ingest-credentials/rotate', { method: 'POST', headers: ingestAuthHeaders() }); })
      .then(function(r) { return r.json(); })
      .then(function() { queryClient.invalidateQueries(['ingestCred', (user && user.id)]); })
      .catch(function() {})
      .finally(function() { setRotatingKey(false); });
  }

  var isLive = state.phase === 'live';
  var isCountdown = state.phase === 'countdown';
  var activeScene = SCENES.find(function(s) { return s.id === state.scene; }) || SCENES[0];
  var doneChecks = Object.values(state.checklist).filter(Boolean).length;
  var keyTools = (
    <>
      <SameKeyLink text="Same key as your live room's RTMP tab" linkText="Open RTMP tab" href={rtmpTabUrl(INGEST_ORIGIN)} />
      <KeyTestButton apiBase={INGEST_API} streamKey={streamKey} onResult={function(r) { if (r && r.key_ok && r.server_up) dispatch({ type: 'CHECK_ITEM', payload: 'rtmp' }); }} getHeaders={function() { return ensureMediaToken().then(function() { return ingestAuthHeaders(); }); }} />
    </>
  );

  return (
    <div style={{ minHeight: '100vh', background: '#07050A', color: '#fff', fontFamily: 'Rajdhani, sans-serif' }}>

      {/* Countdown overlay */}
      {isCountdown && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'rgba(0,0,0,0.92)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column' }}>
          <div style={{ fontSize: 160, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', color: '#d4af37', lineHeight: 1, textShadow: '0 0 60px rgba(212,175,55,0.8)' }}>{state.countdown}</div>
          <div style={{ fontSize: 20, color: 'rgba(255,255,255,0.5)', marginTop: 12, letterSpacing: '0.3em', fontFamily: 'Barlow Condensed, sans-serif' }}>GOING LIVE...</div>
        </div>
      )}

      {/* Header */}
      <div style={{ background: 'rgba(0,0,0,0.7)', borderBottom: '1px solid rgba(212,175,55,0.15)', padding: '12px 20px', display: 'flex', alignItems: 'center', gap: 12, position: 'sticky', top: 0, zIndex: 50 }}>
        <div style={{ width: 36, height: 36, borderRadius: 10, background: 'linear-gradient(135deg, #6B4423, #d4af37)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Radio size={18} color="#000" />
        </div>
        <div>
          <div style={{ fontSize: 18, fontWeight: 900, color: '#d4af37', fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.06em' }}>GO LIVE STUDIO</div>
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.1em' }}>SeeWhy LIVE · Multi-Platform Studio</div>
        </div>
        {isLive && (
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(220,38,38,0.2)', border: '1px solid rgba(220,38,38,0.5)', borderRadius: 8, padding: '4px 12px' }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#ef4444', animation: 'pulse 1s infinite' }} />
            <span style={{ fontSize: 13, fontWeight: 900, color: '#ef4444', fontFamily: 'Barlow Condensed, sans-serif' }}>LIVE · {formatUptime(state.uptime)}</span>
          </div>
        )}
        {isLive && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Eye size={14} color="rgba(255,255,255,0.4)" />
            <span style={{ fontSize: 14, fontWeight: 700, color: '#d4af37', fontFamily: 'Barlow Condensed, sans-serif' }}>{Math.max(0, state.viewerCount)}</span>
            <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.3)' }}>viewers</span>
          </div>
        )}
        <button
          onClick={function() { setShowCamSettings(true); }}
          style={{ marginLeft: 'auto', width: 34, height: 34, borderRadius: 8, border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.05)', cursor: 'pointer', color: 'rgba(255,255,255,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          title="Camera & mic settings"
        >
          <Settings size={15} />
        </button>
      </div>

      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '20px 16px', display: 'grid', gridTemplateColumns: isPhone ? '1fr' : '1fr 320px', gap: 20, paddingBottom: isPhone ? 96 : 20 }}>

        {/* LEFT COLUMN */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

          {/* Stream Preview / Scene Indicator */}
          <div style={{ background: '#0d0d18', border: '1px solid rgba(212,175,55,0.15)', borderRadius: 14, overflow: 'hidden', aspectRatio: '16/9', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 8 }}>
            <StageToast />
            <div style={{ fontSize: 48 }}>{activeScene.icon}</div>
            <div style={{ fontSize: 22, fontWeight: 900, color: '#d4af37', fontFamily: 'Barlow Condensed, sans-serif' }}>{activeScene.label}</div>
            {isLive && (
              <div style={{ position: 'absolute', top: 12, left: 12, background: '#dc2626', color: '#fff', fontSize: 12, fontWeight: 900, padding: '3px 10px', borderRadius: 6, fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.1em' }}>● LIVE</div>
            )}
            {state.showLowerThird && (
              <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'linear-gradient(90deg, rgba(7,5,10,0.95), rgba(212,175,55,0.15))', borderTop: '2px solid #d4af37', padding: '10px 16px' }}>
                <div style={{ fontSize: 15, fontWeight: 900, color: '#d4af37', fontFamily: 'Barlow Condensed, sans-serif' }}>SeeWhy LIVE</div>
                <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.8)' }}>{state.lowerThirdText}</div>
              </div>
            )}
          </div>

          {/* Scene Switcher */}
          <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 14 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.4)', letterSpacing: '0.15em', marginBottom: 10, fontFamily: 'Barlow Condensed, sans-serif' }}>SCENE SWITCHER</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {SCENES.map(function(scene) { return (
                <button
                  key={scene.id}
                  onClick={function() { dispatch({ type: 'SET_SCENE', payload: scene.id }); }}
                  style={{
                    padding: '6px 14px', borderRadius: 8, border: state.scene === scene.id ? '1px solid #d4af37' : '1px solid rgba(255,255,255,0.12)',
                    background: state.scene === scene.id ? 'rgba(212,175,55,0.15)' : 'rgba(255,255,255,0.04)',
                    color: state.scene === scene.id ? '#d4af37' : 'rgba(255,255,255,0.6)',
                    fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif',
                    display: 'flex', alignItems: 'center', gap: 6,
                  }}
                >
                  <span>{scene.icon}</span> {scene.label}
                </button>
              ); })}
            </div>
          </div>

          {/* Lower Third */}
          <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.4)', letterSpacing: '0.15em', fontFamily: 'Barlow Condensed, sans-serif' }}>LOWER THIRD BANNER</div>
              <button onClick={function() { dispatch({ type: 'TOGGLE_LOWER_THIRD' }); }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: state.showLowerThird ? '#d4af37' : 'rgba(255,255,255,0.3)', display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700 }}>
                {state.showLowerThird ? <ToggleRight size={20} /> : <ToggleLeft size={20} />}
                {state.showLowerThird ? 'ON' : 'OFF'}
              </button>
            </div>
            <input
              value={state.lowerThirdText}
              onChange={function(e) { dispatch({ type: 'SET_LOWER_THIRD_TEXT', payload: e.target.value }); }}
              placeholder="Banner text..."
              style={{ width: '100%', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '8px 12px', color: '#fff', fontSize: 14, outline: 'none', boxSizing: 'border-box' }}
            />
          </div>

          {/* Audio Controls */}
          <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 14 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.4)', letterSpacing: '0.15em', marginBottom: 12, fontFamily: 'Barlow Condensed, sans-serif' }}>AUDIO CONTROLS</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[
                { label: 'Host Mic', value: state.micVol, action: 'SET_MIC_VOL', icon: Mic, color: '#d4af37' },
                { label: 'Stream Audio', value: state.streamVol, action: 'SET_STREAM_VOL', icon: Volume2, color: '#D4854A' },
              ].map(function(ctrl) {
                var Icon = ctrl.icon;
                return (
                  <div key={ctrl.action} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <Icon size={16} color={ctrl.color} style={{ flexShrink: 0 }} />
                    <span style={{ fontSize: 13, fontFamily: 'Barlow Condensed, sans-serif', color: 'rgba(255,255,255,0.6)', width: 90, flexShrink: 0 }}>{ctrl.label}</span>
                    <input
                      type="range" min={0} max={100} value={ctrl.value}
                      onChange={function(e) { dispatch({ type: ctrl.action, payload: Number(e.target.value) }); }}
                      style={{ flex: 1, accentColor: ctrl.color }}
                    />
                    <span style={{ fontSize: 13, fontWeight: 700, color: ctrl.color, fontFamily: 'Barlow Condensed, sans-serif', width: 32, textAlign: 'right' }}>{ctrl.value}%</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Stream Health (only when live) */}
          {isLive && (
            <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 14 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.4)', letterSpacing: '0.15em', marginBottom: 12, fontFamily: 'Barlow Condensed, sans-serif' }}>STREAM HEALTH</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <StatBox label="BITRATE" value={state.bitrate} unit="kbps" warn={state.bitrate < 4000} />
                <StatBox label="FPS" value={state.fps} unit="fps" />
                <StatBox label="DROPPED" value={state.droppedFrames} unit="fr" warn={state.droppedFrames > 5} />
                <StatBox label="LATENCY" value={state.latency} unit="ms" warn={state.latency > 200} />
                <StatBox label="VIEWERS" value={Math.max(0, state.viewerCount)} color="#6DBF7E" />
                <StatBox label="PEAK" value={state.peakViewers} color="#C0392B" />
              </div>
              <div style={{ marginTop: 12, padding: '8px 12px', background: 'rgba(109,191,126,0.06)', border: '1px solid rgba(109,191,126,0.15)', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Activity size={14} color="#6DBF7E" />
                <span style={{ fontSize: 12, color: '#6DBF7E', fontFamily: 'Barlow Condensed, sans-serif' }}>Target: 6000 kbps · {state.bitrate >= 5000 ? 'Excellent' : state.bitrate >= 4000 ? 'Good' : 'Poor'} connection</span>
              </div>
            </div>
          )}

          {/* Emergency Controls */}
          {isLive && (
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={function() { dispatch({ type: 'PANIC' }); }}
                style={{ flex: 1, padding: '12px', background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.4)', borderRadius: 10, color: '#ef4444', fontWeight: 900, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 15, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
              >
                <AlertTriangle size={16} /> PANIC CUT
              </button>
              <button
                onClick={function() { dispatch({ type: 'SET_SCENE', payload: 'brb' }); }}
                style={{ flex: 1, padding: '12px', background: 'rgba(212,133,74,0.15)', border: '1px solid rgba(212,133,74,0.4)', borderRadius: 10, color: '#D4854A', fontWeight: 900, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 15, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
              >
                ☕ BREAK CARD
              </button>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

          {/* ── PREFLIGHT: 3-step wizard ── */}
          {state.phase === 'preflight' && (
            <>
              {/* Step indicator */}
              <div style={{ display: 'flex', alignItems: 'center' }}>
                {[{ n: 1, label: 'Setup' }, { n: 2, label: 'Destinations' }, { n: 3, label: 'Launch' }].map(function(s, i) {
                  return (
                    <React.Fragment key={s.n}>
                      <div
                        onClick={function() { if (s.n < wizardStep) setWizardStep(s.n); }}
                        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, cursor: s.n < wizardStep ? 'pointer' : 'default' }}
                      >
                        <div style={{
                          width: 32, height: 32, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                          background: wizardStep === s.n ? '#d4af37' : wizardStep > s.n ? 'rgba(212,175,55,0.25)' : 'rgba(255,255,255,0.07)',
                          border: '2px solid ' + (wizardStep === s.n ? '#d4af37' : wizardStep > s.n ? 'rgba(212,175,55,0.4)' : 'rgba(255,255,255,0.15)'),
                          color: wizardStep === s.n ? '#000' : wizardStep > s.n ? '#d4af37' : 'rgba(255,255,255,0.35)',
                          fontSize: 13, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif',
                        }}>
                          {wizardStep > s.n ? '✓' : s.n}
                        </div>
                        <span style={{ fontSize: 10, fontFamily: 'Barlow Condensed, sans-serif', color: wizardStep === s.n ? '#d4af37' : 'rgba(255,255,255,0.3)', fontWeight: 700, letterSpacing: '0.06em' }}>{s.label}</span>
                      </div>
                      {i < 2 && <div style={{ flex: 1, height: 2, background: wizardStep > s.n ? 'rgba(212,175,55,0.35)' : 'rgba(255,255,255,0.08)', marginBottom: 18 }} />}
                    </React.Fragment>
                  );
                })}
              </div>

              {/* Step 1: Check your setup */}
              {wizardStep === 1 && (
                <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 16 }}>
                  <div style={{ fontSize: 14, fontWeight: 900, color: '#d4af37', marginBottom: 4, fontFamily: 'Barlow Condensed, sans-serif' }}>Check Your Setup</div>
                  <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', marginBottom: 14, fontFamily: 'Barlow Condensed, sans-serif' }}>Make sure your camera, mic, and internet are ready before you go live.</div>
                  <CheckRow label="📷 Camera Ready" checked={state.checklist.camera} onCheck={function() { dispatch({ type: 'CHECK_ITEM', payload: 'camera' }); }} onUncheck={function() { dispatch({ type: 'UNCHECK_ITEM', payload: 'camera' }); }} />
                  <CheckRow label="🎙 Microphone Ready" checked={state.checklist.mic} onCheck={function() { dispatch({ type: 'CHECK_ITEM', payload: 'mic' }); }} onUncheck={function() { dispatch({ type: 'UNCHECK_ITEM', payload: 'mic' }); }} />
                  <CheckRow label="🌐 Upload Speed OK" checked={state.checklist.network} onCheck={function() { dispatch({ type: 'CHECK_ITEM', payload: 'network' }); }} onUncheck={function() { dispatch({ type: 'UNCHECK_ITEM', payload: 'network' }); }} />
                  <div style={{ marginTop: 8, padding: '8px 10px', background: 'rgba(212,175,55,0.06)', border: '1px solid rgba(212,175,55,0.2)', borderRadius: 8, fontSize: 11, color: 'rgba(212,175,55,0.7)', fontFamily: 'Barlow Condensed, sans-serif' }}>
                    💡 Tip: Use the camera preview in the left panel to verify your framing.
                  </div>
                  <button
                    onClick={function() { setWizardStep(2); }}
                    style={{ marginTop: 14, width: '100%', padding: '12px', borderRadius: 10, border: 'none', background: 'rgba(212,175,55,0.2)', color: '#d4af37', fontSize: 14, fontWeight: 900, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.08em', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                  >
                    Continue <ChevronRight size={16} />
                  </button>
                </div>
              )}

              {/* Step 2: Destinations & stream key */}
              {wizardStep === 2 && (
                <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                    <div style={{ fontSize: 14, fontWeight: 900, color: '#d4af37', fontFamily: 'Barlow Condensed, sans-serif' }}>Stream Key & Destinations</div>
                    <IngressPill channelId={channelId} />
                  </div>
                  <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', marginBottom: 12, fontFamily: 'Barlow Condensed, sans-serif' }}>Copy your stream key into OBS or click "Send to OBS" to auto-configure.</div>
                  <div style={{ marginBottom: 12 }}>
                    <CopyField label="RTMP SERVER URL" value={rtmpServer} />
                    <CopyField label="STREAM KEY" value={streamKey || 'Loading…'} secret={true} stageNote="Stream key copied · paste it into OBS → Stream key" />
                    {keyTools}
                    <WatchLinkShare watchUrl={watchUrl} roomId={channelId} roomName={channelName} hostName={user && (user.display_name || user.full_name || user.username)} hostEmoji={user && user.avatar_emoji} />
                    <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                      <button onClick={sendToOBS} style={{ flex: 1, padding: '8px', borderRadius: 8, border: '1px solid rgba(212,175,55,0.3)', background: 'rgba(212,175,55,0.08)', color: '#d4af37', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.08em', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                        <Download size={13} /> SEND TO OBS
                      </button>
                      <button onClick={rotateKey} disabled={rotatingKey} title="Generate a new stream key" style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(255,80,80,0.3)', background: 'rgba(255,80,80,0.07)', color: rotatingKey ? 'rgba(255,80,80,0.4)' : '#ff5050', fontSize: 12, cursor: rotatingKey ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
                        <RefreshCw size={13} style={{ transform: rotatingKey ? 'rotate(360deg)' : 'none', transition: 'transform 0.6s linear' }} />
                        {rotatingKey ? '' : 'ROTATE'}
                      </button>
                    </div>
                  </div>
                  <CheckRow label="🔑 Stream Key Set in OBS" checked={state.checklist.streamKey} onCheck={function() { dispatch({ type: 'CHECK_ITEM', payload: 'streamKey' }); }} onUncheck={function() { dispatch({ type: 'UNCHECK_ITEM', payload: 'streamKey' }); }} />
                  <CheckRow label="📡 RTMP Connection Tested" checked={state.checklist.rtmp} onCheck={function() { dispatch({ type: 'CHECK_ITEM', payload: 'rtmp' }); }} onUncheck={function() { dispatch({ type: 'UNCHECK_ITEM', payload: 'rtmp' }); }} />
                  <CheckRow label="🎨 Overlay Package Ready" checked={state.checklist.overlay} onCheck={function() { dispatch({ type: 'CHECK_ITEM', payload: 'overlay' }); }} onUncheck={function() { dispatch({ type: 'UNCHECK_ITEM', payload: 'overlay' }); }} />
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.4)', letterSpacing: '0.1em', margin: '12px 0 8px', fontFamily: 'Barlow Condensed, sans-serif' }}>STREAM TO</div>
                  {DESTINATIONS.map(function(dest) {
                    return (
                      <div key={dest.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ width: 8, height: 8, borderRadius: '50%', background: dest.color }} />
                          <span style={{ fontSize: 13, color: state.destinations[dest.id] ? '#fff' : 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif' }}>{dest.label}</span>
                          {dest.required && <span style={{ fontSize: 9, color: '#d4af37', fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.1em' }}>PRIMARY</span>}
                        </div>
                        <button
                          onClick={function() { dispatch({ type: 'TOGGLE_DESTINATION', payload: dest.id }); }}
                          disabled={dest.required}
                          style={{ width: 36, height: 20, borderRadius: 10, border: 'none', background: state.destinations[dest.id] ? dest.color : 'rgba(255,255,255,0.15)', cursor: dest.required ? 'default' : 'pointer', position: 'relative', flexShrink: 0 }}
                        >
                          <div style={{ width: 14, height: 14, borderRadius: '50%', background: '#fff', position: 'absolute', top: 3, left: state.destinations[dest.id] ? 19 : 3, transition: 'left 0.2s' }} />
                        </button>
                      </div>
                    );
                  })}
                  <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                    <button onClick={function() { setWizardStep(1); }} style={{ padding: '10px 14px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.5)', fontSize: 13, fontWeight: 900, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif' }}>← Back</button>
                    <button onClick={function() { setWizardStep(3); }} style={{ flex: 1, padding: '10px', borderRadius: 10, border: 'none', background: 'rgba(212,175,55,0.2)', color: '#d4af37', fontSize: 13, fontWeight: 900, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>Continue <ChevronRight size={14} /></button>
                  </div>
                </div>
              )}

              {/* Step 3: Launch */}
              {wizardStep === 3 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ background: 'rgba(192,57,43,0.08)', border: '1px solid rgba(192,57,43,0.25)', borderRadius: 12, padding: 14, display: 'flex', alignItems: 'center', gap: 12 }}>
                    <Shield size={20} color="#C0392B" />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 900, color: '#C0392B', fontFamily: 'Barlow Condensed, sans-serif' }}>GUARDIAN AI</div>
                      <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>{state.guardianStatus} · Auto-moderating your stream</div>
                    </div>
                    <div style={{ marginLeft: 'auto', width: 10, height: 10, borderRadius: '50%', background: '#6DBF7E', boxShadow: '0 0 8px #6DBF7E' }} />
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 12 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.4)', letterSpacing: '0.1em', marginBottom: 8, fontFamily: 'Barlow Condensed, sans-serif' }}>READINESS CHECK</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                      {[
                        { key: 'camera', label: '📷 Camera' }, { key: 'mic', label: '🎙 Mic' },
                        { key: 'network', label: '🌐 Network' }, { key: 'streamKey', label: '🔑 Key' },
                        { key: 'rtmp', label: '📡 RTMP' }, { key: 'guardian', label: '🛡 Guardian' },
                        { key: 'overlay', label: '🎨 Overlay' },
                      ].map(function(item) {
                        return (
                          <span key={item.key} style={{ fontSize: 11, padding: '3px 8px', borderRadius: 6, background: state.checklist[item.key] ? 'rgba(109,191,126,0.12)' : 'rgba(255,255,255,0.05)', color: state.checklist[item.key] ? '#6DBF7E' : 'rgba(255,255,255,0.3)', border: '1px solid ' + (state.checklist[item.key] ? 'rgba(109,191,126,0.3)' : 'rgba(255,255,255,0.08)'), fontFamily: 'Barlow Condensed, sans-serif' }}>
                            {item.label} {state.checklist[item.key] ? '✓' : '○'}
                          </span>
                        );
                      })}
                    </div>
                    <div style={{ marginTop: 8, fontSize: 12, color: allChecked ? '#6DBF7E' : '#D4854A', fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, textAlign: 'center' }}>
                      {allChecked ? '✓ All systems ready — go for it!' : Object.values(state.checklist).filter(Boolean).length + '/7 checks complete · go back to finish'}
                    </div>
                  </div>
                  <div style={{ background: 'rgba(212,175,55,0.06)', border: '1px solid rgba(212,175,55,0.2)', borderRadius: 10, padding: '10px 14px', fontSize: 11, color: 'rgba(212,175,55,0.8)', fontFamily: 'Barlow Condensed, sans-serif', textAlign: 'center', letterSpacing: '0.05em' }}>
                    🔒 CREATOR_SPLIT = 0.90 · IMMUTABLE · You keep 90% of all revenue
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button onClick={function() { setWizardStep(2); }} style={{ padding: '14px 16px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.5)', fontSize: 13, fontWeight: 900, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif' }}>← Back</button>
                    <button
                      onClick={startGoLive}
                      disabled={!allChecked}
                      style={{ flex: 1, padding: '14px', borderRadius: 12, border: 'none', background: allChecked ? 'linear-gradient(135deg, #b91c1c, #d4af37)' : 'rgba(255,255,255,0.08)', color: allChecked ? '#fff' : 'rgba(255,255,255,0.3)', fontSize: 18, fontWeight: 900, cursor: allChecked ? 'pointer' : 'not-allowed', fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.1em', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, opacity: allChecked ? 1 : 0.5, transition: 'all 0.2s' }}
                    >
                      <Radio size={18} /> GO LIVE
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Non-preflight right-column content */}
          {state.phase !== 'preflight' && (
            <>
              <div style={{ background: 'rgba(212,175,55,0.05)', border: '1px solid rgba(212,175,55,0.2)', borderRadius: 12, padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#d4af37', letterSpacing: '0.12em', fontFamily: 'Barlow Condensed, sans-serif' }}>OBS</div>
                  <IngressPill channelId={channelId} onState={setEncoderState} />
                </div>
                <WatchLinkShare watchUrl={watchUrl} roomId={channelId} roomName={channelName} hostName={user && (user.display_name || user.full_name || user.username)} hostEmoji={user && user.avatar_emoji} />
                {setupFolded ? (
                  <button onClick={function() { setShowSetup(true); }} style={{ width: '100%', padding: '7px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'transparent', color: 'rgba(255,255,255,0.5)', fontSize: 11, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.08em' }}>
                    OBS is connected · Show setup details
                  </button>
                ) : (<>
                <CopyField label="SERVER" value={rtmpServer} />
                <CopyField label="STREAM KEY" value={streamKey || 'Loading…'} secret={true} stageNote="Stream key copied · paste it into OBS → Stream key" />
                {keyTools}
                {encoderState === 'on' && (
                  <button onClick={function() { setShowSetup(false); }} style={{ width: '100%', marginTop: 4, padding: '5px', borderRadius: 8, border: 'none', background: 'transparent', color: 'rgba(255,255,255,0.4)', fontSize: 10, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.08em' }}>
                    Hide setup details
                  </button>
                )}
                <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                  <button onClick={sendToOBS} style={{ flex: 1, padding: '7px', borderRadius: 8, border: '1px solid rgba(212,175,55,0.3)', background: 'rgba(212,175,55,0.08)', color: '#d4af37', fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.08em', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
                    <Download size={12} /> SEND TO OBS
                  </button>
                  <button onClick={rotateKey} disabled={rotatingKey} title="Generate a new stream key" style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid rgba(255,80,80,0.3)', background: 'rgba(255,80,80,0.07)', color: rotatingKey ? 'rgba(255,80,80,0.4)' : '#ff5050', fontSize: 11, cursor: rotatingKey ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                    <RefreshCw size={12} />
                    {rotatingKey ? '' : 'ROTATE'}
                  </button>
                </div>
                </>)}
              </div>

              <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 14 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.4)', letterSpacing: '0.12em', marginBottom: 10, fontFamily: 'Barlow Condensed, sans-serif' }}>MULTI-DESTINATION</div>
                {DESTINATIONS.map(function(dest) {
                  return (
                    <div key={dest.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div style={{ width: 8, height: 8, borderRadius: '50%', background: dest.color }} />
                        <span style={{ fontSize: 13, color: state.destinations[dest.id] ? '#fff' : 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif' }}>{dest.label}</span>
                        {dest.required && <span style={{ fontSize: 9, color: '#d4af37', fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.1em' }}>PRIMARY</span>}
                      </div>
                      <button
                        onClick={function() { dispatch({ type: 'TOGGLE_DESTINATION', payload: dest.id }); }}
                        disabled={dest.required}
                        style={{ width: 36, height: 20, borderRadius: 10, border: 'none', background: state.destinations[dest.id] ? dest.color : 'rgba(255,255,255,0.15)', cursor: dest.required ? 'default' : 'pointer', position: 'relative', flexShrink: 0, transition: 'background 0.2s' }}
                      >
                        <div style={{ width: 14, height: 14, borderRadius: '50%', background: '#fff', position: 'absolute', top: 3, left: state.destinations[dest.id] ? 19 : 3, transition: 'left 0.2s' }} />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div style={{ background: 'rgba(192,57,43,0.08)', border: '1px solid rgba(192,57,43,0.25)', borderRadius: 12, padding: 14, display: 'flex', alignItems: 'center', gap: 12 }}>
                <Shield size={20} color="#C0392B" />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 900, color: '#C0392B', fontFamily: 'Barlow Condensed, sans-serif' }}>GUARDIAN AI</div>
                  <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>{state.guardianStatus} · Thresholds: 0.50 / 0.75 / 0.95</div>
                </div>
                <div style={{ marginLeft: 'auto', width: 10, height: 10, borderRadius: '50%', background: '#6DBF7E', boxShadow: '0 0 8px #6DBF7E' }} />
              </div>

              <div style={{ background: 'rgba(212,175,55,0.06)', border: '1px solid rgba(212,175,55,0.2)', borderRadius: 10, padding: '10px 14px', fontSize: 11, color: 'rgba(212,175,55,0.8)', fontFamily: 'Barlow Condensed, sans-serif', textAlign: 'center', letterSpacing: '0.05em' }}>
                🔒 CREATOR_SPLIT = 0.90 · IMMUTABLE · You keep 90% of all revenue
              </div>
            </>
          )}

          {state.phase === 'ended' && (
            <div style={{ textAlign: 'center', padding: 20 }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>🎬</div>
              <div style={{ fontSize: 18, fontWeight: 900, color: '#d4af37', fontFamily: 'Barlow Condensed, sans-serif' }}>Stream Ended</div>
              <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)', marginBottom: 16 }}>Duration: {formatUptime(state.uptime)} · Peak: {state.peakViewers} viewers</div>
              <button onClick={function() { window.location.reload(); }} style={{ padding: '10px 24px', background: 'rgba(212,175,55,0.2)', border: '1px solid rgba(212,175,55,0.4)', borderRadius: 8, color: '#d4af37', fontWeight: 700, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 14 }}>
                New Stream
              </button>
            </div>
          )}

          {isLive && (
            <button
              onClick={endStream}
              style={{ width: '100%', padding: '14px', borderRadius: 12, border: '1px solid rgba(239,68,68,0.5)', background: 'rgba(239,68,68,0.15)', color: '#ef4444', fontSize: 17, fontWeight: 900, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.1em', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
            >
              <Square size={16} /> END STREAM
            </button>
          )}
        </div>
      </div>
      <div style={{ maxWidth: 480, margin: '0 auto', paddingBottom: 32 }}>
        <StreamHealthDashboard isLive={isLive} />
        <BitratePresets selected={null} onChange={function() {}} />
        <DestinationsManager userId={(user && user.id)} />
        <ChatModeration />
        <CameraSourcePicker onSourceSelected={function() {}} currentDeviceId={null} />
        <StreamMetadataEditor />
        <EnhancedIngestPanel roomId={activeRoomId} isHost={true} />
        <GreenroomQueue roomId={activeRoomId} isHost={true} />
        <MultiGuestPanel participants={[]} spotlightId={null} onSpotlight={function() {}} roomId={activeRoomId} isHost={true} />
        <StreamingPresets onApply={function() {}} />
        <StreamAnalyticsDashboard roomId={activeRoomId} isHost={true} isLive={isLive} />
        <VoiceModulator isHost={true} />
        <CueSoundboard isHost={true} />
        <HarmonicGate isHost={true} />
        <InstantReelSyndication isHost={true} streamTitle="" />
        {(user && user.id) && <RTMPFanoutPanel userId={user.id} isStreaming={state.phase === 'live'} streamId={activeRoomId} />}
        {(user && user.id) && <GuestInviteGenerator userId={user.id} roomId={activeRoomId} />}
        <div style={{ padding: '0 16px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* Creator Studios */}
          <div style={{ padding: 16, borderRadius: 16, border: '1px solid rgba(123,45,139,0.22)', background: 'rgba(13,6,24,0.5)' }}>
            <p style={{ fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(176,102,204,0.7)', marginBottom: 12 }}>Creator Studios</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 10 }}>
              {[
                { emoji: '🎬', label: 'Micro Drama', sub: 'Episode creator', href: 'EpisodeCreatorStudio', color: '#7B2D8B' },
                { emoji: '🎵', label: 'AI Music', sub: 'Beat & vocal studio', href: 'AIMusic', color: '#00A8E8' },
                { emoji: '🎙️', label: 'Podcast Studio', sub: 'AI-assisted pods', href: 'PodcastStudio', color: '#B066CC' },
              ].map(function(s) {
                return (
                  <Link key={s.href} to={createPageUrl(s.href)} style={{ textDecoration: 'none' }}>
                    <div style={{ borderRadius: 12, padding: '10px 12px', border: '1px solid rgba(123,45,139,0.18)', background: 'rgba(255,255,255,0.03)', cursor: 'pointer' }}>
                      <div style={{ fontSize: 20, marginBottom: 4 }}>{s.emoji}</div>
                      <div style={{ fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', color: s.color, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{s.label}</div>
                      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif', marginTop: 2 }}>{s.sub}</div>
                    </div>
                  </Link>
                );
              })}
            </div>
            <Link to={createPageUrl('EpisodeCreatorStudio')} style={{ textDecoration: 'none' }}>
              <div style={{ borderRadius: 12, padding: '8px 12px', textAlign: 'center', fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', textTransform: 'uppercase', letterSpacing: '0.08em', background: 'rgba(123,45,139,0.1)', border: '1px solid rgba(123,45,139,0.3)', color: '#B066CC', cursor: 'pointer' }}>
                🎬 Launch Episode Creator Studio →
              </div>
            </Link>
          </div>
          <OnlineUsersGrid compact maxVisible={10} />
          <ContentRecommendations />
          <CollaborationMatcher />
          <ShareToSocial content={{ url: window.location.href, title: 'SeeWhy LIVE' }} />
        </div>
      </div>
      {activeRoomId && <PipCameraTile localStream={localStream} videoEnabled={videoEnabled} roomId={activeRoomId} tipTotal={0} />}
      <PreJoinSettingsModal open={showCamSettings} onClose={function() { setShowCamSettings(false); }} stream={localStream} devices={{ cameras: [] }} onCameraChange={handleCamChange} onResolutionChange={function(res) { reacquireMedia({ resolution: res }); }} />
      {state.phase === 'live' && <LiveCaptionOverlay stream={localStream} />}
      {isPhone && (
        <StickyGoLiveBar
          phase={state.phase}
          allChecked={allChecked}
          done={doneChecks}
          total={Object.keys(state.checklist).length}
          wizardStep={wizardStep}
          onGo={startGoLive}
          onStep={function() { setWizardStep(function(n) { return Math.min(3, n + 1); }); try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (_) {} }}
          onEnd={endStream}
        />
      )}
    </div>
  );
}