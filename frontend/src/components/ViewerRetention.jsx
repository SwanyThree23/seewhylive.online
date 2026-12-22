import React, { useEffect, useState } from 'react';
import { StatTile } from '../design/ui.jsx';
import { dropMoments, streamClock, viewerPoints, headline, reachableMarks } from '../retention.js';
import SwSelect from './SwSelect.jsx';

// Viewer retention for one broadcast: viewers minute by minute, the moments
// the most people left, and how many visits lasted past 1, 5, 10… minutes.
// Data: GET /api/broadcast-stats/mine and /:id (server/lib/broadcastStats.js).

var MONO = "'DM Mono',monospace";
var FONT = "'Barlow Condensed',sans-serif";
var W = 640, H = 180;

function api(path) {
  var token = '';
  try { token = localStorage.getItem('sw_token') || ''; } catch (e) {}
  return fetch('/api/broadcast-stats' + path, { headers: token ? { Authorization: 'Bearer ' + token } : {} }).then(function(r) {
    if (r.status === 401) throw new Error('Sign in to see your viewer retention');
    if (r.status === 402) throw new Error('Your plan keeps 7 days of broadcast history. Upgrade to see older broadcasts.');
    if (!r.ok) throw new Error('Could not load viewer retention');
    return r.json();
  });
}

function when(ms) {
  if (!ms) return '';
  try { return new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; }
}

function mins(sec) {
  if ((sec || 0) < 60) return Math.round(sec || 0) + 's';
  var m = Math.round(sec / 60);
  return m < 60 ? m + 'm' : Math.floor(m / 60) + 'h ' + (m % 60) + 'm';
}

function Chart(props) {
  var samples = props.samples;
  var drops = props.drops;
  var [hover, setHover] = useState(null);
  var pts = viewerPoints(samples, W, H);
  if (pts.length < 2) {
    return <div style={{ fontFamily: FONT, fontSize: 15, color: 'var(--muted)', padding: '18px 0' }}>Viewers are sampled once a minute while you're live. This broadcast was too short to draw.</div>;
  }
  var max = samples.reduce(function(m, s) { return Math.max(m, s.viewers || 0); }, 0);
  var line = pts.map(function(p, i) { return (i ? 'L' : 'M') + p.x + ' ' + p.y; }).join(' ');
  var dropAt = {};
  drops.forEach(function(d, i) { dropAt[d.minute] = i + 1; });
  var onMove = function(e) {
    var r = e.currentTarget.getBoundingClientRect();
    var x = (e.clientX - r.left) / r.width * W;
    var best = 0;
    pts.forEach(function(p, i) { if (Math.abs(p.x - x) < Math.abs(pts[best].x - x)) best = i; });
    setHover(best);
  };
  var hp = hover != null ? pts[hover] : null;
  return (
    <div style={{ position: 'relative' }}>
      <svg data-testid="retention-chart" viewBox={'-36 -10 ' + (W + 48) + ' ' + (H + 34)} role="img"
        aria-label={'Viewers by minute, peak ' + max} style={{ width: '100%', height: 'auto', display: 'block', touchAction: 'pan-y' }}
        onMouseMove={onMove} onMouseLeave={function() { setHover(null); }}
        onTouchStart={function(e) { onMove(e.touches[0] ? { clientX: e.touches[0].clientX, currentTarget: e.currentTarget } : e); }}>
        {[0, 0.5, 1].map(function(f) {
          var y = H - H * f;
          return (
            <g key={f}>
              <line x1={0} x2={W} y1={y} y2={y} stroke="rgba(var(--ink-rgb),.08)" strokeWidth={1} />
              <text x={-8} y={y + 4} textAnchor="end" fontFamily={MONO} fontSize={11} fill="var(--muted)">{Math.round(max * f)}</text>
            </g>
          );
        })}
        <text x={0} y={H + 22} fontFamily={MONO} fontSize={11} fill="var(--muted)">0:00</text>
        <text x={W} y={H + 22} textAnchor="end" fontFamily={MONO} fontSize={11} fill="var(--muted)">{streamClock(samples[samples.length - 1].minute)}</text>
        <path d={line} fill="none" stroke="var(--gold)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {pts.map(function(p, i) {
          var n = dropAt[p.s.minute];
          if (!n) return null;
          return (
            <g key={'d' + i}>
              <circle cx={p.x} cy={p.y} r={6} fill="var(--card)" stroke="var(--text)" strokeWidth={2} />
              <text x={p.x} y={p.y - 11} textAnchor="middle" fontFamily={MONO} fontSize={11} fontWeight={700} fill="var(--text)">{n}</text>
            </g>
          );
        })}
        {hp && <line x1={hp.x} x2={hp.x} y1={0} y2={H} stroke="rgba(var(--ink-rgb),.35)" strokeWidth={1} />}
        {hp && <circle cx={hp.x} cy={hp.y} r={5} fill="var(--gold)" stroke="var(--card)" strokeWidth={2} />}
      </svg>
      {hp && (
        <div data-testid="retention-tip" style={{ position: 'absolute', top: 0, left: Math.min(78, Math.max(0, hp.x / W * 100 - 10)) + '%', pointerEvents: 'none',
          background: 'var(--surf)', border: '1px solid rgba(var(--ink-rgb),.15)', borderRadius: 8, padding: '6px 9px', fontFamily: FONT, fontSize: 14, color: 'var(--text)', boxShadow: '0 4px 14px rgba(0,0,0,.12)', whiteSpace: 'nowrap' }}>
          <div style={{ fontFamily: MONO, fontSize: 11, color: 'var(--muted)' }}>{streamClock(hp.s.minute)}</div>
          <div><b>{hp.s.viewers || 0}</b> watching</div>
          <div style={{ color: 'var(--muted)' }}>{'+' + (hp.s.joins || 0) + ' joined · −' + (hp.s.leaves || 0) + ' left'}</div>
        </div>
      )}
    </div>
  );
}

export default function ViewerRetention() {
  var [list, setList] = useState(null);
  var [chosen, setChosen] = useState('');
  var [detail, setDetail] = useState(null);
  var [err, setErr] = useState('');

  useEffect(function() {
    var cancelled = false;
    api('/mine?days=30&limit=50').then(function(d) {
      if (cancelled) return;
      var done = (d.broadcasts || []).filter(function(b) { return !b.live; });
      setList(done);
      if (done.length) setChosen(done[0].id);
    }).catch(function(e) { if (!cancelled) setErr(e.message); });
    return function() { cancelled = true; };
  }, []);

  useEffect(function() {
    if (!chosen) return;
    var cancelled = false;
    setDetail(null);
    api('/' + chosen).then(function(d) { if (!cancelled) { setDetail(d); setErr(''); } })
      .catch(function(e) { if (!cancelled) setErr(e.message); });
    return function() { cancelled = true; };
  }, [chosen]);

  var drops = detail ? dropMoments(detail.samples, 3) : [];
  var still = reachableMarks(detail);

  return (
    <section data-testid="viewer-retention" aria-labelledby="viewer-retention-h" style={{ marginTop: 18, background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.14)', borderRadius: 16, padding: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <div>
          <h3 id="viewer-retention-h" style={{ margin: 0, fontFamily: FONT, fontSize: 22, color: 'var(--text)' }}>Viewer retention</h3>
          <div style={{ fontFamily: FONT, fontSize: 14, color: 'var(--muted)' }}>{detail && headline(detail) ? headline(detail) + '.' : 'When viewers arrived, stayed and left.'}</div>
        </div>
        {list && list.length > 0 && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: MONO, fontSize: 10, color: 'var(--muted)', letterSpacing: 1 }}>
            BROADCAST
            <SwSelect data-testid="retention-pick" value={chosen} onChange={function(e) { setChosen(e.target.value); }}
              style={{ fontFamily: FONT, fontSize: 15, color: 'var(--text)', background: 'var(--surf)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 8, padding: '4px 8px', minHeight: 32, maxWidth: 240 }}>
              {list.map(function(b) { return <option key={b.id} value={b.id}>{(b.title || 'Live') + ' · ' + when(b.startedAt)}</option>; })}
            </SwSelect>
          </label>
        )}
      </div>

      {err && <div role="alert" style={{ fontFamily: FONT, fontSize: 15, color: 'var(--muted)', padding: '12px 0' }}>{err}</div>}
      {!err && list && !list.length && (
        <div style={{ fontFamily: FONT, fontSize: 15, color: 'var(--muted)', padding: '6px 0' }}>No finished broadcasts in the last 30 days. Go live, and this fills in once you end the stream.</div>
      )}
      {!err && (!list || (chosen && !detail)) && <div style={{ fontFamily: MONO, fontSize: 10, color: 'var(--muted)', padding: '12px 0', letterSpacing: 1 }}>LOADING…</div>}

      {detail && (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10, marginBottom: 14 }}>
            <StatTile label="Average watch" value={mins(detail.avgWatchSec)} sub={detail.visits + (detail.visits === 1 ? ' visit' : ' visits')} />
            <StatTile label="Peak" value={String(detail.peakViewers || 0)} sub={detail.peakAt ? 'at ' + streamClock((detail.peakAt - detail.startedAt) / 60000) : (detail.uniqueViewers || 0) + ' unique'} />
            <StatTile label="Unique viewers" value={String(detail.uniqueViewers || 0)} sub={'over ' + mins(detail.durationSec)} />
            <StatTile label="Biggest drop" value={drops.length ? '−' + drops[0].leaves : '—'} sub={drops.length ? 'at ' + streamClock(drops[0].minute) : 'no one left early'} />
          </div>

          <Chart samples={detail.samples || []} drops={drops} />

          {drops.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 10, color: 'var(--muted)', letterSpacing: 1, marginBottom: 4 }}>WHERE VIEWERS LEFT · CHECK THE REPLAY AT THESE TIMES</div>
              <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 4 }}>
                {drops.map(function(d, i) {
                  return (
                    <li key={d.minute} data-testid="drop-row" style={{ display: 'flex', gap: 10, alignItems: 'baseline', fontFamily: FONT, fontSize: 15, color: 'var(--text)', borderTop: '1px solid rgba(var(--ink-rgb),.06)', padding: '5px 0' }}>
                      <span style={{ fontFamily: MONO, fontSize: 11, fontWeight: 700, minWidth: 16 }}>{i + 1}</span>
                      <span style={{ fontFamily: MONO, fontSize: 12, minWidth: 56 }}>{streamClock(d.minute)}</span>
                      <span><b>{d.leaves}</b>{' left (' + d.pct + '% of ' + d.viewersBefore + ' watching)'}{d.chat ? ' · ' + d.chat + ' chat messages that minute' : ''}</span>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}

          {still.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div style={{ fontFamily: MONO, fontSize: 10, color: 'var(--muted)', letterSpacing: 1, marginBottom: 6 }}>VISITS THAT LASTED PAST…</div>
              <div style={{ display: 'grid', gap: 5 }}>
                {still.map(function(s) {
                  return (
                    <div key={s.minutes} data-testid="still-row" style={{ display: 'grid', gridTemplateColumns: '58px 1fr 44px', gap: 8, alignItems: 'center', fontFamily: FONT, fontSize: 14, color: 'var(--text)' }}>
                      <span style={{ fontFamily: MONO, fontSize: 11 }}>{s.minutes} min</span>
                      <div aria-hidden="true" style={{ height: 10, borderRadius: 4, background: 'rgba(var(--ink-rgb),.08)' }}>
                        <div style={{ width: Math.max(s.pct ? 2 : 0, s.pct) + '%', height: '100%', borderRadius: 4, background: 'var(--gold)' }} />
                      </div>
                      <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{s.pct}%</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
