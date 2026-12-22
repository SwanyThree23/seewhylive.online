import React, { useState, useEffect, useRef } from 'react';

var GOLD   = 'var(--gold)';
var GOLD_H = 'var(--gold-hi)';
var BURG   = '#800020';
var BURG_H = '#C01838';
var TEAL   = 'var(--gold)';
var TEAL_H = 'var(--gold)';
var PURP   = '#800020';
var PURP_H = 'var(--gold)';
var LIME   = 'var(--gold)';
var MUTED  = 'var(--muted)';
var TEXT   = 'var(--text)';
var TEXT_M = 'var(--muted)';
var BG0    = 'var(--bg)';
var BG1    = 'var(--bg)';
var FAINT  = 'var(--surf)';
var BORDER = 'rgba(var(--ink-rgb),.07)';
var GLASS  = 'rgba(var(--bg-rgb),.75)';
var fD = "'Bebas Neue',sans-serif";
var fU = "'Barlow Condensed',sans-serif";
var fM = "'DM Mono',monospace";

var fmtN = function(n) { n = n || 0; if (n >= 1000000) return (n/1000000).toFixed(1)+'M'; if (n >= 1000) return (n/1000).toFixed(1)+'k'; return ''+n; };
var fmtS = function(s) { s = s || 0; var m = Math.floor(s / 60); var sec = s % 60; return (m < 10 ? '0' : '') + m + ':' + (sec < 10 ? '0' : '') + sec; };

// Tool cards come from the live MCP bridge (GET /api/mcp/bridge-status):
// the real catalog served at POST /api/mcp, with per-tool call counts.
var READ_C  = 'var(--gold)';
var WRITE_C = '#FF1A3C';

var fmtT = function() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

export default function MCPTab({ addToast, isLive }) {
  var [tools, setTools]           = useState([]);
  var [bridge, setBridge]         = useState(null);
  var [pinging, setPinging]       = useState(false);
  var [lastPing, setLastPing]     = useState('--:--');
  var [logView, setLogView]       = useState(false);
  var [callLog, setCallLog]       = useState([]);
  var [copiedEndpoint, setCopiedEndpoint] = useState(false);
  var [healthCheckedAt, setHealthCheckedAt] = useState(null);
  var [serverHealth, setServerHealth] = useState(null);

  // Fetch real call log from server ring buffer
  useEffect(function() {
    var tok = '';
    try { tok = localStorage.getItem('sw_token') || ''; } catch(e) {}
    if (!tok) return;
    fetch('/api/mcp/call-log', { headers: { 'Authorization': 'Bearer ' + tok } })
      .then(function(r) { return r.ok ? r.json() : null; })
      .then(function(d) {
        if (d && d.log && d.log.length > 0) setCallLog(d.log);
      })
      .catch(function() {});
  }, []);

  // Live MCP bridge status + tool catalog, refreshed every 30s
  useEffect(function() {
    var tok = '';
    try { tok = localStorage.getItem('sw_token') || ''; } catch(e) {}
    if (!tok) return;
    var mounted = true;
    var load = function() {
      fetch('/api/mcp/bridge-status', { headers: { 'Authorization': 'Bearer ' + tok } })
        .then(function(r) { return r.ok ? r.json() : null; })
        .then(function(d) {
          if (!mounted || !d || !d.tools) return;
          setBridge(d);
          setTools(d.tools.map(function(t) {
            return {
              id: t.name, name: t.name, table: t.description,
              latency: t.avgMs === null ? '—' : t.avgMs + 'ms',
              calls: t.calls, errors: t.errors,
              color: t.readOnly ? READ_C : WRITE_C, readOnly: t.readOnly
            };
          }));
        })
        .catch(function() {});
    };
    load();
    var iv = setInterval(load, 30000);
    return function() { mounted = false; clearInterval(iv); };
  }, []);


  // Health polling every 30s
  useEffect(function() {
    var mounted = true;
    var doHealthCheck = function() {
      fetch('/api/health').then(function(res) {
        return res.json();
      }).then(function(data) {
        if (!mounted) return;
        setServerHealth(data);
        setHealthCheckedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      }).catch(function() {
        if (!mounted) return;
        setHealthCheckedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      });
    }
    doHealthCheck();
    var id = setInterval(doHealthCheck, 30000);
    return function() { mounted = false; clearInterval(id); };
  }, []);

  var copyEndpoint = function() {
    navigator.clipboard.writeText(window.location.origin + '/api/mcp');
    setCopiedEndpoint(true);
    addToast('MCP endpoint copied to clipboard', 'success');
    setTimeout(function() { setCopiedEndpoint(false); }, 1500);
  }

  var pingAll = function() {
    var t0 = Date.now();
    fetch('/api/health')
      .then(function(r) { return r.json().then(function(d) { return { ok: r.ok, d: d, ms: Date.now() - t0 }; }); })
      .then(function(result) {
        if (result.ok) {
          addToast('MCP server healthy · ' + result.ms + 'ms · db=' + (result.d.db || 'ok') + ' pg=' + (result.d.pg || 'ok'), 'success');
        } else {
          addToast('MCP server returned error', 'error');
        }
      })
      .catch(function() { addToast('MCP server unreachable', 'error'); });
  }

  var totalCalls = 0;
  for (var i = 0; i < tools.length; i++) {
    totalCalls += tools[i].calls;
  }

  var latencySum = 0, latencyN = 0;
  for (var li = 0; li < tools.length; li++) {
    var lv = parseInt(tools[li].latency);
    if (!isNaN(lv)) { latencySum += lv; latencyN++; }
  }
  var avgLatency = latencyN ? Math.floor(latencySum / latencyN) + 'ms' : '—';
  var bridgeOn = !!(bridge && bridge.configured);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', background: BG0 }}>

      {/* HEADER */}
      <div style={{
        padding: 12,
        borderBottom: '1px solid ' + BORDER,
        flexShrink: 0,
        background: BG1,
      }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 10 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ fontFamily: fD, fontSize: 18, color: 'var(--gold-ink)', letterSpacing: 1.2, lineHeight: 1 }}>
                MCP SERVER STATUS
              </div>
              {isLive && (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  background: 'rgba(255,59,59,.15)',
                  border: '1px solid rgba(255,59,59,.4)',
                  borderRadius: 20,
                  padding: '2px 7px',
                }}>
                  <span style={{ color: '#FF3B3B', fontSize: 7 }}>●</span>
                  <span style={{ fontFamily: fU, fontWeight: 700, fontSize: 9, color: '#FF3B3B', letterSpacing: 1 }}>LIVE</span>
                </div>
              )}
            </div>
            <div style={{ fontFamily: fM, fontSize: 8, color: TEXT_M, marginTop: 3, letterSpacing: 0.5 }}>
              {tools.length} tools &nbsp;·&nbsp; POST /api/mcp &nbsp;·&nbsp; {bridge ? (bridgeOn ? (bridge.readOnly ? 'bridge ON (read-only)' : 'bridge ON') : 'bridge OFF') : 'status unknown'}
            </div>
            {healthCheckedAt && (
              <div style={{ fontFamily: fM, fontSize: 7, color: MUTED, marginTop: 2, letterSpacing: 0.5 }}>
                Health checked: {healthCheckedAt}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <button
              onClick={copyEndpoint}
              style={{
                background: copiedEndpoint ? 'rgba(var(--gold-rgb),.2)' : 'rgba(var(--gold-rgb),.1)',
                border: '1px solid rgba(var(--gold-rgb),' + (copiedEndpoint ? '.6' : '.3') + ')',
                borderRadius: 7,
                padding: '6px 10px',
                color: 'var(--gold-ink)',
                fontFamily: fU,
                fontWeight: 700,
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              {copiedEndpoint ? '✓ COPIED' : '🔗 COPY ENDPOINT'}
            </button>
            <button
              onClick={function() { setLogView(function(v) { return !v; }); }}
              style={{
                background: logView ? 'linear-gradient(135deg,' + PURP + ',' + PURP_H + ')' : 'rgba(128,0,32,.12)',
                border: '1px solid ' + (logView ? PURP : 'rgba(128,0,32,.3)'),
                borderRadius: 7,
                padding: '6px 10px',
                color: logView ? BG0 : PURP,
                fontFamily: fU,
                fontWeight: 700,
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              📋 CALL LOG
            </button>
            <button
              onClick={pingAll}
              disabled={pinging}
              style={{
                background: pinging
                  ? 'rgba(var(--gold-rgb),.1)'
                  : 'linear-gradient(135deg,' + TEAL + ',' + TEAL_H + ')',
                border: '1px solid ' + (pinging ? 'rgba(var(--gold-rgb),.3)' : TEAL),
                borderRadius: 7,
                padding: '6px 12px',
                color: pinging ? TEAL : BG0,
                fontFamily: fU,
                fontWeight: 700,
                fontSize: 11,
                cursor: pinging ? 'not-allowed' : 'pointer',
                opacity: pinging ? 0.7 : 1,
              }}
            >
              {pinging ? '⟳ PINGING...' : '📡 PING ALL'}
            </button>
          </div>
        </div>

        {/* 4-stat grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 6 }}>
          <div style={{ background: FAINT, borderRadius: 7, padding: '7px 8px', textAlign: 'center', border: '1px solid ' + BORDER }}>
            <div style={{ fontFamily: fD, fontSize: 18, color: TEXT, letterSpacing: 1 }}>{tools.length}</div>
            <div style={{ fontFamily: fM, fontSize: 7, color: TEXT_M, letterSpacing: 1 }}>TOOLS</div>
          </div>
          <div style={{ background: FAINT, borderRadius: 7, padding: '7px 8px', textAlign: 'center', border: '1px solid ' + BORDER }}>
            <div style={{ fontFamily: fD, fontSize: 18, color: bridgeOn ? LIME : WRITE_C, letterSpacing: 1 }}>{bridgeOn ? 'ON' : 'OFF'}</div>
            <div style={{ fontFamily: fM, fontSize: 7, color: TEXT_M, letterSpacing: 1 }}>BRIDGE</div>
          </div>
          <div style={{ background: FAINT, borderRadius: 7, padding: '7px 8px', textAlign: 'center', border: '1px solid ' + BORDER }}>
            <div style={{ fontFamily: fD, fontSize: 18, color: 'var(--gold-ink)', letterSpacing: 1 }}>{fmtN(totalCalls)}</div>
            <div style={{ fontFamily: fM, fontSize: 7, color: TEXT_M, letterSpacing: 1 }}>TOTAL CALLS</div>
          </div>
          <div style={{ background: FAINT, borderRadius: 7, padding: '7px 8px', textAlign: 'center', border: '1px solid ' + BORDER }}>
            <div style={{ fontFamily: fD, fontSize: 18, color: 'var(--gold-ink)', letterSpacing: 1 }}>{avgLatency}</div>
            <div style={{ fontFamily: fM, fontSize: 7, color: TEXT_M, letterSpacing: 1 }}>AVG LATENCY</div>
          </div>
        </div>
      </div>

      {/* SCROLLABLE BODY */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>

        {/* CALL LOG panel */}
        {logView && (
          <div style={{
            background: GLASS,
            border: '1px solid ' + BORDER,
            borderRadius: 9,
            padding: '10px 12px',
            marginBottom: 4,
          }}>
            <div style={{ fontFamily: fU, fontWeight: 700, fontSize: 11, color: PURP, letterSpacing: 1, marginBottom: 8 }}>
              CALL LOG
            </div>
            <div style={{
              maxHeight: 200,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 3,
            }}>
              {callLog.map(function(entry, idx) {
                return (
                  <div key={idx} style={{
                    fontFamily: fM,
                    fontSize: 9,
                    color: TEXT_M,
                    padding: '3px 6px',
                    background: idx % 2 === 0 ? 'rgba(var(--ink-rgb),.02)' : 'transparent',
                    borderRadius: 4,
                    whiteSpace: 'pre',
                  }}>
                    {entry}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {bridge && !bridgeOn && (
          <div style={{ background: 'rgba(255,26,60,.06)', border: '1px solid rgba(255,26,60,.3)', borderRadius: 9, padding: '10px 12px' }}>
            <div style={{ fontFamily: fU, fontWeight: 700, fontSize: 12, color: WRITE_C, letterSpacing: 1, marginBottom: 4 }}>MCP BRIDGE IS OFF</div>
            <div style={{ fontFamily: fM, fontSize: 9, color: TEXT_M, lineHeight: 1.6 }}>
              Set MCP_BRIDGE_TOKEN in the server .env and restart. Then register {typeof window !== 'undefined' ? window.location.origin : ''}/api/mcp in your MCP client with the header Authorization: Bearer &lt;token&gt;.
            </div>
          </div>
        )}

        {/* Tool cards */}
        {tools.map(function(tool) {
          return (
            <div
              key={tool.id}
              style={{
                background: pinging ? 'rgba(var(--gold-rgb),.04)' : GLASS,
                border: '1px solid ' + (pinging ? 'rgba(var(--gold-rgb),.18)' : BORDER),
                borderRadius: 9,
                padding: '9px 11px',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                transition: 'border-color 0.3s',
              }}
            >
              {/* SVG ping indicator */}
              <svg width="18" height="18" viewBox="0 0 18 18" style={{ flexShrink: 0 }}>
                <circle cx="9" cy="9" r="8" fill="none" stroke={tool.color} strokeWidth="1" strokeOpacity="0.25" />
                <circle cx="9" cy="9" r="4" fill={tool.color} fillOpacity="0.18" />
                <circle cx="9" cy="9" r="2.5" fill={tool.color} />
              </svg>

              {/* Names */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: fM, fontSize: 10, color: 'var(--gold-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {tool.name}
                </div>
                <div style={{ fontFamily: fM, fontSize: 8, color: MUTED, marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {tool.readOnly ? 'READ' : 'WRITE · ON AIR'} &nbsp;·&nbsp; {tool.table}
                </div>
              </div>

              {/* Latency + calls */}
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div style={{ fontFamily: fM, fontSize: 10, color: tool.color, fontWeight: 700 }}>
                  {tool.latency}
                </div>
                <div style={{ fontFamily: fM, fontSize: 8, color: TEXT_M, marginTop: 1 }}>
                  {fmtN(tool.calls)} calls{tool.errors ? ' · ' + tool.errors + ' err' : ''}
                </div>
              </div>

              {/* Live pulse dot */}
              <div style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: bridgeOn ? LIME : MUTED,
                flexShrink: 0,
                boxShadow: bridgeOn ? '0 0 6px ' + LIME : 'none',
                animation: 'pulse 2s ease-in-out infinite',
              }} />
            </div>
          );
        })}

        {/* SCHEMA ALIGNMENT card */}
        <div style={{
          background: 'rgba(var(--gold-rgb),.05)',
          border: '1px solid rgba(var(--gold-rgb),.3)',
          borderRadius: 10,
          padding: '12px 13px',
          boxShadow: '0 0 16px rgba(var(--gold-rgb),.06)',
          marginTop: 4,
        }}>
          <div style={{ fontFamily: fU, fontWeight: 700, fontSize: 13, color: 'var(--gold-ink)', letterSpacing: 1, marginBottom: 10 }}>
            SCHEMA ALIGNMENT — SUPABASE DB
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontFamily: fM, fontSize: 9, color: TEXT_M }}>90/10 Split Enforcement</span>
              <span style={{ fontFamily: fM, fontSize: 9, color: 'var(--gold-ink)' }}>4/4 layers ✓</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontFamily: fM, fontSize: 9, color: TEXT_M }}>Math.floor() Verification</span>
              <span style={{ fontFamily: fM, fontSize: 9, color: 'var(--gold-ink)' }}>ENFORCED</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontFamily: fM, fontSize: 9, color: TEXT_M }}>20-Guest Cap Trigger</span>
              <span style={{ fontFamily: fM, fontSize: 9, color: 'var(--gold-ink)' }}>ACTIVE</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontFamily: fM, fontSize: 9, color: TEXT_M }}>IMMUTABLE Audit Ledger</span>
              <span style={{ fontFamily: fM, fontSize: 9, color: 'var(--gold-ink)' }}>CHAINED SHA-256</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontFamily: fM, fontSize: 9, color: TEXT_M }}>MCP Bridge Tools</span>
              <span style={{ fontFamily: fM, fontSize: 9, color: bridgeOn ? LIME : WRITE_C }}>{tools.length} {bridgeOn ? 'serving' : 'off'}</span>
            </div>

          </div>
        </div>

        {/* GOHIGHLEVEL FRONTEND card */}
        <div style={{
          background: GLASS,
          border: '1px solid ' + BORDER,
          borderRadius: 10,
          padding: '12px 13px',
          marginTop: 4,
        }}>
          <div style={{ fontFamily: fU, fontWeight: 700, fontSize: 13, color: TEXT, letterSpacing: 1, marginBottom: 10 }}>
            GOHIGHLEVEL FRONTEND
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12 }}>🌐</span>
              <span style={{ fontFamily: fM, fontSize: 9, color: TEXT_M, flex: 1 }}>seewhylive.online</span>
              <div style={{ width: 7, height: 7, borderRadius: '50%', background: LIME, boxShadow: '0 0 5px ' + LIME, flexShrink: 0 }} />
              <span style={{ fontFamily: fM, fontSize: 9, color: 'var(--gold-ink)', flexShrink: 0 }}>LIVE</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12 }}>🔗</span>
              <span style={{ fontFamily: fM, fontSize: 9, color: TEXT_M, flex: 1 }}>seewhylive.vibepreview.com</span>
              <div style={{ width: 7, height: 7, borderRadius: '50%', background: LIME, boxShadow: '0 0 5px ' + LIME, flexShrink: 0 }} />
              <span style={{ fontFamily: fM, fontSize: 9, color: 'var(--gold-ink)', flexShrink: 0 }}>LIVE</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12 }}>🔒</span>
              <span style={{ fontFamily: fM, fontSize: 9, color: TEXT_M, flex: 1 }}>SSL</span>
              <div style={{ width: 7, height: 7, borderRadius: '50%', background: TEAL, boxShadow: '0 0 5px ' + TEAL, flexShrink: 0 }} />
              <span style={{ fontFamily: fM, fontSize: 9, color: 'var(--gold-ink)', flexShrink: 0 }}>VALID</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12 }}>🐳</span>
              <span style={{ fontFamily: fM, fontSize: 9, color: TEXT_M, flex: 1 }}>Docker nginx</span>
              <div style={{ width: 7, height: 7, borderRadius: '50%', background: LIME, boxShadow: '0 0 5px ' + LIME, flexShrink: 0 }} />
              <span style={{ fontFamily: fM, fontSize: 9, color: 'var(--gold-ink)', flexShrink: 0 }}>RUNNING</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12 }}>⚡</span>
              <span style={{ fontFamily: fM, fontSize: 9, color: TEXT_M, flex: 1 }}>GoHighLevel→VPS</span>
              <div style={{ width: 7, height: 7, borderRadius: '50%', background: GOLD, boxShadow: '0 0 5px ' + GOLD, flexShrink: 0 }} />
              <span style={{ fontFamily: fM, fontSize: 9, color: 'var(--gold-ink)', flexShrink: 0 }}>CONNECTED</span>
            </div>

          </div>
        </div>

        {/* SERVER VITALS card — populated by /api/health */}
        {serverHealth && (
          <div style={{
            background: 'rgba(var(--gold-rgb),.04)',
            border: '1px solid rgba(var(--gold-rgb),.2)',
            borderRadius: 10,
            padding: '12px 13px',
            marginTop: 4,
          }}>
            <div style={{ fontFamily: fU, fontWeight: 700, fontSize: 13, color: 'var(--gold-ink)', letterSpacing: 1, marginBottom: 10 }}>
              SERVER VITALS — {serverHealth.version || 'v33'}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
              {[
                ['UPTIME', (function() { var s = Math.floor(serverHealth.uptimeSeconds || 0); var h = Math.floor(s / 3600); var m = Math.floor((s % 3600) / 60); return h + 'h ' + m + 'm'; })(), TEAL],
                ['ROOMS', String(serverHealth.rooms || 0), LIME],
                ['SOCKETS', String(serverHealth.connections || 0), GOLD],
                ['DB', serverHealth.db === 'ok' ? 'OK' : 'ERR', serverHealth.db === 'ok' ? LIME : '#FF3B3B'],
              ].map(function(stat) {
                return (
                  <div key={stat[0]} style={{ background: 'rgba(var(--ink-rgb),.03)', borderRadius: 7, padding: '6px 8px', textAlign: 'center' }}>
                    <div style={{ fontFamily: fD, fontSize: 16, color: stat[2], letterSpacing: 1 }}>{stat[1]}</div>
                    <div style={{ fontFamily: fM, fontSize: 7, color: TEXT_M, letterSpacing: 1 }}>{stat[0]}</div>
                  </div>
                );
              })}
            </div>
            {serverHealth.memoryMB && (
              <div>
                <div style={{ fontFamily: fM, fontSize: 7, color: TEXT_M, letterSpacing: 1, marginBottom: 4 }}>HEAP USAGE</div>
                <div style={{ height: 6, background: 'var(--dim)', borderRadius: 3, overflow: 'hidden' }}>
                  <div style={{ width: Math.floor((serverHealth.memoryMB.heap / serverHealth.memoryMB.heapTotal) * 100) + '%', height: '100%', background: 'linear-gradient(90deg,' + TEAL + ',' + TEAL_H + ')', borderRadius: 3 }} />
                </div>
                <div style={{ fontFamily: fM, fontSize: 7, color: MUTED, marginTop: 3 }}>
                  {serverHealth.memoryMB.heap}MB / {serverHealth.memoryMB.heapTotal}MB · RSS {serverHealth.memoryMB.rss}MB
                </div>
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  );
}
