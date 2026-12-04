import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import { Radio, Plus, Trash2, Copy, Play, Square, CheckCircle2, AlertCircle, Users } from 'lucide-react';
import { MobileSelect } from '@/components/ui/MobileSelect';
export default function MultiStreamConfig({
  roomId,
  isHost
}) {
  var [destinations, setDestinations] = useState(function () {
    try {
      var saved = localStorage.getItem('multistream_dests');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  var [showForm, setShowForm] = useState(false);
  var [formData, setFormData] = useState({
    platform: 'twitch',
    rtmpUrl: '',
    streamKey: ''
  });
  var [isDistributing, setIsDistributing] = useState(false);
  var [streamStatus, setStreamStatus] = useState(null);
  var [viewerCounts, setViewerCounts] = useState({});
  var [tooltipDestId, setTooltipDestId] = useState(null);
  var handleAddDestination = function (e) {
    e.preventDefault();
    if (formData.rtmpUrl && formData.streamKey) {
      var newDest = {
        id: Date.now(),
        ...formData,
        isActive: true
      };
      var next = [...destinations, newDest];
      setDestinations(next);
      try {
        localStorage.setItem('multistream_dests', JSON.stringify(next.map(function (d) {
          return {
            id: d.id,
            platform: d.platform,
            rtmpUrl: d.rtmpUrl,
            isActive: d.isActive
          };
        })));
      } catch {}
      setFormData({
        platform: 'twitch',
        rtmpUrl: '',
        streamKey: ''
      });
      setShowForm(false);
    }
  };
  var handleRemove = function (id) {
    var next = destinations.filter(function (d) {
      return d.id !== id;
    });
    setDestinations(next);
    try {
      localStorage.setItem('multistream_dests', JSON.stringify(next.map(function (d) {
        return {
          id: d.id,
          platform: d.platform,
          rtmpUrl: d.rtmpUrl,
          isActive: d.isActive
        };
      })));
    } catch {}
  };
  var handleStartStreaming = async function () {
    if (destinations.length === 0) return;
    var active = destinations.filter(function (d) {
      return d.isActive;
    });
    try {
      await Promise.allSettled(active.map(function (d) {
        return base44.entities.RTMPDestination.create({
          room_id: roomId,
          platform: d.platform,
          rtmp_url: d.rtmpUrl,
          stream_key: d.streamKey,
          status: 'live',
          last_used: new Date().toISOString()
        });
      }));
      setIsDistributing(true);
      setStreamStatus({
        success: true,
        message: 'Streaming to ' + active.length + ' destination(s)'
      });
      var seedCounts = {};
      active.forEach(function (d) {
        seedCounts[d.id] = 0;
      });
      setViewerCounts(seedCounts);
    } catch {
      setStreamStatus({
        success: false,
        message: 'Failed to configure multi-streaming'
      });
    }
  };
  var handleStopStreaming = function () {
    setIsDistributing(false);
    setStreamStatus(null);
  };
  var copyStreamUrl = function (url, key) {
    navigator.clipboard.writeText(`${url}/${key}`).catch(function () {});
  };
  var platforms = [{
    id: 'twitch',
    label: 'Twitch',
    guide: 'Get from Twitch Creator Dashboard > Settings > Stream Key'
  }, {
    id: 'youtube',
    label: 'YouTube Live',
    guide: 'Get from YouTube Studio > Stream Settings'
  }, {
    id: 'facebook',
    label: 'Facebook Live',
    guide: 'Get from Facebook Live Producer'
  }, {
    id: 'tiktok',
    label: 'TikTok Live',
    guide: 'Get from TikTok Creator Center'
  }, {
    id: 'evmux',
    label: 'Evmux',
    guide: 'RTMP: rtmp1.us-east-1.evmux.com/live'
  }, {
    id: 'custom',
    label: 'Custom RTMP',
    guide: 'Enter any RTMP server URL'
  }];
  if (!isHost) {
    return <div className="bg-[rgba(3,3,10,0.9)] border border-[rgba(255,184,0,0.15)] rounded-xl p-4 text-center">
        <p className="text-xs text-white/40">Only hosts can configure multi-streaming</p>
      </div>;
  }
  return <div className="space-y-4">
      {/* Status */}
      {streamStatus && <motion.div initial={{
      opacity: 0,
      y: -10
    }} animate={{
      opacity: 1,
      y: 0
    }} className={`p-3 rounded-lg border flex items-center gap-2 ${streamStatus.success ? 'border-green-600/50 text-green-300' : 'bg-red-900/20 border-red-600/50 text-red-300'}`} style={streamStatus.success ? {
      background: 'rgba(0,255,136,0.15)'
    } : undefined}>
          {streamStatus.success ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span className="text-xs flex-1">{streamStatus.message}</span>
        </motion.div>}

      {/* Destinations List */}
      <div className="bg-[rgba(3,3,10,0.9)] border border-[rgba(255,184,0,0.15)] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-white/5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-[#FFB800]" />
            <span className="text-sm font-semibold text-white">Stream Destinations</span>
            <span className="text-xs px-2 py-1 rounded-full bg-[#FF1564]/20 text-[#FFB800]">
              {destinations.length}
            </span>
          </div>
          {isDistributing && <div className="flex items-center gap-1 text-[#00FF88] text-xs">
              <div className="w-1.5 h-1.5 rounded-full bg-[#00FF88] animate-pulse" />
              LIVE
            </div>}
        </div>

        <div className="p-4 space-y-3 max-h-80 overflow-y-auto">
          {destinations.length === 0 ? <div className="flex flex-col items-center gap-3 py-6">
              <div className="w-12 h-12 rounded-full flex items-center justify-center" style={{
            background: 'rgba(255,184,0,0.08)',
            border: '1px solid rgba(255,184,0,0.2)'
          }}>
                <Radio className="w-6 h-6" style={{
              color: '#FFB800'
            }} />
              </div>
              <p className="text-xs text-center" style={{
            color: 'rgba(255,255,255,0.4)'
          }}>No co-stream destinations yet</p>
              <button onClick={function () {
            setShowForm(true);
          }} className="flex items-center gap-2 px-4 py-2 rounded-lg font-black uppercase text-xs" style={{
            background: 'rgba(255,184,0,0.12)',
            border: '1px solid rgba(255,184,0,0.3)',
            color: '#FFB800',
            fontFamily: 'Barlow Condensed, sans-serif',
            letterSpacing: '0.08em',
            cursor: 'pointer'
          }}>
                <Plus className="w-3.5 h-3.5" /> Add co-stream destination
              </button>
            </div> : destinations.map(function (dest) {
          return <div key={dest.id} className="bg-white/5 border border-white/10 rounded-lg p-3">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-white capitalize">{dest.platform}</p>
                    <p className="text-[11px] text-white/40 mt-0.5">
                      {platforms.find(function (p) {
                    return p.id === dest.platform;
                  }) && platforms.find(function (p) {
                    return p.id === dest.platform;
                  }).label}
                    </p>
                  </div>
                  <motion.button whileHover={{
                scale: 1.05
              }} onClick={function () {
                return handleRemove(dest.id);
              }} className="w-5 h-5 rounded flex items-center justify-center bg-red-900/20 hover:bg-red-900/40 text-[#FF2040] shrink-0">
                    <Trash2 className="w-3 h-3" />
                  </motion.button>
                </div>
                <div className="space-y-1.5 text-[11px]">
                  {isDistributing && <div className="relative inline-flex items-center gap-1 cursor-default" onMouseEnter={function () {
                setTooltipDestId(dest.id);
              }} onMouseLeave={function () {
                setTooltipDestId(null);
              }}>
                      <div className="flex items-center gap-1 px-2 py-0.5 rounded-full" style={{
                  background: 'rgba(0,255,136,0.1)',
                  border: '1px solid rgba(0,255,136,0.25)'
                }}>
                        <Users className="w-2.5 h-2.5" style={{
                    color: '#00FF88'
                  }} />
                        <span style={{
                    color: '#00FF88',
                    fontFamily: 'DM Mono, monospace',
                    fontSize: 10
                  }}>{viewerCounts[dest.id] || 0} viewers</span>
                      </div>
                      {tooltipDestId === dest.id && <div style={{
                  position: 'absolute',
                  bottom: '100%',
                  left: 0,
                  marginBottom: 4,
                  background: 'rgba(14,12,9,0.97)',
                  border: '1px solid rgba(255,184,0,0.2)',
                  borderRadius: 8,
                  padding: '6px 10px',
                  whiteSpace: 'nowrap',
                  zIndex: 20
                }}>
                          <span style={{
                    color: 'rgba(255,255,255,0.7)',
                    fontFamily: 'Barlow Condensed, sans-serif',
                    fontSize: 11
                  }}>
                            {(viewerCounts[dest.id] || 0) + ' viewers brought via '}{dest.platform}
                          </span>
                        </div>}
                    </div>}
                  <div className="flex items-center gap-2">
                    <span className="text-white/40 min-w-fit">RTMP URL:</span>
                    <code className="text-white/60 flex-1 truncate font-mono">{dest.rtmpUrl}</code>
                    <motion.button whileHover={{
                  scale: 1.05
                }} onClick={function () {
                  return copyStreamUrl(dest.rtmpUrl, dest.streamKey);
                }} className="w-4 h-4 flex items-center justify-center hover:bg-white/10 rounded">
                      <Copy className="w-3 h-3 text-white/40" />
                    </motion.button>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-white/40 min-w-fit">Key:</span>
                    <code className="text-white/60 flex-1 truncate font-mono">
                      {dest.streamKey.substring(0, 20)}...
                    </code>
                    <motion.button whileHover={{
                  scale: 1.05
                }} onClick={function () {
                  return copyStreamUrl(dest.rtmpUrl, dest.streamKey);
                }} className="w-4 h-4 flex items-center justify-center hover:bg-white/10 rounded">
                      <Copy className="w-3 h-3 text-white/40" />
                    </motion.button>
                  </div>
                </div>
              </div>;
        })}

          {/* Add form */}
          <AnimatePresence>
            {showForm && <motion.form initial={{
            height: 0,
            opacity: 0
          }} animate={{
            height: 'auto',
            opacity: 1
          }} exit={{
            height: 0,
            opacity: 0
          }} onSubmit={handleAddDestination} className="bg-white/5 border border-white/10 rounded-lg p-3 space-y-2">
                <MobileSelect value={formData.platform} onChange={function (v) {
              return setFormData({
                ...formData,
                platform: v
              });
            }} options={platforms.map(function (p) {
              return {
                value: p.id,
                label: p.label
              };
            })} placeholder="Select platform" />
                {formData.platform && <p className="text-[11px] text-white/40 px-1">
                    {platforms.find(function (p) {
                return p.id === formData.platform;
              }) && platforms.find(function (p) {
                return p.id === formData.platform;
              }).guide}
                  </p>}
                <input type="url" placeholder="RTMP URL (e.g., rtmp://live.twitch.tv/app)" value={formData.rtmpUrl} onChange={function (e) {
              return setFormData({
                ...formData,
                rtmpUrl: e.target.value
              });
            }} className="w-full bg-white/10 border border-white/20 rounded text-xs text-white placeholder-white/30 px-2 py-1.5" required />
                <input type="password" placeholder="Stream Key (will be masked)" value={formData.streamKey} onChange={function (e) {
              return setFormData({
                ...formData,
                streamKey: e.target.value
              });
            }} className="w-full bg-white/10 border border-white/20 rounded text-xs text-white placeholder-white/30 px-2 py-1.5" required />
                <div className="flex gap-1">
                  <button type="submit" style={{
                flex: 1,
                background: 'rgba(13,16,34,0.6)',
                border: '1px solid rgba(22,163,74,0.5)',
                color: '#00FF88',
                fontSize: 11,
                padding: '5px 10px',
                borderRadius: 8,
                cursor: 'pointer',
                fontFamily: 'Barlow Condensed, sans-serif',
                fontWeight: 700
              }}>Add Destination</button>
                  <button type="button" onClick={function () {
                return setShowForm(false);
              }} style={{
                flex: 1,
                background: 'transparent',
                border: '1px solid rgba(255,255,255,0.2)',
                color: 'rgba(255,255,255,0.5)',
                fontSize: 11,
                padding: '5px 10px',
                borderRadius: 8,
                cursor: 'pointer',
                fontFamily: 'Barlow Condensed, sans-serif',
                fontWeight: 700
              }}>Cancel</button>
                </div>
              </motion.form>}
          </AnimatePresence>

          {!showForm && <button onClick={function () {
          return setShowForm(true);
        }} style={{
          width: '100%',
          background: 'rgba(255,184,0,0.15)',
          border: '1px solid rgba(255,184,0,0.3)',
          color: '#FFB800',
          fontSize: 11,
          padding: '5px 10px',
          borderRadius: 8,
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          fontFamily: 'Barlow Condensed, sans-serif',
          fontWeight: 700
        }}>
              <Plus className="w-3 h-3" /> Add Destination
            </button>}
        </div>
      </div>

      {/* Control buttons */}
      {destinations.length > 0 && <div className="flex gap-2">
          <button onClick={handleStartStreaming} disabled={isDistributing} style={{
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        background: 'rgba(13,16,34,0.6)',
        border: '1px solid rgba(22,163,74,0.5)',
        color: '#00FF88',
        padding: '8px 14px',
        borderRadius: 8,
        cursor: isDistributing ? 'default' : 'pointer',
        opacity: isDistributing ? 0.6 : 1,
        fontFamily: 'Barlow Condensed, sans-serif',
        fontWeight: 700
      }}>
            <Play className="w-4 h-4" />{isDistributing ? 'Streaming...' : 'Start Multi-Streaming'}
          </button>
          {isDistributing && <button onClick={handleStopStreaming} style={{
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        background: 'rgba(127,29,29,0.6)',
        border: '1px solid rgba(185,28,28,0.5)',
        color: '#fca5a5',
        padding: '8px 14px',
        borderRadius: 8,
        cursor: 'pointer',
        fontFamily: 'Barlow Condensed, sans-serif',
        fontWeight: 700
      }}>
              <Square className="w-4 h-4" />Stop
            </button>}
        </div>}
    </div>;
}