import React from 'react';
import { Gauge } from 'lucide-react';

export default function LowLatencyPreviewToggle(props) {
  var enabled = props.enabled;
  var onToggle = props.onToggle;
  var network = props.network;
  var reason = (network && network.saveData)
    ? 'Data Saver is on'
    : (network && network.mobile) ? 'You are on a mobile network' : 'Turned on by hand';

  return (
    <button
      type="button"
      onClick={function() { onToggle(); }}
      aria-pressed={enabled}
      aria-label={enabled ? 'Turn off low-latency preview' : 'Turn on low-latency preview'}
      title={enabled
        ? 'Low-latency preview ON — lighter video, less data (' + reason + ')'
        : 'Low-latency preview OFF — tap for a lighter, low-data preview (' + reason + ')'}
      className="flex flex-col items-center gap-0.5 shrink-0 transition-all hover:opacity-80"
    >
      <div className="w-11 h-11 rounded-full flex items-center justify-center"
        style={{
          background: enabled ? 'rgba(0,255,136,0.15)' : 'rgba(255,255,255,0.05)',
          border: enabled ? '1px solid rgba(0,255,136,0.45)' : '1px solid rgba(255,255,255,0.08)',
        }}>
        <Gauge className="w-5 h-5" style={{ color: enabled ? '#00FF88' : 'rgba(255,255,255,0.5)' }} />
      </div>
      <span className="text-[10px]"
        style={{
          color: enabled ? '#00FF88' : 'rgba(255,255,255,0.4)',
          fontFamily: 'Barlow Condensed, sans-serif',
        }}>
        Low Latency
      </span>
      {((network && network.saveData) || (network && network.mobile)) && (
        <span className="text-[8px] font-black px-1 py-0.5 rounded"
          style={{ background: 'rgba(255,184,0,0.12)', color: 'rgba(255,184,0,0.6)', fontFamily: 'Barlow Condensed, sans-serif' }}>
          {(network && network.saveData) ? 'SAVE' : '\u{1F4F6}'}
        </span>
      )}
    </button>
  );
}
