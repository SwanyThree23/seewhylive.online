import React, { useState } from 'react';
import { CheckCircle2, XCircle, Radio, Eye, EyeOff, Share2, AlertCircle, X } from 'lucide-react';

export default function GuestStreamingPermissions({ participant, isHost, onPermissionChange }) {
  var [open, setOpen] = useState(false);
  var [permissions, setPermissions] = useState(function() {
    try {
      var saved = localStorage.getItem('perm_' + (participant && participant.id));
      if (saved) return JSON.parse(saved);
    } catch {}
    return {
      canStream: (participant && participant.can_stream) || false,
      canMultistream: (participant && participant.can_multistream) || false,
      recordingAllowed: (participant && participant.recording_allowed !== undefined) ? participant.recording_allowed : true,
      visibleToViewers: (participant && participant.visible_to_viewers !== undefined) ? participant.visible_to_viewers : true,
    };
  });

  var handlePermissionToggle = function(key) {
    var updated = { ...permissions, [key]: !permissions[key] };
    setPermissions(updated);
    if (onPermissionChange) { onPermissionChange(participant && participant.id, updated); }
    try { localStorage.setItem('perm_' + (participant && participant.id), JSON.stringify(updated)); } catch {}
  };

  if (!isHost) return null;

  return (
    <>
      <button
        onClick={function() { setOpen(true); }}
        style={{ fontSize: 12, height: 28, padding: '0 8px', border: '1px solid rgba(255,184,0,0.3)', color: '#FFB800', background: 'transparent', borderRadius: 6, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontFamily: 'Barlow Condensed, sans-serif' }}
      >
        <Radio className="w-3 h-3" />
        Permissions
      </button>

      {open && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.7)' }} onClick={function() { setOpen(false); }} />
          <div style={{ position: 'relative', zIndex: 1, maxWidth: 448, width: '100%', background: '#03030A', border: '1px solid rgba(255,184,0,0.2)', borderRadius: 16, padding: 24, color: '#fff' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <span style={{ color: '#fff', fontWeight: 700, fontSize: 15 }}>{participant && participant.user_name} — Stream Permissions</span>
              <button onClick={function() { setOpen(false); }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.4)', display: 'flex', alignItems: 'center' }}><X className="w-4 h-4" /></button>
            </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* Allow Multi-Stream */}
            <div className="bg-[#0F1428]/50 border border-[#FFB800]/15 rounded-lg p-3">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Radio className="w-4 h-4 text-[#FFB800]" />
                  <div>
                    <p className="text-xs font-semibold text-white">Multi-Platform Streaming</p>
                    <p className="text-[10px] text-white/40">Allow this guest to output to other platforms</p>
                  </div>
                </div>
                <button
                  onClick={function() { handlePermissionToggle('canMultistream'); }}
                  className={'w-5 h-5 rounded flex items-center justify-center transition-all ' + (permissions.canMultistream ? 'border border-green-500' : 'bg-white/5 border border-white/10')}
                  style={permissions.canMultistream ? { background: 'rgba(0,255,136,0.15)' } : undefined}
                >
                  {permissions.canMultistream && <CheckCircle2 className="w-4 h-4 text-[#00FF88]" />}
                </button>
              </div>
              {permissions.canMultistream && (
                <p className="text-[11px] text-[#00FF88]/70 ml-6">✓ Guest can send to YouTube, Twitch, etc.</p>
              )}
            </div>

            {/* Allow Direct Streaming */}
            <div className="bg-[#0F1428]/50 border border-[#FFB800]/15 rounded-lg p-3">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Share2 className="w-4 h-4 text-[#FFB800]" />
                  <div>
                    <p className="text-xs font-semibold text-white">Direct Stream Link</p>
                    <p className="text-[10px] text-white/40">Guest can get their own RTMP ingest URL</p>
                  </div>
                </div>
                <button
                  onClick={function() { handlePermissionToggle('canStream'); }}
                  className={'w-5 h-5 rounded flex items-center justify-center transition-all ' + (permissions.canStream ? 'border border-green-500' : 'bg-white/5 border border-white/10')}
                  style={permissions.canStream ? { background: 'rgba(0,255,136,0.15)' } : undefined}
                >
                  {permissions.canStream && <CheckCircle2 className="w-4 h-4 text-[#00FF88]" />}
                </button>
              </div>
            </div>

            {/* Recording Control */}
            <div className="bg-[#0F1428]/50 border border-[#FFB800]/15 rounded-lg p-3">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Eye className="w-4 h-4 text-[#FFB800]" />
                  <div>
                    <p className="text-xs font-semibold text-white">Recording Allowed</p>
                    <p className="text-[10px] text-white/40">Can this stream be recorded to VOD?</p>
                  </div>
                </div>
                <button
                  onClick={function() { handlePermissionToggle('recordingAllowed'); }}
                  className={'w-5 h-5 rounded flex items-center justify-center transition-all ' + (permissions.recordingAllowed ? 'bg-[#FFB800]/15 border border-[#FFB800]/40' : 'bg-red-600/30 border border-red-500')}
                >
                  {permissions.recordingAllowed ? (
                    <CheckCircle2 className="w-4 h-4 text-[#FFB800]" />
                  ) : (
                    <XCircle className="w-4 h-4 text-[#FF2040]" />
                  )}
                </button>
              </div>
            </div>

            {/* Visibility Control */}
            <div className="bg-[#0F1428]/50 border border-[#FFB800]/15 rounded-lg p-3">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  {permissions.visibleToViewers ? <Eye className="w-4 h-4 text-[#00F5FF]" /> : <EyeOff className="w-4 h-4 text-[#FF2040]" />}
                  <div>
                    <p className="text-xs font-semibold text-white">Visible to Viewers</p>
                    <p className="text-[10px] text-white/40">Show this guest in the public stream?</p>
                  </div>
                </div>
                <button
                  onClick={function() { handlePermissionToggle('visibleToViewers'); }}
                  className={'w-5 h-5 rounded flex items-center justify-center transition-all ' + (permissions.visibleToViewers ? 'bg-[#00FF88]/20 border border-[#00FF88]' : 'bg-gray-600/30 border border-gray-500')}
                >
                  {permissions.visibleToViewers && <CheckCircle2 className="w-4 h-4 text-[#00FF88]" />}
                </button>
              </div>
            </div>

            {/* Warning */}
            <div className="rounded p-2 flex gap-2" style={{ background: 'rgba(255,140,0,0.1)', border: '1px solid rgba(255,140,0,0.25)' }}>
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" style={{ color: '#FF8C00' }} />
              <p className="text-[10px]" style={{ color: '#CC7755' }}>These permissions are specific to this guest. You can update them anytime during the stream.</p>
            </div>
          </div>

          <div className="flex gap-2 pt-3">
            <button
              onClick={function() { setOpen(false); }}
              style={{ flex: 1, background: '#FFB800', color: '#000', fontWeight: 700, border: 'none', borderRadius: 8, padding: '10px 0', cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 14 }}
            >
              Done
            </button>
          </div>
          </div>
        </div>
      )}

    </>
  );
}
