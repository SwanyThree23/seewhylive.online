// Episode Creator Studio extras: 9:16 preview, twist polls with a confetti
// burst for the winner, and prompt generation from the Story Bible.
import React, { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';

var GOLD = '#C9A84C';
var CREAM = '#F0E8D4';
var FONT = 'Barlow Condensed, sans-serif';

var chip = function (on, color) {
  color = color || GOLD;
  return {
    padding: '6px 12px', borderRadius: 8, fontFamily: FONT, fontWeight: 900, fontSize: 11, letterSpacing: '0.07em', cursor: 'pointer',
    background: on ? color + '22' : 'rgba(255,255,255,0.04)', border: '1px solid ' + (on ? color + '66' : 'rgba(255,255,255,0.12)'), color: on ? color : 'rgba(255,255,255,0.6)',
  };
};

/* ── 9:16 preview ───────────────────────────────────────────────────────── */
// The video stays on this device (object URL) until the creator publishes.
export function VerticalPreview(props) {
  var ep = props.episode;
  var seriesTitle = props.seriesTitle;
  var [src, setSrc] = useState(null);
  var [fit, setFit] = useState('cover');
  var [safe, setSafe] = useState(true);
  var urlRef = useRef(null);
  useEffect(function () { return function () { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }; }, []);

  function pick(e) {
    var f = e.target.files && e.target.files[0];
    if (!f) return;
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = URL.createObjectURL(f);
    setSrc(urlRef.current);
  }

  return (
    <div data-testid="vertical-preview" style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-start', marginTop: 10 }}>
      <div style={{ position: 'relative', width: 180, aspectRatio: '9 / 16', borderRadius: 14, overflow: 'hidden', background: 'linear-gradient(160deg,#241C12,#0E0C09)', border: '1px solid rgba(201,168,76,0.3)', flexShrink: 0 }}>
        {src ? (
          <video src={src} muted loop playsInline autoPlay controls={false}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: fit, background: '#000' }} />
        ) : (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14, textAlign: 'center', color: 'rgba(255,255,255,0.35)', fontSize: 11, fontFamily: FONT, letterSpacing: '0.06em' }}>
            Add a clip to see it as viewers will on a phone
          </div>
        )}
        {/* Title card, as it appears on the feed */}
        <div style={{ position: 'absolute', left: 10, right: 40, bottom: 44, color: '#fff', textShadow: '0 1px 4px rgba(0,0,0,0.8)' }}>
          <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 12, letterSpacing: '0.05em' }}>{(seriesTitle || 'Your series') + ' · S' + ep.season + 'E' + ep.ep}</div>
          <div style={{ fontSize: 11, opacity: 0.9, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{ep.title || 'Untitled episode'}</div>
        </div>
        {/* Where TikTok / Reels / Shorts put their buttons and captions */}
        {safe && (
          <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
            <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '9%', background: 'rgba(255,26,60,0.16)', borderBottom: '1px dashed rgba(255,26,60,0.6)' }} />
            <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '20%', background: 'rgba(255,26,60,0.12)', borderTop: '1px dashed rgba(255,26,60,0.6)' }} />
            <div style={{ position: 'absolute', top: '30%', bottom: '20%', right: 0, width: '16%', background: 'rgba(255,26,60,0.12)', borderLeft: '1px dashed rgba(255,26,60,0.6)' }} />
          </div>
        )}
      </div>
      <div style={{ flex: 1, minWidth: 160, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <label style={Object.assign({}, chip(false), { textAlign: 'center' })}>
          {src ? '🔁 Swap clip' : '🎞 Add clip'}
          <input data-testid="preview-file" type="file" accept="video/*" onChange={pick} style={{ display: 'none' }} />
        </label>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" onClick={function () { setFit('cover'); }} style={chip(fit === 'cover')}>Fill</button>
          <button type="button" onClick={function () { setFit('contain'); }} style={chip(fit === 'contain')}>Fit</button>
        </div>
        <button type="button" onClick={function () { setSafe(!safe); }} style={chip(safe, '#FF1A3C')}>{safe ? 'Hide' : 'Show'} app UI zones</button>
        <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', margin: 0, lineHeight: 1.4 }}>
          Red zones are covered by app buttons and captions on TikTok, Reels and Shorts. Keep faces and text out of them. The clip stays on this device.
        </p>
      </div>
    </div>
  );
}

/* ── Twist poll ─────────────────────────────────────────────────────────── */
function prefersReducedMotion() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
}

export function burstConfetti(origin) {
  if (prefersReducedMotion()) return false;
  var colors = [GOLD, '#FF1A3C', '#F0E8D4', '#60A5FA'];
  confetti({ particleCount: 90, spread: 75, startVelocity: 42, origin: origin || { y: 0.6 }, colors: colors, disableForReducedMotion: true });
  setTimeout(function () { confetti({ particleCount: 50, spread: 110, decay: 0.92, scalar: 0.8, origin: origin || { y: 0.6 }, colors: colors, disableForReducedMotion: true }); }, 180);
  return true;
}

// poll: { question, options: [{ id, text, votes }], winnerId }
export function TwistPoll(props) {
  var poll = props.poll || { question: '', options: [], winnerId: null };
  var onChange = props.onChange;
  var [draft, setDraft] = useState('');
  var [celebrate, setCelebrate] = useState(false);
  var total = poll.options.reduce(function (n, o) { return n + (o.votes || 0); }, 0);
  var locked = !!poll.winnerId;

  function update(patch) { onChange(Object.assign({}, poll, patch)); }
  function addOption() {
    var t = draft.trim();
    if (!t || poll.options.length >= 4) return;
    update({ options: poll.options.concat([{ id: String(Date.now()), text: t.slice(0, 80), votes: 0 }]) });
    setDraft('');
  }
  function vote(id, d) {
    update({ options: poll.options.map(function (o) { return o.id === id ? Object.assign({}, o, { votes: Math.max(0, (o.votes || 0) + d) }) : o; }) });
  }
  function pickWinner(id, e) {
    update({ winnerId: id });
    var r = e && e.currentTarget && e.currentTarget.getBoundingClientRect ? e.currentTarget.getBoundingClientRect() : null;
    var origin = r ? { x: (r.left + r.width / 2) / window.innerWidth, y: (r.top + r.height / 2) / window.innerHeight } : null;
    burstConfetti(origin);
    setCelebrate(true);
    setTimeout(function () { setCelebrate(false); }, 1600);
  }

  return (
    <div data-testid="twist-poll" style={{ marginTop: 10, padding: 12, borderRadius: 10, background: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.07)' }}>
      <input value={poll.question} disabled={locked} onChange={function (e) { update({ question: e.target.value.slice(0, 120) }); }}
        placeholder="What should happen next? (asked live, viewers vote)"
        style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', color: CREAM, fontSize: 13, outline: 'none' }} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
        {poll.options.map(function (o) {
          var pct = total ? Math.round((o.votes || 0) * 100 / total) : 0;
          var won = poll.winnerId === o.id;
          return (
            <div key={o.id} data-testid={won ? 'twist-winner' : 'twist-option'} style={{ position: 'relative', overflow: 'hidden', borderRadius: 8, border: '1px solid ' + (won ? GOLD : 'rgba(255,255,255,0.1)'), background: 'rgba(255,255,255,0.03)', transform: won && celebrate ? 'scale(1.03)' : 'none', transition: 'transform .25s' }}>
              <div style={{ position: 'absolute', inset: 0, width: pct + '%', background: won ? 'rgba(201,168,76,0.25)' : 'rgba(255,255,255,0.06)', transition: 'width .3s' }} />
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px' }}>
                <span style={{ flex: 1, fontSize: 13, color: won ? GOLD : CREAM, fontWeight: won ? 700 : 400 }}>{won ? '🏆 ' : ''}{o.text}</span>
                <span style={{ fontFamily: FONT, fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>{(o.votes || 0) + ' · ' + pct + '%'}</span>
                {!locked && <button type="button" aria-label="Remove a vote" onClick={function () { vote(o.id, -1); }} style={chip(false)}>−</button>}
                {!locked && <button type="button" aria-label="Add a vote" onClick={function () { vote(o.id, 1); }} style={chip(false)}>+</button>}
                {!locked && <button type="button" data-testid="pick-winner" onClick={function (e) { pickWinner(o.id, e); }} style={chip(true)}>Pick</button>}
              </div>
            </div>
          );
        })}
      </div>
      {!locked && poll.options.length < 4 && (
        <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
          <input value={draft} onChange={function (e) { setDraft(e.target.value); }} onKeyDown={function (e) { if (e.key === 'Enter') addOption(); }}
            placeholder={'Twist option ' + (poll.options.length + 1)}
            style={{ flex: 1, padding: '7px 10px', borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', color: CREAM, fontSize: 13, outline: 'none' }} />
          <button type="button" data-testid="add-twist" onClick={addOption} style={chip(true)}>Add</button>
        </div>
      )}
      {locked && (
        <button type="button" onClick={function () { update({ winnerId: null }); }} style={Object.assign({}, chip(false), { marginTop: 8 })}>Reopen poll</button>
      )}
    </div>
  );
}

/* ── Prompts from the Story Bible ───────────────────────────────────────── */
var TONE_LOOK = {
  'Dark & Gritty': 'low-key lighting, desaturated teal and amber, hard shadows, film grain',
  'Lighthearted': 'bright soft daylight, warm pastel palette, playful framing',
  'Suspenseful': 'tight framing, cold blue shadows, slow push-ins, shallow depth of field',
  'Inspirational': 'golden-hour backlight, lens flare, wide hopeful compositions',
  'Raw & Real': 'handheld documentary feel, natural light, real locations',
  'Cinematic': 'anamorphic widescreen look, rich contrast, motivated practical lights',
};
var GENRE_BEAT = {
  Thriller: 'a secret about to surface', Drama: 'a choice that costs someone everything', 'Sci-Fi': 'a discovery that bends the rules of the world',
  Comedy: 'a plan going hilariously wrong', Romance: 'two people who should not fall for each other', Horror: 'something wrong hiding in plain sight',
  Action: 'a race against the clock', Documentary: 'the real person behind the headline',
};

function characterList(text) {
  return String(text || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean).slice(0, 6).map(function (l) {
    var m = l.match(/^([^:—-]{1,40})\s*[:—-]\s*(.+)$/);
    return m ? { name: m[1].trim(), role: m[2].trim() } : { name: l.slice(0, 40), role: '' };
  });
}

export function buildPrompts(bible) {
  var title = (bible.title || '').trim() || 'Untitled series';
  var logline = (bible.logline || '').trim();
  if (!logline) return [];
  var look = TONE_LOOK[bible.tone] || TONE_LOOK.Cinematic;
  var Look = look.charAt(0).toUpperCase() + look.slice(1);
  var genre = bible.genre || 'Drama';
  var world = (bible.world || '').trim();
  var chars = characterList(bible.characters);
  var lead = chars[0];
  var vertical = 'vertical 9:16, framed for a phone screen, subject centered in the upper two thirds';
  var setting = world ? ' Setting: ' + world.replace(/\s+/g, ' ').slice(0, 220) + '.' : '';
  var out = [
    { id: 'poster', label: 'Key art / cover', text: genre + ' series key art for "' + title + '". ' + logline + setting + ' ' + Look + ', ' + vertical + ', bold negative space at the top for the title. No text, no watermark.' },
    { id: 'hook', label: '3-second hook shot', text: 'Opening shot of a ' + genre.toLowerCase() + ' short drama: ' + logline + ' Start on the most surprising moment, ' + (GENRE_BEAT[genre] || 'a turning point') + '. ' + Look + ', ' + vertical + ', fast push-in.' },
    { id: 'world', label: 'World / establishing shot', text: 'Establishing shot for "' + title + '".' + (setting || ' ' + logline) + ' ' + Look + ', ' + vertical + ', no people in the foreground.' },
  ];
  chars.forEach(function (c, i) {
    out.push({ id: 'char' + i, label: 'Character: ' + c.name, text: 'Character reference portrait of ' + c.name + (c.role ? ', ' + c.role : '') + ', for the ' + genre.toLowerCase() + ' series "' + title + '". Consistent face, wardrobe and hair for every episode. ' + Look + ', ' + vertical + ', neutral background.' });
  });
  out.push({ id: 'cliff', label: 'Cliffhanger / twist poll', text: 'End-of-episode cliffhanger for "' + title + '": ' + logline + ' ' + (lead ? lead.name + ' faces ' : 'The lead faces ') + (GENRE_BEAT[genre] || 'an impossible choice') + '. Freeze on the reaction. Then ask viewers: what happens next? Give two or three twist options.' });
  return out;
}

export function PromptKit(props) {
  var bible = props.bible;
  var prompts = buildPrompts(bible);
  var [copied, setCopied] = useState(null);
  function copy(p) {
    try {
      navigator.clipboard.writeText(p.text).then(function () { setCopied(p.id); setTimeout(function () { setCopied(null); }, 1500); });
    } catch (e) {}
  }
  return (
    <div data-testid="prompt-kit">
      <p style={{ fontFamily: FONT, fontWeight: 900, fontSize: 14, color: GOLD, margin: '0 0 4px' }}>✨ Prompts from your logline</p>
      {!prompts.length ? (
        <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', margin: 0 }}>Write a logline above and prompts for key art, the hook shot, the world, each character and the cliffhanger appear here, ready to paste into your image or video tool.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
          {prompts.map(function (p) {
            return (
              <div key={p.id} data-testid="prompt" style={{ padding: 10, borderRadius: 10, background: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.07)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <span style={{ flex: 1, fontFamily: FONT, fontWeight: 900, fontSize: 11, letterSpacing: '0.08em', color: 'rgba(255,255,255,0.55)', textTransform: 'uppercase' }}>{p.label}</span>
                  <button type="button" onClick={function () { copy(p); }} style={chip(copied === p.id, '#22C55E')}>{copied === p.id ? '✓ Copied' : 'Copy'}</button>
                </div>
                <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.45, color: CREAM }}>{p.text}</p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
