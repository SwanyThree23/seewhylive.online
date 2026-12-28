import React, { useEffect, useState } from 'react';

// 💬 Telegram & WhatsApp (server/lib/messengers.js, server/lib/telegramBot.js)
//   · Community links: the creator's WhatsApp Channel/group and Telegram
//     channel/group, shown to viewers in their live room.
//   · Telegram live alerts: the SeeWhy bot posts "I'm live" in the creator's
//     channel or group, and messages fans who tapped "Telegram alerts".

var FONT = "'Barlow Condensed',sans-serif";
var MONO = "'DM Mono',monospace";
var CARD = { background: 'rgba(var(--surf-rgb),.8)', border: '1px solid rgba(var(--gold-rgb),.12)', borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 };
var LABEL = { fontFamily: MONO, fontSize: 8, color: 'var(--gold-ink)', letterSpacing: 1.2 };
var TEXT = { fontFamily: FONT, fontSize: 15, color: 'var(--text)', margin: 0, lineHeight: 1.4 };
var NOTE = { fontFamily: FONT, fontSize: 13, color: 'var(--muted)', margin: 0, lineHeight: 1.4 };
var BTN = { minHeight: 40, padding: '8px 14px', borderRadius: 10, border: 'none', background: 'var(--gold)', color: '#fff', fontFamily: FONT, fontSize: 15, fontWeight: 700, cursor: 'pointer', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' };
var GHOST = Object.assign({}, BTN, { background: 'transparent', color: 'var(--text)', border: '1px solid rgba(var(--ink-rgb),.2)' });
var INPUT = { width: '100%', boxSizing: 'border-box', padding: '9px 10px', borderRadius: 8, border: '1px solid rgba(var(--ink-rgb),.18)', background: 'var(--bg)', color: 'var(--text)', fontFamily: MONO, fontSize: 13 };

function headers(json) {
  var t = ''; try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
  var h = t ? { Authorization: 'Bearer ' + t } : {};
  if (json) h['Content-Type'] = 'application/json';
  return h;
}
function call(method, path, body) {
  return fetch(path, { method: method, headers: headers(!!body), body: body ? JSON.stringify(body) : undefined })
    .then(function(r) { return r.json().catch(function() { return {}; }).then(function(d) { if (!r.ok) { var e = new Error(d.error || 'Something went wrong'); e.field = d.field; throw e; } return d; }); });
}

export default function MessengersPanel(props) {
  var addToast = props.addToast || function() {};
  var [data, setData] = useState(null);
  var [wa, setWa] = useState('');
  var [tg, setTg] = useState('');
  var [err, setErr] = useState({});
  var [saving, setSaving] = useState(false);
  var [code, setCode] = useState(null);
  var [copied, setCopied] = useState(false);

  var take = function(d) { setData(d); setWa((d.links && d.links.whatsapp) || ''); setTg((d.links && d.links.telegram) || ''); };
  var load = function() { return call('GET', '/api/creator/messengers').then(take).catch(function(e) { addToast(e.message, 'error'); }); };
  useEffect(function() { load(); }, []);
  // While a code is showing, check every few seconds whether the chat got connected.
  useEffect(function() {
    if (!code) return undefined;
    var n = data && data.telegram ? data.telegram.chats.length : 0;
    var t = setInterval(function() {
      call('GET', '/api/creator/messengers').then(function(d) {
        if (d.telegram && d.telegram.chats.length > n) { take(d); setCode(null); addToast('✈️ Telegram connected', 'success'); }
      }).catch(function() {});
    }, 4000);
    return function() { clearInterval(t); };
  }, [code]);

  var saveLinks = function(e) {
    e.preventDefault();
    setSaving(true); setErr({});
    call('PUT', '/api/creator/messengers', { whatsapp: wa, telegram: tg }).then(function(d) { take(d); addToast('Saved: viewers see these in your live room', 'success'); })
      .catch(function(x) { var o = {}; o[x.field || 'all'] = x.message; setErr(o); })
      .then(function() { setSaving(false); });
  };
  var getCode = function() { call('POST', '/api/creator/telegram/code').then(setCode).catch(function(e) { addToast(e.message, 'error'); }); };
  var unlink = function(id) { call('DELETE', '/api/creator/telegram/chats/' + encodeURIComponent(id)).then(take).catch(function(e) { addToast(e.message, 'error'); }); };
  var test = function() { call('POST', '/api/creator/telegram/test', { name: localStorage.getItem('sw_username') || '' }).then(function(r) { addToast(r.sent ? 'Test posted ✓' : 'Telegram couldn’t post: is the bot still an admin there?', r.sent ? 'success' : 'error'); }).catch(function(e) { addToast(e.message, 'error'); }); };
  var copy = function(t) { try { navigator.clipboard.writeText(t).then(function() { setCopied(true); setTimeout(function() { setCopied(false); }, 1500); }); } catch (e) {} };

  if (!data) return <div style={NOTE}>Loading…</div>;
  var t = data.telegram || {};

  return (
    <div data-testid="messengers-panel" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <form style={CARD} onSubmit={saveLinks}>
        <div style={LABEL}>YOUR COMMUNITIES</div>
        <p style={TEXT}>Viewers see these in your live room, so they can join your WhatsApp and Telegram.</p>
        <label style={NOTE} htmlFor="msg-wa">🟢 WhatsApp Channel or group invite</label>
        <input id="msg-wa" data-testid="msg-whatsapp" style={INPUT} value={wa} onChange={function(e) { setWa(e.target.value); }} placeholder="whatsapp.com/channel/… or chat.whatsapp.com/…" inputMode="url" autoCapitalize="off" spellCheck={false} />
        {err.whatsapp && <div role="alert" style={Object.assign({}, NOTE, { color: '#C2334D' })}>{err.whatsapp}</div>}
        <label style={NOTE} htmlFor="msg-tg">✈️ Telegram channel or group</label>
        <input id="msg-tg" data-testid="msg-telegram" style={INPUT} value={tg} onChange={function(e) { setTg(e.target.value); }} placeholder="t.me/yourchannel, t.me/+invite or @name" inputMode="url" autoCapitalize="off" spellCheck={false} />
        {err.telegram && <div role="alert" style={Object.assign({}, NOTE, { color: '#C2334D' })}>{err.telegram}</div>}
        {err.all && <div role="alert" style={Object.assign({}, NOTE, { color: '#C2334D' })}>{err.all}</div>}
        <div><button type="submit" data-testid="msg-save" style={BTN} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button></div>
        <p style={NOTE}>Leave a box empty to remove it. In WhatsApp: your Channel → ⋯ → Share link (or a group → Invite via link).</p>
      </form>

      <div style={CARD} data-testid="tg-alerts">
        <div style={LABEL}>TELEGRAM LIVE ALERTS</div>
        {!t.configured || !t.ready ? (
          <p style={NOTE} data-testid="tg-not-configured">Telegram alerts aren’t switched on for SeeWhy LIVE yet. Your community links above still work.</p>
        ) : (
          <>
            <p style={TEXT}>When you go live, the SeeWhy bot ({t.bot}) posts your title and a Watch button in your Telegram channel or group. Fans who tap “Telegram alerts” in your room get a private message too{t.fans ? ' (' + t.fans + ' so far)' : ''}.</p>
            {t.chats.map(function(c) {
              return (
                <div key={c.id} data-testid="tg-chat" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={Object.assign({}, TEXT, { flex: 1 })}>{c.kind === 'channel' ? '📢 ' : '👥 '}{c.title}</span>
                  <button type="button" style={GHOST} onClick={function() { unlink(c.id); }}>Remove</button>
                </div>
              );
            })}
            {code ? (
              <div data-testid="tg-code" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <p style={TEXT}><b>Group:</b> tap below, pick your group, and the bot connects itself (you must be an admin).</p>
                <div><a href={code.groupUrl} target="_blank" rel="noopener noreferrer" style={BTN}>Add to a Telegram group</a></div>
                <p style={TEXT}><b>Channel:</b> add {code.bot} to your channel as an admin who can post (<a href={code.channelUrl} target="_blank" rel="noopener noreferrer">open Telegram</a>), then post this in the channel:</p>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input readOnly value={code.command} style={INPUT} onFocus={function(e) { e.target.select(); }} aria-label="Connect command" />
                  <button type="button" style={GHOST} onClick={function() { copy(code.command); }}>{copied ? '✓ Copied' : 'Copy'}</button>
                </div>
                <p style={NOTE}>The bot deletes that post right away. The code works once, for 30 minutes. This page updates when it’s connected.</p>
              </div>
            ) : (
              t.chats.length < 3 && <div><button type="button" data-testid="tg-connect" style={BTN} onClick={getCode}>✈️ Connect a channel or group</button></div>
            )}
            {t.chats.length > 0 && <div><button type="button" style={GHOST} onClick={test}>Send a test post</button></div>}
            {t.alertsUrl && <p style={NOTE}>Your fans’ alerts link (also in your live room): <a href={t.alertsUrl} target="_blank" rel="noopener noreferrer">{t.alertsUrl.replace('https://', '')}</a></p>}
          </>
        )}
      </div>

      <div style={CARD}>
        <div style={LABEL}>WHATSAPP ALERTS</div>
        <p style={NOTE}>WhatsApp doesn’t let apps post to Channels. When you go live, use Share → WhatsApp to send your link to your Channel, Status or groups in one tap.</p>
      </div>
    </div>
  );
}
