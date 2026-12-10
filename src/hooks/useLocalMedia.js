import { useState, useEffect, useRef, useCallback } from 'react';
import { RESOLUTION_PRESETS } from './useCameraDevices';

/**
 * Acquires local mic + camera via browser getUserMedia.
 * Supports device selection, resolution presets, camera switching, and screen share.
 *
 * @param {object} opts
 * @param {boolean}  opts.audio           - request microphone (default true)
 * @param {boolean}  opts.video           - request camera (default true)
 * @param {string}   opts.videoDeviceId   - specific camera deviceId (optional)
 * @param {string}   opts.audioDeviceId   - specific mic deviceId (optional)
 * @param {string}   opts.resolution      - '360p'|'480p'|'720p'|'1080p' (default '720p')
 */
export function useLocalMedia({
  audio = true,
  video = true,
  videoDeviceId = null,
  audioDeviceId = null,
  resolution = '720p',
} = {}) {
  var [localStream, setLocalStream]   = useState(null);
  var [screenStream, setScreenStream] = useState(null);
  var [audioEnabled, setAudioEnabled] = useState(audio);
  var [videoEnabled, setVideoEnabled] = useState(video);
  var [isSharingScreen, setIsSharingScreen] = useState(false);
  var [activeVideoId, setActiveVideoId] = useState(videoDeviceId);
  var [activeAudioId, setActiveAudioId] = useState(audioDeviceId);
  var [error, setError] = useState(null);
  var streamRef = useRef(null);

  // Acquire (or re-acquire) camera/mic stream
  var acquire = useCallback(async (opts = {}) => {
    var vId  = opts.videoDeviceId || activeVideoId;
    var aId  = opts.audioDeviceId || activeAudioId;
    var res  = opts.resolution    || resolution;

    var videoConstraint = video === false ? false : {
      ...(RESOLUTION_PRESETS[res] || RESOLUTION_PRESETS['720p']),
      ...(vId ? { deviceId: { ideal: vId } } : {}),
    };
    var audioConstraint = audio === false ? false : {
      echoCancellation: true,
      noiseSuppression: true,
      sampleRate: 48000,
      ...(aId ? { deviceId: { ideal: aId } } : {}),
    };

    // Stop existing tracks before acquiring new ones
    streamRef.current?.getTracks().forEach(t => t.stop());

    try {
      var stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraint,
        audio: audioConstraint,
      });
      streamRef.current = stream;
      // Restore mute state
      stream.getAudioTracks().forEach(t => { t.enabled = audioEnabled; });
      stream.getVideoTracks().forEach(t => { t.enabled = videoEnabled; });
      setLocalStream(stream);
      setError(null);
      return stream;
    } catch (err) {
      var msg = err.name === 'NotFoundError'
        ? 'Camera or microphone not found'
        : err.name === 'NotAllowedError'
          ? 'Camera/mic access denied — check browser permissions'
          : err.message || 'Media access failed';
      setError(msg);
      return null;
    }
  }, [audio, video, activeVideoId, activeAudioId, resolution, audioEnabled, videoEnabled]);

  // Initial acquisition on mount.
  // Watch-only (both audio and video off) must never prompt for a device.
  useEffect(() => {
    if (audio === false && video === false) return;
    var cancelled = false;
    acquire().then(stream => {
      if (cancelled) stream?.getTracks().forEach(t => t.stop());
    });
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach(t => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Toggle audio mute without re-acquiring
  var toggleAudio = useCallback(() => {
    var stream = streamRef.current;
    if (!stream) return;
    var next = !audioEnabled;
    stream.getAudioTracks().forEach(t => { t.enabled = next; });
    setAudioEnabled(next);
  }, [audioEnabled]);

  // Toggle video mute without re-acquiring
  var toggleVideo = useCallback(() => {
    var stream = streamRef.current;
    if (!stream) return;
    var next = !videoEnabled;
    stream.getVideoTracks().forEach(t => { t.enabled = next; });
    setVideoEnabled(next);
  }, [videoEnabled]);

  // Switch to a different camera device (hot-swap — replaces track in-place)
  var replaceVideoDevice = useCallback(async (deviceId) => {
    setActiveVideoId(deviceId);
    var resPreset = RESOLUTION_PRESETS[resolution] || RESOLUTION_PRESETS['720p'];
    try {
      var newStream = await navigator.mediaDevices.getUserMedia({
        video: { ...resPreset, deviceId: { ideal: deviceId } },
        audio: false,
      });
      var [newTrack] = newStream.getVideoTracks();
      if (!newTrack) return;
      newTrack.enabled = videoEnabled;

      // Replace the video track in the existing stream
      var old = streamRef.current?.getVideoTracks()[0];
      if (old) {
        streamRef.current.removeTrack(old);
        old.stop();
      }
      streamRef.current?.addTrack(newTrack);
      setLocalStream(new MediaStream(streamRef.current?.getTracks() || [newTrack]));
    } catch (err) {
      setError(err.message || 'Camera switch failed');
    }
  }, [resolution, videoEnabled]);

  // Switch to a different mic (hot-swap)
  var replaceAudioDevice = useCallback(async (deviceId) => {
    setActiveAudioId(deviceId);
    try {
      var newStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, deviceId: { ideal: deviceId } },
        video: false,
      });
      var [newTrack] = newStream.getAudioTracks();
      if (!newTrack) return;
      newTrack.enabled = audioEnabled;

      var old = streamRef.current?.getAudioTracks()[0];
      if (old) {
        streamRef.current.removeTrack(old);
        old.stop();
      }
      streamRef.current?.addTrack(newTrack);
      setLocalStream(new MediaStream(streamRef.current?.getTracks() || [newTrack]));
    } catch (err) {
      setError(err.message || 'Mic switch failed');
    }
  }, [audioEnabled]);

  // Flip between front/back cameras (mobile convenience)
  var switchCamera = useCallback(async (cameras = []) => {
    if (cameras.length < 2) return;
    var currentIdx = cameras.findIndex(c => c.deviceId === activeVideoId);
    var next = cameras[(currentIdx + 1) % cameras.length];
    if (next) await replaceVideoDevice(next.deviceId);
  }, [activeVideoId, replaceVideoDevice]);

  // Start screen share (replaces video track; captures system audio when browser supports it)
  var startScreenShare = useCallback(async () => {
    try {
      var stream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: 'always', displaySurface: 'monitor' },
        audio: true, // system audio — browser grants only when supported and user allows
      });
      setScreenStream(stream);
      setIsSharingScreen(true);

      var [screenTrack] = stream.getVideoTracks();
      // When the user stops sharing via browser UI
      screenTrack.onended = () => stopScreenShare();

      // Replace camera video track with screen track
      var old = streamRef.current?.getVideoTracks()[0];
      if (old) {
        streamRef.current.removeTrack(old);
        old.stop();
      }
      streamRef.current?.addTrack(screenTrack);

      // Mix in screen share audio track if available (e.g. Chrome tab audio)
      var [screenAudioTrack] = stream.getAudioTracks();
      if (screenAudioTrack) {
        // Keep the mic track too; add the screen audio alongside it
        streamRef.current?.addTrack(screenAudioTrack);
      }

      setLocalStream(new MediaStream(streamRef.current?.getTracks() || [screenTrack]));
    } catch {}
  }, []);

  var stopScreenShare = useCallback(async () => {
    screenStream?.getTracks().forEach(t => t.stop());
    setScreenStream(null);
    setIsSharingScreen(false);
    // Restore camera
    await acquire({ videoDeviceId: activeVideoId });
  }, [screenStream, acquire, activeVideoId]);

  // Apply audio constraints to the live track without re-acquiring the mic.
  // Useful for toggling noiseSuppression / echoCancellation / autoGainControl.
  var applyAudioConstraints = useCallback(async (constraints) => {
    var track = streamRef.current?.getAudioTracks()[0];
    if (track) {
      try { await track.applyConstraints(constraints); } catch {}
    }
  }, []);

  // Capture a still frame from the live video stream as a data URL.
  // Returns null if no video track is active.
  var captureFrame = useCallback((quality = 0.9) => {
    var track = streamRef.current?.getVideoTracks()[0];
    if (!track || !track.enabled) return null;
    var { width = 1280, height = 720 } = track.getSettings();
    try {
      var canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      var ctx = canvas.getContext('2d');
      // ImageCapture API — Chrome/Edge only; fall back to a VideoFrame via MediaStreamTrackProcessor unavailable here
      if (typeof ImageCapture !== 'undefined') {
        var ic = new ImageCapture(track);
        return ic.grabFrame().then(bitmap => {
          ctx.drawImage(bitmap, 0, 0, width, height);
          return canvas.toDataURL('image/jpeg', quality);
        }).catch(() => null);
      }
      return null;
    } catch {
      return null;
    }
  }, []);

  return {
    localStream,
    audioEnabled,
    videoEnabled,
    isSharingScreen,
    activeVideoId,
    activeAudioId,
    error,
    toggleAudio,
    toggleVideo,
    replaceVideoDevice,
    replaceAudioDevice,
    applyAudioConstraints,
    switchCamera,
    startScreenShare,
    stopScreenShare,
    captureFrame,
    reacquire: acquire,
  };
}