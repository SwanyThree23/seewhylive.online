import React, { useState, useEffect, useRef } from 'react';

// Every value here comes from /api/health; until it answers, nothing is claimed.
var INITIAL_SERVICES = [
  { id: 'app',    name: 'App server',             val: '—', icon: '💻', status: 'unknown' },
  { id: 'db',     name: 'Databases',              val: '—', icon: '🗄', status: 'unknown' },
  { id: 'webrtc', name: 'Live video (mediasoup)', val: '—', icon: '🌐', status: 'unknown' },
  { id: 'rtmp',   name: 'OBS / RTMP ingest',      val: '—', icon: '📡', status: 'unknown' },
  { id: 'turn',   name: 'TURN relay (coturn)',    val: '—', icon: '🔄', status: 'unknown' },
  { id: 'sbapi',  name: 'Supabase API (replays, sounds)', val: '—', icon: '🔑', status: 'unknown' },
  { id: 'sbauth', name: 'Supabase sign-in (email links)', val: '—', icon: '✉️', status: 'unknown' },
  { id: 'pm2',    name: 'Apps on this server (PM2)', val: '—', icon: '🔁', status: 'unknown' },
  { id: 'host',   name: 'Server upkeep',          val: '—', icon: '🛡', status: 'unknown' },
];

// One service row from the health answer.
export function servicesFromHealth(d) {
  d = d || {};
  var db = d.db || {};
  var up = d.uptimeSec || 0;
  var upTxt = up >= 86400 ? Math.floor(up / 86400) + 'd' : up >= 3600 ? Math.floor(up / 3600) + 'h' : Math.floor(up / 60) + 'm';
  return [
    { id: 'app', name: 'App server', icon: '💻', status: d.shuttingDown ? 'warning' : 'healthy',
      val: (d.commit ? 'version ' + String(d.commit).slice(0, 7) + ' · ' : '') + 'up ' + upTxt + (d.appRssMb ? ' · ' + d.appRssMb + ' MB' : '') },
    { id: 'db', name: 'Databases', icon: '🗄', status: db.sqlite && db.postgres ? 'healthy' : 'error',
      val: 'local ' + (db.sqlite ? 'ok' : 'DOWN') + ' · main ' + (db.postgres ? 'ok' : 'DOWN') },
    { id: 'webrtc', name: 'Live video (mediasoup)', icon: '🌐', status: d.mediasoupWorkers > 0 ? 'healthy' : 'error',
      val: (d.mediasoupWorkers || 0) + ' workers · ' + (d.rooms || 0) + ' rooms · ' + (d.viewers || 0) + ' viewers' },
    { id: 'rtmp', name: 'OBS / RTMP ingest', icon: '📡', status: d.ingestSetup === 'ok' ? 'healthy' : d.ingestSetup ? 'warning' : 'unknown',
      val: 'setup: ' + (d.ingestSetup || 'not reported') },
    { id: 'turn', name: 'TURN relay (coturn)', icon: '🔄', status: d.turn && d.turnSetup === 'ok' ? 'healthy' : d.turn ? 'warning' : 'error',
      val: (d.turn ? 'configured' : 'not configured') + ' · setup: ' + (d.turnSetup || 'not reported') },
    { id: 'sbapi', name: 'Supabase API (replays, sounds)', icon: '🔑', status: d.supabaseApi === 'ok' ? 'healthy' : d.supabaseApi ? 'error' : 'unknown',
      val: { ok: 'key accepted', refused: 'key refused: fix SUPABASE_SERVICE_ROLE_KEY in server/.env', missing: 'no key: add SUPABASE_SERVICE_ROLE_KEY to server/.env', error: 'couldn\u2019t reach Supabase' }[d.supabaseApi] || 'checking\u2026' },
    { id: 'sbauth', name: 'Supabase sign-in (email links)', icon: '✉️',
      status: d.supabaseAuth === 'ok' ? 'healthy' : d.supabaseAuth === 'fallback' ? 'warning' : d.supabaseAuth ? 'error' : 'unknown',
      val: { ok: 'key accepted', fallback: 'working on the backup key: fix SUPABASE_ANON_KEY in server/.env', refused: 'key refused: sign-in emails can\u2019t be sent. Fix SUPABASE_ANON_KEY in server/.env', missing: 'no key: add SUPABASE_ANON_KEY to server/.env' }[d.supabaseAuth] || 'checking\u2026' },
    { id: 'pm2', name: 'Apps on this server (PM2)', icon: '🔁',
      status: d.pm2Looping == null ? 'unknown' : d.pm2Looping > 0 ? 'error' : d.pm2Mb > 1024 ? 'warning' : 'healthy',
      val: d.pm2Looping == null ? 'checking\u2026' : d.pm2Looping > 0 ? d.pm2Looping + (d.pm2Looping === 1 ? ' app keeps' : ' apps keep') + ' crashing: tap Actions \u2192 PM2 APPS'
        : d.pm2Mb > 1024 ? 'PM2 uses ' + d.pm2Mb + ' MB: run pm2 save, then pm2 update' : 'all steady' + (d.pm2Mb != null ? ' \u00b7 PM2 ' + d.pm2Mb + ' MB' : '') },
    { id: 'host', name: 'Server upkeep', icon: '🛡', status: d.hostGuard === 'ok' ? 'healthy' : d.hostGuard ? 'warning' : 'unknown',
      val: 'swap & logs: ' + (d.hostGuard || 'not reported') + (d.diskFreePct != null ? ' · disk ' + d.diskFreePct + '% free' : '') },
  ];
}

var AUTO_REFRESH_SEC = 30;

var SYSTEM_STATS = [
  { label: 'CPU USAGE',  val: '—', bar: 0, color: 'var(--gold-ink)' },
  { label: 'MEMORY',     val: '—', bar: 0, color: 'var(--gold-ink)' },
  { label: 'DISK USED',  val: '—', bar: 0, color: 'var(--gold-ink)' },
  { label: 'PEOPLE',     val: '—', bar: 0, color: 'var(--gold-ink)' },
  { label: 'UPTIME',     val: '—', bar: 0, color: 'var(--gold-ink)' },
];

var PORT_MAP = [
  ['443',   'HTTPS/WSS nginx'],
  ['3001',  'Express/Socket.io'],
  ['1935',  'RTMP Ingest'],
  ['3478',  'coturn STUN/TURN'],
  ['5349',  'coturn TLS'],
  ['10000+','mediasoup RTP/UDP'],
];

var VPS_INFO = [
  ['DOMAIN',     'seewhylive.online'],
  ['API',        'api.seewhylive.online'],
  ['STACK',      'Node · Express · Socket.IO · mediasoup'],
  ['DATABASES',  'Postgres (main) · SQLite (local)'],
  ['PM2 NAME',   'seewhy-server'],
];

function fmtTs(ts) {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function fmtUptime(sec) {
  var h = Math.floor(sec / 3600);
  var m = Math.floor((sec % 3600) / 60);
  var s = sec % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}


export default function InsForgeTab({ addToast, isLive }) {
  var [services,      setServices]      = useState(INITIAL_SERVICES.map(function(s) { return Object.assign({}, s); }));
  var [refreshing,    setRefreshing]    = useState(false);
  var [lastRefresh,   setLastRefresh]   = useState(null);
  var [tab,           setTab]           = useState('status');
  var [countdown,     setCountdown]     = useState(AUTO_REFRESH_SEC);
  var [liveLogs,      setLiveLogs]      = useState([]);
  var [actionLog,     setActionLog]     = useState([]);
  var [uptimeSec,     setUptimeSec]     = useState(0);
  var [systemStats,   setSystemStats]   = useState(SYSTEM_STATS.map(function(s) { return Object.assign({}, s); }));
  var [runningAction, setRunningAction] = useState(null);

  var refreshRef   = useRef(null);
  var prevStatusRef = useRef({});

  // Service health transition alerts
  useEffect(function() {
    var prev = prevStatusRef.current;
    services.forEach(function(s) {
      var wasOk = prev[s.id] !== 'error';
      var isErr = s.status === 'error';
      if (wasOk && isErr && addToast) {
        addToast('FORGE: ' + s.name + ' transitioned to ERROR', 'error');
      }
    });
    var next = {};
    services.forEach(function(s) { next[s.id] = s.status; });
    prevStatusRef.current = next;
  }, [services]);

  // Log pane populated by real refresh calls only (no synthetic ticker)

  // Live service metric simulation
  useEffect(function() {
    if (!isLive) {
      setUptimeSec(0);
      return;
    }

    // Uptime counter — 1-second tick
    var uptimeId = setInterval(function() {
      setUptimeSec(function(prev) { return prev + 1; });
    }, 1000);

    return function() {
      clearInterval(uptimeId);
      setServices(INITIAL_SERVICES.map(function(s) { return Object.assign({}, s); }));
    };
  }, [isLive]);

  var runAction = function(action) {
    if (runningAction) return;
    setRunningAction(action.id);
    var entryTs = Date.now();
    var entry = { ts: entryTs, label: action.label, status: 'running', output: '' };
    setActionLog(function(prev) { return [entry].concat(prev.slice(0, 19)); });
    var tok = localStorage.getItem('sw_token') || '';
    fetch('/api/admin/vps-action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + tok },
      body: JSON.stringify({ actionId: action.id })
    })
      .then(function(r) { return r.json(); })
      .then(function(data) {
        var output = data.output || (data.error ? 'Error: ' + data.error : 'Done');
        setActionLog(function(prev) {
          return prev.map(function(e) {
            return e.ts === entryTs ? Object.assign({}, e, { status: 'done', output: output }) : e;
          });
        });
        if (addToast) addToast(action.label + ' complete', 'success');
        setRunningAction(null);
      })
      .catch(function(err) {
        setActionLog(function(prev) {
          return prev.map(function(e) {
            return e.ts === entryTs ? Object.assign({}, e, { status: 'done', output: 'Request failed: ' + err.message }) : e;
          });
        });
        setRunningAction(null);
      });
  }

  var doRefresh = function() {
    setRefreshing(true);
    fetch('/api/health')
      .then(function(r) { return r.json(); })
      .then(function(data) {
        setServices(servicesFromHealth(data));
        var memUsedMb  = data.memUsedMb  || 0;
        var memTotalMb = data.memTotalMb || 0;
        var memUsedGb  = (memUsedMb  / 1024).toFixed(1);
        var memTotalGb = (memTotalMb / 1024).toFixed(1);
        var us = data.uptimeSec || 0;
        var uh = Math.floor(us / 3600);
        var um = Math.floor((us % 3600) / 60);
        setSystemStats([
          { label: 'CPU USAGE',  val: (data.cpuPct || 0) + '%',                             bar: data.cpuPct  || 0, color: 'var(--gold-ink)' },
          { label: 'MEMORY',     val: memUsedGb + ' / ' + memTotalGb + ' GB',               bar: data.memPct  || 0, color: 'var(--gold-ink)' },
          { label: 'DISK USED',  val: data.diskFreePct != null ? (100 - data.diskFreePct) + '%' : '—', bar: data.diskFreePct != null ? 100 - data.diskFreePct : 0, color: 'var(--gold-ink)' },
          { label: 'PEOPLE',     val: (data.guests || 0) + ' guests · ' + (data.viewers || 0) + ' viewers · ' + (data.rooms || 0) + ' rooms', bar: 0, color: 'var(--gold-ink)' },
          { label: 'UPTIME',     val: uh + 'h ' + String(um).padStart(2, '0') + 'm',        bar: 0,                 color: 'var(--gold-ink)' },
        ]);
        setLastRefresh(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
        setRefreshing(false);
        if (addToast) addToast('Status refreshed', 'success');
      })
      .catch(function() {
        setServices(INITIAL_SERVICES.map(function(s) { return Object.assign({}, s, { status: 'error', val: 'no answer from the server' }); }));
        setRefreshing(false);
        if (addToast) addToast('Refresh failed', 'error');
      });
  }

  refreshRef.current = doRefresh;

  useEffect(function() {
    refreshRef.current();
    var count = AUTO_REFRESH_SEC;
    var timer = setInterval(function() {
      count--;
      setCountdown(count);
      if (count <= 0) {
        count = AUTO_REFRESH_SEC;
        setCountdown(AUTO_REFRESH_SEC);
        refreshRef.current();
      }
    }, 1000);
    return function() { clearInterval(timer); };
  }, []);

  var healthy = services.filter(function(s) { return s.status === 'healthy'; }).length;
  var warning = services.filter(function(s) { return s.status === 'warning' || s.status === 'warn'; }).length;
  var errors  = services.filter(function(s) { return s.status === 'error'; }).length;

  var statusColors = { healthy: '#12897C', warning: 'var(--gold)', warn: 'var(--gold)', error: '#FF1A3C', unknown: 'var(--muted)' };
  var levelColors  = { INFO: 'var(--gold)',    WARN: 'var(--gold)',    ERROR: '#FF1A3C' };

  var ITABS = [['status', '⚙ STATUS'], ['logs', '📋 LOGS'], ['system', '💻 SYSTEM'], ['actions', '⚡ ACTIONS']];

  var VPS_ACTIONS = [
    { id: 'pm2restart',  label: 'RESTART PM2',     icon: '🔄', cmd: 'pm2 restart seewhy-server',  color: 'var(--gold-ink)' },
    { id: 'pm2logs',     label: 'TAIL PM2 LOGS',   icon: '📋', cmd: 'pm2 logs --lines 50',              color: 'var(--gold-ink)' },
    { id: 'nginxtest',   label: 'TEST NGINX CFG',  icon: '⚡', cmd: 'nginx -t',                         color: 'var(--gold-ink)' },
    { id: 'nginxreload', label: 'RELOAD NGINX',    icon: '🔃', cmd: 'nginx -s reload',                  color: 'var(--gold-ink)' },
    { id: 'diskcheck',   label: 'DISK USAGE',      icon: '💾', cmd: 'df -h /opt/seewhy',                color: 'var(--gold-ink)' },
    { id: 'memcheck',    label: 'MEMORY',          icon: '🧠', cmd: 'free -h',                          color: '#12897C' },
    { id: 'dbbackup',    label: 'BACKUP DB',       icon: '🗄', cmd: 'cp seewhy.db seewhy.db.bak',        color: '#FF1A3C' },
    { id: 'sslcheck',    label: 'SSL STATUS',      icon: '🔒', cmd: 'certbot certificates',             color: 'var(--gold-ink)' },
    { id: 'pm2apps',     label: 'PM2 APPS',         icon: '🔁', cmd: 'pm2 (names & restarts only)',     color: '#12897C' },
    { id: 'topmem',      label: 'TOP MEMORY USERS', icon: '📊', cmd: 'ps (names only)',                 color: '#12897C' },
  ];

  return (
    <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: 430 }}>

      {/* Stream Active status bar */}
      {isLive && (
        <div style={{ background: 'rgba(var(--gold-rgb),.1)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 8, padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#FF1A3C', boxShadow: '0 0 8px #FF1A3C', animation: 'pulse 1s infinite' }} />
            <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: 'var(--gold-ink)', letterSpacing: 1.2 }}>🔴 STREAM ACTIVE</span>
          </div>
          <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: 'var(--gold-ink)', letterSpacing: 1 }}>{fmtUptime(uptimeSec)}</span>
        </div>
      )}

      {/* Header */}
      <div style={{ background: 'rgba(var(--gold-rgb),.06)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 10, padding: '10px 14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 13, color: 'var(--gold-ink)', letterSpacing: 1.5 }}>⚙️ INSFORGE STATUS</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--gold)', boxShadow: '0 0 6px var(--gold)' }} />
            <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)' }}>AUTO {countdown}s</span>
          </div>
        </div>
        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', marginBottom: 8 }}>api.seewhylive.online · live from /api/health</div>
        <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
          {[[healthy, 'HEALTHY', 'var(--gold)'], [warning, 'WARN', 'var(--gold)'], [errors, 'ERROR', '#FF1A3C']].map(function(s) {
            return (
              <div key={s[1]} style={{ flex: 1, background: 'color-mix(in srgb,' + s[2] + ' 7%,transparent)', border: '1px solid ' + 'color-mix(in srgb,' + s[2] + ' 20%,transparent)', borderRadius: 8, padding: '5px 6px', textAlign: 'center' }}>
                <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, color: s[2], lineHeight: 1 }}>{s[0]}</div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6.5, color: 'var(--muted)', letterSpacing: 1 }}>{s[1]}</div>
              </div>
            );
          })}
        </div>
        <button onClick={function() { doRefresh(); }} disabled={refreshing}
          style={{ width: '100%', padding: '8px', background: refreshing ? 'rgba(var(--gold-rgb),.1)' : 'rgba(var(--gold-rgb),.15)', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 8, color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: refreshing ? 'not-allowed' : 'pointer', opacity: refreshing ? 0.7 : 1 }}>
          {refreshing ? '🔄 REFRESHING...' : '🔄 REFRESH NOW'}
        </button>
        {lastRefresh && <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--dim)', textAlign: 'center', marginTop: 4 }}>Last: {lastRefresh}</div>}
      </div>

      {/* Sub-tabs */}
      <div style={{ display: 'flex', gap: 4, background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 8, padding: 3 }}>
        {ITABS.map(function(t) {
          var isActive = tab === t[0];
          return (
            <button key={t[0]} onClick={function() { setTab(t[0]); }}
              style={{ flex: 1, padding: '7px 0', background: isActive ? 'rgba(var(--gold-rgb),.1)' : 'transparent', border: 'none', borderRadius: 6, color: isActive ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer', letterSpacing: 1 }}>
              {t[1]}
            </button>
          );
        })}
      </div>

      {/* ── STATUS ── */}
      {tab === 'status' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {services.map(function(s) {
            var sc = statusColors[s.status] || 'var(--muted)';
            return (
              <div key={s.id} style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '9px 12px', display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, background: 'color-mix(in srgb,' + sc + ' 7%,transparent)', border: '1px solid ' + 'color-mix(in srgb,' + sc + ' 19%,transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, flexShrink: 0 }}>
                  {s.icon}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: 'var(--text)' }}>{s.name}</div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: sc }}>{s.val}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                  <div style={{ width: 7, height: 7, borderRadius: '50%', background: sc, boxShadow: s.status === 'healthy' ? '0 0 6px ' + sc : 'none' }} />
                  <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: sc, textTransform: 'uppercase', letterSpacing: 1 }}>{s.status}</span>
                </div>
              </div>
            );
          })}

          <div style={{ background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 6 }}>RTMP INGEST</div>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--gold-ink)', wordBreak: 'break-all' }}>rtmp://ingest.seewhylive.online/live</div>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', marginTop: 4 }}>OBS: paste this as the Server, your stream key as the Stream Key · port 1935</div>
          </div>
        </div>
      )}

      {/* ── LOGS ── */}
      {tab === 'logs' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
            <span style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2 }}>LIVE LOG STREAM</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <div style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--gold)', boxShadow: '0 0 4px var(--gold)' }} />
              <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--dim)' }}>LIVE · {liveLogs.length} entries</span>
            </div>
          </div>
          {liveLogs.length === 0 && (
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', textAlign: 'center', padding: '16px 0' }}>No log entries yet — hit Refresh to populate</div>
          )}
          {liveLogs.map(function(log, i) {
            var lc = levelColors[log.level] || 'var(--muted)';
            return (
              <div key={i} style={{ background: i === 0 ? 'rgba(var(--gold-rgb),.05)' : 'rgba(var(--surf-rgb),.7)', border: '1px solid ' + (i === 0 ? 'rgba(var(--gold-rgb),.2)' : 'var(--dim)'), borderRadius: 8, padding: '7px 10px', display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <span style={{ background: 'color-mix(in srgb,' + lc + ' 9%,transparent)', border: '1px solid ' + 'color-mix(in srgb,' + lc + ' 20%,transparent)', borderRadius: 4, padding: '1px 6px', fontFamily: "'DM Mono',monospace", fontSize: 7, color: lc, letterSpacing: 1, flexShrink: 0, marginTop: 1 }}>{log.level}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8.5, color: i === 0 ? 'var(--text)' : '#A899BE', lineHeight: 1.4, wordBreak: 'break-word' }}>{log.msg}</div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6.5, color: 'var(--dim)', marginTop: 2 }}>{fmtTs(log.ts)}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── SYSTEM ── */}
      {tab === 'system' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 8 }}>VPS IDENTITY</div>
            {VPS_INFO.map(function(row) {
              return (
                <div key={row[0]} style={{ display: 'flex', gap: 8, marginBottom: 5 }}>
                  <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', letterSpacing: 1, width: 74, flexShrink: 0 }}>{row[0]}</span>
                  <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--gold-ink)', flex: 1, wordBreak: 'break-all' }}>{row[1]}</span>
                </div>
              );
            })}
          </div>

          <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 8 }}>RESOURCE USAGE</div>
            {systemStats.map(function(stat) {
              return (
                <div key={stat.label} style={{ marginBottom: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                    <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', letterSpacing: 1 }}>{stat.label}</span>
                    <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 12, color: stat.color }}>{stat.val}</span>
                  </div>
                  <div style={{ height: 4, background: 'var(--dim)', borderRadius: 2, overflow: 'hidden' }}>
                    <div style={{ width: stat.bar + '%', height: '100%', background: 'linear-gradient(90deg,' + 'color-mix(in srgb,' + stat.color + ' 40%,transparent),' + stat.color + ')', borderRadius: 2 }} />
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 8 }}>PORT MAP</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
              {PORT_MAP.map(function(p) {
                return (
                  <div key={p[0]} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 13, color: 'var(--gold-ink)', width: 44, flexShrink: 0 }}>{p[0]}</span>
                    <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)' }}>{p[1]}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ── ACTIONS ── */}
      {tab === 'actions' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2, padding: '0 2px' }}>VPS QUICK ACTIONS</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
            {VPS_ACTIONS.map(function(a) {
              var isThis = runningAction === a.id;
              return (
                <button key={a.id} onClick={function() { runAction(a); }} disabled={runningAction !== null}
                  style={{ background: isThis ? 'rgba(var(--gold-rgb),.12)' : 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (isThis ? 'var(--gold)' : 'var(--dim)'), borderRadius: 10, padding: '10px 8px', cursor: runningAction ? 'not-allowed' : 'pointer', textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 4, opacity: runningAction && !isThis ? 0.5 : 1 }}>
                  <div style={{ fontSize: 18 }}>{isThis ? '⏳' : a.icon}</div>
                  <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, color: 'var(--text)', letterSpacing: 1 }}>{a.label}</div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6.5, color: 'var(--dim)', wordBreak: 'break-all' }}>{a.cmd}</div>
                </button>
              );
            })}
          </div>

          {actionLog.length > 0 && (
            <div style={{ background: 'rgba(var(--bg-rgb),.9)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px' }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 6 }}>ACTION LOG</div>
              {actionLog.map(function(entry, i) {
                return (
                  <div key={i} style={{ marginBottom: 8, borderBottom: i < actionLog.length - 1 ? '1px solid var(--surf)' : 'none', paddingBottom: i < actionLog.length - 1 ? 8 : 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                      <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, color: 'var(--text)' }}>{entry.label}</span>
                      <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: entry.status === 'done' ? 'var(--gold)' : 'var(--gold)' }}>{entry.status === 'done' ? 'DONE' : 'RUNNING...'}</span>
                    </div>
                    {entry.output && (
                      <div data-testid="forge-action-output" style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--gold-ink)', wordBreak: 'break-word', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{entry.output}</div>
                    )}
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6.5, color: 'var(--dim)', marginTop: 2 }}>{fmtTs(entry.ts)}</div>
                  </div>
                );
              })}
            </div>
          )}

          <div style={{ background: 'rgba(255,107,53,.06)', border: '1px solid rgba(255,107,53,.2)', borderRadius: 8, padding: '8px 12px' }}>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: '#12897C', letterSpacing: 1 }}>⚠ Admin only. These actions run real commands on the VPS. Use with care.</div>
          </div>
        </div>
      )}
    </div>
  );
}
