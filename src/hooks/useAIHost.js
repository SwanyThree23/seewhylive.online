import { useState, useEffect, useRef, useCallback } from 'react';
import { base44 } from '@/api/base44Client';

export var AI_HOST_ALLOTMENT = 100;
export var AI_HOST_REPLY_COOLDOWN_MS = 7000;
export var AI_HOST_LOW_CREDITS = 15;

var STYLE_PROMPTS = {
  hype: 'You are high-energy, punchy and fun. Short exclamations, big energy.',
  professional: 'You are calm, clear and professional. Warm but composed.',
  comedian: 'You are quick and playful, always landing a light joke.',
  storyteller: 'You speak in vivid, warm little stories.',
  analyst: 'You are sharp and data-driven, always adding insight.',
  custom: 'Follow the host instructions closely.',
};

/**
 * The AI co-host bridge: arms/disarms the co-host for a room, reads real live
 * chat messages, answers them through the LLM, posts the reply back into the
 * room chat and speaks it (driving the avatar mouth data for lip-sync).
 */
export default function useAIHost({ roomId, hostId, personaName, personaStyle, streamTitle }) {
  var name = personaName || 'Aura';
  var style = personaStyle || 'hype';

  var recordState = useState(null);
  var record = recordState[0];
  var setRecord = recordState[1];

  var armedState = useState(false);
  var armed = armedState[0];
  var setArmed = armedState[1];

  var speakingState = useState(false);
  var speaking = speakingState[0];
  var setSpeaking = speakingState[1];

  var takeoverState = useState(false);
  var takeover = takeoverState[0];
  var setTakeover = takeoverState[1];

  var thinkingState = useState(false);
  var thinking = thinkingState[0];
  var setThinking = thinkingState[1];

  var lastLineState = useState('');
  var lastLine = lastLineState[0];
  var setLastLine = lastLineState[1];

  var mouthRef = useRef(new Array(12).fill(0.08));
  var speakingRef = useRef(false);
  var recordRef = useRef(null);
  var busyRef = useRef(false);
  var lastReplyRef = useRef(0);
  var mouthTimerRef = useRef(null);

  // ── Mouth data loop — the avatar reads mouthRef for its lip-sync ──
  useEffect(function () {
    mouthTimerRef.current = setInterval(function() {
      var arr = mouthRef.current;
      var live = speakingRef.current;
      for (var i = 0; i < arr.length; i++) {
        var target = live
          ? 0.18 + Math.random() * 0.82 * (0.6 + 0.4 * Math.sin(Date.now() / 90 + i))
          : 0.07 + Math.sin(Date.now() / 700 + i) * 0.03;
        mouthRef.current[i] = mouthRef.current[i] + (target - mouthRef.current[i]) * 0.32;
      }
    }, 70);
    return function() {
      if (mouthTimerRef.current) clearInterval(mouthTimerRef.current);
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    };
  }, []);

  var speak = useCallback(function(text) {
    if (!text || !window.speechSynthesis) return;
    try {
      window.speechSynthesis.cancel();
      var utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.02;
      utterance.pitch = 1.05;
      utterance.onstart = function() { speakingRef.current = true; setSpeaking(true); };
      utterance.onend = function() { speakingRef.current = false; setSpeaking(false); };
      utterance.onerror = function() { speakingRef.current = false; setSpeaking(false); };
      window.speechSynthesis.speak(utterance);
    } catch (e) {
      speakingRef.current = false;
      setSpeaking(false);
    }
  }, []);

  var save = useCallback(function(patch) {
    if (!roomId || !hostId) return Promise.resolve(null);
    if (recordRef.current && recordRef.current.id) {
      recordRef.current = Object.assign({}, recordRef.current, patch);
      setRecord(recordRef.current);
      return base44.entities.AuraAICoHost.update(recordRef.current.id, patch).catch(function() { return recordRef.current; });
    }
    var payload = Object.assign({
      room_id: roomId,
      host_id: hostId,
      persona_name: name,
      persona_style: style,
    }, patch);
    return base44.entities.AuraAICoHost.create(payload).then(function(created) {
      recordRef.current = created;
      setRecord(created);
      return created;
    }).catch(function() { return null; });
  }, [roomId, hostId, name, style]);

  // Load the existing co-host record for this room
  useEffect(function() {
    if (!roomId || !hostId) return;
    var cancelled = false;
    base44.entities.AuraAICoHost.filter({ room_id: roomId, host_id: hostId }).then(function(list) {
      if (cancelled || !list || !list.length) return;
      var found = list[0];
      recordRef.current = found;
      setRecord(found);
      setArmed(found.status === 'active');
      if (found.last_message) setLastLine(found.last_message);
    }).catch(function() {});
    return function() { cancelled = true; };
  }, [roomId, hostId]);

  var creditsUsed = (record && record.credits_used) || 0;
  var replies = (record && record.interventions_count) || 0;
  var creditsLeft = Math.max(0, AI_HOST_ALLOTMENT - creditsUsed);

  var respond = useCallback(async function(message) {
    if (busyRef.current) return;
    var now = Date.now();
    if (now - lastReplyRef.current < 7000) return;
    if (Math.max(0, AI_HOST_ALLOTMENT - ((recordRef.current && recordRef.current.credits_used) || 0)) <= 0) return;
    busyRef.current = true;
    lastReplyRef.current = now;
    setThinking(true);
    try {
      var recentPage = await base44.entities.Message.filter({ room_id: roomId }, { sort: '-created_date', limit: 8 });
      var recent = (recentPage && recentPage.items) || recentPage || [];
      var context = recent.slice().reverse().map(function(m) {
        return (m.user_name || 'viewer') + ': ' + m.content;
      }).join('\n');

      var prompt = [
        'You are ' + name + ', the AI co-host of a live stream called "' + (streamTitle || 'this stream') + '".',
        STYLE_PROMPTS[style] || STYLE_PROMPTS.hype,
        'You are reading the room chat and replying to one viewer out loud.',
        'Recent chat:',
        context || '(quiet so far)',
        '',
        'Viewer message to answer: ' + (message.user_name || 'viewer') + ': ' + message.content,
        '',
        'Reply with ONE short spoken line only — max 18 words, no quotes, no markdown, no hashtags. If the message needs no reply, reply with a single hype line about the stream.',
      ].join('\n');

      var reply = await base44.integrations.Core.InvokeLLM({ prompt: prompt });
      var line = String(reply || '').replace(/[\r\n]+/g, ' ').replace(/^["'“”]+|["'“”]+$/g, '').trim().slice(0, 180);
      if (!line) return;

      await base44.entities.Message.create({
        room_id: roomId,
        user_id: hostId,
        user_name: name,
        content: line,
      });

      setLastLine(line);
      speak(line);
      var nextUsed = ((recordRef.current && recordRef.current.credits_used) || 0) + 1;
      var nextReplies = ((recordRef.current && recordRef.current.interventions_count) || 0) + 1;
      save({
        credits_used: nextUsed,
        interventions_count: nextReplies,
        last_message: line,
        last_message_at: new Date().toISOString(),
      });
    } catch (e) {
      // silent: a failed turn must never break the host's stream
    } finally {
      busyRef.current = false;
      setThinking(false);
    }
  }, [roomId, hostId, name, style, streamTitle, save]);

  // Read real live chat and respond while armed
  useEffect(function() {
    if (!armed || !roomId || !hostId) return;
    var unsubscribe = base44.entities.Message.subscribe(function(event) {
      if (!event || event.type !== 'create' || !event.data) return;
      var message = event.data;
      if (message.room_id !== roomId) return;
      if (message.user_id === hostId) return;
      if (!message.content || message.content.trim().length < 2) return;
      respond(message);
    });
    return unsubscribe;
  }, [armed, roomId, hostId, respond]);

  var arm = useCallback(function() {
    setArmed(true);
    save({ status: 'active', armed_at: new Date().toISOString() });
    var opener = 'Hey everyone — ' + name + ' here, I am live in the chat. Ask me anything and I will jump in.';
    setLastLine(opener);
    speak(opener);
  }, [name, save, speak]);

  var disarm = useCallback(function() {
    setArmed(false);
    setTakeover(false);
    speakingRef.current = false;
    setSpeaking(false);
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    save({ status: 'paused' });
  }, [save]);

  return {
    armed: armed,
    toggleArmed: function() { if (armed) disarm(); else arm(); },
    arm: arm,
    disarm: disarm,
    speaking: speaking,
    thinking: thinking,
    takeover: takeover,
    setTakeover: setTakeover,
    creditsUsed: creditsUsed,
    creditsLeft: creditsLeft,
    allotment: AI_HOST_ALLOTMENT,
    replies: replies,
    lastLine: lastLine,
    mouthRef: mouthRef,
    personaName: name,
  };
}