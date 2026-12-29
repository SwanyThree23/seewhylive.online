import React, { useEffect, useState } from 'react';
import { api, ui } from '../growth/api.js';
import { WHEN, DO, LANGS, whenText, doText } from './describe.js';
import TelegramPost from './TelegramPost.jsx';

// 🤖 Autopilot (server: lib/autopilot.js). The host's rules run by themselves
// in every room they host. Their AI can write rules from a plain description.

var EMPTY = { trigger: { type: 'viewer_join' }, action: { type: 'chat', text: 'Welcome {name}! 👋' } };
var RED = '#C2334D';

function RuleRow(props) {
  var r = props.rule;
  return (
    <div data-testid="ap-rule" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderTop: '1px solid rgba(var(--ink-rgb),.08)', opacity: r.enabled === false ? 0.55 : 1 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        {r.name && <div style={{ fontWeight: 700, fontSize: 14 }}>{r.name}</div>}
        <div style={{ fontSize: 14 }}><b>{whenText(r.trigger)}</b> → {doText(r.action, props.products)}</div>
        {r.fired > 0 && <div style={ui.note}>Ran {r.fired} {r.fired === 1 ? 'time' : 'times'}</div>}
      </div>
      {props.children}
    </div>
  );
}

export default function AutopilotTab(props) {
  var addToast = props.addToast || function () {};
  var [d, setD] = useState(null);
  var [desc, setDesc] = useState('');
  var [drafts, setDrafts] = useState(null);
  var [busy, setBusy] = useState('');
  var [form, setForm] = useState(null);
  var [err, setErr] = useState('');

  function load() { return api('/autopilot').then(setD).catch(function (e) { setD({ error: e.message }); }); }
  useEffect(function () { load(); }, []);
  function fail(e) { setErr(e.message); setBusy(''); }

  var draft = function (e) {
    e.preventDefault(); setBusy('draft'); setErr(''); setDrafts(null);
    api('/autopilot/draft', { method: 'POST', body: { text: desc } }).then(function (r) { setDrafts(r.rules); setBusy(''); if (r.skipped) addToast(r.skipped + ' idea(s) couldn’t be made into a rule', 'info'); }).catch(fail);
  };
  var addRule = function (rule, i) {
    setBusy('add' + (i == null ? '' : i)); setErr('');
    return api('/autopilot/rules', { method: 'POST', body: rule }).then(function () { setBusy(''); if (drafts && i != null) setDrafts(drafts.filter(function (_, j) { return j !== i; })); return load().then(function () { return true; }); }).catch(function (e) { fail(e); return false; });
  };
  var addAll = function () { var list = drafts.slice(); setDrafts(null); list.reduce(function (p, r) { return p.then(function () { return api('/autopilot/rules', { method: 'POST', body: r }); }); }, Promise.resolve()).then(load).catch(fail); };
  var addPack = function (t) {
    setBusy('t' + t.id); setErr('');
    api('/autopilot/templates/' + t.id, { method: 'POST' }).then(function (r) { setBusy(''); addToast('Added ' + r.added.length + ' rule' + (r.added.length === 1 ? '' : 's'), 'success'); if (r.error) setErr(r.error); load(); }).catch(fail);
  };
  var toggle = function (r) { api('/autopilot/rules/' + r.id, { method: 'PUT', body: { enabled: !r.enabled } }).then(load).catch(fail); };
  var del = function (r) { if (!window.confirm('Delete this rule?')) return; api('/autopilot/rules/' + r.id, { method: 'DELETE' }).then(load).catch(fail); };

  if (!d) return <div style={ui.page}><p style={ui.sub}>Loading…</p></div>;
  if (d.error) return <div style={ui.page}><div role="alert" style={{ color: RED }}>{d.error}</div></div>;

  var set = function (part, key, val) { setForm(function (f) { var n = Object.assign({}, f); n[part] = Object.assign({}, f[part]); n[part][key] = val; return n; }); };
  var setType = function (part, type) {
    var base = part === 'trigger'
      ? { type: type, minutes: type === 'every' ? 20 : type === 'after' ? 30 : undefined, word: type === 'keyword' ? 'link' : undefined, count: type === 'viewers_reach' ? 25 : undefined, minCents: type === 'gift' ? 0 : undefined }
      : { type: type, lang: type === 'speak' ? 'en' : undefined, text: type === 'speak' ? 'Welcome to {title}!' : type === 'whisper' ? 'Thanks {name}! Here’s the link I mentioned 👇' : type === 'chat' ? 'Thanks for being here, {name}!' : type === 'telegram' ? '🔴 I’m live: {title}' : type === 'offer' ? '10% off while we’re live' : undefined,
          prompt: type === 'ai_chat' ? 'Ask the viewers one fun question about the show.' : undefined, minutes: type === 'offer' ? 30 : undefined, code: type === 'offer' ? 'LIVE10' : undefined,
          linkId: type === 'spotlight' ? ((d.products[0] || {}).id || '') : undefined, keyword: type === 'spotlight' ? 'LINK' : undefined, url: type === 'pin_link' || type === 'open_page' ? 'https://' : undefined, title: type === 'pin_link' || type === 'open_page' ? '' : undefined };
    setForm(function (f) { var n = Object.assign({}, f); n[part] = base;
      if (part === 'trigger' && type === 'replay_ready') n.action = { type: 'telegram', text: '🎬 Missed {title}? The replay is up now.' };
      if (part === 'trigger' && type === 'before_show') { n.trigger.minutes = 60; n.action = { type: 'telegram', text: '⏰ {title} starts {when}. See you there!' }; }
      return n; });
  };
  var input = function (part, key, props2) {
    return <input {...props2} style={Object.assign({}, ui.input, props2 && props2.style)} value={form[part][key] == null ? '' : form[part][key]}
      onChange={function (e) { set(part, key, props2 && props2.type === 'number' ? Number(e.target.value) : e.target.value); }} />;
  };

  return (
    <div style={ui.page} data-testid="autopilot">
      <div>
        <h1 style={ui.h1}>🤖 Autopilot</h1>
        <p style={ui.sub}>Your AI runs the routine jobs in every room you host: welcoming people, thanking supporters, reminders, offers and posts to your Telegram, so you can focus on the show. Everything it posts is marked 🤖 Autopilot.</p>
      </div>

      {!d.allowed && (
        <div data-testid="ap-upgrade" style={Object.assign({}, ui.card, { borderColor: 'var(--gold)' })}>
          <div style={ui.h2}>Autopilot is part of the Pro and Studio plans</div>
          <p style={Object.assign({}, ui.sub, { marginTop: 0 })}>You can look around and plan your rules. They run once you’re on Pro or Studio.</p>
          <a href="/?tab=plans" style={Object.assign({}, ui.btn, { display: 'inline-flex', alignItems: 'center', textDecoration: 'none' })}>See plans</a>
        </div>
      )}
      {err && <div role="alert" style={{ color: RED }}>{err}</div>}

      <form onSubmit={draft} style={ui.card}>
        <div style={ui.h2}>✨ Tell your AI what to automate</div>
        <textarea data-testid="ap-desc" aria-label="What should Autopilot do?" value={desc} maxLength={600} rows={3} onChange={function (e) { setDesc(e.target.value); }}
          placeholder="e.g. Welcome everyone who joins, thank people for gifts, remind them to follow every 20 minutes, and post on my Telegram when I go live"
          style={Object.assign({}, ui.input, { minHeight: 84, resize: 'vertical' })} />
        <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="submit" data-testid="ap-draft" style={ui.btn} disabled={!d.allowed || desc.trim().length < 8 || busy === 'draft'}>{busy === 'draft' ? 'Thinking…' : 'Write my rules'}</button>
          <span style={ui.note}>You check each rule before it’s saved. Only your words go to the AI, never your chat.</span>
        </div>
        {drafts && (
          <div data-testid="ap-drafts" style={{ marginTop: 10 }}>
            {drafts.map(function (r, i) {
              return <RuleRow key={i} rule={r} products={d.products}>
                <button type="button" data-testid="ap-draft-add" style={ui.ghost} disabled={busy === 'add' + i} onClick={function () { addRule(r, i); }}>Add</button>
              </RuleRow>;
            })}
            {drafts.length > 1 && <button type="button" data-testid="ap-draft-add-all" style={Object.assign({}, ui.btn, { marginTop: 8 })} onClick={addAll}>Add all {drafts.length}</button>}
          </div>
        )}
      </form>

      <div style={ui.card}>
        <div style={ui.h2}>Quick starts</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {d.templates.map(function (t) {
            return <button key={t.id} type="button" data-testid={'ap-pack-' + t.id} style={ui.pill(false)} disabled={!d.allowed || busy === 't' + t.id}
              title={t.rules.map(function (r) { return whenText(r.trigger) + ' → ' + doText(r.action); }).join('\n')} onClick={function () { addPack(t); }}>{t.label}</button>;
          })}
        </div>
      </div>

      <div style={ui.card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={Object.assign({}, ui.h2, { flex: 1, margin: 0 })}>Your rules ({d.rules.length}/{d.maxRules})</div>
          <button type="button" data-testid="ap-new" style={ui.ghost} disabled={!d.allowed} onClick={function () { setForm(JSON.parse(JSON.stringify(EMPTY))); }}>+ New rule</button>
        </div>
        {!d.rules.length && <p style={ui.note}>No rules yet. Describe what you want above, or tap a quick start.</p>}
        {d.rules.map(function (r) {
          return <RuleRow key={r.id} rule={r} products={d.products}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}><input type="checkbox" data-testid="ap-toggle" checked={r.enabled} onChange={function () { toggle(r); }} /> On</label>
            <button type="button" style={ui.ghost} aria-label="Delete rule" onClick={function () { del(r); }}>Delete</button>
          </RuleRow>;
        })}

        {form && (
          <form data-testid="ap-form" onSubmit={function (e) { e.preventDefault(); addRule(form).then(function (ok) { if (ok) setForm(null); }); }} style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid rgba(var(--ink-rgb),.1)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label><span style={ui.label}>When</span>
              <select data-testid="ap-when" style={ui.input} value={form.trigger.type} onChange={function (e) { setType('trigger', e.target.value); }}>{WHEN.map(function (w) { return <option key={w[0]} value={w[0]}>{w[1]}</option>; })}</select></label>
            {form.trigger.type === 'every' && <label><span style={ui.label}>Minutes (5–120)</span>{input('trigger', 'minutes', { type: 'number', min: 5, max: 120 })}</label>}
            {form.trigger.type === 'before_show' && <label><span style={ui.label}>How long before</span>
              <select data-testid="ap-before" style={ui.input} value={form.trigger.minutes} onChange={function (e) { set('trigger', 'minutes', Number(e.target.value)); }}>
                {[[15, '15 minutes'], [30, '30 minutes'], [60, '1 hour'], [180, '3 hours'], [1440, '1 day']].map(function (o) { return <option key={o[0]} value={o[0]}>{o[1]}</option>; })}</select>
              <span style={ui.note}>Runs for every show on your schedule, even when you’re not live. Use {'{when}'} for “in 15 min”. Up to 6 posts a day.</span></label>}
            {form.trigger.type === 'replay_ready' && <p style={ui.note}>Posts once for each replay you put up for fans (Earn → Replays), with a link to it. Up to 6 posts a day.</p>}
            {form.trigger.type === 'after' && <label><span style={ui.label}>Minutes after I go live (1–240)</span>{input('trigger', 'minutes', { type: 'number', min: 1, max: 240, 'data-testid': 'ap-after' })}</label>}
            {form.trigger.type === 'keyword' && <label><span style={ui.label}>Chat word</span>{input('trigger', 'word', { maxLength: 30, 'data-testid': 'ap-word' })}</label>}
            {form.trigger.type === 'viewers_reach' && <label><span style={ui.label}>Number of viewers</span>{input('trigger', 'count', { type: 'number', min: 2 })}</label>}
            <label><span style={ui.label}>Do</span>
              <select data-testid="ap-do" style={ui.input} value={form.action.type} onChange={function (e) { setType('action', e.target.value); }}>{DO.filter(function (w) { return (form.trigger.type !== 'before_show' && form.trigger.type !== 'replay_ready') || w[0] === 'telegram'; }).map(function (w) { return <option key={w[0]} value={w[0]}>{w[1]}</option>; })}</select></label>
            {(form.action.type === 'chat' || form.action.type === 'telegram') && <label><span style={ui.label}>Message</span>{input('action', 'text', { maxLength: form.action.type === 'chat' ? 280 : 500, 'data-testid': 'ap-text' })}
              <span style={ui.note}>You can use {'{name}'} (the viewer), {'{title}'} (your show), {'{viewers}'} and {'{host}'}.</span></label>}
            {form.action.type === 'speak' && <>
              <label><span style={ui.label}>What to say (in this language)</span>{input('action', 'text', { maxLength: 200, 'data-testid': 'ap-say' })}</label>
              <label><span style={ui.label}>Language</span><select data-testid="ap-say-lang" style={ui.input} value={form.action.lang || 'en'} onChange={function (e) { set('action', 'lang', e.target.value); }}>{LANGS.map(function (l) { return <option key={l[0]} value={l[0]}>{l[1]}</option>; })}</select></label>
              <span style={ui.note}>Each viewer’s device reads it aloud in its own voice (no extra cost). It’s in chat too, and viewers can mute it.</span></>}
            {(form.action.type === 'chat' || form.action.type === 'speak') && <fieldset data-testid="ap-langs" style={{ border: 'none', padding: 0, margin: 0 }}>
              <span style={ui.label}>🌍 Also {form.action.type === 'speak' ? 'say' : 'post'} it in (up to 4, the AI translates)</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{LANGS.map(function (l) {
                var on = (form.action.langs || []).indexOf(l[0]) >= 0;
                var full = !on && (form.action.langs || []).length >= 4;
                return <button key={l[0]} type="button" aria-pressed={on} data-testid={'ap-lang-' + l[0]} disabled={full} style={ui.pill(on)}
                  onClick={function () { var cur = form.action.langs || []; set('action', 'langs', on ? cur.filter(function (x) { return x !== l[0]; }) : cur.concat([l[0]])); }}>{l[1]}</button>;
              })}</div></fieldset>}
            {form.action.type === 'ai_chat' && <label><span style={ui.label}>What should the AI write?</span>{input('action', 'prompt', { maxLength: 200 })}
              <span style={ui.note}>The AI gets your show title and this line, never the chat. Its message is marked 🤖 Autopilot.</span></label>}
            {form.action.type === 'spotlight' && (d.products.length
              ? <label><span style={ui.label}>Product</span><select style={ui.input} value={form.action.linkId} onChange={function (e) { set('action', 'linkId', e.target.value); }}>{d.products.map(function (p) { return <option key={p.id} value={p.id}>{p.title}{p.priceText ? ' · ' + p.priceText : ''}</option>; })}</select></label>
              : <p style={ui.note}>Add product links in Earn → Affiliates → “Shop your show” first.</p>)}
            {form.action.type === 'offer' && <div style={ui.grid(160)}>
              <label><span style={ui.label}>Offer</span>{input('action', 'text', { maxLength: 80 })}</label>
              <label><span style={ui.label}>Code (optional)</span>{input('action', 'code', { maxLength: 24 })}</label>
              <label><span style={ui.label}>Minutes</span>{input('action', 'minutes', { type: 'number', min: 1, max: 240 })}</label></div>}
            {form.action.type === 'whisper' && <>
              <label><span style={ui.label}>Private message</span>{input('action', 'text', { maxLength: 280, 'data-testid': 'ap-whisper-text' })}</label>
              <label><span style={ui.label}>Link (optional, https://…)</span>{input('action', 'url', { maxLength: 500, inputMode: 'url', placeholder: 'https://', 'data-testid': 'ap-whisper-url' })}</label>
              <span style={ui.note}>Only that person sees it, in their chat, marked “only you can see this”. Each person gets it once per show. Works with “Chat says a word” (tell viewers: “type LINK to get it”) or “Someone joins”.</span></>}
            {form.action.type === 'pin_link' && <div style={ui.grid(180)}>
              <label><span style={ui.label}>Title</span>{input('action', 'title', { maxLength: 60 })}</label>
              <label><span style={ui.label}>Link (https://…)</span>{input('action', 'url', { maxLength: 500, inputMode: 'url' })}</label></div>}
            {form.action.type === 'open_page' && <div style={ui.grid(180)}>
              <label><span style={ui.label}>Title (optional)</span>{input('action', 'title', { maxLength: 60 })}</label>
              <label><span style={ui.label}>Page or YouTube link (https://…)</span>{input('action', 'url', { maxLength: 500, inputMode: 'url', 'data-testid': 'ap-page-url' })}</label>
              <span style={ui.note}>Everyone in the room sees it, like when you show a page yourself. YouTube links play in sync.</span></div>}
            {form.action.type === 'send_to_room' && <label><span style={ui.label}>The other room’s link or code</span>{input('action', 'to', { maxLength: 300, 'data-testid': 'ap-send-to' })}
              <span style={ui.note}>Works with “I end the show” to send your fans to a friend’s show. Viewers get a 10-second card and can stay. It only goes if that room is live and public.</span></label>}
            {form.action.type === 'shuffle_tables' && <p style={ui.note}>Moves people to new lounge tables so they meet someone new. Needs at least 2 open tables.</p>}
            {form.action.type === 'telegram' && <TelegramPost action={form.action} addToast={addToast} onPhoto={function (id) { set('action', 'photoId', id || undefined); }} />}
            {form.action.type === 'telegram' && !d.telegram && <p style={ui.note}>Connect a Telegram channel or group in Settings → Telegram & WhatsApp first.</p>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" data-testid="ap-save" style={ui.btn} disabled={busy === 'add'}>Save rule</button>
              <button type="button" style={ui.ghost} onClick={function () { setForm(null); }}>Cancel</button>
            </div>
          </form>
        )}
      </div>

      <div style={ui.card}>
        <div style={ui.h2}>What Autopilot did</div>
        {!d.recent.length ? <p style={ui.note}>Nothing yet. It starts when you go live.</p> : d.recent.map(function (x, i) {
          return <div key={i} data-testid="ap-log" style={{ display: 'flex', gap: 10, fontSize: 13, padding: '4px 0' }}>
            <span style={{ color: 'var(--muted)', minWidth: 52 }}>{new Date(x.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
            <span style={{ color: x.ok ? 'inherit' : RED }}>{x.ok ? '✓' : '⚠'} {x.said}</span></div>;
        })}
        <p style={ui.note}>Limits: up to 40 actions an hour per room, 3 Telegram posts a show, and each rule waits between runs. You can pause Autopilot during a show from the room’s More menu.</p>
      </div>
    </div>
  );
}
