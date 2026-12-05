import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Radio, Eye, EyeOff, Plus } from 'lucide-react';
import { toast } from 'sonner';

var PLATFORMS = [
  { id: 'youtube',   label: 'YouTube',   color: '#ff0000', placeholder: 'rtmp://a.rtmp.youtube.com/live2' },
  { id: 'twitch',    label: 'Twitch',    color: '#9146ff', placeholder: 'rtmp://live.twitch.tv/live' },
  { id: 'facebook',  label: 'Facebook',  color: '#1877f2', placeholder: 'rtmps://live-api-s.facebook.com:443/rtmp' },
  { id: 'tiktok',    label: 'TikTok',    color: '#010101', placeholder: 'rtmp://push.tiktokv.com/rtmp' },
  { id: 'instagram', label: 'Instagram', color: '#e1306c', placeholder: 'rtmps://live-upload.instagram.com:443/rtmp' },
  { id: 'custom',    label: 'Custom',    color: '#8B6F47', placeholder: 'rtmp://your-server/live' },
];

export default function RTMPFanoutPanelV49({ roomId, isHost }) {
  var [enabled, setEnabled] = useState({});
  var [keys, setKeys] = useState({});
  var [showKeys, setShowKeys] = useState({});

  var togglePlatform = function(id) {
    setEnabled(function(prev) {
      var updated = Object.assign({}, prev);
      updated[id] = !prev[id];
      return updated;
    });
  };

  var setKey = function(id, value) {
    setKeys(function(prev) {
      var updated = Object.assign({}, prev);
      updated[id] = value;
      return updated;
    });
  };

  var toggleShow = function(id) {
    setShowKeys(function(prev) {
      var updated = Object.assign({}, prev);
      updated[id] = !prev[id];
      return updated;
    });
  };

  var handleStart = function() {
    var activePlatforms = PLATFORMS.filter(function(p) { return enabled[p.id]; });
    if (activePlatforms.length === 0) {
      toast.error('Enable at least one platform');
      return;
    }
    toast.success('Fanout started to ' + activePlatforms.length + ' platform(s)');
  };

  if (!isHost) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="bg-[#0F1428]/50 border border-[#ffb800]/15 rounded-lg p-4 space-y-3"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Radio className="w-4 h-4 text-[#ffb800]" />
          <h3 className="text-sm font-bold text-white">Multi-Stream Fanout</h3>
        </div>
        <button
          onClick={handleStart}
          style={{ background: '#FF1564', color: '#fff', border: 'none', borderRadius: 6, padding: '4px 12px', fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif' }}
        >
          Go Live
        </button>
      </div>

      <div className="space-y-2">
        {PLATFORMS.map(function(platform) {
          return (
            <div key={platform.id} className="border border-white/10 rounded-lg p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full" style={{ background: platform.color }} />
                  <span className="text-[11px] font-bold text-white">{platform.label}</span>
                </div>
                <button
                  onClick={function() { togglePlatform(platform.id); }}
                  className="w-8 h-5 rounded-full relative transition-all"
                  style={{ background: enabled[platform.id] ? '#FFB800' : 'rgba(255,255,255,0.1)' }}
                >
                  <div className="w-3.5 h-3.5 rounded-full bg-white absolute top-0.5 transition-all"
                    style={{ left: enabled[platform.id] ? 'calc(100% - 18px)' : 2 }} />
                </button>
              </div>

              {enabled[platform.id] && (
                <div className="flex gap-1.5 items-center">
                  <input
                    type={showKeys[platform.id] ? 'text' : 'password'}
                    value={keys[platform.id] || ''}
                    onChange={function(e) { setKey(platform.id, e.target.value); }}
                    placeholder="Stream key"
                    className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white/80 placeholder-white/30 outline-none"
                  />
                  <button
                    onClick={function() { toggleShow(platform.id); }}
                    className="w-7 h-7 flex items-center justify-center rounded border border-white/10 text-white/40"
                  >
                    {showKeys[platform.id] ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="text-[11px] text-white/30 text-center pt-1">
        Stream simultaneously to {PLATFORMS.length} platforms
      </div>
    </motion.div>
  );
}
