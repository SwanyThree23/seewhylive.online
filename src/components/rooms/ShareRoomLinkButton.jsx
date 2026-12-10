import React, { useState } from 'react';
import { Share2, Check } from 'lucide-react';
import { toast } from 'sonner';

/**
 * One-tap room link share. Uses the native share sheet inside an iOS/Android
 * WebView and falls back to copying the link on desktop.
 */
export default function ShareRoomLinkButton({ roomId, roomTitle, compact = false }) {
  var [copied, setCopied] = useState(false);

  function link() {
    // Shared links land on the pre-join lobby so guests grant camera/mic
    // and choose audience or panel before entering the room.
    return window.location.origin + '/RoomLobby?id=' + roomId;
  }

  async function share() {
    var url = link();
    try {
      if (navigator.share) {
        await navigator.share({
          title: roomTitle || 'Join my room on SeeWhy LIVE',
          text: 'Join me live on SeeWhy LIVE',
          url: url,
        });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(function() { setCopied(false); }, 1800);
      toast.success('Room link copied');
    } catch (_) {
      // user dismissed the share sheet — nothing to report
    }
  }

  return (
    <button onClick={share} aria-label="Share room link"
      className="flex items-center justify-center gap-1.5 rounded-xl transition-all active:scale-95"
      style={{
        minHeight: 44, padding: compact ? '0 10px' : '0 14px',
        background: 'rgba(255,184,0,0.1)', border: '1px solid rgba(255,184,0,0.35)',
        color: '#FFB800', cursor: 'pointer',
        fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, fontWeight: 900, letterSpacing: '0.06em',
      }}>
      {copied ? <Check style={{ width: 13, height: 13 }} /> : <Share2 style={{ width: 13, height: 13 }} />}
      {compact ? '' : (copied ? 'COPIED' : 'SHARE ROOM')}
    </button>
  );
}