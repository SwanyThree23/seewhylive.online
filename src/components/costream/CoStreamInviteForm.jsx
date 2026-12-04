import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { PLATFORM_STYLE } from './DestinationTile';

export default function CoStreamInviteForm({ onSubmit, onClose }) {
  var [platform, setPlatform] = useState('youtube');
  var [label, setLabel] = useState('');
  var [ownerName, setOwnerName] = useState('');
  var [serverUrl, setServerUrl] = useState('rtmp://a.rtmp.youtube.com/live2');

  var field = {
    height: 28, fontSize: 11, background: 'rgba(255,255,255,0.05)',
    border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, color: '#fff',
    outline: 'none', padding: '0 8px', width: '100%', boxSizing: 'border-box',
    fontFamily: 'Barlow Condensed, sans-serif',
  };

  function pick(id) {
    setPlatform(id);
    var defaults = {
      youtube: 'rtmp://a.rtmp.youtube.com/live2',
      twitch: 'rtmp://live.twitch.tv/live',
      facebook: 'rtmps://live-api-s.facebook.com:443/rtmp',
      tiktok: 'rtmp://push.tiktokv.com/rtmp',
      kick: 'rtmp://fa723fc1b171.global-contribute.live-video.net/app',
      custom: '',
    };
    setServerUrl(defaults[id] || '');
  }

  function submit() {
    if (!label.trim() || !ownerName.trim()) return;
    onSubmit({
      platform: platform,
      label: label.trim(),
      owner_name: ownerName.trim(),
      server_url: serverUrl.trim(),
    });
    setLabel(''); setOwnerName('');
  }

  return (
    <div className="rounded-xl p-2 space-y-1.5"
      style={{ background: 'rgba(255,184,0,0.05)', border: '1px solid rgba(255,184,0,0.22)' }}>
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-black uppercase tracking-widest" style={{ color: '#FFB800', fontFamily: 'Barlow Condensed, sans-serif' }}>
          Invite a co-stream
        </p>
        <button onClick={onClose} aria-label="Close invite form" style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.35)', cursor: 'pointer' }}>
          <X className="w-3 h-3" />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1">
        {Object.keys(PLATFORM_STYLE).map(function(id) {
          var p = PLATFORM_STYLE[id];
          var active = platform === id;
          return (
            <button key={id} onClick={function() { pick(id); }}
              className="py-1 rounded text-[10px] font-bold"
              style={active
                ? { background: p.color + '20', border: '1px solid ' + p.color, color: p.color, cursor: 'pointer' }
                : { background: 'none', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.4)', cursor: 'pointer' }}>
              {p.label}
            </button>
          );
        })}
      </div>

      <input style={field} value={ownerName} onChange={function(e) { setOwnerName(e.target.value); }} placeholder="Co-streamer name" />
      <input style={field} value={label} onChange={function(e) { setLabel(e.target.value); }} placeholder="Destination label (e.g. Kayla's YouTube)" />
      <input style={{ ...field, fontFamily: 'monospace', fontSize: 10 }} value={serverUrl} onChange={function(e) { setServerUrl(e.target.value); }} placeholder="rtmp://ingest-url/app" />

      <button onClick={submit} disabled={!label.trim() || !ownerName.trim()}
        className="w-full flex items-center justify-center gap-1 py-1.5 rounded-md"
        style={{
          background: '#FFB800', color: '#000', border: 'none',
          fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, fontWeight: 900, letterSpacing: '0.06em',
          cursor: 'pointer', opacity: (!label.trim() || !ownerName.trim()) ? 0.45 : 1,
        }}>
        <Plus className="w-3 h-3" /> WIRE DESTINATION
      </button>
    </div>
  );
}