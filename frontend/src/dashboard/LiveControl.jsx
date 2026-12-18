/* Live Control: a 12-column grid of cards for running a broadcast as a team.
   Show or hide cards with "Customize"; the choice is kept per workspace in
   this browser. Actions appear only for roles allowed to use them; the
   server checks again (server/routes/workspaces.js). */
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { api, ui } from '../components/growth/api.js';
import {
  can, errorText, fmtDuration, activityText, layoutKey, readLayout, toggleCard, visibleCards, CARDS, DEST_STATE, ROLE_LABEL,
} from './model.js';

var TONE = {
  good: { bg: 'rgba(0,160,80,.12)', fg: '#127A43' },
  warn: { bg: 'rgba(232,163,58,.16)', fg: '#9A5E00' },
  wait: { bg: 'rgba(var(--ink-rgb),.07)', fg: 'var(--muted)' },
  off: { bg: 'rgba(var(--ink-rgb),.05)', fg: 'var(--muted)' },
};

function timeAgo(v) {
  var t = typeof v === 'number' ? v : Date.parse(v);
  var s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  return Math.floor(s / 86400) + 'd ago';
}

/* Viewers per minute: one series, a 2px line over a light area, a hover
   readout, and the numbers as text for screen readers. */
export function ViewerChart(props) {
  var samples = props.samples || [];
  var [hover, setHover] = useState(null);
  var W = 600, H = 140, PAD = 4;
  if (samples.length < 2) return <p style={ui.note}>The graph fills in after the first two minutes on air.</p>;
  var max = Math.max(1, Math.max.apply(null, samples.map(function (s) { return s.viewers; })));
  var x = function (i) { return PAD + (i / (samples.length - 1)) * (W - PAD * 2); };
  var y = function (v) { return H - PAD - (v / max) * (H - PAD * 2); };
  var line = samples.map(function (s, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(s.viewers).toFixed(1); }).join(' ');
  var area = line + ' L' + x(samples.length - 1).toFixed(1) + ' ' + (H - PAD) + ' L' + x(0).toFixed(1) + ' ' + (H - PAD) + ' Z';
  var h = hover == null ? null : samples[hover];
  function onMove(e) {
    var r = e.currentTarget.getBoundingClientRect();
    var i = Math.round(((e.clientX - r.left) / r.width) * (samples.length - 1));
    setHover(Math.max(0, Math.min(samples.length - 1, i)));
  }
  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={'0 0 ' + W + ' ' + H} width="100%" height={H} preserveAspectRatio="none" role="img"
        aria-label={'Viewers per minute, ' + samples.length + ' minutes, peak ' + max + ', now ' + samples[samples.length - 1].viewers}
        onMouseMove={onMove} onMouseLeave={function () { setHover(null); }} style={{ display: 'block', cursor: 'crosshair' }}>
        <line x1={PAD} x2={W - PAD} y1={H - PAD} y2={H - PAD} stroke="rgba(var(--ink-rgb),.12)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <path d={area} fill="rgba(var(--gold-rgb),.14)" />
        <path d={line} fill="none" stroke="var(--gold)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        {h && <line x1={x(hover)} x2={x(hover)} y1={PAD} y2={H - PAD} stroke="rgba(var(--ink-rgb),.35)" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
      </svg>
      {h && (
        <div style={{ position: 'absolute', top: 0, left: (hover / (samples.length - 1)) * 100 + '%', transform: 'translateX(' + (hover > samples.length / 2 ? '-105%' : '5%') + ')',
          background: 'var(--card)', border: '1px solid rgba(var(--ink-rgb),.12)', borderRadius: 8, padding: '4px 8px', fontSize: 12, pointerEvents: 'none', whiteSpace: 'nowrap', boxShadow: 'var(--shadow)' }}>
          <strong>{h.viewers}</strong> watching · minute {h.minute + 1}
        </div>
      )}
      <div style={Object.assign({}, ui.note, { display: 'flex', justifyContent: 'space-between', marginTop: 4 })}>
        <span>{samples.length} min ago</span><span>Busiest minute {max}</span><span>Now</span>
      </div>
    </div>
  );
}

export function ActivityFeed(props) {
  var slug = props.slug;
  var [entries, setEntries] = useState(null);
  var [more, setMore] = useState(false);
  var [error, setError] = useState(null);
  var limit = props.limit || 15;
  var load = useCallback(function (before) {
    var q = '?limit=' + limit + (before ? '&before=' + before : '');
    return api('/w/' + slug + '/activity' + q).then(function (r) {
      setEntries(function (prev) { return before ? (prev || []).concat(r.entries) : r.entries; });
      setMore(r.entries.length === limit);
    }, setError);
  }, [slug, limit]);
  useEffect(function () { load(); }, [load, props.refreshKey]);
  if (error) return <p style={ui.note}>{errorText(error)}</p>;
  if (!entries) return <p style={ui.note}>Loading…</p>;
  if (!entries.length) return <p style={ui.note}>Nothing yet. Invites, role changes and live actions show up here.</p>;
  return (
    <div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {entries.map(function (e) {
          return (
            <li key={e.id} style={{ display: 'flex', gap: 10, padding: '8px 0', borderTop: '1px solid rgba(var(--ink-rgb),.07)', fontSize: 14, alignItems: 'baseline' }}>
              <span style={{ flex: 1 }}>{activityText(e)}</span>
              <time dateTime={e.created_at} style={Object.assign({}, ui.note, { whiteSpace: 'nowrap' })}>{timeAgo(e.created_at)}</time>
            </li>
          );
        })}
      </ul>
      {more && <button style={Object.assign({}, ui.ghost, { marginTop: 8, minHeight: 36, padding: '6px 12px', fontSize: 13 })} onClick={function () { load(entries[entries.length - 1].id); }}>Load older</button>}
    </div>
  );
}

function Card(props) {
  return (
    <section aria-labelledby={'card-' + props.id} className={'sw-lc-card sw-lc-' + props.span} style={Object.assign({}, ui.card, { minWidth: 0 })}>
      <h2 id={'card-' + props.id} style={ui.h2}>{props.title}</h2>
      {props.children}
    </section>
  );
}

export default function LiveControl(props) {
  var me = props.me; var slug = props.slug; var perms = me.permissions;
  var [live, setLive] = useState(null);
  var [error, setError] = useState(null);
  var [busy, setBusy] = useState('');
  var [customizing, setCustomizing] = useState(false);
  var [feedKey, setFeedKey] = useState(0);
  var [layout, setLayout] = useState(function () {
    try { return readLayout(localStorage.getItem(layoutKey(slug))); } catch (e) { return { hidden: [] }; }
  });
  var [now, setNow] = useState(Date.now());
  var mounted = useRef(true);

  var load = useCallback(function () {
    return api('/w/' + slug + '/live').then(function (r) { if (mounted.current) { setLive(r); setError(null); } }, function (e) { if (mounted.current) setError(e); });
  }, [slug]);

  useEffect(function () {
    mounted.current = true;
    load();
    var t = setInterval(load, 10000);
    var c = setInterval(function () { setNow(Date.now()); }, 1000);
    return function () { mounted.current = false; clearInterval(t); clearInterval(c); };
  }, [load]);

  function saveLayout(next) {
    setLayout(next);
    try { localStorage.setItem(layoutKey(slug), JSON.stringify(next)); } catch (e) {}
  }

  function destAction(room, d, kind) {
    var name = d.label || d.platform || 'this destination';
    if (kind === 'stop' && !window.confirm('Stop streaming to ' + name + '? The other destinations keep going.')) return;
    setBusy(d.id); setError(null);
    var path = '/w/' + slug + '/live/' + room.roomId + '/destinations/' + encodeURIComponent(d.id) + (kind === 'retry' ? '/retry' : '');
    api(path, { method: kind === 'retry' ? 'POST' : 'DELETE' }).then(function () {
      props.say(kind === 'retry' ? 'Restarting ' + name : 'Stopped ' + name);
      setFeedKey(feedKey + 1);
      return load();
    }, setError).then(function () { setBusy(''); });
  }

  var rooms = (live && live.rooms) || [];
  var room = rooms[0] || null;
  var canControl = !!(live && live.canControl);
  var cards = visibleCards(layout);

  var body = {
    status: room ? (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ background: '#FF1A3C', color: '#fff', fontWeight: 800, fontSize: 12, padding: '3px 8px', borderRadius: 6, letterSpacing: '.06em' }}>LIVE</span>
          <strong style={{ fontSize: 18 }}>{room.title || 'Untitled broadcast'}</strong>
          {rooms.length > 1 && <span style={ui.note}>+{rooms.length - 1} more live</span>}
        </div>
        <div style={ui.grid(120)}>
          <div><div style={ui.note}>On air</div><div style={ui.stat}>{fmtDuration((now - room.startedAt) / 1000)}</div></div>
          <div><div style={ui.note}>Watching now</div><div style={ui.stat}>{room.watchingNow}</div></div>
          <div><div style={ui.note}>Peak</div><div style={ui.stat}>{room.peakViewers}</div></div>
          <div><div style={ui.note}>Destinations</div><div style={ui.stat}>{(room.destinations || []).filter(function (d) { return d.state === 'live'; }).length}/{(room.destinations || []).length}</div></div>
        </div>
      </div>
    ) : (
      <div>
        <p style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Offline</p>
        <p style={ui.note}>When this workspace goes live, the broadcast shows here with its viewers and destinations. Updates every 10 seconds.</p>
      </div>
    ),
    actions: (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {room && can(perms, 'broadcast.control')
          ? <a href="/?produce=1" data-testid="produce-show" style={Object.assign({}, ui.btn, { display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', boxSizing: 'border-box' })}>🎛 Produce this show</a>
          : <a href="/" style={Object.assign({}, ui.btn, { display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', boxSizing: 'border-box' })}>Open the studio</a>}
        <button style={ui.ghost} onClick={function () { load(); setFeedKey(feedKey + 1); }}>Refresh now</button>
        {can(perms, 'members.invite') && <a href={'/dashboard/' + slug + '/team'} style={Object.assign({}, ui.ghost, { display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', boxSizing: 'border-box' })}>Invite a teammate</a>}
        <p style={ui.note}>
          {can(perms, 'broadcast.control')
            ? 'As ' + ROLE_LABEL[me.role].toLowerCase() + ' you can stop or restart destinations here. Produce this show opens the live room with co-host controls (stage, chat, polls, guests) while you stay off camera and out of the viewers’ guest list.'
            : can(perms, 'chat.moderate')
              ? 'Moderators watch along here. Destination controls are for editors and up.'
              : 'You have read-only access. Editors and up can control the broadcast.'}
        </p>
      </div>
    ),
    viewers: room ? <ViewerChart samples={room.samples} /> : <p style={ui.note}>No broadcast right now.</p>,
    destinations: !room ? <p style={ui.note}>Restreams to other platforms appear here while you’re live.</p>
      : !(room.destinations || []).length ? <p style={ui.note}>This broadcast isn’t restreaming anywhere. Add destinations from the studio while live.</p>
      : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {room.destinations.map(function (d) {
            var st = DEST_STATE[d.state] || DEST_STATE.stopped;
            var tone = TONE[st.tone];
            return (
              <li key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0', borderTop: '1px solid rgba(var(--ink-rgb),.07)', flexWrap: 'wrap' }}>
                <span style={{ flex: 1, minWidth: 110 }}>
                  <strong style={{ fontSize: 14 }}>{d.label || d.platform || 'Destination'}</strong>
                  <span style={Object.assign({}, ui.note, { display: 'block' })}>{d.orientation === 'portrait' ? 'Portrait 9:16' : 'Landscape 16:9'}{d.restarts ? ' · ' + d.restarts + ' reconnects' : ''}</span>
                </span>
                <span style={{ fontSize: 12, fontWeight: 600, padding: '3px 8px', borderRadius: 999, background: tone.bg, color: tone.fg }}>{st.label}</span>
                {canControl && d.state !== 'stopped' && <button disabled={busy === d.id} style={Object.assign({}, ui.ghost, { minHeight: 34, padding: '4px 10px', fontSize: 13 })} onClick={function () { destAction(room, d, 'stop'); }}>Stop</button>}
                {canControl && d.state === 'stopped' && <button disabled={busy === d.id} style={Object.assign({}, ui.ghost, { minHeight: 34, padding: '4px 10px', fontSize: 13 })} onClick={function () { destAction(room, d, 'retry'); }}>Restart</button>}
              </li>
            );
          })}
        </ul>
      ),
    activity: <ActivityFeed slug={slug} limit={10} refreshKey={feedKey} />,
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <style>{'.sw-lc-grid{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:14px;align-items:start}.sw-lc-4{grid-column:span 4}.sw-lc-8{grid-column:span 8}.sw-lc-12{grid-column:span 12}@media (max-width:900px){.sw-lc-4,.sw-lc-8,.sw-lc-12{grid-column:span 12}}'}</style>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 200 }}><h1 style={ui.h1}>Live Control</h1><p style={ui.sub}>Run the broadcast together: what’s on air, who’s watching, and where it’s going.</p></div>
        <button style={ui.ghost} aria-expanded={customizing} onClick={function () { setCustomizing(!customizing); }}>{customizing ? 'Done' : 'Customize'}</button>
      </div>
      {customizing && (
        <fieldset style={Object.assign({}, ui.card, { margin: 0 })}>
          <legend style={Object.assign({}, ui.label, { padding: '0 4px' })}>Show these cards</legend>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {CARDS.map(function (c) {
              var on = layout.hidden.indexOf(c.id) === -1;
              return (
                <label key={c.id} style={Object.assign({}, ui.pill(on), { display: 'inline-flex', alignItems: 'center', gap: 6 })}>
                  <input type="checkbox" checked={on} onChange={function () { saveLayout(toggleCard(layout, c.id)); }} />{c.title}
                </label>
              );
            })}
          </div>
          <p style={Object.assign({}, ui.note, { marginTop: 8 })}>Saved in this browser for this workspace.</p>
        </fieldset>
      )}
      {error && <p role="alert" style={{ color: '#C0392B', fontSize: 13, margin: 0 }}>{errorText(error)}</p>}
      {!live && !error ? <p style={ui.sub}>Loading…</p> : (
        cards.length ? (
          <div className="sw-lc-grid">
            {cards.map(function (c) { return <Card key={c.id} id={c.id} span={c.span} title={c.title}>{body[c.id]}</Card>; })}
          </div>
        ) : <p style={ui.note}>All cards are hidden. Use Customize to bring them back.</p>
      )}
    </div>
  );
}
