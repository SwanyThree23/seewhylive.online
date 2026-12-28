import React, { useState, useEffect, useRef } from 'react';

var DEFAULT_RULES = [
  { id: 'viewer_join',        icon: '👋', label: 'Greet New Viewers',     desc: 'Auto-welcome every new viewer with a personalized message',  enabled: true  },
  { id: 'gift_received',      icon: '🎁', label: 'Hype Gifts',            desc: 'Post a hype message whenever a gift is received',             enabled: true  },
  { id: 'spam_detected',      icon: '🛡', label: 'Spam Guard',            desc: 'Automatically remove spam and bot-like chat messages',        enabled: true  },
  { id: 'viewers_drop_20pct', icon: '⚠️', label: 'Drop Alert',            desc: 'Warn when viewer count drops more than 20% in 2 minutes',    enabled: true  },
  { id: 'new_subscription',   icon: '🎉', label: 'Sub Shoutout',          desc: 'Shoutout new subscribers by name in chat',                   enabled: true  },
  { id: 'milestone_100',      icon: '🔥', label: '100 Viewer Milestone',  desc: 'Fire a celebration message when 100 concurrent viewers hit',  enabled: true  },
  { id: 'engagement_surge',   icon: '🚀', label: 'Engagement Surge',      desc: 'Announce when chat activity spikes above 30 msg/min',        enabled: false },
  { id: 'clip_marker',        icon: '📎', label: 'Auto Clip Marker',      desc: 'Drop a clip marker when chat says "clip that" or "!clip"',   enabled: false },
  { id: 'retention_coach',    icon: '💡', label: 'Retention Coach',       desc: 'Suggest talking points when viewers start leaving',          enabled: false },
  { id: 'revenue_milestone',  icon: '💰', label: 'Revenue Milestone',     desc: 'Celebrate when tips cross $10, $25, $50, $100 thresholds',   enabled: false },
];

var DEFAULT_TRIGGERS = [
  { id: 'trig_1', keyword: '!hype',     response: '🔥 Let\'s go! SeeWhy LIVE is in the building!' },
  { id: 'trig_2', keyword: '!score',    response: '🎲 Check the live scoreboard for current standings!' },
  { id: 'trig_3', keyword: '!discord',  response: '💬 Join the SeeWhy community — link in profile!' },
  { id: 'trig_4', keyword: '!tip',      response: '💰 Drop a tip to show love — creator keeps 90%!' },
  { id: 'trig_5', keyword: '!socials',  response: '📲 Follow the creator for updates and highlights!' },
  { id: 'trig_6', keyword: '!sub',      response: '⭐ Subscribe to unlock exclusive perks and emotes!' },
];

var TRIGGER_TEMPLATES = [
  { keyword: '!giveaway', response: '🎉 Giveaway in progress! Follow and drop a tip to enter!' },
  { keyword: '!merch',    response: '👕 Merch available — link in profile!' },
  { keyword: '!schedule', response: '📅 Stream schedule: check profile for next session dates!' },
  { keyword: '!goal',     response: '🎯 Stream goal: help us reach the milestone!' },
  { keyword: '!clip',     response: '📎 Clip marker set — check VODs for the highlight!' },
  { keyword: '!gg',       response: '👏 GG everyone! Great game, great vibes!' },
];


function getLogIcon(event) {
  if (event === 'viewer_join')       return '👋';
  if (event === 'gift_received')     return '🎁';
  if (event === 'spam_detected')     return '🛡';
  if (event === 'milestone_1000')    return '🔥';
  if (event === 'viewers_drop')      return '⚠️';
  if (event === 'new_subscription')  return '🎉';
  if (event === 'manual')            return '💬';
  if (event === 'trigger')           return '⚡';
  if (event === 'engagement_surge')  return '🚀';
  if (event === 'milestone_revenue') return '💰';
  if (event === 'retention_coach')   return '💡';
  if (event === 'command')           return '🤖';
  if (event === 'poll_created')      return '📊';
  if (event === 'clip_marker')       return '📎';
  return '🤖';
}

function formatTime(ts) {
  if (!ts) return '';
  var d = new Date(ts);
  return String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0') + ':' + String(d.getSeconds()).padStart(2,'0');
}

export default function SwanyBotTab({ socket, botLogs, roomId, addToast, isLive }) {
  var [rules,        setRules]        = useState(DEFAULT_RULES.map(function(r) { return Object.assign({}, r); }));
  var [triggers,     setTriggers]     = useState(DEFAULT_TRIGGERS.map(function(t) { return Object.assign({}, t); }));
  var [section,      setSection]      = useState('rules');
  var [manualMsg,    setManualMsg]    = useState('');
  var [sending,      setSending]      = useState(false);
  var [showAddTrig,  setShowAddTrig]  = useState(false);
  var [newKw,        setNewKw]        = useState('');
  var [newResp,      setNewResp]      = useState('');
  var [eventsPerMin, setEventsPerMin] = useState(0);
  var logEndRef = useRef(null);

  var [activePoll,     setActivePoll]     = useState(null);
  var [pollQuestion,   setPollQuestion]   = useState('');
  var [pollOptions,    setPollOptions]    = useState(['', '']);
  var [pollVotes,      setPollVotes]      = useState({});
  var [pollEnded,      setPollEnded]      = useState(false);
  var [pollDuration,   setPollDuration]   = useState(60);
  var [pollTimer,      setPollTimer]      = useState(60);
  var [pollRunning,    setPollRunning]    = useState(false);
  var pollTimerRef = useRef(null);
  var [pastPolls,      setPastPolls]      = useState([]);
  var [scheduledMsgs,  setScheduledMsgs]  = useState([]);
  var schedTimers = useRef({});
  var [schedMsg,       setSchedMsg]       = useState('');
  var [schedDelay,     setSchedDelay]     = useState(5);
  var [showSchedForm,  setShowSchedForm]  = useState(false);
  var [showTplPicker,  setShowTplPicker]  = useState(false);

  useEffect(function() {
    if (logEndRef.current) {
      logEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [botLogs]);

  // Real-time bot state sync from server broadcasts
  useEffect(function() {
    if (!socket) return;
    var onRuleChanged = function(data) {
      if (!data || !data.rule) return;
      setRules(function(prev) {
        return prev.map(function(r) { return r.id === data.rule ? Object.assign({}, r, { enabled: data.enabled }) : r; });
      });
    }
    var onTriggerAdded = function(data) {
      if (!data || !data.trigger) return;
      setTriggers(function(prev) {
        if (prev.some(function(t) { return t.id === data.trigger.id; })) return prev;
        return prev.concat([data.trigger]);
      });
    }
    var onTriggerRemoved = function(data) {
      if (!data || !data.triggerId) return;
      setTriggers(function(prev) { return prev.filter(function(t) { return t.id !== data.triggerId; }); });
    }
    var onPollUpdate = function(data) {
      if (!data || !Array.isArray(data.options)) return;
      // Old-system options are objects {text, votes}; new-system are strings (handled by PollOverlay)
      if (typeof data.options[0] !== 'object') return;
      var counts = {};
      data.options.forEach(function(o, i) { counts[i] = o.votes || 0; });
      setPollVotes(counts);
      if (data.active === false) { setPollRunning(false); setPollEnded(true); }
    }
    socket.on('bot-rule-changed',    onRuleChanged);
    socket.on('bot-trigger-added',   onTriggerAdded);
    socket.on('bot-trigger-removed', onTriggerRemoved);
    socket.on('poll-update',         onPollUpdate);
    return function() {
      socket.off('bot-rule-changed',    onRuleChanged);
      socket.off('bot-trigger-added',   onTriggerAdded);
      socket.off('bot-trigger-removed', onTriggerRemoved);
      socket.off('poll-update',         onPollUpdate);
    };
  }, [socket]);

  useEffect(function() {
    if (!isLive) return;
    var cutoff = Date.now() - 60000;
    setEventsPerMin(botLogs.filter(function(e) { return e.ts > cutoff; }).length);
  }, [botLogs, isLive]);

  useEffect(function() {
    if (!pollRunning) { if (pollTimerRef.current) clearInterval(pollTimerRef.current); return; }
    pollTimerRef.current = setInterval(function() {
      setPollTimer(function(n) { return n <= 1 ? 0 : n - 1; });
    }, 1000);
    return function() { clearInterval(pollTimerRef.current); };
  }, [pollRunning]);

  useEffect(function() {
    if (pollRunning && pollTimer === 0) {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      setPollRunning(false);
      setPollEnded(true);
    }
  }, [pollTimer, pollRunning]);


  var toggleRule = function(id) {
    var target = null;
    for (var ri = 0; ri < rules.length; ri++) {
      if (rules[ri].id === id) { target = rules[ri]; break; }
    }
    if (!target) return;
    var nextEnabled = !target.enabled;
    setRules(function(prev) {
      return prev.map(function(r) {
        if (r.id !== id) return r;
        return Object.assign({}, r, { enabled: nextEnabled });
      });
    });
    if (socket) socket.emit('bot-rule-toggle', { roomId: roomId, rule: id, enabled: nextEnabled });
  }

  var sendManual = function() {
    if (!manualMsg.trim() || sending) return;
    setSending(true);
    if (socket) socket.emit('bot-manual-message', { roomId: roomId, message: manualMsg.trim() });
    if (addToast) addToast('Bot message sent', 'success');
    setManualMsg('');
    setTimeout(function() { setSending(false); }, 600);
  }

  var addTrigger = function() {
    if (!newKw.trim() || !newResp.trim()) {
      if (addToast) addToast('Keyword and response are required', 'error');
      return;
    }
    var kw = newKw.trim().toLowerCase();
    if (kw.charAt(0) !== '!') kw = '!' + kw;
    var t = { id: 'trig_' + Date.now(), keyword: kw, response: newResp.trim() };
    setTriggers(function(prev) { return prev.concat([t]); });
    if (socket) socket.emit('bot-add-trigger', { roomId: roomId, trigger: t });
    setNewKw('');
    setNewResp('');
    setShowAddTrig(false);
    if (addToast) addToast('Trigger added: ' + kw, 'success');
  }

  var removeTrigger = function(id) {
    setTriggers(function(prev) { return prev.filter(function(t) { return t.id !== id; }); });
    if (socket) socket.emit('bot-remove-trigger', { roomId: roomId, triggerId: id });
  }

  var launchPoll = function() {
    var validOptions = pollOptions.filter(function(o) { return o.trim().length > 0; });
    if (!pollQuestion.trim() || validOptions.length < 2) {
      if (addToast) addToast('Need a question and at least 2 options', 'error');
      return;
    }
    var poll = { question: pollQuestion.trim(), options: validOptions };
    setActivePoll(poll);
    setPollVotes({});
    setPollEnded(false);
    setPollTimer(pollDuration);
    setPollRunning(true);
    if (socket && roomId) {
      socket.emit('poll-start', { roomId: roomId, question: poll.question, options: poll.options, durationSec: pollDuration });
    }
    if (addToast) addToast('📊 Poll started! (' + pollDuration + 's)', 'success');
  }

  var scheduleMessage = function() {
    if (!schedMsg.trim()) return;
    var id = 'sched_' + Date.now();
    var fireAt = Date.now() + schedDelay * 60 * 1000;
    var msg = schedMsg.trim();
    setScheduledMsgs(function(prev) { return prev.concat([{ id: id, msg: msg, fireAt: fireAt, fired: false }]); });
    schedTimers.current[id] = setTimeout(function() {
      delete schedTimers.current[id];
      if (socket) socket.emit('bot-manual-message', { roomId: roomId, message: msg });
      setScheduledMsgs(function(prev) { return prev.map(function(s) { return s.id === id ? Object.assign({}, s, { fired: true }) : s; }); });
      if (addToast) addToast('⏰ Scheduled bot message sent!', 'success');
    }, schedDelay * 60 * 1000);
    setSchedMsg('');
    setShowSchedForm(false);
    if (addToast) addToast('⏰ Scheduled in ' + schedDelay + ' min. Keep SeeWhy LIVE open until then.', 'success');
  }

  var cancelScheduled = function(id) {
    // Stop the timer too: before, a cancelled message was still sent.
    if (schedTimers.current[id]) { clearTimeout(schedTimers.current[id]); delete schedTimers.current[id]; }
    setScheduledMsgs(function(prev) { return prev.filter(function(s) { return s.id !== id; }); });
  }

  var endPoll = function() {
    var pollId = 'poll_' + Date.now();
    setPollRunning(false);
    setPollEnded(true);
    if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    if (activePoll) {
      setPastPolls(function(prev) {
        return [Object.assign({}, activePoll, { votes: Object.assign({}, pollVotes), ended: true, id: pollId })].concat(prev.slice(0, 4));
      });
      if (socket && roomId) {
        socket.emit('poll-end', { roomId: roomId, votes: Object.assign({}, pollVotes) });
      }
    }
  }

  var addOption = function() {
    if (pollOptions.length >= 4) { if (addToast) addToast('Maximum 4 options', 'info'); return; }
    setPollOptions(function(prev) { return prev.concat(['']); });
  }

  var removeOption = function(idx) {
    if (pollOptions.length <= 2) return;
    setPollOptions(function(prev) { return prev.filter(function(_, i) { return i !== idx; }); });
  }

  var updateOption = function(idx, val) {
    setPollOptions(function(prev) { return prev.map(function(o, i) { return i === idx ? val : o; }); });
  }

  var BUILT_IN_COMMANDS = [
    { cmd: '!hype',      desc: 'Triggers AURA to fire a live hype message into chat',              icon: '🔥' },
    { cmd: '!info',      desc: 'SWANYBOT posts stream title, category and on-air duration',        icon: '📡' },
    { cmd: '!score',     desc: 'SWANYBOT announces current live viewer count',                     icon: '👁' },
    { cmd: '!commands',  desc: 'Lists all available chat commands in chat',                        icon: '🤖' },
    { cmd: '!clip',      desc: 'Drops a timestamp clip marker and notifies the host',              icon: '📎' },
    { cmd: '!tip',       desc: 'Bot explains how tipping works and shows current tip total',       icon: '💰' },
    { cmd: '!sub',       desc: 'Bot posts subscription CTA with benefits and pricing',             icon: '⭐' },
    { cmd: '!socials',   desc: 'Bot posts creator\'s social handles (set in Profile)',             icon: '📲' },
    { cmd: '!donate',    desc: 'Bot posts the tip/donation link for this stream',                  icon: '🎁' },
    { cmd: '!shoutout',  desc: '!shoutout @user — gives a shoutout to a specific viewer',         icon: '📢' },
  ];

  var activeCount = rules.filter(function(r) { return r.enabled; }).length;
  var SECTIONS = [['rules', '⚙ RULES'], ['triggers', '⚡ TRIGGERS'], ['polls', '📊 POLLS'], ['cmds', '💬 CMDS'], ['sched', '⏰ SCHED'], ['log', '📜 LOG']];
  var displayLogs = botLogs;

  return (
    <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px', maxWidth: 430 }}>

      {/* Header */}
      <div style={{ background: 'rgba(var(--gold-rgb),.06)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 10, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ width: 38, height: 38, borderRadius: 8, background: 'rgba(var(--gold-rgb),.12)', border: '1px solid rgba(var(--gold-rgb),.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, flexShrink: 0 }}>🤖</div>
        <div style={{ flex: 1 }}>
          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 14, color: 'var(--gold-ink)', letterSpacing: 1.5 }}>SWANYBOT ENGINE</div>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)' }}>Real-time event automation · SeeWhy LIVE v33</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, color: 'var(--gold-ink)', lineHeight: 1 }}>{activeCount}</div>
          <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1 }}>ACTIVE</div>
        </div>
        {isLive && (
          <div style={{ textAlign: 'right', marginLeft: 'auto' }}>
            <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 14, color: 'var(--gold-ink)', lineHeight: 1 }}>{eventsPerMin}</div>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1 }}>EVT/MIN</div>
          </div>
        )}
      </div>

      {/* Section tabs */}
      <div style={{ display: 'flex', gap: 4, background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 8, padding: 3 }}>
        {SECTIONS.map(function(s) {
          var active = section === s[0];
          return (
            <button key={s[0]} onClick={function() { setSection(s[0]); }}
              style={{ flex: 1, padding: '7px 0', background: active ? 'rgba(var(--gold-rgb),.12)' : 'transparent', border: 'none', borderRadius: 6, color: active ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer', letterSpacing: 1 }}>
              {s[1]}
            </button>
          );
        })}
      </div>

      {/* ── RULES ── */}
      {section === 'rules' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)', letterSpacing: 1 }}>
            {activeCount}/{rules.length} rules active · hover for description
          </div>
          {rules.map(function(r) {
            return (
              <div key={r.id} title={r.desc} style={{ background: r.enabled ? 'rgba(var(--gold-rgb),.04)' : 'rgba(var(--surf-rgb),.5)', border: '1px solid ' + (r.enabled ? 'rgba(var(--gold-rgb),.2)' : 'var(--dim)'), borderRadius: 10, padding: '10px 12px', display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                <div style={{ width: 32, height: 32, borderRadius: 7, background: r.enabled ? 'rgba(var(--gold-rgb),.1)' : 'rgba(var(--surf-rgb),.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, flexShrink: 0 }}>
                  {r.icon}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: r.enabled ? 'var(--text)' : 'var(--muted)' }}>{r.label}</div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: r.enabled ? 'var(--gold)' : 'var(--dim)', letterSpacing: 1 }}>{r.enabled ? 'ACTIVE' : 'DISABLED'}</div>
                  {r.desc && <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 10, color: '#5A4A32', marginTop: 2, lineHeight: 1.3 }}>{r.desc}</div>}
                </div>
                <div
                  onClick={function() { toggleRule(r.id); }}
                  style={{ width: 36, height: 20, borderRadius: 999, background: r.enabled ? 'rgba(var(--gold-rgb),.7)' : 'var(--dim)', position: 'relative', cursor: 'pointer', transition: 'background .2s', flexShrink: 0, marginTop: 2 }}>
                  <div style={{ position: 'absolute', top: 3, left: r.enabled ? 18 : 3, width: 14, height: 14, borderRadius: '50%', background: r.enabled ? 'var(--bg)' : 'var(--muted)', transition: 'left .18s' }} />
                </div>
              </div>
            );
          })}

          {/* Manual message sender */}
          <div style={{ background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px', marginTop: 4 }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 7, letterSpacing: 1.2 }}>MANUAL BOT MESSAGE</div>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                value={manualMsg}
                onChange={function(e) { setManualMsg(e.target.value); }}
                onKeyDown={function(e) { if (e.key === 'Enter') sendManual(); }}
                placeholder="Broadcast a bot message to chat..."
                style={{ flex: 1, background: 'var(--bg)', border: '1px solid var(--dim)', borderRadius: 7, padding: '7px 10px', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 12 }}
              />
              <button
                onClick={sendManual}
                disabled={sending || !manualMsg.trim()}
                style={{ background: 'rgba(var(--gold-rgb),.15)', border: '1px solid rgba(var(--gold-rgb),.35)', borderRadius: 7, padding: '7px 14px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: sending || !manualMsg.trim() ? 'not-allowed' : 'pointer', opacity: sending || !manualMsg.trim() ? 0.5 : 1, letterSpacing: 1 }}>
                SEND
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── TRIGGERS ── */}
      {section === 'triggers' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)', letterSpacing: 1 }}>
            Chat keyword → auto-response pairs. Prefix with ! (e.g. !hype)
          </div>

          {triggers.map(function(t) {
            return (
              <div key={t.id} style={{ background: 'rgba(var(--surf-rgb),.7)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5 }}>
                  <div style={{ background: 'rgba(200,255,0,.08)', border: '1px solid rgba(200,255,0,.2)', borderRadius: 4, padding: '2px 8px', fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--gold)', flexShrink: 0 }}>{t.keyword}</div>
                  <div style={{ flex: 1 }} />
                  <button
                    onClick={function() { removeTrigger(t.id); }}
                    style={{ background: 'rgba(255,26,60,.08)', border: '1px solid rgba(255,26,60,.2)', borderRadius: 5, padding: '3px 8px', color: '#FF6B81', fontFamily: "'DM Mono',monospace", fontSize: 8, cursor: 'pointer' }}>
                    ✕ REMOVE
                  </button>
                </div>
                <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 11, color: 'var(--muted)', lineHeight: 1.35, wordBreak: 'break-word' }}>{t.response}</div>
              </div>
            );
          })}

          {triggers.length === 0 && (
            <div style={{ textAlign: 'center', padding: 20, fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--dim)' }}>No triggers yet — add one below</div>
          )}

          <div style={{ display: 'flex', gap: 5 }}>
            <button
              onClick={function() { setShowAddTrig(function(v) { return !v; }); setShowTplPicker(false); }}
              style={{ flex: 2, padding: '9px', background: showAddTrig ? 'rgba(200,255,0,.1)' : 'rgba(var(--surf-rgb),.7)', border: '1px dashed ' + (showAddTrig ? 'rgba(200,255,0,.4)' : 'rgba(200,255,0,.2)'), borderRadius: 8, color: showAddTrig ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer', letterSpacing: 1 }}>
              {showAddTrig ? '✕ CANCEL' : '+ ADD TRIGGER'}
            </button>
            <button
              onClick={function() { setShowTplPicker(function(v) { return !v; }); setShowAddTrig(false); }}
              style={{ flex: 1, padding: '9px', background: showTplPicker ? 'rgba(var(--gold-rgb),.12)' : 'rgba(var(--surf-rgb),.7)', border: '1px dashed rgba(var(--gold-rgb),.3)', borderRadius: 8, color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer', letterSpacing: 1 }}>
              📋 TEMPLATES
            </button>
          </div>

          {showTplPicker && (
            <div style={{ background: 'rgba(var(--gold-rgb),.04)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 10, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 2 }}>TRIGGER TEMPLATES — click to add</div>
              {TRIGGER_TEMPLATES.map(function(tpl) {
                var alreadyAdded = triggers.some(function(t) { return t.keyword === tpl.keyword; });
                return (
                  <div key={tpl.keyword} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ background: 'rgba(200,255,0,.08)', border: '1px solid rgba(200,255,0,.2)', borderRadius: 4, padding: '2px 8px', fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--gold)', flexShrink: 0 }}>{tpl.keyword}</div>
                    <div style={{ flex: 1, fontFamily: "'Barlow Condensed',sans-serif", fontSize: 10, color: 'var(--muted)', lineHeight: 1.3 }}>{tpl.response}</div>
                    <button
                      onClick={function() {
                        if (alreadyAdded) return;
                        var t = { id: 'trig_' + Date.now(), keyword: tpl.keyword, response: tpl.response };
                        setTriggers(function(prev) { return prev.concat([t]); });
                        if (socket) socket.emit('bot-add-trigger', { roomId: roomId, trigger: t });
                        if (addToast) addToast('Added: ' + tpl.keyword, 'success');
                      }}
                      disabled={alreadyAdded}
                      style={{ background: alreadyAdded ? 'rgba(var(--surf-rgb),.8)' : 'rgba(var(--gold-rgb),.12)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 5, padding: '3px 9px', color: alreadyAdded ? 'var(--dim)' : 'var(--gold)', fontFamily: "'DM Mono',monospace", fontSize: 8, cursor: alreadyAdded ? 'not-allowed' : 'pointer' }}>
                      {alreadyAdded ? '✓' : '+ ADD'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {showAddTrig && (
            <div style={{ background: 'rgba(200,255,0,.04)', border: '1px solid rgba(200,255,0,.15)', borderRadius: 10, padding: '12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 11, color: 'var(--gold-ink)', letterSpacing: 1.2, marginBottom: 2 }}>NEW KEYWORD TRIGGER</div>
              <div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)', marginBottom: 3 }}>KEYWORD (starts with !)</div>
                <input
                  value={newKw}
                  onChange={function(e) { setNewKw(e.target.value); }}
                  onKeyDown={function(e) { if (e.key === 'Enter') document.getElementById('sw-new-resp').focus(); }}
                  placeholder="!command"
                  style={{ width: '100%', background: 'var(--bg)', border: '1px solid var(--dim)', borderRadius: 6, padding: '7px 10px', color: 'var(--text)', fontFamily: "'DM Mono',monospace", fontSize: 10 }}
                />
              </div>
              <div>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 3 }}>RESPONSE</div>
                <textarea
                  id="sw-new-resp"
                  value={newResp}
                  onChange={function(e) { setNewResp(e.target.value); }}
                  placeholder="Bot response text..."
                  rows={2}
                  style={{ width: '100%', background: 'var(--bg)', border: '1px solid var(--dim)', borderRadius: 6, padding: '7px 10px', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 12, resize: 'vertical' }}
                />
              </div>
              <button
                onClick={addTrigger}
                style={{ padding: '8px', background: 'rgba(200,255,0,.12)', border: '1px solid rgba(200,255,0,.3)', borderRadius: 7, color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer', letterSpacing: 1 }}>
                ✓ SAVE TRIGGER
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── POLLS ── */}
      {section === 'polls' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>

          {/* Active poll display */}
          {activePoll && !pollEnded && (
            <div style={{ background: 'rgba(var(--gold-rgb),.06)', border: '2px solid rgba(var(--gold-rgb),.35)', borderRadius: 12, padding: '12px 14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ width: 7, height: 7, borderRadius: '50%', background: '#FF1A3C', boxShadow: '0 0 6px #FF1A3C' }} />
                  <span style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--gold-ink)', letterSpacing: 1.2 }}>LIVE POLL</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, color: pollTimer <= 10 ? '#FF1A3C' : 'var(--gold)', lineHeight: 1 }}>{pollTimer}s</span>
                  <button onClick={endPoll} style={{ background: 'rgba(255,26,60,.1)', border: '1px solid rgba(255,26,60,.3)', borderRadius: 5, padding: '3px 9px', color: '#FF6B81', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, cursor: 'pointer' }}>END</button>
                </div>
              </div>
              <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 15, color: 'var(--text)', marginBottom: 10, lineHeight: 1.3 }}>{activePoll.question}</div>
              {(function() {
                var total = Object.values(pollVotes).reduce(function(s, v) { return s + v; }, 0);
                return activePoll.options.map(function(opt, i) {
                  var votes = pollVotes[i] || 0;
                  var pct = total > 0 ? Math.floor((votes / total) * 100) : 0;
                  return (
                    <div key={i} style={{ marginBottom: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                        <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 12, color: 'var(--text)' }}>{opt}</span>
                        <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--gold-ink)' }}>{pct}% · {votes}</span>
                      </div>
                      <div style={{ height: 8, borderRadius: 4, background: 'var(--surf)', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: pct + '%', background: 'linear-gradient(90deg,#800020,var(--gold))', borderRadius: 4, transition: 'width .4s ease' }} />
                      </div>
                    </div>
                  );
                });
              })()}
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', marginTop: 6 }}>
                {Object.values(pollVotes).reduce(function(s, v) { return s + v; }, 0)} total votes
              </div>
            </div>
          )}

          {/* Poll results after ended */}
          {activePoll && pollEnded && (
            <div style={{ background: 'rgba(var(--gold-rgb),.05)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 12, padding: '12px 14px' }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--gold-ink)', letterSpacing: 1.2, marginBottom: 8 }}>POLL RESULTS</div>
              <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 14, color: 'var(--text)', marginBottom: 10 }}>{activePoll.question}</div>
              {(function() {
                var total = Object.values(pollVotes).reduce(function(s, v) { return s + v; }, 0);
                var maxVotes = Math.max.apply(null, Object.values(pollVotes).concat([0]));
                return activePoll.options.map(function(opt, i) {
                  var votes = pollVotes[i] || 0;
                  var pct = total > 0 ? Math.floor((votes / total) * 100) : 0;
                  var isWinner = votes === maxVotes && votes > 0;
                  return (
                    <div key={i} style={{ marginBottom: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3, alignItems: 'center' }}>
                        <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 12, color: isWinner ? 'var(--gold)' : 'var(--muted)', fontWeight: isWinner ? 700 : 400 }}>{isWinner ? '🏆 ' : ''}{opt}</span>
                        <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: isWinner ? 'var(--gold)' : 'var(--muted)' }}>{pct}%</span>
                      </div>
                      <div style={{ height: 7, borderRadius: 4, background: 'var(--surf)', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: pct + '%', background: isWinner ? 'linear-gradient(90deg,var(--gold),var(--gold))' : 'rgba(var(--gold-rgb),.35)', borderRadius: 4 }} />
                      </div>
                    </div>
                  );
                });
              })()}
              <button onClick={function() { setActivePoll(null); setPollEnded(false); setPollQuestion(''); setPollOptions(['', '']); }}
                style={{ marginTop: 8, background: 'rgba(var(--gold-rgb),.1)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 6, padding: '5px 12px', color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer' }}>
                + NEW POLL
              </button>
            </div>
          )}

          {/* Poll creator */}
          {!activePoll && (
            <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 12, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2 }}>CREATE POLL</div>
              <input
                value={pollQuestion}
                onChange={function(e) { setPollQuestion(e.target.value); }}
                placeholder="Poll question..."
                style={{ background: 'var(--bg)', border: '1px solid var(--dim)', borderRadius: 7, padding: '8px 10px', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 13 }}
              />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {pollOptions.map(function(opt, i) {
                  return (
                    <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <div style={{ width: 20, height: 20, borderRadius: 4, background: 'rgba(var(--gold-rgb),.1)', border: '1px solid rgba(var(--gold-rgb),.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--gold)', flexShrink: 0 }}>{i + 1}</div>
                      <input
                        value={opt}
                        onChange={function(e) { updateOption(i, e.target.value); }}
                        placeholder={'Option ' + (i + 1) + '...'}
                        style={{ flex: 1, background: 'var(--bg)', border: '1px solid var(--dim)', borderRadius: 6, padding: '7px 10px', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 12 }}
                      />
                      {pollOptions.length > 2 && (
                        <button onClick={function() { removeOption(i); }} style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 14, cursor: 'pointer', padding: '0 4px' }}>✕</button>
                      )}
                    </div>
                  );
                })}
              </div>
              {/* Duration selector */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1, flexShrink: 0 }}>DURATION</div>
                <div style={{ display: 'flex', gap: 4 }}>
                  {[30, 60, 90, 120, 300].map(function(dur) {
                    return (
                      <button key={dur} onClick={function() { setPollDuration(dur); }}
                        style={{ padding: '3px 7px', background: pollDuration === dur ? 'rgba(var(--gold-rgb),.2)' : 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (pollDuration === dur ? 'rgba(var(--gold-rgb),.5)' : 'var(--dim)'), borderRadius: 5, color: pollDuration === dur ? 'var(--gold)' : 'var(--muted)', fontFamily: "'DM Mono',monospace", fontSize: 8, cursor: 'pointer' }}>
                        {dur < 60 ? dur + 's' : (dur / 60) + 'm'}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={addOption} disabled={pollOptions.length >= 4}
                  style={{ flex: 1, padding: '7px', background: 'rgba(var(--surf-rgb),.8)', border: '1px dashed var(--dim)', borderRadius: 7, color: 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: pollOptions.length >= 4 ? 'not-allowed' : 'pointer', opacity: pollOptions.length >= 4 ? 0.4 : 1 }}>
                  + OPTION
                </button>
                <button onClick={launchPoll}
                  style={{ flex: 2, padding: '7px', background: 'linear-gradient(135deg,#800020,#C01838)', border: 'none', borderRadius: 7, color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, cursor: 'pointer', letterSpacing: 1 }}>
                  📊 LAUNCH ({pollDuration < 60 ? pollDuration + 's' : (pollDuration / 60) + 'm'})
                </button>
              </div>
            </div>
          )}

          {/* Past polls */}
          {pastPolls.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2 }}>PAST POLLS</div>
              {pastPolls.slice(0, 3).map(function(p, pi) {
                var total = Object.values(p.votes).reduce(function(s, v) { return s + v; }, 0);
                var maxVotes = Math.max.apply(null, Object.values(p.votes).concat([0]));
                return (
                  <div key={p.id || ('poll_' + pi)} style={{ background: 'rgba(var(--surf-rgb),.6)', border: '1px solid var(--dim)', borderRadius: 9, padding: '9px 12px' }}>
                    <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>{p.question}</div>
                    {p.options.map(function(opt, oi) {
                      var v = p.votes[oi] || 0;
                      var pct = total > 0 ? Math.floor((v / total) * 100) : 0;
                      var isW = v === maxVotes && v > 0;
                      return (
                        <div key={oi} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
                          <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 10, color: isW ? 'var(--gold)' : 'var(--muted)', minWidth: 80, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{isW ? '🏆 ' : ''}{opt}</span>
                          <div style={{ flex: 1, height: 4, borderRadius: 2, background: 'var(--surf)', overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: pct + '%', background: isW ? 'var(--gold)' : 'var(--dim)', borderRadius: 2 }} />
                          </div>
                          <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)', minWidth: 26, textAlign: 'right' }}>{pct}%</span>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── COMMANDS ── */}
      {section === 'cmds' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)', letterSpacing: 1.2 }}>
            BUILT-IN CHAT COMMANDS — type these in chat
          </div>

          {BUILT_IN_COMMANDS.map(function(c) {
            return (
              <div key={c.cmd} style={{ background: 'rgba(var(--surf-rgb),.7)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px', display: 'flex', gap: 10, alignItems: 'center' }}>
                <div style={{ width: 32, height: 32, borderRadius: 7, background: 'rgba(200,255,0,.06)', border: '1px solid rgba(200,255,0,.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, flexShrink: 0 }}>{c.icon}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ background: 'rgba(200,255,0,.08)', border: '1px solid rgba(200,255,0,.2)', borderRadius: 4, padding: '2px 8px', fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--gold)', display: 'inline-block', marginBottom: 4 }}>{c.cmd}</div>
                  <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 11, color: 'var(--muted)', lineHeight: 1.35 }}>{c.desc}</div>
                </div>
              </div>
            );
          })}

          <div style={{ background: 'rgba(128,0,32,.06)', border: '1px solid rgba(128,0,32,.2)', borderRadius: 10, padding: '10px 12px', marginTop: 4 }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 5 }}>CUSTOM TRIGGERS</div>
            <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 11, color: 'var(--muted)', lineHeight: 1.5 }}>
              Add your own keyword → response pairs in the <span style={{ color: 'var(--gold-ink)' }}>⚡ TRIGGERS</span> tab. Custom triggers are managed in SwanyBot and fire alongside these built-ins.
            </div>
          </div>
        </div>
      )}

      {/* ── SCHEDULED ── */}
      {section === 'sched' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)', letterSpacing: 1.2 }}>
            SCHEDULED BOT MESSAGES — fire a message after a delay
          </div>

          {/* Existing scheduled messages */}
          {scheduledMsgs.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {scheduledMsgs.map(function(s) {
                var minsLeft = Math.max(0, Math.ceil((s.fireAt - Date.now()) / 60000));
                return (
                  <div key={s.id} style={{ background: s.fired ? 'rgba(var(--surf-rgb),.4)' : 'rgba(var(--gold-rgb),.04)', border: '1px solid ' + (s.fired ? 'var(--dim)' : 'rgba(var(--gold-rgb),.2)'), borderRadius: 9, padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 14, flexShrink: 0 }}>{s.fired ? '✅' : '⏰'}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 11, color: s.fired ? 'var(--muted)' : 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.msg}</div>
                      <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: s.fired ? 'var(--dim)' : 'var(--gold)', letterSpacing: 1 }}>{s.fired ? 'FIRED' : minsLeft + ' min remaining'}</div>
                    </div>
                    {!s.fired && (
                      <button onClick={function() { cancelScheduled(s.id); }} style={{ background: 'rgba(255,26,60,.08)', border: '1px solid rgba(255,26,60,.2)', borderRadius: 5, padding: '3px 7px', color: '#FF6B81', fontFamily: "'DM Mono',monospace", fontSize: 8, cursor: 'pointer' }}>✕</button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {scheduledMsgs.length === 0 && !showSchedForm && (
            <div style={{ textAlign: 'center', padding: 20, fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--dim)' }}>No scheduled messages — add one below</div>
          )}

          <button onClick={function() { setShowSchedForm(function(v) { return !v; }); }}
            style={{ padding: '9px', background: showSchedForm ? 'rgba(200,255,0,.1)' : 'rgba(var(--surf-rgb),.7)', border: '1px dashed rgba(200,255,0,.2)', borderRadius: 8, color: showSchedForm ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer', letterSpacing: 1 }}>
            {showSchedForm ? '✕ CANCEL' : '+ SCHEDULE MESSAGE'}
          </button>

          {showSchedForm && (
            <div style={{ background: 'rgba(var(--gold-rgb),.04)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 10, padding: '12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 11, color: 'var(--gold-ink)', letterSpacing: 1.2 }}>NEW SCHEDULED MESSAGE</div>
              <textarea
                value={schedMsg}
                onChange={function(e) { setSchedMsg(e.target.value); }}
                placeholder="Message to send later..."
                rows={2}
                style={{ width: '100%', background: 'var(--bg)', border: '1px solid var(--dim)', borderRadius: 6, padding: '7px 10px', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 12, resize: 'vertical', boxSizing: 'border-box' }}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', flexShrink: 0 }}>DELAY</div>
                <div style={{ display: 'flex', gap: 4 }}>
                  {[1, 2, 5, 10, 15, 30].map(function(m) {
                    return (
                      <button key={m} onClick={function() { setSchedDelay(m); }}
                        style={{ padding: '3px 7px', background: schedDelay === m ? 'rgba(var(--gold-rgb),.2)' : 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (schedDelay === m ? 'rgba(var(--gold-rgb),.5)' : 'var(--dim)'), borderRadius: 5, color: schedDelay === m ? 'var(--gold)' : 'var(--muted)', fontFamily: "'DM Mono',monospace", fontSize: 8, cursor: 'pointer' }}>
                        {m}m
                      </button>
                    );
                  })}
                </div>
              </div>
              <button onClick={scheduleMessage} disabled={!schedMsg.trim()}
                style={{ padding: '8px', background: schedMsg.trim() ? 'rgba(var(--gold-rgb),.15)' : 'rgba(var(--surf-rgb),.8)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 7, color: schedMsg.trim() ? 'var(--gold)' : 'var(--dim)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: schedMsg.trim() ? 'pointer' : 'not-allowed', letterSpacing: 1 }}>
                ⏰ SCHEDULE IN {schedDelay}m
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── LOG ── */}
      {section === 'log' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2 }}>EVENT LOG</div>
            {isLive && botLogs.length === 0 && (
              <div style={{ background: 'rgba(200,255,0,.08)', border: '1px solid rgba(200,255,0,.2)', borderRadius: 999, padding: '2px 8px', fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--gold)', letterSpacing: 1 }}>● SIM</div>
            )}
          </div>
          <div style={{ background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '8px', height: 300, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 3 }}>
            {botLogs.length === 0 && (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--dim)' }}>
                Waiting for events...
              </div>
            )}
            {displayLogs.map(function(log, li) {
              return (
                <div key={log.id || (log.ts + ':' + li)} style={{ display: 'flex', gap: 6, alignItems: 'flex-start', padding: '5px 7px', background: 'rgba(var(--surf-rgb),.5)', borderRadius: 6, borderLeft: '2px solid rgba(var(--gold-rgb),.25)' }}>
                  <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--dim)', flexShrink: 0, marginTop: 2 }}>{formatTime(log.ts)}</span>
                  <span style={{ fontSize: 13, flexShrink: 0, lineHeight: 1.1 }}>{getLogIcon(log.event)}</span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--gold-ink)', textTransform: 'uppercase', letterSpacing: 1 }}>{log.event || 'event'}</div>
                    <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 11, color: 'var(--muted)', wordBreak: 'break-word' }}>{log.message || ''}</div>
                  </div>
                </div>
              );
            })}
            <div ref={logEndRef} />
          </div>

          {/* Aura AI stat strip */}
          <div style={{ background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 8 }}>SWANYBOT AI STATUS</div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {[
                ['MODEL',    'sonnet-4'],
                ['RATE',     '1/8s'],
                ['RULES',    activeCount + '/' + rules.length],
                ['TRIGGERS', String(triggers.length)],
                ['AI MSGS',  String(botLogs.filter(function(l) { return l.event === 'viewer_join' || l.event === 'gift_received' || l.event === 'new_subscription'; }).length)],
                ['EVENTS',   String(botLogs.length)],
              ].map(function(item) {
                return (
                  <div key={item[0]} style={{ flex: '1 1 60px', background: 'rgba(var(--surf-rgb),.7)', border: '1px solid var(--dim)', borderRadius: 7, padding: '5px 6px', textAlign: 'center' }}>
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6, color: 'var(--muted)', letterSpacing: 1, marginBottom: 1 }}>{item[0]}</div>
                    <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, color: 'var(--gold-ink)' }}>{item[1]}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
