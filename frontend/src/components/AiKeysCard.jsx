import React, { useState, useEffect, useRef } from 'react';
import PasteKeyButton from './PasteKeyButton';
import { cleanKey } from '../clipboard';

// AI key lending (server/lib/aiKeyLend.js), for the host, co-hosts and
// room/panel admins: lend your own AI key to this show. AURA the AI co-host
// (OpenRouter) and live captions for OBS feeds (OpenAI) then run on it.
// The key stays sealed in your own vault: the crew sees your name, the
// service and how often it was used. Never the key.

var PROVIDERS = [
  { id: 'openrouter', label: 'OpenRouter', icon: '🧠', powers: 'AURA, the AI co-host', hint: 'openrouter.ai → Keys (starts with sk-or-)' },
  { id: 'openai', label: 'OpenAI', icon: '🎙', powers: 'live captions for OBS feeds', hint: 'platform.openai.com → API keys (starts with sk-)' },
  { id: 'elevenlabs', label: 'ElevenLabs', icon: '🔊', powers: 'AI voices, the host\u2019s notebook podcasts and panels', hint: 'elevenlabs.io → Developers → API keys' },
  { id: 'heygen', label: 'HeyGen', icon: '🧑‍💼', powers: 'talking-avatar videos of the host\u2019s notebook podcasts and panels', hint: 'app.heygen.com → Settings → API' }
];
// What each key can power (the server sends its own list in aikey:list).
var FEATURES = {
  openrouter: [{ id: 'aura', label: 'AURA chat replies' }, { id: 'cohost', label: 'AI co-host' }],
  openai: [{ id: 'captions', label: 'Live captions' }],
  elevenlabs: [{ id: 'voices', label: 'AI voices' }, { id: 'notebook', label: 'Host\u2019s notebook voices' }],
  heygen: [{ id: 'avatars', label: 'Host\u2019s avatar videos' }]
};
var LIMITS = [null, 50, 200, 1000];
var limitLabel = function(n) { return n ? 'Up to ' + n : 'No limit'; };
var chip = function(on) {
  return { minHeight: 36, padding: '0 10px', borderRadius: 999, cursor: 'pointer', fontSize: 13, fontFamily: "Inter,'DM Sans',system-ui,sans-serif",
    background: on ? 'rgba(var(--gold-rgb),.18)' : 'transparent', border: '1px solid ' + (on ? 'var(--gold)' : 'rgba(var(--gold-rgb),.3)'), color: 'var(--text)' };
};
// Rules picker: which features may use the key, and after how many uses it stops.
function Rules(props) {
  var feats = props.features || [];
  var allow = props.allow; // null = all
  var isOn = function(id) { return allow == null || allow.indexOf(id) !== -1; };
  var toggle = function(id) {
    var cur = allow == null ? feats.map(function(f) { return f.id; }) : allow.slice();
    var next = isOn(id) ? cur.filter(function(x) { return x !== id; }) : cur.concat([id]);
    if (!next.length) return; // keep at least one, or the loan would do nothing
    props.onChange({ allow: next.length === feats.length ? null : next, maxUses: props.maxUses });
  };
  return (
    <div data-testid={props.testid} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {feats.length > 1 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: 'var(--muted)', minWidth: 64 }}>Use it for</span>
          {feats.map(function(f) {
            return <button key={f.id} data-testid={'aikey-allow-' + f.id} aria-pressed={isOn(f.id)} disabled={props.busy} style={chip(isOn(f.id))} onClick={function() { toggle(f.id); }}>{isOn(f.id) ? '✓ ' : ''}{f.label}</button>;
          })}
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        <span style={{ fontSize: 12, color: 'var(--muted)', minWidth: 64 }}>Stop after</span>
        {LIMITS.map(function(n) {
          var on = (props.maxUses || null) === n;
          return <button key={String(n)} data-testid={'aikey-limit-' + (n || 'none')} aria-pressed={on} disabled={props.busy} style={chip(on)} onClick={function() { props.onChange({ allow: allow, maxUses: n }); }}>{limitLabel(n)}{n ? ' uses' : ''}</button>;
        })}
      </div>
    </div>
  );
}
var pv = function(id) { return PROVIDERS.filter(function(p) { return p.id === id; })[0] || PROVIDERS[0]; };
var ERR = {
  'crew-only': 'Only the host, co-hosts and room admins can lend AI keys.',
  'no-saved-key': 'Paste the key once; it is sealed in your vault.',
  'lender-limit': 'You can lend up to 3 keys to a show.',
  'room-limit': 'This show already has the most AI keys it can use.',
  'rate': 'One moment, then try again.'
};

export default function AiKeysCard(props) {
  var socket = props.socket;
  var addToast = props.addToast || function() {};
  var [info, setInfo] = useState(null);
  var [loans, setLoans] = useState([]);
  var [provider, setProvider] = useState('openrouter');
  var [key, setKey] = useState('');
  var [busy, setBusy] = useState(false);
  var [error, setError] = useState('');
  var [rules, setRules] = useState({ allow: null, maxUses: null });
  var [editing, setEditing] = useState(null);
  var keyRef = useRef(null);

  var refresh = function() {
    if (!socket) return;
    socket.timeout(5000).emit('aikey:list', {}, function(err, res) {
      if (err || !res || !res.ok) return;
      setInfo(res); setLoans(res.loans || []);
    });
  };
  useEffect(function() {
    if (!socket) return undefined;
    refresh();
    var on = function(d) { if (d && d.loans) setLoans(d.loans); };
    socket.on('aikey:room', on);
    socket.on('aikey:changed', refresh);
    var t = setInterval(refresh, 20000);
    return function() { socket.off('aikey:room', on); socket.off('aikey:changed', refresh); clearInterval(t); };
  }, [socket]); // eslint-disable-line react-hooks/exhaustive-deps

  var saved = (info && info.saved) || [];
  var hasSaved = saved.indexOf(provider) !== -1;
  var open = loans.filter(function(l) { return l.status === 'approved'; });
  var serverHas = (info && info.serverHas) || {};
  var featuresOf = function(p) { return ((info && info.features) || FEATURES)[p] || []; };
  var featureNames = function(l) {
    var fs = featuresOf(l.platform);
    var on = l.allow == null ? fs : fs.filter(function(f) { return l.allow.indexOf(f.id) !== -1; });
    return on.map(function(f) { return f.label; }).join(', ') || 'nothing';
  };
  var changeRules = function(l, r) {
    if (!socket) return;
    socket.timeout(5000).emit('aikey:rules', { id: l.id, allow: r.allow, maxUses: r.maxUses }, function(err, res) {
      if (err || !res || !res.ok) { addToast("Couldn't change that. Try again.", 'error'); return; }
      refresh();
    });
  };

  var lend = function() {
    if (busy || !socket) return;
    setError('');
    var d = { provider: provider, allow: rules.allow, maxUses: rules.maxUses };
    if (key.trim()) d.apiKey = key.trim();
    else if (!hasSaved) { setError(ERR['no-saved-key']); if (keyRef.current) keyRef.current.focus(); return; }
    setBusy(true);
    socket.timeout(10000).emit('aikey:offer', d, function(err, res) {
      setBusy(false);
      if (err) { setError("The server didn't answer. Try again."); return; }
      if (!res || !res.ok) { setError(res && res.message ? res.message : ERR[res && res.error] || "Couldn't lend that key."); return; }
      setKey(''); setRules({ allow: null, maxUses: null });
      addToast(pv(provider).label + ' key lent to this show', 'success');
      refresh();
    });
  };
  var end = function(l) {
    if (!socket) return;
    socket.timeout(5000).emit('aikey:end', { id: l.id }, function(err, res) {
      if (!err && res && res.ok) { addToast(l.mine ? 'Key taken back' : 'Key removed from this show', 'info'); refresh(); }
    });
  };

  var box = { background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.22)', borderRadius: 10, padding: '8px 10px' };
  var input = { width: '100%', boxSizing: 'border-box', minHeight: 44, background: 'var(--bg)', border: '1px solid rgba(var(--gold-rgb),.22)', borderRadius: 8, color: 'var(--text)', padding: '0 12px', fontFamily: "'DM Mono',monospace", fontSize: 13 };
  var small = { minHeight: 36, padding: '0 10px', background: 'rgba(255,26,60,.12)', border: '1px solid rgba(255,26,60,.4)', borderRadius: 8, color: '#FF1A3C', fontFamily: "'DM Mono',monospace", fontSize: 11, fontWeight: 700, cursor: 'pointer' };

  return (
    <div data-testid="aikey-card" style={{ borderTop: '1px solid rgba(var(--gold-rgb),.22)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div>
        <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, color: 'var(--gold-ink)', letterSpacing: 1.5 }}>🧠 SHOW AI KEYS · {open.length}</div>
        <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontSize: 12, color: 'var(--muted)', lineHeight: 1.4 }}>
          Lend your own AI key to this show: AURA the AI co-host and live captions run on it. It stays sealed in your vault. The crew sees your name and how often it was used, never the key. It ends with the show.
        </div>
      </div>

      {loans.map(function(l) {
        var on = l.status === 'approved';
        return (
          <React.Fragment key={l.id}>
          <div data-testid="aikey-row" data-mine={l.mine ? '1' : '0'} data-status={l.status} style={Object.assign({}, box, { display: 'flex', alignItems: 'center', gap: 8 })}>
            <span style={{ fontSize: 18 }}>{pv(l.platform).icon}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 15, color: 'var(--text)' }}>{l.mine ? 'Your ' : l.lenderName + '’s '}{pv(l.platform).label}</div>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: on ? '#2E8B57' : 'var(--muted)' }}>
                {on ? 'IN USE · ' + featureNames(l) + ' · used ' + (l.uses || 0) + (l.maxUses ? ' of ' + l.maxUses : '×') : (({ failed: 'NOT WORKING', revoked: 'TAKEN BACK', declined: 'REMOVED', ended: 'ENDED' })[l.status] || l.status.toUpperCase()) + (l.note ? ' · ' + l.note : '')}
              </div>
            </div>
            <span title="Key sealed in the owner's vault. Never shown, never logged." style={{ fontSize: 10 }}>🔒</span>
            {on && l.mine && <button data-testid="aikey-edit" aria-expanded={editing === l.id} style={Object.assign({}, small, { background: 'transparent', color: 'var(--text)', border: '1px solid rgba(var(--gold-rgb),.35)' })} onClick={function() { setEditing(editing === l.id ? null : l.id); }}>LIMITS</button>}
            {on && <button data-testid="aikey-end" style={small} onClick={function() { end(l); }}>{l.mine ? 'TAKE BACK' : 'REMOVE'}</button>}
          </div>
          {on && l.mine && editing === l.id && (
            <div style={Object.assign({}, box, { marginTop: -4 })}>
              <Rules testid="aikey-rules-edit" features={featuresOf(l.platform)} allow={l.allow} maxUses={l.maxUses} onChange={function(r) { changeRules(l, r); }} />
            </div>
          )}
          </React.Fragment>
        );
      })}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {PROVIDERS.map(function(p) {
          var sel = provider === p.id;
          return (
            <button key={p.id} data-testid={'aikey-provider-' + p.id} aria-pressed={sel} onClick={function() { setProvider(p.id); setError(''); setRules({ allow: null, maxUses: null }); }}
              style={{ minHeight: 36, padding: '0 10px', borderRadius: 999, cursor: 'pointer', background: sel ? 'rgba(var(--gold-rgb),.18)' : 'transparent', border: '1px solid ' + (sel ? 'var(--gold)' : 'rgba(var(--gold-rgb),.22)'), color: 'var(--text)', fontSize: 13 }}>
              {p.icon} {p.label}{saved.indexOf(p.id) !== -1 ? ' ✓' : ''}
            </button>
          );
        })}
      </div>
      <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: 'var(--muted)', lineHeight: 1.5 }}>
        For {pv(provider).powers}. {hasSaved ? 'Uses your saved key (sealed). Paste a new one only to replace it.' : pv(provider).hint + '.'}
        {serverHas[provider] ? ' The server has its own key too; yours is used first.' : ''}
      </div>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <input data-testid="aikey-key" ref={keyRef} style={Object.assign({}, input, { flex: 1, minWidth: 0 })} type="password" autoComplete="off" spellCheck={false}
          placeholder={hasSaved ? 'Saved key will be used' : 'API key'} value={key} onChange={function(e) { setKey(cleanKey(e.target.value)); }} />
        <PasteKeyButton label="Paste API key" inputRef={keyRef} testid="aikey-paste" onPaste={function(v) { setKey(v); }} />
      </div>
      <Rules testid="aikey-rules-new" features={featuresOf(provider)} allow={rules.allow} maxUses={rules.maxUses} busy={busy} onChange={setRules} />
      {error && <div data-testid="aikey-error" role="alert" style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: '#FF1A3C' }}>{error}</div>}
      <button data-testid="aikey-offer" onClick={lend} disabled={busy}
        style={{ minHeight: 44, background: 'transparent', border: '1px solid var(--gold)', borderRadius: 10, color: 'var(--gold-ink)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, letterSpacing: 1.2, cursor: 'pointer', opacity: busy ? .5 : 1 }}>
        {busy ? 'SEALING…' : '🧠 LEND MY ' + pv(provider).label.toUpperCase() + ' KEY'}
      </button>
    </div>
  );
}
