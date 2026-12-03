import React, { useEffect, useState } from 'react';
import { Hand, ArrowUpRight, Clock, Wifi, X } from 'lucide-react';
import { useConnectionQuality } from '@/hooks/useConnectionQuality';

function ago(iso) {
  if (!iso) return '—';
  var s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  var m = Math.floor(s / 60);
  return m > 0 ? m + 'm ' + (s % 60) + 's' : s + 's';
}

/**
 * Raised hands queue with wait time, in-room time, live latency and a
 * one-tap "Bring on Stage" action for the host.
 */
export default function RaisedHandsPanel({ participants = [], isHost, onBringOnStage, onLowerHand }) {
  var [tick, setTick] = useState(0);
  useEffect(function() {
    var iv = setInterval(function() { setTick(function(t) { return t + 1; }); }, 1000);
    return function() { clearInterval(iv); };
  }, []);

  var conn = useConnectionQuality(null, 5000);
  var latencyLabel = conn.rtt != null ? conn.rtt + 'ms' : (conn.quality === 'offline' ? 'offline' : '—');
  var latencyColor = conn.quality === 'excellent' || conn.quality === 'good'
    ? '#00FF88'
    : conn.quality === 'fair' ? '#FFB800' : '#FF2040';

  var raised = participants.filter(function(p) { return p && p.hand_raised; });

  return (
    <div data-tick={tick} className="rounded-xl p-2 space-y-1"
      style={{ background: 'rgba(255,184,0,0.04)', border: '1px solid rgba(255,184,0,0.18)' }}>
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-black uppercase tracking-widest flex items-center gap-1"
          style={{ color: 'rgba(255,255,255,0.55)', fontFamily: 'Barlow Condensed, sans-serif' }}>
          <Hand className="w-3 h-3" style={{ color: '#FFB800' }} /> Raised hands
          {raised.length > 0 && (
            <span className="px-1 rounded-full" style={{ background: '#FFB800', color: '#000', fontSize: 9 }}>{raised.length}</span>
          )}
        </p>
        <span className="flex items-center gap-1 text-[10px]" style={{ color: latencyColor, fontFamily: 'DM Mono, monospace' }}>
          <Wifi style={{ width: 9, height: 9 }} /> {latencyLabel}
        </span>
      </div>

      {raised.length === 0 ? (
        <p className="text-[10px] px-1 py-1" style={{ color: 'rgba(255,255,255,0.3)' }}>
          No hands up — audience members who raise a hand land here.
        </p>
      ) : (
        raised.map(function(p) {
          return (
            <div key={p.id} className="flex items-center gap-1.5 px-1 py-1 rounded-lg" style={{ background: 'rgba(3,3,10,0.4)' }}>
              <div className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
                style={{ background: 'rgba(255,184,0,0.16)', color: '#FFB800', fontSize: 10, fontWeight: 900 }}>
                {(p.user_name || '?').charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold text-white truncate">{p.user_name || 'Guest'}</p>
                <p className="text-[9px] flex items-center gap-1.5" style={{ color: 'rgba(255,255,255,0.4)', fontFamily: 'DM Mono, monospace' }}>
                  <span className="flex items-center gap-0.5"><Clock style={{ width: 7, height: 7 }} /> waited {ago(p.hand_raised_at)}</span>
                  <span>· in room {ago(p.joined_at || p.created_date)}</span>
                </p>
              </div>
              {isHost && (
                <>
                  <button onClick={function() { onBringOnStage(p); }}
                    aria-label={'Bring ' + (p.user_name || 'guest') + ' on stage'}
                    className="flex items-center gap-0.5 px-1.5 py-1 rounded-md shrink-0"
                    style={{ minHeight: 28, background: '#FFB800', color: '#000', border: 'none', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, fontWeight: 900, letterSpacing: '0.04em', cursor: 'pointer' }}>
                    <ArrowUpRight style={{ width: 10, height: 10 }} /> BRING ON
                  </button>
                  <button onClick={function() { onLowerHand(p); }}
                    aria-label={'Lower hand for ' + (p.user_name || 'guest')}
                    className="flex items-center justify-center rounded-md shrink-0"
                    style={{ width: 28, height: 28, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.45)', cursor: 'pointer' }}>
                    <X style={{ width: 10, height: 10 }} />
                  </button>
                </>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}