import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { API_BASE, ensureMediaToken, authHeaders } from '@/lib/ingestApi';
import { PLATFORMS, platformOf, keyProblem, serverProblem, keyStatus, isReady } from '@/lib/destinations';
import AppSelect from '@/components/ui/AppSelect';

// Settings → Where you stream. Saved platforms with their keys masked
// (only the last 4 characters, from the server), and a rotate flow that
// replaces a key without ever showing the old one.

var COND = 'Barlow Condensed, sans-serif';
var PINK = '#FF2D78';
var GOLD = '#d4af37';
var AMBER = '#D4854A';

function api(path, init) {
  return ensureMediaToken().then(function () {
    var h = Object.assign({}, authHeaders(), init && init.body ? { 'Content-Type': 'application/json' } : {});
    return fetch(API_BASE + '/rtmp' + path, Object.assign({}, init, { headers: h }));
  }).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (j) {
      if (!r.ok) throw new Error(j.error || ('error ' + r.status));
      return j;
    });
  });
}

var field = { width: '100%', boxSizing: 'border-box', padding: '9px 11px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(0,0,0,0.35)', color: '#fff', fontSize: 14, fontFamily: COND };
var lbl = { display: 'block', fontSize: 11, color: 'rgba(255,255,255,0.5)', fontFamily: COND, letterSpacing: '0.1em', margin: '12px 0 4px' };
function btn(kind) {
  var primary = kind === 'primary';
  return { padding: primary ? '10px 18px' : '7px 12px', borderRadius: 8, border: primary ? 'none' : '1px solid rgba(255,255,255,0.16)', background: primary ? PINK : 'transparent', color: kind === 'danger' ? '#ff8a8a' : '#fff', fontFamily: COND, fontWeight: 700, fontSize: primary ? 14 : 12, letterSpacing: '0.06em', cursor: 'pointer' };
}

function SecretInput(props) {
  var [show, setShow] = useState(false);
  return (
    <div style={{ display: 'flex', gap: 6 }}>
      <input id={props.id} type={show ? 'text' : 'password'} value={props.value} onChange={function (e) { props.onChange(e.target.value); }}
        autoComplete="off" spellCheck={false} placeholder={props.placeholder || 'Paste your stream key'} data-testid={props.testId}
        style={Object.assign({}, field, { fontFamily: 'DM Mono, monospace' })} autoFocus={props.autoFocus} />
      <button type="button" onClick={function () { setShow(!show); }} aria-label={show ? 'Hide key' : 'Show key'} style={Object.assign(btn(), { padding: '0 12px' })}>{show ? 'Hide' : 'Show'}</button>
    </div>
  );
}

function Modal(props) {
  var ref = useRef(null);
  useEffect(function () {
    function onKey(e) { if (e.key === 'Escape') props.onClose(); }
    window.addEventListener('keydown', onKey);
    return function () { window.removeEventListener('keydown', onKey); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div role="dialog" aria-modal="true" aria-label={props.title} onClick={function (e) { if (e.target === e.currentTarget) props.onClose(); }}
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div ref={ref} style={{ width: '100%', maxWidth: 460, background: '#15101A', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 14, padding: 20, color: '#fff' }}>
        <div style={{ fontFamily: 'Syne, sans-serif', fontWeight: 800, fontSize: 20, marginBottom: 6 }}>{props.title}</div>
        {props.children}
      </div>
    </div>
  );
}

// The rotate flow: get a new key from the platform, paste it, save.
export function RotateKeyModal(props) {
  var d = props.dest;
  var p = platformOf(d.platform);
  var [key, setKey] = useState('');
  var [touched, setTouched] = useState(false);
  var problem = keyProblem(key);
  var qc = useQueryClient();
  var save = useMutation({
    mutationFn: function () { return api('/destinations/' + encodeURIComponent(d.id), { method: 'PATCH', body: JSON.stringify({ stream_key: key.trim() }) }); },
    onSuccess: function (j) {
      qc.invalidateQueries({ queryKey: ['streamDestinations'] });
      toast.success('New key saved for ' + d.label + ' · ' + (j.destination && j.destination.key_hint ? j.destination.key_hint : ''));
      props.onClose();
    },
    onError: function (e) { toast.error('Key not saved: ' + e.message); },
  });
  return (
    <Modal title={(d.has_key ? 'Rotate key · ' : 'Add key · ') + d.label} onClose={props.onClose}>
      <ol style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 14, lineHeight: 1.5, color: 'rgba(255,255,255,0.75)', fontFamily: COND }}>
        <li>{p.keyPage ? <>Open <a href={p.keyPage} target="_blank" rel="noopener noreferrer" style={{ color: GOLD }}>{p.name}’s stream settings</a> and </> : 'In your platform’s stream settings, '}{d.has_key ? 'reset or copy a new stream key.' : 'copy your stream key.'}</li>
        <li>Paste it below and save.</li>
      </ol>
      <label style={lbl} htmlFor="rotate-key">NEW STREAM KEY</label>
      <SecretInput id="rotate-key" value={key} onChange={function (v) { setKey(v); setTouched(true); }} testId="rotate-key-input" autoFocus />
      {touched && problem && <div role="alert" style={{ color: AMBER, fontSize: 12, fontFamily: COND, marginTop: 4 }}>{problem}</div>}
      {d.has_key && (
        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', fontFamily: COND, marginTop: 10, lineHeight: 1.45 }}>
          The current key ({d.key_ok === false ? 'unreadable' : d.key_hint || '••••'}) is replaced and never shown again. If you’re live right now, {p.name} keeps getting your stream until it restarts; the new key is used from your next restart or go-live.
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
        <button type="button" onClick={props.onClose} style={btn()}>Cancel</button>
        <button type="button" onClick={function () { setTouched(true); if (!problem) save.mutate(); }} disabled={save.isPending} data-testid="rotate-save" style={Object.assign(btn('primary'), { opacity: save.isPending ? 0.6 : 1 })}>
          {save.isPending ? 'Saving…' : 'Save new key'}
        </button>
      </div>
    </Modal>
  );
}

function AddModal(props) {
  var [platform, setPlatform] = useState('youtube');
  var [label, setLabel] = useState('YouTube');
  var [server, setServer] = useState(platformOf('youtube').server);
  var [key, setKey] = useState('');
  var [tried, setTried] = useState(false);
  var qc = useQueryClient();
  var sp = serverProblem(server);
  var kp = keyProblem(key);
  var add = useMutation({
    mutationFn: function () { return api('/destinations', { method: 'POST', body: JSON.stringify({ platform: platform, label: label.trim() || platformOf(platform).name, server_url: server.trim(), stream_key: key.trim() }) }); },
    onSuccess: function () { qc.invalidateQueries({ queryKey: ['streamDestinations'] }); toast.success('Saved. It goes live with you.'); props.onClose(); },
    onError: function (e) { toast.error('Not saved: ' + e.message); },
  });
  function pickPlatform(id) {
    var p = platformOf(id);
    setPlatform(id);
    if (!label || PLATFORMS.some(function (x) { return x.name === label; })) setLabel(p.name);
    setServer(p.server);
  }
  return (
    <Modal title="Add a platform" onClose={props.onClose}>
      <label style={lbl} htmlFor="add-platform">PLATFORM</label>
      <AppSelect id="add-platform" value={platform} onChange={function (e) { pickPlatform(e.target.value); }} style={field} data-testid="add-platform">
        {PLATFORMS.map(function (p) { return <option key={p.id} value={p.id}>{p.name}</option>; })}
      </AppSelect>
      <label style={lbl} htmlFor="add-label">NAME</label>
      <input id="add-label" value={label} maxLength={80} onChange={function (e) { setLabel(e.target.value); }} style={field} />
      <label style={lbl} htmlFor="add-server">SERVER URL</label>
      <input id="add-server" value={server} onChange={function (e) { setServer(e.target.value); }} placeholder="rtmp://…" style={Object.assign({}, field, { fontFamily: 'DM Mono, monospace', fontSize: 13 })} data-testid="add-server" />
      {tried && sp && <div role="alert" style={{ color: AMBER, fontSize: 12, fontFamily: COND, marginTop: 4 }}>{sp}</div>}
      <label style={lbl} htmlFor="add-key">STREAM KEY</label>
      <SecretInput id="add-key" value={key} onChange={setKey} testId="add-key" />
      {tried && kp && <div role="alert" style={{ color: AMBER, fontSize: 12, fontFamily: COND, marginTop: 4 }}>{kp}</div>}
      <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)', fontFamily: COND, marginTop: 8 }}>Your key is encrypted on our server and only the last 4 characters are ever shown again.</div>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
        <button type="button" onClick={props.onClose} style={btn()}>Cancel</button>
        <button type="button" onClick={function () { setTried(true); if (!sp && !kp) add.mutate(); }} disabled={add.isPending} data-testid="add-save" style={btn('primary')}>
          {add.isPending ? 'Saving…' : 'Save platform'}
        </button>
      </div>
    </Modal>
  );
}

function DestinationCard(props) {
  var d = props.dest;
  var p = platformOf(d.platform);
  var ks = keyStatus(d);
  var ready = isReady(d);
  var qc = useQueryClient();
  var patch = useMutation({
    mutationFn: function (body) { return api('/destinations/' + encodeURIComponent(d.id), { method: 'PATCH', body: JSON.stringify(body) }); },
    onSuccess: function () { qc.invalidateQueries({ queryKey: ['streamDestinations'] }); },
    onError: function (e) { toast.error('Not saved: ' + e.message); },
  });
  var del = useMutation({
    mutationFn: function () { return api('/destinations/' + encodeURIComponent(d.id), { method: 'DELETE' }); },
    onSuccess: function () { qc.invalidateQueries({ queryKey: ['streamDestinations'] }); toast.success(d.label + ' removed'); },
    onError: function (e) { toast.error('Not removed: ' + e.message); },
  });
  return (
    <div data-testid="destination-card" style={{ border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, padding: 14, background: 'rgba(255,255,255,0.03)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 160 }}>
          <div style={{ fontFamily: COND, fontWeight: 800, fontSize: 18, color: '#fff' }}>{d.label}</div>
          {d.label !== p.name && <div style={{ fontFamily: COND, fontSize: 12, color: 'rgba(255,255,255,0.45)', letterSpacing: '0.06em' }}>{p.name.toUpperCase()}</div>}
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: COND, fontSize: 13, color: 'rgba(255,255,255,0.7)', cursor: 'pointer' }}>
          <input type="checkbox" checked={!!d.is_enabled} onChange={function (e) { patch.mutate({ is_enabled: e.target.checked }); }} data-testid="dest-enabled" style={{ accentColor: PINK, width: 16, height: 16 }} />
          Goes live with me
        </label>
      </div>
      <div style={{ fontFamily: 'DM Mono, monospace', fontSize: 12, color: 'rgba(255,255,255,0.5)', marginTop: 8, wordBreak: 'break-all' }}>{d.rtmp_url || 'No server URL'}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        <span data-testid="dest-key" style={{ fontFamily: 'DM Mono, monospace', fontSize: 13, padding: '4px 9px', borderRadius: 6, background: 'rgba(0,0,0,0.35)', color: ks.tone === 'ok' ? GOLD : AMBER }}>{ks.text}</span>
        {d.is_enabled && !ready && <span style={{ fontFamily: COND, fontSize: 12, color: AMBER }}>Won’t go out until it has a key and server URL</span>}
        {ready && <span style={{ fontFamily: COND, fontSize: 12, color: 'rgba(255,255,255,0.45)' }}>Ready</span>}
        <span style={{ flex: 1 }} />
        <button type="button" onClick={function () { props.onRotate(d); }} data-testid="dest-rotate" style={btn()}>{d.has_key ? 'Rotate key' : 'Add key'}</button>
        {d.has_key && (
          <button type="button" onClick={function () { if (window.confirm('Remove the stream key for ' + d.label + '? It stops going live with you until you add a new one.')) patch.mutate({ stream_key: '' }); }} style={btn()}>Remove key</button>
        )}
        <button type="button" onClick={function () { if (window.confirm('Delete ' + d.label + '? Its saved key is deleted too.')) del.mutate(); }} style={btn('danger')}>Delete</button>
      </div>
    </div>
  );
}

export default function StreamDestinations() {
  var [rotating, setRotating] = useState(null);
  var [adding, setAdding] = useState(false);
  var q = useQuery({
    queryKey: ['streamDestinations'],
    queryFn: function () { return api('/destinations').then(function (j) { return j.destinations || []; }); },
  });
  var list = q.data || [];
  var readyCount = list.filter(isReady).length;
  return (
    <div style={{ minHeight: '100vh', background: '#07050A', color: '#fff', padding: '28px 16px' }}>
      <div style={{ maxWidth: 720, margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <h1 style={{ fontFamily: 'Syne, sans-serif', fontWeight: 800, fontSize: 30, margin: 0 }}>Where you stream</h1>
            <p style={{ fontFamily: COND, fontSize: 15, color: 'rgba(255,255,255,0.6)', margin: '6px 0 0' }}>
              {list.length ? readyCount + ' of ' + list.length + ' ready to go live with you.' : 'Add the platforms you want your stream sent to when you go live.'}
            </p>
          </div>
          <button type="button" onClick={function () { setAdding(true); }} data-testid="add-destination" style={btn('primary')}>+ Add a platform</button>
        </div>

        <div style={{ display: 'grid', gap: 10, marginTop: 20 }}>
          {q.isLoading && <div style={{ fontFamily: COND, color: 'rgba(255,255,255,0.5)' }}>Loading…</div>}
          {q.isError && <div role="alert" style={{ fontFamily: COND, color: AMBER }}>Couldn’t load your platforms ({q.error.message}). <button type="button" onClick={function () { q.refetch(); }} style={btn()}>Try again</button></div>}
          {!q.isLoading && !q.isError && !list.length && (
            <div style={{ border: '1px dashed rgba(255,255,255,0.15)', borderRadius: 12, padding: 24, textAlign: 'center', fontFamily: COND, color: 'rgba(255,255,255,0.55)' }}>
              No platforms yet. Add YouTube, Twitch or any RTMP server.
            </div>
          )}
          {list.map(function (d) { return <DestinationCard key={d.id} dest={d} onRotate={setRotating} />; })}
        </div>

        <p style={{ fontFamily: COND, fontSize: 12, color: 'rgba(255,255,255,0.4)', marginTop: 18, lineHeight: 1.5 }}>
          Keys are encrypted on our server and used only to send your stream. We show the last 4 characters so you can tell keys apart; nobody, including you, can read a saved key back.
        </p>
      </div>
      {rotating && <RotateKeyModal dest={rotating} onClose={function () { setRotating(null); }} />}
      {adding && <AddModal onClose={function () { setAdding(false); }} />}
    </div>
  );
}
