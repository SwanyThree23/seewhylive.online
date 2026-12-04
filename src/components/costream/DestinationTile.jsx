import React from 'react';
import { Radio, Users, Signal } from 'lucide-react';

export var PLATFORM_STYLE = {
  youtube: { label: 'YouTube', color: '#ff4444' },
  twitch: { label: 'Twitch', color: '#9146ff' },
  facebook: { label: 'Facebook', color: '#1877f2' },
  tiktok: { label: 'TikTok', color: '#FFB800' },
  kick: { label: 'Kick', color: '#53fc18' },
  custom: { label: 'Custom', color: '#8B6F47' },
};

export function statusStyle(status) {
  if (status === 'live') return { label: 'LIVE', color: '#FF2040', bg: 'rgba(255,32,64,0.18)' };
  if (status === 'ready') return { label: 'READY', color: '#FFB800', bg: 'rgba(255,184,0,0.16)' };
  if (status === 'error') return { label: 'ERROR', color: '#FF2040', bg: 'rgba(255,32,64,0.1)' };
  return { label: 'OFFLINE', color: 'rgba(255,255,255,0.35)', bg: 'rgba(255,255,255,0.06)' };
}

export default function DestinationTile({ dest, currentUserId, onToggleLive, health }) {
  var platform = PLATFORM_STYLE[dest.platform] || PLATFORM_STYLE.custom;
  var st = statusStyle(dest.status);
  var isLive = dest.status === 'live';
  var mine = dest.owner_id === currentUserId;
  var down = health && health.reachable === false;

  return (
    <div className="rounded-xl overflow-hidden"
      style={{ background: '#0B0B18', border: '1px solid ' + (isLive ? 'rgba(255,32,64,0.35)' : 'rgba(255,184,0,0.14)') }}>
      {/* Output preview */}
      <div className="relative" style={{ aspectRatio: '16 / 9', background: 'linear-gradient(135deg, ' + platform.color + '2E, #03030A 70%)' }}>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="font-black" style={{ fontFamily: 'Syne, sans-serif', fontSize: 26, color: platform.color + '55' }}>
            {platform.label.charAt(0)}
          </span>
        </div>
        {/* signal bars */}
        <div className="absolute left-1.5 bottom-1.5 flex items-end gap-0.5">
          {[6, 10, 14, 18].map(function(h, i) {
            return (
              <span key={i} style={{
                width: 2, height: h, borderRadius: 1,
                background: isLive ? '#00FF88' : 'rgba(255,255,255,0.18)',
                opacity: isLive ? 1 : 0.6,
              }} />
            );
          })}
        </div>
        <span className="absolute top-1.5 left-1.5 flex items-center gap-1 px-1.5 py-0.5 rounded"
          style={{ background: st.bg, border: '1px solid ' + st.color + '55', color: st.color, fontFamily: 'Barlow Condensed, sans-serif', fontSize: 9, fontWeight: 900, letterSpacing: '0.08em' }}>
          {isLive && <span className="w-1 h-1 rounded-full animate-pulse" style={{ background: st.color }} />}
          {st.label}
        </span>
        {dest.viewer_count > 0 && (
          <span className="absolute top-1.5 right-1.5 flex items-center gap-0.5 px-1.5 py-0.5 rounded"
            style={{ background: 'rgba(3,3,10,0.7)', color: '#00FF88', fontFamily: 'DM Mono, monospace', fontSize: 9 }}>
            <Users style={{ width: 8, height: 8 }} />{dest.viewer_count}
          </span>
        )}
        {down && (
          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded"
            style={{ background: 'rgba(255,32,64,0.85)', color: '#fff', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 8, fontWeight: 900, letterSpacing: '0.08em' }}>
            DROPPED
          </span>
        )}
      </div>

      {/* Meta */}
      <div className="px-2 py-1.5 flex items-center gap-1.5">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold text-white truncate">{dest.label}</p>
          <p className="text-[10px] truncate" style={{ color: 'rgba(255,255,255,0.35)' }}>
            {dest.owner_name || platform.label}
          </p>
        </div>
        {mine ? (
          <button onClick={function() { onToggleLive(dest); }}
            className="flex items-center gap-1 px-1.5 py-1 rounded-md shrink-0"
            style={{
              background: isLive ? 'rgba(255,32,64,0.15)' : 'rgba(255,184,0,0.14)',
              border: '1px solid ' + (isLive ? 'rgba(255,32,64,0.4)' : 'rgba(255,184,0,0.35)'),
              color: isLive ? '#FF2040' : '#FFB800',
              fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, fontWeight: 900, letterSpacing: '0.06em',
            }}>
            {isLive ? <Signal style={{ width: 9, height: 9 }} /> : <Radio style={{ width: 9, height: 9 }} />}
            {isLive ? 'STOP' : 'GO LIVE'}
          </button>
        ) : (
          <span className="shrink-0" style={{ color: 'rgba(255,255,255,0.18)' }}>
            <Signal style={{ width: 11, height: 11 }} />
          </span>
        )}
      </div>
    </div>
  );
}