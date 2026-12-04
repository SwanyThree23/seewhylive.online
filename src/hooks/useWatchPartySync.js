import { useEffect, useRef } from 'react';

/**
 * Server-authoritative watch-party sync engine.
 *
 * - DRIFT_THRESHOLD 0.3s: if viewer is off by more than 300ms they get snapped.
 * - HEARTBEAT_INTERVAL 5s: viewers independently re-check sync even if no new
 *   syncData event arrives (catches stale subscriptions / missed updates).
 * - Play/pause are only applied when the desired state changes, preventing
 *   feedback loops where re-asserting the same state fights the player.
 */

var DRIFT_THRESHOLD    = 0.3;  // seconds (300ms)
var HEARTBEAT_INTERVAL = 5000; // ms

export function useWatchPartySync({
  isHost,
  syncData,
  onSeek,
  onPlay,
  onPause,
  getCurrentTime,
}) {
  var syncDataRef = useRef(syncData);
  syncDataRef.current = syncData;
  var lastStateRef = useRef(null); // 'playing' | 'paused' | null

  // Apply sync correction whenever syncData changes
  useEffect(() => {
    if (isHost || !syncData || typeof getCurrentTime !== 'function') return;

    var desiredState = syncData.playback_state === 'playing' ? 'playing' : 'paused';
    var lagMs      = Date.now() - (syncData.updated_at_ms || Date.now());
    var serverTime = (syncData.current_time || 0) + lagMs / 1000;
    var current    = getCurrentTime();

    if (Math.abs(current - serverTime) > DRIFT_THRESHOLD) {
      onSeek?.(serverTime);
    }

    // Only flip play state when it actually changes — avoids loops
    if (lastStateRef.current !== desiredState) {
      if (desiredState === 'playing') onPlay?.();
      else onPause?.();
      lastStateRef.current = desiredState;
    }
  }, [syncData, isHost]); // eslint-disable-line react-hooks/exhaustive-deps

  // 5-second heartbeat: viewer re-checks drift independent of push events
  useEffect(() => {
    if (isHost || typeof getCurrentTime !== 'function') return;

    var iv = setInterval(() => {
      var sd = syncDataRef.current;
      if (!sd) return;
      var lagMs      = Date.now() - (sd.updated_at_ms || Date.now());
      var serverTime = (sd.current_time || 0) + lagMs / 1000;
      var current    = getCurrentTime();
      if (Math.abs(current - serverTime) > DRIFT_THRESHOLD) {
        onSeek?.(serverTime);
      }
    }, HEARTBEAT_INTERVAL);

    return () => clearInterval(iv);
  }, [isHost, getCurrentTime]); // eslint-disable-line react-hooks/exhaustive-deps
}