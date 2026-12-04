import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Share2, StopCircle, Monitor } from 'lucide-react';
export default function ScreenSharePanel({
  isSharing,
  onStartShare,
  onStopShare
}) {
  var [showOptions, setShowOptions] = useState(false);
  var [shareType, setShareType] = useState(null);
  var [elapsed, setElapsed] = useState(0);
  var timerRef = useRef(null);
  useEffect(function () {
    if (isSharing) {
      setElapsed(0);
      timerRef.current = setInterval(function () {
        return setElapsed(function (s) {
          return s + 1;
        });
      }, 1000);
    } else {
      clearInterval(timerRef.current);
      setElapsed(0);
    }
    return function () {
      return clearInterval(timerRef.current);
    };
  }, [isSharing]);
  var fmtElapsed = function (s) {
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  var handleStartScreenShare = async function () {
    try {
      var stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          cursor: 'always'
        },
        audio: false
      });
      var vt = stream.getVideoTracks()[0];
      if (vt) vt.onended = handleStopShare;
      setShareType('screen');
      onStartShare(stream);
      setShowOptions(false);
    } catch {}
  };
  var handleStartWindowShare = async function () {
    try {
      var stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          cursor: 'always',
          displaySurface: 'window'
        },
        audio: false
      });
      var vt = stream.getVideoTracks()[0];
      if (vt) vt.onended = handleStopShare;
      setShareType('window');
      onStartShare(stream);
      setShowOptions(false);
    } catch {}
  };
  var handleStartTabShare = async function () {
    try {
      var stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          cursor: 'always',
          displaySurface: 'browser'
        },
        audio: true
      });
      var vt = stream.getVideoTracks()[0];
      if (vt) vt.onended = handleStopShare;
      setShareType('tab');
      onStartShare(stream);
      setShowOptions(false);
    } catch {}
  };
  var handleStopShare = function () {
    onStopShare();
    setShareType(null);
  };
  return <div className="bg-[rgba(3,3,10,0.9)] border border-[rgba(255,184,0,0.15)] rounded-xl overflow-hidden">
      {/* Header */}
      <button onClick={function () {
      return setShowOptions(!showOptions);
    }} className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-white/5 transition-all">
        <div className="flex items-center gap-2">
          <Share2 className="w-4 h-4 text-[#FFB800]" />
          <span className="text-xs font-semibold text-white">Screen Share</span>
          {isSharing && <span className="text-[11px] px-1.5 py-0.5 rounded-full animate-pulse" style={{
          background: 'rgba(255,32,64,0.4)',
          color: '#FFB800'
        }}>
              {shareType ? shareType.toUpperCase() : 'ACTIVE'} {fmtElapsed(elapsed)}
            </span>}
        </div>
        <span className="text-white/30 text-[10px]">{showOptions ? '▲' : '▼'}</span>
      </button>

      <AnimatePresence>
        {showOptions && <motion.div initial={{
        height: 0,
        opacity: 0
      }} animate={{
        height: 'auto',
        opacity: 1
      }} exit={{
        height: 0,
        opacity: 0
      }} className="overflow-hidden border-t border-white/5">
            <div className="px-3 py-3 space-y-2">
              {isSharing ? <button onClick={handleStopShare} style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            padding: '10px 14px',
            borderRadius: 8,
            border: '1px solid rgba(255,32,64,0.5)',
            background: 'rgba(127,29,29,0.5)',
            color: '#FF4444',
            cursor: 'pointer',
            fontSize: 13
          }}>
                  <StopCircle className="w-4 h-4" />
                  Stop Sharing
                </button> : <>
                  <button onClick={handleStartScreenShare} style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 14px',
              borderRadius: 8,
              border: '1px solid rgba(255,184,0,0.4)',
              background: 'rgba(255,21,100,0.4)',
              color: '#FFB800',
              cursor: 'pointer',
              fontSize: 13
            }}>
                    <Monitor className="w-4 h-4" />
                    Share Screen
                  </button>
                  <button onClick={handleStartWindowShare} style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 14px',
              borderRadius: 8,
              border: '1px solid rgba(255,184,0,0.25)',
              background: 'rgba(255,21,100,0.25)',
              color: '#FFB800',
              cursor: 'pointer',
              fontSize: 13
            }}>
                    <Monitor className="w-4 h-4" />
                    Share Window
                  </button>
                  <button onClick={handleStartTabShare} style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 14px',
              borderRadius: 8,
              border: '1px solid rgba(0,255,136,0.25)',
              background: 'rgba(0,255,136,0.08)',
              color: '#00FF88',
              cursor: 'pointer',
              fontSize: 13
            }}>
                    <Monitor className="w-4 h-4" />
                    Share Tab + Audio
                  </button>
                  <p className="text-[11px] text-white/40 px-2 py-1">
                    Share your screen, window, or browser tab with audio
                  </p>
                </>}
            </div>
          </motion.div>}
      </AnimatePresence>
    </div>;
}