import { useEffect, useRef, useState, useCallback } from 'react';

var DG_URL = 'wss://api.deepgram.com/v1/listen';

function getKey() {
  try { return localStorage.getItem('swl_apikey_deepgram') || ''; } catch { return ''; }
}

// useDeepgramTranscription — real-time speech-to-text via Deepgram Nova-2
// stream: MediaStream from useLocalMedia (needs audio track)
// enabled: boolean toggle
// language: BCP-47 language code (default 'en-US')
// Returns: { transcript, interimTranscript, isConnected, hasKey, clearTranscript }
export function useDeepgramTranscription({ stream, enabled = true, language = 'en-US' } = {}) {
  var [transcript, setTranscript] = useState('');
  var [interimTranscript, setInterimTranscript] = useState('');
  var [isConnected, setIsConnected] = useState(false);
  var wsRef = useRef(null);
  var recorderRef = useRef(null);
  var hasKey = !!getKey();

  var clearTranscript = useCallback(() => {
    setTranscript('');
    setInterimTranscript('');
  }, []);

  useEffect(() => {
    var key = getKey();
    if (!key || !stream || !enabled) return;

    var audioTracks = stream.getAudioTracks();
    if (!audioTracks.length) return;

    // Build audio-only stream for recording
    var audioStream = new MediaStream(audioTracks);

    // Detect supported MIME type — opus/webm is most compatible
    var mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/ogg;codecs=opus';

    var encoding = mimeType.includes('ogg') ? 'opus&container=ogg' : 'opus&container=webm';

    var wsUrl = `${DG_URL}?token=${key}&model=nova-2&language=${language}&encoding=${encoding}&channels=1&interim_results=true&smart_format=true&punctuate=true`;

    var ws;
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      return;
    }
    wsRef.current = ws;

    ws.onopen = () => {
      setIsConnected(true);
      try {
        var recorder = new MediaRecorder(audioStream, { mimeType, audioBitsPerSecond: 64000 });
        recorderRef.current = recorder;
        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0 && ws.readyState === WebSocket.OPEN) {
            ws.send(e.data);
          }
        };
        recorder.start(250); // 250ms chunks
      } catch {}
    };

    ws.onmessage = (e) => {
      try {
        var data = JSON.parse(e.data);
        if (data.type !== 'Results') return;
        var alt = data.channel?.alternatives?.[0];
        if (!alt) return;
        var text = alt.transcript || '';
        if (!text) return;
        if (data.is_final) {
          setTranscript(prev => (prev ? prev + ' ' + text : text).trimStart());
          setInterimTranscript('');
        } else {
          setInterimTranscript(text);
        }
      } catch {}
    };

    ws.onerror = () => setIsConnected(false);
    ws.onclose = () => {
      setIsConnected(false);
      setInterimTranscript('');
    };

    return () => {
      try { recorderRef.current?.stop(); } catch {}
      recorderRef.current = null;
      try { ws.close(); } catch {}
      wsRef.current = null;
      setIsConnected(false);
      setInterimTranscript('');
    };
  }, [stream, enabled, language]);

  return { transcript, interimTranscript, isConnected, hasKey, clearTranscript };
}
