import React, { useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Mic, Square, Save, Loader2, AlertCircle } from 'lucide-react';

var GOLD = '#FFB800';
var PURPLE = '#A78BFA';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };
var CARD = 'rgba(255,255,255,0.045)';

/**
 * Records the room's audio into text while the host is live, then saves it as a
 * RoomTranscript the Studio Forge can build podcasts, songs, dramas and notes from.
 */
export default function TranscriptCapture({ roomId, roomTitle, user, onSaved }) {
  var [listening, setListening] = useState(false);
  var [text, setText] = useState('');
  var [interim, setInterim] = useState('');
  var [saving, setSaving] = useState(false);
  var [error, setError] = useState('');
  var [startedAt, setStartedAt] = useState(null);
  var recRef = useRef(null);

  var supported = typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);

  useEffect(function() {
    return function() {
      if (recRef.current) { try { recRef.current.abort(); } catch (e) {} }
      recRef.current = null;
    };
  }, []);

  function stopListening() {
    setListening(false);
    if (recRef.current) {
      try { recRef.current.abort(); } catch (e) {}
      recRef.current = null;
    }
  }

  function startListening() {
    setError('');
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setError('This browser cannot transcribe live. Type or paste what was said below instead.');
      return;
    }
    try {
      var rec = new SR();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';
      rec.onresult = function(e) {
        var finalText = '';
        var partial = '';
        for (var i = e.resultIndex; i < e.results.length; i++) {
          var r = e.results[i];
          if (r.isFinal) finalText += r[0].transcript + ' ';
          else partial += r[0].transcript;
        }
        if (finalText) setText(function(t) { return (t + ' ' + finalText).replace(/\s+/g, ' ').trim(); });
        setInterim(partial);
      };
      rec.onerror = function(e) {
        if (e.error !== 'no-speech') setError('Live transcription stopped (' + e.error + '). You can keep typing instead.');
      };
      rec.onend = function() { setListening(false); };
      rec.start();
      recRef.current = rec;
      setListening(true);
      if (!startedAt) setStartedAt(Date.now());
    } catch (e) {
      setError('Could not start the microphone on this device.');
    }
  }

  async function save() {
    var body = text.trim();
    if (body.length < 20) { toast.error('There is not enough speech captured yet.'); return; }
    if (!user) { toast.error('Sign in again to save this transcript.'); return; }
    setSaving(true);
    try {
      var saved = await base44.entities.RoomTranscript.create({
        room_id: roomId || '',
        host_id: user.id,
        room_title: roomTitle || 'Live room',
        text: body,
        source: startedAt ? 'live' : 'manual',
        word_count: body.split(/\s+/).length,
        duration_seconds: startedAt ? Math.round((Date.now() - startedAt) / 1000) : 0,
        status: 'ready',
      });
      setText('');
      setInterim('');
      setStartedAt(null);
      stopListening();
      toast.success('Transcript saved. Build something from it below.');
      if (onSaved) onSaved(saved);
    } catch (e) {
      toast.error(e.message || 'Could not save the transcript.');
    } finally {
      setSaving(false);
    }
  }

  var words = text.trim() ? text.trim().split(/\s+/).length : 0;

  return (
    <div className="rounded-2xl p-4" style={{ background: CARD, border: '1px solid rgba(255,184,0,0.2)' }}>
      <div className="flex items-center justify-between gap-2 mb-1">
        <h2 className="text-[17px] font-black" style={{ ...T, color: '#fff' }}>1 · Capture the room audio</h2>
        <span className="text-[12px] px-2 py-0.5 rounded-full"
          style={{ ...T, background: listening ? 'rgba(255,32,64,0.16)' : 'rgba(255,255,255,0.06)', border: '1px solid ' + (listening ? 'rgba(255,32,64,0.45)' : 'rgba(255,255,255,0.12)'), color: listening ? '#FF5C7A' : 'rgba(255,255,255,0.45)' }}>
          {listening ? '● LISTENING' : 'IDLE'}
        </span>
      </div>
      <p className="text-[13px] mb-3" style={{ ...T, color: 'rgba(255,255,255,0.45)', lineHeight: 1.5 }}>
        Start this while you are live (or read it out after) and everything spoken becomes text. It stays private to you.
      </p>

      <div className="flex gap-2 mb-3">
        <button type="button" onClick={listening ? stopListening : startListening}
          className="flex-1 flex items-center justify-center gap-2 rounded-xl font-black uppercase tracking-wide active:scale-[0.98] transition-all"
          style={{ minHeight: 48, ...T, background: listening ? 'rgba(255,32,64,0.16)' : `linear-gradient(135deg,#B37F00,${GOLD})`, border: '1px solid ' + (listening ? 'rgba(255,32,64,0.5)' : 'rgba(255,255,255,0.18)'), color: listening ? '#FF5C7A' : '#0B0B12' }}>
          {listening ? <Square style={{ width: 15, height: 15 }} /> : <Mic style={{ width: 15, height: 15 }} />}
          {listening ? 'Stop listening' : 'Start listening'}
        </button>
        <button type="button" onClick={save} disabled={saving || words < 3}
          className="flex items-center justify-center gap-1.5 px-4 rounded-xl font-black uppercase tracking-wide active:scale-[0.98] transition-all disabled:opacity-40"
          style={{ minHeight: 48, ...T, background: 'rgba(139,92,246,0.18)', border: '1px solid rgba(139,92,246,0.4)', color: PURPLE }}>
          {saving ? <Loader2 className="animate-spin" style={{ width: 15, height: 15 }} /> : <Save style={{ width: 15, height: 15 }} />}
          Save
        </button>
      </div>

      <textarea
        value={text + (interim ? ' ' + interim : '')}
        onChange={function(e) { setText(e.target.value); setInterim(''); }}
        placeholder="Spoken words appear here as you talk. You can also type or paste a transcript."
        rows={6}
        className="w-full rounded-xl px-3 py-2.5 text-[14px] leading-relaxed outline-none"
        style={{ background: 'rgba(0,0,0,0.35)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', ...T }}
      />

      <div className="flex items-center justify-between mt-2">
        <span className="text-[12px]" style={{ ...T, color: 'rgba(255,255,255,0.35)' }}>{words} words captured</span>
        {!supported && <span className="text-[12px]" style={{ ...T, color: 'rgba(255,184,0,0.6)' }}>Type or paste instead</span>}
      </div>

      {error && (
        <p className="flex items-start gap-1.5 text-[13px] mt-2" style={{ ...T, color: '#FF8C8C', lineHeight: 1.4 }}>
          <AlertCircle style={{ width: 14, height: 14, marginTop: 2, flexShrink: 0 }} />{error}
        </p>
      )}
    </div>
  );
}