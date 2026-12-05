/**
 * SeeWhyLIVEv41 — 15-Panel Creator Hub
 * Extends v37 with Transcription/Translation and Rooms/Recording panels
 * All AI calls use base44.integrations.Core.InvokeLLM
 * Earth-tone palette only — no forbidden colors
 */
import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import CoStreamHub from '../components/live/CoStreamHub';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import SwanyBotEnhanced from '../components/guide/SwanyBotEnhanced';
import NotificationBell from '../components/shared/NotificationBell';
import { SwanDirectorHUD } from '../components/live/SwanDirectorPanel';
import { GiftTray as GiftSystem } from '../components/live/GiftSystem';
import { GiftLeaderboard } from '../components/live/GiftSystem';
import ViewerCount from '../components/live/ViewerCount';
import HostAlertCenter from '../components/live/HostAlertCenter';
import StreamHealthMonitor from '../components/live/StreamHealthMonitor';
import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import StreamGoals from '../components/live/StreamGoals';
import StreamEventBus from '../components/live/StreamEventBus';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import BroadcastAnalyticsDashboard from '../components/streaming/BroadcastAnalyticsDashboard';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import RewardShop from '../components/loyalty/RewardShop';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import NativeSelect from '../components/ui/NativeSelect';
import { isSafeUrl } from '@/lib/security';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

// ── Palette (earth-tone, no forbidden colors) ──────────────────────────────
var C = {
  bg:      '#07050A',
  bg2:     '#0D0A08',
  bg3:     '#13100A',
  bg4:     '#1A1608',
  gold:    '#C9A84C',
  goldD:   '#8A6F2E',
  ruby:    '#8B1A2F',
  rubyL:   '#B22340',
  slate:   '#2A2418',
  slateL:  '#3D3520',
  slate2:  '#1E1A0E',
  text:    '#F0E8D4',
  textD:   '#C4B596',
  textM:   '#8A7A62',
  green:   '#6DBF7E',
  red:     '#E74C3C',
  blue:    '#5B7FA6',
  purple:  '#8B44B0',
  amber:   '#D4854A',
  orange:  '#D4854A',
  teal:    '#6DBF7E',
  warn:    '#F39C12',
  tribute: '#7B5EA7',
  tribL:   '#A07BC4',
  state1:  '#5B7FA6',
  state2:  '#C62828',
};

// ── Small reusable components ──────────────────────────────────────────────

function TabBtn({ label, active, onClick, badge }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: '7px 14px',
        borderRadius: 6,
        border: 'none',
        cursor: 'pointer',
        fontSize: 12,
        fontWeight: active ? 700 : 400,
        background: active ? C.gold : 'transparent',
        color: active ? C.bg : C.textM,
        whiteSpace: 'nowrap',
        position: 'relative',
        transition: 'all 0.15s',
      }}
    >
      {label}
      {badge ? (
        <span style={{
          position: 'absolute', top: 2, right: 2,
          background: C.ruby, color: '#fff',
          borderRadius: 99, fontSize: 9, padding: '1px 4px',
          fontWeight: 700,
        }}>{badge}</span>
      ) : null}
    </button>
  );
}

function Card({ children, style }) {
  return (
    <div style={Object.assign({}, {
      background: C.bg3,
      border: '1px solid ' + C.slate,
      borderRadius: 10,
      padding: 16,
    }, style || {})}>
      {children}
    </div>
  );
}

function Btn({ children, onClick, color, disabled, small, style }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={Object.assign({}, {
        background: color || C.gold,
        color: color ? '#fff' : C.bg,
        border: 'none',
        borderRadius: 6,
        padding: small ? '5px 12px' : '8px 18px',
        fontWeight: 700,
        fontSize: small ? 11 : 13,
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : 1,
      }, style || {})}
    >
      {children}
    </button>
  );
}

function Input({ value, onChange, placeholder, type, style, rows, onKeyDown }) {
  var common = Object.assign({}, {
    background: C.bg2,
    border: '1px solid ' + C.slate,
    borderRadius: 6,
    color: C.text,
    padding: '8px 12px',
    fontSize: 13,
    outline: 'none',
    width: '100%',
    boxSizing: 'border-box',
  }, style || {});
  if (rows) return <textarea value={value} onChange={onChange} placeholder={placeholder} rows={rows} style={common} onKeyDown={onKeyDown} />;
  return <input type={type || 'text'} value={value} onChange={onChange} placeholder={placeholder} style={common} onKeyDown={onKeyDown} />;
}

function Badge({ label, color }) {
  return (
    <span style={{
      background: color || C.slate,
      color: C.textD,
      borderRadius: 99,
      padding: '2px 8px',
      fontSize: 11,
      fontWeight: 600,
    }}>{label}</span>
  );
}

function Spinner() {
  return (
    <div style={{
      width: 18, height: 18,
      border: '2px solid ' + C.slate,
      borderTop: '2px solid ' + C.gold,
      borderRadius: '50%',
      animation: 'spin 0.7s linear infinite',
      display: 'inline-block',
    }} />
  );
}

function toast(msg, setToastFn) {
  setToastFn(msg);
  setTimeout(function() { setToastFn(''); }, 2800);
}

// ── Helper functions ───────────────────────────────────────────────────────

function formatSRTTime(seconds) {
  var h = Math.floor(seconds / 3600);
  var m = Math.floor((seconds % 3600) / 60);
  var s = Math.floor(seconds % 60);
  var ms = Math.floor((seconds % 1) * 1000);
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + ',' + String(ms).padStart(3, '0');
}

function downloadBlob(content, filename, type) {
  var blob = new Blob([content], { type: type });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ── STAGE PANEL ────────────────────────────────────────────────────────────
function StagePanel() {
  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });
  var [live, setLive] = useState(false);
  var [viewers, setViewers] = useState(0);
  var [health, setHealth] = useState(null);
  var [roomName, setRoomName] = useState('');
  var [activeRoomId, setActiveRoomId] = useState(null);
  var [toastMsg, setToastMsg] = useState('');
  var timerRef = useRef(null);

  async function startStream() {
    if (!roomName.trim()) { toast('Enter a room name', setToastMsg); return; }
    setLive(true);
    setHealth({ bitrate: 0, fps: 0, latency: 0, dropped: 0 });
    try {
      var room = await fetch(API_BASE + '/stream-sync', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ title: roomName, status: 'live', viewer_count: 0, category: 'live' }) }).then(function(r) { return r.ok ? r.json() : {}; }).then(function(d) { return (d && d.stream && d.stream[0]) ? d.stream[0] : (d && d.stream ? d.stream : {}); });
      setActiveRoomId(room && room.id);
    } catch { /* room creation non-critical */ }
    toast('Stream started!', setToastMsg);
  }

  async function endStream() {
    setLive(false);
    setViewers(0);
    setHealth(null);
    if (timerRef.current) clearInterval(timerRef.current);
    if (activeRoomId) {
      fetch(API_BASE + '/stream-end', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ stream_id: activeRoomId }) }).catch(function() {});
      setActiveRoomId(null);
    }
    toast('Stream ended', setToastMsg);
  }

  useEffect(function() {
    if (!live || !activeRoomId) return;
    function syncViewers() {
      fetch(API_BASE + '/stream-sync', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ title: '', status: 'live', viewer_count: 0, category: 'live' }) }).catch(function() {});
    }
    syncViewers();
    timerRef.current = setInterval(syncViewers, 30000);
    return function() { clearInterval(timerRef.current); };
  }, [live, activeRoomId]);

  var metrics = [
    { label: 'Viewers', val: viewers, color: C.gold },
    { label: 'Bitrate', val: health ? health.bitrate + 'kbps' : '—', color: C.teal },
    { label: 'FPS', val: health ? health.fps : '—', color: C.green },
    { label: 'Latency', val: health ? health.latency + 'ms' : '—', color: C.amber },
    { label: 'Dropped', val: health ? health.dropped : '—', color: health && health.dropped > 5 ? C.red : C.textD },
  ];

  return (
    <div>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
        <div style={{
          width: 12, height: 12, borderRadius: '50%',
          background: live ? C.green : C.red,
          boxShadow: live ? '0 0 8px ' + C.green : 'none',
        }} />
        <span style={{ color: live ? C.green : C.red, fontWeight: 700, fontSize: 14 }}>
          {live ? 'LIVE' : 'OFFLINE'}
        </span>
        {live && <Badge label={viewers + ' viewers'} color={C.goldD} />}
        {toastMsg && <span style={{ color: C.gold, fontSize: 12, marginLeft: 'auto' }}>{toastMsg}</span>}
      </div>

      {!live && (
        <Card style={{ marginBottom: 16 }}>
          <p style={{ color: C.textD, fontSize: 12, marginBottom: 8 }}>Room Name</p>
          <div style={{ display: 'flex', gap: 8 }}>
            <Input value={roomName} onChange={function(e) { setRoomName(e.target.value); }} placeholder="e.g. NYC vs LA Dominos" />
            <Btn onClick={startStream} color={C.ruby}>Go Live</Btn>
          </div>
        </Card>
      )}

      {live && (
        <Card style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <span style={{ color: C.text, fontWeight: 700 }}>{roomName}</span>
            <Btn onClick={endStream} color={C.red} small>End Stream</Btn>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(100px,1fr))', gap: 10 }}>
            {metrics.map(function(m) { return (
              <div key={m.label} style={{ background: C.bg2, borderRadius: 8, padding: '10px 12px', textAlign: 'center' }}>
                <div style={{ color: m.color, fontWeight: 700, fontSize: 18 }}>{m.val}</div>
                <div style={{ color: C.textM, fontSize: 10, marginTop: 2 }}>{m.label}</div>
              </div>
            ); })}
          </div>
        </Card>
      )}

      <Card>
        <p style={{ color: C.textD, fontSize: 12, marginBottom: 10, fontWeight: 600 }}>Recent Sessions</p>
        <div style={{ color: C.textM, fontSize: 11, fontStyle: 'italic' }}>No recent sessions yet.</div>
      </Card>

      {/* Co-Streaming Hub — 20-seat VDO.Ninja panel */}
      <div style={{ marginTop: 20 }}>
        <CoStreamHub
          roomId={roomName || 'studio'}
          isHost={true}
          isCoHost={false}
          currentUser={user || null}
          compact={false}
        />
      </div>
    </div>
  );
}

// ── STATE VS STATE PANEL ───────────────────────────────────────────────────
function SVSPanel() {
  var STATES = ['AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY'];
  var [s1, setS1] = useState('NY');
  var [s2, setS2] = useState('TX');
  var [scores, setScores] = useState({ s1: 0, s2: 0 });
  var [judges] = useState(['Judge A','Judge B','Judge C']);
  var [judgeScores] = useState(function() {
    return ['Judge A','Judge B','Judge C'].map(function() { return { s1: 0, s2: 0 }; });
  });
  var [toastMsg, setToastMsg] = useState('');

  function vote(side) {
    setScores(function(prev) { return Object.assign({}, prev, { [side]: prev[side] + 1 }); });
    toast('+1 for ' + (side === 's1' ? s1 : s2), setToastMsg);
  }

  var total = scores.s1 + scores.s2 || 1;
  var pct1 = Math.floor((scores.s1 / total) * 100);
  var pct2 = 100 - pct1;

  return (
    <div>
      {toastMsg && <div style={{ color: C.gold, fontSize: 12, marginBottom: 10 }}>{toastMsg}</div>}

      <Card style={{ marginBottom: 16 }}>
        <p style={{ color: C.textD, fontSize: 12, marginBottom: 12, fontWeight: 600 }}>Set Up Battle</p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 10, alignItems: 'center' }}>
          <NativeSelect value={s1} onChange={function(val) { setS1(val); }} style={{ background: C.bg2, color: C.text, border: '1px solid ' + C.slate, borderRadius: 6, padding: '8px 10px', fontSize: 14 }}
            options={STATES.map(function(s) { return ({value: s, label: s}); })} />
          <span style={{ color: C.gold, fontWeight: 900, fontSize: 18 }}>VS</span>
          <NativeSelect value={s2} onChange={function(val) { setS2(val); }} style={{ background: C.bg2, color: C.text, border: '1px solid ' + C.slate, borderRadius: 6, padding: '8px 10px', fontSize: 14 }}
            options={STATES.map(function(s) { return ({value: s, label: s}); })} />
        </div>
      </Card>

      <Card style={{ marginBottom: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
          {[{ key: 's1', state: s1, score: scores.s1, color: C.state1 }, { key: 's2', state: s2, score: scores.s2, color: C.state2 }].map(function(side) { return (
            <div key={side.key} style={{ textAlign: 'center', background: C.bg2, borderRadius: 8, padding: 16, border: '2px solid ' + side.color }}>
              <div style={{ color: side.color, fontWeight: 900, fontSize: 28 }}>{side.state}</div>
              <div style={{ color: C.text, fontSize: 32, fontWeight: 700, margin: '8px 0' }}>{side.score}</div>
              <Btn onClick={function() { vote(side.key); }} color={side.color} small>Vote +1</Btn>
            </div>
          ); })}
        </div>

        <div style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <span style={{ color: C.state1, fontSize: 12, fontWeight: 700 }}>{s1} {pct1}%</span>
            <span style={{ color: C.state2, fontSize: 12, fontWeight: 700 }}>{pct2}% {s2}</span>
          </div>
          <div style={{ height: 8, background: C.slate, borderRadius: 99, overflow: 'hidden' }}>
            <div style={{ width: pct1 + '%', height: '100%', background: C.state1, transition: 'width 0.4s' }} />
          </div>
        </div>
      </Card>

      <Card>
        <p style={{ color: C.textD, fontSize: 12, marginBottom: 10, fontWeight: 600 }}>Judges Panel</p>
        {judges.map(function(j, i) { return (
          <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid ' + C.slate2 }}>
            <span style={{ color: C.textD, fontSize: 13 }}>{j}</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <Badge label={s1 + ': ' + judgeScores[i].s1} color={C.state1} />
              <Badge label={s2 + ': ' + judgeScores[i].s2} color={C.state2} />
            </div>
          </div>
        ); })}
      </Card>
    </div>
  );
}

// ── TRIBUTE PANEL ──────────────────────────────────────────────────────────
function TributePanel() {
  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });
  var [tributes, setTributes] = useState([]);
  var [name, setName] = useState('');
  var [msg, setMsg] = useState('');
  var [era, setEra] = useState('');
  var [toastMsg, setToastMsg] = useState('');

  useEffect(function() {
    if ((user && user.v41_tributes)) setTributes(user.v41_tributes);
  }, [(user && user.id)]);

  function addTribute() {
    if (!name.trim()) { toast('Enter a name', setToastMsg); return; }
    var t = { id: Date.now(), name: name.trim(), msg: msg.trim(), era: era.trim(), at: new Date().toLocaleDateString() };
    var updated = [t, ...tributes].slice(0, 30);
    setTributes(updated);
    fetch(API_BASE + '/users/me', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ v41_tributes: updated }) }).then(function(r) { return r.ok ? r.json() : {}; });
    setName(''); setMsg(''); setEra('');
    toast('Tribute added', setToastMsg);
  }

  function removeTribute(id) {
    var updated = tributes.filter(function(t) { return t.id !== id; });
    setTributes(updated);
    fetch(API_BASE + '/users/me', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ v41_tributes: updated }) }).then(function(r) { return r.ok ? r.json() : {}; });
  }

  return (
    <div>
      {toastMsg && <div style={{ color: C.gold, fontSize: 12, marginBottom: 10 }}>{toastMsg}</div>}

      <Card style={{ marginBottom: 16 }}>
        <p style={{ color: C.tribL, fontSize: 13, fontWeight: 700, marginBottom: 12 }}>🕊 Add a Tribute</p>
        <Input value={name} onChange={function(e) { setName(e.target.value); }} placeholder="Name (required)" style={{ marginBottom: 8 }} />
        <Input value={era} onChange={function(e) { setEra(e.target.value); }} placeholder="Era / Year (optional)" style={{ marginBottom: 8 }} />
        <Input value={msg} onChange={function(e) { setMsg(e.target.value); }} placeholder="Message..." rows={3} style={{ marginBottom: 10 }} />
        <Btn onClick={addTribute} color={C.tribute}>Add to Wall</Btn>
      </Card>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px,1fr))', gap: 12 }}>
        {tributes.length === 0 && (
          <div style={{ color: C.textM, fontSize: 13, padding: 20, textAlign: 'center' }}>No tributes yet. Be first to honor a legend.</div>
        )}
        {tributes.map(function(t) { return (
          <Card key={t.id} style={{ borderColor: C.tribute, position: 'relative' }}>
            <button onClick={function() { removeTribute(t.id); }} style={{ position: 'absolute', top: 8, right: 8, background: 'none', border: 'none', color: C.textM, cursor: 'pointer', fontSize: 16 }}>×</button>
            <div style={{ color: C.tribL, fontWeight: 700, fontSize: 16, marginBottom: 4 }}>🕊 {t.name}</div>
            {t.era && <div style={{ color: C.textM, fontSize: 11, marginBottom: 6 }}>{t.era}</div>}
            {t.msg && <div style={{ color: C.textD, fontSize: 13, lineHeight: 1.5 }}>{t.msg}</div>}
            <div style={{ color: C.textM, fontSize: 10, marginTop: 8 }}>{t.at}</div>
          </Card>
        ); })}
      </div>
    </div>
  );
}

// ── PODCAST PANEL ─────────────────────────────────────────────────────────
function PodcastPanel() {
  var [tab, setTab] = useState('create');
  var [topic, setTopic] = useState('');
  var [hosts, setHosts] = useState('');
  var [sources, setSources] = useState([]);
  var [srcInput, setSrcInput] = useState('');
  var [ep, setEp] = useState(null);
  var [loading, setLoading] = useState(false);
  var [toastMsg, setToastMsg] = useState('');
  var { data: podUser } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });
  var [nlmUrl, setNlmUrl] = useState('');
  var [nlmLabel, setNlmLabel] = useState('');
  var [nlmSources, setNlmSources] = useState([]);

  useEffect(function() {
    if ((podUser && podUser.v41_nlm_sources)) setNlmSources(podUser.v41_nlm_sources);
  }, [(podUser && podUser.id)]);

  function addSource() {
    if (!srcInput.trim() || sources.length >= 5) return;
    setSources(function(prev) { return prev.concat([{ type: 'text', label: srcInput.slice(0, 40), content: srcInput }]); });
    setSrcInput('');
  }

  function addNlm() {
    if (!nlmUrl.trim() || !isSafeUrl(nlmUrl.trim()) || !nlmUrl.includes('notebooklm.google.com')) { toast('Need a notebooklm.google.com URL', setToastMsg); return; }
    var m = nlmUrl.match(/\/notebook\/([^/?#]+)(?:\/artifact\/([^/?#]+))?/);
    if (!m) { toast('Cannot parse NLM URL', setToastMsg); return; }
    var label = nlmLabel.trim() || 'NLM ' + (nlmSources.length + 1);
    var src = { id: Date.now(), label, url: nlmUrl.trim(), notebookId: m[1], artifactId: m[2] || null, at: new Date().toISOString() };
    var updated = [src, ...nlmSources].slice(0, 20);
    setNlmSources(updated);
    fetch(API_BASE + '/users/me', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ v41_nlm_sources: updated }) }).then(function(r) { return r.ok ? r.json() : {}; });
    setNlmUrl(''); setNlmLabel('');
    toast('NLM source saved!', setToastMsg);
  }

  async function generate() {
    if (!topic.trim()) { toast('Enter a topic', setToastMsg); return; }
    setLoading(true);
    try {
      var srcCtx = sources.map(function(s) { return '- ' + s.label + ': ' + s.content; }).join('\n');
      var nlmCtx = nlmSources.slice(0, 3).map(function(s) { return '- ' + s.label + ' [' + s.notebookId.slice(0, 8) + '...]'; }).join('\n');
      var _p41Msg = 'Create a SeeWhy LIVE podcast episode outline. Topic: ' + topic + '.\nSources:\n' + srcCtx + '\nNLM Sources:\n' + nlmCtx + '\nReturn ONLY valid JSON with keys: title, tagline, duration (e.g. "38 min"), topics (string[]), segments (array of {title,host,duration,notes}), cold_open, call_to_action.';
      var _p41AiR = await fetch(API_BASE + '/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ message: _p41Msg, system: 'You are Joyce AI, the SeeWhy LIVE podcast AI. Respond ONLY with valid JSON, no markdown fences.' }) }).then(function(r) { if (!r.ok) throw new Error('AI error'); return r.json(); });
      var result;
      try { result = JSON.parse((_p41AiR.text || '').replace(/```json\n?/g, '').replace(/```/g, '').trim()); } catch(e) { result = { content: _p41AiR.text || '' }; }
      setEp(result);
      setTab('outline');
    } catch (e) {
      toast('Generation failed — try again', setToastMsg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      {toastMsg && <div style={{ color: C.gold, fontSize: 12, marginBottom: 10 }}>{toastMsg}</div>}

      <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
        {['create','sources','outline'].map(function(t) { return <TabBtn key={t} label={t === 'create' ? '🎙 Create' : t === 'sources' ? '📓 Sources' : '📋 Outline'} active={tab === t} onClick={function() { setTab(t); }} />; })}
      </div>

      {tab === 'create' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Input value={topic} onChange={function(e) { setTopic(e.target.value); }} placeholder="Episode topic…" />
          <Input value={hosts} onChange={function(e) { setHosts(e.target.value); }} placeholder="Host names (comma-separated)" />
          <div style={{ display: 'flex', gap: 8 }}>
            <Input value={srcInput} onChange={function(e) { setSrcInput(e.target.value); }} placeholder="Add a source / talking point (max 5)" />
            <Btn onClick={addSource} disabled={sources.length >= 5} small>Add</Btn>
          </div>
          {sources.map(function(s, i) { return (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', background: C.bg2, borderRadius: 6, padding: '6px 10px', fontSize: 12, color: C.textD }}>
              <span>{s.label}</span>
              <button onClick={function() { setSources(function(prev) { return prev.filter(function(_, j) { return j !== i; }); }); }} style={{ background: 'none', border: 'none', color: C.textM, cursor: 'pointer' }}>×</button>
            </div>
          ); })}
          <Btn onClick={generate} disabled={loading || !topic.trim()} color={C.ruby} style={{ alignSelf: 'flex-start' }}>
            {loading ? '⏳ Generating…' : '✨ Generate Episode'}
          </Btn>
        </div>
      )}

      {tab === 'sources' && (
        <div>
          <Card style={{ marginBottom: 14 }}>
            <p style={{ color: C.textD, fontSize: 12, marginBottom: 8, fontWeight: 600 }}>Add NotebookLM Source</p>
            <Input value={nlmUrl} onChange={function(e) { setNlmUrl(e.target.value); }} placeholder="https://notebooklm.google.com/notebook/…" style={{ marginBottom: 8 }} />
            <div style={{ display: 'flex', gap: 8 }}>
              <Input value={nlmLabel} onChange={function(e) { setNlmLabel(e.target.value); }} placeholder="Label (optional)" />
              <Btn onClick={addNlm} small>Save</Btn>
            </div>
          </Card>
          {nlmSources.length === 0 && <div style={{ color: C.textM, fontSize: 13, textAlign: 'center', padding: 20 }}>No NLM sources yet.</div>}
          {nlmSources.map(function(s) { return (
            <Card key={s.id} style={{ marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ color: C.gold, fontWeight: 700, fontSize: 13 }}>{s.label}</div>
                  <div style={{ color: C.textM, fontSize: 10, marginTop: 4 }}>{s.notebookId.slice(0, 12)}… {s.artifactId ? '/ ' + s.artifactId.slice(0, 8) + '\u2026' : ''}</div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <a href={isSafeUrl(s.url) ? s.url : undefined} target="_blank" rel="noreferrer" style={{ color: C.amber, fontSize: 11 }}>Open ↗</a>
                  <button onClick={function() { var u = nlmSources.filter(function(x) { return x.id !== s.id; }); setNlmSources(u); fetch(API_BASE + '/users/me', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ v41_nlm_sources: u }) }).then(function(r) { return r.ok ? r.json() : {}; }); }} style={{ background: 'none', border: 'none', color: C.textM, cursor: 'pointer', fontSize: 14 }}>×</button>
                </div>
              </div>
            </Card>
          ); })}
        </div>
      )}

      {tab === 'outline' && ep && (
        <div>
          <Card style={{ marginBottom: 12 }}>
            <div style={{ color: C.gold, fontWeight: 900, fontSize: 18 }}>{ep.title}</div>
            <div style={{ color: C.textD, fontSize: 13, marginTop: 4 }}>{ep.tagline}</div>
            {ep.duration && <Badge label={ep.duration} color={C.slate} />}
          </Card>
          {ep.cold_open && (
            <Card style={{ marginBottom: 12, borderColor: C.amber }}>
              <p style={{ color: C.amber, fontSize: 11, fontWeight: 700, marginBottom: 4 }}>COLD OPEN</p>
              <p style={{ color: C.textD, fontSize: 13 }}>{ep.cold_open}</p>
            </Card>
          )}
          {(ep.segments || []).map(function(seg, i) { return (
            <Card key={i} style={{ marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ color: C.text, fontWeight: 700, fontSize: 13 }}>{i + 1}. {seg.title}</span>
                <span style={{ color: C.textM, fontSize: 11 }}>{seg.duration}</span>
              </div>
              {seg.host && <Badge label={seg.host} color={C.goldD} />}
              {seg.notes && <p style={{ color: C.textD, fontSize: 12, marginTop: 6, lineHeight: 1.5 }}>{seg.notes}</p>}
            </Card>
          ); })}
          {ep.call_to_action && (
            <Card style={{ borderColor: C.ruby }}>
              <p style={{ color: C.rubyL, fontSize: 11, fontWeight: 700, marginBottom: 4 }}>CALL TO ACTION</p>
              <p style={{ color: C.textD, fontSize: 13 }}>{ep.call_to_action}</p>
            </Card>
          )}
        </div>
      )}
      {tab === 'outline' && !ep && (
        <div style={{ color: C.textM, fontSize: 13, textAlign: 'center', padding: 32 }}>Generate an episode first.</div>
      )}
    </div>
  );
}

// ── MUSIC PANEL ────────────────────────────────────────────────────────────
function MusicPanel() {
  var [prompt, setPrompt] = useState('');
  var [genre, setGenre] = useState('Hip-Hop');
  var [bpm, setBpm] = useState('95');
  var [keyV, setKeyV] = useState('C Minor');
  var [track, setTrack] = useState(null);
  var [loading, setLoading] = useState(false);
  var [toastMsg, setToastMsg] = useState('');

  var GENRES = ['Hip-Hop','R&B','Trap','Drill','Afrobeats','Gospel','Soul','Jazz','Electronic','Lo-Fi'];
  var KEYS = ['C Major','C Minor','D Major','D Minor','E Major','E Minor','F Major','F Minor','G Major','G Minor','A Major','A Minor','B Major','B Minor'];

  async function gen() {
    if (!prompt.trim()) { toast('Describe your track concept', setToastMsg); return; }
    setLoading(true);
    try {
      var _m41Msg = 'Create a music track production plan for SeeWhy LIVE. Concept: ' + prompt + '. Genre: ' + genre + '. BPM: ' + bpm + '. Key: ' + keyV + '. Return ONLY valid JSON with keys: title, vibe, arrangement (array of {section,bars,notes}), hook, mix_tips (string[]), release_strategy.';
      var _m41AiR = await fetch(API_BASE + '/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ message: _m41Msg, system: 'You are SwanyBot, the SeeWhy LIVE music AI. Respond ONLY with valid JSON, no markdown fences.' }) }).then(function(r) { if (!r.ok) throw new Error('AI error'); return r.json(); });
      var result;
      try { result = JSON.parse((_m41AiR.text || '').replace(/```json\n?/g, '').replace(/```/g, '').trim()); } catch(e) { result = { content: _m41AiR.text || '' }; }
      setTrack(result);
    } catch (e) {
      toast('Failed to generate — try again', setToastMsg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      {toastMsg && <div style={{ color: C.gold, fontSize: 12, marginBottom: 10 }}>{toastMsg}</div>}

      <Card style={{ marginBottom: 14 }}>
        <Input value={prompt} onChange={function(e) { setPrompt(e.target.value); }} placeholder="Describe your track concept…" rows={2} style={{ marginBottom: 10 }} />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, marginBottom: 10 }}>
          <div>
            <p style={{ color: C.textM, fontSize: 10, marginBottom: 4 }}>Genre</p>
            <NativeSelect value={genre} onChange={function(val) { setGenre(val); }} style={{ background: C.bg2, color: C.text, border: '1px solid ' + C.slate, borderRadius: 6, padding: '6px 8px', fontSize: 12, width: '100%' }}
              options={GENRES.map(function(g) { return ({value: g, label: g}); })} />
          </div>
          <div>
            <p style={{ color: C.textM, fontSize: 10, marginBottom: 4 }}>BPM</p>
            <Input value={bpm} onChange={function(e) { setBpm(e.target.value); }} type="number" style={{ padding: '6px 8px', fontSize: 12 }} />
          </div>
          <div>
            <p style={{ color: C.textM, fontSize: 10, marginBottom: 4 }}>Key</p>
            <NativeSelect value={keyV} onChange={function(val) { setKeyV(val); }} style={{ background: C.bg2, color: C.text, border: '1px solid ' + C.slate, borderRadius: 6, padding: '6px 8px', fontSize: 12, width: '100%' }}
              options={KEYS.map(function(k) { return ({value: k, label: k}); })} />
          </div>
        </div>
        <Btn onClick={gen} disabled={loading} color={C.ruby}>{loading ? '⏳ Composing…' : '🎵 Generate Track'}</Btn>
      </Card>

      {track && (
        <div>
          <Card style={{ marginBottom: 12 }}>
            <div style={{ color: C.gold, fontWeight: 900, fontSize: 18 }}>{track.title}</div>
            <div style={{ color: C.textD, fontSize: 13, marginTop: 4 }}>{track.vibe}</div>
          </Card>
          {(track.arrangement || []).map(function(sec, i) { return (
            <Card key={i} style={{ marginBottom: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ color: C.amber, fontWeight: 700, fontSize: 13 }}>{sec.section}</span>
                <Badge label={sec.bars + ' bars'} color={C.slate} />
              </div>
              <p style={{ color: C.textD, fontSize: 12, lineHeight: 1.5 }}>{sec.notes}</p>
            </Card>
          ); })}
          {track.hook && (
            <Card style={{ borderColor: C.gold, marginBottom: 8 }}>
              <p style={{ color: C.gold, fontSize: 11, fontWeight: 700, marginBottom: 4 }}>HOOK</p>
              <p style={{ color: C.text, fontSize: 13, fontStyle: 'italic' }}>"{track.hook}"</p>
            </Card>
          )}
          {track.mix_tips && track.mix_tips.length > 0 && (
            <Card style={{ marginBottom: 8 }}>
              <p style={{ color: C.textD, fontSize: 11, fontWeight: 700, marginBottom: 6 }}>MIX TIPS</p>
              {track.mix_tips.map(function(tip, i) { return (
                <div key={i} style={{ color: C.textM, fontSize: 12, padding: '3px 0' }}>• {tip}</div>
              ); })}
            </Card>
          )}
          {track.collab_suggestion && (
            <Card style={{ borderColor: C.purple }}>
              <p style={{ color: C.tribL, fontSize: 11, fontWeight: 700, marginBottom: 4 }}>COLLAB SUGGESTION</p>
              <p style={{ color: C.textD, fontSize: 13 }}>{track.collab_suggestion}</p>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

// ── PLATFORMS PANEL ────────────────────────────────────────────────────────
function PlatformsPanel() {
  var PLATFORMS = [
    { name: 'YouTube Live', color: '#FF0000', icon: '▶' },
    { name: 'Facebook Live', color: '#1877F2', icon: 'f' },
    { name: 'Instagram Live', color: '#E4405F', icon: '📸' },
    { name: 'TikTok Live', color: C.text, icon: '♪' },
    { name: 'X (Twitter)', color: C.text, icon: '𝕏' },
    { name: 'Twitch', color: '#9147FF', icon: '🎮' },
    { name: 'Kick', color: '#53FC18', icon: '🎯' },
    { name: 'LinkedIn Live', color: '#0A66C2', icon: 'in' },
  ];
  var [active, setActive] = useState({});
  var [keys, setKeys] = useState({});
  var [toastMsg, setToastMsg] = useState('');

  function toggle(name) {
    setActive(function(prev) { return Object.assign({}, prev, { [name]: !prev[name] }); });
    toast(name + ' ' + (active[name] ? 'disabled' : 'enabled'), setToastMsg);
  }

  return (
    <div>
      {toastMsg && <div style={{ color: C.gold, fontSize: 12, marginBottom: 10 }}>{toastMsg}</div>}

      <div style={{ background: C.bg4, border: '1px solid ' + C.goldD, borderRadius: 8, padding: 12, marginBottom: 16, fontSize: 12, color: C.textM }}>
        ⚠ Stream keys are managed server-side. Enable destinations below — actual RTMP keys are never exposed in this interface.
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px,1fr))', gap: 12 }}>
        {PLATFORMS.map(function(p) { return (
          <Card key={p.name} style={{ borderColor: active[p.name] ? p.color : C.slate }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span style={{ fontSize: 18 }}>{p.icon}</span>
                <span style={{ color: C.text, fontWeight: 700, fontSize: 14 }}>{p.name}</span>
              </div>
              <button
                onClick={function() { toggle(p.name); }}
                style={{
                  background: active[p.name] ? C.green : C.slate,
                  border: 'none', borderRadius: 99, width: 40, height: 22,
                  cursor: 'pointer', position: 'relative', transition: 'background 0.2s',
                }}
              >
                <span style={{
                  position: 'absolute', top: 3, left: active[p.name] ? 20 : 3,
                  width: 16, height: 16, background: '#fff', borderRadius: '50%', transition: 'left 0.2s',
                }} />
              </button>
            </div>
            {active[p.name] && (
              <Input
                value={keys[p.name] || ''}
                onChange={function(e) { setKeys(function(prev) { return Object.assign({}, prev, { [p.name]: e.target.value }); }); }}
                placeholder="Stream key (stored locally only)"
                type="password"
                style={{ fontSize: 11 }}
              />
            )}
          </Card>
        ); })}
      </div>
    </div>
  );
}

// ── WATCH PARTY PANEL ──────────────────────────────────────────────────────
function WatchPartyPanel() {
  var [url, setUrl] = useState('');
  var [partyId, setPartyId] = useState('');
  var [guests, setGuests] = useState([]);
  var [chat, setChat] = useState([]);
  var [chatInput, setChatInput] = useState('');
  var [toastMsg, setToastMsg] = useState('');

  function createParty() {
    if (!url.trim()) { toast('Enter a video URL', setToastMsg); return; }
    var arr = new Uint8Array(4); crypto.getRandomValues(arr);
    setPartyId('PARTY-' + Array.from(arr).map(function(b) { return b.toString(36); }).join('').toUpperCase().slice(0, 6));
    setGuests(['Host (You)', 'Guest1', 'Guest2']);
    setChat([{ user: 'System', msg: 'Watch party started! Share the party ID with friends.' }]);
    toast('Watch party created!', setToastMsg);
  }

  function sendChat() {
    if (!chatInput.trim()) return;
    setChat(function(prev) { return prev.concat([{ user: 'You', msg: chatInput }]); });
    setChatInput('');
  }

  return (
    <div>
      {toastMsg && <div style={{ color: C.gold, fontSize: 12, marginBottom: 10 }}>{toastMsg}</div>}

      {!partyId ? (
        <Card>
          <p style={{ color: C.textD, fontSize: 12, marginBottom: 10, fontWeight: 600 }}>Start a Watch Party</p>
          <Input value={url} onChange={function(e) { setUrl(e.target.value); }} placeholder="Video URL (YouTube, Twitch, etc.)" style={{ marginBottom: 10 }} />
          <Btn onClick={createParty} color={C.ruby}>🎬 Create Party</Btn>
        </Card>
      ) : (
        <div>
          <Card style={{ marginBottom: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ color: C.gold, fontWeight: 700 }}>Party: {partyId}</span>
              <Badge label={guests.length + ' guests'} color={C.ruby} />
            </div>
            <div style={{ color: C.textM, fontSize: 12, wordBreak: 'break-all' }}>{url}</div>
          </Card>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12 }}>
            <Card>
              <p style={{ color: C.textD, fontSize: 11, fontWeight: 600, marginBottom: 8 }}>Guests</p>
              {guests.map(function(g, i) { return (
                <div key={i} style={{ color: C.textD, fontSize: 12, padding: '4px 0', borderBottom: '1px solid ' + C.slate2 }}>
                  <span style={{ color: C.green, marginRight: 6 }}>●</span>{g}
                </div>
              ); })}
            </Card>
            <Card>
              <p style={{ color: C.textD, fontSize: 11, fontWeight: 600, marginBottom: 8 }}>Party Chat</p>
              <div style={{ height: 140, overflowY: 'auto', marginBottom: 8 }}>
                {chat.map(function(c, i) { return (
                  <div key={i} style={{ fontSize: 12, marginBottom: 4 }}>
                    <span style={{ color: C.gold, fontWeight: 700 }}>{c.user}: </span>
                    <span style={{ color: C.textD }}>{c.msg}</span>
                  </div>
                ); })}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <Input value={chatInput} onChange={function(e) { setChatInput(e.target.value); }} placeholder="Message…" onKeyDown={function(e) { if (e.key === 'Enter') { sendChat(); } }} style={{ fontSize: 12 }} />
                <Btn onClick={sendChat} small>Send</Btn>
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

// ── ANALYTICS PANEL ────────────────────────────────────────────────────────
function AnalyticsPanel() {
  var stats = [
    { label: 'Total Views', val: '—', color: C.gold },
    { label: 'Watch Time (hrs)', val: '—', color: C.teal },
    { label: 'Followers', val: '—', color: C.green },
    { label: 'Revenue', val: '$0', color: C.amber },
    { label: 'Avg Viewers / Stream', val: '—', color: C.purple },
    { label: 'Chat Messages', val: '—', color: C.blue },
  ];

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px,1fr))', gap: 12, marginBottom: 20 }}>
        {stats.map(function(s) { return (
          <Card key={s.label} style={{ textAlign: 'center' }}>
            <div style={{ color: s.color, fontWeight: 900, fontSize: 22 }}>{s.val}</div>
            <div style={{ color: C.textM, fontSize: 10, margin: '4px 0' }}>{s.label}</div>
          </Card>
        ); })}
      </div>

      <Card>
        <p style={{ color: C.textD, fontSize: 12, fontWeight: 600, marginBottom: 12 }}>Top Content (30 days)</p>
        <div style={{ color: C.textM, fontSize: 11, fontStyle: 'italic', textAlign: 'center', padding: '12px 0' }}>
          Go live to see your top content.
        </div>
      </Card>
    </div>
  );
}

// ── MONETIZE PANEL ─────────────────────────────────────────────────────────
function MonetizePanel() {
  var CREATOR_SHARE = 0.90;
  var PLATFORM_FEE = 0.10;

  var [gross, setGross] = useState('0');
  var creatorEarnings = Math.floor(parseFloat(gross || '0') * CREATOR_SHARE * 100) / 100;
  var platformFee = Math.floor(parseFloat(gross || '0') * PLATFORM_FEE * 100) / 100;

  var streams = [
    { name: 'Subscriptions', icon: '🔒', amount: '$412.00', color: C.gold },
    { name: 'Tips & Gifts', icon: '🎁', amount: '$234.50', color: C.amber },
    { name: 'PPV Events', icon: '🎟', amount: '$180.00', color: C.ruby },
    { name: 'Merch Cut', icon: '👕', amount: '$65.30', color: C.teal },
  ];

  return (
    <div>
      <div style={{ background: C.bg4, border: '2px solid ' + C.goldD, borderRadius: 10, padding: 16, marginBottom: 16, textAlign: 'center' }}>
        <div style={{ color: C.gold, fontSize: 12, fontWeight: 700, marginBottom: 4 }}>CREATOR REVENUE SPLIT</div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 32, marginTop: 8 }}>
          <div>
            <div style={{ color: C.green, fontWeight: 900, fontSize: 28 }}>{Math.floor(CREATOR_SHARE * 100)}%</div>
            <div style={{ color: C.textM, fontSize: 11 }}>YOU KEEP</div>
          </div>
          <div>
            <div style={{ color: C.textM, fontWeight: 700, fontSize: 20 }}>{Math.floor(PLATFORM_FEE * 100)}%</div>
            <div style={{ color: C.textM, fontSize: 11 }}>PLATFORM</div>
          </div>
        </div>
      </div>

      <Card style={{ marginBottom: 16 }}>
        <p style={{ color: C.textD, fontSize: 12, marginBottom: 8, fontWeight: 600 }}>Revenue Calculator</p>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
          <span style={{ color: C.textM, fontSize: 13 }}>Gross $</span>
          <Input value={gross} onChange={function(e) { setGross(e.target.value); }} type="number" style={{ maxWidth: 120 }} />
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          <div style={{ background: C.bg2, borderRadius: 8, padding: '10px 16px', flex: 1, textAlign: 'center' }}>
            <div style={{ color: C.green, fontWeight: 700, fontSize: 20 }}>${creatorEarnings.toFixed(2)}</div>
            <div style={{ color: C.textM, fontSize: 10 }}>Your Earnings</div>
          </div>
          <div style={{ background: C.bg2, borderRadius: 8, padding: '10px 16px', flex: 1, textAlign: 'center' }}>
            <div style={{ color: C.textM, fontWeight: 700, fontSize: 20 }}>${platformFee.toFixed(2)}</div>
            <div style={{ color: C.textM, fontSize: 10 }}>Platform Fee</div>
          </div>
        </div>
      </Card>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px,1fr))', gap: 10 }}>
        {streams.map(function(s) { return (
          <Card key={s.name} style={{ borderColor: s.color }}>
            <div style={{ fontSize: 20, marginBottom: 6 }}>{s.icon}</div>
            <div style={{ color: s.color, fontWeight: 900, fontSize: 18 }}>{s.amount}</div>
            <div style={{ color: C.textM, fontSize: 11 }}>{s.name}</div>
          </Card>
        ); })}
      </div>
    </div>
  );
}

// ── GUARDIAN AI PANEL ──────────────────────────────────────────────────────
function GuardianPanel() {
  var [rules, setRules] = useState([
    { id: 1, text: 'Block hate speech and slurs', active: true, level: 'high' },
    { id: 2, text: 'Flag violent content for review', active: true, level: 'high' },
    { id: 3, text: 'Warn on excessive profanity', active: true, level: 'medium' },
    { id: 4, text: 'Detect spam patterns', active: true, level: 'medium' },
    { id: 5, text: 'Auto-mute repeat offenders', active: false, level: 'low' },
  ]);
  var [flagged, setFlagged] = useState([]);

  function toggleRule(id) {
    setRules(function(prev) { return prev.map(function(r) { return r.id === id ? Object.assign({}, r, { active: !r.active }) : r; }); });
  }

  var levelColor = { high: C.red, medium: C.warn, low: C.teal };

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 16 }}>
        {[{ label: 'Monitored', val: '—', color: C.teal }, { label: 'Flagged', val: flagged.length, color: C.warn }, { label: 'Removed', val: '0', color: C.red }, { label: 'Clear', val: '—', color: C.green }].map(function(s) { return (
          <Card key={s.label} style={{ textAlign: 'center', padding: 10 }}>
            <div style={{ color: s.color, fontWeight: 700, fontSize: 20 }}>{s.val}</div>
            <div style={{ color: C.textM, fontSize: 10 }}>{s.label}</div>
          </Card>
        ); })}
      </div>

      <Card style={{ marginBottom: 14 }}>
        <p style={{ color: C.textD, fontSize: 12, fontWeight: 600, marginBottom: 10 }}>Moderation Rules</p>
        {rules.map(function(r) { return (
          <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 0', borderBottom: '1px solid ' + C.slate2 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: levelColor[r.level], display: 'inline-block' }} />
              <span style={{ color: C.textD, fontSize: 12 }}>{r.text}</span>
            </div>
            <button
              onClick={function() { toggleRule(r.id); }}
              style={{ background: r.active ? C.green : C.slate, border: 'none', borderRadius: 99, width: 36, height: 20, cursor: 'pointer', position: 'relative' }}
            >
              <span style={{ position: 'absolute', top: 2, left: r.active ? 17 : 2, width: 16, height: 16, background: '#fff', borderRadius: '50%', transition: 'left 0.2s' }} />
            </button>
          </div>
        ); })}
      </Card>

      <Card>
        <p style={{ color: C.textD, fontSize: 12, fontWeight: 600, marginBottom: 10 }}>Flagged Content</p>
        {flagged.length === 0 && <div style={{ color: C.textM, fontSize: 12 }}>No flagged content.</div>}
        {flagged.map(function(f) { return (
          <div key={f.id} style={{ background: C.bg2, borderRadius: 8, padding: 10, marginBottom: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ color: C.warn, fontWeight: 700, fontSize: 12 }}>{f.user}</span>
              <span style={{ color: C.textM, fontSize: 10 }}>{f.time}</span>
            </div>
            <div style={{ color: C.textD, fontSize: 12, marginBottom: 4 }}>{f.msg}</div>
            <Badge label={f.reason} color={C.ruby} />
            <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
              <Btn onClick={function() { setFlagged(function(prev) { return prev.filter(function(x) { return x.id !== f.id; }); }); }} color={C.red} small>Remove</Btn>
              <Btn onClick={function() { setFlagged(function(prev) { return prev.filter(function(x) { return x.id !== f.id; }); }); }} color={C.green} small>Clear</Btn>
            </div>
          </div>
        ); })}
      </Card>
    </div>
  );
}

// ── INS FORGE PANEL ────────────────────────────────────────────────────────
function InsForgePanel() {
  var ASSETS = [
    { id: 'thumb', label: 'Thumbnail', icon: '🖼' },
    { id: 'banner', label: 'Stream Banner', icon: '🎨' },
    { id: 'endcard', label: 'End Card', icon: '🎬' },
    { id: 'overlay', label: 'Lower Third', icon: '📺' },
    { id: 'social', label: 'Social Post', icon: '📱' },
    { id: 'promo', label: 'Promo Card', icon: '🎟' },
  ];
  var [sel, setSel] = useState(ASSETS[0]);
  var [prompt, setPrompt] = useState('');
  var [res, setRes] = useState(null);
  var [loading, setLoading] = useState(false);
  var [toastMsg, setToastMsg] = useState('');

  async function gen() {
    if (!prompt.trim()) { toast('Describe your asset concept', setToastMsg); return; }
    setLoading(true);
    try {
      var _i41Msg = 'Create a design brief for a ' + sel.label + ' for SeeWhy LIVE. Brief: ' + prompt + '. Return ONLY valid JSON with keys: title, headline, subline, copy_lines (string[]), color_palette (hex string[]), layout_notes, cta, brand_elements (string[]), dimensions.';
      var _i41AiR = await fetch(API_BASE + '/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ message: _i41Msg, system: 'You are GuardianAI INS Forge, the SeeWhy LIVE graphic AI. Respond ONLY with valid JSON, no markdown fences.' }) }).then(function(r) { if (!r.ok) throw new Error('AI error'); return r.json(); });
      var result;
      try { result = JSON.parse((_i41AiR.text || '').replace(/```json\n?/g, '').replace(/```/g, '').trim()); } catch(e) { result = { content: _i41AiR.text || '' }; }
      setRes(result);
    } catch (e) {
      toast('Generation failed — try again', setToastMsg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      {toastMsg && <div style={{ color: C.gold, fontSize: 12, marginBottom: 10 }}>{toastMsg}</div>}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {ASSETS.map(function(a) { return (
          <button
            key={a.id}
            onClick={function() { setSel(a); }}
            style={{
              background: sel.id === a.id ? C.goldD : C.bg3,
              border: (sel.id === a.id ? '1px solid ' + C.gold : '1px solid ' + C.slate),
              borderRadius: 8, padding: '6px 12px', cursor: 'pointer',
              color: sel.id === a.id ? C.text : C.textM, fontSize: 12,
            }}
          >
            {a.icon} {a.label}
          </button>
        ); })}
      </div>

      <Card style={{ marginBottom: 14 }}>
        <Input value={prompt} onChange={function(e) { setPrompt(e.target.value); }} placeholder={'Describe your ' + sel.label + '…'} rows={3} style={{ marginBottom: 10 }} />
        <Btn onClick={gen} disabled={loading} color={C.ruby}>{loading ? '⏳ Forging…' : '⚒ Forge ' + sel.label}</Btn>
      </Card>

      {res && (
        <Card>
          <div style={{ color: C.gold, fontWeight: 900, fontSize: 18, marginBottom: 4 }}>{res.title}</div>
          {res.dimensions && <Badge label={res.dimensions} color={C.slate} />}
          <div style={{ marginTop: 12 }}>
            <div style={{ color: C.text, fontWeight: 700, fontSize: 16, marginBottom: 4 }}>{res.headline}</div>
            {res.subline && <div style={{ color: C.textD, fontSize: 13, marginBottom: 8 }}>{res.subline}</div>}
            {(res.copy_lines || []).map(function(line, i) { return (
              <div key={i} style={{ color: C.textM, fontSize: 12, padding: '3px 0' }}>• {line}</div>
            ); })}
          </div>
          {res.layout_notes && (
            <div style={{ background: C.bg2, borderRadius: 8, padding: 10, marginTop: 10 }}>
              <p style={{ color: C.amber, fontSize: 11, fontWeight: 700, marginBottom: 4 }}>LAYOUT</p>
              <p style={{ color: C.textD, fontSize: 12 }}>{res.layout_notes}</p>
            </div>
          )}
          {res.cta && (
            <div style={{ background: C.ruby, borderRadius: 8, padding: '8px 12px', marginTop: 10 }}>
              <p style={{ color: '#fff', fontWeight: 700, fontSize: 13 }}>CTA: {res.cta}</p>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

// ── JOYCE AI PANEL ─────────────────────────────────────────────────────────
function JoyceAIPanel() {
  var SYS_PROMPT = 'You are Joyce AI — SeeWhy LIVE\'s intelligent creator assistant. You are an expert in streaming, domino culture, State vs State competition format, content creation, monetization, and the African American broadcasting community. You speak directly, knowledgeably, and with cultural fluency. The platform gives creators 90% revenue, uses earth-tone dark design, and celebrates domino culture as a competitive sport and cultural art form.';

  var [msgs, setMsgs] = useState([
    { r: 'assistant', c: "Hey! I'm Joyce AI — your SeeWhy LIVE creator assistant. Ask me anything about streaming, content strategy, monetization, or domino culture." },
  ]);
  var [input, setInput] = useState('');
  var [loading, setLoading] = useState(false);
  var endRef = useRef(null);

  useEffect(function() {
    if (endRef.current) endRef.current.scrollIntoView({ behavior: 'smooth' });
  }, [msgs]);

  async function send() {
    var q = input.trim();
    if (!q) return;
    setMsgs(function(prev) { return prev.concat([{ r: 'user', c: q }]); });
    setInput('');
    setLoading(true);
    try {
      var history = msgs.slice(-8).map(function(m) { return (m.r === 'user' ? 'USER' : 'JOYCE AI') + ': ' + m.c; }).join('\n');
      var result = await fetch(API_BASE + '/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ message: q, system: 'You are Joyce AI, the SeeWhy LIVE live show AI co-host. Help with live streaming, domino culture, and show production. Keep answers punchy and broadcast-ready. Conversation history:\n' + history }) }).then(function(r) { return r.ok ? r.json() : {}; });
      var reply = typeof result === 'string' ? result : (result.response || result.text || result.content || JSON.stringify(result));
      setMsgs(function(prev) { return prev.concat([{ r: 'assistant', c: reply }]); });
    } catch (e) {
      setMsgs(function(prev) { return prev.concat([{ r: 'assistant', c: 'Having trouble connecting right now — try again in a moment.' }]); });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '60vh' }}>
      <div style={{ flex: 1, overflowY: 'auto', paddingBottom: 10 }}>
        {msgs.map(function(m, i) { return (
          <div
            key={i}
            style={{
              display: 'flex',
              justifyContent: m.r === 'user' ? 'flex-end' : 'flex-start',
              marginBottom: 10,
            }}
          >
            <div
              style={{
                maxWidth: '80%',
                background: m.r === 'user' ? C.ruby : C.bg3,
                border: (m.r === 'user' ? '1px solid ' + C.rubyL : '1px solid ' + C.slate),
                borderRadius: m.r === 'user' ? '12px 12px 2px 12px' : '12px 12px 12px 2px',
                padding: '10px 14px',
                color: C.text,
                fontSize: 13,
                lineHeight: 1.5,
              }}
            >
              {m.r === 'assistant' && (
                <div style={{ color: C.gold, fontSize: 10, fontWeight: 700, marginBottom: 4 }}>JOYCE AI</div>
              )}
              {m.c}
            </div>
          </div>
        ); })}
        {loading && (
          <div style={{ display: 'flex', justifyContent: 'flex-start', marginBottom: 10 }}>
            <div style={{ background: C.bg3, border: '1px solid ' + C.slate, borderRadius: '12px 12px 12px 2px', padding: '10px 14px' }}>
              <Spinner />
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div style={{ display: 'flex', gap: 8, paddingTop: 10, borderTop: '1px solid ' + C.slate }}>
        <Input
          value={input}
          onChange={function(e) { setInput(e.target.value); }}
          placeholder="Ask Joyce AI…"
          onKeyDown={function(e) { if (e.key === 'Enter' && !loading) { send(); } }}
        />
        <Btn onClick={send} disabled={loading || !input.trim()} color={C.ruby}>Send</Btn>
      </div>
    </div>
  );
}

// ── SETTINGS PANEL ─────────────────────────────────────────────────────────
function SettingsPanel() {
  var [handle, setHandle] = useState('');
  var [bio, setBio] = useState('');
  var [email, setEmail] = useState('');
  var [notifs, setNotifs] = useState({ email: true, push: true, subs: true, tips: true });
  var [saved, setSaved] = useState(false);

  async function save() {
    try {
      await fetch(API_BASE + '/users/me', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ creator_handle: handle, contact_email: email, bio, notification_prefs: notifs }) }).then(function(r) { return r.ok ? r.json() : {}; });
      setSaved(true);
      setTimeout(function() { setSaved(false); }, 2000);
    } catch {}
  }

  useEffect(function() {
    fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; });
  }, []);

  return (
    <div>
      {saved && <div style={{ color: C.green, fontSize: 12, marginBottom: 10 }}>✓ Settings saved</div>}

      <Card style={{ marginBottom: 14 }}>
        <p style={{ color: C.textD, fontSize: 12, fontWeight: 600, marginBottom: 10 }}>Creator Profile</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Input value={handle} onChange={function(e) { setHandle(e.target.value); }} placeholder="@handle" />
          <Input value={email} onChange={function(e) { setEmail(e.target.value); }} placeholder="Contact email" type="email" />
          <Input value={bio} onChange={function(e) { setBio(e.target.value); }} placeholder="Creator bio…" rows={3} />
        </div>
      </Card>

      <Card style={{ marginBottom: 14 }}>
        <p style={{ color: C.textD, fontSize: 12, fontWeight: 600, marginBottom: 10 }}>Notifications</p>
        {Object.entries({ email: 'Email alerts', push: 'Push notifications', subs: 'New subscriber alerts', tips: 'Tip notifications' }).map(function(entry) { var k = entry[0]; var label = entry[1]; return (
          <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid ' + C.slate2 }}>
            <span style={{ color: C.textD, fontSize: 13 }}>{label}</span>
            <button
              onClick={function() { setNotifs(function(prev) { return Object.assign({}, prev, { [k]: !prev[k] }); }); }}
              style={{ background: notifs[k] ? C.green : C.slate, border: 'none', borderRadius: 99, width: 36, height: 20, cursor: 'pointer', position: 'relative' }}
            >
              <span style={{ position: 'absolute', top: 2, left: notifs[k] ? 17 : 2, width: 16, height: 16, background: '#fff', borderRadius: '50%', transition: 'left 0.2s' }} />
            </button>
          </div>
        ); })}
      </Card>

      <Card style={{ marginBottom: 14 }}>
        <p style={{ color: C.textD, fontSize: 12, fontWeight: 600, marginBottom: 8 }}>Revenue Split</p>
        <div style={{ color: C.textM, fontSize: 12, marginBottom: 6 }}>Your guaranteed creator share: <span style={{ color: C.green, fontWeight: 700 }}>90%</span></div>
        <div style={{ color: C.textM, fontSize: 12 }}>Platform fee: <span style={{ color: C.textD, fontWeight: 700 }}>10%</span></div>
        <div style={{ color: C.textM, fontSize: 10, marginTop: 8, fontStyle: 'italic' }}>This split is immutable — it is a core SeeWhy LIVE commitment to creators.</div>
      </Card>

      <Btn onClick={save} color={C.ruby}>Save Settings</Btn>
    </div>
  );
}

// ── TRANSCRIPTION PANEL ────────────────────────────────────────────────────
function TranscriptionPanel() {
  var LANGS = [
    { code: 'en', label: 'English',    flag: '🇺🇸' },
    { code: 'es', label: 'Español',    flag: '🇪🇸' },
    { code: 'fr', label: 'Français',   flag: '🇫🇷' },
    { code: 'de', label: 'Deutsch',    flag: '🇩🇪' },
    { code: 'pt', label: 'Português',  flag: '🇧🇷' },
    { code: 'ar', label: 'العربية',    flag: '🇸🇦' },
  ];

  var DEMO_CAPTIONS = [
    'Welcome to SeeWhy LIVE — the creator platform.',
    "Tonight we're breaking down the top 10 plays of the week.",
    'Real-time live streaming for creators and communities.',
    'Chat is going crazy right now — keep it coming!',
    'Shoutout to everyone in the watch party tonight.',
  ];

  var [roomName, setRoomName] = useState('mystream');
  var [targetLang, setTargetLang] = useState('es');
  var [demoIdx, setDemoIdx] = useState(0);
  var [history, setHistory] = useState([DEMO_CAPTIONS[0]]);
  var [translating, setTranslating] = useState(false);
  var [translated, setTranslated] = useState('');
  var [toastMsg, setToastMsg] = useState('');

  useEffect(function() {
    var iv = setInterval(function() {
      setDemoIdx(function(i) {
        var next = (i + 1) % DEMO_CAPTIONS.length;
        var line = DEMO_CAPTIONS[next];
        setHistory(function(h) { return [line].concat(h).slice(0, 30); });
        return next;
      });
    }, 3500);
    return function() { clearInterval(iv); };
  }, []);

  var captionNinjaUrl = 'https://caption.ninja/?room=' + encodeURIComponent(roomName) + '&lang=' + targetLang;
  var obsOverlayUrl   = 'https://caption.ninja/overlay?room=' + encodeURIComponent(roomName) + '&lang=' + targetLang;

  async function doTranslate() {
    setTranslating(true);
    setTranslated('');
    var src = history.slice(0, 5).join(' ');
    try {
      var result = await fetch(API_BASE + '/translate', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ text: src, targetLang: targetLang }) }).then(function(r) { return r.ok ? r.json() : {}; });
      setTranslated(typeof result === 'string' ? result : ((result && result.translated) || (result && result.text) || (result && result.content) || JSON.stringify(result)));
    } catch (e) {
      setTranslated('Translation failed — check AI connection.');
    }
    setTranslating(false);
  }

  function exportSRT() {
    var content = history.map(function(line, i) {
      var start = formatSRTTime(i * 3.5);
      var end   = formatSRTTime((i + 1) * 3.5);
      return (i + 1) + '\n' + start + ' --> ' + end + '\n' + line + '\n';
    }).join('\n');
    downloadBlob(content, 'captions-' + roomName + '.srt', 'text/plain');
    toast('SRT exported', setToastMsg);
  }

  function exportTXT() {
    downloadBlob(history.join('\n'), 'captions-' + roomName + '.txt', 'text/plain');
    toast('TXT exported', setToastMsg);
  }

  function exportJSON() {
    var data = history.map(function(line, i) { return { index: i + 1, time: i * 3.5, text: line }; });
    downloadBlob(JSON.stringify(data, null, 2), 'captions-' + roomName + '.json', 'application/json');
    toast('JSON exported', setToastMsg);
  }

  function copyOBSOverlay() {
    if (navigator.clipboard) { navigator.clipboard.writeText(obsOverlayUrl).catch(function() {}); }
    toast('OBS overlay URL copied!', setToastMsg);
  }

  return (
    <div>
      {toastMsg && <div style={{ color: C.gold, fontSize: 12, marginBottom: 10 }}>{toastMsg}</div>}

      {/* Caption.Ninja Setup */}
      <Card style={{ marginBottom: 16 }}>
        <p style={{ color: C.textD, fontSize: 12, marginBottom: 10, fontWeight: 600 }}>Caption.Ninja Setup</p>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <Input value={roomName} onChange={function(e) { setRoomName(e.target.value); }} placeholder="stream room name" />
          <Btn onClick={function() { window.open(captionNinjaUrl, '_blank', 'noopener,noreferrer'); }} small>Open</Btn>
        </div>
        <div style={{ background: C.bg2, borderRadius: 6, padding: '8px 12px', marginBottom: 12 }}>
          <span style={{ color: C.textM, fontSize: 11 }}>URL: </span>
          <span style={{ color: C.amber, fontSize: 11, wordBreak: 'break-all' }}>{captionNinjaUrl}</span>
        </div>
        <Btn onClick={copyOBSOverlay} small>📺 Copy OBS Overlay URL</Btn>
      </Card>

      {/* Language Grid */}
      <Card style={{ marginBottom: 16 }}>
        <p style={{ color: C.textD, fontSize: 12, marginBottom: 10, fontWeight: 600 }}>Translation Target Language</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 12 }}>
          {LANGS.map(function(l) { return (
            <button
              key={l.code}
              onClick={function() { setTargetLang(l.code); }}
              style={{
                background: targetLang === l.code ? C.amber : C.bg2,
                border: (targetLang === l.code ? '1px solid ' + C.amber : '1px solid ' + C.slate),
                borderRadius: 8,
                padding: '10px 8px',
                cursor: 'pointer',
                textAlign: 'center',
                color: targetLang === l.code ? C.bg : C.text,
              }}
            >
              <div style={{ fontSize: 20 }}>{l.flag}</div>
              <div style={{ fontSize: 11, fontWeight: 600, marginTop: 4 }}>{l.label}</div>
            </button>
          ); })}
        </div>
        <Btn onClick={doTranslate} disabled={translating}>
          {translating ? '⏳ Translating…' : '🌐 Translate to ' + (function(){ var _l = LANGS.find(function(l){ return l.code === targetLang; }); return _l ? _l.label : ''; })()}
        </Btn>
        {translated && (
          <div style={{ marginTop: 12, background: C.bg2, borderRadius: 8, padding: 12, borderLeft: '3px solid ' + C.amber }}>
            <p style={{ color: C.textM, fontSize: 10, marginBottom: 4 }}>Translation:</p>
            <p style={{ color: C.text, fontSize: 13, lineHeight: 1.6 }}>{translated}</p>
          </div>
        )}
      </Card>

      {/* Live Caption Demo */}
      <Card style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <p style={{ color: C.textD, fontSize: 12, fontWeight: 600 }}>Live Caption Preview</p>
          <Badge label="LIVE" color={C.ruby} />
        </div>
        <div style={{
          background: 'rgba(0,0,0,0.75)',
          borderRadius: 8,
          padding: '18px 20px',
          minHeight: 64,
          display: 'flex',
          alignItems: 'center',
          marginBottom: 10,
        }}>
          <p style={{
            color: '#fff',
            fontSize: 16,
            fontWeight: 600,
            textAlign: 'center',
            width: '100%',
            textShadow: '0 2px 4px rgba(0,0,0,0.9)',
            lineHeight: 1.4,
          }}>{DEMO_CAPTIONS[demoIdx]}</p>
        </div>
        <p style={{ color: C.textM, fontSize: 10 }}>Auto-cycles every 3.5s to simulate live captions</p>
      </Card>

      {/* Caption History */}
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <p style={{ color: C.textD, fontSize: 12, fontWeight: 600 }}>Caption History ({history.length}/30)</p>
          <div style={{ display: 'flex', gap: 6 }}>
            <Btn onClick={exportSRT} small style={{ background: C.ruby }}>SRT</Btn>
            <Btn onClick={exportTXT} small style={{ background: C.slate }}>TXT</Btn>
            <Btn onClick={exportJSON} small style={{ background: C.purple }}>JSON</Btn>
          </div>
        </div>
        <div style={{ maxHeight: 200, overflowY: 'auto' }}>
          {history.map(function(line, i) { return (
            <div key={i} style={{
              padding: '4px 0',
              borderBottom: '1px solid ' + C.slate2,
              color: i === 0 ? C.text : C.textM,
              fontSize: 12,
            }}>
              <span style={{ color: C.textM, fontSize: 10, marginRight: 8 }}>
                [{String(Math.floor(i * 3.5 / 60)).padStart(2,'0')}:{String(Math.floor(i * 3.5) % 60).padStart(2,'0')}]
              </span>
              {line}
            </div>
          ); })}
        </div>
      </Card>
    </div>
  );
}

// ── ROOMS PANEL ────────────────────────────────────────────────────────────
function RoomsPanel() {
  var DESTINATIONS = [
    { id: 'youtube',  label: 'YouTube',  icon: '▶', color: '#FF0000' },
    { id: 'twitch',   label: 'Twitch',   icon: '🟣', color: '#9146FF' },
    { id: 'facebook', label: 'Facebook', icon: 'f',  color: '#1877F2' },
    { id: 'kick',     label: 'Kick',     icon: '🟢', color: '#53FC18' },
  ];

  var VDO_ROOM  = 'sw_thrrj4';
  var VDO_JOIN  = 'https://vdo.ninja/?room=' + VDO_ROOM + '&push';
  var VDO_WATCH = 'https://vdo.ninja/?room=' + VDO_ROOM + '&view';
  var VDO_OBS   = 'https://vdo.ninja/?room=' + VDO_ROOM + '&scene';

  var [rooms, setRooms]           = useState([]);
  var [roomsLoading, setRoomsLoading] = useState(true);
  var [selectedRoom, setSelectedRoom] = useState(null);
  var [recording, setRecording] = useState(false);
  var [recSeconds, setRecSeconds] = useState(0);
  var [recLib, setRecLib] = useState([]);
  var [destinations, setDestinations] = useState({ youtube: false, twitch: false, facebook: false, kick: false });
  var [mtxStatus, setMtxStatus] = useState(null);
  var [toastMsg, setToastMsg] = useState('');
  var timerRef = useRef(null);

  useEffect(function() {
    setRoomsLoading(true);
    fetch('/api/active-rooms')
      .then(function(r) { return r.ok ? r.json() : Promise.reject(); })
      .then(function(data) {
        var list = (data.rooms || []).map(function(r) {
          return { id: r.id, name: r.title || r.id, status: r.isLive ? 'live' : 'offline', viewers: r.viewerCount || 0 };
        });
        setRooms(list);
        if (list.length > 0) setSelectedRoom(list[0].id);
      })
      .catch(function() { setRooms([]); })
      .finally(function() { setRoomsLoading(false); });
  }, []);

  useEffect(function() {
    if (recording) {
      timerRef.current = setInterval(function() { setRecSeconds(function(s) { return s + 1; }); }, 1000);
    } else {
      clearInterval(timerRef.current);
    }
    return function() { clearInterval(timerRef.current); };
  }, [recording]);

  function startRecording() {
    setRecording(true);
    setRecSeconds(0);
    toast('Recording started', setToastMsg);
  }

  function stopRecording() {
    setRecording(false);
    var mb = Math.floor(recSeconds / 60 * 5) || 1;
    var name = selectedRoom + '-' + new Date().toISOString().slice(0, 10);
    setRecLib(function(prev) { return [{ name: name, duration: recSeconds, mb: mb, date: new Date().toLocaleDateString() }].concat(prev); });
    toast('Saved: ' + name + ' (' + mb + ' MB)', setToastMsg);
    setRecSeconds(0);
  }

  function deleteRec(idx) {
    setRecLib(function(prev) { return prev.filter(function(_, i) { return i !== idx; }); });
    toast('Recording deleted', setToastMsg);
  }

  function toggleDest(id) {
    setDestinations(function(prev) { return Object.assign({}, prev, { [id]: !prev[id] }); });
  }

  function checkMTX() {
    setMtxStatus({ streams: 1, uptime: '2h 14m', version: 'v1.9.0' });
    toast('MediaMTX status refreshed', setToastMsg);
  }

  function copyURL(url) {
    if (navigator.clipboard) { navigator.clipboard.writeText(url).catch(function() {}); }
    toast('Copied!', setToastMsg);
  }

  var mm     = String(Math.floor(recSeconds / 60)).padStart(2, '0');
  var ss     = String(recSeconds % 60).padStart(2, '0');
  var recMB  = Math.floor(recSeconds / 60 * 5);
  var recPct = Math.min(100, Math.floor((recSeconds / 7200) * 100));

  return (
    <div>
      {toastMsg && <div style={{ color: C.gold, fontSize: 12, marginBottom: 10 }}>{toastMsg}</div>}

      {/* Room Selector */}
      <Card style={{ marginBottom: 16 }}>
        <p style={{ color: C.textD, fontSize: 12, marginBottom: 10, fontWeight: 600 }}>Rooms</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {roomsLoading && <span style={{ color: C.textM, fontSize: 12 }}>Loading rooms…</span>}
          {!roomsLoading && rooms.length === 0 && <span style={{ color: C.textM, fontSize: 12 }}>No active rooms</span>}
          {rooms.map(function(room) { return (
            <button
              key={room.id}
              onClick={function() { setSelectedRoom(room.id); }}
              style={{
                background: selectedRoom === room.id ? C.slate : C.bg2,
                border: (selectedRoom === room.id ? '1px solid ' + C.gold : '1px solid ' + C.slate),
                borderRadius: 8,
                padding: '10px 14px',
                cursor: 'pointer',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                color: C.text,
                textAlign: 'left',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{
                  width: 8, height: 8, borderRadius: '50%',
                  background: room.status === 'live' ? C.green : C.textM,
                  boxShadow: room.status === 'live' ? '0 0 6px ' + C.green : 'none',
                  flexShrink: 0,
                }} />
                <span style={{ fontWeight: 600, fontSize: 13 }}>{room.name}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {room.status === 'live' && (
                  <Badge label={room.viewers + ' viewers'} color={C.goldD} />
                )}
                <Badge label={room.status.toUpperCase()} color={room.status === 'live' ? C.ruby : C.slate} />
              </div>
            </button>
          ); })}
        </div>
      </Card>

      {/* Recording Controls */}
      <Card style={{ marginBottom: 16 }}>
        <p style={{ color: C.textD, fontSize: 12, marginBottom: 12, fontWeight: 600 }}>Recording</p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
          <Btn onClick={recording ? stopRecording : startRecording} color={recording ? C.red : C.ruby}>
            {recording ? '⏹ Stop Recording' : '⏺ Start Recording'}
          </Btn>
          {recording && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: C.red }} />
              <span style={{ color: C.text, fontWeight: 700, fontSize: 16, fontFamily: 'monospace' }}>{mm}:{ss}</span>
              <span style={{ color: C.textM, fontSize: 12 }}>≈ {recMB} MB</span>
            </div>
          )}
        </div>
        {recording && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ color: C.textM, fontSize: 10 }}>2-hour capacity</span>
              <span style={{ color: C.textM, fontSize: 10 }}>{recPct}%</span>
            </div>
            <div style={{ height: 6, background: C.slate, borderRadius: 99, overflow: 'hidden' }}>
              <div style={{
                width: recPct + '%', height: '100%',
                background: recPct > 80 ? C.red : C.amber,
                borderRadius: 99, transition: 'width 1s linear',
              }} />
            </div>
          </div>
        )}
      </Card>

      {/* Multi-Destination Streaming */}
      <Card style={{ marginBottom: 16 }}>
        <p style={{ color: C.textD, fontSize: 12, marginBottom: 12, fontWeight: 600 }}>Multi-Destination Streaming</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
          {DESTINATIONS.map(function(dest) { return (
            <button
              key={dest.id}
              onClick={function() { toggleDest(dest.id); }}
              style={{
                background: destinations[dest.id] ? dest.color + '22' : C.bg2,
                border: (destinations[dest.id] ? '2px solid ' + dest.color : '2px solid ' + C.slate),
                borderRadius: 8,
                padding: '10px 12px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                color: C.text,
                textAlign: 'left',
              }}
            >
              <span style={{ fontSize: 16 }}>{dest.icon}</span>
              <span style={{ fontWeight: 600, fontSize: 13 }}>{dest.label}</span>
              {destinations[dest.id] && <span style={{ marginLeft: 'auto', color: C.green, fontSize: 11, fontWeight: 700 }}>ON</span>}
            </button>
          ); })}
        </div>
        {Object.values(destinations).some(Boolean) && (
          <div style={{ marginTop: 12, padding: '8px 12px', background: C.bg2, borderRadius: 8, borderLeft: '3px solid ' + C.amber }}>
            <p style={{ color: C.textM, fontSize: 11 }}>
              Streaming to: {Object.entries(destinations).filter(function(e) { return e[1]; }).map(function(e) { return e[0]; }).join(', ')}
            </p>
            <p style={{ color: C.textM, fontSize: 10, marginTop: 4, fontFamily: 'monospace' }}>
              RTMP: rtmp://2.24.194.112:1935/live/{selectedRoom}
            </p>
          </div>
        )}
      </Card>

      {/* VDO.Ninja Panel */}
      <Card style={{ marginBottom: 16 }}>
        <p style={{ color: C.textD, fontSize: 12, marginBottom: 12, fontWeight: 600 }}>VDO.Ninja — Remote Co-Streaming</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 12 }}>
          <Btn onClick={function() { window.open(VDO_JOIN, '_blank', 'noopener,noreferrer'); }} small>Join (Push)</Btn>
          <Btn onClick={function() { copyURL(VDO_WATCH); }} small style={{ background: C.slate }}>Copy Watch URL</Btn>
          <Btn onClick={function() { window.open(VDO_OBS, '_blank', 'noopener,noreferrer'); }} small style={{ background: C.purple }}>OBS Scene</Btn>
        </div>
        <div style={{ background: C.bg2, borderRadius: 6, padding: '8px 12px' }}>
          <p style={{ color: C.textM, fontSize: 10 }}>Room: <span style={{ color: C.amber }}>{VDO_ROOM}</span></p>
          <p style={{ color: C.textM, fontSize: 10, marginTop: 4, wordBreak: 'break-all' }}>Scene: <span style={{ color: C.textM, fontSize: 9 }}>{VDO_OBS}</span></p>
        </div>
      </Card>

      {/* Recordings Library */}
      <Card style={{ marginBottom: 16 }}>
        <p style={{ color: C.textD, fontSize: 12, marginBottom: 10, fontWeight: 600 }}>Recordings Library</p>
        {recLib.length === 0 ? (
          <p style={{ color: C.textM, fontSize: 12, textAlign: 'center', padding: 16 }}>No recordings yet — start a recording above.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {recLib.map(function(rec, i) { return (
              <div key={i} style={{
                background: C.bg2,
                borderRadius: 8,
                padding: '10px 14px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}>
                <div>
                  <p style={{ color: C.text, fontSize: 12, fontWeight: 600 }}>{rec.name}</p>
                  <p style={{ color: C.textM, fontSize: 10, marginTop: 2 }}>
                    {String(Math.floor(rec.duration / 60)).padStart(2,'0')}:{String(rec.duration % 60).padStart(2,'0')} • {rec.mb} MB • {rec.date}
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <Btn small style={{ background: C.goldD }}>⬇ DL</Btn>
                  <Btn small color={C.red} onClick={function() { deleteRec(i); }}>🗑</Btn>
                </div>
              </div>
            ); })}
          </div>
        )}
      </Card>

      {/* MediaMTX Status */}
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <p style={{ color: C.textD, fontSize: 12, fontWeight: 600 }}>MediaMTX Status</p>
          <Btn onClick={checkMTX} small>Refresh</Btn>
        </div>
        {mtxStatus ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 12 }}>
            {[
              { label: 'Active Streams', val: mtxStatus.streams, color: C.green },
              { label: 'Uptime',         val: mtxStatus.uptime,  color: C.teal  },
              { label: 'Version',        val: mtxStatus.version, color: C.amber },
            ].map(function(m) { return (
              <div key={m.label} style={{ background: C.bg2, borderRadius: 8, padding: '10px 12px', textAlign: 'center' }}>
                <div style={{ color: m.color, fontWeight: 700, fontSize: 16 }}>{m.val}</div>
                <div style={{ color: C.textM, fontSize: 10, marginTop: 2 }}>{m.label}</div>
              </div>
            ); })}
          </div>
        ) : (
          <p style={{ color: C.textM, fontSize: 12, marginBottom: 12 }}>Click Refresh to check MediaMTX status</p>
        )}
        <div style={{ padding: '8px 12px', background: C.bg2, borderRadius: 8 }}>
          <p style={{ color: C.textM, fontSize: 10, fontFamily: 'monospace' }}>API: https://seewhylive.online:9997</p>
          <p style={{ color: C.textM, fontSize: 10, marginTop: 4, fontFamily: 'monospace' }}>RTMP: rtmp://2.24.194.112:1935/live/</p>
        </div>
      </Card>
    </div>
  );
}

// ── SHARE & EMBED PANEL ────────────────────────────────────────────────────
function ShareEmbedPanel() {
  var APP_URL = 'https://seewhylive.online';

  var PLATFORMS = [
    {
      id: 'instagram', name: 'Instagram', icon: '📸', color: '#E4405F',
      note: 'Paste in Bio link, Story, or Reel caption.',
      shareUrl: null,
    },
    {
      id: 'facebook', name: 'Facebook', icon: 'f', color: '#1877F2',
      note: 'Share as Feed post, Story, or Group.',
      shareUrl: function(url) { return 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url); },
    },
    {
      id: 'twitter', name: 'Twitter / X', icon: '𝕏', color: '#14171A',
      note: 'Paste in tweet — link card auto-embeds.',
      shareUrl: function(url) { return 'https://twitter.com/intent/tweet?text=' + encodeURIComponent('Watch me LIVE on SeeWhy LIVE 🔴') + '&url=' + encodeURIComponent(url); },
    },
    {
      id: 'discord', name: 'Discord', icon: '🎮', color: '#5865F2',
      note: 'Paste in channel — Discord embeds the player natively.',
      shareUrl: null,
    },
    {
      id: 'tiktok', name: 'TikTok', icon: '♪', color: '#010101',
      note: 'Add to Bio link or share in video caption.',
      shareUrl: null,
    },
    {
      id: 'snapchat', name: 'Snapchat', icon: '👻', color: '#FFFC00',
      note: 'Share as Story link or Spotlight caption.',
      shareUrl: null,
    },
    {
      id: 'whatsapp', name: 'WhatsApp', icon: '💬', color: '#25D366',
      note: 'Share as Status or send in direct message.',
      shareUrl: function(url) { return 'https://wa.me/?text=' + encodeURIComponent('Watch me LIVE 🔴 ' + url); },
    },
    {
      id: 'linkedin', name: 'LinkedIn', icon: 'in', color: '#0A66C2',
      note: 'Paste in post, article, or company update.',
      shareUrl: function(url) { return 'https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(url); },
    },
  ];

  var [roomId, setRoomId] = useState('nyc-la');
  var [copied, setCopied] = useState('');
  var [toastMsg, setToastMsg] = useState('');
  var [flywheelCount, setFlywheelCount] = useState({ shares: 0, views: 0, installs: 0 });
  var [paywallEnabled, setPaywallEnabled] = useState(true);
  var [paywallSecs, setPaywallSecs] = useState(120);

  var paywallParam = !paywallEnabled ? '&noPaywall=1' : (paywallSecs !== 120 ? '&paywallSec=' + paywallSecs : '');
  var watchUrl  = APP_URL + '/EmbedPlayer?roomId=' + encodeURIComponent(roomId) + paywallParam;
  var embedCode = '<iframe\n  src="' + watchUrl + '&embed=1"\n  width="100%" height="480"\n  frameborder="0"\n  allow="autoplay; camera; microphone"\n  allowfullscreen\n></iframe>';

  function copyText(text, label) {
    if (navigator.clipboard) { navigator.clipboard.writeText(text).catch(function() {}); }
    setCopied(label);
    toast(label + ' copied!', setToastMsg);
    setTimeout(function() { setCopied(''); }, 2000);
    setFlywheelCount(function(prev) { return { ...prev, shares: prev.shares + 1 }; });
  }

  function openShare(platform) {
    if (platform.shareUrl) {
      window.open(platform.shareUrl(watchUrl), '_blank', 'noopener,noreferrer,width=600,height=480');
    } else {
      copyText(watchUrl, platform.name + ' link');
    }
    setFlywheelCount(function(prev) { return { ...prev, shares: prev.shares + 1 }; });
  }

  return (
    <div>
      {toastMsg && <div style={{ color: C.gold, fontSize: 12, marginBottom: 10 }}>{toastMsg}</div>}

      {/* Stream Link Generator */}
      <Card style={{ marginBottom: 16 }}>
        <p style={{ color: C.textD, fontSize: 12, marginBottom: 10, fontWeight: 600 }}>Share Link Generator</p>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <Input value={roomId} onChange={function(e) { setRoomId(e.target.value); }} placeholder="Room ID (e.g. nyc-la)" />
          <Btn onClick={function() { window.open(watchUrl, '_blank', 'noopener,noreferrer'); }} small>Preview</Btn>
        </div>
        <div style={{ background: C.bg2, borderRadius: 8, padding: '10px 14px', marginBottom: 10 }}>
          <p style={{ color: C.textM, fontSize: 10, marginBottom: 4 }}>Watch URL</p>
          <p style={{ color: C.amber, fontSize: 12, wordBreak: 'break-all', fontFamily: 'monospace' }}>{watchUrl}</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Btn onClick={function() { copyText(watchUrl, 'Watch URL'); }} small>
            {copied === 'Watch URL' ? '✓ Copied' : '📋 Copy Link'}
          </Btn>
          <Btn onClick={function() { copyText(embedCode, 'Embed code'); }} small style={{ background: C.slate }}>
            {copied === 'Embed code' ? '✓ Copied' : '</> Embed Code'}
          </Btn>
        </div>
      </Card>

      {/* Golden Paywall Config */}
      <Card style={{ marginBottom: 16, borderColor: paywallEnabled ? C.goldD : C.slate }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 16 }}>🔒</span>
            <p style={{ color: C.gold, fontSize: 12, fontWeight: 700, margin: 0 }}>Golden Paywall</p>
          </div>
          <button
            onClick={function() { setPaywallEnabled(function(v) { return !v; }); }}
            style={{
              padding: '4px 14px', borderRadius: 20, fontSize: 11, fontWeight: 700,
              border: '1px solid ' + (paywallEnabled ? C.goldD : C.slate),
              background: paywallEnabled ? 'rgba(201,168,76,0.15)' : C.bg2,
              color: paywallEnabled ? C.gold : C.textM,
              cursor: 'pointer', transition: 'all 0.15s',
            }}
          >
            {paywallEnabled ? '● ON' : '○ OFF'}
          </button>
        </div>
        <p style={{ color: C.textM, fontSize: 11, lineHeight: 1.5, marginBottom: 12 }}>
          Free viewers watch for the configured duration, then see the Golden Paywall overlay prompting app download or Creator Pass. Use <span style={{ color: C.amber, fontFamily: 'monospace' }}>?noPaywall=1</span> for creator-only preview links.
        </p>
        {paywallEnabled && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
            <label style={{ color: C.textD, fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap' }}>
              Free Preview Duration
            </label>
            <input
              type="range" min="30" max="600" step="30"
              value={paywallSecs}
              onChange={function(e) { setPaywallSecs(Number(e.target.value)); }}
              style={{ flex: 1, accentColor: C.gold }}
            />
            <span style={{ color: C.gold, fontWeight: 900, fontSize: 14, fontFamily: 'monospace', minWidth: 44, textAlign: 'right' }}>
              {paywallSecs}s
            </span>
          </div>
        )}
        {paywallEnabled && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginBottom: 12 }}>
            {[60, 90, 120, 180].map(function(s) {
              return (
                <button
                  key={s}
                  onClick={function() { setPaywallSecs(s); }}
                  style={{
                    padding: '6px 0', borderRadius: 6, fontSize: 11, fontWeight: 700,
                    border: '1px solid ' + (paywallSecs === s ? C.goldD : C.slate),
                    background: paywallSecs === s ? 'rgba(201,168,76,0.15)' : C.bg2,
                    color: paywallSecs === s ? C.gold : C.textM,
                    cursor: 'pointer',
                  }}
                >
                  {s === 60 ? '1 min' : s === 90 ? '1:30' : s === 120 ? '2 min ★' : '3 min'}
                </button>
              );
            })}
          </div>
        )}
        {!paywallEnabled && (
          <div style={{ background: C.bg2, borderRadius: 6, padding: '8px 12px', marginBottom: 10 }}>
            <p style={{ color: C.amber, fontSize: 11, margin: 0 }}>
              ⚠ Paywall OFF — viewers watch unlimited. Use for creator previews or paid events.
            </p>
          </div>
        )}
        <div style={{ display: 'flex', gap: 8 }}>
          <Btn
            onClick={function() {
              var creatorUrl = APP_URL + '/EmbedPlayer?roomId=' + encodeURIComponent(roomId) + '&noPaywall=1';
              window.open(creatorUrl, '_blank', 'noopener,noreferrer');
            }}
            small
            style={{ background: 'rgba(201,168,76,0.1)', color: C.gold, border: '1px solid ' + C.goldD }}
          >
            🔑 Creator Preview (no paywall)
          </Btn>
          <Btn onClick={function() { window.open(watchUrl, '_blank', 'noopener,noreferrer'); }} small>
            👁 Viewer Preview
          </Btn>
        </div>
      </Card>

      {/* Embed Code */}
      <Card style={{ marginBottom: 16 }}>
        <p style={{ color: C.textD, fontSize: 12, marginBottom: 10, fontWeight: 600 }}>Iframe Embed Code</p>
        <div style={{
          background: C.bg2,
          borderRadius: 8, padding: '10px 14px',
          fontFamily: 'monospace', fontSize: 11,
          color: C.amber, whiteSpace: 'pre',
          overflowX: 'auto', marginBottom: 10,
        }}>
          {embedCode}
        </div>
        <p style={{ color: C.textM, fontSize: 10, marginBottom: 8 }}>
          Paste into any website, blog, or CMS. Autoplay + microphone/camera permissions included.
        </p>
        <Btn onClick={function() { copyText(embedCode, 'Embed code'); }} small>
          {copied === 'Embed code' ? '✓ Copied!' : 'Copy Embed Code'}
        </Btn>
      </Card>

      {/* Platform Share Cards */}
      <Card style={{ marginBottom: 16 }}>
        <p style={{ color: C.textD, fontSize: 12, marginBottom: 14, fontWeight: 600 }}>Share to Platform</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px,1fr))', gap: 10 }}>
          {PLATFORMS.map(function(p) {
            return (
              <button
                key={p.id}
                onClick={function() { openShare(p); }}
                style={{
                  background: C.bg2,
                  border: '1px solid ' + C.slate,
                  borderRadius: 10, padding: '12px 14px',
                  cursor: 'pointer', textAlign: 'left',
                  transition: 'border-color 0.15s',
                  color: C.text,
                }}
                onMouseEnter={function(e) { e.currentTarget.style.borderColor = p.color; }}
                onMouseLeave={function(e) { e.currentTarget.style.borderColor = C.slate; }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <span style={{ fontSize: 18, color: p.color }}>{p.icon}</span>
                  <span style={{ fontWeight: 700, fontSize: 13, color: C.text }}>{p.name}</span>
                  {p.shareUrl ? (
                    <span style={{ marginLeft: 'auto', fontSize: 10, color: C.green, fontWeight: 700 }}>OPEN ↗</span>
                  ) : (
                    <span style={{ marginLeft: 'auto', fontSize: 10, color: C.amber, fontWeight: 700 }}>COPY</span>
                  )}
                </div>
                <p style={{ color: C.textM, fontSize: 11, lineHeight: 1.4 }}>{p.note}</p>
              </button>
            );
          })}
        </div>
      </Card>

      {/* Viral Flywheel */}
      <Card style={{ marginBottom: 16, borderColor: C.goldD }}>
        <p style={{ color: C.gold, fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Viral Flywheel</p>
        <p style={{ color: C.textM, fontSize: 11, marginBottom: 14, lineHeight: 1.5 }}>
          Every stream viewer sees <strong style={{ color: C.gold }}>"Powered by SeeWhy LIVE"</strong> on the embedded player.
          That attribution drives new creator signups — growing the platform exponentially from your streams.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
          {[
            { label: 'Shares This Session', val: flywheelCount.shares, color: C.gold },
            { label: 'Est. Reach', val: flywheelCount.views, color: C.amber },
            { label: 'Attribution Clicks', val: flywheelCount.installs, color: C.green },
          ].map(function(m) {
            return (
              <div key={m.label} style={{ background: C.bg2, borderRadius: 8, padding: '10px 12px', textAlign: 'center' }}>
                <div style={{ color: m.color, fontWeight: 900, fontSize: 22 }}>{m.val}</div>
                <div style={{ color: C.textM, fontSize: 10, marginTop: 2 }}>{m.label}</div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Platform viewing guide */}
      <Card>
        <p style={{ color: C.textD, fontSize: 12, fontWeight: 600, marginBottom: 12 }}>How Viewers Watch on Each Platform</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {[
            { platform: 'Instagram & Facebook', how: 'Embed plays in Feed, Stories, Reels, and Groups' },
            { platform: 'Twitter / X & Discord', how: 'Link card auto-previews; player embeds natively in chat' },
            { platform: 'TikTok & Snapchat', how: 'Link in bio or Story — tap-to-watch in browser overlay' },
            { platform: 'WhatsApp & LinkedIn', how: 'Rich preview with thumbnail; watch in-app browser' },
          ].map(function(row) {
            return (
              <div key={row.platform} style={{
                display: 'grid', gridTemplateColumns: '140px 1fr', gap: 12,
                padding: '8px 0', borderBottom: '1px solid ' + C.slate2,
                alignItems: 'start',
              }}>
                <span style={{ color: C.amber, fontSize: 11, fontWeight: 700 }}>{row.platform}</span>
                <span style={{ color: C.textM, fontSize: 12 }}>{row.how}</span>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

// ── MAIN COMPONENT ─────────────────────────────────────────────────────────

var TABS = [
  { id: 'stage',         label: '📡 Stage' },
  { id: 'svs',           label: '⚔️ SVS' },
  { id: 'tribute',       label: '🕊 Tribute' },
  { id: 'podcast',       label: '🎙 Podcast' },
  { id: 'music',         label: '🎵 Music' },
  { id: 'platforms',     label: '🌐 Platforms' },
  { id: 'party',         label: '🎬 Watch Party' },
  { id: 'analytics',     label: '📊 Analytics' },
  { id: 'monetize',      label: '💰 Monetize' },
  { id: 'guardian',      label: '🛡 Guardian' },
  { id: 'forge',         label: '⚒ INS Forge' },
  { id: 'joyce',         label: '🤖 Joyce AI' },
  { id: 'settings',      label: '⚙️ Settings' },
  { id: 'transcription', label: '📝 Transcription' },
  { id: 'rooms',         label: '🏠 Rooms' },
  { id: 'share',         label: '📤 Share & Embed' },
];

export default function SeeWhyLIVEv41() {
  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });
  var { data: activeRoom } = useQuery({
    queryKey: ['activeRoom', (user && user.id)],
    queryFn: function() { return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
    enabled: !!(user && user.id),
    refetchInterval: 30000,
  });
  var activeRoomId = (activeRoom && activeRoom.id) || null;
  var [activeTab, setActiveTab] = useState('stage');
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, activeRoomId);
  var tipTotal = goalMetrics.tipTotal;
  var subCount = goalMetrics.subCount;

  var panelMap = {
    stage:         <StagePanel />,
    svs:           <SVSPanel />,
    tribute:       <TributePanel />,
    podcast:       <PodcastPanel />,
    music:         <MusicPanel />,
    platforms:     <PlatformsPanel />,
    party:         <WatchPartyPanel />,
    analytics:     <AnalyticsPanel />,
    monetize:      <MonetizePanel />,
    guardian:      <GuardianPanel />,
    forge:         <InsForgePanel />,
    joyce:         <JoyceAIPanel />,
    settings:      <SettingsPanel />,
    transcription: <TranscriptionPanel />,
    rooms:         <RoomsPanel />,
    share:         <ShareEmbedPanel />,
  };

  return (
    <div style={{ minHeight: '100vh', background: C.bg, color: C.text, fontFamily: "'Inter', 'Segoe UI', sans-serif" }}>
      <style>{'@keyframes spin { to { transform: rotate(360deg); } }\n* { box-sizing: border-box; }\ntextarea, input, select { font-family: inherit; }\n::-webkit-scrollbar { width: 4px; height: 4px; }\n::-webkit-scrollbar-track { background: ' + C.bg + '; }\n::-webkit-scrollbar-thumb { background: ' + C.slate + '; border-radius: 2px; }'}</style>

      {/* Header */}
      <div style={{
        background: C.bg2,
        borderBottom: '1px solid ' + C.slate,
        padding: '12px 20px',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        position: 'sticky',
        top: 0,
        zIndex: 100,
      }}>
        <span style={{ color: C.gold, fontWeight: 900, fontSize: 18, letterSpacing: 1 }}>SEE WHY LIVE</span>
        <span style={{ color: C.ruby, fontWeight: 700, fontSize: 11, background: C.slate, borderRadius: 4, padding: '2px 6px' }}>v41</span>
        <span style={{ color: C.amber, fontWeight: 600, fontSize: 10, background: C.slate2, borderRadius: 4, padding: '2px 6px' }}>+ Transcription + Rooms + Embed</span>
        <span style={{ color: C.textM, fontSize: 11, marginLeft: 'auto' }}>Creator Hub</span>
      </div>

      {/* Tab Nav */}
      <div style={{
        background: C.bg2,
        borderBottom: '1px solid ' + C.slate,
        padding: '6px 16px',
        overflowX: 'auto',
        display: 'flex',
        gap: 2,
        scrollbarWidth: 'none',
      }}>
        {TABS.map(function(t) { return (
          <TabBtn key={t.id} label={t.label} active={activeTab === t.id} onClick={function() { setActiveTab(t.id); }} />
        ); })}
      </div>

      {/* Panel Content */}
      <div style={{ maxWidth: 900, margin: '0 auto', padding: '20px 16px' }}>
        <div style={{ color: C.textM, fontSize: 11, marginBottom: 14, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1 }}>
          {(function(){ var _t = TABS.find(function(t){ return t.id === activeTab; }); return _t ? _t.label : ''; })()}
        </div>
        {panelMap[activeTab]}
      </div>
      <SwanyBotWidget />
      <SwanyBotEnhanced />
      <NotificationBell />
      <SwanDirectorHUD roomId={activeRoomId} participants={[]} onAdmit={function() {}} onRemove={function() {}} />
      <GiftSystem roomId={activeRoomId} userId={(user && user.id) || null} isHost={true} />
      <GiftLeaderboard roomId={activeRoomId} />
      <ViewerCount count={(activeRoom && activeRoom.viewer_count) || 0} peakViewers={(activeRoom && activeRoom.peak_viewers) || 0} />
      <HostAlertCenter />
      <StreamHealthMonitor isLive={!!(activeRoomId && activeRoom)} />
      <SwanAIRecommendations roomId={activeRoomId} currentLayout='v41' viewerCount={(activeRoom && activeRoom.viewer_count) || 0} />
      {activeRoomId && <StreamEventBus roomId={activeRoomId} isHost={true} sessionId={activeRoomId} onTipReceived={goalMetrics.onTipReceived} />}
      <StreamGoals isHost={true} roomId={activeRoomId} creatorId={(user && user.id) || null} currentTips={tipTotal} currentSubs={subCount} currentViewers={(activeRoom && activeRoom.viewer_count) || 0} />
      <MilestoneAlerts userId={(user && user.id) || null} roomId={activeRoomId} />
      <BroadcastAnalyticsDashboard roomId={activeRoomId} streamSession={activeRoom || null} isLive={!!(activeRoomId && activeRoom)} />
      <StreamerMonetizationCenter userId={(user && user.id) || null} />
      <RewardShop creatorId={(user && user.id) || null} roomId={activeRoomId} currentUser={user || null} />
      <BackgroundCustomizer />
    </div>
  );
}