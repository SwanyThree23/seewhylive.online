import React, { useState } from 'react';

// Customise podcast (Remix Studio): pick a format, one or two hosts and
// their voices, a tone, a length and a language, and add your own direction.
// The choices come from the server (GET /api/remix → podcast); the sheet
// sends them with POST /api/remix/:id/make { kind: 'podcast', podcast }.
// props: { choices, usedToday, dailyLimit, voicesOn, busy, onMake(opts), onClose() }

var FONT = "Inter,'DM Sans',system-ui,sans-serif";
var TRY = [
  ['🎬 Cold open', 'Open with the most exciting moment before the intro.'],
  ['❓ End with a question', 'End by asking listeners a question to answer in the comments.'],
  ['🙋 Name the guests', 'Mention the guests by name when their moments come up.'],
  ['👨‍👩‍👧 Family-friendly', 'Keep it family-friendly.'],
  ['⏱ Timestamps', 'Say roughly when in the show each moment happened.'],
];
var VOICE_NOTE = { alloy: 'even', ash: 'clear', coral: 'bright', echo: 'soft', fable: 'storyteller', nova: 'friendly', onyx: 'deep', sage: 'calm', shimmer: 'light' };
var KEY = 'sw_podcast_opts';

function saved() { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; } }

export default function CustomisePodcastSheet(props) {
  var c = props.choices;
  var s0 = saved();
  var [format, setFormat] = useState(c.formats.some(function(f) { return f.id === s0.format; }) ? s0.format : c.formats[0].id);
  var [hosts, setHosts] = useState(s0.hosts === 1 ? 1 : 2);
  var [voiceA, setVoiceA] = useState(c.voices.indexOf(s0.voiceA) >= 0 ? s0.voiceA : c.defaultVoices.A);
  var [voiceB, setVoiceB] = useState(c.voices.indexOf(s0.voiceB) >= 0 ? s0.voiceB : c.defaultVoices.B);
  var [tone, setTone] = useState(c.tones.indexOf(s0.tone) >= 0 ? s0.tone : c.tones[0]);
  var [minutes, setMinutes] = useState(c.minutes.indexOf(s0.minutes) >= 0 ? s0.minutes : 5);
  var [lang, setLang] = useState(c.langs.indexOf(s0.lang) >= 0 ? s0.lang : 'English');
  var [direction, setDirection] = useState('');
  var fmt = c.formats.filter(function(f) { return f.id === format; })[0];
  var solo = fmt.hosts === 1;
  var nHosts = solo ? 1 : hosts;
  var used = props.usedToday || 0;
  var limit = props.dailyLimit || 30;
  var left = Math.max(0, limit - used);

  var make = function() {
    var o = { format: format, hosts: nHosts, voiceA: voiceA, voiceB: voiceB, tone: tone, minutes: minutes, lang: lang, direction: direction.trim() };
    try { localStorage.setItem(KEY, JSON.stringify(Object.assign({}, o, { direction: undefined }))); } catch (e) {}
    props.onMake(o);
  };
  var addTry = function(t) { setDirection(function(d) { return ((d.trim() ? d.trim() + ' ' : '') + t).slice(0, 300); }); };

  var label = { fontSize: 13, fontWeight: 700, color: 'var(--text)', margin: '14px 0 6px' };
  var field = { minHeight: 44, borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'var(--bg)', color: 'var(--text)', padding: '0 10px', fontFamily: FONT, fontSize: 15 };
  var pill = function(on) { return { minHeight: 40, padding: '0 14px', borderRadius: 999, cursor: 'pointer', fontFamily: FONT, fontSize: 14, border: '1px solid ' + (on ? 'var(--gold)' : 'rgba(var(--gold-rgb),.3)'), background: on ? 'rgba(var(--gold-rgb),.18)' : 'transparent', color: 'var(--text)', fontWeight: on ? 700 : 500 }; };
  var voiceSelect = function(name, v, set) {
    return (
      <label style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 140px', fontSize: 12, color: 'var(--muted)' }}>
        {name}
        <select value={v} onChange={function(e) { set(e.target.value); }} style={field} aria-label={name + ' voice'}>
          {c.voices.map(function(x) { return <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}{VOICE_NOTE[x] ? ' · ' + VOICE_NOTE[x] : ''}</option>; })}
        </select>
      </label>
    );
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="pc-title" data-testid="podcast-customise"
      style={{ position: 'fixed', inset: 0, zIndex: 3000, background: 'rgba(0,0,0,.55)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={function(e) { if (e.target === e.currentTarget) props.onClose(); }}>
      <div style={{ width: '100%', maxWidth: 640, maxHeight: '94vh', display: 'flex', flexDirection: 'column', background: 'var(--card)', color: 'var(--text)', borderRadius: '16px 16px 0 0', fontFamily: FONT }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px 4px' }}>
          <div id="pc-title" style={{ fontSize: 19, fontWeight: 700 }}>🎧 Customise podcast</div>
          <button type="button" onClick={props.onClose} aria-label="Close" style={{ minWidth: 44, minHeight: 44, background: 'none', border: 0, color: 'var(--text)', fontSize: 20, cursor: 'pointer' }}>✕</button>
        </div>
        <div style={{ overflowY: 'auto', padding: '0 16px 12px' }}>
          <div style={label}>Format</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(170px,1fr))', gap: 8 }}>
            {c.formats.map(function(f) {
              var on = f.id === format;
              return (
                <button key={f.id} type="button" data-testid={'pc-format-' + f.id} aria-pressed={on} onClick={function() { setFormat(f.id); }}
                  style={{ position: 'relative', textAlign: 'left', minHeight: 72, padding: '10px 12px', borderRadius: 12, cursor: 'pointer', fontFamily: FONT, border: '2px solid ' + (on ? 'var(--gold)' : 'rgba(var(--gold-rgb),.2)'), background: on ? 'rgba(var(--gold-rgb),.12)' : 'var(--surf)', color: 'var(--text)' }}>
                  <div style={{ fontWeight: 700, fontSize: 14, paddingRight: 18 }}>{f.label}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4, marginTop: 2 }}>{f.blurb}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{f.hosts === 1 ? '1 voice' : '1 or 2 voices'}</div>
                  {on && <span aria-hidden="true" style={{ position: 'absolute', top: 8, right: 10, color: 'var(--gold-ink)', fontWeight: 800 }}>✓</span>}
                </button>
              );
            })}
          </div>

          <div style={label}>Hosts and voices</div>
          {!solo && (
            <div role="radiogroup" aria-label="How many hosts" style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
              {[1, 2].map(function(n) { return <button key={n} type="button" role="radio" aria-checked={hosts === n} onClick={function() { setHosts(n); }} style={pill(hosts === n)}>{n === 1 ? 'One host' : 'Two hosts'}</button>; })}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {voiceSelect(nHosts === 1 ? 'Host' : 'Host 1 (Ava)', voiceA, setVoiceA)}
            {nHosts === 2 && voiceSelect('Host 2 (Ben)', voiceB, setVoiceB)}
          </div>
          {!props.voicesOn && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>Voices aren’t switched on for this server yet: you’ll get the script, and the audio once they are.</div>}

          <div style={label}>Tone</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {c.tones.map(function(t) { return <button key={t} type="button" aria-pressed={tone === t} onClick={function() { setTone(t); }} style={pill(tone === t)}>{t[0].toUpperCase() + t.slice(1)}</button>; })}
          </div>

          <div style={label}><label htmlFor="pc-direction">Your direction (optional)</label></div>
          <textarea id="pc-direction" data-testid="pc-direction" value={direction} maxLength={300} rows={3} onChange={function(e) { setDirection(e.target.value); }}
            placeholder="How should it sound? e.g. Start with the giveaway, keep each segment short."
            style={Object.assign({}, field, { width: '100%', boxSizing: 'border-box', padding: 10, resize: 'vertical', lineHeight: 1.45 })} />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 6 }}>
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>Try:</span>
            {TRY.map(function(t) {
              return <button key={t[0]} type="button" onClick={function() { addTry(t[1]); }} disabled={direction.length + t[1].length > 300}
                style={Object.assign({}, pill(false), { minHeight: 36, fontSize: 13, padding: '0 10px' })}>{t[0]}</button>;
            })}
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <label style={{ flex: '1 1 150px' }}><div style={label}>Language</div>
              <select data-testid="pc-lang" value={lang} onChange={function(e) { setLang(e.target.value); }} style={Object.assign({}, field, { width: '100%' })}>
                {c.langs.map(function(l) { return <option key={l} value={l}>{l}</option>; })}
              </select>
            </label>
            <label style={{ flex: '1 1 150px' }}><div style={label}>Length</div>
              <select data-testid="pc-minutes" value={minutes} onChange={function(e) { setMinutes(parseInt(e.target.value, 10)); }} style={Object.assign({}, field, { width: '100%' })}>
                {c.minutes.map(function(m) { return <option key={m} value={m}>About {m} min</option>; })}
              </select>
            </label>
          </div>
        </div>

        <div style={{ borderTop: '1px solid rgba(127,127,127,.2)', padding: '10px 16px calc(12px + env(safe-area-inset-bottom))', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div data-testid="pc-usage" style={{ flex: '1 1 180px', minWidth: 0 }}>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 4 }}>AI use today: {used} of {limit}{left ? ' · this uses 1' : ''}</div>
            <div aria-hidden="true" style={{ height: 6, borderRadius: 3, background: 'rgba(127,127,127,.22)', overflow: 'hidden', display: 'flex' }}>
              <div style={{ width: Math.min(100, used / limit * 100) + '%', background: 'var(--gold)' }} />
              {left > 0 && <div style={{ width: Math.min(100 - used / limit * 100, 100 / limit) + '%', background: 'repeating-linear-gradient(45deg, rgba(var(--gold-rgb),.75) 0 3px, rgba(var(--gold-rgb),.3) 3px 6px)' }} />}
            </div>
          </div>
          <button type="button" data-testid="pc-make" onClick={make} disabled={props.busy || !left}
            style={{ minHeight: 48, padding: '0 22px', borderRadius: 12, border: 0, background: !left ? 'rgba(127,127,127,.3)' : 'var(--gold)', color: 'var(--on-gold)', fontFamily: FONT, fontWeight: 700, fontSize: 16, cursor: props.busy || !left ? 'default' : 'pointer' }}>
            {props.busy ? 'Making…' : !left ? 'Limit reached today' : 'Make podcast'}
          </button>
        </div>
      </div>
    </div>
  );
}
