import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2, Copy, Check, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { liveLinkUrl, linkStatus } from '../../lib/mediaKit';
import AppSelect from '@/components/ui/AppSelect';

// Media kit card: make a live, read-only link for a sponsor. The full link is
// shown once (the server keeps only a hash), then only its label and status.

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() { return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || ''; }
var GOLD = '#C9A84C', INK = '#F0E8D4', INK2 = 'rgba(240,232,212,0.6)', CARD = 'rgba(255,255,255,0.05)', BORDER = 'rgba(255,255,255,0.1)';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };
var DAYS = [[1, '1 day'], [7, '7 days'], [30, '30 days']];

function call(method, path, body) {
  return fetch(API_BASE + '/sponsor-links' + path, {
    method: method, headers: Object.assign({ Authorization: 'Bearer ' + getToken() }, body ? { 'Content-Type': 'application/json' } : {}),
    body: body ? JSON.stringify(body) : undefined,
  }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; }); });
}

export default function SponsorLinks() {
  var qc = useQueryClient();
  var [label, setLabel] = useState('');
  var [days, setDays] = useState(7);
  var [busy, setBusy] = useState(false);
  var [fresh, setFresh] = useState(null); // { url, label } just made
  var [copied, setCopied] = useState(false);
  var q = useQuery({ queryKey: ['sponsor-links'], queryFn: function () { return call('GET', '/'); }, retry: false });
  var links = (q.data && q.data.links) || [];

  var make = function (e) {
    e.preventDefault();
    setBusy(true);
    call('POST', '/', { label: label, days: days })
      .then(function (l) { setFresh({ url: liveLinkUrl(window.location.origin, l.token), label: l.label }); setCopied(false); setLabel(''); qc.invalidateQueries({ queryKey: ['sponsor-links'] }); })
      .catch(function (err) { toast.error(err.message); })
      .finally(function () { setBusy(false); });
  };
  var copy = function () {
    navigator.clipboard.writeText(fresh.url).then(function () { setCopied(true); toast.success('Link copied'); }, function () { toast.error('Copy failed: select the link and copy it'); });
  };
  var revoke = function (id) {
    call('DELETE', '/' + id).then(function () { toast.success('Link turned off'); qc.invalidateQueries({ queryKey: ['sponsor-links'] }); }, function (err) { toast.error(err.message); });
  };

  var field = { background: 'rgba(255,255,255,0.06)', border: '1px solid ' + BORDER, borderRadius: 8, color: INK, padding: '9px 12px', fontSize: 14, boxSizing: 'border-box' };
  return (
    <div className="print-hide" style={Object.assign({ background: CARD, border: '1px solid ' + BORDER, borderRadius: 12, padding: 24, marginBottom: 36 }, T)} data-testid="sponsor-links">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <Link2 size={16} color={GOLD} aria-hidden="true" />
        <span style={{ fontSize: 18, fontWeight: 700, color: INK }}>Live link for sponsors</span>
      </div>
      <p style={{ margin: '0 0 16px', fontSize: 14, color: INK2 }}>A read-only page with your live numbers (viewers now, peak, watch hours, chat), updated every 15 seconds. No revenue and no viewer names. Turn it off any time.</p>

      <form onSubmit={make} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <input value={label} onChange={function (e) { setLabel(e.target.value); }} maxLength={60} placeholder="Label, e.g. Acme Audio, spring campaign" aria-label="Link label"
          style={Object.assign({ flex: '1 1 220px', minWidth: 0 }, field, T)} />
        <AppSelect value={days} onChange={function (e) { setDays(Number(e.target.value)); }} aria-label="Link lasts" style={Object.assign({}, field, T)}>
          {DAYS.map(function (d) { return <option key={d[0]} value={d[0]}>Lasts {d[1]}</option>; })}
        </AppSelect>
        <button type="submit" disabled={busy} style={Object.assign({ background: GOLD, color: '#000', border: 'none', borderRadius: 8, padding: '10px 18px', fontWeight: 700, fontSize: 14, cursor: busy ? 'wait' : 'pointer' }, T)}>
          {busy ? 'Making…' : 'Make link'}
        </button>
      </form>

      {fresh && (
        <div role="status" style={{ marginTop: 14, border: '1px solid ' + GOLD, borderRadius: 10, padding: 14 }} data-testid="sponsor-link-fresh">
          <div style={{ fontSize: 13, color: INK2, marginBottom: 6 }}>Link for <b style={{ color: INK }}>{fresh.label}</b>. Copy it now: for your safety it is only shown once.</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input readOnly value={fresh.url} onFocus={function (e) { e.target.select(); }} aria-label="Sponsor link" style={Object.assign({ flex: 1, minWidth: 0, fontFamily: 'DM Mono, monospace', fontSize: 12 }, field)} />
            <button type="button" onClick={copy} style={Object.assign({ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'transparent', color: INK, border: '1px solid ' + BORDER, borderRadius: 8, padding: '9px 12px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }, T)}>
              {copied ? <Check size={14} /> : <Copy size={14} />}{copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      )}

      {links.length > 0 && (
        <ul style={{ listStyle: 'none', margin: '18px 0 0', padding: 0, display: 'grid', gap: 8 }}>
          {links.map(function (l) {
            return (
              <li key={l.id} style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'space-between', borderTop: '1px solid ' + BORDER, paddingTop: 8 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 15, color: INK, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.label}</div>
                  <div style={{ fontSize: 12, color: INK2 }}>{linkStatus(l)} · opened {l.views} {l.views === 1 ? 'time' : 'times'}</div>
                </div>
                {l.active && (
                  <button type="button" onClick={function () { revoke(l.id); }} aria-label={'Turn off ' + l.label}
                    style={Object.assign({ display: 'inline-flex', alignItems: 'center', gap: 5, background: 'transparent', color: INK2, border: '1px solid ' + BORDER, borderRadius: 8, padding: '6px 10px', fontSize: 12, cursor: 'pointer', flexShrink: 0 }, T)}>
                    <Trash2 size={13} aria-hidden="true" />Turn off
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
