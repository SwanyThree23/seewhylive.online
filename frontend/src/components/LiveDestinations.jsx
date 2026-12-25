import React, { useCallback, useEffect, useState } from 'react';
import { stateView, orientationLabel, addable, defaultOrientation, isRoomId } from '../liveDest.js';
import SwSelect from './SwSelect.jsx';
import PasteKeyButton from './PasteKeyButton';
import { cleanKey } from '../clipboard';

// "While you're live": add or stop one destination without restarting the
// others, in 16:9 or vertical 9:16 (server: /api/live-destinations).
// props: roomId, socket, headers() → auth headers, addToast
var COND = "'Barlow Condensed',sans-serif";
var MONO = "'DM Mono',monospace";

export default function LiveDestinations(props) {
  var roomId = props.roomId;
  var [relays, setRelays] = useState([]);
  var [saved, setSaved] = useState([]);
  var [pick, setPick] = useState('');
  var [orientation, setOrientation] = useState('landscape');
  var [portraitMode, setPortraitMode] = useState('fit');
  var [manual, setManual] = useState(false);
  var [url, setUrl] = useState('');
  var [key, setKey] = useState('');
  var [busy, setBusy] = useState(false);
  var [error, setError] = useState('');
  var ok = isRoomId(roomId);

  var refresh = useCallback(function () {
    if (!ok) return;
    fetch('/api/live-destinations/' + roomId, { headers: props.headers(), cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && d.ok) setRelays(d.relays); })
      .catch(function () {});
  }, [roomId, ok]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(function () {
    if (!ok) return undefined;
    refresh();
    fetch('/api/rtmp/destinations', { headers: props.headers(), cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && d.destinations) setSaved(d.destinations); })
      .catch(function () {});
    var t = setInterval(refresh, 5000);
    var s = props.socket;
    var on = function () { refresh(); };
    if (s) s.on('live-destination', on);
    return function () { clearInterval(t); if (s) s.off('live-destination', on); };
  }, [ok, refresh, props.socket]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ok) return null;
  var choices = addable(saved, relays);

  function choose(id) {
    setPick(id);
    var d = saved.find(function (x) { return x.id === id; });
    if (d) setOrientation(defaultOrientation(d.platform));
  }

  function add() {
    setError('');
    var body = { orientation: orientation, portrait_mode: portraitMode };
    if (manual) { body.url = url.trim(); body.key = key.trim(); }
    else body.dest_id = pick;
    if (!manual && !pick) { setError('Pick where to send.'); return; }
    if (manual && (!body.url || !body.key)) { setError('Paste the server address and stream key.'); return; }
    setBusy(true);
    fetch('/api/live-destinations/' + roomId, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, props.headers()), body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }); })
      .then(function (d) {
        if (d && d.ok) {
          setPick(''); setKey(''); setUrl('');
          if (props.addToast) props.addToast('Added ' + d.relay.label + '. Everything else keeps streaming.', 'success');
          refresh();
        } else setError((d && d.error) || 'Couldn’t add it.');
      })
      .catch(function () { setError('Couldn’t reach SeeWhy. Check your connection.'); })
      .finally(function () { setBusy(false); });
  }

  function stop(r) {
    if (!window.confirm('Stop sending to ' + r.label + '? Your other destinations keep going.')) return;
    fetch('/api/live-destinations/' + roomId + '/' + r.id, { method: 'DELETE', headers: props.headers() })
      .then(function () { refresh(); }).catch(function () {});
  }

  function retry(r) {
    fetch('/api/live-destinations/' + roomId + '/' + r.id + '/retry', { method: 'POST', headers: props.headers() })
      .then(function () { refresh(); }).catch(function () {});
  }

  var seg = function (on) {
    return { flex: 1, padding: '6px 8px', borderRadius: 6, border: 'none', background: on ? 'rgba(var(--gold-rgb),.2)' : 'transparent', color: on ? 'var(--gold-ink)' : 'var(--muted)', fontFamily: COND, fontWeight: 700, fontSize: 12, cursor: 'pointer' };
  };
  var input = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 6, border: '1px solid rgba(var(--ink-rgb),.15)', background: 'rgba(var(--bg-rgb),.8)', color: 'var(--text)', fontFamily: MONO, fontSize: 11 };

  return (
    <div data-testid="live-destinations" style={{ background: 'rgba(var(--surf-rgb),.6)', border: '1px solid rgba(var(--ink-rgb),.1)', borderRadius: 10, padding: '12px 14px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
        <div style={{ fontFamily: COND, fontWeight: 800, fontSize: 15, color: 'var(--text)' }}>While you’re live</div>
        <div style={{ fontFamily: COND, fontSize: 11, color: 'var(--muted)' }}>Add or stop one without restarting the rest</div>
      </div>

      {relays.length === 0 && <div style={{ fontFamily: COND, fontSize: 13, color: 'var(--muted)', marginBottom: 8 }}>Nothing added yet. Destinations you add here start right away and don’t interrupt anything else.</div>}
      {relays.map(function (r) {
        var v = stateView(r);
        return (
          <div key={r.id} data-testid="live-dest-row" data-state={r.state} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 0', borderTop: '1px solid rgba(var(--ink-rgb),.07)' }}>
            <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: v.color, flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontFamily: COND, fontWeight: 700, fontSize: 14, color: 'var(--text)', textTransform: r.label === r.platform ? 'capitalize' : 'none' }}>
                {r.label} <span style={{ fontFamily: MONO, fontSize: 9, color: 'var(--muted)', border: '1px solid rgba(var(--ink-rgb),.15)', borderRadius: 4, padding: '1px 4px', marginLeft: 4 }}>{orientationLabel(r)}</span>
              </div>
              <div style={{ fontFamily: COND, fontSize: 11, color: v.color === '#6DBF7E' ? 'var(--muted)' : v.color }}>{v.label}{v.note ? ' · ' + v.note : ''}</div>
            </div>
            {r.state === 'stopped'
              ? <button type="button" onClick={function () { retry(r); }} style={{ background: 'transparent', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 6, padding: '4px 10px', color: 'var(--gold-ink)', fontFamily: COND, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>Try again</button>
              : <button type="button" onClick={function () { stop(r); }} aria-label={'Stop sending to ' + r.label} style={{ background: 'transparent', border: '1px solid rgba(var(--ink-rgb),.2)', borderRadius: 6, padding: '4px 10px', color: 'var(--text)', fontFamily: COND, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>Stop</button>}
          </div>
        );
      })}

      <div style={{ marginTop: 10, display: 'grid', gap: 8 }}>
        {!manual ? (
          <SwSelect value={pick} onChange={function (e) { choose(e.target.value); }} aria-label="Saved destination" style={Object.assign({}, input, { fontFamily: COND, fontSize: 14 })}>
            <option value="">{choices.length ? 'Add a saved destination…' : 'No saved destinations with a key'}</option>
            {choices.map(function (d) { return <option key={d.id} value={d.id}>{d.label || d.platform} · key {d.key_hint || 'saved'}</option>; })}
          </SwSelect>
        ) : (
          <>
            <input value={url} onChange={function (e) { setUrl(e.target.value); }} placeholder="Server (rtmp://…)" aria-label="Server address" style={input} />
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input value={key} onChange={function (e) { setKey(cleanKey(e.target.value)); }} placeholder="Stream key" aria-label="Stream key" type="password" autoComplete="off" style={Object.assign({}, input, { flex: 1, minWidth: 0 })} />
              <PasteKeyButton onPaste={setKey} />
            </div>
          </>
        )}
        <div role="radiogroup" aria-label="Shape" style={{ display: 'flex', gap: 2, background: 'rgba(var(--ink-rgb),.06)', borderRadius: 8, padding: 2 }}>
          <button type="button" role="radio" aria-checked={orientation === 'landscape'} onClick={function () { setOrientation('landscape'); }} style={seg(orientation === 'landscape')}>▭ Landscape 16:9</button>
          <button type="button" role="radio" aria-checked={orientation === 'portrait'} onClick={function () { setOrientation('portrait'); }} style={seg(orientation === 'portrait')}>▯ Vertical 9:16</button>
        </div>
        {orientation === 'portrait' && (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontFamily: COND, fontSize: 12, color: 'var(--muted)' }}>
            <span>Fill:</span>
            <button type="button" aria-pressed={portraitMode === 'fit'} onClick={function () { setPortraitMode('fit'); }} style={Object.assign(seg(portraitMode === 'fit'), { flex: 'none' })}>Whole picture, blurred edges</button>
            <button type="button" aria-pressed={portraitMode === 'crop'} onClick={function () { setPortraitMode('crop'); }} style={Object.assign(seg(portraitMode === 'crop'), { flex: 'none' })}>Crop the middle</button>
          </div>
        )}
        {error && <div role="alert" style={{ fontFamily: COND, fontSize: 13, color: '#B86E0A' }}>{error}</div>}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button type="button" data-testid="live-dest-add" onClick={add} disabled={busy} style={{ flex: 1, padding: '9px', borderRadius: 8, border: 'none', background: 'var(--ac, #FF1564)', color: '#fff', fontFamily: COND, fontWeight: 800, fontSize: 14, letterSpacing: '0.04em', cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.7 : 1 }}>
            {busy ? 'Adding…' : 'Add without stopping'}
          </button>
          <button type="button" onClick={function () { setManual(!manual); setError(''); }} style={{ background: 'none', border: 'none', color: 'var(--gold-ink)', fontFamily: COND, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
            {manual ? 'Use a saved one' : 'Paste a server + key'}
          </button>
        </div>
      </div>
    </div>
  );
}
