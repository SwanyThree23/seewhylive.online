import React, { useState, useEffect } from 'react';
import BottomSheet from './BottomSheet.jsx';

// 🎬 Shorts plan for one of the creator's own Music Studio songs:
//  • Plan: an ORIGINAL shot list from a format they describe in their own words,
//    featuring only people they choose (server: lib/shortsPlan.js).
//  • Get paid: how song royalties under Shorts work, in plain words.
//  • 30 days: a posting tracker (this device), because volume and consistency matter.
// Nothing here downloads, reposts or face-swaps anyone else's video.

var PLATFORMS = [
  { id: 'youtube', label: 'YouTube Shorts' },
  { id: 'instagram', label: 'Instagram Reels' },
  { id: 'facebook', label: 'Facebook Reels' },
  { id: 'tiktok', label: 'TikTok' },
];

function auth(extra) {
  var tok = localStorage.getItem('sw_token') || '';
  return Object.assign(tok ? { Authorization: 'Bearer ' + tok } : {}, extra || {});
}

var ui = {
  tab: function(on) { return { flex: 1, minHeight: 40, borderRadius: 10, border: '1px solid ' + (on ? 'var(--gold)' : 'var(--dim)'), background: on ? 'rgba(var(--gold-rgb),.15)' : 'transparent', color: on ? 'var(--gold-ink)' : 'var(--muted)', fontWeight: 700, fontSize: 13, cursor: 'pointer' }; },
  input: { width: '100%', boxSizing: 'border-box', background: 'var(--bg)', border: '1px solid var(--dim)', borderRadius: 10, padding: '10px 12px', color: 'var(--text)', fontSize: 14, fontFamily: 'inherit' },
  label: { fontSize: 12, fontWeight: 700, color: 'var(--muted)', margin: '12px 0 6px' },
  btn: { width: '100%', minHeight: 46, borderRadius: 12, border: 'none', background: 'var(--gold)', color: 'var(--on-gold)', fontWeight: 800, fontSize: 15, cursor: 'pointer' },
  ghost: { minHeight: 36, borderRadius: 10, border: '1px solid var(--dim)', background: 'transparent', color: 'var(--text)', fontSize: 13, padding: '0 12px', cursor: 'pointer' },
  note: { fontSize: 13, color: 'var(--muted)', lineHeight: 1.55 },
  card: { background: 'rgba(var(--surf-rgb),.7)', border: '1px solid var(--dim)', borderRadius: 12, padding: 12 },
};

function fmt(s) { return '0:' + String(s).padStart(2, '0'); }

function PlanView(props) {
  var p = props.plan;
  var copy = function() {
    var txt = p.caption + (p.hashtags && p.hashtags.length ? '\n\n' + p.hashtags.map(function(h) { return '#' + h; }).join(' ') : '');
    if (navigator.clipboard) navigator.clipboard.writeText(txt).then(function() { props.toast && props.toast('Caption copied', 'success'); });
  };
  return (
    <div data-testid="shorts-plan" style={Object.assign({}, ui.card, { display: 'flex', flexDirection: 'column', gap: 10 })}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)', flex: 1 }}>{p.title}</div>
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>{p.seconds} s</div>
      </div>
      {p.hook && <div style={{ fontSize: 13, color: 'var(--text)' }}><b>Hook (first 2 s):</b> {p.hook}</div>}
      {/* Timeline: each shot as a bar across the length, with the song's hook marked */}
      <div aria-hidden="true" style={{ position: 'relative', height: 10, borderRadius: 5, background: 'var(--dim)' }}>
        {p.shots.map(function(s, i) {
          return <div key={i} style={{ position: 'absolute', top: 0, bottom: 0, left: (s.from / p.seconds * 100) + '%', width: Math.max(1, (s.to - s.from) / p.seconds * 100) + '%', background: i % 2 ? 'var(--gold)' : 'rgba(var(--gold-rgb),.55)', borderRight: '2px solid var(--bg)' }} />;
        })}
        <div title="Song hook" style={{ position: 'absolute', top: -4, bottom: -4, width: 3, borderRadius: 2, left: 'calc(' + (p.songCue / p.seconds * 100) + '% - 1px)', background: 'var(--text)' }} />
      </div>
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>🎵 Your song's hook hits at {fmt(p.songCue)}</div>
      <ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {p.shots.map(function(s, i) {
          return (
            <li key={i} style={{ fontSize: 13, color: 'var(--text)', lineHeight: 1.45 }}>
              <b>{fmt(s.from)}–{fmt(s.to)}</b>{s.who && s.who !== 'nobody' ? ' · ' + s.who : ''}: {s.what}
              {s.text && <div style={{ fontSize: 12, color: 'var(--muted)' }}>On screen: “{s.text}”</div>}
            </li>
          );
        })}
      </ol>
      {p.caption && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div style={{ flex: 1, fontSize: 13, color: 'var(--text)' }}>{p.caption} <span style={{ color: 'var(--muted)' }}>{(p.hashtags || []).map(function(h) { return '#' + h; }).join(' ')}</span></div>
          <button type="button" style={ui.ghost} onClick={copy}>Copy</button>
        </div>
      )}
      {props.onDelete && <button type="button" style={Object.assign({}, ui.ghost, { alignSelf: 'flex-start', color: 'var(--muted)' })} onClick={props.onDelete}>Delete plan</button>}
    </div>
  );
}

function PlanTab(props) {
  var [format, setFormat] = useState('');
  var [people, setPeople] = useState([{ name: '', look: '' }]);
  var [consent, setConsent] = useState(false);
  var [busy, setBusy] = useState(false);
  var [plans, setPlans] = useState([]);
  var trackId = props.track.serverId;

  useEffect(function() {
    fetch('/api/remix/studio/shorts?track=' + encodeURIComponent(trackId), { headers: auth() }).then(function(r) { return r.ok ? r.json() : { plans: [] }; })
      .then(function(d) { setPlans(d.plans || []); }).catch(function() {});
  }, [trackId]);

  var named = people.filter(function(p) { return p.name.trim(); });
  var make = function() {
    if (format.trim().length < 10) { props.toast && props.toast('Describe the format in a sentence or two', 'error'); return; }
    if (named.length && !consent) { props.toast && props.toast('Tick the box about who is in it first', 'error'); return; }
    setBusy(true);
    fetch('/api/remix/studio/shorts', { method: 'POST', headers: auth({ 'Content-Type': 'application/json' }), body: JSON.stringify({ trackId: trackId, format: format, people: named, consent: consent }) })
      .then(function(r) { return r.json().catch(function() { return {}; }).then(function(d) { return { ok: r.ok, d: d }; }); })
      .then(function(x) {
        setBusy(false);
        if (!x.ok) { props.toast && props.toast(x.d.error || 'Couldn’t make the plan. Try again.', 'error'); return; }
        setPlans(function(ps) { return [x.d].concat(ps); });
      }, function() { setBusy(false); props.toast && props.toast('Couldn’t reach the server. Try again.', 'error'); });
  };
  var del = function(id) {
    fetch('/api/remix/studio/shorts/' + encodeURIComponent(id), { method: 'DELETE', headers: auth() }).catch(function() {});
    setPlans(function(ps) { return ps.filter(function(p) { return p.id !== id; }); });
  };
  var setPerson = function(i, k, v) { setPeople(function(ps) { return ps.map(function(p, j) { return j === i ? Object.assign({}, p, (function() { var o = {}; o[k] = v; return o; })()) : p; }); }); };

  return (
    <div>
      <p style={ui.note}>Seen a <b>kind</b> of short that keeps doing well? Describe it in your own words and get an <b>original</b> plan for your song, with your own people. Make your own version; don't download or repost someone else's video.</p>
      <div style={ui.label}>The format</div>
      <textarea data-testid="shorts-format" rows={3} value={format} maxLength={600} onChange={function(e) { setFormat(e.target.value); }} style={ui.input}
        placeholder="e.g. Someone sings quietly in a car, the beat drops at 5 seconds, and a friend joins in on sax at the end" />
      <div style={ui.label}>Who's in it (optional, up to 4)</div>
      {people.map(function(p, i) {
        return (
          <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
            <input data-testid={'shorts-name-' + i} value={p.name} maxLength={40} placeholder="Name" onChange={function(e) { setPerson(i, 'name', e.target.value); }} style={Object.assign({}, ui.input, { flex: '0 0 34%' })} />
            <input data-testid={'shorts-look-' + i} value={p.look} maxLength={160} placeholder="Role or look (e.g. singer, red jacket)" onChange={function(e) { setPerson(i, 'look', e.target.value); }} style={ui.input} />
          </div>
        );
      })}
      {people.length < 4 && <button type="button" style={ui.ghost} onClick={function() { setPeople(function(ps) { return ps.concat([{ name: '', look: '' }]); }); }}>+ Add person</button>}
      {named.length > 0 && (
        <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', margin: '12px 0 0', fontSize: 13, color: 'var(--text)', lineHeight: 1.45 }}>
          <input data-testid="shorts-consent" type="checkbox" checked={consent} onChange={function(e) { setConsent(e.target.checked); }} style={{ width: 20, height: 20, flex: '0 0 20px' }} />
          Everyone listed is me, my own made-up character, or someone who said yes to being in it.
        </label>
      )}
      <div style={{ height: 12 }} />
      <button type="button" data-testid="shorts-make" style={Object.assign({}, ui.btn, busy ? { opacity: .6 } : {})} disabled={busy} onClick={make}>{busy ? 'Planning…' : '🎬 Make a plan'}</button>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 14 }}>
        {plans.map(function(p) { return <PlanView key={p.id} plan={p} toast={props.toast} onDelete={function() { del(p.id); }} />; })}
      </div>
    </div>
  );
}

function PaidTab() {
  var steps = [
    ['Use your own song', 'Only music you own, or have the rights to, can earn you royalties. A song you made here counts. Check your music distributor’s rules on AI-made music before you send it.'],
    ['Send it to a distributor with Content ID', 'A music distributor puts your song on streaming services. Pick one that offers YouTube Content ID, so YouTube can recognise your song wherever it’s used.'],
    ['Wait for it to show up', 'Once it’s live, your song can be found in YouTube’s sound picker. That can take a few days to a few weeks.'],
    ['Add it to your Shorts', 'Add your song as the Short’s sound, so the song is linked under the Short.'],
    ['How you earn', 'Not monetised yet? You can still earn music royalties when your song is used. Monetised? You can also get your share of Shorts ad money.'],
    ['Only claim what’s yours', 'Never register music you don’t own, or a song that uses someone else’s beat or samples without permission.'],
  ];
  return (
    <div data-testid="shorts-paid">
      <ol style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {steps.map(function(s, i) { return <li key={i} style={{ fontSize: 14, color: 'var(--text)', lineHeight: 1.5 }}><b>{s[0]}.</b> <span style={{ color: 'var(--muted)' }}>{s[1]}</span></li>; })}
      </ol>
      <p style={Object.assign({}, ui.note, { marginTop: 12 })}>Payouts and rules come from YouTube and your distributor, not from SeeWhy LIVE. Check their current terms.</p>
    </div>
  );
}

function DaysTab(props) {
  var key = 'sw_shorts_days_' + props.track.serverId;
  var load = function() { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; } };
  var [st, setSt] = useState(load);
  var save = function(n) { setSt(n); try { localStorage.setItem(key, JSON.stringify(n)); } catch (e) {} };
  if (!st) {
    return (
      <div>
        <p style={ui.note}>Post one short a day for 30 days: steady posting gives a format more chances to take off. Tick each platform as you post. This list stays on this device.</p>
        <button type="button" data-testid="shorts-start" style={ui.btn} onClick={function() { save({ start: new Date().toISOString().slice(0, 10), done: {} }); }}>Start my 30 days</button>
      </div>
    );
  }
  var start = new Date(st.start + 'T00:00:00');
  var today = Math.floor((Date.now() - start.getTime()) / 86400000);
  var posted = function(d) { return PLATFORMS.some(function(p) { return st.done[d + ':' + p.id]; }); };
  var streak = 0; for (var d = Math.min(today, 29); d >= 0 && posted(d); d--) streak++;
  var total = Object.keys(st.done).filter(function(k) { return st.done[k]; }).length;
  var toggle = function(d, p) { var done = Object.assign({}, st.done); done[d + ':' + p] = !done[d + ':' + p]; save({ start: st.start, done: done }); };
  var day = Math.max(0, Math.min(29, today));
  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        {[['Day', today > 29 ? 'Done' : (day + 1) + ' of 30'], ['Streak', streak + (streak === 1 ? ' day' : ' days')], ['Posts', String(total)]].map(function(x) {
          return <div key={x[0]} style={Object.assign({}, ui.card, { flex: 1, textAlign: 'center', padding: 10 })}><div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700 }}>{x[0]}</div><div data-testid={'shorts-' + x[0].toLowerCase()} style={{ fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>{x[1]}</div></div>;
        })}
      </div>
      <div style={ui.label}>Today: I posted on</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {PLATFORMS.map(function(p) {
          var on = !!st.done[day + ':' + p.id];
          return <button key={p.id} type="button" data-testid={'shorts-today-' + p.id} aria-pressed={on} onClick={function() { toggle(day, p.id); }} style={Object.assign({}, ui.ghost, on ? { background: 'rgba(var(--gold-rgb),.18)', borderColor: 'var(--gold)', fontWeight: 700 } : {})}>{on ? '✓ ' : ''}{p.label}</button>;
        })}
      </div>
      <div style={ui.label}>Your 30 days</div>
      <div role="list" style={{ display: 'grid', gridTemplateColumns: 'repeat(10, 1fr)', gap: 4 }}>
        {Array.from({ length: 30 }).map(function(_, i) {
          var ok = posted(i);
          return <div role="listitem" key={i} aria-label={'Day ' + (i + 1) + (ok ? ': posted' : '')} style={{ aspectRatio: '1', borderRadius: 6, fontSize: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', background: ok ? 'var(--gold)' : 'transparent', color: ok ? 'var(--on-gold)' : 'var(--muted)', border: '1px solid ' + (i === day ? 'var(--text)' : 'var(--dim)') }}>{ok ? '✓' : i + 1}</div>;
        })}
      </div>
      <button type="button" style={Object.assign({}, ui.ghost, { marginTop: 12, color: 'var(--muted)' })} onClick={function() { if (window.confirm('Start your 30 days again from today?')) save({ start: new Date().toISOString().slice(0, 10), done: {} }); }}>Start over</button>
    </div>
  );
}

export default function ShortsPlanSheet(props) {
  var [tab, setTab] = useState('plan');
  return (
    <BottomSheet open={true} onClose={props.onClose} title={'🎬 Shorts for “' + props.track.title + '”'}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
        {[['plan', 'Plan'], ['paid', 'Get paid'], ['days', '30 days']].map(function(t) {
          return <button key={t[0]} type="button" data-testid={'shorts-tab-' + t[0]} style={ui.tab(tab === t[0])} onClick={function() { setTab(t[0]); }}>{t[1]}</button>;
        })}
      </div>
      {tab === 'plan' && <PlanTab track={props.track} toast={props.toast} />}
      {tab === 'paid' && <PaidTab />}
      {tab === 'days' && <DaysTab track={props.track} />}
    </BottomSheet>
  );
}
