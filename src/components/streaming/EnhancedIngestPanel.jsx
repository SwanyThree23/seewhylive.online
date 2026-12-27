import React, { useState, useEffect, useCallback } from 'react';
import { Radio, Copy, Eye, EyeOff, Lock, CheckCircle2, AlertCircle, Waves } from 'lucide-react';
import { loadIngestCredentials, whepUrl, whepRoom } from '@/lib/ingestApi';

var inputStyle = { width:'100%', padding:'10px 14px', background:'rgba(3,3,10,0.85)', border:'1px solid rgba(255,255,255,0.1)', borderRadius:8, color:'#fff', fontSize:13, outline:'none', boxSizing:'border-box', fontFamily:'Barlow Condensed, sans-serif' };
import { toast } from 'sonner';
import BitratePresets from './BitratePresets';
import GuestStreamMonitor from './GuestStreamMonitor';
import ObsWhipCard from '../live/ObsWhipCard';
import IsoRecordingsPanel from '../live/IsoRecordingsPanel';

var PLATFORM_PRESETS = [
  { id: 'youtube',   label: 'YouTube',   color: '#ff0000', server: 'rtmp://a.rtmp.youtube.com/live2' },
  { id: 'twitch',    label: 'Twitch',    color: '#9146ff', server: 'rtmp://live.twitch.tv/live' },
  { id: 'facebook',  label: 'Facebook',  color: '#1877f2', server: 'rtmps://live-api-s.facebook.com:443/rtmp' },
  { id: 'tiktok',    label: 'TikTok',    color: '#010101', server: 'rtmp://push.tiktokv.com/rtmp' },
  { id: 'instagram', label: 'Instagram', color: '#e1306c', server: 'rtmps://live-upload.instagram.com:443/rtmp' },
  { id: 'linkedin',  label: 'LinkedIn',  color: '#0a66c2', server: 'rtmps://stream.linkedin.com:443/media' },
  { id: 'kick',      label: 'Kick',      color: '#53fc18', server: 'rtmp://fa723fc1b171.global-contribute.live-video.net/app' },
  { id: 'dlive',     label: 'DLive',     color: '#FFB800', server: 'rtmp://stream.dlive.tv/live' },
  { id: 'custom',    label: 'Custom',    color: '#8B6F47', server: '' },
];

export default function EnhancedIngestPanel({ roomId, isHost }) {
  var [activeTab, setActiveTab] = useState('rtmp');
  var [rtmpUrl, setRtmpUrl] = useState('rtmp://ingest.seewhylive.online:1935/live');
  var [rtmpKey, setRtmpKey] = useState(null);   // null = loading, '' = unavailable
  var [keyError, setKeyError] = useState('');
  var [keyLoading, setKeyLoading] = useState(true);
  var [creds, setCreds] = useState(null);

  // The key endpoint is Bearer-authenticated: get a media token first (Google,
  // Apple and email sign-ins have none yet), then fetch. Never stuck on Loading.
  var loadIngestKey = useCallback(function() {
    setKeyLoading(true);
    setKeyError('');
    loadIngestCredentials()
      .then(function(d) {
        setCreds(d || null);
        if (d && d.key) {
          setRtmpKey(d.key);
          if (d.rtmp_url) setRtmpUrl(d.rtmp_url);
        } else {
          setRtmpKey('');
          setKeyError('Could not load your stream key.');
        }
      })
      .catch(function(e) {
        setRtmpKey('');
        setKeyError(e && e.code === 401 ? 'Sign in again to see your stream key.' : 'Could not reach the streaming server.');
      })
      .then(function() { setKeyLoading(false); });
  }, []);
  var watchRoom = whepRoom(roomId, creds);

  useEffect(function() { loadIngestKey(); }, [loadIngestKey]);
  var [bitrate, setBitrate] = useState(3000);
  var [showKey, setShowKey] = useState(false);
  var [copied, setCopied] = useState(null);

  var copyToClipboard = function(text, label) {
    navigator.clipboard.writeText(text).then(function() {
      setCopied(label);
      toast.success('Copied ' + label);
      setTimeout(function() { setCopied(null); }, 2000);
    }).catch(function() { toast.error('Copy failed.'); });
  };

  if (!isHost) return null;

  return (
    <div className="bg-[rgba(3,3,10,0.95)] border border-[rgba(255,184,0,0.15)] rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-white/5 bg-[rgba(3,3,10,0.7)]">
        <div className="flex items-center gap-2">
          <Radio className="w-4 h-4 text-[#ffb800]" />
          <h3 className="text-sm font-semibold text-white">Stream Ingest Setup</h3>
          <span style={{ fontSize:11, fontWeight:900, padding:'2px 8px', borderRadius:99, background:'rgba(109,191,126,0.15)', color:'#6DBF7E' }}>LIVE</span>
        </div>
      </div>

      <div>
        <div style={{ display:'flex', borderBottom:'1px solid rgba(255,255,255,0.05)', background:'transparent' }}>
          {[
            { id:'rtmp', label: <><Radio style={{width:12,height:12,marginRight:6,display:'inline'}}/>RTMP Ingest</> },
            { id:'whip', label: 'WHIP Ingest' },
            { id:'guests', label: 'Guest Destinations' },
          ].map(function(t) {
            return (
              <button
                key={t.id}
                onClick={function() { setActiveTab(t.id); }}
                style={{ padding:'10px 16px', fontSize:12, fontWeight:600, background:'transparent', border:'none', borderBottom: activeTab===t.id ? '2px solid #FFB800' : '2px solid transparent', color: activeTab===t.id ? '#FFB800' : 'rgba(255,255,255,0.5)', cursor:'pointer', display:'flex', alignItems:'center', fontFamily:'Barlow Condensed, sans-serif' }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div style={{ padding:16 }} className="space-y-4">
          {/* RTMP Tab */}
          {activeTab === 'rtmp' && <div className="space-y-3">
            <div className="bg-[#0F1428]/50 border border-[#ffb800]/15 rounded-lg p-3">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-6 h-6 rounded bg-gradient-to-br from-[#5B7FA6] to-[#00F5FF] flex items-center justify-center text-xs font-bold text-white">⚡</div>
                <h4 className="text-sm font-bold text-white">RTMP Server</h4>
              </div>
              <p className="text-[10px] text-white/50 mb-3">Send any RTMP stream straight into your SeeWhy room: OBS, Streamlabs, vMix or a hardware encoder.</p>

              <div className="space-y-2">
                <div>
                  <label className="text-[10px] text-white/60 block mb-1">Server URL</label>
                  <div className="flex gap-1.5 items-center">
                    <input
                      readOnly
                      value={rtmpUrl}
                      style={{ ...inputStyle, fontFamily:'monospace', fontSize:12, height:32, flex:1 }}
                    />
                    <button
                      onClick={function() { copyToClipboard(rtmpUrl, 'RTMP URL'); }}
                      className="w-8 h-8 rounded border border-[#ffb800]/30 flex items-center justify-center hover:bg-[#ffb800]/10"
                    >
                      {copied === 'RTMP URL' ? <CheckCircle2 className="w-4 h-4 text-[#00FF88]" /> : <Copy className="w-4 h-4 text-[#ffb800]" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-[10px] text-white/60 block mb-1">Stream Key</label>
                  <div className="flex gap-1.5 items-center">
                    <div className="relative flex-1">
                      <input
                        type={showKey ? 'text' : 'password'}
                        readOnly
                        value={rtmpKey || ''}
                        placeholder={keyLoading ? 'Loading…' : 'Key unavailable'}
                        style={{ ...inputStyle, fontFamily:'monospace', fontSize:12, height:32 }}
                      />
                    </div>
                    <button
                      onClick={function() { setShowKey(!showKey); }}
                      className="w-8 h-8 rounded border border-white/10 flex items-center justify-center text-white/30 hover:text-white"
                    >
                      {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                    <button
                      onClick={function() { copyToClipboard(rtmpKey, 'Stream Key'); }}
                      disabled={!rtmpKey}
                      className="w-8 h-8 rounded border border-[#ffb800]/30 flex items-center justify-center hover:bg-[#ffb800]/10 disabled:opacity-30"
                    >
                      {copied === 'Stream Key' ? <CheckCircle2 className="w-4 h-4 text-[#00FF88]" /> : <Copy className="w-4 h-4 text-[#ffb800]" />}
                    </button>
                  </div>
                  {keyError && (
                    <div className="flex items-center gap-1.5 mt-1.5" style={{ color: '#FF6B81' }}>
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-[10px] flex-1">{keyError}</span>
                      <button
                        onClick={loadIngestKey}
                        disabled={keyLoading}
                        className="text-[10px] font-bold px-2 py-1 rounded border border-white/15 text-white/60"
                      >
                        {keyLoading ? 'Retrying…' : 'Retry'}
                      </button>
                    </div>
                  )}
                </div>

                {/* WHEP playback endpoint — deterministic per room, so every host sees it */}
                {watchRoom && (
                  <div>
                    <label className="text-[10px] text-white/60 mb-1 flex items-center gap-1">
                      <Waves className="w-3 h-3 text-[#00F5FF]" /> Low-latency watch link (WHEP)
                    </label>
                    <div className="flex gap-1.5 items-center">
                      <input
                        readOnly
                        value={whepUrl(watchRoom)}
                        style={{ ...inputStyle, fontFamily:'monospace', fontSize:12, height:32, flex:1 }}
                      />
                      <button
                        onClick={function() { copyToClipboard(whepUrl(watchRoom), 'WHEP link'); }}
                        className="w-8 h-8 rounded border border-[#ffb800]/30 flex items-center justify-center hover:bg-[#ffb800]/10"
                      >
                        {copied === 'WHEP link' ? <CheckCircle2 className="w-4 h-4 text-[#00FF88]" /> : <Copy className="w-4 h-4 text-[#ffb800]" />}
                      </button>
                    </div>
                    <p className="text-[10px] text-white/40 mt-1">
                      Outside players POST an SDP offer here for sub-second latency. Open rooms need no key; private, paid and subscriber-only rooms need an audience token.
                    </p>
                  </div>
                )}

                {/* Per-guest (ISO) recordings — host only, host-guarded server-side */}
                {roomId && <IsoRecordingsPanel roomId={roomId} />}

                <div className="border border-green-600/30 rounded p-2 flex gap-2" style={{ background: 'rgba(0,255,136,0.15)' }}>
                  <CheckCircle2 className="w-4 h-4 text-[#00FF88] shrink-0 mt-0.5" />
                  <div className="text-[10px] text-green-300">
                    <p className="font-semibold">Ready for OBS / Streamlabs</p>
                    <p className="text-white/60">Copy URL + Key into your streaming software</p>
                  </div>
                </div>
              </div>
            </div>
          </div>}

          {/* WHIP Tab — OBS & outside players (real /api/whip/:roomId contract) */}
          {activeTab === 'whip' && <ObsWhipCard roomId={roomId} />}

          {/* Guest Destinations Tab */}
          {activeTab === 'guests' && <div className="space-y-3">
            <div className="space-y-3">
              {/* Guest Stream Monitor */}
              <GuestStreamMonitor guestName="Alex (YouTube)" isStreaming={false} />
              <GuestStreamMonitor guestName="Jordan (Twitch)" isStreaming={false} />

              <div className="bg-[#0F1428]/50 border border-[#ffb800]/15 rounded-lg p-3">
                <div className="flex items-center gap-2 mb-3">
                  <Lock className="w-4 h-4 text-[#ffb800]" />
                  <h4 className="text-sm font-bold text-white">Guest Destinations</h4>
                  <span style={{ fontSize:11, fontWeight:900, padding:'2px 8px', borderRadius:99, background:'rgba(109,191,126,0.15)', color:'#6DBF7E' }}>LIVE</span>
                </div>

                <div className="space-y-3">
                  <BitratePresets selected={bitrate} onChange={setBitrate} />

                  <div className="bg-white/5 border border-white/10 rounded p-2">
                    <p className="text-[10px] font-semibold text-white mb-1">Per-Guest Controls:</p>
                    <ul className="text-[11px] text-white/60 space-y-0.5">
                      <li>✓ Real-time bitrate/latency monitoring</li>
                      <li>✓ Adaptive bitrate with fallback</li>
                      <li>✓ Multi-destination support (5+ platforms)</li>
                      <li>✓ Permission controls per guest</li>
                    </ul>
                  </div>

                  <button
                    style={{ width:'100%', background:'#FFB800', color:'#000', border:'none', borderRadius:8, fontWeight:700, padding:'8px 0', cursor:'pointer', fontFamily:'Barlow Condensed, sans-serif', fontSize:14 }}
                  >
                    Manage Guest Streaming
                  </button>
                </div>
              </div>
            </div>
          </div>}
        </div>
      </div>

      <div className="px-4 py-3 bg-[rgba(3,3,10,0.5)] border-t border-white/5 text-[10px] text-white/40">
        💡 Tip: Save your RTMP key securely. Never share it publicly. Stream keys are AES-256 encrypted at rest.
      </div>
    </div>
  );
}