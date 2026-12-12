import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { hours, duration, num, minuteLabel, dateLabel } from '@/lib/broadcastReport';
import { tokenFromHash } from '@/lib/mediaKit';

// Public, read-only page a creator shares with a sponsor: /live-stats#sl_...
// The token stays in the URL fragment (never sent to a server or in a Referer)
// and goes to the API in a header. Counts only: no revenue, no viewer names.

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
var GOLD = '#C9A84C', BG = '#0E0C09', INK = '#F0E8D4', INK2 = 'rgba(240,232,212,0.62)', LINE = 'rgba(255,255,255,0.1)', CARD = 'rgba(255,255,255,0.05)';
var GRID = 'rgba(240,232,212,0.08)';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };
var TICK = { fill: INK2, fontSize: 11, fontFamily: 'DM Mono, monospace' };
var POLL_MS = 15000;

function Stat(props) {
  return (
    <div style={{ background: CARD, border: '1px solid ' + LINE, borderRadius: 14, padding: '16px 18px' }}>
      <div style={Object.assign({ fontSize: 12, color: INK2, textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700 }, T)}>{props.label}</div>
      <div style={Object.assign({ fontSize: props.big ? 48 : 32, fontWeight: 900, color: INK, lineHeight: 1.05 }, T)} data-testid={props.testid}>{props.value}</div>
      {props.sub && <div style={Object.assign({ fontSize: 12, color: INK2 }, T)}>{props.sub}</div>}
    </div>
  );
}

export default function SponsorLive() {
  var token = tokenFromHash(typeof window !== 'undefined' ? window.location.hash : '');
  var [tick, setTick] = useState(0);
  useEffect(function () { var id = setInterval(function () { setTick(function (x) { return x + 1; }); }, 1000); return function () { clearInterval(id); }; }, []);

  var q = useQuery({
    queryKey: ['sponsor-live', token],
    enabled: !!token,
    retry: false,
    refetchInterval: function (query) { var s = query && query.state; return s && s.error ? false : POLL_MS; },
    refetchIntervalInBackground: false,
    queryFn: function () {
      return fetch(API_BASE + '/sponsor-live', { headers: { 'X-Sponsor-Token': token }, referrerPolicy: 'no-referrer' })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) { var e = new Error(j.error || 'failed'); e.status = r.status; throw e; } return j; }); });
    },
  });
  var d = q.data;
  var ago = q.dataUpdatedAt ? Math.max(0, Math.round((Date.now() - q.dataUpdatedAt) / 1000)) : null;
  void tick;

  var shell = function (children) {
    return (
      <div style={Object.assign({ minHeight: '100vh', background: BG, color: INK, padding: '28px 18px 60px', boxSizing: 'border-box' }, T)}>
        <div style={{ maxWidth: 880, margin: '0 auto' }}>{children}</div>
      </div>
    );
  };
  var note = function (title, body) {
    return shell(
      <div style={{ textAlign: 'center', marginTop: '18vh' }}>
        <div style={{ fontSize: 26, fontWeight: 900 }}>{title}</div>
        <div style={{ fontSize: 15, color: INK2, marginTop: 8 }}>{body}</div>
      </div>
    );
  };

  if (!token) return note('This link is incomplete', 'Ask the creator to send the full link again.');
  if (q.error) return note(q.error.status === 404 ? 'This link has expired or was turned off' : 'Live stats are unavailable right now',
    q.error.status === 404 ? 'Ask the creator for a new link.' : 'Try again in a minute.');
  if (!d) return note('Loading live stats…', '');

  var cur = d.live ? d : d.last;
  return shell(
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 18 }}>
        <div>
          <div style={{ fontSize: 12, color: GOLD, textTransform: 'uppercase', letterSpacing: '0.14em', fontWeight: 800 }}>SeeWhy LIVE · Sponsor view</div>
          <h1 style={{ margin: '4px 0 0', fontSize: 34, fontWeight: 900, lineHeight: 1.05 }} data-testid="sl-label">{d.label}</h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {d.live
            ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#E5484D', color: '#fff', fontWeight: 900, fontSize: 13, borderRadius: 6, padding: '4px 10px' }} data-testid="sl-live">
                <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 4, background: '#fff' }} />LIVE · {duration(d.durationSec)}
              </span>
            : <span style={{ border: '1px solid ' + LINE, color: INK2, fontWeight: 800, fontSize: 13, borderRadius: 6, padding: '4px 10px' }}>Not live right now</span>}
          {ago !== null && <span style={{ fontSize: 12, color: INK2 }}>Updated {ago < 5 ? 'just now' : ago + 's ago'}</span>}
        </div>
      </div>

      {!cur ? (
        <div style={{ background: CARD, border: '1px dashed ' + LINE, borderRadius: 14, padding: 24, color: INK2, fontSize: 15 }}>
          No broadcasts yet. This page updates by itself when the creator goes live.
        </div>
      ) : (
        <>
          {!d.live && <p style={{ margin: '0 0 12px', color: INK2, fontSize: 14 }}>Last broadcast: {dateLabel(cur.startedAt)}, {duration(cur.durationSec)}. This page switches to live numbers when the creator goes live.</p>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10, marginBottom: 14 }}>
            {d.live && <Stat big label="Watching now" value={num(d.watchingNow)} testid="sl-now" />}
            <Stat big={!d.live} label="Peak viewers" value={num(cur.peakViewers)} testid="sl-peak" />
            <Stat label="Unique viewers" value={num(cur.uniqueViewers)} />
            <Stat label="Watch hours" value={hours(cur.watchSeconds)} />
            <Stat label="Chat messages" value={num(cur.chatMessages)} />
            <Stat label="Reactions" value={num(cur.reactions)} />
            <Stat label="New followers" value={num(cur.follows)} />
          </div>
          {d.live && d.samples && d.samples.length > 1 && (
            <div style={{ background: CARD, border: '1px solid ' + LINE, borderRadius: 14, padding: 16 }}>
              <div style={{ fontSize: 15, fontWeight: 900, marginBottom: 8 }}>Viewers, minute by minute</div>
              <div style={{ height: 200 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={d.samples} margin={{ top: 8, right: 10, bottom: 0, left: -12 }}>
                    <CartesianGrid stroke={GRID} vertical={false} />
                    <XAxis dataKey="minute" tickFormatter={minuteLabel} tick={TICK} axisLine={{ stroke: GRID }} tickLine={false} minTickGap={24} />
                    <YAxis allowDecimals={false} tick={TICK} axisLine={false} tickLine={false} width={44} />
                    <Tooltip cursor={{ stroke: INK2, strokeDasharray: '3 3' }} contentStyle={{ background: '#16130e', border: '1px solid ' + LINE, borderRadius: 8, color: INK, fontSize: 12 }}
                      labelFormatter={function (m) { return minuteLabel(m) + ' in'; }} formatter={function (v) { return [num(v) + ' watching', '']; }} separator="" />
                    <Line type="monotone" dataKey="viewers" stroke={GOLD} strokeWidth={2} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </>
      )}
      <p style={{ marginTop: 22, fontSize: 12, color: INK2 }}>Shared by the creator. Counts only, with no viewer names, and updates every 15 seconds. Link valid until {new Date(d.expiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}.</p>
    </>
  );
}
