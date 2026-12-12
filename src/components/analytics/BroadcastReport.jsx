import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceDot } from 'recharts';
import { Radio, Search, Download, Table2, LineChart as LineIcon, CheckCircle2, AlertTriangle, XCircle, MinusCircle } from 'lucide-react';
import {
  headline, viewerSeries, minuteLabel, filterBroadcasts, totals, hours, duration, num, dateLabel, health, sourceName, shares, toCsv,
} from '@/lib/broadcastReport';

// Broadcast report (top of Stream Analytics): every broadcast the creator ran,
// from /api/broadcast-stats, with one chosen broadcast in detail.

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() { return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || ''; }

var GOLD = '#D4AF37';
var INK = '#F4EFE3';          // primary text
var INK2 = 'rgba(244,239,227,0.62)'; // secondary text
var GRID = 'rgba(244,239,227,0.08)';
var SURF = 'rgba(255,255,255,0.04)';
var LINE = 'rgba(212,175,55,0.14)';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };
var MONO = { fontFamily: 'DM Mono, monospace' };
var STATUS = {
  good: { color: '#6DBF7E', Icon: CheckCircle2 },
  warning: { color: '#E0A33A', Icon: AlertTriangle },
  critical: { color: '#E5484D', Icon: XCircle },
  none: { color: INK2, Icon: MinusCircle },
};
var TICK = { fill: INK2, fontSize: 11, fontFamily: 'DM Mono, monospace' };
var DEVICE_NAMES = { mobile: 'Mobile', desktop: 'Desktop', tablet: 'Tablet', tv: 'TV', unknown: 'Unknown', other: 'Other' };
var RANGES = [[7, '7 days'], [30, '30 days'], [90, '90 days'], [365, '1 year']];

function api(path) {
  return fetch(API_BASE + '/broadcast-stats' + path, { headers: { Authorization: 'Bearer ' + getToken() } })
    .then(function (r) { return r.json().then(function (j) { if (!r.ok) { var e = new Error(j.error || 'failed'); e.status = r.status; e.body = j; throw e; } return j; }); });
}

function Card(props) {
  return (
    <section style={{ background: SURF, border: '1px solid ' + LINE, borderRadius: 16, padding: 16, minWidth: 0 }} aria-label={props.title}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
        <h3 style={Object.assign({ margin: 0, fontSize: 15, fontWeight: 900, color: INK }, T)}>{props.title}</h3>
        {props.onTable && (
          <button type="button" onClick={props.onTable} aria-pressed={!!props.table}
            style={Object.assign({ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'none', border: '1px solid ' + LINE, borderRadius: 8, color: INK2, fontSize: 11, padding: '3px 8px', cursor: 'pointer' }, T)}>
            {props.table ? <LineIcon size={12} /> : <Table2 size={12} />}{props.table ? 'Chart' : 'Table'}
          </button>
        )}
      </div>
      {props.children}
    </section>
  );
}

function MiniTable(props) {
  return (
    <div style={{ maxHeight: 220, overflowY: 'auto' }}>
      <table style={Object.assign({ width: '100%', borderCollapse: 'collapse', fontSize: 12, color: INK }, MONO)}>
        <thead><tr>{props.head.map(function (h, i) { return <th key={h} style={{ textAlign: i ? 'right' : 'left', color: INK2, fontWeight: 400, padding: '4px 6px', borderBottom: '1px solid ' + GRID, position: 'sticky', top: 0, background: '#0d1020' }}>{h}</th>; })}</tr></thead>
        <tbody>{props.rows.map(function (r, i) { return <tr key={i}>{r.map(function (c, j) { return <td key={j} style={{ textAlign: j ? 'right' : 'left', padding: '4px 6px', borderBottom: '1px solid ' + GRID }}>{c}</td>; })}</tr>; })}</tbody>
      </table>
    </div>
  );
}

function ChartTip(props) {
  if (!props.active || !props.payload || !props.payload.length) return null;
  return (
    <div style={Object.assign({ background: '#0d1020', border: '1px solid ' + LINE, borderRadius: 8, padding: '6px 10px', fontSize: 12, color: INK }, T)}>
      <div style={{ color: INK2 }}>{props.labelFmt ? props.labelFmt(props.label) : props.label}</div>
      <div style={{ fontWeight: 900 }}>{props.valueFmt(props.payload[0].value)}</div>
    </div>
  );
}

// Horizontal share bars as plain HTML: name and percent in text ink, the bar beside them.
function Shares(props) {
  if (!props.rows.length) return <p style={Object.assign({ margin: 0, color: INK2, fontSize: 13 }, T)}>No visits yet.</p>;
  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
      {props.rows.map(function (r) {
        return (
          <li key={r.name} title={num(r.visits) + ' visits'}>
            <div style={Object.assign({ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: INK, marginBottom: 3 }, T)}>
              <span>{props.label(r.name)}</span><span style={MONO}>{r.pct}%</span>
            </div>
            <div style={{ height: 6, borderRadius: 3, background: GRID }}>
              <div style={{ width: Math.max(2, r.pct) + '%', height: '100%', borderRadius: 3, background: GOLD }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Detail(props) {
  var d = props.data;
  var [tables, setTables] = useState({});
  var flip = function (k) { setTables(function (t) { var n = Object.assign({}, t); n[k] = !n[k]; return n; }); };
  var series = useMemo(function () { return viewerSeries(d.samples); }, [d]);
  var peak = series.reduce(function (best, s) { return s.viewers > (best ? best.viewers : -1) ? s : best; }, null);
  var h = health(d.healthPct), st = STATUS[h.level];
  var tiles = headline(d);

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
        {tiles.map(function (t) {
          return (
            <div key={t.key} style={{ background: SURF, border: '1px solid ' + LINE, borderRadius: 14, padding: '12px 14px' }}>
              <div style={Object.assign({ fontSize: 11, color: INK2, textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700 }, T)}>{t.label}</div>
              <div style={Object.assign({ fontSize: 28, fontWeight: 900, color: INK, lineHeight: 1.1 }, T)} data-testid={'kpi-' + t.key}>{t.value}</div>
              {t.sub && <div style={Object.assign({ fontSize: 11, color: INK2 }, T)}>{t.sub}</div>}
            </div>
          );
        })}
        <div style={{ background: SURF, border: '1px solid ' + LINE, borderRadius: 14, padding: '12px 14px' }}>
          <div style={Object.assign({ fontSize: 11, color: INK2, textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700 }, T)}>Video health</div>
          <div style={Object.assign({ display: 'flex', alignItems: 'center', gap: 6, fontSize: 17, fontWeight: 900, color: INK, marginTop: 6 }, T)}>
            <st.Icon size={16} color={st.color} aria-hidden="true" />{h.label}
          </div>
          {d.avgKbps ? <div style={Object.assign({ fontSize: 11, color: INK2 }, T)}>{num(d.avgKbps)} kbps average</div> : null}
        </div>
      </div>

      <Card title="Viewers over time" table={tables.viewers} onTable={function () { flip('viewers'); }}>
        {series.length < 2 ? <p style={Object.assign({ margin: 0, color: INK2, fontSize: 13 }, T)}>Viewers are sampled every minute; this broadcast was too short for a chart.</p>
          : tables.viewers ? <MiniTable head={['Time', 'Viewers', 'Chat']} rows={series.map(function (s) { return [minuteLabel(s.minute), num(s.viewers), num(s.chat)]; })} />
          : (
            <div style={{ height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series} margin={{ top: 18, right: 12, bottom: 0, left: -12 }}>
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis dataKey="minute" tickFormatter={minuteLabel} tick={TICK} axisLine={{ stroke: GRID }} tickLine={false} minTickGap={24} />
                  <YAxis allowDecimals={false} tick={TICK} axisLine={false} tickLine={false} width={44} />
                  <Tooltip cursor={{ stroke: INK2, strokeDasharray: '3 3' }} content={<ChartTip labelFmt={function (m) { return minuteLabel(m) + ' in'; }} valueFmt={function (v) { return num(v) + ' watching'; }} />} />
                  <Line type="monotone" dataKey="viewers" stroke={GOLD} strokeWidth={2} dot={false} activeDot={{ r: 5, stroke: '#080B18', strokeWidth: 2 }} isAnimationActive={false} />
                  {peak && <ReferenceDot x={peak.minute} y={peak.viewers} r={5} fill={GOLD} stroke="#080B18" strokeWidth={2}
                    label={{ value: 'Peak ' + num(peak.viewers), position: 'top', fill: INK, fontSize: 11, fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700 }} />}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
      </Card>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
        <Card title="Still watching after…" table={tables.still} onTable={function () { flip('still'); }}>
          {tables.still ? <MiniTable head={['After', 'Of viewers']} rows={d.stillWatching.map(function (s) { return [s.minutes + ' min', s.pct + '%']; })} />
            : (
              <div style={{ height: 180 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d.stillWatching} margin={{ top: 8, right: 8, bottom: 0, left: -6 }} barCategoryGap="28%">
                    <CartesianGrid stroke={GRID} vertical={false} />
                    <XAxis dataKey="minutes" tickFormatter={function (m) { return m + 'm'; }} tick={TICK} axisLine={{ stroke: GRID }} tickLine={false} />
                    <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tickFormatter={function (v) { return v + '%'; }} tick={TICK} axisLine={false} tickLine={false} width={44} />
                    <Tooltip cursor={{ fill: GRID }} content={<ChartTip labelFmt={function (m) { return 'After ' + m + ' min'; }} valueFmt={function (v) { return v + '% still watching'; }} />} />
                    <Bar dataKey="pct" fill={GOLD} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          <p style={Object.assign({ margin: '8px 0 0', fontSize: 11, color: INK2 }, T)}>Average visit {duration(d.avgWatchSec)} · {num(d.visits)} visits</p>
        </Card>
        <Card title="Where viewers came from"><Shares rows={shares(d.sources)} label={sourceName} /></Card>
        <Card title="Devices"><Shares rows={shares(d.devices)} label={function (n) { return DEVICE_NAMES[n] || n; }} /></Card>
      </div>
    </div>
  );
}

export default function BroadcastReport() {
  var [days, setDays] = useState(30);
  var [query, setQuery] = useState('');
  var [picked, setPicked] = useState(null);

  var listQ = useQuery({ queryKey: ['broadcast-stats', days], queryFn: function () { return api('/mine?limit=200&days=' + days); }, staleTime: 30000, retry: false });
  var all = (listQ.data && listQ.data.broadcasts) || [];
  var shown = filterBroadcasts(all, query, 0);
  var sum = totals(shown);
  var chosenId = picked && shown.some(function (b) { return b.id === picked; }) ? picked : (shown[0] && shown[0].id);
  var detailQ = useQuery({ queryKey: ['broadcast-stats-detail', chosenId], queryFn: function () { return api('/' + chosenId); }, enabled: !!chosenId, retry: false,
    refetchInterval: function (q) { var d = q && q.state ? q.state.data : q; return d && d.live ? 60000 : false; } });
  var limited = listQ.data && listQ.data.historyDays < 365;

  var exportCsv = function () {
    var blob = new Blob([toCsv(shown)], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'broadcasts-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  };

  var head = (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
      <h2 style={Object.assign({ margin: 0, fontSize: 20, fontWeight: 900, color: INK, display: 'flex', alignItems: 'center', gap: 8 }, T)}>
        <Radio size={18} color={GOLD} aria-hidden="true" />Your broadcasts
      </h2>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <div role="group" aria-label="Time range" style={{ display: 'inline-flex', border: '1px solid ' + LINE, borderRadius: 10, overflow: 'hidden' }}>
          {RANGES.map(function (r) {
            var on = days === r[0];
            return <button key={r[0]} type="button" aria-pressed={on} onClick={function () { setDays(r[0]); }}
              style={Object.assign({ background: on ? GOLD : 'transparent', color: on ? '#080B18' : INK2, border: 'none', padding: '6px 10px', fontSize: 12, fontWeight: 800, cursor: 'pointer' }, T)}>{r[1]}</button>;
          })}
        </div>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, border: '1px solid ' + LINE, borderRadius: 10, padding: '5px 10px' }}>
          <Search size={13} color={INK2} aria-hidden="true" />
          <input value={query} onChange={function (e) { setQuery(e.target.value); }} placeholder="Search titles" aria-label="Search broadcast titles"
            style={Object.assign({ background: 'transparent', border: 'none', outline: 'none', color: INK, fontSize: 12, width: 120 }, T)} />
        </label>
        <button type="button" onClick={exportCsv} disabled={!shown.length}
          style={Object.assign({ display: 'inline-flex', alignItems: 'center', gap: 5, background: 'transparent', border: '1px solid ' + LINE, borderRadius: 10, color: INK, padding: '6px 10px', fontSize: 12, fontWeight: 800, cursor: shown.length ? 'pointer' : 'default', opacity: shown.length ? 1 : 0.5 }, T)}>
          <Download size={13} aria-hidden="true" />CSV
        </button>
      </div>
    </div>
  );

  var body;
  if (listQ.isLoading) body = <p style={Object.assign({ color: INK2, fontSize: 14 }, T)}>Loading your broadcasts…</p>;
  else if (listQ.error) body = <p style={Object.assign({ color: INK2, fontSize: 14 }, T)}>{listQ.error.status === 401 ? 'Sign in to see your broadcasts.' : 'Could not load your broadcasts. Try again in a moment.'}</p>;
  else if (!all.length) body = (
    <div style={{ background: SURF, border: '1px dashed ' + LINE, borderRadius: 16, padding: 24, textAlign: 'center' }}>
      <p style={Object.assign({ margin: 0, color: INK, fontSize: 16, fontWeight: 900 }, T)}>No broadcasts in the last {days} days</p>
      <p style={Object.assign({ margin: '6px 0 0', color: INK2, fontSize: 14 }, T)}>Go live and your viewers, watch time, chat and where people came from show up here. Add <span style={MONO}>?src=newsletter</span> (or any tag) to links you share to see which ones bring people in.</p>
    </div>
  );
  else body = (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}>
      <div style={Object.assign({ display: 'flex', flexWrap: 'wrap', gap: 16, color: INK2, fontSize: 13 }, T)} data-testid="bc-totals">
        <span><b style={{ color: INK }}>{num(sum.broadcasts)}</b> broadcasts</span>
        <span><b style={{ color: INK }}>{hours(sum.watchSeconds)}</b> watch hours</span>
        <span><b style={{ color: INK }}>{num(sum.peak)}</b> best peak</span>
        <span><b style={{ color: INK }}>{num(sum.chat)}</b> chat messages</span>
        <span><b style={{ color: INK }}>{num(sum.follows)}</b> new followers</span>
      </div>
      <div style={{ overflowX: 'auto', border: '1px solid ' + LINE, borderRadius: 14, maxHeight: 260, overflowY: 'auto' }}>
        <table style={Object.assign({ width: '100%', borderCollapse: 'collapse', fontSize: 13, color: INK, minWidth: 560 }, T)}>
          <thead><tr>{['Broadcast', 'Length', 'Peak', 'Unique', 'Watch hrs', 'Chat'].map(function (h, i) {
            return <th key={h} scope="col" style={{ textAlign: i ? 'right' : 'left', padding: '8px 10px', color: INK2, fontWeight: 700, borderBottom: '1px solid ' + LINE, position: 'sticky', top: 0, background: '#0d1020' }}>{h}</th>;
          })}</tr></thead>
          <tbody>
            {shown.map(function (b) {
              var on = b.id === chosenId;
              return (
                <tr key={b.id} onClick={function () { setPicked(b.id); }} aria-selected={on} tabIndex={0}
                  onKeyDown={function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPicked(b.id); } }}
                  style={{ cursor: 'pointer', background: on ? 'rgba(212,175,55,0.10)' : 'transparent', outline: 'none' }}>
                  <td style={{ padding: '8px 10px', borderBottom: '1px solid ' + GRID, borderLeft: '3px solid ' + (on ? GOLD : 'transparent') }}>
                    <div style={{ fontWeight: 800 }}>{b.title || 'Untitled broadcast'}{b.live && <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 900, color: '#080B18', background: GOLD, borderRadius: 4, padding: '1px 5px' }}>LIVE</span>}</div>
                    <div style={{ fontSize: 11, color: INK2 }}>{dateLabel(b.startedAt)}</div>
                  </td>
                  {[duration(b.durationSec), num(b.peakViewers), num(b.uniqueViewers), hours(b.watchSeconds), num(b.chatMessages)].map(function (v, i) {
                    return <td key={i} style={Object.assign({ padding: '8px 10px', textAlign: 'right', borderBottom: '1px solid ' + GRID }, MONO)}>{v}</td>;
                  })}
                </tr>
              );
            })}
            {!shown.length && <tr><td colSpan={6} style={{ padding: 14, color: INK2, textAlign: 'center' }}>No broadcast titles match “{query}”.</td></tr>}
          </tbody>
        </table>
      </div>
      {detailQ.data ? <Detail data={detailQ.data} />
        : detailQ.error && detailQ.error.status === 402 ? <p style={Object.assign({ color: INK2, fontSize: 14 }, T)}>Your plan shows the last {detailQ.error.body.historyDays} days. Upgrade to see older broadcasts.</p>
        : chosenId ? <p style={Object.assign({ color: INK2, fontSize: 14 }, T)}>Loading broadcast…</p> : null}
    </div>
  );

  return (
    <div style={{ display: 'grid', gap: 12 }} data-testid="broadcast-report">
      {head}
      {limited && <p style={Object.assign({ margin: 0, color: INK2, fontSize: 12 }, T)}>Your plan includes the last {listQ.data.historyDays} days of broadcasts.</p>}
      {body}
    </div>
  );
}
