import React, { useState, useEffect, useRef } from 'react';
import AddToNotebook, { remixApi } from './AddToNotebook.jsx';
import StoryBibleStudio from './StoryBibleStudio.jsx';
import { StylePicker, CostMeter, ComicPage, renderPage, STYLE_INFO, StyleCard, cardSummary } from './ComicExtras.jsx';
import TemplatePicker from './TemplatePicker.jsx';
import VoiceTypeButton, { appendText } from './VoiceTypeButton.jsx';
import { ensureMotion, shake } from '../motion.js';
import ShowNotebook from './ShowNotebook.jsx';
import { parseStoryboard } from '../storyboard.js';
import CustomisePodcastSheet from './CustomisePodcastSheet.jsx';

// Remix Studio: every show you host is transcribed automatically and saved
// here (only you can see it). Turn a show into a podcast episode you can
// listen to, a song, a mini drama, a study guide, social posts or a clean
// transcript, or ask it questions. Server: /api/remix (lib/showRemix.js).

var FONT = "Inter,'DM Sans',system-ui,sans-serif";
var KINDS = [
  { id: 'podcast', icon: '🎧', label: 'Podcast', blurb: 'Two AI hosts talk through your show. Listen to it too.' },
  { id: 'song', icon: '🎵', label: 'Song', blurb: 'Lyrics and a style from the show\u2019s mood and lines, then the song itself.' },
  { id: 'drama', icon: '🎭', label: 'Mini drama', blurb: 'A 3-scene script inspired by your show.' },
  { id: 'notes', icon: '📒', label: 'Study guide', blurb: 'Summary, key points, chapters, quotes and FAQ.' },
  { id: 'storyboard', icon: '🖼', label: 'Comic storyboard', blurb: '6 comic panels: scene, caption, speech bubbles and a picture prompt for each.' },
  { id: 'posts', icon: '📣', label: 'Social posts', blurb: 'Posts for X, Bluesky, Instagram and YouTube, plus clip ideas.' },
  { id: 'clean', icon: '🧹', label: 'Clean transcript', blurb: 'No filler words, proper punctuation, paragraphs.' },
];

// After every show: what's made automatically (PUT /api/remix/auto).
function AutoRemix(props) {
  var [cfg, setCfg] = useState(null);
  var [saving, setSaving] = useState(false);
  useEffect(function () { api('/auto').then(setCfg).catch(function () {}); }, []);
  if (!cfg) return null;
  var save = function (next) {
    setSaving(true);
    api('/auto', { method: 'PUT', body: next }).then(function (j) { setCfg(j); props.addToast(j.kinds.length ? 'Saved. After each show we\u2019ll make: ' + j.kinds.map(function (k) { return (KINDS.filter(function (x) { return x.id === k; })[0] || {}).label; }).join(', ') : 'Auto-remix is off', 'success'); })
      .catch(function (e) { props.addToast(e.message, 'error'); }).then(function () { setSaving(false); });
  };
  var toggle = function (id) {
    var on = cfg.kinds.indexOf(id) !== -1;
    if (!on && cfg.kinds.length >= 4) { props.addToast('Pick up to 4', 'info'); return; }
    save({ kinds: on ? cfg.kinds.filter(function (k) { return k !== id; }) : cfg.kinds.concat([id]), audio: cfg.audio });
  };
  return (
    <div data-testid="remix-auto-make" style={{ background: 'var(--surf)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 8, opacity: saving ? .7 : 1 }}>
      <strong style={{ fontSize: 14 }}>After every show, make these automatically</strong>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {KINDS.map(function (k) {
          var on = cfg.kinds.indexOf(k.id) !== -1;
          return <button key={k.id} data-testid={'auto-' + k.id} aria-pressed={on} disabled={saving || !props.ai} onClick={function () { toggle(k.id); }}
            style={{ minHeight: 36, padding: '0 12px', borderRadius: 999, cursor: 'pointer', fontFamily: FONT, fontSize: 13, fontWeight: 600, border: '1px solid ' + (on ? 'var(--gold)' : 'rgba(var(--gold-rgb),.3)'), background: on ? 'var(--gold)' : 'transparent', color: on ? 'var(--on-gold)' : 'var(--text)' }}>{k.icon} {k.label}</button>;
        })}
      </div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
        <input type="checkbox" data-testid="auto-audio" checked={cfg.audio} disabled={saving || !cfg.kinds.length} onChange={function (e) { save({ kinds: cfg.kinds, audio: e.target.checked }); }} />
        Make the audio too (podcast and drama voices{props.music ? ', and the sung song' : ''})
      </label>
      <span style={{ fontSize: 12, color: 'var(--muted)' }}>Ready a minute or two after you end. Counts toward your {props.dailyLimit || 30} AI makes a day.</span>
    </div>
  );
}

function api(path, opts) {
  var o = opts || {};
  var tok = '';
  try { tok = localStorage.getItem('sw_token') || ''; } catch (e) { tok = ''; }
  var headers = { Authorization: 'Bearer ' + tok };
  if (o.body) headers['Content-Type'] = 'application/json';
  return fetch('/api/remix' + path, { method: o.method || 'GET', headers: headers, body: o.body ? JSON.stringify(o.body) : undefined })
    .then(function (r) {
      if (o.blob) return r.ok ? r.blob() : Promise.reject(new Error('Could not load the audio.'));
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong.'); return j; });
    });
}

function when(ms) {
  if (!ms) return '';
  try { return new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; }
}

function PodcastPlayer(props) {
  var [src, setSrc] = useState('');
  useEffect(function () {
    var url = '';
    var off = false;
    api('/make/' + props.remixId + '/audio', { blob: true }).then(function (b) { if (off) return; url = URL.createObjectURL(b); setSrc(url); }).catch(function () {});
    return function () { off = true; if (url) URL.revokeObjectURL(url); };
  }, [props.remixId]);
  if (!src) return <div style={{ fontSize: 12, color: 'var(--muted)' }}>Loading audio…</div>;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <audio controls src={src} style={{ width: '100%', maxWidth: 420 }} data-testid="remix-audio" />
      <a href={src} download={(props.name || 'audio') + '-' + props.remixId.slice(0, 8) + '.mp3'} style={{ fontSize: 13, color: 'var(--gold-ink)' }}>Download MP3</a>
    </div>
  );
}

function songsApi(remixId, opts) {
  var o = opts || {};
  var tok = '';
  try { tok = localStorage.getItem('sw_token') || ''; } catch (e) { tok = ''; }
  var headers = { Authorization: 'Bearer ' + tok };
  if (o.body) headers['Content-Type'] = 'application/json';
  return fetch('/api/songs/mine/' + remixId, { method: o.method || 'GET', headers: headers, body: o.body ? JSON.stringify(o.body) : undefined })
    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong.'); return j; }); });
}

// Sell a finished song as an MP3 from its own page. 90% goes to the host.
function SellSong(props) {
  var [listing, setListing] = useState(undefined);
  var [price, setPrice] = useState('1.29');
  var [rights, setRights] = useState(false);
  var [story, setStory] = useState('');
  var drama = props.kind === 'drama';
  var [series, setSeries] = useState('');
  var [episode, setEpisode] = useState('1');
  var [free, setFree] = useState(false);
  var noun = drama ? 'episode' : 'song';
  var [busy, setBusy] = useState(false);
  var [justListed, setJustListed] = useState(false);
  var priceRef = useRef(null);
  useEffect(ensureMotion, []);
  useEffect(function () {
    songsApi(props.remixId).then(function (j) {
      setListing(j.listing);
      if (j.listing) {
        setPrice(j.listing.priceCents ? (j.listing.priceCents / 100).toFixed(2) : '0.99'); setStory(j.listing.story || '');
        setSeries(j.listing.series || ''); setEpisode(String(j.listing.episode || 1)); setFree(!!j.listing.free);
      }
    }).catch(function () { setListing(null); });
  }, [props.remixId]);
  var save = function () {
    var n = Number(String(price).replace(/^\$/, ''));
    if (!(drama && free) && !(n >= 0.99 && n <= 50)) { shake(priceRef.current); props.addToast('Pick a price from $0.99 to $50.', 'error'); return; }
    if (drama && !series.trim()) { props.addToast('Name the series this episode belongs to.', 'error'); return; }
    setBusy(true);
    var body = { price: price, story: story, rights: rights };
    if (drama) { body.series = series; body.episode = episode; body.free = free; }
    songsApi(props.remixId, { method: 'POST', body: body })
      .then(function (j) { setListing(j.listing); setRights(false); setJustListed(true); props.addToast(drama ? (free ? 'Your episode is out, free' : 'Your episode is for sale') : 'Your song is for sale', 'success'); })
      .catch(function (e) { if (/price/i.test(e.message)) shake(priceRef.current); props.addToast(e.message, 'error'); }).then(function () { setBusy(false); });
  };
  var stop = function () {
    setBusy(true);
    songsApi(props.remixId, { method: 'DELETE' }).then(function (j) { setListing(j.listing); props.addToast('Stopped selling', 'info'); })
      .catch(function (e) { props.addToast(e.message, 'error'); }).then(function () { setBusy(false); });
  };
  var copyLink = function () {
    try { navigator.clipboard.writeText(listing.url); props.addToast((drama ? 'Episode' : 'Song') + ' link copied', 'success'); } catch (e) { /* ignore */ }
  };
  if (listing === undefined) return null;
  var selling = listing && listing.active;
  var btn = { minHeight: 36, padding: '0 12px', borderRadius: 8, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'transparent', color: 'var(--text)', fontFamily: FONT, fontSize: 13, cursor: 'pointer' };
  return (
    <div data-testid="remix-sell" style={{ border: '1px dashed rgba(var(--gold-rgb),.35)', borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <strong style={{ fontFamily: FONT, fontSize: 14, color: 'var(--text)' }}>{drama ? '🎬 Release as an episode' : '💿 Sell this song'}</strong>
      {selling ? (
        <>
          <div style={{ fontSize: 13, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 8 }} data-testid="remix-sell-live">
            {justListed && <span className="sw-okmark sm" aria-hidden="true">✓</span>}
            {drama ? 'Episode ' + listing.episode + ' of ' + listing.series + ' · ' : ''}{listing.free ? 'Free to listen' : 'For sale at $' + (listing.priceCents / 100).toFixed(2) + ' · ' + listing.sales + ' sold'}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button data-testid="remix-sell-copy" onClick={copyLink} style={btn}>Copy {noun} link</button>
            <a href={listing.url} target="_blank" rel="noopener noreferrer" style={Object.assign({}, btn, { display: 'inline-flex', alignItems: 'center', textDecoration: 'none' })}>Open page</a>
            <button data-testid="remix-sell-stop" disabled={busy} onClick={stop} style={btn}>{listing.free ? 'Take it down' : 'Stop selling'}</button>
          </div>
        </>
      ) : (
        <>
          <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>
            {drama
              ? 'Release your mini drama as an audio episode in a series. Make the first one free to hook listeners, then sell the next ones. Fans hear a 30-second preview of paid episodes. You keep 90%.'
              : 'Fans hear a 30-second preview and buy the MP3 from the song\u2019s own page. You keep 90%. Payouts go to your connected Stripe account.'}
          </div>
          {drama && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 13, color: 'var(--text)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>Series
                <input data-testid="remix-sell-series" value={series} maxLength={60} onChange={function (e) { setSeries(e.target.value); }} placeholder="Night Shift"
                  style={{ width: 160, minHeight: 34, padding: '0 8px', borderRadius: 8, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'var(--surf)', color: 'var(--text)', fontSize: 14 }} />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>Episode
                <input data-testid="remix-sell-episode" type="number" min={1} max={99} value={episode} onChange={function (e) { setEpisode(e.target.value); }}
                  style={{ width: 64, minHeight: 34, padding: '0 8px', borderRadius: 8, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'var(--surf)', color: 'var(--text)', fontSize: 14 }} />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" data-testid="remix-sell-free" checked={free} onChange={function (e) { setFree(e.target.checked); }} /> Free episode
              </label>
            </div>
          )}
          <label style={{ display: drama && free ? 'none' : 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text)' }}>
            Price $
            <input ref={priceRef} data-testid="remix-sell-price" inputMode="decimal" value={price} onChange={function (e) { setPrice(e.target.value); }}
              style={{ width: 80, minHeight: 34, padding: '0 8px', borderRadius: 8, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'var(--surf)', color: 'var(--text)', fontSize: 14 }} />
            <span style={{ fontSize: 11, color: 'var(--muted)' }}>$0.99 to $50</span>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--muted)' }}>
            {drama ? 'About this episode (optional)' : 'The story behind the song (optional)'}
            <TemplatePicker use="story" kind={props.kind} testid="story-template" hasText={!!story.trim()} onPick={function (t) { setStory(String(t.text).slice(0, 600)); }} />
            <textarea data-testid="remix-sell-story" rows={3} maxLength={600} value={story} onChange={function (e) { setStory(e.target.value); }}
              placeholder="Where it came from, who was in the room, what it means to you."
              style={{ minHeight: 64, padding: 8, borderRadius: 8, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'var(--surf)', color: 'var(--text)', fontFamily: FONT, fontSize: 13, lineHeight: 1.45, resize: 'vertical' }} />
            <span style={{ alignSelf: 'flex-end', fontSize: 11 }}>{story.length}/600 · shown on the song&rsquo;s page and your profile</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12, color: 'var(--text)', lineHeight: 1.45 }}>
            <input type="checkbox" data-testid="remix-sell-rights" checked={rights} onChange={function (e) { setRights(e.target.checked); }} style={{ marginTop: 2 }} />
            <span>{drama ? 'This episode is mine to release. If guests\u2019 words or likeness are in it, they agreed.' : 'This song is mine to sell. If guests\u2019 words are in the lyrics, they agreed to it being sold.'}</span>
          </label>
          <button data-testid="remix-sell-go" disabled={busy || !rights} onClick={save}
            style={{ alignSelf: 'flex-start', minHeight: 40, padding: '0 14px', borderRadius: 10, border: 'none', background: 'var(--gold)', color: 'var(--on-gold)', fontFamily: FONT, fontWeight: 600, fontSize: 14, cursor: busy || !rights ? 'default' : 'pointer', opacity: busy || !rights ? 0.55 : 1 }}>
            {busy ? 'Making the preview…' : drama ? (listing ? 'Release again' : free ? 'Release it free' : 'Put it up for sale') : listing ? 'Sell again' : 'Put it up for sale'}
          </button>
        </>
      )}
    </div>
  );
}

// A comic storyboard as panels: what we see, the caption box and speech
// bubbles, and each panel's picture prompt for an image or video tool.
function Storyboard(props) {
  var sb = parseStoryboard(props.text);
  var toast = props.addToast || function () {};
  // Premium (Pro and Studio): the panels drawn as pictures (server lib/comicArt.js).
  var [art, setArt] = useState(null);
  var [pics, setPics] = useState({});
  var [drawing, setDrawing] = useState(false);
  // New comics start in the creator's last style, so a series looks the same.
  var [style, setStyleRaw] = useState(function () { try { return localStorage.getItem('sw_comic_style') || 'bold'; } catch (e) { return 'bold'; } });
  var setStyle = function (v) { setStyleRaw(v); try { localStorage.setItem('sw_comic_style', v); } catch (e) { /* private mode */ } };
  // The style card (fine-tune dials + a subtle guest style), saved for the next comic too.
  var [card, setCardRaw] = useState(function () { try { return JSON.parse(localStorage.getItem('sw_comic_card') || '{}') || {}; } catch (e) { return {}; } });
  // The look of downloads (clean or printed paper), remembered on this device.
  var [finish, setFinishRaw] = useState(function () { try { return localStorage.getItem('sw_comic_finish') === 'paper' ? 'paper' : 'clean'; } catch (e) { return 'clean'; } });
  var setFinish = function (f) { setFinishRaw(f); try { localStorage.setItem('sw_comic_finish', f); } catch (e) { /* private mode */ } };
  var setCard = function (c) { setCardRaw(c); try { localStorage.setItem('sw_comic_card', JSON.stringify(c)); } catch (e) { /* private mode */ } };
  var [redrawOpen, setRedrawOpen] = useState(false);
  var [pageBusy, setPageBusy] = useState(false);
  useEffect(function () {
    var off = false;
    if (props.remixId) api('/make/' + props.remixId + '/comic').then(function (j) { if (!off) { setArt(j); if (j && j.style) setStyleRaw(j.style); if (j && j.card) setCardRaw(j.card); } }).catch(function () {});
    return function () { off = true; };
  }, [props.remixId]);
  useEffect(function () {
    if (!art || !art.panels) return;
    var urls = [];
    var off = false;
    art.panels.forEach(function (has, i) {
      if (!has) return;
      api('/make/' + props.remixId + '/comic/' + (i + 1), { blob: true }).then(function (b) {
        if (off) return;
        var u = URL.createObjectURL(b); urls.push(u);
        setPics(function (p) { var n = Object.assign({}, p); n[i + 1] = u; return n; });
      }).catch(function () {});
    });
    return function () { off = true; urls.forEach(function (u) { URL.revokeObjectURL(u); }); };
  }, [art && art.panels && art.panels.join(','), art && art.rev]); // eslint-disable-line react-hooks/exhaustive-deps
  var drawAll = function (redraw, preview) {
    setDrawing(true);
    api('/make/' + props.remixId + '/comic', { method: 'POST', body: { style: style, card: card, redraw: !!redraw, preview: !!preview } })
      .then(function (j) { setPics({}); setArt(j); setRedrawOpen(false); toast(preview ? 'Panel 1 is drawn. Check it before the rest.' : 'Your comic is drawn', 'success'); })
      .catch(function (e) { toast(e.message, 'error'); })
      .then(function () { setDrawing(false); });
  };
  var hasPics = art && art.panels && art.panels.some(Boolean);
  var downloadPage = function (format) {
    setPageBusy(format || 'page');
    Promise.all(sb.panels.map(function (p) {
      return new Promise(function (res) {
        if (!pics[p.n]) return res(null);
        var im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { res(null); }; im.src = pics[p.n];
      });
    })).then(function (imgs) { return renderPage(sb.title, sb.panels, imgs, format, finish); })
      .then(function (b) {
        var u = URL.createObjectURL(b), a = document.createElement('a');
        a.href = u; a.download = format === 'story' ? 'comic-story.png' : 'comic-page.png'; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
      })
      .catch(function (e) { toast(e.message, 'error'); })
      .then(function () { setPageBusy(false); });
  };
  var outOfComics = art && art.usedToday >= art.perDay;
  var fixPanel = function (n, note) {
    return api('/make/' + props.remixId + '/comic/' + n + '/fix', { method: 'POST', body: { note: note } })
      .then(function (j) { setArt(j); toast('Panel ' + n + ' redrawn. The rest stayed the same.', 'success'); return true; })
      .catch(function (e) { toast(e.message, 'error'); return false; });
  };
  var goBack = function (v) {
    api('/make/' + props.remixId + '/comic/versions/' + v + '/restore', { method: 'POST', body: {} })
      .then(function (j) { setPics({}); setArt(j); toast('Back to the earlier version', 'success'); })
      .catch(function (e) { toast(e.message, 'error'); });
  };
  var restCount = art && art.panels ? sb.panels.length - art.panels.filter(Boolean).length : 0;
  var drawBox = function (redraw) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%', minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>Pick a picture style</div>
        <StylePicker styles={art.styles} value={style} onChange={function (v) { setStyle(v); if (card.guest === v) { var n = Object.assign({}, card); delete n.guest; setCard(n); } }} disabled={drawing} />
        <StyleCard style={style} card={card} onChange={setCard} disabled={drawing} />
        <CostMeter used={art.usedToday} perDay={art.perDay} freesAt={art.freesAt} maxPanels={art.maxPanels} />
        <button data-testid={redraw ? 'storyboard-redraw-go' : 'storyboard-draw'} disabled={drawing || outOfComics} onClick={function () { drawAll(redraw); }}
          style={{ minHeight: 44, padding: '0 14px', borderRadius: 10, border: 'none', background: 'var(--gold)', color: 'var(--on-gold)', fontFamily: FONT, fontWeight: 700, fontSize: 15, cursor: drawing ? 'wait' : 'pointer', opacity: drawing || outOfComics ? .6 : 1 }}>
          {drawing ? 'Drawing your comic… (about a minute)' : redraw ? '🎨 Redraw in this style (uses 1)' : '🎨 Draw the pictures (uses 1)'}
        </button>
        {sb.panels.length > 1 && !drawing && (
          <button data-testid={redraw ? 'storyboard-redraw-preview' : 'storyboard-preview'} disabled={outOfComics} onClick={function () { drawAll(redraw, true); }}
            style={{ minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.6)', background: 'transparent', color: 'var(--text)', fontFamily: FONT, fontWeight: 600, fontSize: 14, cursor: 'pointer', opacity: outOfComics ? .6 : 1 }}>
            👀 Try panel 1 first (uses 1, the rest is then free)
          </button>
        )}
      </div>
    );
  };
  if (!sb.panels.length) return <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: FONT, fontSize: 14, lineHeight: 1.55 }}>{props.text}</pre>;
  var copyPrompts = function () {
    var t = sb.panels.map(function (p) { return 'Panel ' + p.n + ': ' + p.prompt; }).join('\n');
    try { navigator.clipboard.writeText(t); toast('Picture prompts copied', 'success'); } catch (e) { toast('Copy failed', 'error'); }
  };
  return (
    <div data-testid="storyboard" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {hasPics && art.partial && restCount > 0 && (
        <div data-testid="storyboard-preview-check" style={{ padding: 12, borderRadius: 10, border: '2px solid var(--gold)', background: 'rgba(var(--gold-rgb),.1)', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>Check panel 1 before the rest</div>
          <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.45 }}>Happy with the look? Draw the other {restCount} panels in the same style for free. Something off? Fix panel 1 with a note, or try another style below.</div>
          <button data-testid="storyboard-draw-rest" disabled={drawing} onClick={function () { drawAll(false, false); }}
            style={{ minHeight: 44, borderRadius: 10, border: 'none', background: 'var(--gold)', color: 'var(--on-gold)', fontFamily: FONT, fontWeight: 700, fontSize: 15, cursor: drawing ? 'wait' : 'pointer' }}>
            {drawing ? 'Drawing the rest…' : '✅ Looks right: draw the other ' + restCount + ' (free)'}
          </button>
        </div>
      )}
      {hasPics && <ComicPage title={sb.title} panels={sb.panels} pics={pics} onDownload={downloadPage} busy={pageBusy} finish={finish} onFinish={setFinish}
        fixesLeft={art.premium ? art.fixesLeft : 0} onFix={fixPanel} />}
      {hasPics && art.versions && art.versions.length > 0 && (
        <div data-testid="storyboard-versions" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>Earlier versions</div>
          {art.versions.map(function (v) {
            return (
              <div key={v.v} data-testid="storyboard-version" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--muted)' }}>
                <span style={{ flex: 1 }}>{cardSummary(v.style, v.card) + ' · ' + v.panels + ' picture' + (v.panels === 1 ? '' : 's') + ' · ' + new Date(v.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
                <button type="button" data-testid="storyboard-go-back" onClick={function () { goBack(v.v); }}
                  style={{ minHeight: 36, padding: '0 12px', borderRadius: 8, border: '1px solid rgba(127,127,127,.35)', background: 'transparent', color: 'var(--text)', fontFamily: FONT, fontSize: 13, cursor: 'pointer' }}>↩ Go back</button>
              </div>
            );
          })}
        </div>
      )}
      {hasPics && art.premium && (
        <div data-testid="storyboard-redraw" style={{ padding: 10, borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.45)', background: 'rgba(var(--gold-rgb),.06)' }}>
          {redrawOpen ? drawBox(true) : (
            <button type="button" data-testid="storyboard-redraw-open" onClick={function () { setRedrawOpen(true); }}
              style={{ minHeight: 40, padding: '0 12px', borderRadius: 8, border: '1px solid rgba(var(--gold-rgb),.5)', background: 'transparent', color: 'var(--text)', fontFamily: FONT, fontSize: 14, cursor: 'pointer' }}>
              🎨 Redraw in another style
            </button>
          )}
        </div>
      )}
      {sb.title && !hasPics && <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 22, letterSpacing: 1, color: 'var(--text)' }}>{sb.title}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(220px,1fr))', gap: 8 }}>
        {sb.panels.map(function (p) {
          return (
            <div key={p.n} data-testid="storyboard-panel" style={{ border: '2px solid var(--text)', borderRadius: 6, padding: 10, background: 'var(--bg)', display: 'flex', flexDirection: 'column', gap: 6, fontFamily: FONT }}>
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1, color: 'var(--muted)' }}>PANEL {p.n}</div>
              {p.caption && <div style={{ alignSelf: 'flex-start', background: '#FFF3C4', color: '#222', border: '1px solid #222', padding: '4px 8px', fontSize: 12, fontWeight: 600 }}>{p.caption}</div>}
              <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.45 }}>{p.scene}</div>
              {p.dialogue && p.dialogue.split('\n').map(function (d, i) {
                return <div key={i} style={{ alignSelf: i % 2 ? 'flex-end' : 'flex-start', maxWidth: '92%', background: '#fff', color: '#222', border: '1.5px solid #222', borderRadius: 14, padding: '5px 10px', fontSize: 13, lineHeight: 1.35 }}>{d}</div>;
              })}
              {p.prompt && <div style={{ fontSize: 11, color: 'var(--muted)', borderTop: '1px dashed rgba(127,127,127,.4)', paddingTop: 5, lineHeight: 1.4 }}>🎨 {p.prompt}</div>}
            </div>
          );
        })}
      </div>
      {art && art.ready && !hasPics && (
        <div data-testid="storyboard-premium" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: 10, borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.45)', background: 'rgba(var(--gold-rgb),.08)' }}>
          <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1, color: 'var(--on-gold)', background: 'var(--gold)', borderRadius: 6, padding: '2px 7px' }}>PREMIUM</span>
          {art.premium ? drawBox(false) : (
            <span style={{ fontSize: 13, color: 'var(--text)', lineHeight: 1.45 }}>Draw every panel as a picture, right here. Comes with the <b>Pro</b> and <b>Studio</b> plans.</span>
          )}
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>
        <button data-testid="storyboard-copy-prompts" onClick={copyPrompts} style={{ minHeight: 36, padding: '0 12px', borderRadius: 8, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'transparent', color: 'var(--text)', fontFamily: FONT, cursor: 'pointer' }}>🎨 Copy picture prompts</button>
        <span>Paste them into any image or video tool to draw or animate each panel, then add your podcast audio.</span>
      </div>
    </div>
  );
}

function RemixCard(props) {
  var r = props.remix;
  var [busy, setBusy] = useState(false);
  var copy = function () {
    try { navigator.clipboard.writeText(r.output); props.addToast('Copied', 'success'); } catch (e) { /* ignore */ }
  };
  // Suno's Custom mode has a "Style of Music" box and a "Lyrics" box.
  var copySuno = function () {
    var lines = String(r.output || '').split('\n');
    var title = '', style = '', rest = [];
    lines.forEach(function (l) {
      var t = /^\s*\**title\**\s*:\s*(.+)$/i.exec(l), st = /^\s*\**style\**\s*:\s*(.+)$/i.exec(l);
      if (t && !title) title = t[1].trim(); else if (st && !style) style = st[1].trim(); else rest.push(l);
    });
    var text = (title ? 'Title: ' + title + '\n\n' : '') + 'Style of Music:\n' + style + '\n\nLyrics:\n' + rest.join('\n').trim();
    try { navigator.clipboard.writeText(text); props.addToast('Copied: paste the style and lyrics into Suno', 'success'); } catch (e) { /* ignore */ }
  };
  var makeAudio = function () {
    setBusy(true);
    api('/make/' + r.id + '/audio', { method: 'POST' }).then(function (u) { props.onUpdate(u); })
      .catch(function (e) { props.addToast(e.message, 'error'); }).then(function () { setBusy(false); });
  };
  var kind = KINDS.filter(function (k) { return k.id === r.kind; })[0] || { icon: '✨', label: r.label };
  return (
    <div data-testid={'remix-' + r.kind} style={{ background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.22)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span aria-hidden="true">{kind.icon}</span>
        <strong style={{ fontFamily: FONT, fontSize: 15, color: 'var(--text)' }}>{r.options && r.label ? r.label : kind.label}</strong>
        <span style={{ fontSize: 11, color: 'var(--muted)' }}>{when(r.createdAt)}</span>
        <button onClick={copy} style={{ marginLeft: 'auto', minHeight: 32, padding: '0 10px', borderRadius: 8, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'transparent', color: 'var(--text)', fontFamily: FONT, fontSize: 12, cursor: 'pointer' }}>Copy</button>
      </div>
      <AddToNotebook payload={{ remixId: r.id }} addToast={props.addToast} testid="remix-to-notebook" compact />
      {r.kind === 'podcast' && (r.hasAudio
        ? <PodcastPlayer remixId={r.id} name="podcast" />
        : <button data-testid="remix-make-audio" disabled={busy || !props.voices} onClick={makeAudio}
            style={{ alignSelf: 'flex-start', minHeight: 40, padding: '0 14px', borderRadius: 10, border: 'none', background: 'var(--gold)', color: 'var(--on-gold)', fontFamily: FONT, fontWeight: 600, fontSize: 14, cursor: busy || !props.voices ? 'not-allowed' : 'pointer', opacity: busy || !props.voices ? .5 : 1 }}>
            {busy ? 'Recording the voices… (about a minute)' : props.voices ? '🎙 Make the audio' : 'Audio needs voices switched on'}
          </button>)}
      {r.kind === 'drama' && (r.hasAudio
        ? <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><PodcastPlayer remixId={r.id} name="drama" /><SellSong remixId={r.id} kind="drama" addToast={props.addToast} /></div>
        : <button data-testid="remix-drama-audio" disabled={busy || !props.voices} onClick={makeAudio}
            style={{ alignSelf: 'flex-start', minHeight: 40, padding: '0 14px', borderRadius: 10, border: 'none', background: 'var(--gold)', color: 'var(--on-gold)', fontFamily: FONT, fontWeight: 600, fontSize: 14, cursor: busy || !props.voices ? 'default' : 'pointer', opacity: props.voices ? 1 : .6 }}>
            {busy ? 'Recording the cast… (about a minute)' : props.voices ? '🎬 Make the audio drama' : 'Audio needs voices switched on'}
          </button>)}
      {r.kind === 'song' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {r.hasAudio
            ? <><PodcastPlayer remixId={r.id} name="song" /><SellSong remixId={r.id} kind="song" addToast={props.addToast} /></>
            : props.music && (
              <button data-testid="remix-song-audio" disabled={busy} onClick={makeAudio}
                style={{ alignSelf: 'flex-start', minHeight: 40, padding: '0 14px', borderRadius: 10, border: 'none', background: 'var(--gold)', color: 'var(--on-gold)', fontFamily: FONT, fontWeight: 600, fontSize: 14, cursor: busy ? 'not-allowed' : 'pointer', opacity: busy ? .5 : 1 }}>
                {busy ? 'Making your song… (up to 2 minutes)' : '🎵 Make the song (' + (props.songsPerDay || 5) + ' a day)'}
              </button>)}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>
            <button data-testid="remix-copy-suno" onClick={copySuno} style={{ minHeight: 32, padding: '0 10px', borderRadius: 8, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'transparent', color: 'var(--text)', fontFamily: FONT, fontSize: 12, cursor: 'pointer' }}>Copy for Suno</button>
            <span>Copies the style and lyrics for Suno&rsquo;s Custom mode (or any AI music app).</span>
            <a href="https://suno.com/create" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--gold-ink)' }}>Open Suno</a>
          </div>
        </div>
      )}
      {r.kind === 'storyboard' && <Storyboard text={r.output} remixId={r.id} addToast={props.addToast} />}
      {r.kind !== 'storyboard' && <pre style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: FONT, fontSize: 14, lineHeight: 1.55, color: 'var(--text)', maxHeight: 360, overflow: 'auto' }}>{r.output}</pre>}
    </div>
  );
}

// "Always on for my shows": the whole-stage AI transcript starts by itself.
function StageAlways() {
  var [always, setAlways] = useState(null);
  var auth = function() { var t = ''; try { t = localStorage.getItem('sw_token') || ''; } catch (e) {} return t ? { Authorization: 'Bearer ' + t } : {}; };
  useEffect(function() {
    fetch('/api/me/stage-transcript', { headers: auth() }).then(function(r) { return r.ok ? r.json() : null; }).then(function(j) { if (j) setAlways(!!j.always); }).catch(function() {});
  }, []);
  if (always === null) return null;
  var flip = function(v) {
    setAlways(v);
    fetch('/api/me/stage-transcript', { method: 'PUT', headers: Object.assign({ 'Content-Type': 'application/json' }, auth()), body: JSON.stringify({ always: v }) })
      .then(function(r) { return r.json(); }).then(function(j) { setAlways(!!j.always); }).catch(function() { setAlways(!v); });
  };
  return (
    <label data-testid="remix-stage-always" style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--surf)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 12, padding: 12, marginTop: 8, fontSize: 14, cursor: 'pointer', color: 'var(--text)' }}>
      <input type="checkbox" checked={always} onChange={function(e) { flip(e.target.checked); }} style={{ width: 18, height: 18, accentColor: 'var(--gold)' }} />
      📝 Transcribe my whole stage in every show (each guest is asked first)
    </label>
  );
}

export default function RemixStudioTab(props) {
  var addToast = props.addToast || function () {};
  var [info, setInfo] = useState(null);
  var [error, setError] = useState('');
  var [openId, setOpenId] = useState(null);
  var [show, setShow] = useState(null);
  var [making, setMaking] = useState('');
  var [question, setQuestion] = useState('');
  var [answer, setAnswer] = useState('');
  var [asking, setAsking] = useState(false);
  var [showText, setShowText] = useState(false);
  var [auto, setAuto] = useState(function () { try { return localStorage.getItem('sw_auto_transcribe') !== '0'; } catch (e) { return true; } });
  var openRef = useRef(null);
  var [view, setView] = useState('shows'); // shows | notebooks | series
  var [bibles, setBibles] = useState([]);   // story bible series, for the "make as an episode" picker
  var [series, setSeries] = useState('');   // '' = a one-off
  var loadBibles = function () { remixApi('/bibles').then(function (j) { setBibles(j.bibles || []); }).catch(function () {}); };
  useEffect(loadBibles, []); // eslint-disable-line react-hooks/exhaustive-deps
  var [customise, setCustomise] = useState(false); // the Customise podcast sheet

  var load = function () {
    api('/').then(function (j) { setInfo(j); setError(''); }).catch(function (e) { setError(e.message); });
  };
  useEffect(load, []);
  // Opened from the "Your show is transcribed" card: open that show and start what they tapped.
  var pendingMake = useRef('');
  useEffect(function () {
    var req = null;
    try { req = JSON.parse(sessionStorage.getItem('sw_remix_open') || 'null'); sessionStorage.removeItem('sw_remix_open'); } catch (e) {}
    if (!req || !req.id) return;
    if (req.make === 'notebook') { setView('notebooks'); return; }
    pendingMake.current = req.make || '';
    setOpenId(req.id);
  }, []);
  useEffect(function () {
    openRef.current = openId;
    setShow(null); setAnswer(''); setQuestion(''); setShowText(false);
    if (!openId) return;
    api('/' + openId).then(function (j) { if (openRef.current === openId) setShow(j); }).catch(function (e) { addToast(e.message, 'error'); setOpenId(null); });
  }, [openId]); // eslint-disable-line react-hooks/exhaustive-deps

  var toggleAuto = function (on) {
    setAuto(on);
    try { localStorage.setItem('sw_auto_transcribe', on ? '1' : '0'); } catch (e) { /* ignore */ }
  };

  var make = function (kind, podcast) {
    if (making || !show) return;
    setMaking(kind);
    var inSeries = series && (kind === 'drama' || kind === 'storyboard');
    api('/' + show.id + '/make', { method: 'POST', body: podcast ? { kind: kind, podcast: podcast } : inSeries ? { kind: kind, bibleId: series } : { kind: kind } })
      .then(function (r) { setCustomise(false); setShow(function (s) { return s && Object.assign({}, s, { remixes: [r].concat(s.remixes) }); }); load(); if (inSeries) loadBibles(); })
      .catch(function (e) { addToast(e.message, 'error'); })
      .then(function () { setMaking(''); });
  };
  useEffect(function () {
    if (!show || !pendingMake.current) return;
    var k = pendingMake.current; pendingMake.current = '';
    make(k);
  }, [show]); // eslint-disable-line react-hooks/exhaustive-deps
  var ask = function () {
    if (asking || !question.trim() || !show) return;
    setAsking(true); setAnswer('');
    api('/' + show.id + '/ask', { method: 'POST', body: { question: question } })
      .then(function (j) { setAnswer(j.answer); }).catch(function (e) { addToast(e.message, 'error'); })
      .then(function () { setAsking(false); });
  };
  var remove = function () {
    if (!show || !window.confirm('Delete this transcript and everything made from it?')) return;
    api('/' + show.id, { method: 'DELETE' }).then(function () { setOpenId(null); load(); addToast('Deleted', 'info'); })
      .catch(function (e) { addToast(e.message, 'error'); });
  };
  var updateRemix = function (u) {
    setShow(function (s) { return s && Object.assign({}, s, { remixes: s.remixes.map(function (r) { return r.id === u.id ? u : r; }) }); });
  };

  var wrap = { maxWidth: 860, margin: '0 auto', padding: '16px 14px 40px', display: 'flex', flexDirection: 'column', gap: 14, fontFamily: FONT, color: 'var(--text)' };
  var chip = { minHeight: 44, padding: '10px 12px', borderRadius: 12, border: '1px solid rgba(var(--gold-rgb),.25)', background: 'var(--surf)', color: 'var(--text)', fontFamily: FONT, textAlign: 'left', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 3 };

  return (
    <div style={wrap} data-testid="remix-studio">
      <div>
        <h2 style={{ margin: 0, fontFamily: FONT, fontWeight: 700, fontSize: 24 }}>Remix Studio</h2>
        <div style={{ fontSize: 14, color: 'var(--muted)', marginTop: 4, lineHeight: 1.5 }}>
          Your shows are transcribed as you talk and saved here when you end. Turn any show into a podcast, a song, a mini drama and more. Only you can see your transcripts.
        </div>
      </div>

      <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, background: 'var(--surf)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 12, padding: 12, fontSize: 14, lineHeight: 1.45 }}>
        <input type="checkbox" data-testid="remix-auto" checked={auto} onChange={function (e) { toggleAuto(e.target.checked); }} style={{ marginTop: 3 }} />
        <span><strong>Transcribe my shows automatically</strong><br />
          <span style={{ color: 'var(--muted)', fontSize: 13 }}>Uses your browser&rsquo;s speech recognition while you&rsquo;re live (best in Chrome or Edge). Viewers only see captions if you turn CC on. Shows sent from OBS or other streaming software are transcribed on the server. To include your guests, turn on 📝 AI transcript of the whole stage in your room: each guest is asked first, and their lines carry their name.</span></span>
      </label>
      <StageAlways />

      {info && <AutoRemix ai={info.ai} music={info.music} dailyLimit={info.dailyLimit} addToast={addToast} />}

      {!openId && (
        <div role="tablist" aria-label="Remix Studio" style={{ display: 'flex', gap: 6 }}>
          {[['shows', '🎙 Shows'], ['notebooks', '📚 Notebooks'], ['series', '📖 Series']].map(function (v) {
            var on = view === v[0];
            return <button key={v[0]} role="tab" aria-selected={on} data-testid={'remix-view-' + v[0]} onClick={function () { setView(v[0]); }}
              style={{ minHeight: 40, padding: '0 14px', borderRadius: 999, cursor: 'pointer', fontFamily: FONT, fontSize: 14, fontWeight: 600, border: '1px solid ' + (on ? 'var(--gold)' : 'rgba(var(--gold-rgb),.3)'), background: on ? 'rgba(var(--gold-rgb),.16)' : 'transparent', color: on ? 'var(--gold-ink)' : 'var(--text)' }}>{v[1]}</button>;
          })}
        </div>
      )}
      {!openId && view === 'notebooks' && info && <ShowNotebook shows={info.shows} ai={info.ai} voices={info.voices} podcast={info.podcast} usedToday={info.usedToday} dailyLimit={info.dailyLimit} onUsed={load} addToast={addToast} />}

      {!openId && view === 'series' && info && <StoryBibleStudio shows={info.shows} ai={info.ai} addToast={addToast} onUsed={load} onChange={loadBibles} />}

      {info && !info.ai && (
        <div role="status" style={{ fontSize: 13, color: 'var(--gold-ink)' }}>AI remixes are not switched on for this server yet. Transcripts are still saved.</div>
      )}
      {error && <div role="alert" style={{ color: '#FF1A3C', fontSize: 14 }}>{error}</div>}

      {!openId && view === 'shows' && info && (
        info.shows.length === 0
          ? <div data-testid="remix-empty" style={{ background: 'var(--card)', borderRadius: 12, padding: 18, fontSize: 14, color: 'var(--muted)', lineHeight: 1.5 }}>
              No shows yet. Go live and talk for a minute or more. When you end the show, its transcript appears here.
            </div>
          : <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {info.shows.map(function (s) {
                return (
                  <button key={s.id} data-testid="remix-show" onClick={function () { setOpenId(s.id); }} style={Object.assign({}, chip, { flexDirection: 'row', alignItems: 'center', gap: 12 })}>
                    <span style={{ fontSize: 22 }} aria-hidden="true">🎙</span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block', fontWeight: 600, fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.title}</span>
                      <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>{when(s.endedAt)} · {s.words.toLocaleString()} words{s.remixes ? ' · ' + s.remixes + ' made' : ''}</span>
                    </span>
                    <span aria-hidden="true" style={{ color: 'var(--muted)' }}>›</span>
                  </button>
                );
              })}
            </div>
      )}

      {openId && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button onClick={function () { setOpenId(null); }} style={{ minHeight: 40, padding: '0 12px', borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'transparent', color: 'var(--text)', fontFamily: FONT, cursor: 'pointer' }}>‹ All shows</button>
            <strong style={{ flex: 1, minWidth: 0, fontSize: 17, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{show ? show.title : 'Loading…'}</strong>
            {show && <button onClick={remove} style={{ minHeight: 40, padding: '0 12px', borderRadius: 10, border: '1px solid rgba(255,26,60,.4)', background: 'transparent', color: '#FF1A3C', fontFamily: FONT, cursor: 'pointer' }}>Delete</button>}
          </div>

          {show && (
            <>
              <div><AddToNotebook payload={{ showId: show.id }} addToast={addToast} label="Add this show to a notebook" testid="show-to-notebook" defaultName={show.title} /></div>
              {bibles.length > 0 && (
                <label data-testid="remix-series" style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
                  📖 Mini drama and Comic storyboard: make them in a series (same cast, voices and places)
                  <select data-testid="remix-series-pick" value={series} onChange={function (e) { setSeries(e.target.value); }}
                    style={{ minHeight: 44, borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'var(--bg)', color: 'var(--text)', padding: '0 10px', fontSize: 16, fontFamily: FONT }}>
                    <option value="">No series: a one-off</option>
                    {bibles.map(function (b) { return <option key={b.id} value={b.id}>{b.title} · next is episode {b.episodes + 1}</option>; })}
                  </select>
                </label>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(230px,1fr))', gap: 8 }}>
                {KINDS.map(function (k) {
                  var busy = making === k.id;
                  return (
                    <button key={k.id} data-testid={'remix-make-' + k.id} onClick={function () { make(k.id); }} disabled={!!making || (info && !info.ai)}
                      style={Object.assign({}, chip, (making && !busy) || (info && !info.ai) ? { opacity: .5, cursor: 'not-allowed' } : null)}>
                      <span style={{ fontWeight: 600, fontSize: 15 }}>{k.icon} {busy ? 'Making…' : k.label}</span>
                      <span style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4 }}>{k.blurb}</span>
                    </button>
                  );
                })}
              </div>
              {info && info.podcast && (
                <button type="button" data-testid="remix-customise-podcast" onClick={function () { setCustomise(true); }} disabled={!!making || !info.ai}
                  style={Object.assign({}, chip, { flexDirection: 'row', alignItems: 'center', gap: 10, opacity: making || !info.ai ? .5 : 1 })}>
                  <span aria-hidden="true" style={{ fontSize: 20 }}>🎛</span>
                  <span style={{ flex: 1 }}><span style={{ display: 'block', fontWeight: 600, fontSize: 15 }}>Customise a podcast</span>
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>Format, voices, tone, length, language and your own direction</span></span>
                  <span aria-hidden="true" style={{ color: 'var(--muted)' }}>›</span>
                </button>
              )}
              {customise && info && info.podcast && (
                <CustomisePodcastSheet choices={info.podcast} usedToday={info.usedToday} dailyLimit={info.dailyLimit} voicesOn={!!info.voices}
                  busy={making === 'podcast'} onClose={function () { setCustomise(false); }} onMake={function (o) { make('podcast', o); }} />
              )}

              <div style={{ display: 'flex', gap: 8 }}>
                <VoiceTypeButton testid="remix-voice" addToast={addToast} onText={function (t) { setQuestion(function (q) { return appendText(q, t).slice(0, 500); }); }} />
                <input data-testid="remix-question" value={question} onChange={function (e) { setQuestion(e.target.value); }}
                  onKeyDown={function (e) { if (e.key === 'Enter') ask(); }} maxLength={500} aria-label="Ask your show a question"
                  placeholder="Ask your show: what did we say about…?"
                  style={{ flex: 1, minWidth: 0, minHeight: 44, borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'var(--bg)', color: 'var(--text)', padding: '0 12px', fontFamily: FONT, fontSize: 15 }} />
                <button onClick={ask} disabled={asking || !question.trim() || (info && !info.ai)}
                  style={{ minHeight: 44, padding: '0 16px', borderRadius: 10, border: 'none', background: 'var(--gold)', color: 'var(--on-gold)', fontFamily: FONT, fontWeight: 600, cursor: 'pointer', opacity: asking || !question.trim() ? .5 : 1 }}>{asking ? '…' : 'Ask'}</button>
              </div>
              {answer && <div data-testid="remix-answer" style={{ background: 'var(--surf)', borderRadius: 12, padding: 12, fontSize: 14, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>{answer}</div>}

              {show.remixes.map(function (r) {
                return <RemixCard key={r.id} remix={r} voices={info && info.voices} music={info && info.music} songsPerDay={info && info.songsPerDay} addToast={addToast} onUpdate={updateRemix} />;
              })}

              <div>
                <button onClick={function () { setShowText(!showText); }} aria-expanded={showText}
                  style={{ minHeight: 40, padding: '0 12px', borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'transparent', color: 'var(--text)', fontFamily: FONT, cursor: 'pointer' }}>
                  {showText ? 'Hide' : 'Show'} transcript ({show.words.toLocaleString()} words)
                </button>
                {show.fit && show.fit.savedPct > 0 && (
                  <p data-testid="remix-fit" style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>
                    ✂️ {show.fit.whole ? 'The AI reads your whole show' : 'The AI reads as much of your show as fits'}, squeezed {show.fit.savedPct}% (about {show.fit.tokensBefore.toLocaleString()} → {show.fit.tokensAfter.toLocaleString()} tokens): filler like “um” and repeats are dropped{show.fit.droppedLines ? ', and the ' + show.fit.droppedLines.toLocaleString() + ' lines that said least' : ''}. Numbers, names and “not” are always kept. Your transcript itself isn’t changed.
                  </p>
                )}
                {showText && <pre data-testid="remix-transcript" style={{ marginTop: 8, whiteSpace: 'pre-wrap', fontFamily: FONT, fontSize: 13, lineHeight: 1.55, color: 'var(--text)', background: 'var(--card)', borderRadius: 12, padding: 12, maxHeight: 420, overflow: 'auto' }}>{show.text}</pre>}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
