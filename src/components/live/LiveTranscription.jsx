import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import { Captions, X, ChevronUp, ChevronDown, Copy, Check } from 'lucide-react';
var LANG_OPTIONS = [{
  code: 'en-US',
  label: 'EN'
}, {
  code: 'es-ES',
  label: 'ES'
}, {
  code: 'fr-FR',
  label: 'FR'
}, {
  code: 'pt-BR',
  label: 'PT'
}];
var G = '#FFB800';
var MAX_CAPTIONS = 5;
var CAPTION_MS = 8000;
var CHUNK_INTERVAL_S = 5;

// Attempt to start Web Speech API recognition.
// Returns a stop() function on success, or null if unavailable.
function startWebSpeech({
  onInterim,
  onFinal,
  onError,
  lang: speechLang = 'en-US'
}) {
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  var alive = true;
  var rec;
  try {
    rec = new SR();
  } catch {
    return null;
  }
  rec.continuous = true;
  rec.interimResults = true;
  rec.lang = speechLang;
  rec.maxAlternatives = 1;
  rec.onresult = function (e) {
    var interim = '';
    for (var i = e.resultIndex; i < e.results.length; i++) {
      var r = e.results[i];
      if (r.isFinal) {
        var text = r[0].transcript.trim();
        if (text) onFinal(text);
      } else {
        interim += r[0].transcript;
      }
    }
    onInterim(interim);
  };
  rec.onerror = function (e) {
    // 'no-speech' is benign; everything else triggers server fallback
    if (e.error !== 'no-speech') onError(e);
  };

  // Auto-restart if it ends unexpectedly (browser stops after ~60s of silence)
  rec.onend = function () {
    if (alive) {
      try {
        rec.start();
      } catch {}
    }
  };
  try {
    rec.start();
  } catch {
    return null;
  }
  return function () {
    alive = false;
    try {
      rec.abort();
    } catch {}
  };
}

/**
 * LiveTranscription
 *
 * Props:
 *   isLive   boolean            - whether transcription should be active
 *   roomId   string
 *   stream   MediaStream|null   - pass localStream to reuse existing mic; falls back to getUserMedia
 *   speaker  string|null        - optional display name shown on each caption
 */
export default function LiveTranscription({
  isLive = false,
  roomId,
  stream: propStream = null,
  speaker = null
}) {
  var [captions, setCaptions] = useState([]);
  var [interimText, setInterimText] = useState('');
  var [isTranscribing, setIsTranscribing] = useState(false);
  var [showCaptions, setShowCaptions] = useState(function () {
    try {
      var v = localStorage.getItem('transcription_captions_on');
      return v === null ? true : v === 'true';
    } catch {
      return true;
    }
  });
  var [showHistory, setShowHistory] = useState(false);
  var [usingWebSpeech, setUsingWebSpeech] = useState(false);
  var [lang, setLang] = useState(function () {
    try {
      return localStorage.getItem('transcription_lang') || 'en-US';
    } catch {
      return 'en-US';
    }
  });
  var [wordCount, setWordCount] = useState(0);
  var [copied, setCopied] = useState(false);
  var allTextRef = useRef([]);
  var ownedStreamRef = useRef(null);
  var mediaRecorderRef = useRef(null);
  var chunksBufferRef = useRef([]);
  var intervalRef = useRef(null);
  var addCaption = useCallback(function (text) {
    if (!text) return;
    var id = Date.now() + Math.random();
    setCaptions(function (prev) {
      return [...prev, {
        id,
        text,
        ts: Date.now()
      }].slice(-MAX_CAPTIONS);
    });
    allTextRef.current.push(text);
    setWordCount(function (prev) {
      return prev + text.split(/\s+/).filter(Boolean).length;
    });
    setTimeout(function () {
      return setCaptions(function (prev) {
        return prev.filter(function (c) {
          return c.id !== id;
        });
      });
    }, CAPTION_MS);
  }, []);
  useEffect(function () {
    if (!isLive || !showCaptions) {
      setIsTranscribing(false);
      setInterimText('');
      return;
    }
    var cancelled = false;

    // --- Primary path: Web Speech API (Chrome/Edge — zero-latency) ---
    var stopWS = startWebSpeech({
      lang,
      onInterim: setInterimText,
      onFinal: function (text) {
        if (!cancelled) addCaption(text);
      },
      onError: function () {
        // Web Speech errored — fall through to server transcription
        if (!cancelled) {
          stopWS && stopWS();
          setUsingWebSpeech(false);
          launchServerTranscription();
        }
      }
    });
    if (stopWS) {
      setUsingWebSpeech(true);
      setIsTranscribing(true);
      return function () {
        cancelled = true;
        stopWS();
        setIsTranscribing(false);
        setInterimText('');
      };
    }

    // --- Fallback path: server-based transcription (Firefox / unsupported browsers) ---
    // Uses continuous 1s timeslices; no MediaRecorder stop/start — the recorder keeps running
    // and we snapshot the accumulated chunks every CHUNK_INTERVAL_S seconds.
    async function launchServerTranscription() {
      try {
        var stream = propStream;
        if (!stream) {
          var prefMic = function () {
            try {
              return localStorage.getItem('swl_pref_mic') || null;
            } catch {
              return null;
            }
          }();
          stream = await navigator.mediaDevices.getUserMedia({
            audio: prefMic ? {
              echoCancellation: true,
              noiseSuppression: true,
              deviceId: {
                ideal: prefMic
              }
            } : {
              echoCancellation: true,
              noiseSuppression: true
            }
          });
          if (cancelled) {
            stream.getTracks().forEach(function (t) {
              return t.stop();
            });
            return;
          }
          ownedStreamRef.current = stream;
        }
        var audioOnly = new MediaStream(stream.getAudioTracks());
        var mr = new MediaRecorder(audioOnly);
        mediaRecorderRef.current = mr;
        chunksBufferRef.current = [];
        mr.ondataavailable = function (e) {
          if (e.data && e.data.size > 0) chunksBufferRef.current.push(e.data);
        };

        // Start with 1s timeslices — ondataavailable fires every second, no stop/start
        mr.start(1000);
        setIsTranscribing(true);

        // Every CHUNK_INTERVAL_S, snapshot the accumulated chunks and send them
        intervalRef.current = setInterval(async function () {
          if (cancelled) return;
          var snapshot = chunksBufferRef.current.splice(0); // drain buffer
          if (!snapshot.length) return;
          var blob = new Blob(snapshot, {
            type: 'audio/webm'
          });
          try {
            var up = await base44.integrations.Core.UploadFile({
              file: blob
            });
            var res = await base44.functions.invoke('transcribeAudio', {
              audio_url: up.file_url
            });
            if (res && res.data && res.data.text && !cancelled) addCaption(res.data.text);
          } catch {}
        }, CHUNK_INTERVAL_S * 1000);
      } catch {
        if (!cancelled) setIsTranscribing(false);
      }
    }
    launchServerTranscription();
    return function () {
      cancelled = true;
      clearInterval(intervalRef.current);
      intervalRef.current = null;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      mediaRecorderRef.current = null;
      ownedStreamRef.current && ownedStreamRef.current.getTracks().forEach(function (t) {
        return t.stop();
      });
      ownedStreamRef.current = null;
      setIsTranscribing(false);
      setInterimText('');
    };
  }, [isLive, showCaptions, propStream, addCaption, lang]);
  var lastCaption = captions[captions.length - 1];
  var historyItems = captions.slice(0, -1);
  return <div className="fixed bottom-20 left-4 right-4 md:right-4 md:left-auto md:w-96 z-40 pointer-events-none">
      {/* Toggle + history button row */}
      <div className="pointer-events-auto mb-2 flex items-center gap-2 flex-wrap">
        <motion.button whileHover={{
        scale: 1.05
      }} whileTap={{
        scale: 0.95
      }} onClick={function () {
        var n = !showCaptions;
        setShowCaptions(n);
        try {
          localStorage.setItem('transcription_captions_on', String(n));
        } catch {}
      }} className="flex items-center gap-2 px-3 py-2 rounded-lg transition-all" style={{
        background: showCaptions ? `${G}18` : 'rgba(255,255,255,0.03)',
        border: `1px solid ${showCaptions ? `${G}50` : 'rgba(255,255,255,0.08)'}`,
        color: showCaptions ? G : 'rgba(255,255,255,0.4)'
      }}>
          <Captions className="w-4 h-4" />
          <span className="text-xs font-bold uppercase tracking-wider">
            {usingWebSpeech ? 'Live CC' : 'Captions'}
          </span>
          {isTranscribing && <span className="w-2 h-2 rounded-full animate-pulse" style={{
          background: usingWebSpeech ? '#22c55e' : G
        }} />}
        </motion.button>

        {/* Language selector */}
        <div className="flex items-center gap-0.5">
          {LANG_OPTIONS.map(function (l) {
          return <button key={l.code} onClick={function () {
            setLang(l.code);
            try {
              localStorage.setItem('transcription_lang', l.code);
            } catch {}
          }} className="px-1.5 py-1 rounded text-[9px] font-black transition-all" style={{
            background: lang === l.code ? `${G}25` : 'rgba(255,255,255,0.04)',
            color: lang === l.code ? G : 'rgba(255,255,255,0.3)',
            border: `1px solid ${lang === l.code ? `${G}45` : 'rgba(255,255,255,0.07)'}`
          }}>
              {l.label}
            </button>;
        })}
        </div>

        {wordCount > 0 && <span className="text-[9px] font-mono px-1.5 py-0.5 rounded" style={{
        background: 'rgba(255,255,255,0.04)',
        color: 'rgba(255,255,255,0.3)',
        border: '1px solid rgba(255,255,255,0.06)'
      }}>
            {wordCount}w
          </span>}

        {historyItems.length > 0 && showCaptions && <motion.button initial={{
        opacity: 0
      }} animate={{
        opacity: 1
      }} onClick={function () {
        return setShowHistory(function (s) {
          return !s;
        });
      }} className="pointer-events-auto flex items-center gap-1 px-2 py-1.5 rounded-md text-[10px] text-white/40 hover:text-white/70 transition-colors" style={{
        border: '1px solid rgba(255,255,255,0.07)'
      }}>
            {showHistory ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
            {historyItems.length} earlier
          </motion.button>}

        {allTextRef.current.length > 0 && <motion.button whileTap={{
        scale: 0.9
      }} onClick={function () {
        navigator.clipboard && navigator.clipboard.writeText(allTextRef.current.join(' ')).catch(function () {});
        setCopied(true);
        setTimeout(function () {
          return setCopied(false);
        }, 2000);
      }} className="flex items-center gap-1 px-2 py-1.5 rounded-md text-[10px] transition-colors" style={{
        border: '1px solid rgba(255,255,255,0.07)',
        color: copied ? '#00FF88' : 'rgba(255,255,255,0.4)'
      }}>
            {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
          </motion.button>}
      </div>

      {/* Caption stack */}
      <AnimatePresence mode="popLayout">
        {/* History items (dimmed) */}
        {showCaptions && showHistory && historyItems.map(function (c) {
        return <motion.div key={`hist-${c.id}`} initial={{
          opacity: 0,
          height: 0
        }} animate={{
          opacity: 0.45,
          height: 'auto'
        }} exit={{
          opacity: 0,
          height: 0
        }} transition={{
          duration: 0.2
        }} className="pointer-events-auto mb-1 px-3 py-2 rounded-lg text-xs text-white/60" style={{
          background: 'rgba(7,7,15,0.6)',
          border: '1px solid rgba(255,255,255,0.06)'
        }}>
            {speaker && <span className="text-[10px] font-semibold mr-1.5" style={{
            color: `${G}99`
          }}>
                {speaker}
              </span>}
            {c.text}
          </motion.div>;
      })}

        {/* Most recent final caption */}
        {showCaptions && lastCaption && <motion.div key={lastCaption.id} initial={{
        opacity: 0,
        y: 10
      }} animate={{
        opacity: 1,
        y: 0
      }} exit={{
        opacity: 0,
        y: -10
      }} transition={{
        duration: 0.25
      }} className="pointer-events-auto mb-1.5 p-3 rounded-lg backdrop-blur-md" style={{
        background: 'rgba(7,7,15,0.9)',
        border: `1px solid ${G}35`
      }}>
            <div className="flex items-start gap-2">
              <div className="flex-1 min-w-0">
                {speaker && <div className="text-[10px] font-semibold mb-0.5 uppercase tracking-wide" style={{
              color: G
            }}>
                    {speaker}
                  </div>}
                <p className="text-sm text-white/90 leading-relaxed">{lastCaption.text}</p>
              </div>
              <button onClick={function () {
            return setCaptions(function (prev) {
              return prev.filter(function (c) {
                return c.id !== lastCaption.id;
              });
            });
          }} className="flex-shrink-0 text-white/25 hover:text-white/60 transition-colors mt-0.5">
                <X className="w-3 h-3" />
              </button>
            </div>
            {/* Auto-dismiss progress bar */}
            <motion.div initial={{
          scaleX: 1
        }} animate={{
          scaleX: 0
        }} transition={{
          duration: (CAPTION_MS - 500) / 1000,
          ease: 'linear'
        }} className="mt-2 h-px origin-left rounded-full" style={{
          background: `${G}55`
        }} />
          </motion.div>}

        {/* Interim text (Web Speech in-progress utterance) */}
        {showCaptions && interimText && <motion.div key="interim" initial={{
        opacity: 0
      }} animate={{
        opacity: 1
      }} exit={{
        opacity: 0
      }} transition={{
        duration: 0.15
      }} className="pointer-events-none mb-1.5 px-3 py-2.5 rounded-lg backdrop-blur-sm" style={{
        background: 'rgba(7,7,15,0.72)',
        border: '1px solid rgba(255,255,255,0.07)'
      }}>
            {speaker && <span className="text-[10px] font-semibold mr-1.5" style={{
          color: `${G}70`
        }}>
                {speaker}
              </span>}
            <span className="text-sm text-white/45 italic">{interimText}</span>
            {/* Blinking cursor */}
            <span className="ml-0.5 inline-block w-0.5 h-3.5 rounded-sm align-middle animate-pulse" style={{
          background: `${G}70`
        }} />
          </motion.div>}
      </AnimatePresence>
    </div>;
}