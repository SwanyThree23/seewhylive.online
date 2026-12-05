/**
 * SeeWhyLIVEv37 — Integrated 13-Panel Creator Hub
 * All AI calls use base44.integrations.Core.InvokeLLM
 * Earth-tone palette only — no forbidden colors
 */
import React, { useState, useEffect, useRef } from 'react';
import { isSafeUrl } from '@/lib/security';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import StreamGoals from '../components/live/StreamGoals';
import ViewerCount from '../components/live/ViewerCount';
import NotificationHub from '../components/live/NotificationHub';
import BroadcastAnalyticsDashboard from '../components/streaming/BroadcastAnalyticsDashboard';
import ShareToSocial from '../components/social/ShareToSocial';
import StreamHealthDashboard from '../components/streaming/StreamHealthMonitor';
import ActivitySidebar from '../components/shared/ActivitySidebar';
import GlobalSearch from '../components/shared/GlobalSearch';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import SwanyBotEnhanced from '../components/guide/SwanyBotEnhanced';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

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
  red:     '#C0392B',
  blue:    '#D4AF37',
  purple:  '#D4854A',
  amber:   '#D4854A',
  orange:  '#D4854A',
  teal:    '#6DBF7E',
  warn:    '#D4854A',
  tribute: '#800020',
  tribL:   '#C9A84C',
  state1:  '#D4854A',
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
  var baseStyle = {
    background: C.bg3,
    border: '1px solid ' + C.slate,
    borderRadius: 10,
    padding: 16,
  };
  return (
    <div style={Object.assign({}, baseStyle, style || {})}>
      {children}
    </div>
  );
}

function Btn({ children, onClick, color, disabled, small, style }) {
  var baseStyle = {
    background: color || C.gold,
    color: color ? '#fff' : C.bg,
    border: 'none',
    borderRadius: 6,
    padding: small ? '5px 12px' : '8px 18px',
    fontWeight: 700,
    fontSize: small ? 11 : 13,
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.5 : 1,
  };
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={Object.assign({}, baseStyle, style || {})}
    >
      {children}
    </button>
  );
}

function Input({ value, onChange, placeholder, type, style, rows }) {
  var common = Object.assign({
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
  if (rows) return <textarea value={value} onChange={onChange} placeholder={placeholder} rows={rows} style={common} />;
  return <input type={type || 'text'} value={value} onChange={onChange} placeholder={placeholder} style={common} />;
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

// ── STAGE PANEL ────────────────────────────────────────────────────────────
function StagePanel() {
  var [live, setLive] = useState(false);
  var [viewers, setViewers] = useState(0);
  var [health, setHealth] = useState(null);
  var [roomName, setRoomName] = useState('');
  var [toastMsg, setToastMsg] = useState('');
  var timerRef = useRef(null);

  function startStream() {
    if (!roomName.trim()) { toast('Enter a room name', setToastMsg); return; }
    setLive(true);
    setHealth({ bitrate: 0, fps: 0, latency: 0, dropped: 0 });
    setViewers(0);
    toast('Stream started!', setToastMsg);
  }

  function endStream() {
    setLive(false);
    setViewers(0);
    setHealth(null);
    if (timerRef.current) clearInterval(timerRef.current);
    toast('Stream ended', setToastMsg);
  }

  useEffect(function() {
    return function() { if (timerRef.current) clearInterval(timerRef.current); };
  }, []);

  var metrics = [
    { label: 'Viewers', val: viewers, color: C.gold },
    { label: 'Bitrate', val: health ? (health.bitrate + 'kbps') : '—', color: C.teal },
    { label: 'FPS', val: health ? health.fps : '—', color: C.green },
    { label: 'Latency', val: health ? (health.latency + 'ms') : '—', color: C.amber },
    { label: 'Dropped', val: health ? health.dropped : '—', color: health && health.dropped > 5 ? C.red : C.textD },
  ];

  return (
    <div>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
        <div style={{
          width: 12, height: 12, borderRadius: '50%',
          background: live ? C.green : C.red,
          boxShadow: live ? ('0 0 8px ' + C.green) : 'none',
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
            {metrics.map(function(m) {
              return (
                <div key={m.label} style={{ background: C.bg2, borderRadius: 8, padding: '10px 12px', textAlign: 'center' }}>
                  <div style={{ color: m.color, fontWeight: 700, fontSize: 18 }}>{m.val}</div>
                  <div style={{ color: C.textM, fontSize: 10, marginTop: 2 }}>{m.label}</div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <Card>
        <p style={{ color: C.textD, fontSize: 12, marginBottom: 10, fontWeight: 600 }}>Recent Sessions</p>
        <div style={{ color: C.textM, fontSize: 11, fontStyle: 'italic' }}>No recent sessions yet.</div>
      </Card>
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
    setScores(function(prev) {
      var obj = Object.assign({}, prev);
      obj[side] = prev[side] + 1;
      return obj;
    });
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
          <Select value={s1} onValueChange={setS1}>
            <SelectTrigger aria-label="Battle side 1" style={{ background: C.bg2, color: C.text, border: '1px solid ' + C.slate, borderRadius: 6, fontSize: 14 }}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATES.map(function(s) { return <SelectItem key={s} value={s}>{s}</SelectItem>; })}
            </SelectContent>
          </Select>
          <span style={{ color: C.gold, fontWeight: 900, fontSize: 18 }}>VS</span>
          <Select value={s2} onValueChange={setS2}>
            <SelectTrigger aria-label="Battle side 2" style={{ background: C.bg2, color: C.text, border: '1px solid ' + C.slate, borderRadius: 6, fontSize: 14 }}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATES.map(function(s) { return <SelectItem key={s} value={s}>{s}</SelectItem>; })}
            </SelectContent>
          </Select>
        </div>
      </Card>

      <Card style={{ marginBottom: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
          {[{ key: 's1', state: s1, score: scores.s1, color: C.state1 }, { key: 's2', state: s2, score: scores.s2, color: C.state2 }].map(function(side) {
            return (
              <div key={side.key} style={{ textAlign: 'center', background: C.bg2, borderRadius: 8, padding: 16, border: '2px solid ' + side.color }}>
                <div style={{ color: side.color, fontWeight: 900, fontSize: 28 }}>{side.state}</div>
                <div style={{ color: C.text, fontSize: 32, fontWeight: 700, margin: '8px 0' }}>{side.score}</div>
                <Btn onClick={function() { vote(side.key); }} color={side.color} small>Vote +1</Btn>
              </div>
            );
          })}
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
        {judges.map(function(j, i) {
          return (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid ' + C.slate2 }}>
              <span style={{ color: C.textD, fontSize: 13 }}>{j}</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <Badge label={(s1 + ': ' + ((judgeScores[i] && judgeScores[i].s1) || 0))} color={C.state1} />
                <Badge label={(s2 + ': ' + ((judgeScores[i] && judgeScores[i].s2) || 0))} color={C.state2} />
              </div>
            </div>
          );
        })}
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
    if ((user && user.v37_tributes)) setTributes(user.v37_tributes);
  }, [(user && user.id)]);

  function addTribute() {
    if (!name.trim()) { toast('Enter a name', setToastMsg); return; }
    var t = { id: Date.now(), name: name.trim(), msg: msg.trim(), era: era.trim(), at: new Date().toLocaleDateString() };
    var updated = [t].concat(tributes).slice(0, 30);
    setTributes(updated);
    fetch(API_BASE + '/users/me', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ v37_tributes: updated }) }).then(function(r) { return r.ok ? r.json() : {}; });
    setName(''); setMsg(''); setEra('');
    toast('Tribute added', setToastMsg);
  }

  function removeTribute(id) {
    var updated = tributes.filter(function(t) { return t.id !== id; });
    setTributes(updated);
    fetch(API_BASE + '/users/me', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ v37_tributes: updated }) }).then(function(r) { return r.ok ? r.json() : {}; });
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
        {tributes.map(function(t) {
          return (
            <Card key={t.id} style={{ borderColor: C.tribute, position: 'relative' }}>
              <button aria-label="Remove tribute" onClick={function() { removeTribute(t.id); }} style={{ position: 'absolute', top: 8, right: 8, background: 'none', border: 'none', color: C.textM, cursor: 'pointer', fontSize: 16 }}>\xD7</button>
              <div style={{ color: C.tribL, fontWeight: 700, fontSize: 16, marginBottom: 4 }}>🕊 {t.name}</div>
              {t.era && <div style={{ color: C.textM, fontSize: 11, marginBottom: 6 }}>{t.era}</div>}
              {t.msg && <div style={{ color: C.textD, fontSize: 13, lineHeight: 1.5 }}>{t.msg}</div>}
              <div style={{ color: C.textM, fontSize: 10, marginTop: 8 }}>{t.at}</div>
            </Card>
          );
        })}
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
    if ((podUser && podUser.v37_nlm_sources)) setNlmSources(podUser.v37_nlm_sources);
  }, [(podUser && podUser.id)]);

  function addSource() {
    if (!srcInput.trim() || sources.length >= 5) return;
    setSources(function(prev) { return prev.concat([{ type: 'text', label: srcInput.slice(0, 40), content: srcInput }]); });
    setSrcInput('');
  }

  function addNlm() {
    if (!nlmUrl.trim() || !nlmUrl.includes('notebooklm.google.com')) { toast('Need a notebooklm.google.com URL', setToastMsg); return; }
    var m = nlmUrl.match(/\/notebook\/([^/?#]+)(?:\/artifact\/([^/?#]+))?/);
    if (!m) { toast('Cannot parse NLM URL', setToastMsg); return; }
    var label = nlmLabel.trim() || ('NLM ' + (nlmSources.length + 1));
    var src = { id: Date.now(), label: label, url: nlmUrl.trim(), notebookId: m[1], artifactId: m[2] || null, at: new Date().toISOString() };
    var updated = [src].concat(nlmSources).slice(0, 20);
    setNlmSources(updated);
    fetch(API_BASE + '/users/me', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ v37_nlm_sources: updated }) }).then(function(r) { return r.ok ? r.json() : {}; });
    setNlmUrl(''); setNlmLabel('');
    toast('NLM source saved!', setToastMsg);
  }

  async function generate() {
    if (!topic.trim()) { toast('Enter a topic', setToastMsg); return; }
    setLoading(true);
    try {
      var srcCtx = sources.map(function(s) { return '- ' + s.label + ': ' + s.content; }).join('\n');
      var nlmCtx = nlmSources.slice(0, 3).map(function(s) { return '- ' + s.label + ' [' + s.notebookId.slice(0,8) + '...]'; }).join('\n');
      var _p7Msg = 'Create a SeeWhy LIVE podcast episode outline. Topic: ' + topic + '.\nSources:\n' + srcCtx + '\nNLM Sources:\n' + nlmCtx + '\nReturn ONLY valid JSON with keys: title, tagline, duration (e.g. "38 min"), topics (string[]), segments (array of {title,host,duration,notes}), cold_open, call_to_action.';
      var _p7AiR = await fetch(API_BASE + '/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ message: _p7Msg, system: 'You are Joyce AI, the SeeWhy LIVE podcast AI. Respond ONLY with valid JSON, no markdown fences.' }) }).then(function(r) { if (!r.ok) throw new Error('AI error'); return r.json(); });
      var result;
      try { result = JSON.parse((_p7AiR.text || '').replace(/```json\n?/g, '').replace(/```/g, '').trim()); } catch(e) { result = { content: _p7AiR.text || '' }; }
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
        {['create','sources','outline'].map(function(t) {
          return <TabBtn key={t} label={t === 'create' ? '🎤 Create' : t === 'sources' ? '📓 Sources' : '📋 Outline'} active={tab === t} onClick={function() { setTab(t); }} />;
        })}
      </div>

      {tab === 'create' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Input value={topic} onChange={function(e) { setTopic(e.target.value); }} placeholder="Episode topic…" />
          <Input value={hosts} onChange={function(e) { setHosts(e.target.value); }} placeholder="Host names (comma-separated)" />
          <div style={{ display: 'flex', gap: 8 }}>
            <Input value={srcInput} onChange={function(e) { setSrcInput(e.target.value); }} placeholder="Add a source / talking point (max 5)" />
            <Btn onClick={addSource} disabled={sources.length >= 5} small>Add</Btn>
          </div>
          {sources.map(function(s, i) {
            return (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', background: C.bg2, borderRadius: 6, padding: '6px 10px', fontSize: 12, color: C.textD }}>
                <span>{s.label}</span>
                <button aria-label="Remove source" onClick={function() { setSources(function(prev) { return prev.filter(function(_, j) { return j !== i; }); }); }} style={{ background: 'none', border: 'none', color: C.textM, cursor: 'pointer' }}>\xD7</button>
              </div>
            );
          })}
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
          {nlmSources.map(function(s) {
            return (
              <Card key={s.id} style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ color: C.gold, fontWeight: 700, fontSize: 13 }}>{s.label}</div>
                    <div style={{ color: C.textM, fontSize: 10, marginTop: 4 }}>{s.notebookId.slice(0, 12)}… {s.artifactId ? ('/ ' + s.artifactId.slice(0, 8) + '…') : ''}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <a href={isSafeUrl(s.url) ? s.url : undefined} target="_blank" rel="noreferrer" style={{ color: C.amber, fontSize: 11 }}>Open ↗</a>
                    <button aria-label="Remove news source" onClick={function() { var u = nlmSources.filter(function(x) { return x.id !== s.id; }); setNlmSources(u); fetch(API_BASE + '/users/me', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ v37_nlm_sources: u }) }).then(function(r) { return r.ok ? r.json() : {}; }); }} style={{ background: 'none', border: 'none', color: C.textM, cursor: 'pointer', fontSize: 14 }}>\xD7</button>
                  </div>
                </div>
              </Card>
            );
          })}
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
          {(ep.segments || []).map(function(seg, i) {
            return (
              <Card key={i} style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span style={{ color: C.text, fontWeight: 700, fontSize: 13 }}>{i + 1}. {seg.title}</span>
                  <span style={{ color: C.textM, fontSize: 11 }}>{seg.duration}</span>
                </div>
                {seg.host && <Badge label={seg.host} color={C.goldD} />}
                {seg.notes && <p style={{ color: C.textD, fontSize: 12, marginTop: 6, lineHeight: 1.5 }}>{seg.notes}</p>}
              </Card>
            );
          })}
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
      var _m7Msg = 'Create a music track production plan for SeeWhy LIVE. Concept: ' + prompt + '. Genre: ' + genre + '. BPM: ' + bpm + '. Key: ' + keyV + '. Return ONLY valid JSON with keys: title, vibe, arrangement (array of {section,bars,notes}), hook, mix_tips (string[]), release_strategy.';
      var _m7AiR = await fetch(API_BASE + '/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ message: _m7Msg, system: 'You are SwanyBot, the SeeWhy LIVE music AI. Respond ONLY with valid JSON, no markdown fences.' }) }).then(function(r) { if (!r.ok) throw new Error('AI error'); return r.json(); });
      var result;
      try { result = JSON.parse((_m7AiR.text || '').replace(/```json\n?/g, '').replace(/```/g, '').trim()); } catch(e) { result = { content: _m7AiR.text || '' }; }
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
            <Select value={genre} onValueChange={setGenre}>
              <SelectTrigger aria-label="Genre" style={{ background: C.bg2, color: C.text, border: '1px solid ' + C.slate, borderRadius: 6, fontSize: 12, width: '100%' }}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GENRES.map(function(g) { return <SelectItem key={g} value={g}>{g}</SelectItem>; })}
              </SelectContent>
            </Select>
          </div>
          <div>
            <p style={{ color: C.textM, fontSize: 10, marginBottom: 4 }}>BPM</p>
            <Input value={bpm} onChange={function(e) { setBpm(e.target.value); }} type="number" style={{ padding: '6px 8px', fontSize: 12 }} />
          </div>
          <div>
            <p style={{ color: C.textM, fontSize: 10, marginBottom: 4 }}>Key</p>
            <Select value={keyV} onValueChange={setKeyV}>
              <SelectTrigger aria-label="Key" style={{ background: C.bg2, color: C.text, border: '1px solid ' + C.slate, borderRadius: 6, fontSize: 12, width: '100%' }}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {KEYS.map(function(k) { return <SelectItem key={k} value={k}>{k}</SelectItem>; })}
              </SelectContent>
            </Select>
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
          {(track.arrangement || []).map(function(sec, i) {
            return (
              <Card key={i} style={{ marginBottom: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span style={{ color: C.amber, fontWeight: 700, fontSize: 13 }}>{sec.section}</span>
                  <Badge label={sec.bars + ' bars'} color={C.slate} />
                </div>
                <p style={{ color: C.textD, fontSize: 12, lineHeight: 1.5 }}>{sec.notes}</p>
              </Card>
            );
          })}
          {track.hook && (
            <Card style={{ borderColor: C.gold, marginBottom: 8 }}>
              <p style={{ color: C.gold, fontSize: 11, fontWeight: 700, marginBottom: 4 }}>HOOK</p>
              <p style={{ color: C.text, fontSize: 13, fontStyle: "italic" }}>"{track.hook}"</p>
            </Card>
          )}
          {track.mix_tips && track.mix_tips.length > 0 && (
            <Card style={{ marginBottom: 8 }}>
              <p style={{ color: C.textD, fontSize: 11, fontWeight: 700, marginBottom: 6 }}>MIX TIPS</p>
              {track.mix_tips.map(function(tip, i) {
                return <div key={i} style={{ color: C.textM, fontSize: 12, padding: '3px 0' }}>• {tip}</div>;
              })}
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
    setActive(function(prev) {
      var obj = Object.assign({}, prev);
      obj[name] = !prev[name];
      return obj;
    });
    toast(name + ' ' + (active[name] ? 'disabled' : 'enabled'), setToastMsg);
  }

  return (
    <div>
      {toastMsg && <div style={{ color: C.gold, fontSize: 12, marginBottom: 10 }}>{toastMsg}</div>}

      <div style={{ background: C.bg4, border: '1px solid ' + C.goldD, borderRadius: 8, padding: 12, marginBottom: 16, fontSize: 12, color: C.textM }}>
        ⚠ Stream keys are managed server-side. Enable destinations below — actual RTMP keys are never exposed in this interface.
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px,1fr))', gap: 12 }}>
        {PLATFORMS.map(function(p) {
          return (
            <Card key={p.name} style={{ borderColor: active[p.name] ? p.color : C.slate }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span style={{ fontSize: 18 }}>{p.icon}</span>
                  <span style={{ color: C.text, fontWeight: 700, fontSize: 14 }}>{p.name}</span>
                </div>
                <button
                  className="tap-44"
                  aria-label={'Toggle ' + p.name}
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
                  onChange={function(e) {
                    setKeys(function(prev) {
                      var obj = Object.assign({}, prev);
                      obj[p.name] = e.target.value;
                      return obj;
                    });
                  }}
                  placeholder="Stream key (stored locally only)"
                  type="password"
                  style={{ fontSize: 11 }}
                />
              )}
            </Card>
          );
        })}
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
    var arr = crypto.getRandomValues(new Uint8Array(4));
    var hex = Array.from(arr, function(b) { return b.toString(16).padStart(2,'0'); }).join('').slice(0,6).toUpperCase();
    setPartyId('PARTY-' + hex);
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
              {guests.map(function(g, i) {
                return (
                  <div key={i} style={{ color: C.textD, fontSize: 12, padding: '4px 0', borderBottom: '1px solid ' + C.slate2 }}>
                    <span style={{ color: C.green, marginRight: 6 }}>●</span>{g}
                  </div>
                );
              })}
            </Card>
            <Card>
              <p style={{ color: C.textD, fontSize: 11, fontWeight: 600, marginBottom: 8 }}>Party Chat</p>
              <div style={{ height: 140, overflowY: 'auto', marginBottom: 8 }}>
                {chat.map(function(c, i) {
                  return (
                    <div key={i} style={{ fontSize: 12, marginBottom: 4 }}>
                      <span style={{ color: C.gold, fontWeight: 700 }}>{c.user}: </span>
                      <span style={{ color: C.textD }}>{c.msg}</span>
                    </div>
                  );
                })}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <Input value={chatInput} onChange={function(e) { setChatInput(e.target.value); }} placeholder="Message…" onKeyDown={function(e) { if (e.key === 'Enter') sendChat(); }} style={{ fontSize: 12 }} />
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
    { label: 'Total Views', val: '0', delta: '+0%', color: C.gold },
    { label: 'Watch Time (hrs)', val: '0', delta: '+0%', color: C.teal },
    { label: 'Followers', val: '0', delta: '+0%', color: C.green },
    { label: 'Revenue', val: '$0', delta: '+0%', color: C.amber },
    { label: 'Avg Viewers / Stream', val: '0', delta: '+0%', color: C.purple },
    { label: 'Chat Messages', val: '0', delta: '+0%', color: C.blue },
  ];

  var topContent = [];

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px,1fr))', gap: 12, marginBottom: 20 }}>
        {stats.map(function(s) {
          return (
            <Card key={s.label} style={{ textAlign: 'center' }}>
              <div style={{ color: s.color, fontWeight: 900, fontSize: 22 }}>{s.val}</div>
              <div style={{ color: C.textM, fontSize: 10, margin: '4px 0' }}>{s.label}</div>
              <Badge label={s.delta} color={s.delta.startsWith('+') ? '#1a3d1a' : '#3d1a1a'} />
            </Card>
          );
        })}
      </div>

      <Card>
        <p style={{ color: C.textD, fontSize: 12, fontWeight: 600, marginBottom: 12 }}>Top Content (30 days)</p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 8, alignItems: 'center' }}>
          <span style={{ color: C.textM, fontSize: 10, fontWeight: 700 }}>TITLE</span>
          <span style={{ color: C.textM, fontSize: 10, fontWeight: 700 }}>VIEWS</span>
          <span style={{ color: C.textM, fontSize: 10, fontWeight: 700 }}>REV</span>
          {topContent.length === 0 && (
            <span style={{ color: C.textM, fontSize: 12, gridColumn: '1/-1' }}>No streams yet — go live to see top content.</span>
          )}
          {topContent.map(function(c) {
            return (
              <React.Fragment key={c.title}>
                <span style={{ color: C.textD, fontSize: 13 }}>{c.title}</span>
                <span style={{ color: C.teal, fontSize: 12, textAlign: 'right' }}>{c.views}</span>
                <span style={{ color: C.gold, fontSize: 12, textAlign: 'right' }}>{c.rev}</span>
              </React.Fragment>
            );
          })}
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
    { name: 'PPV Events', icon: '🎫', amount: '$180.00', color: C.ruby },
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
        {streams.map(function(s) {
          return (
            <Card key={s.name} style={{ borderColor: s.color }}>
              <div style={{ fontSize: 20, marginBottom: 6 }}>{s.icon}</div>
              <div style={{ color: s.color, fontWeight: 900, fontSize: 18 }}>{s.amount}</div>
              <div style={{ color: C.textM, fontSize: 11 }}>{s.name}</div>
            </Card>
          );
        })}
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
  var [flagged, setFlagged] = useState([
    { id: 1, user: 'user_329', msg: 'Message flagged for review', reason: 'Potential hate speech', time: '2m ago' },
    { id: 2, user: 'user_441', msg: 'Excessive spam detected', reason: 'Spam pattern', time: '8m ago' },
  ]);

  function toggleRule(id) {
    setRules(function(prev) {
      return prev.map(function(r) {
        if (r.id === id) {
          return Object.assign({}, r, { active: !r.active });
        }
        return r;
      });
    });
  }

  var levelColor = { high: C.red, medium: C.warn, low: C.teal };

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 16 }}>
        {[{ label: 'Monitored', val: '1,240', color: C.teal }, { label: 'Flagged', val: flagged.length, color: C.warn }, { label: 'Removed', val: '3', color: C.red }, { label: 'Clear', val: '97%', color: C.green }].map(function(s) {
          return (
            <Card key={s.label} style={{ textAlign: 'center', padding: 10 }}>
              <div style={{ color: s.color, fontWeight: 700, fontSize: 20 }}>{s.val}</div>
              <div style={{ color: C.textM, fontSize: 10 }}>{s.label}</div>
            </Card>
          );
        })}
      </div>

      <Card style={{ marginBottom: 14 }}>
        <p style={{ color: C.textD, fontSize: 12, fontWeight: 600, marginBottom: 10 }}>Moderation Rules</p>
        {rules.map(function(r) {
          return (
            <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 0', borderBottom: '1px solid ' + C.slate2 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: levelColor[r.level], display: 'inline-block' }} />
                <span style={{ color: C.textD, fontSize: 12 }}>{r.text}</span>
              </div>
              <button
                className="tap-44"
                aria-label={'Toggle rule: ' + r.text}
                onClick={function() { toggleRule(r.id); }}
                style={{ background: r.active ? C.green : C.slate, border: 'none', borderRadius: 99, width: 36, height: 20, cursor: 'pointer', position: 'relative' }}
              >
                <span style={{ position: 'absolute', top: 2, left: r.active ? 17 : 2, width: 16, height: 16, background: '#fff', borderRadius: '50%', transition: 'left 0.2s' }} />
              </button>
            </div>
          );
        })}
      </Card>

      <Card>
        <p style={{ color: C.textD, fontSize: 12, fontWeight: 600, marginBottom: 10 }}>Flagged Content</p>
        {flagged.length === 0 && <div style={{ color: C.textM, fontSize: 12 }}>No flagged content.</div>}
        {flagged.map(function(f) {
          return (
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
          );
        })}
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
    { id: 'promo', label: 'Promo Card', icon: '🎫' },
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
      var _i7Msg = 'Create a design brief for a ' + sel.label + ' for SeeWhy LIVE. Brief: ' + prompt + '. Return ONLY valid JSON with keys: title, headline, subline, copy_lines (string[]), color_palette (hex string[]), layout_notes, cta, brand_elements (string[]), dimensions.';
      var _i7AiR = await fetch(API_BASE + '/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ message: _i7Msg, system: 'You are GuardianAI INS Forge, the SeeWhy LIVE graphic design AI. Respond ONLY with valid JSON, no markdown fences.' }) }).then(function(r) { if (!r.ok) throw new Error('AI error'); return r.json(); });
      var result;
      try { result = JSON.parse((_i7AiR.text || '').replace(/```json\n?/g, '').replace(/```/g, '').trim()); } catch(e) { result = { content: _i7AiR.text || '' }; }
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
        {ASSETS.map(function(a) {
          return (
            <button
              key={a.id}
              onClick={function() { setSel(a); }}
              style={{
                background: sel.id === a.id ? C.goldD : C.bg3,
                border: '1px solid ' + (sel.id === a.id ? C.gold : C.slate),
                borderRadius: 8, padding: '6px 12px', cursor: 'pointer',
                color: sel.id === a.id ? C.text : C.textM, fontSize: 12,
              }}
            >
              {a.icon} {a.label}
            </button>
          );
        })}
      </div>

      <Card style={{ marginBottom: 14 }}>
        <Input value={prompt} onChange={function(e) { setPrompt(e.target.value); }} placeholder={'Describe your ' + sel.label + ' concept…'} rows={3} style={{ marginBottom: 10 }} />
        <Btn onClick={gen} disabled={loading} color={C.ruby}>{loading ? '⏳ Forging…' : ('⚒ Forge ' + sel.label)}</Btn>
      </Card>

      {res && (
        <Card>
          <div style={{ color: C.gold, fontWeight: 900, fontSize: 18, marginBottom: 4 }}>{res.title}</div>
          {res.dimensions && <Badge label={res.dimensions} color={C.slate} />}
          <div style={{ marginTop: 12 }}>
            <div style={{ color: C.text, fontWeight: 700, fontSize: 16, marginBottom: 4 }}>{res.headline}</div>
            {res.subline && <div style={{ color: C.textD, fontSize: 13, marginBottom: 8 }}>{res.subline}</div>}
            {(res.copy_lines || []).map(function(line, i) {
              return <div key={i} style={{ color: C.textM, fontSize: 12, padding: '3px 0' }}>• {line}</div>;
            })}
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
  var SYS_PROMPT = "You are Joyce AI — SeeWhy LIVE's intelligent creator assistant. You are an expert in streaming, domino culture, State vs State competition format, content creation, monetization, and the African American broadcasting community. You speak directly, knowledgeably, and with cultural fluency. The platform gives creators 90% revenue, uses earth-tone dark design, and celebrates domino culture as a competitive sport and cultural art form.";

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
        {msgs.map(function(m, i) {
          return (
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
                  border: '1px solid ' + (m.r === 'user' ? C.rubyL : C.slate),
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
          );
        })}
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
          onKeyDown={function(e) { if (e.key === 'Enter' && !loading) send(); }}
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
      await fetch(API_BASE + '/users/me', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ creator_handle: handle, contact_email: email, bio: bio, notification_prefs: notifs }) }).then(function(r) { return r.ok ? r.json() : {}; });
      setSaved(true);
      setTimeout(function() { setSaved(false); }, 2000);
    } catch (e) {}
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
        {Object.entries({ email: 'Email alerts', push: 'Push notifications', subs: 'New subscriber alerts', tips: 'Tip notifications' }).map(function(entry) {
          var k = entry[0];
          var label = entry[1];
          return (
            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid ' + C.slate2 }}>
              <span style={{ color: C.textD, fontSize: 13 }}>{label}</span>
              <button
                className="tap-44"
                aria-label={'Toggle ' + label}
                onClick={function() {
                  setNotifs(function(prev) {
                    var obj = Object.assign({}, prev);
                    obj[k] = !prev[k];
                    return obj;
                  });
                }}
                style={{ background: notifs[k] ? C.green : C.slate, border: 'none', borderRadius: 99, width: 36, height: 20, cursor: 'pointer', position: 'relative' }}
              >
                <span style={{ position: 'absolute', top: 2, left: notifs[k] ? 17 : 2, width: 16, height: 16, background: '#fff', borderRadius: '50%', transition: 'left 0.2s' }} />
              </button>
            </div>
          );
        })}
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

// ── MAIN COMPONENT ─────────────────────────────────────────────────────────

var TABS = [
  { id: 'stage',    label: '📡 Stage' },
  { id: 'svs',      label: '⚔️ SVS' },
  { id: 'tribute',  label: '🕊 Tribute' },
  { id: 'podcast',  label: '🎤 Podcast' },
  { id: 'music',    label: '🎵 Music' },
  { id: 'platforms',label: '🌐 Platforms' },
  { id: 'party',    label: '🎬 Watch Party' },
  { id: 'analytics',label: '📊 Analytics' },
  { id: 'monetize', label: '💰 Monetize' },
  { id: 'guardian', label: '🛡 Guardian' },
  { id: 'forge',    label: '⚒ INS Forge' },
  { id: 'joyce',    label: '🤖 Joyce AI' },
  { id: 'settings', label: '⚙️ Settings' },
];

export default function SeeWhyLIVEv37() {
  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });
  var { data: activeRoom } = useQuery({
    queryKey: ['activeRoom', (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!(user && user.id),
    refetchInterval: 30000,
  });
  var activeRoomId = (activeRoom && activeRoom.id) || null;
  var roomId = activeRoomId;
  var { data: userCommunity } = useQuery({
    queryKey: ['userCommunity', (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!(user && user.id),
  });
  var userCommunityId = (userCommunity && userCommunity.id) || null;
  var [activeTab, setActiveTab] = useState('stage');
  var [showActivitySidebar, setShowActivitySidebar] = useState(false);

  var panelMap = {
    stage:     <StagePanel />,
    svs:       <SVSPanel />,
    tribute:   <TributePanel />,
    podcast:   <PodcastPanel />,
    music:     <MusicPanel />,
    platforms: <PlatformsPanel />,
    party:     <WatchPartyPanel />,
    analytics: <AnalyticsPanel />,
    monetize:  <MonetizePanel />,
    guardian:  <GuardianPanel />,
    forge:     <InsForgePanel />,
    joyce:     <JoyceAIPanel />,
    settings:  <SettingsPanel />,
  };

  return (
    <div style={{ minHeight: '100vh', background: C.bg, color: C.text, fontFamily: "'Inter', 'Segoe UI', sans-serif" }}>
      <style>{'@keyframes spin { to { transform: rotate(360deg); } } * { box-sizing: border-box; } textarea, input, select { font-family: inherit; } ::-webkit-scrollbar { width: 4px; height: 4px; } ::-webkit-scrollbar-track { background: ' + C.bg + '; } ::-webkit-scrollbar-thumb { background: ' + C.slate + '; border-radius: 2px; }'}</style>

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
        <span style={{ color: C.ruby, fontWeight: 700, fontSize: 11, background: C.slate, borderRadius: 4, padding: '2px 6px' }}>v37</span>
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
        {TABS.map(function(t) {
          return <TabBtn key={t.id} label={t.label} active={activeTab === t.id} onClick={function() { setActiveTab(t.id); }} />;
        })}
      </div>

      {/* Panel Content */}
      <div style={{ maxWidth: 900, margin: '0 auto', padding: '20px 16px' }}>
        <div style={{ color: C.textM, fontSize: 11, marginBottom: 14, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1 }}>
          {(function(){ var _t = TABS.find(function(t){ return t.id === activeTab; }); return _t ? _t.label : null; })()}
        </div>
        {panelMap[activeTab]}
      </div>
      <SwanAIRecommendations roomId={activeRoomId} currentUser={user} isHost={true} />
      <SwanyBotWidget />
      <SwanyBotEnhanced userId={(user && user.id) || null} conversationId={null} onContextReady={function() {}} />
      <StreamGoals hostId={(user && user.id) || null} roomId={activeRoomId} isHost={true} />
      <ViewerCount roomId={activeRoomId} />
      <NotificationHub userId={(user && user.id) || null} roomId={activeRoomId} />
      <BroadcastAnalyticsDashboard roomId={activeRoomId} isHost={true} />
      <ShareToSocial content={{ url: window.location.href, title: activeRoomId ? 'Join my live stream on SeeWhy LIVE!' : 'SeeWhy LIVE' }} />
      <StreamHealthDashboard roomId={activeRoomId} isHost={true} />
      <ActivitySidebar isOpen={showActivitySidebar} onClose={function() { setShowActivitySidebar(false); }} />
      <GlobalSearch onClose={function() {}} />
    </div>
  );
}
