import React, { useEffect, useState } from 'react';
import { api, ui, copy } from './api.js';

// 🎵 Release links (server/lib/releaseLinks.js): one page per song between
// your ads/posts and Spotify, Apple Music and the rest. Every tap through is
// counted per ad (utm_source + utm_campaign on the link you put in the ad).
// Type what an ad cost and see the cost per tap against the 15-30¢ guide.

var MAIN = ['spotify', 'apple', 'youtube_music', 'youtube'];
var SOURCES = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['youtube', 'YouTube'], ['x', 'X'], ['email', 'Email'], ['qr', 'QR / print']];
var VERDICT = {
  good: ['✓ Good', '#1E8E4E', 'In the 15–30¢ range or better. Keep it running.'],
  watch: ['Watch it', '#B7791F', 'A bit high. Give it a day or two, or try a stronger first 2 seconds.'],
  pause: ['Pause it', '#C2334D', 'Well above 30¢. Pause this ad and try another clip.'],
};
var EMPTY = { title: '', artist: '', cover: '', links: {}, pixelId: '', slug: '' };

export default function ReleaseLinksTab(props) {
  var addToast = props.addToast || function () {};
  var [services, setServices] = useState([]);
  var [pages, setPages] = useState(null);
  var [form, setForm] = useState(null);         // { ...EMPTY, id? }
  var [more, setMore] = useState(false);
  var [err, setErr] = useState(null);
  var [busy, setBusy] = useState(false);
  var [open, setOpen] = useState(null);         // page id with stats shown
  var [stats, setStats] = useState(null);
  var [adSource, setAdSource] = useState('facebook');
  var [adName, setAdName] = useState('');
  var [spendCamp, setSpendCamp] = useState('');
  var [spendAmt, setSpendAmt] = useState('');

  function load() { return api('/creator/releases').then(function (r) { setServices(r.services); setPages(r.pages); }).catch(function (e) { addToast(e.message, 'error'); setPages([]); }); }
  useEffect(function () { load(); }, []);
  function loadStats(id) { setStats(null); api('/creator/releases/' + id + '/stats?days=30').then(setStats).catch(function (e) { addToast(e.message, 'error'); }); }

  var label = function (id) { var s = services.filter(function (x) { return x.id === id; })[0]; return s ? s.label : id; };
  var setLink = function (id, v) { setForm(function (f) { var l = Object.assign({}, f.links); l[id] = v; return Object.assign({}, f, { links: l }); }); };
  var save = function (e) {
    e.preventDefault(); setBusy(true); setErr(null);
    var body = { title: form.title, artist: form.artist, cover: form.cover, links: form.links, pixelId: form.pixelId };
    if (!form.id) body.slug = form.slug;
    (form.id ? api('/creator/releases/' + form.id, { method: 'PUT', body: body }) : api('/creator/releases', { method: 'POST', body: body }))
      .then(function (r) { setForm(null); addToast(form.id ? 'Saved' : '🎵 Your release link is ready', 'success'); load(); setOpen(r.page.id); loadStats(r.page.id); })
      .catch(function (x) { setErr({ field: x.body && x.body.field, text: x.message }); })
      .then(function () { setBusy(false); });
  };
  var del = function (p) {
    if (!window.confirm('Delete "' + p.title + '"? Its link stops working and its numbers are deleted.')) return;
    api('/creator/releases/' + p.id, { method: 'DELETE' }).then(function () { if (open === p.id) setOpen(null); load(); }).catch(function (e) { addToast(e.message, 'error'); });
  };
  var adLink = function (p) {
    var u = p.url + '?utm_source=' + encodeURIComponent(adSource);
    var c = String(adName || '').trim();
    return c ? u + '&utm_campaign=' + encodeURIComponent(c) : u;
  };
  var saveSpend = function (e) {
    e.preventDefault();
    api('/creator/releases/' + open + '/spend', { method: 'PUT', body: { campaign: spendCamp, dollars: spendAmt, days: 30 } })
      .then(function (s) { setStats(s); setSpendAmt(''); }).catch(function (x) { addToast(x.message, 'error'); });
  };

  var fieldErr = function (f) { return err && err.field === f ? <div role="alert" style={{ color: '#C2334D', fontSize: 13, marginTop: 4 }}>{err.text}</div> : null; };

  if (form) {
    var shown = more ? services.map(function (s) { return s.id; }) : MAIN;
    return (
      <div style={ui.page} data-testid="release-form">
        <div><h1 style={ui.h1}>{form.id ? 'Edit release link' : 'New release link'}</h1>
          <p style={ui.sub}>One page with your cover and a button for each app. Put this link in your ads and posts instead of a Spotify link, so you can see who taps through.</p></div>
        <form onSubmit={save} style={Object.assign({}, ui.card, { display: 'flex', flexDirection: 'column', gap: 12 })}>
          <div style={ui.grid(220)}>
            <label><span style={ui.label}>Song or release *</span><input data-testid="rl-title" style={ui.input} value={form.title} maxLength={80} onChange={function (e) { setForm(Object.assign({}, form, { title: e.target.value })); }} placeholder="Eleven Seconds" /></label>
            <label><span style={ui.label}>Artist</span><input data-testid="rl-artist" style={ui.input} value={form.artist} maxLength={60} onChange={function (e) { setForm(Object.assign({}, form, { artist: e.target.value })); }} /></label>
          </div>
          <label><span style={ui.label}>Cover picture link (https://…)</span><input data-testid="rl-cover" style={ui.input} value={form.cover} inputMode="url" onChange={function (e) { setForm(Object.assign({}, form, { cover: e.target.value })); }} placeholder="https://…/cover.jpg" />{fieldErr('cover')}</label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={ui.label}>Where to listen (paste each app’s share link)</span>
            {shown.map(function (id) {
              return <label key={id} style={{ display: 'flex', gap: 10, alignItems: 'center' }}><span style={{ minWidth: 120, fontSize: 14 }}>{label(id)}</span>
                <input data-testid={'rl-link-' + id} style={ui.input} inputMode="url" autoCapitalize="off" spellCheck={false} value={form.links[id] || ''} onChange={function (e) { setLink(id, e.target.value); }} placeholder={id === 'spotify' ? 'open.spotify.com/track/…' : ''} /></label>;
            })}
            {!more && <button type="button" style={Object.assign({}, ui.ghost, { alignSelf: 'flex-start' })} onClick={function () { setMore(true); }}>+ More apps (TIDAL, Amazon, Deezer, SoundCloud, Bandcamp…)</button>}
            {fieldErr('links')}
          </div>
          {!form.id && <label><span style={ui.label}>Link name (optional)</span><input data-testid="rl-slug" style={ui.input} value={form.slug} maxLength={40} onChange={function (e) { setForm(Object.assign({}, form, { slug: e.target.value.toLowerCase() })); }} placeholder="eleven-seconds" />
            <span style={ui.note}>Your link will be seewhylive.online/l/{form.slug || 'your-song-xxxx'}</span>{fieldErr('slug')}</label>}
          <label><span style={ui.label}>Meta Pixel ID (optional, for Facebook/Instagram ads)</span><input data-testid="rl-pixel" style={ui.input} value={form.pixelId} inputMode="numeric" onChange={function (e) { setForm(Object.assign({}, form, { pixelId: e.target.value.replace(/\D/g, '') })); }} placeholder="e.g. 123456789012345" />
            <span style={ui.note}>In Meta Events Manager → Data sources → your pixel, copy the Pixel ID. The page then reports a view and a “StreamingClick” event for each tap, so Ads Manager can optimise for people who actually tap through.</span>{fieldErr('pixelId')}</label>
          {err && !err.field && <div role="alert" style={{ color: '#C2334D' }}>{err.text}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" data-testid="rl-save" style={ui.btn} disabled={busy}>{busy ? 'Saving…' : form.id ? 'Save' : 'Create link'}</button>
            <button type="button" style={ui.ghost} onClick={function () { setForm(null); setErr(null); }}>Cancel</button>
          </div>
        </form>
      </div>
    );
  }

  var cur = open && pages && pages.filter(function (p) { return p.id === open; })[0];
  return (
    <div style={ui.page} data-testid="release-links">
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 240 }}><h1 style={ui.h1}>🎵 Release links</h1>
          <p style={ui.sub}>A page for each song, between your ads and Spotify. See how many people tap through to listen, from which ad, and what each tap cost.</p></div>
        <button type="button" data-testid="rl-new" style={ui.btn} onClick={function () { setMore(false); setErr(null); setForm(Object.assign({}, EMPTY)); }}>+ New release link</button>
      </div>

      {pages && !pages.length && (
        <div style={ui.card}><p style={{ margin: 0, lineHeight: 1.6 }}>How it works: <b>1.</b> Make a link for your song. <b>2.</b> Put it in each ad with the ad’s name (we build the link for you). <b>3.</b> After a day, type what each ad cost. You’ll see the cost per tap: aim for <b>15–30¢</b> and pause ads that stay well above it.</p></div>
      )}

      {(pages || []).map(function (p) {
        return (
          <div key={p.id} style={ui.card} data-testid="rl-page">
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              {p.cover && <img src={p.cover} alt="" width={56} height={56} style={{ borderRadius: 8, objectFit: 'cover' }} referrerPolicy="no-referrer" />}
              <div style={{ flex: 1, minWidth: 180 }}>
                <div style={{ fontWeight: 700, fontSize: 16 }}>{p.title}{p.artist ? <span style={{ fontWeight: 400, color: 'var(--muted)' }}> · {p.artist}</span> : null}</div>
                <a href={p.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13 }}>{p.url.replace(/^https?:\/\//, '')}</a>
                <div style={ui.note}>30 days: {p.views30} visits · {p.taps30} taps to listen{p.pixelId ? ' · Meta Pixel on' : ''}</div>
              </div>
              <button type="button" style={ui.ghost} onClick={function () { copy(p.url, addToast); }}>Copy</button>
              <button type="button" data-testid="rl-open" style={ui.ghost} onClick={function () { if (open === p.id) { setOpen(null); return; } setOpen(p.id); setSpendCamp(''); loadStats(p.id); }}>{open === p.id ? 'Hide numbers' : 'Numbers'}</button>
              <button type="button" style={ui.ghost} onClick={function () { setMore(true); setErr(null); setForm({ id: p.id, title: p.title, artist: p.artist, cover: p.cover, links: Object.assign({}, p.links), pixelId: p.pixelId, slug: p.slug }); }}>Edit</button>
              <button type="button" style={ui.ghost} onClick={function () { del(p); }} aria-label={'Delete ' + p.title}>Delete</button>
            </div>

            {open === p.id && cur && (
              <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 14 }} data-testid="rl-stats">
                <div style={{ borderTop: '1px solid rgba(var(--ink-rgb),.1)', paddingTop: 12 }}>
                  <div style={ui.h2}>Link for an ad or post</div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <select aria-label="Where" style={Object.assign({}, ui.input, { width: 'auto' })} value={adSource} onChange={function (e) { setAdSource(e.target.value); }}>{SOURCES.map(function (s) { return <option key={s[0]} value={s[0]}>{s[1]}</option>; })}</select>
                    <input data-testid="rl-adname" aria-label="Ad name" style={Object.assign({}, ui.input, { flex: '1 1 200px', width: 'auto' })} value={adName} maxLength={40} onChange={function (e) { setAdName(e.target.value); }} placeholder="Ad name, e.g. clip-a-chorus" />
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <input readOnly data-testid="rl-adlink" style={ui.input} value={adLink(p)} onFocus={function (e) { e.target.select(); }} aria-label="Ad link" />
                    <button type="button" style={ui.btn} onClick={function () { copy(adLink(p), addToast); }}>Copy</button>
                  </div>
                  <p style={ui.note}>Use a different ad name for each clip, so you can compare them below. Put this link as the ad’s website link.</p>
                </div>

                {!stats ? <div style={ui.note}>Loading…</div> : (
                  <>
                    <div style={ui.grid(140)}>
                      <div><div style={ui.stat}>{stats.views}</div><div style={ui.note}>visits (30 days)</div></div>
                      <div><div style={ui.stat}>{stats.taps}</div><div style={ui.note}>taps to listen</div></div>
                      <div><div style={ui.stat}>{stats.tapRate == null ? '–' : stats.tapRate + '%'}</div><div style={ui.note}>of visitors tapped</div></div>
                    </div>
                    {stats.services.length > 0 && (
                      <div><div style={ui.h2}>Taps by app</div>
                        {stats.services.map(function (s) {
                          var pct = stats.taps ? Math.round(s.taps / stats.taps * 100) : 0;
                          return <div key={s.service} style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '4px 0' }}>
                            <span style={{ minWidth: 110, fontSize: 14 }}>{s.label}</span>
                            <span aria-hidden="true" style={{ flex: 1, height: 10, borderRadius: 4, background: 'rgba(var(--ink-rgb),.08)' }}><span style={{ display: 'block', height: 10, width: pct + '%', borderRadius: 4, background: 'var(--gold)' }} /></span>
                            <span style={{ minWidth: 70, textAlign: 'right', fontSize: 14 }}>{s.taps} ({pct}%)</span></div>;
                        })}
                      </div>
                    )}
                    <div><div style={ui.h2}>By ad</div>
                      {!stats.campaigns.length ? <div style={ui.note}>No visits yet. Share the link above.</div> : (
                        <table style={ui.table} data-testid="rl-campaigns"><thead><tr style={{ textAlign: 'left', color: 'var(--muted)' }}><th>From</th><th>Ad</th><th>Visits</th><th>Taps</th><th>Tap rate</th></tr></thead>
                          <tbody>{stats.campaigns.map(function (c) {
                            return <tr key={c.source + c.campaign} style={{ borderTop: '1px solid rgba(var(--ink-rgb),.08)' }}><td>{c.source}</td><td>{c.campaign || '–'}</td><td>{c.views}</td><td>{c.taps}</td><td>{c.tapRate == null ? '–' : c.tapRate + '%'}</td></tr>;
                          })}</tbody></table>
                      )}
                    </div>
                    <div><div style={ui.h2}>Cost per tap</div>
                      <form onSubmit={saveSpend} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <select data-testid="rl-spend-camp" aria-label="Ad" style={Object.assign({}, ui.input, { width: 'auto' })} value={spendCamp} onChange={function (e) { setSpendCamp(e.target.value); }}>
                          <option value="">(no ad name)</option>
                          {Array.from(new Set(stats.campaigns.map(function (c) { return c.campaign; }).filter(Boolean))).map(function (c) { return <option key={c} value={c}>{c}</option>; })}
                        </select>
                        <input data-testid="rl-spend-amt" aria-label="Amount spent in dollars" style={Object.assign({}, ui.input, { width: 140 })} inputMode="decimal" value={spendAmt} onChange={function (e) { setSpendAmt(e.target.value); }} placeholder="Spent, e.g. 12.50" />
                        <button type="submit" data-testid="rl-spend-save" style={ui.btn} disabled={!spendAmt}>Save</button>
                      </form>
                      <p style={ui.note}>Copy the amount spent from Meta Ads Manager (or any ad tool) for that ad.</p>
                      {stats.spend.map(function (s) {
                        var v = s.costPerTap && VERDICT[s.costPerTap.verdict];
                        return <div key={s.campaign} data-testid="rl-cpt" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '8px 0', borderTop: '1px solid rgba(var(--ink-rgb),.08)' }}>
                          <b style={{ minWidth: 120 }}>{s.campaign || '(no ad name)'}</b>
                          <span>${s.dollars.toFixed(2)} ÷ {s.taps} taps</span>
                          {s.costPerTap ? <span style={{ fontWeight: 800, fontSize: 18 }}>= {s.costPerTap.cents}¢ per tap</span> : <span style={ui.note}>no taps yet</span>}
                          {v && <span style={{ fontWeight: 700, color: v[1], border: '1px solid ' + v[1], borderRadius: 999, padding: '2px 10px' }}>{v[0]}</span>}
                          {v && <span style={ui.note}>{v[2]}</span>}
                        </div>;
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}
      <p style={ui.note}>Counts skip link-preview bots and the same person tapping twice within 30 minutes. No visitor details are kept.</p>
    </div>
  );
}
