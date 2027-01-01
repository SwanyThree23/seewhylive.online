import React, { useEffect, useState } from 'react';

// Where your lent channels and AI keys were used (server: /api/loan-activity).
// Which show, when, what for and whether it worked. Only you see it; no key,
// prompt or reply is ever kept. Open loans can be taken back from here.

var PLATFORM = { youtube: 'YouTube', twitch: 'Twitch', kick: 'Kick', facebook: 'Facebook', tiktok: 'TikTok', x: 'X', custom: 'Custom RTMP',
  openrouter: 'OpenRouter key', openai: 'OpenAI key', elevenlabs: 'ElevenLabs key', heygen: 'HeyGen key' };
var WORDS = {
  offered: 'Offered to', lent: 'Lent to', approved: 'Approved in', declined: 'Declined in', 'removed by host': 'Removed by the host of',
  sending: 'Started sending', 'taken back': 'You took it back from', 'key deleted': 'Key deleted: loan ended in', failed: 'Stopped working in',
  'show ended': 'Show ended:', used: 'Used', 'rules changed': 'You changed the limits in', 'use limit reached': 'Reached its use limit in'
};

function auth() {
  var t = '';
  try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  return t ? { Authorization: 'Bearer ' + t } : {};
}
function ago(ms) {
  var s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (s < 86400) return Math.floor(s / 3600) + ' h ago';
  return new Date(ms).toLocaleDateString();
}

// Collapse runs of the same use (e.g. 40 AURA replies) into one row with a count.
export function groupEvents(events) {
  var out = [];
  (events || []).forEach(function(e) {
    var last = out[out.length - 1];
    if (last && e.event === 'used' && last.event === 'used' && last.loanId === e.loanId && last.detail === e.detail && last.ok === e.ok) { last.count += 1; return; }
    out.push(Object.assign({ count: 1 }, e));
  });
  return out;
}

export default function LoanActivityCard() {
  var [events, setEvents] = useState(null);
  var [error, setError] = useState('');
  var [filter, setFilter] = useState('all');
  var load = function() {
    fetch('/api/loan-activity?limit=200', { headers: auth() })
      .then(function(r) { return r.json().then(function(j) { if (!r.ok) throw new Error(j.error || 'Could not load activity.'); return j; }); })
      .then(function(j) { setEvents(j.events || []); setError(''); })
      .catch(function(e) { setError(e.message); });
  };
  useEffect(load, []);
  var shown = groupEvents((events || []).filter(function(e) {
    return filter === 'all' || (filter === 'problems' ? !e.ok : e.kind === filter);
  }));
  var chip = function(id, label) {
    var on = filter === id;
    return <button key={id} data-testid={'loan-activity-filter-' + id} onClick={function() { setFilter(id); }}
      style={{ minHeight: 36, padding: '0 12px', borderRadius: 999, cursor: 'pointer', fontSize: 13, border: '1px solid rgba(var(--gold-rgb),.35)',
        background: on ? 'var(--gold)' : 'transparent', color: on ? 'var(--on-gold)' : 'var(--text)' }}>{label}</button>;
  };
  return (
    <div data-testid="loan-activity" style={{ background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ flex: 1, fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, letterSpacing: 1.5, color: 'var(--gold-ink)' }}>📋 WHERE YOUR KEYS WERE USED</div>
        <button onClick={load} aria-label="Refresh activity" style={{ minHeight: 36, minWidth: 36, borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'transparent', color: 'var(--text)', cursor: 'pointer' }}>↻</button>
      </div>
      <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.45 }}>
        Every show you lent a channel or AI key to, and every time it was used. Only you can see this. Keys, prompts and replies are never kept. Kept for 90 days.
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {chip('all', 'All')}{chip('channel', 'Channels')}{chip('ai', 'AI keys')}{chip('problems', 'Problems')}
      </div>
      {error && <div role="alert" style={{ fontSize: 12, color: '#FF1A3C' }}>{error}</div>}
      {!events && !error && <div style={{ fontSize: 12, color: 'var(--muted)' }}>Loading…</div>}
      {events && shown.length === 0 && (
        <div data-testid="loan-activity-empty" style={{ fontSize: 13, color: 'var(--muted)', padding: '6px 0' }}>
          {filter === 'all' ? 'Nothing yet. When you lend a channel or AI key to a show (📡 → Co-stream & keys), it shows up here.' : 'Nothing here.'}
        </div>
      )}
      {shown.map(function(e, i) {
        var what = PLATFORM[e.platform] || e.platform;
        var show = e.roomTitle || 'a show';
        var line = e.event === 'used'
          ? (e.detail || 'A feature') + ' used your ' + what + (e.count > 1 ? ' ×' + e.count : '') + ' in ' + show
          : e.event === 'sending' ? what + ' started sending ' + show
          : e.event === 'show ended' ? show + ' ended: your ' + what + ' loan closed'
          : (WORDS[e.event] || e.event) + ' ' + show + ' · ' + what;
        return (
          <div key={i} data-testid="loan-activity-row" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', borderTop: '1px solid rgba(var(--gold-rgb),.12)', paddingTop: 8 }}>
            <span aria-hidden="true" style={{ fontSize: 16, lineHeight: '20px' }}>{!e.ok ? '⚠️' : e.kind === 'ai' ? '🧠' : '📡'}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, color: 'var(--text)', lineHeight: 1.35 }}>{line}</div>
              <div style={{ fontSize: 12, color: e.ok ? 'var(--muted)' : '#C0392B' }}>
                {ago(e.at)}{!e.ok ? ' · ' + (e.event === 'used' ? 'the service refused it' : (e.detail || 'failed')) : ''}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
