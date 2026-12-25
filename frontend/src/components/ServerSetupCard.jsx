import React, { useState, useEffect } from 'react';

// Admin checklist of server settings (GET /api/admin/setup-status).
// Shows which .env settings are in place, never their values.

var MONO = "'DM Mono',monospace";

function ago(ts) {
  var d = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (d < 60) return d + 's ago';
  if (d < 3600) return Math.floor(d / 60) + 'm ago';
  if (d < 86400) return Math.floor(d / 3600) + 'h ago';
  return Math.floor(d / 86400) + 'd ago';
}

export default function ServerSetupCard() {
  var [data, setData] = useState(null);
  var [err, setErr] = useState(null);
  var load = function() {
    var t = ''; try { t = localStorage.getItem('sw_token') || ''; } catch (e) {}
    fetch('/api/admin/setup-status', { headers: t ? { Authorization: 'Bearer ' + t } : {} })
      .then(function(r) { if (!r.ok) throw new Error('Could not load (' + r.status + ')'); return r.json(); })
      .then(function(d) { setData(d); setErr(null); })
      .catch(function(e) { setErr(e.message); });
  };
  useEffect(function() { load(); }, []);

  if (err) return <div data-testid="setup-status-error" style={{ fontFamily: MONO, fontSize: 9, color: '#FF6B81', marginBottom: 12 }}>Server setup: {err}</div>;
  if (!data) return null;
  var ev = data.stripeEvents || { events: [] };
  var label = { required: 'REQUIRED', recommended: 'RECOMMENDED', optional: 'OPTIONAL' };

  return (
    <div data-testid="setup-status" style={{ background: 'var(--surf)', border: '1px solid ' + (data.ready ? 'rgba(46,204,113,.35)' : 'rgba(255,26,60,.35)'), borderRadius: 10, padding: '12px 14px', marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, letterSpacing: 1.2, color: 'var(--text)' }}>
          SERVER SETUP · <span data-testid="setup-ready" style={{ color: data.ready ? '#2ECC71' : '#FF1A3C' }}>{data.ready ? 'READY' : 'NEEDS ATTENTION'}</span>
        </div>
        <button onClick={load} style={{ background: 'transparent', border: '1px solid rgba(var(--ink-rgb),.15)', borderRadius: 6, padding: '4px 8px', fontFamily: MONO, fontSize: 8, color: 'var(--muted)', cursor: 'pointer' }}>↻ CHECK</button>
      </div>
      {data.items.map(function(i) {
        return (
          <div key={i.id} data-testid={'setup-item-' + i.id} data-ok={i.ok ? '1' : '0'} style={{ display: 'flex', gap: 8, padding: '5px 0', borderTop: '1px solid rgba(var(--ink-rgb),.06)' }}>
            <span aria-hidden="true" style={{ width: 16, color: i.ok ? '#2ECC71' : (i.level === 'required' ? '#FF1A3C' : '#E0A800'), fontWeight: 700 }}>{i.ok ? '✓' : (i.level === 'required' ? '✕' : '!')}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, color: 'var(--text)' }}>
                {i.label} <span style={{ fontFamily: MONO, fontSize: 7, color: 'var(--muted)', letterSpacing: 1 }}>{i.ok ? 'OK' : label[i.level]}</span>
              </div>
              {i.hint && <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.35 }}>{i.hint}</div>}
            </div>
          </div>
        );
      })}
      {data.ai && data.ai.on && (
        <div data-testid="setup-ai" style={{ borderTop: '1px solid rgba(var(--ink-rgb),.06)', padding: '6px 0' }}>
          <div style={{ fontSize: 13, color: 'var(--text)' }}>
            AI models: quick <code>{data.ai.fast}</code> · main <code>{data.ai.smart}</code>
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4 }}>
            {data.ai.backups.length
              ? 'Backups when a model is busy or down: ' + data.ai.backups.join(', ') + '. Since restart: ' + data.ai.calls + ' calls, ' + data.ai.fallbacks + ' answered by a backup' + (data.ai.lastFallbackAt ? ' (last ' + ago(data.ai.lastFallbackAt) + ')' : '') + ', ' + data.ai.failures + ' failed.'
              : 'No backup models. Add OPENROUTER_FALLBACK_MODELS (e.g. openrouter/free) so AURA and help keep working when a model is rate-limited. Private transcripts never use free models.'}
            {' '}Swap models with OPENROUTER_MODEL_FAST / OPENROUTER_MODEL_SMART.
          </div>
        </div>
      )}
      {data.backup && (function() {
        var b = data.backup;
        var bad = !b.at ? false : !b.ok;
        var text = !b.at ? 'First backup runs a few minutes after the server starts, then every 6 hours.'
          : !b.ok ? 'Last backup failed (' + new Date(b.at).toLocaleString() + '): ' + (b.error || 'unknown error') + '. Check the server log.'
          : 'Last backup ' + new Date(b.at).toLocaleString() + ' (' + Math.max(1, Math.round(b.bytes / 1024)) + ' KB), ' + (b.uploaded ? 'copied to your storage bucket.' : b.toBucket ? 'kept on the server (bucket upload failed, will retry).' : 'kept on the server only. Set up a storage bucket (S3_BUCKET) so a copy lives off the server.');
        return (
          <div data-testid="setup-backup" data-ok={b.ok && b.uploaded ? '1' : '0'} style={{ borderTop: '1px solid rgba(var(--ink-rgb),.06)', padding: '6px 0' }}>
            <div style={{ fontSize: 13, color: bad ? '#FF1A3C' : 'var(--text)' }}>{bad ? '⚠ ' : '🗄 '}Database backups</div>
            <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4 }}>{text}</div>
          </div>
        );
      })()}
      <div data-testid="setup-stripe-events" style={{ borderTop: '1px solid rgba(var(--ink-rgb),.06)', paddingTop: 6, marginTop: 2 }}>
        <div style={{ fontSize: 13, color: 'var(--text)' }}>
          Stripe events since restart ({ago(ev.since)}):{' '}
          <span style={{ color: ev.checkoutCompleted ? '#2ECC71' : '#E0A800' }}>{ev.checkoutCompleted ? 'checkout.session.completed received' : 'no checkout.session.completed yet'}</span>
        </div>
        {!ev.checkoutCompleted && <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.35 }}>Tips, tickets and plans are recorded from this event. Make sure the Stripe webhook endpoint sends it.</div>}
        {ev.events.length > 0 && (
          <div style={{ fontFamily: MONO, fontSize: 8, color: 'var(--muted)', marginTop: 4 }}>
            {ev.events.slice(0, 8).map(function(e) { return e.type + ' ×' + e.count + ' (' + ago(e.lastAt) + ')'; }).join(' · ')}
          </div>
        )}
      </div>
    </div>
  );
}
