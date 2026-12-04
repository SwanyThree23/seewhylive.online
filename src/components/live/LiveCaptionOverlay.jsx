import React, { useState, useEffect, useRef } from 'react';
import { useDeepgramTranscription } from '../../hooks/useDeepgramTranscription';
import { pushCaptionLine, clearCaptionBuffer } from '../../hooks/useCaptionBuffer';
import { Type, X } from 'lucide-react';

// LiveCaptionOverlay — floating real-time caption bar for host streams
// stream: MediaStream from useLocalMedia
// enabled: user toggle
// position: 'bottom' (default) | 'top'
// speakerName: label for captions pushed into the AI buffer (default: 'Host')
export default function LiveCaptionOverlay({
  stream,
  position = 'bottom',
  speakerName = 'Host'
}) {
  var [captionsOn, setCaptionsOn] = useState(function () {
    try {
      return localStorage.getItem('captions_on') === 'true';
    } catch {
      return false;
    }
  });
  var [showHistory, setShowHistory] = useState(false);
  var lastPushedLenRef = useRef(0);
  var {
    transcript,
    interimTranscript,
    isConnected,
    hasKey,
    clearTranscript
  } = useDeepgramTranscription({
    stream,
    enabled: captionsOn
  });

  // Push new transcript segments into the shared caption buffer so AuraPanel can read them.
  useEffect(function () {
    if (!captionsOn || !transcript) return;
    var newPart = transcript.slice(lastPushedLenRef.current).trim();
    if (newPart.length >= 8) {
      pushCaptionLine(speakerName, newPart);
      lastPushedLenRef.current = transcript.length;
    }
  }, [transcript, captionsOn, speakerName]);

  // Reset buffer pointer when transcript is cleared.
  useEffect(function () {
    if (!transcript) {
      lastPushedLenRef.current = 0;
    }
  }, [transcript]);
  if (!hasKey) return null;
  var posStyle = position === 'top' ? {
    top: 70,
    left: '50%',
    transform: 'translateX(-50%)'
  } : {
    bottom: 80,
    left: '50%',
    transform: 'translateX(-50%)'
  };
  return <>
      {/* Caption bar */}
      {captionsOn && (isConnected || interimTranscript || transcript) && <div style={{
      position: 'fixed',
      ...posStyle,
      zIndex: 200,
      maxWidth: 700,
      width: '90vw',
      background: 'rgba(7,5,10,0.88)',
      border: '1px solid rgba(255,184,0,0.25)',
      borderRadius: 12,
      padding: '8px 14px',
      backdropFilter: 'blur(12px)',
      pointerEvents: 'none'
    }}>
          <div style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 8
      }}>
            <div style={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          background: isConnected ? '#00FF88' : '#ef4444',
          flexShrink: 0,
          marginTop: 6
        }} />
            <div style={{
          flex: 1
        }}>
              {interimTranscript && <span style={{
            fontSize: 15,
            color: 'rgba(255,255,255,0.55)',
            fontFamily: 'Barlow Condensed, sans-serif',
            fontStyle: 'italic'
          }}>
                  {interimTranscript}
                </span>}
              {!interimTranscript && transcript && <span style={{
            fontSize: 15,
            color: '#fff',
            fontFamily: 'Barlow Condensed, sans-serif'
          }}>
                  {transcript.split(' ').slice(-30).join(' ')}
                </span>}
              {!interimTranscript && !transcript && isConnected && <span style={{
            fontSize: 13,
            color: 'rgba(255,255,255,0.3)',
            fontFamily: 'Barlow Condensed, sans-serif'
          }}>
                  Listening…
                </span>}
            </div>
          </div>
        </div>}

      {/* Toggle button */}
      <div style={{
      position: 'fixed',
      bottom: 24,
      right: captionsOn ? 70 : 24,
      zIndex: 201,
      display: 'flex',
      gap: 8
    }}>
        {captionsOn && transcript && <button onClick={function () {
        clearTranscript();
        setShowHistory(false);
      }} style={{
        width: 36,
        height: 36,
        borderRadius: 10,
        background: 'rgba(7,5,10,0.85)',
        border: '1px solid rgba(255,255,255,0.15)',
        color: 'rgba(255,255,255,0.5)',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
      }} title="Clear transcript">
            <X size={14} />
          </button>}
        <button onClick={function () {
        return setCaptionsOn(function (v) {
          var n = !v;
          try {
            localStorage.setItem('captions_on', String(n));
          } catch {}
          return n;
        });
      }} style={{
        width: 36,
        height: 36,
        borderRadius: 10,
        background: captionsOn ? 'rgba(0,255,136,0.2)' : 'rgba(7,5,10,0.85)',
        border: `1px solid ${captionsOn ? 'rgba(0,255,136,0.4)' : 'rgba(255,255,255,0.15)'}`,
        color: captionsOn ? '#00FF88' : 'rgba(255,255,255,0.5)',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
      }} title={captionsOn ? 'Disable live captions' : 'Enable live captions (Deepgram)'}>
          <Type size={15} />
        </button>
      </div>
    </>;
}