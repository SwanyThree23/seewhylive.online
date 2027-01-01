import React, { useEffect, useRef, useState } from 'react';
import { LANGS, langLabel, isRtl, cues, clockTime, toTxt, toVtt, fileName, TR_LANGS, trLabel, linesIn, baseMs } from '../captions.js';
import SwSelect from './SwSelect.jsx';

// Captions sheet. props: canCaption (host), ccEnabled, onToggleCc, lang,
// onLang, lines, base (ms the stream went live), showOnVideo,
// onShowOnVideo, title, loading, truncated, onClose
var COND = "'Barlow Condensed',sans-serif";
var MONO = "'DM Mono',monospace";
var AC = 'var(--ac, #FF1564)';

function download(name, text, type) {
  var blob = new Blob([text], { type: type + ';charset=utf-8' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
}

function Switch(props) {
  return (
    <button type="button" role="switch" aria-checked={!!props.on} aria-label={props.label} onClick={props.onClick} data-testid={props.testid}
      style={{ width: 46, height: 26, borderRadius: 13, border: 'none', padding: 3, background: props.on ? AC : 'rgba(var(--ink-rgb),.2)', cursor: 'pointer', display: 'flex', justifyContent: props.on ? 'flex-end' : 'flex-start', flexShrink: 0 }}>
      <span style={{ width: 20, height: 20, borderRadius: 10, background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.3)' }} />
    </button>
  );
}

export default function CaptionsPanel(props) {
  var listRef = useRef(null);
  var [copied, setCopied] = useState(false);
  var lines = props.lines || [];
  var cs = cues(lines, props.base);
  var hasTr = lines.some(function (l) { return l.tr; });
  var [dlTr, setDlTr] = useState(false);
  var out = linesIn(lines, dlTr && hasTr);
  var lang = lines.length ? lines[lines.length - 1].lang : props.lang;
  var meta = { title: props.title || 'Live captions', lang: lang, when: new Date(baseMs(props.base) || (lines[0] && lines[0].ts) || Date.now()).toLocaleString() };

  useEffect(function () {
    var el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines.length]);

  var row = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '8px 0', borderBottom: '1px solid rgba(var(--ink-rgb),.08)' };
  var btn = { flex: 1, minHeight: 40, borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'transparent', color: 'var(--text)', fontFamily: COND, fontWeight: 700, fontSize: 14, cursor: lines.length ? 'pointer' : 'default', opacity: lines.length ? 1 : 0.45 };
  return (
    <div data-testid="captions-panel" role="dialog" aria-label="Captions"
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={props.onClose}>
      <div onClick={function (e) { e.stopPropagation(); }}
        style={{ width: '100%', maxWidth: 560, maxHeight: '88vh', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', background: 'var(--bg)', color: 'var(--text)', borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: '16px 16px calc(16px + env(safe-area-inset-bottom))', fontFamily: COND }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <div style={{ fontWeight: 800, fontSize: 18 }}>Captions</div>
          <button type="button" onClick={props.onClose} aria-label="Close" style={{ background: 'none', border: 'none', fontSize: 18, color: 'var(--muted)', cursor: 'pointer' }}>✕</button>
        </div>

        {props.canCaption && (
          <>
            <div style={row}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>Caption my mic</div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Speech to text in your browser, sent to everyone in the room.{props.live === false && props.ccEnabled ? ' Starts when you go live.' : ''}</div>
              </div>
              <Switch on={props.ccEnabled} label="Caption my mic" onClick={props.onToggleCc} testid="cc-toggle" />
            </div>
            <label style={Object.assign({}, row, { cursor: 'pointer' })}>
              <span style={{ fontWeight: 700, fontSize: 15 }}>I'm speaking</span>
              <SwSelect value={props.lang} onChange={function (e) { props.onLang(e.target.value); }} aria-label="Spoken language" data-testid="cc-lang"
                style={{ maxWidth: 210, minHeight: 36, borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'var(--bg)', color: 'var(--text)', fontFamily: COND, fontSize: 14, padding: '0 8px' }}>
                {LANGS.map(function (l) { return <option key={l[0]} value={l[0]}>{l[1]}</option>; })}
              </SwSelect>
            </label>
          </>
        )}
        <div style={row}>
          <span style={{ fontWeight: 700, fontSize: 15 }}>Show captions on the video</span>
          <Switch on={props.showOnVideo} label="Show captions on the video" onClick={props.onShowOnVideo} testid="cc-show" />
        </div>
        {props.onTrLang && (
          <label style={Object.assign({}, row, { cursor: 'pointer' })}>
            <span>
              <span style={{ display: 'block', fontWeight: 700, fontSize: 15 }}>Translate captions to</span>
              {props.trLang && props.trAvailable === false && <span style={{ display: 'block', fontSize: 12, color: '#B86E0A' }}>Translation isn't set up on this server yet.</span>}
            </span>
            <SwSelect value={props.trLang || ''} onChange={function (e) { props.onTrLang(e.target.value); }} aria-label="Translate captions to" data-testid="cc-tr"
              style={{ maxWidth: 190, minHeight: 36, borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'var(--bg)', color: 'var(--text)', fontFamily: COND, fontSize: 14, padding: '0 8px' }}>
              <option value="">Off (as spoken)</option>
              {TR_LANGS.map(function (l) { return <option key={l[0]} value={l[0]}>{l[1]}</option>; })}
            </SwSelect>
          </label>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', margin: '12px 0 6px' }}>
          <div style={{ fontWeight: 800, fontSize: 14 }}>Transcript</div>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>{lines.length ? langLabel(lang) + ' · ' + lines.length + (lines.length === 1 ? ' line' : ' lines') : ''}</div>
        </div>
        <div ref={listRef} data-testid="cc-transcript" aria-live="polite" dir={isRtl(lang) ? 'rtl' : 'ltr'}
          style={{ flex: 1, minHeight: 120, maxHeight: '38vh', overflowY: 'auto', border: '1px solid rgba(var(--ink-rgb),.1)', borderRadius: 10, padding: '8px 10px' }}>
          {props.loading && !lines.length && <div style={{ fontSize: 13, color: 'var(--muted)' }}>Loading the transcript…</div>}
          {!props.loading && !lines.length && (
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>
              {props.canCaption ? 'Turn on "Caption my mic" and start talking: lines appear here.' : 'No captions yet. They appear here when the host turns captions on.'}
            </div>
          )}
          {props.truncated && <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>Showing the most recent part of a long transcript.</div>}
          {cs.map(function (c, i) {
            return (
              <div key={i} style={{ display: 'flex', gap: 8, fontSize: 14, lineHeight: 1.45, padding: '2px 0' }}>
                <span style={{ fontFamily: MONO, fontSize: 11, color: 'var(--muted)', minWidth: 44, paddingTop: 2, direction: 'ltr' }}>{clockTime(c.start)}</span>
                <span>
                  {lines[i] && lines[i].tr ? <><span>{lines[i].tr}</span><span dir="auto" style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>{c.text}</span></> : c.text}
                </span>
              </div>
            );
          })}
        </div>

        {hasTr && (
          <div role="radiogroup" aria-label="Download language" style={{ display: 'flex', gap: 6, marginTop: 10, fontSize: 13, alignItems: 'center' }}>
            <span style={{ color: 'var(--muted)' }}>Download in</span>
            {[[false, 'As spoken'], [true, trLabel(props.trLang) || 'Translation']].map(function (o) {
              var on = dlTr === o[0];
              return <button key={String(o[0])} type="button" role="radio" aria-checked={on} onClick={function () { setDlTr(o[0]); }}
                style={{ minHeight: 30, padding: '0 10px', borderRadius: 999, border: '1px solid ' + (on ? AC : 'rgba(var(--ink-rgb),.15)'), background: on ? 'rgba(255,21,100,.1)' : 'transparent', color: 'var(--text)', fontFamily: COND, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{o[1]}</button>;
            })}
          </div>
        )}
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button type="button" disabled={!lines.length} data-testid="cc-txt" style={btn}
            onClick={function () { download(fileName(props.title, 'txt'), toTxt(out, props.base, meta), 'text/plain'); }}>Download .txt</button>
          <button type="button" disabled={!lines.length} data-testid="cc-vtt" style={btn}
            onClick={function () { download(fileName(props.title, 'vtt'), toVtt(out, props.base, meta), 'text/vtt'); }}>Download .vtt</button>
          <button type="button" disabled={!lines.length} style={btn}
            onClick={function () {
              if (!navigator.clipboard) return;
              navigator.clipboard.writeText(toTxt(out, props.base, meta)).then(function () { setCopied(true); setTimeout(function () { setCopied(false); }, 1500); }).catch(function () {});
            }}>{copied ? 'Copied' : 'Copy'}</button>
        </div>
      </div>
    </div>
  );
}
