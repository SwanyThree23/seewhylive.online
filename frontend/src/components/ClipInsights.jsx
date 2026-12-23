import React, { useEffect, useState } from 'react';
import { StatTile } from '../design/ui.jsx';
import { money, clipName, pullRate, shortCount } from '../clipEvents';

// Clip insights for the creator: how each clipped moment did in the moments
// feed (views, likes, shares, replay opens) and what was earned around it,
// plus earnings per broadcast split into tips and store orders.
// Data: GET /api/creator/clip-insights (server/lib/clipInsights.js).

var MONO = "'DM Mono',monospace";
var FONT = "'Barlow Condensed',sans-serif";
var PERIODS = [7, 30, 90];

function when(ms) {
  if (!ms) return '';
  try { return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); } catch (e) { return ''; }
}

function toUnix(ts) {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts > 1e12 ? Math.floor(ts / 1000) : ts;
  var t = Date.parse(ts);
  return isFinite(t) ? Math.floor(t / 1000) : 0;
}

// The replay link for a clip: the published replay of that room that covers
// the moment, at the moment. Null when the replay isn't up yet.
export function clipLink(c, vods, origin) {
  var at = Math.floor((c.at || 0) / 1000);
  var hit = null;
  (vods || []).forEach(function(v) {
    var from = toUnix(v.created_at);
    if (v.stream_id !== c.roomId || !from || from > at) return;
    if (v.duration_seconds && at > from + v.duration_seconds) return;
    if (!hit || from > toUnix(hit.created_at)) hit = v;
  });
  if (!hit) return null;
  return origin + '/?vod=' + encodeURIComponent(hit.id) + '&t=' + Math.max(0, at - toUnix(hit.created_at));
}

function authHeaders(json) {
  var token = '';
  try { token = localStorage.getItem('sw_token') || ''; } catch (e) {}
  var h = token ? { Authorization: 'Bearer ' + token } : {};
  if (json) h['Content-Type'] = 'application/json';
  return h;
}

// One tap: posts the clip to Bluesky when it's linked, otherwise the phone's
// share sheet (or copies the link).
function ShareClip(props) {
  var c = props.clip;
  var [state, setState] = useState('');
  var url = clipLink(c, props.vods, window.location.origin);
  if (!url) return <span title="Publish the replay to share this clip" style={{ fontSize: 12, color: 'var(--muted)' }}>—</span>;
  var text = '✂️ ' + clipName(c) + (c.title ? ' from ' + c.title : '');
  var go = function() {
    if (state === 'busy') return;
    if (props.bsky) {
      setState('busy');
      fetch('/api/bluesky/post', { method: 'POST', headers: authHeaders(true), body: JSON.stringify({ text: text, url: url, title: c.title || 'A moment on SeeWhy LIVE', source: 'clip' }) })
        .then(function(r) { return r.json().catch(function() { return {}; }).then(function(d) { if (!r.ok) throw new Error(d.error || 'Could not post'); return d; }); })
        .then(function() { setState('done'); if (props.addToast) props.addToast('Clip posted to Bluesky', 'success'); },
          function(e) { setState(''); if (props.addToast) props.addToast(e.message, 'error'); });
      return;
    }
    if (navigator.share) { navigator.share({ title: text, url: url }).catch(function() {}); return; }
    try { navigator.clipboard.writeText(url); setState('copied'); if (props.addToast) props.addToast('Clip link copied', 'success'); } catch (e) {}
  };
  return (
    <button type="button" data-testid="clip-share" onClick={go} disabled={state === 'busy' || state === 'done'}
      aria-label={(props.bsky ? 'Post to Bluesky: ' : 'Share: ') + clipName(c)}
      style={{ minHeight: 32, padding: '0 10px', borderRadius: 999, border: '1px solid rgba(var(--gold-rgb),.35)', background: state === 'done' ? 'var(--gold)' : 'transparent', color: state === 'done' ? 'var(--on-gold)' : 'var(--text)', fontFamily: FONT, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' }}>
      {state === 'busy' ? 'Posting…' : state === 'done' ? 'Posted ✓' : state === 'copied' ? 'Copied ✓' : props.bsky ? '🦋 Post' : 'Share'}
    </button>
  );
}

export default function ClipInsights(props) {
  var addToast = (props && props.addToast) || null;
  var [vods, setVods] = useState([]);
  var [bsky, setBsky] = useState(false);
  useEffect(function() {
    fetch('/api/vod/mine?limit=100', { headers: authHeaders() }).then(function(r) { return r.ok ? r.json() : null; })
      .then(function(d) { if (d && Array.isArray(d.vods)) setVods(d.vods.filter(function(v) { return v.is_public !== false; })); }).catch(function() {});
    fetch('/api/bluesky', { headers: authHeaders() }).then(function(r) { return r.ok ? r.json() : null; })
      .then(function(d) { setBsky(!!(d && d.linked && !d.needsRelink)); }).catch(function() {});
  }, []);
  var [days, setDays] = useState(30);
  var [data, setData] = useState(null);
  var [err, setErr] = useState('');

  useEffect(function() {
    var cancelled = false;
    var token = '';
    try { token = localStorage.getItem('sw_token') || ''; } catch (e) {}
    setErr('');
    fetch('/api/creator/clip-insights?days=' + days, { headers: token ? { Authorization: 'Bearer ' + token } : {} })
      .then(function(r) { return r.ok ? r.json() : Promise.reject(new Error(r.status === 401 ? 'Sign in to see your clip insights' : 'Could not load clip insights')); })
      .then(function(d) { if (!cancelled) setData(d); })
      .catch(function(e) { if (!cancelled) { setErr(e.message); setData(null); } });
    return function() { cancelled = true; };
  }, [days]);

  var t = data && data.totals;
  var clips = (data && data.clips) || [];
  var maxViews = clips.reduce(function(m, c) { return Math.max(m, c.views); }, 0) || 1;

  return (
    <section data-testid="clip-insights" aria-labelledby="clip-insights-h" style={{ marginTop: 18, background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.14)', borderRadius: 16, padding: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <div>
          <h3 id="clip-insights-h" style={{ margin: 0, fontFamily: FONT, fontSize: 22, color: 'var(--text)' }}>Clip insights</h3>
          <div style={{ fontFamily: FONT, fontSize: 14, color: 'var(--muted)' }}>How your clipped moments do in the feed, and what you earned around them.</div>
        </div>
        <div role="group" aria-label="Period" style={{ display: 'inline-flex', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 999, overflow: 'hidden' }}>
          {PERIODS.map(function(p) {
            var on = p === days;
            return (
              <button key={p} aria-pressed={on} onClick={function() { setDays(p); }}
                style={{ border: 'none', background: on ? 'var(--gold)' : 'transparent', color: on ? 'var(--bg)' : 'var(--text)', fontFamily: MONO, fontSize: 11, fontWeight: 700, padding: '0 12px', minHeight: 32, cursor: 'pointer' }}>
                {p}D
              </button>
            );
          })}
        </div>
      </div>

      {err && <div role="alert" style={{ fontFamily: FONT, fontSize: 15, color: 'var(--muted)', padding: '12px 0' }}>{err}</div>}
      {!err && !data && <div style={{ fontFamily: MONO, fontSize: 10, color: 'var(--muted)', padding: '12px 0', letterSpacing: 1 }}>LOADING…</div>}

      {t && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10, marginBottom: 14 }}>
          <StatTile label="Clips" value={String(t.clips)} sub={t.broadcasts + (t.broadcasts === 1 ? ' broadcast' : ' broadcasts')} />
          <StatTile label="Views" value={shortCount(t.views)} sub={shortCount(t.shares) + (t.shares === 1 ? ' share' : ' shares')} />
          <StatTile label="Likes" value={shortCount(t.likes)} sub={shortCount(t.opens) + (t.opens === 1 ? ' replay open' : ' replay opens')} />
          <StatTile label="Earned around clips" value={money(t.clipEarnedCents)} sub={'of ' + money(t.earnedCents) + ' live'} />
        </div>
      )}

      {t && !clips.length && (
        <div style={{ fontFamily: FONT, fontSize: 15, color: 'var(--muted)', lineHeight: 1.4, padding: '6px 0 2px' }}>
          No clips in the last {data.days} days. Type <b style={{ color: 'var(--gold-ink)' }}>!clip</b> in chat while you're live (or let viewers do it) to mark a moment. It shows up in the moments feed once the replay is public.
        </div>
      )}

      {clips.length > 0 && (
        <div style={{ overflowX: 'auto' }} data-no-swipe="true">
          <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: FONT, fontSize: 15, color: 'var(--text)', minWidth: 600 }}>
            <caption style={{ textAlign: 'left', fontFamily: MONO, fontSize: 10, color: 'var(--muted)', letterSpacing: 1, padding: '0 0 6px' }}>TOP CLIPS · MOST VIEWED FIRST</caption>
            <thead>
              <tr style={{ textAlign: 'left', fontFamily: MONO, fontSize: 10, color: 'var(--muted)', letterSpacing: .5 }}>
                <th scope="col" style={{ padding: '6px 8px 6px 0', fontWeight: 400 }}>Moment</th>
                <th scope="col" style={{ padding: 6, fontWeight: 400, textAlign: 'right' }}>Views</th>
                <th scope="col" style={{ padding: 6, fontWeight: 400, textAlign: 'right' }}>Likes</th>
                <th scope="col" style={{ padding: 6, fontWeight: 400, textAlign: 'right' }}>Shares</th>
                <th scope="col" style={{ padding: 6, fontWeight: 400, textAlign: 'right' }} title="Replay opens per 100 views">To replay</th>
                <th scope="col" style={{ padding: '6px 0 6px 6px', fontWeight: 400, textAlign: 'right' }} title="Tips, gifts, Super Chats and store orders in the 30 seconds around the moment">Earned</th>
                <th scope="col" style={{ padding: '6px 0 6px 10px', fontWeight: 400, textAlign: 'right' }}>Share</th>
              </tr>
            </thead>
            <tbody>
              {clips.slice(0, 25).map(function(c) {
                var pr = pullRate(c);
                return (
                  <tr key={c.id} data-testid="clip-row" style={{ borderTop: '1px solid rgba(var(--ink-rgb),.08)' }}>
                    <td style={{ padding: '8px 8px 8px 0', maxWidth: 260 }}>
                      <div style={{ fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{clipName(c)}</div>
                      <div style={{ fontSize: 13, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{(c.title || 'Live') + ' · ' + when(c.at)}</div>
                      <div aria-hidden="true" style={{ marginTop: 4, height: 4, borderRadius: 4, background: 'rgba(var(--ink-rgb),.08)' }}>
                        <div style={{ width: Math.max(2, Math.round(100 * c.views / maxViews)) + '%', height: '100%', borderRadius: 4, background: 'var(--gold)' }} />
                      </div>
                    </td>
                    <td style={{ padding: 6, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{shortCount(c.views)}</td>
                    <td style={{ padding: 6, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{shortCount(c.likes)}</td>
                    <td style={{ padding: 6, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{shortCount(c.shares)}</td>
                    <td style={{ padding: 6, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{pr == null ? '—' : pr + '%'}</td>
                    <td style={{ padding: '6px 0 6px 6px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: c.earnedCents ? 700 : 400 }}>{c.earnedCents ? money(c.earnedCents) : '—'}</td>
                    <td style={{ padding: '6px 0 6px 10px', textAlign: 'right' }}><ShareClip clip={c} vods={vods} bsky={bsky} addToast={addToast} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {data && data.broadcasts && data.broadcasts.length > 0 && (
        <details style={{ marginTop: 12 }}>
          <summary style={{ cursor: 'pointer', fontFamily: MONO, fontSize: 11, color: 'var(--gold-ink)', letterSpacing: .5, minHeight: 32, display: 'flex', alignItems: 'center' }}>EARNINGS BY BROADCAST ({data.broadcasts.length})</summary>
          <div style={{ display: 'grid', gap: 6, marginTop: 6 }}>
            {data.broadcasts.slice(0, 30).map(function(b) {
              return (
                <div key={b.id} data-testid="bc-row" style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'space-between', fontFamily: FONT, fontSize: 15, padding: '6px 0', borderTop: '1px solid rgba(var(--ink-rgb),.06)' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.title || 'Live'}</div>
                    <div style={{ fontSize: 13, color: 'var(--muted)' }}>{when(b.startedAt) + ' · ' + b.clips + (b.clips === 1 ? ' clip' : ' clips')}</div>
                  </div>
                  <div style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                    <div style={{ fontWeight: 700 }}>{money(b.earnedCents)}</div>
                    <div style={{ fontSize: 13, color: 'var(--muted)' }}>{'tips ' + money(b.tipCents) + ' · store ' + money(b.storeCents)}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </details>
      )}
    </section>
  );
}
