import React, { useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Activity, AlertTriangle, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

var PING_MS = 30000;

/**
 * Pings every destination's RTMP ingest host and flags the ones that stop
 * answering. A destination that was reachable and then drops raises an alert.
 */
export default function CoStreamHealthMonitor({ destinations, onHealth }) {
  var [health, setHealth] = useState({});
  var [checking, setChecking] = useState(false);
  var downIds = useRef([]);

  useEffect(function() {
    if (!destinations || destinations.length === 0) { setHealth({}); return; }
    var cancelled = false;

    async function run() {
      setChecking(true);
      try {
        var targets = destinations
          .filter(function(d) { return d.server_url; })
          .map(function(d) { return { id: d.id, server_url: d.server_url }; });
        if (targets.length === 0) { setChecking(false); return; }

        var res = await base44.functions.invoke('checkCoStreamHealth', { targets: targets });
        if (cancelled) return;
        var results = (res && res.data && res.data.results) || [];
        var next = {};
        results.forEach(function(r) { next[r.id] = r; });
        setHealth(next);
        if (onHealth) onHealth(next);

        var nowDown = results.filter(function(r) { return r.reachable === false; }).map(function(r) { return r.id; });
        var freshDrops = nowDown.filter(function(id) { return downIds.current.indexOf(id) === -1; });
        downIds.current = nowDown;
        if (freshDrops.length > 0) {
          var names = destinations
            .filter(function(d) { return freshDrops.indexOf(d.id) !== -1; })
            .map(function(d) { return d.label; });
          toast.error('Connection dropped · ' + names.join(', '), { icon: '⚠️' });
        }
      } catch (_) {
        // a failed check is not a failed stream — keep the last known state
      } finally {
        if (!cancelled) setChecking(false);
      }
    }

    run();
    var iv = setInterval(run, PING_MS);
    return function() { cancelled = true; clearInterval(iv); };
  }, [destinations.map(function(d) { return d.id + ':' + d.server_url; }).join('|')]);

  if (!destinations || destinations.length === 0) return null;

  return (
    <div className="rounded-xl p-2 space-y-1"
      style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.07)' }}>
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-black uppercase tracking-widest flex items-center gap-1"
          style={{ color: 'rgba(255,255,255,0.5)', fontFamily: 'Barlow Condensed, sans-serif' }}>
          <Activity className="w-3 h-3" style={{ color: '#00F5FF' }} /> Co-stream health
        </p>
        {checking && <RefreshCw className="w-2.5 h-2.5 animate-spin" style={{ color: 'rgba(255,255,255,0.3)' }} />}
      </div>

      {destinations.map(function(d) {
        var h = health[d.id];
        var down = h && h.reachable === false;
        var unknown = !h;
        return (
          <div key={d.id} className="flex items-center gap-1.5 px-1 py-0.5">
            <span className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ background: unknown ? 'rgba(255,255,255,0.2)' : down ? '#FF2040' : '#00FF88' }} />
            <span className="text-[10px] font-bold text-white/70 truncate flex-1 min-w-0">{d.label}</span>
            <span className="text-[9px] shrink-0"
              style={{ color: down ? '#FF2040' : 'rgba(255,255,255,0.35)', fontFamily: 'DM Mono, monospace' }}>
              {unknown ? '—' : down ? 'NO RESPONSE' : (h.ping_ms + 'ms')}
            </span>
            {down && <AlertTriangle style={{ width: 9, height: 9, color: '#FF2040' }} />}
          </div>
        );
      })}
    </div>
  );
}