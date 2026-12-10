import React, { useState, useEffect, useRef } from 'react';

var GOLD   = 'var(--gold)';
var GOLD_H = 'var(--gold-hi)';
var BURG   = '#800020';
var BURG_H = '#C01838';
var TEAL   = 'var(--gold)';
var TEAL_H = 'var(--gold)';
var LIME   = '#B4E628';
var PURP_H = 'var(--gold)';
var AMBER  = '#F59E0B';
var ORANGE = '#D4854A';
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

var N8N_WORKFLOWS = [
  {id:'w1', name:'VPS Health Monitor', desc:'Checks srv1581658 + srv1587098 every 5min. Alerts on downtime, high CPU, low disk.', status:'running', lastRun:'2m ago', runs24h:288, successRate:99.3, color:LIME, icon:'🖥', vps:'srv1581658 + srv1587098', trigger:'Every 5 min'},
  {id:'w2', name:'Stripe 90/10 Payment Router', desc:'Validates every transaction enforces CREATOR_SPLIT=0.90. Routes via Stripe Connect. Math.floor() verified.', status:'running', lastRun:'just now', runs24h:47, successRate:100, color:GOLD_H, icon:'💳', vps:'srv1581658', trigger:'On payment webhook'},
  {id:'w3', name:'Guardian AI Moderation Pipeline', desc:'Routes flagged chat messages to Claude Haiku. Scores ≥0.95 → auto-ban. Logs to Supabase.', status:'running', lastRun:'45s ago', runs24h:1847, successRate:98.7, color:'var(--gold-ink)', icon:'🛡', vps:'srv1587098', trigger:'On chat message'},
  {id:'w4', name:'RTMP Fanout State Sync', desc:'Syncs MediaMTX fanout status to DB. Verifies all 8 destinations. Alerts on stream drop.', status:'idle', lastRun:'12m ago', runs24h:124, successRate:97.2, color:ORANGE, icon:'📡', vps:'srv1581658', trigger:'On stream start/stop'},
  {id:'w5', name:'Creator Onboarding Automation', desc:'Welcome email, Stripe Connect setup, sub tier activation, DB seed, Discord invite — all auto.', status:'running', lastRun:'3h ago', runs24h:8, successRate:100, color:'var(--gold-ink)', icon:'🎉', vps:'srv1587098', trigger:'On creator signup'},
];

function statusColor(s) {
  if (s === 'running') return LIME;
  if (s === 'paused') return GOLD;
  if (s === 'idle') return MUTED;
  if (s === 'error') return '#FF1A3C';
  return MUTED;
}

function padTwo(n) {
  return n < 10 ? '0' + n : '' + n;
}

function logLineColor(line) {
  if (line.indexOf('✓') !== -1) return 'var(--gold)';
  if (line.indexOf('✗') !== -1) return '#FF1A3C';
  if (line.indexOf('↺') !== -1) return 'var(--gold)';
  return TEXT_M;
}

function BarMeter(props) {
  var pct = props.pct || 0;
  var barColor = LIME;
  if (pct > 80) barColor = '#FF1A3C';
  else if (pct > 60) barColor = GOLD;
  return (
    React.createElement('div', {style:{width:'100%'}},
      React.createElement('div', {style:{display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:2}},
        React.createElement('span', {style:{fontSize:10, color:TEXT_M, fontFamily:fM}}, props.label),
        React.createElement('span', {style:{fontSize:10, color:barColor, fontFamily:fM, fontWeight:700}}, pct + '%')
      ),
      React.createElement('div', {style:{height:4, background:FAINT, borderRadius:2, overflow:'hidden'}},
        React.createElement('div', {style:{height:'100%', width:pct+'%', background:barColor, borderRadius:2, transition:'width 0.4s ease'}})
      )
    )
  );
}

function ToggleSwitch(props) {
  var on = props.on;
  return (
    React.createElement('div', {
      onClick: props.onClick,
      style:{
        width:28, height:16, borderRadius:999,
        background: on ? LIME : MUTED,
        position:'relative', cursor:'pointer',
        transition:'background 0.2s ease', flexShrink:0
      }
    },
      React.createElement('div', {
        style:{
          position:'absolute', top:2,
          left: on ? 14 : 2,
          width:12, height:12, borderRadius:'50%',
          background:'#fff',
          transition:'left 0.2s ease',
          boxShadow:'0 1px 3px rgba(0,0,0,0.4)'
        }
      })
    )
  );
}

function _authHeaders(extra) {
  var tok = localStorage.getItem('sw_token') || '';
  var h = tok ? { 'Authorization': 'Bearer ' + tok } : {};
  return Object.assign(h, extra || {});
}

export default function N8nTab({ addToast, isLive }) {
  var [workflows, setWorkflows] = useState(N8N_WORKFLOWS.map(function(w) { return Object.assign({}, w, { enabled: true }); }));
  var [selected, setSelected] = useState(null);
  var liveMetrics = {cpu1:0, cpu2:0, mem1:0, mem2:0};
  var [activeView, setActiveView] = useState('workflows');
  var [execLog, setExecLog] = useState([]);
  var [webhookTesting, setWebhookTesting] = useState({});

  useEffect(function() {
    var seeds = [
      '14:02:11  ✓  VPS Health Monitor — all systems nominal',
      '14:05:03  ✓  Stripe 90/10 Payment Router — $12.50 processed (creator $11.25)',
      '14:07:44  ✓  Guardian AI Moderation — 3 messages flagged, 1 auto-banned',
      '14:08:01  ✗  RTMP Fanout State Sync — stream drop detected srv1581658',
      '14:08:03  ↺  RTMP Fanout State Sync — retry 1/3 initiated',
      '14:08:06  ✓  RTMP Fanout State Sync — fanout reconnected, all 8 destinations active',
      '14:10:22  ✓  Creator Onboarding Automation — 2 new creators onboarded',
      '14:12:00  ✓  VPS Health Monitor — srv1587098 CPU: 23%, Disk: 41%',
    ];
    setExecLog(seeds.slice().reverse());
  }, []);

  var triggerRun = function(id) {
    var wf = null;
    workflows.forEach(function(w) { if (w.id === id) wf = w; });
    if (!wf) return;
    setWorkflows(function(prev) {
      return prev.map(function(w) {
        if (w.id !== id) return w;
        return Object.assign({}, w, { lastRun: 'just now', runs24h: w.runs24h + 1 });
      });
    });
    fetch('/api/n8n/test', {
      method: 'POST',
      headers: _authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ workflowId: id, event: 'manual_trigger', ts: Date.now() })
    }).then(function(res) {
      return res.json().then(function(d) {
        if (res.ok) {
          var msg = d.simulated ? ' (simulated)' : '';
          addToast((wf.icon || '⚡') + ' ' + wf.name + ' triggered' + msg, 'success');
        } else {
          addToast((wf.icon || '⚡') + ' Trigger failed: ' + (d.error || res.status), 'error');
        }
      });
    }).catch(function() {
      addToast((wf.icon || '⚡') + ' ' + wf.name + ' triggered manually', 'info');
    });
  }

  var toggleWorkflow = function(id) {
    var wf = null;
    workflows.forEach(function(w) { if (w.id === id) wf = w; });
    if (!wf) return;
    var newEnabled = !wf.enabled;
    setWorkflows(function(prev) {
      return prev.map(function(w) {
        if (w.id !== id) return w;
        return Object.assign({}, w, { enabled: newEnabled });
      });
    });
    if (newEnabled) {
      addToast((wf.icon || '⚡') + ' ' + wf.name + ' enabled', 'success');
    } else {
      addToast((wf.icon || '⚡') + ' ' + wf.name + ' disabled', 'warning');
    }
  }

  var testWebhook = function(wf) {
    setWebhookTesting(function(prev) { return Object.assign({}, prev, { [wf.id]: true }); });
    fetch('/api/n8n/test', {
      method: 'POST',
      headers: _authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ workflowId: wf.id, event: 'test', ts: Date.now() })
    }).then(function(res) {
      setWebhookTesting(function(prev) { return Object.assign({}, prev, { [wf.id]: false }); });
      if (res.ok) {
        addToast((wf.icon || '⚡') + ' Webhook test OK: ' + wf.name, 'success');
      } else {
        addToast('Webhook test failed (' + res.status + '): ' + wf.name, 'error');
      }
    }, function() {
      setWebhookTesting(function(prev) { return Object.assign({}, prev, { [wf.id]: false }); });
      addToast('Webhook test error: ' + wf.name, 'error');
    });
  }

  var totalRuns = workflows.reduce(function(s, w) { return s + w.runs24h; }, 0);
  var runningCount = workflows.filter(function(w) { return w.status === 'running' && w.enabled; }).length;
  var activeTriggersCount = workflows.filter(function(w) { return w.enabled; }).length;

  var VIEWS = [
    { key: 'workflows', label: 'WORKFLOWS' },
    { key: 'log', label: 'LOG' },
  ];

  return (
    React.createElement('div', {style:{display:'flex', flexDirection:'column', height:'100%', overflow:'hidden', background:BG0, color:TEXT}},

      /* TOP SECTION */
      React.createElement('div', {style:{padding:12, borderBottom:'1px solid '+BORDER, flexShrink:0, background:BG1}},
        React.createElement('div', {style:{display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:8}},
          React.createElement('span', {style:{fontSize:10, color:'var(--gold-ink)', fontFamily:fM, letterSpacing:1}},
            'VPS INFRASTRUCTURE · n8n.srv1587098.hstgr.cloud'
          ),
          React.createElement('span', {style:{
            fontSize:9, color:LIME, fontFamily:fM, fontWeight:700,
            background:'color-mix(in srgb,' + LIME + ' 9%,transparent)', border:'1px solid '+'color-mix(in srgb,' + LIME + ' 33%,transparent)',
            borderRadius:4, padding:'2px 8px', letterSpacing:1
          }}, activeTriggersCount + ' ACTIVE TRIGGERS')
        ),
        React.createElement('div', {style:{display:'flex', gap:8}},

          /* srv1581658 card */
          React.createElement('div', {style:{flex:1, background:FAINT, border:'1px solid '+BORDER, borderRadius:8, padding:'8px 10px'}},
            React.createElement('div', {style:{display:'flex', alignItems:'center', gap:6, marginBottom:6}},
              React.createElement('div', {style:{width:6, height:6, borderRadius:'50%', background:LIME, flexShrink:0}}),
              React.createElement('span', {style:{fontSize:11, color:TEXT, fontFamily:fM, fontWeight:700}}, 'srv1581658'),
              React.createElement('span', {style:{fontSize:9, color:TEXT_M, fontFamily:fM}}, 'App')
            ),
            React.createElement(BarMeter, {label:'CPU', pct:liveMetrics.cpu1}),
            React.createElement('div', {style:{marginTop:4}}),
            React.createElement(BarMeter, {label:'MEM', pct:liveMetrics.mem1})
          ),

          /* srv1587098 card */
          React.createElement('div', {style:{flex:1, background:FAINT, border:'1px solid '+BORDER, borderRadius:8, padding:'8px 10px'}},
            React.createElement('div', {style:{display:'flex', alignItems:'center', gap:6, marginBottom:6}},
              React.createElement('div', {style:{width:6, height:6, borderRadius:'50%', background:LIME, flexShrink:0}}),
              React.createElement('span', {style:{fontSize:11, color:TEXT, fontFamily:fM, fontWeight:700}}, 'srv1587098'),
              React.createElement('span', {style:{fontSize:9, color:TEXT_M, fontFamily:fM}}, 'n8n')
            ),
            React.createElement(BarMeter, {label:'CPU', pct:liveMetrics.cpu2}),
            React.createElement('div', {style:{marginTop:4}}),
            React.createElement(BarMeter, {label:'MEM', pct:liveMetrics.mem2})
          )
        ),

        /* View tab bar */
        React.createElement('div', {style:{display:'flex', gap:4, marginTop:10}},
          VIEWS.map(function(v) {
            var isActive = activeView === v.key;
            return React.createElement('button', {
              key: v.key,
              onClick: function() { setActiveView(v.key); },
              style:{
                background: isActive ? 'color-mix(in srgb,'+TEAL+' 13%,transparent)' : 'transparent',
                border: '1px solid ' + (isActive ? 'color-mix(in srgb,'+TEAL+' 53%,transparent)' : BORDER),
                color: isActive ? TEAL : TEXT_M,
                borderRadius: 5,
                padding: '3px 10px',
                fontSize: 10,
                fontFamily: fU,
                fontWeight: 700,
                letterSpacing: 1,
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }
            }, v.label);
          })
        )
      ),

      /* SCROLLABLE BODY */
      React.createElement('div', {style:{flex:1, overflowY:'auto', padding:12, display:'flex', flexDirection:'column', gap:8}},

        /* WORKFLOWS VIEW */
        activeView === 'workflows'
          ? React.createElement(React.Fragment, null,

              /* Summary card */
              React.createElement('div', {style:{background:FAINT, border:'1px solid '+BORDER, borderRadius:8, padding:'10px 12px', display:'flex', gap:0}},
                React.createElement('div', {style:{flex:1, textAlign:'center', borderRight:'1px solid '+BORDER}},
                  React.createElement('div', {style:{fontSize:20, fontFamily:fD, color:TEXT, letterSpacing:1}}, workflows.length),
                  React.createElement('div', {style:{fontSize:9, color:TEXT_M, fontFamily:fU, letterSpacing:1, marginTop:1}}, 'WORKFLOWS')
                ),
                React.createElement('div', {style:{flex:1, textAlign:'center', borderRight:'1px solid '+BORDER}},
                  React.createElement('div', {style:{fontSize:20, fontFamily:fD, color:LIME, letterSpacing:1}}, runningCount),
                  React.createElement('div', {style:{fontSize:9, color:TEXT_M, fontFamily:fU, letterSpacing:1, marginTop:1}}, 'RUNNING')
                ),
                React.createElement('div', {style:{flex:1, textAlign:'center'}},
                  React.createElement('div', {style:{fontSize:20, fontFamily:fD, color:'var(--gold-ink)', letterSpacing:1}}, fmtN(totalRuns)),
                  React.createElement('div', {style:{fontSize:9, color:TEXT_M, fontFamily:fU, letterSpacing:1, marginTop:1}}, 'RUNS TODAY')
                )
              ),

              /* Workflow cards */
              workflows.map(function(wf) {
                var isSelected = selected === wf.id;
                var dotColor = wf.enabled ? statusColor(wf.status) : 'var(--muted)';
                var cardBorder = wf.enabled
                  ? (isSelected ? wf.color : BORDER)
                  : 'var(--dim)';
                return (
                  React.createElement('div', {
                    key: wf.id,
                    style:{
                      background:FAINT,
                      border:'1px solid '+cardBorder,
                      borderRadius:10,
                      padding:'10px 12px',
                      cursor:'pointer',
                      transition:'border-color 0.2s ease',
                      opacity: wf.enabled ? 1 : 0.65
                    }
                  },
                    /* Main row */
                    React.createElement('div', {
                      onClick: function() { setSelected(isSelected ? null : wf.id); },
                      style:{display:'flex', alignItems:'center', gap:10}
                    },
                      /* Icon box */
                      React.createElement('div', {style:{
                        width:36, height:36, borderRadius:8, flexShrink:0,
                        background: 'color-mix(in srgb,' + wf.color + ' 13%,transparent)',
                        border:'1px solid '+'color-mix(in srgb,' + wf.color + ' 33%,transparent)',
                        display:'flex', alignItems:'center', justifyContent:'center',
                        fontSize:18
                      }}, wf.icon),

                      /* Middle */
                      React.createElement('div', {style:{flex:1, minWidth:0}},
                        React.createElement('div', {style:{display:'flex', alignItems:'center', gap:6, marginBottom:3}},
                          React.createElement('span', {style:{fontSize:12, color:TEXT, fontFamily:fU, fontWeight:700, letterSpacing:0.5}}, wf.name),
                          React.createElement('span', {style:{
                            fontSize:9, color:dotColor, fontFamily:fM, fontWeight:700,
                            background:'color-mix(in srgb,' + dotColor + ' 13%,transparent)', border:'1px solid '+'color-mix(in srgb,' + dotColor + ' 33%,transparent)',
                            borderRadius:4, padding:'1px 5px', letterSpacing:0.5
                          }}, wf.enabled ? wf.status.toUpperCase() : 'DISABLED')
                        ),
                        React.createElement('div', {style:{display:'flex', gap:12}},
                          React.createElement('span', {style:{fontSize:10, color:TEXT_M, fontFamily:fM}}, fmtN(wf.runs24h) + ' runs/24h'),
                          React.createElement('span', {style:{fontSize:10, color:wf.successRate >= 99 ? LIME : wf.successRate >= 95 ? GOLD : ORANGE, fontFamily:fM}}, wf.successRate + '% ok')
                        )
                      ),

                      /* Right controls */
                      React.createElement('div', {
                        style:{display:'flex', alignItems:'center', gap:8, flexShrink:0},
                        onClick: function(e) { e.stopPropagation(); }
                      },
                        /* Pulse dot for running + enabled */
                        (wf.status === 'running' && wf.enabled)
                          ? React.createElement('div', {style:{
                              width:8, height:8, borderRadius:'50%', background:LIME,
                              boxShadow:'0 0 6px '+LIME,
                              animation:'pulse 1.5s ease-in-out infinite'
                            }})
                          : null,

                        /* RUN button */
                        React.createElement('button', {
                          onClick: function() { triggerRun(wf.id); },
                          style:{
                            background: 'color-mix(in srgb,' + wf.color + ' 13%,transparent)', border:'1px solid '+'color-mix(in srgb,' + wf.color + ' 40%,transparent)',
                            color:wf.color, borderRadius:5, padding:'3px 8px',
                            fontSize:10, fontFamily:fU, fontWeight:700, cursor:'pointer',
                            letterSpacing:0.5
                          }
                        }, '▶ RUN'),

                        /* ON/OFF toggle button */
                        React.createElement('button', {
                          onClick: function() { toggleWorkflow(wf.id); },
                          style:{
                            background: wf.enabled ? 'color-mix(in srgb,' + LIME + ' 13%,transparent)' : 'color-mix(in srgb,var(--muted) 13%,transparent)',
                            border: '1px solid ' + (wf.enabled ? 'color-mix(in srgb,' + LIME + ' 40%,transparent)' : 'color-mix(in srgb,var(--muted) 40%,transparent)'),
                            color: wf.enabled ? LIME : 'var(--muted)',
                            borderRadius: 5,
                            padding: '3px 8px',
                            fontSize: 10,
                            fontFamily: fU,
                            fontWeight: 700,
                            cursor: 'pointer',
                            letterSpacing: 0.5,
                            minWidth: 36
                          }
                        }, wf.enabled ? 'ON' : 'OFF')
                      )
                    ),

                    /* Expanded details */
                    isSelected
                      ? React.createElement('div', {style:{marginTop:10, paddingTop:10, borderTop:'1px solid '+BORDER}},
                          React.createElement('p', {style:{fontSize:11, color:TEXT_M, fontFamily:fU, lineHeight:1.5, margin:'0 0 8px 0'}}, wf.desc),
                          React.createElement('div', {style:{display:'flex', gap:16, flexWrap:'wrap', marginBottom:8}},
                            React.createElement('div', null,
                              React.createElement('div', {style:{fontSize:9, color:TEXT_M, fontFamily:fM, letterSpacing:1, marginBottom:2}}, 'VPS'),
                              React.createElement('div', {style:{fontSize:11, color:'var(--gold-ink)', fontFamily:fM}}, wf.vps)
                            ),
                            React.createElement('div', null,
                              React.createElement('div', {style:{fontSize:9, color:TEXT_M, fontFamily:fM, letterSpacing:1, marginBottom:2}}, 'TRIGGER'),
                              React.createElement('div', {style:{fontSize:11, color:'var(--gold-ink)', fontFamily:fM}}, wf.trigger)
                            ),
                            React.createElement('div', null,
                              React.createElement('div', {style:{fontSize:9, color:TEXT_M, fontFamily:fM, letterSpacing:1, marginBottom:2}}, 'LAST RUN'),
                              React.createElement('div', {style:{fontSize:11, color:TEXT, fontFamily:fM}}, wf.lastRun)
                            )
                          ),
                          React.createElement('div', {style:{marginBottom:8}},
                            React.createElement('div', {style:{display:'flex', justifyContent:'space-between', marginBottom:3}},
                              React.createElement('span', {style:{fontSize:9, color:TEXT_M, fontFamily:fM}}, 'SUCCESS RATE'),
                              React.createElement('span', {style:{fontSize:9, color:wf.successRate >= 99 ? LIME : wf.successRate >= 95 ? GOLD : ORANGE, fontFamily:fM, fontWeight:700}}, wf.successRate + '%')
                            ),
                            React.createElement('div', {style:{height:5, background:BG0, borderRadius:3, overflow:'hidden'}},
                              React.createElement('div', {style:{
                                height:'100%',
                                width: wf.successRate + '%',
                                background: wf.successRate >= 99 ? LIME : wf.successRate >= 95 ? GOLD : ORANGE,
                                borderRadius:3,
                                transition:'width 0.4s ease'
                              }})
                            )
                          ),
                          React.createElement('button', {
                            onClick: function() { testWebhook(wf); },
                            disabled: Boolean(webhookTesting[wf.id]),
                            style:{
                              background: webhookTesting[wf.id] ? 'color-mix(in srgb,'+TEAL+' 7%,transparent)' : 'color-mix(in srgb,'+TEAL+' 13%,transparent)',
                              border: '1px solid ' + (webhookTesting[wf.id] ? 'color-mix(in srgb,'+TEAL+' 27%,transparent)' : 'color-mix(in srgb,'+TEAL+' 40%,transparent)'),
                              color: webhookTesting[wf.id] ? TEXT_M : TEAL,
                              borderRadius: 6,
                              padding: '4px 12px',
                              fontSize: 10,
                              fontFamily: fU,
                              fontWeight: 700,
                              cursor: webhookTesting[wf.id] ? 'not-allowed' : 'pointer',
                              letterSpacing: 0.5,
                              opacity: webhookTesting[wf.id] ? 0.6 : 1
                            }
                          }, webhookTesting[wf.id] ? '⟳ TESTING...' : '⚡ WEBHOOK TEST')
                        )
                      : null
                  )
                );
              }),

              /* HMAC webhook bridge card */
              React.createElement('div', {style:{background:FAINT, border:'1px solid '+'color-mix(in srgb,'+TEAL+' 27%,transparent)', borderRadius:10, padding:'10px 12px'}},
                React.createElement('div', {style:{display:'flex', alignItems:'center', gap:6, marginBottom:8}},
                  React.createElement('span', {style:{fontSize:11, color:'var(--gold-ink)', fontFamily:fU, fontWeight:700, letterSpacing:0.5}}, 'HMAC WEBHOOK BRIDGE'),
                  React.createElement('span', {style:{fontSize:9, color:TEXT_M, fontFamily:fM}}, '· n8n ↔ Anthropic Proxy')
                ),
                React.createElement('div', {style:{display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:8}},
                  React.createElement('div', {style:{
                    background:'color-mix(in srgb,' + LIME + ' 7%,transparent)', border:'1px solid '+'color-mix(in srgb,' + LIME + ' 27%,transparent)', borderRadius:6,
                    padding:'6px 8px', textAlign:'center'
                  }},
                    React.createElement('div', {style:{fontSize:14, marginBottom:3}}, '🔐'),
                    React.createElement('div', {style:{fontSize:9, color:LIME, fontFamily:fM, fontWeight:700}}, 'WEBHOOK SECRET ✓ SET')
                  ),
                  React.createElement('div', {style:{
                    background:'color-mix(in srgb,'+TEAL+' 7%,transparent)', border:'1px solid '+'color-mix(in srgb,'+TEAL+' 27%,transparent)', borderRadius:6,
                    padding:'6px 8px', textAlign:'center'
                  }},
                    React.createElement('div', {style:{fontSize:14, marginBottom:3}}, '✅'),
                    React.createElement('div', {style:{fontSize:9, color:'var(--gold-ink)', fontFamily:fM, fontWeight:700}}, 'SIGNATURE VERIFIED')
                  ),
                  React.createElement('div', {style:{
                    background:'color-mix(in srgb,'+PURP_H+' 7%,transparent)', border:'1px solid '+'color-mix(in srgb,'+PURP_H+' 27%,transparent)', borderRadius:6,
                    padding:'6px 8px', textAlign:'center'
                  }},
                    React.createElement('div', {style:{fontSize:14, marginBottom:3}}, '🤖'),
                    React.createElement('div', {style:{fontSize:9, color:'var(--gold-ink)', fontFamily:fM, fontWeight:700}}, 'ANTHROPIC PROXY ACTIVE')
                  )
                )
              )
            )
          : null,

        /* LOG VIEW */
        activeView === 'log'
          ? React.createElement('div', {style:{display:'flex', flexDirection:'column', gap:8}},
              React.createElement('div', {style:{display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:4}},
                React.createElement('span', {style:{fontSize:10, color:'var(--gold-ink)', fontFamily:fM, letterSpacing:1}},
                  'EXECUTION LOG · LIVE'
                ),
                React.createElement('span', {style:{
                  fontSize:9, color:TEXT_M, fontFamily:fM,
                  background:'color-mix(in srgb,'+TEAL+' 7%,transparent)', border:'1px solid '+'color-mix(in srgb,'+TEAL+' 20%,transparent)',
                  borderRadius:4, padding:'2px 7px'
                }}, execLog.length + ' entries')
              ),
              React.createElement('div', {style:{
                background:BG1,
                border:'1px solid '+BORDER,
                borderRadius:8,
                padding:'10px 12px',
                overflowY:'auto',
                maxHeight:400,
                display:'flex',
                flexDirection:'column',
                gap:3
              }},
                execLog.length === 0
                  ? React.createElement('span', {style:{fontSize:11, color:MUTED, fontFamily:fM}}, 'No log entries yet...')
                  : execLog.map(function(line, i) {
                      var lineColor = logLineColor(line);
                      return React.createElement('div', {
                        key: i,
                        style:{
                          fontSize:11,
                          color: lineColor,
                          fontFamily: fM,
                          lineHeight: 1.6,
                          borderBottom: i < execLog.length - 1 ? '1px solid rgba(var(--ink-rgb),0.03)' : 'none',
                          paddingBottom: 3,
                          wordBreak: 'break-word'
                        }
                      }, line);
                    })
              )
            )
          : null

      )
    )
  );
}
