import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { API_BASE, ensureMediaToken, authHeaders } from '@/lib/ingestApi';
import { timeAgo, groupNote, TONE, feedIsQuiet } from '@/lib/relayFeed';

// Crew-only platform alerts for the Control Room: open trouble grouped by
// platform, then one recovery line per incident (GET /api/relay-alerts).
var COND = 'Barlow Condensed, sans-serif';
var MONO = 'DM Mono, monospace';

export default function RelayAlertFeed(props) {
  var [now, setNow] = useState(Date.now());
  useEffect(function () { var t = setInterval(function () { setNow(Date.now()); }, 15000); return function () { clearInterval(t); }; }, []);
  var q = useQuery({
    queryKey: ['relayAlerts', props.userId],
    queryFn: function () {
      return ensureMediaToken()
        .then(function () { return fetch(API_BASE + '/relay-alerts', { headers: authHeaders(), cache: 'no-store' }); })
        .then(function (r) { if (!r.ok) throw new Error('error ' + r.status); return r.json(); });
    },
    enabled: !!props.userId,
    refetchInterval: function (query) {
      var d = query && query.state ? query.state.data : query;
      return d && d.open && d.open.length ? 5000 : 15000;
    },
    refetchIntervalInBackground: false,
  });
  var feed = q.data;
  return (
    <section data-testid="relay-alert-feed" aria-label="Platform alerts" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, padding: 14, fontFamily: COND, color: '#fff' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
        <div style={{ fontWeight: 800, fontSize: 15, letterSpacing: '0.04em' }}>Platform alerts</div>
        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em' }}>🔒 CREW ONLY</div>
      </div>

      {q.isError && <div role="alert" style={{ fontSize: 13, color: '#E8A33A' }}>Couldn’t load alerts. Retrying…</div>}
      {feed && feedIsQuiet(feed) && (
        <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)' }}>All quiet. If a platform drops, it shows up here for you and your co-hosts only. Viewers never see it.</div>
      )}

      {feed && feed.open.map(function (inc) {
        var tone = TONE[inc.state] || TONE.recovering;
        return (
          <div key={inc.roomId} data-testid="relay-incident" data-state={inc.state} role="status"
            style={{ background: tone.bg, border: '1px solid ' + tone.border, borderRadius: 10, padding: '10px 12px', marginBottom: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
              <span style={{ fontWeight: 800, fontSize: 13, color: tone.color, letterSpacing: '0.06em' }}>{tone.label.toUpperCase()}</span>
              <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)' }}>started {timeAgo(inc.startedAt, now)}</span>
            </div>
            <div style={{ fontSize: 14, marginTop: 4, lineHeight: 1.3 }}>{inc.text}</div>
            {inc.groups.length > 0 && (
              <div style={{ marginTop: 8, display: 'grid', gap: 4 }}>
                {inc.groups.map(function (g) {
                  return (
                    <div key={g.platform} data-testid="relay-group" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, paddingTop: 4, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                      <span>{g.name}</span>
                      <span style={{ fontFamily: MONO, fontSize: 12, color: tone.color }}>{groupNote(g, inc.state)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      {feed && feed.recent.length > 0 && (
        <div style={{ display: 'grid', gap: 2 }}>
          {feed.recent.map(function (it) {
            return (
              <div key={it.roomId + ':' + it.at} data-testid="relay-recovered" style={{ display: 'flex', gap: 8, alignItems: 'baseline', fontSize: 13, padding: '5px 0' }}>
                <span aria-hidden="true" style={{ color: TONE.recovered.color }}>✓</span>
                <span style={{ flex: 1, minWidth: 0, color: 'rgba(255,255,255,0.8)' }}>{it.text}</span>
                <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', whiteSpace: 'nowrap' }}>{timeAgo(it.at, now)}</span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
