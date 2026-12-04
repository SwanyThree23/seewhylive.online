import { useState, useEffect, useRef } from 'react';

// Hold the "speaking" state for this many ms after the last peak
// to prevent rapid flickering at borderline volume levels
var HOLD_MS = 400;
var CLIP_THRESHOLD = 0.92; // RMS above this → clipping

export function useAutoSpeakGate({ stream, enabled = false, threshold = 0.015 } = {}) {
  var [isSpeaking, setIsSpeaking] = useState(false);
  var [isClipping, setIsClipping] = useState(false);
  var [micLevel, setMicLevel] = useState(0);
  var rafRef = useRef(null);
  var holdTimerRef = useRef(null);
  var clipTimerRef = useRef(null);
  var speakingRef = useRef(false);

  useEffect(() => {
    if (!enabled || !stream) {
      setIsSpeaking(false);
      setMicLevel(0);
      return;
    }
    var ctx;
    try {
      ctx = new AudioContext();
    } catch { return; }
    var source = ctx.createMediaStreamSource(stream);
    var analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    var data = new Uint8Array(analyser.frequencyBinCount);

    var tick = () => {
      analyser.getByteTimeDomainData(data);
      var sum = 0;
      for (let i = 0; i < data.length; i++) {
        var v = (data[i] - 128) / 128;
        sum += v * v;
      }
      var rms = Math.sqrt(sum / data.length);
      setMicLevel(rms);

      // Clipping detection — brief 1.5s indicator
      if (rms >= CLIP_THRESHOLD) {
        clearTimeout(clipTimerRef.current);
        setIsClipping(true);
        clipTimerRef.current = setTimeout(() => setIsClipping(false), 1500);
      }

      if (rms > threshold) {
        // Clear any pending hold-off timer; stay speaking
        clearTimeout(holdTimerRef.current);
        if (!speakingRef.current) {
          speakingRef.current = true;
          setIsSpeaking(true);
        }
      } else if (speakingRef.current) {
        // Below threshold — schedule hold-off before flipping to false
        clearTimeout(holdTimerRef.current);
        holdTimerRef.current = setTimeout(() => {
          speakingRef.current = false;
          setIsSpeaking(false);
        }, HOLD_MS);
      }

      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafRef.current);
      clearTimeout(holdTimerRef.current);
      clearTimeout(clipTimerRef.current);
      speakingRef.current = false;
      ctx.close().catch(() => {});
    };
  }, [stream, enabled, threshold]);

  return { isSpeaking, isClipping, micLevel };
}
