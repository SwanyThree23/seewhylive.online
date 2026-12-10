import React, { useState, useEffect } from 'react';
import { Copy, Check, ExternalLink, Share2, Waves } from 'lucide-react';
import { toast } from 'sonner';
import { whepUrl } from '@/lib/ingestApi';
var PLATFORMS = [{
  name: 'Instagram',
  color: 'from-[#FF1564] to-[#FF8C00]',
  emoji: '📸',
  action: function (url, title) {
    return `https://www.instagram.com/`;
  },
  note: 'Copy link → paste in your Story or Bio'
}, {
  name: 'Facebook',
  color: 'from-[#5B7FA6] to-blue-700',
  emoji: '👥',
  action: function (url, title) {
    return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}&quote=${encodeURIComponent(title)}`;
  },
  note: 'Opens Facebook share dialog'
}, {
  name: 'TikTok',
  color: 'from-black to-gray-800',
  emoji: '🎵',
  action: function (url) {
    return `https://www.tiktok.com/`;
  },
  note: 'Copy link → paste in TikTok bio or DM'
}, {
  name: 'Snapchat',
  color: 'from-[#FFB800] to-[#FFB800]',
  emoji: '👻',
  action: function (url, title) {
    return `https://www.snapchat.com/scan?attachmentUrl=${encodeURIComponent(url)}`;
  },
  note: 'Share via Snapchat link'
}, {
  name: 'Twitter/X',
  color: 'from-[#03030A] to-[#0D1022]',
  emoji: '🐦',
  action: function (url, title) {
    return `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent('🔴 I\'m LIVE on SeeWhy! Join me: ' + title)}`;
  },
  note: 'Tweet your live link'
}, {
  name: 'WhatsApp',
  color: 'from-[#4A9B5E] to-[#00FF88]',
  emoji: '💬',
  action: function (url, title) {
    return `https://wa.me/?text=${encodeURIComponent('🔴 Join me LIVE on SeeWhy! ' + title + ' → ' + url)}`;
  },
  note: 'Share via WhatsApp'
}, {
  name: 'YouTube',
  color: 'from-red-600 to-red-700',
  emoji: '▶️',
  action: function (url) {
    return `https://www.youtube.com/`;
  },
  note: 'Share as a community post'
}, {
  name: 'Telegram',
  color: 'from-[#0D1022] to-[#0B0B18]',
  emoji: '✈️',
  action: function (url, title) {
    return `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent('🔴 LIVE on SeeWhy: ' + title)}`;
  },
  note: 'Share via Telegram'
}];
export default function ShareModal({
  isOpen,
  onClose,
  url,
  title,
  roomId
}) {
  var [copied, setCopied] = useState(false);
  var [copiedWhep, setCopiedWhep] = useState(false);
  var [copyCount, setCopyCount] = useState(0);
  var shareUrl = url || window.location.href;
  var shareTitle = title || 'Join me LIVE on SeeWhy!';
  var canNativeShare = typeof navigator !== 'undefined' && !!navigator.share;
  useEffect(function () {
    if (!isOpen) return;
    var handler = function (e) {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return function () {
      return document.removeEventListener('keydown', handler);
    };
  }, [isOpen, onClose]);
  var handleCopy = function () {
    navigator.clipboard.writeText(shareUrl).then(function () {
      setCopied(true);
      setCopyCount(function (c) {
        return c + 1;
      });
      toast.success(copyCount > 0 ? 'Copied again!' : 'Link copied!');
      setTimeout(function () {
        return setCopied(false);
      }, 2000);
    }).catch(function () {
      return toast.error('Copy failed.');
    });
  };
  var handleCopyWhep = function () {
    navigator.clipboard.writeText(whepUrl(roomId)).then(function () {
      setCopiedWhep(true);
      toast.success('WHEP watch link copied');
      setTimeout(function () {
        return setCopiedWhep(false);
      }, 2000);
    }).catch(function () {
      return toast.error('Copy failed.');
    });
  };
  var handleNativeShare = function () {
    navigator.share({
      url: shareUrl,
      title: shareTitle
    }).catch(function () {});
  };
  var handleShare = function (platform) {
    var shareLink = platform.action(shareUrl, shareTitle);
    if (platform.name === 'Instagram' || platform.name === 'TikTok' || platform.name === 'YouTube') {
      navigator.clipboard.writeText(shareUrl).then(function () {
        return toast.success(`Link copied — paste it in ${platform.name}!`);
      }).catch(function () {
        return toast.error('Copy failed.');
      });
    } else {
      window.open(shareLink, '_blank', 'width=600,height=400,noopener,noreferrer');
    }
  };
  if (!isOpen) return null;
  return <div style={{
    position: 'fixed',
    inset: 0,
    zIndex: 50,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'rgba(0,0,0,0.7)',
    padding: 16
  }} onClick={function (e) {
    return e.target === e.currentTarget && onClose();
  }}>
      <div style={{
      background: '#03030A',
      border: '1px solid rgba(255,184,0,0.2)',
      borderRadius: 16,
      padding: 24,
      width: '100%',
      maxWidth: 448,
      color: '#fff'
    }} onClick={function (e) {
      return e.stopPropagation();
    }}>
        <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        marginBottom: 16
      }}>
          <span style={{
          color: '#FFB800',
          fontWeight: 700,
          fontSize: 18
        }}>🔴 Share Your Live</span>
        </div>

        <div className="space-y-4">
          <p className="text-xs text-white/50">
            Share your live stream to outside platforms. Viewers don't need the app — they can watch from the link and discover SeeWhy!
          </p>

          {/* Native share (mobile) */}
          {canNativeShare && <button onClick={handleNativeShare} style={{
          width: '100%',
          padding: '10px',
          borderRadius: 8,
          border: 'none',
          background: '#FF1564',
          color: '#FFB800',
          fontWeight: 700,
          fontSize: 13,
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          fontFamily: 'Barlow Condensed, sans-serif'
        }}>
              <Share2 size={15} /> Share via Phone
            </button>}

          {/* Copy link */}
          <div className="flex gap-2">
            <input value={shareUrl} readOnly style={{
            width: '100%',
            padding: '10px 14px',
            background: 'rgba(3,3,10,0.85)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: 8,
            color: 'rgba(255,255,255,0.7)',
            fontSize: 13,
            outline: 'none',
            boxSizing: 'border-box',
            fontFamily: 'Barlow Condensed, sans-serif'
          }} />
            <button onClick={handleCopy} style={{
            flexShrink: 0,
            padding: '8px 12px',
            borderRadius: 8,
            border: 'none',
            background: copied ? '#4A9B5E' : '#FFB800',
            color: copied ? '#fff' : '#000',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center'
          }}>
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>

          {/* Low-latency playback endpoint — the same link the RTMP tab shows */}
          {roomId && <div>
            <div className="flex items-center gap-1.5 mb-1">
              <Waves className="w-3 h-3" style={{ color: '#00F5FF' }} />
              <span className="text-[10px] font-bold uppercase tracking-wider text-white/50">Low-latency watch (WHEP)</span>
            </div>
            <div className="flex gap-2">
              <input value={whepUrl(roomId)} readOnly style={{
              width: '100%',
              padding: '10px 14px',
              background: 'rgba(3,3,10,0.85)',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: 8,
              color: 'rgba(255,255,255,0.7)',
              fontSize: 12,
              outline: 'none',
              boxSizing: 'border-box',
              fontFamily: 'DM Mono, monospace'
            }} />
              <button onClick={handleCopyWhep} style={{
              flexShrink: 0,
              padding: '8px 12px',
              borderRadius: 8,
              border: 'none',
              background: copiedWhep ? '#4A9B5E' : '#FFB800',
              color: copiedWhep ? '#fff' : '#000',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center'
            }}>
                {copiedWhep ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[10px] text-white/30 mt-1">
              Players POST an SDP offer here for sub-second latency. Open rooms need no key; private, paid and subscriber-only rooms need an audience token.
            </p>
          </div>}

          {/* Platforms */}
          <div className="grid grid-cols-2 gap-2">
            {PLATFORMS.map(function (platform) {
            return <button key={platform.name} onClick={function () {
              return handleShare(platform);
            }} className={`flex items-center gap-2 p-2.5 rounded-lg bg-gradient-to-r ${platform.color} hover:opacity-90 transition-all text-left`}>
                <span className="text-lg">{platform.emoji}</span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white">{platform.name}</p>
                  <p className="text-[11px] text-white/70 truncate">{platform.note}</p>
                </div>
                <ExternalLink className="w-3 h-3 text-white/50 ml-auto shrink-0" />
              </button>;
          })}
          </div>

          <div className="border-t border-white/5 pt-3">
            <p className="text-[10px] text-white/30 text-center">
              🌐 Anyone with the link can watch — even without a SeeWhy account
            </p>
          </div>
        </div>
      </div>
    </div>;
}