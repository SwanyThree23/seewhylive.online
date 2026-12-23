import React, { useEffect, useRef, useState } from 'react';
import TemplatePicker from './TemplatePicker.jsx';
import VoiceTypeButton, { appendText } from './VoiceTypeButton.jsx';
import { takeTemplate } from '../templates.js';
import { ensureMotion, shake } from '../motion.js';

// The creator's newsletter: write an issue, send yourself a test copy, send
// it to the fans who signed up. Shows a sign-up count (never who) and past
// issues with how many emails went out. API: /api/newsletter/mine*.

var FONT = "Inter,'DM Sans',system-ui,sans-serif";
function token() { try { return localStorage.getItem('sw_token') || ''; } catch (e) { return ''; } }
function api(path, opts) {
  opts = opts || {};
  return fetch('/api/newsletter' + path, { method: opts.method || 'GET', headers: Object.assign({ Authorization: 'Bearer ' + token() }, opts.body ? { 'Content-Type': 'application/json' } : {}), body: opts.body ? JSON.stringify(opts.body) : undefined })
    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || 'Something went wrong'); e.status = r.status; throw e; } return j; }); });
}
function when(t) { return new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }

export default function NewsletterTab(props) {
  var toast = props.addToast || function () {};
  var [data, setData] = useState(null);
  var [loadErr, setLoadErr] = useState('');
  var [subject, setSubject] = useState('');
  var [body, setBody] = useState('');
  // An issue handed over from Templates.
  useEffect(function () {
    var t = takeTemplate('newsletter');
    if (!t) return;
    if (t.subject) setSubject(String(t.subject).slice(0, 120));
    if (t.body) setBody(String(t.body));
  }, []);
  var [busy, setBusy] = useState('');
  var [confirm, setConfirm] = useState(false);
  var [sentNote, setSentNote] = useState('');
  var sendRef = useRef(null);
  useEffect(ensureMotion, []);
  var load = function () { api('/mine').then(function (d) { setData(d); setLoadErr(''); }, function (e) { setLoadErr(e.message); }); };
  useEffect(load, []);
  // Refresh while an issue is still going out.
  useEffect(function () {
    if (!data || !data.issues.some(function (i) { return i.status === 'sending'; })) return;
    var t = setTimeout(load, 4000); return function () { clearTimeout(t); };
  }, [data]);

  var wait = data && data.nextAllowedAt > Date.now() ? data.nextAllowedAt : 0;
  var ready = subject.trim() && body.trim().length >= 10;
  var test = function () {
    setBusy('test');
    api('/mine/test', { method: 'POST', body: { subject: subject, body: body } })
      .then(function () { toast('Test copy sent to your email', 'success'); }, function (e) { toast(e.message, 'error'); })
      .finally(function () { setBusy(''); });
  };
  var send = function () {
    setBusy('send'); setConfirm(false);
    api('/mine/send', { method: 'POST', body: { subject: subject, body: body } })
      .then(function (d) { setData(d); setSubject(''); setBody(''); setSentNote('Sending to ' + d.issue.recipients + (d.issue.recipients === 1 ? ' fan' : ' fans')); setTimeout(function () { setSentNote(''); }, 4000); },
        function (e) { shake(sendRef.current); toast(e.message, 'error'); })
      .finally(function () { setBusy(''); });
  };
  var input = { width: '100%', boxSizing: 'border-box', padding: 10, borderRadius: 10, border: '1px solid rgba(var(--gold-rgb),.3)', background: 'var(--surf)', color: 'var(--text)', fontFamily: FONT, fontSize: 14 };
  var btn = function (primary) { return { minHeight: 42, padding: '0 16px', borderRadius: 999, border: primary ? 'none' : '1px solid rgba(var(--gold-rgb),.4)', background: primary ? 'var(--gold)' : 'transparent', color: primary ? 'var(--on-gold)' : 'var(--text)', fontFamily: FONT, fontWeight: 700, fontSize: 14, cursor: 'pointer' }; };

  if (loadErr) return <div style={{ padding: 20, fontFamily: FONT, color: 'var(--muted)' }}>{loadErr}</div>;
  if (!data) return <div style={{ padding: 20, fontFamily: FONT, color: 'var(--muted)' }}>Loading…</div>;
  return (
    <div data-testid="newsletter-tab" style={{ maxWidth: 680, margin: '0 auto', padding: '16px 14px 60px', display: 'flex', flexDirection: 'column', gap: 14, fontFamily: FONT }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 22, color: 'var(--text)' }}>Newsletter</h2>
        <p style={{ margin: '4px 0 0', fontSize: 14, color: 'var(--muted)', lineHeight: 1.5 }}>
          <strong data-testid="newsletter-count" style={{ color: 'var(--text)' }}>{data.subscribers}</strong> {data.subscribers === 1 ? 'fan has' : 'fans have'} signed up. Fans sign up from your live room, and you never see their addresses. Every email has an unsubscribe link.
        </p>
      </div>
      <div style={{ background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.22)', borderRadius: 14, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <TemplatePicker use="newsletter" testid="newsletter-template" hasText={!!(subject.trim() || body.trim())}
          onPick={function (t) { setSubject(String(t.subject || '').slice(0, 120)); setBody(String(t.body || '')); }} style={{ alignSelf: 'flex-start' }} />
        <label style={{ fontSize: 12, color: 'var(--muted)', display: 'flex', flexDirection: 'column', gap: 4 }}>Subject
          <input data-testid="newsletter-subject" value={subject} maxLength={120} onChange={function (e) { setSubject(e.target.value); }} placeholder="What's coming up this week" style={input} />
        </label>
        <label style={{ fontSize: 12, color: 'var(--muted)', display: 'flex', flexDirection: 'column', gap: 4 }}>Message
          <textarea data-testid="newsletter-body" value={body} maxLength={8000} rows={9} onChange={function (e) { setBody(e.target.value); }}
            placeholder={'Show dates, a new song, a clip worth watching.\n\nLinks work: paste them as they are.'} style={Object.assign({}, input, { lineHeight: 1.55, resize: 'vertical' })} />
          <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
            <VoiceTypeButton testid="newsletter-voice" addToast={props.addToast} onText={function (t) { setBody(function (b) { return appendText(b, t).slice(0, 8000); }); }} />
            <span style={{ marginLeft: 'auto' }}>{body.length}/8000</span>
          </span>
        </label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" data-testid="newsletter-test" disabled={!ready || !!busy || !data.emailReady} onClick={test} style={Object.assign(btn(false), { opacity: ready && data.emailReady ? 1 : .5 })}>{busy === 'test' ? 'Sending…' : 'Send me a test'}</button>
          {!confirm
            ? <button type="button" ref={sendRef} data-testid="newsletter-send" disabled={!ready || !!busy || !!wait || !data.subscribers || !data.emailReady} onClick={function () { setConfirm(true); }}
                style={Object.assign(btn(true), { opacity: ready && !wait && data.subscribers && data.emailReady ? 1 : .5 })}>{busy === 'send' ? 'Sending…' : 'Send to ' + data.subscribers + (data.subscribers === 1 ? ' fan' : ' fans')}</button>
            : <span style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, color: 'var(--text)' }}>Send now? It can&rsquo;t be unsent.
                <button type="button" data-testid="newsletter-confirm" onClick={send} style={btn(true)}>Yes, send</button>
                <button type="button" onClick={function () { setConfirm(false); }} style={btn(false)}>Not yet</button></span>}
          {sentNote && <span data-testid="newsletter-sent" style={{ fontSize: 13, color: 'var(--text)' }}><span className="sw-okmark sm">✓</span>{sentNote}</span>}
        </div>
        {!data.emailReady && <span data-testid="newsletter-noemail" style={{ fontSize: 12, color: 'var(--muted)' }}>Email sending isn&rsquo;t switched on for this site yet, so issues can&rsquo;t go out. Fans can still sign up.</span>}
        {!!wait && <span data-testid="newsletter-wait" style={{ fontSize: 12, color: 'var(--muted)' }}>One issue every 20 hours. The next can go {when(wait)}.</span>}
        {!data.subscribers && <span style={{ fontSize: 12, color: 'var(--muted)' }}>No sign-ups yet. You can still write and send yourself a test.</span>}
      </div>
      {data.issues.length > 0 && (
        <div>
          <h3 style={{ margin: '6px 0 8px', fontSize: 15, color: 'var(--text)' }}>Sent</h3>
          <ul data-testid="newsletter-issues" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {data.issues.map(function (i) {
              return (
                <li key={i.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '10px 12px', background: 'var(--card)', borderRadius: 10, fontSize: 13, color: 'var(--text)', flexWrap: 'wrap' }}>
                  <strong style={{ fontWeight: 600 }}>{i.subject}</strong>
                  <span style={{ color: 'var(--muted)' }}>{when(i.sentAt)} · {i.status === 'sending' ? 'sending to ' + i.recipients + '…' : i.sent + ' delivered' + (i.failed ? ', ' + i.failed + ' failed' : '')}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
