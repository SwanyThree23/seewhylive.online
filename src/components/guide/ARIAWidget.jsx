import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { X, Send, Mic, ChevronDown, Sparkles, Volume2, Clock, Copy, Check, ThumbsUp, ThumbsDown, RefreshCw } from 'lucide-react';
import ReactMarkdown from 'react-markdown';

var G = '#FFB800';
var BG = '#03030A';
var PANEL = '#07070F';
var BORDER = 'rgba(255,184,0,0.18)';
var CREAM = '#F0F0FF';

var ARIA_PROMPTS = [
  'How do I go live? 🎙',
  'What are PK Battles? ⚔️',
  'How do tips work? 💸',
  'Explain Aura AI co-host 🤖',
  'How do I earn loyalty points? 🏆',
  'What is a Watch Party? 👀',
  'Help me stack that bag 💰',
  'How do I create a community? 🌍',
];

var PAGE_PROMPTS = {
  TranscriptionStudio: [
    'How do I use Deepgram transcription? 🎙',
    'How do I export my transcript? 💾',
    'What languages are supported? 🌐',
    'How do I translate my transcript? 🔄',
  ],
  ControlRoom: [
    'How do I start my stream? 📡',
    'What is the RTMP ingest key? 🔑',
    'How do I set up OBS? 🎬',
    'How do SwanyBot rules work? 🤖',
  ],
  Leaderboard: [
    'How do I climb the leaderboard? 🏆',
    'How are points calculated? 📊',
    'What rewards do top creators get? 🎁',
    'How do battles affect rankings? ⚔️',
  ],
  MonetizeTab: [
    'How do I set up PPV? 💰',
    'What is the creator revenue split? 🤑',
    'How do subscriptions work? ⭐',
    'How do I withdraw earnings? 🏦',
  ],
};

var TOPIC_PILLS = [
  { label: '🎙 Going Live',   q: 'Walk me through how to start a live stream step by step' },
  { label: '💰 Earning',      q: 'What are all the ways I can earn money on SeeWhy LIVE?' },
  { label: '⚔️ PK Battles',  q: 'How do PK battles work and how do I win?' },
  { label: '🤖 SwanyBot',     q: 'What can SwanyBot do for my stream?' },
  { label: '📊 Analytics',    q: 'How do I grow my audience using the analytics?' },
  { label: '🎁 Gifting',      q: 'How does the gifting and Aura system work?' },
];

var getQuickPrompts = function(prefs, pageName) {
  var pageSpecific = PAGE_PROMPTS[pageName] || [];
  var personalized = [];
  prefs && prefs.forEach(function(pref) {
    if (pref.preference_type === 'favorite_topic') {
      personalized.push(`🌟 Tell me more about ${pref.preference_value}`);
    }
  });
  return [...pageSpecific, ...personalized, ...ARIA_PROMPTS].slice(0, 8);
};

function TypingDots() {
  return (
    <div className="flex items-center gap-1 px-3 py-2">
      {[0, 1, 2].map(function(i) { return (
        <motion.div
          key={i}
          className="w-1.5 h-1.5 rounded-full"
          style={{ background: G }}
          animate={{ opacity: [0.3, 1, 0.3], y: [0, -4, 0] }}
          transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.18 }}
        />
      ); })}
    </div>
  );
}

export default function SwanyBotWidget({ pageName }) {
  var [open, setOpen] = useState(false);
  var [minimized, setMinimized] = useState(false);
  var [messages, setMessages] = useState([]);
  var [input, setInput] = useState('');
  var [loading, setLoading] = useState(false);
  var [conversation, setConversation] = useState(null);
  var [listening, setListening] = useState(false);
  var [hasGreeted, setHasGreeted] = useState(false);
  var [pulse, setPulse] = useState(false);
  var [audioEnabled, setAudioEnabled] = useState(true);
  var [showHistory, setShowHistory] = useState(false);
  var [feedback, setFeedback] = useState({});       // { [msgIndex]: 'up' | 'down' }
  var [copiedIdx, setCopiedIdx] = useState(null);   // index of last copied message
  var [showTopics, setShowTopics] = useState(false);

  var messagesEndRef = useRef(null);
  var inputRef = useRef(null);
  var recognitionRef = useRef(null);
  var convRef = useRef(null);
  // Keep synthRef as alias for convenience in handlers
  var synthRef = useRef(typeof window !== 'undefined' ? window.speechSynthesis : null);
  var queryClient = useQueryClient();

  // Fetch current user
  var { data: user } = useQuery({
    queryKey: ['currentUser'],
    queryFn: function() { return base44.auth.me(); },
  });

  // Fetch user preferences
  var { data: userPreferences } = useQuery({
    queryKey: ['swanyBotPreferences', user && user.id],
    queryFn: function() { return user ? base44.entities.SwanyBotPreference.filter({ user_id: user.id }) : Promise.resolve([]); },
    enabled: !!user,
  });

  // Fetch conversation history
  var { data: conversationHistory } = useQuery({
    queryKey: ['swanyBotHistory', user && user.id],
    queryFn: function() { return user ? base44.entities.SwanyBotConversation.filter({ user_id: user.id }, '-last_interaction', 5) : Promise.resolve([]); },
    enabled: !!user,
  });

  // Save preferences
  var savePreferenceMutation = useMutation({
    mutationFn: async function(pref) {
      if (!user) return;
      var existing = (userPreferences && userPreferences.find(function(p) { return p.preference_type === pref.preference_type; }));
      if (existing) {
        await base44.entities.SwanyBotPreference.update(existing.id, { preference_value: pref.preference_value });
      } else {
        await base44.entities.SwanyBotPreference.create({
          user_id: user.id,
          ...pref,
          created_at: new Date().toISOString(),
        });
      }
      queryClient.invalidateQueries({ queryKey: ['swanyBotPreferences', user && user.id] });
    },
    onError: function() { toast.error('Action failed.'); },
  });

  // Save conversation
  var saveConversationMutation = useMutation({
    mutationFn: async function(convData) {
      if (!user || !convRef.current) return;
      var existing = (conversationHistory && conversationHistory.find(function(c) { return c.conversation_id === convRef.current.id; }));
      if (existing) {
        await base44.entities.SwanyBotConversation.update(existing.id, {
          message_count: convData.message_count,
          last_message: convData.last_message,
          last_interaction: new Date().toISOString(),
        });
      } else {
        await base44.entities.SwanyBotConversation.create({
          user_id: user.id,
          conversation_id: convRef.current.id,
          ...convData,
          last_interaction: new Date().toISOString(),
        });
      }
      queryClient.invalidateQueries({ queryKey: ['swanyBotHistory', user && user.id] });
    },
    onError: function() { toast.error('Action failed.'); },
  });

  useEffect(function() {
    // Auto-welcome on first visit
    var hasSeenWelcome = localStorage.getItem('seewhy_aria_welcomed');
    if (!hasSeenWelcome) {
      var t = setTimeout(function() {
        openAndGreet();
        localStorage.setItem('seewhy_aria_welcomed', 'true');
      }, 2000);
      return function() { clearTimeout(t); };
    } else {
      // Pulse the button after 4s to attract attention
      var t = setTimeout(function() { setPulse(true); }, 4000);
      return function() { clearTimeout(t); };
    }
  }, []);

  useEffect(function() {
     if (messages.length > 0) {
       messagesEndRef.current && messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });

       // Read out the last assistant message (always speak unless audio disabled)
       var lastMessage = messages[messages.length - 1];
       if (audioEnabled && lastMessage.role === 'assistant' && lastMessage.content) {
         setTimeout(function() { speakMessage(lastMessage.content); }, 300);
       }
     }
   }, [messages, audioEnabled]);

  var speakMessage = useCallback(function(text) {
    if (!audioEnabled || !text) return;
    if (!window.speechSynthesis) return;

    // Strip markdown for cleaner speech
    var clean = text
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .replace(/\*(.*?)\*/g, '$1')
      .replace(/#{1,6}\s/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/`[^`]*`/g, '')
      .replace(/\n+/g, ' ')
      .trim()
      .substring(0, 1200); // allow full scripted responses (most browsers support up to ~5000 chars)

    // Cancel any ongoing speech first
    window.speechSynthesis.cancel();

    var doSpeak = function() {
      var voices = window.speechSynthesis.getVoices();
      var utterance = new SpeechSynthesisUtterance(clean);
      utterance.rate = 0.92;
      utterance.pitch = 1.0;
      utterance.volume = 1.0;
      utterance.lang = 'en-US';

      // Pick best available voice — prefer a natural US English voice
      var preferred = voices.find(function(v) {
        return v.name.includes('Google US English') ||
          v.name.includes('Samantha') ||
          v.name.includes('Alex') ||
          (v.lang === 'en-US' && v.localService);
      }) || voices.find(function(v) { return v.lang && v.lang.startsWith('en'); }) || voices[0];

      if (preferred) utterance.voice = preferred;

      // Chrome long-speech bug fix — keep synthesis alive
      var resumeTimer;
      utterance.onstart = function() {
        resumeTimer = setInterval(function() {
          if (window.speechSynthesis.paused) window.speechSynthesis.resume();
        }, 5000);
      };
      utterance.onend = function() { clearInterval(resumeTimer); };
      utterance.onerror = function() { clearInterval(resumeTimer); };

      window.speechSynthesis.speak(utterance);
    };

    // If voices aren't loaded yet (common on first load), wait for them
    var voices = window.speechSynthesis.getVoices();
    if (voices.length > 0) {
      doSpeak();
    } else {
      window.speechSynthesis.addEventListener('voiceschanged', doSpeak, { once: true });
    }
  }, [audioEnabled]);

  var initConversation = useCallback(async function() {
    if (convRef.current) return convRef.current;
    var conv = await base44.agents.createConversation({
      agent_name: 'seewhy_guide',
      metadata: { name: 'SwanyBot Session' },
    });
    convRef.current = conv;
    setConversation(conv);
    return conv;
  }, []);

  useEffect(function() {
    if (!open || !conversation) return;
    var unsub = base44.agents.subscribeToConversation(conversation.id, function(data) {
      if (data.messages) {
        setMessages(data.messages);
        if (data.messages.length > 0) setLoading(false);
      }
    });
    // Fallback: clear loading after 15s if no response arrives
    var timeout = setTimeout(function() {
      setLoading(false);
      setMessages(function(prev) {
        return prev.length === 0
          ? [{ role: 'assistant', content: "Hey! I'm SwanyBot 👑 — your SeeWhy LIVE guide. Ask me anything about the platform, rooms, battles, or watch parties!" }]
          : prev;
      });
    }, 15000);
    return function() { if (unsub) unsub(); clearTimeout(timeout); };
  }, [open, conversation]);

  var openAndGreet = useCallback(async function() {
    setOpen(true);
    setMinimized(false);
    setPulse(false);
    if (convRef.current) {
      setConversation(convRef.current);
      return;
    }
    if (hasGreeted) return;
    setHasGreeted(true);
    setLoading(true);
    try {
      var conv = await initConversation();
      setConversation(conv);
      // Send greeting with optional page context
      var pageCtx = pageName ? ` (I'm currently on the ${pageName} page)` : '';
      await base44.agents.addMessage(conv, {
        role: 'user',
        content: `Yo! I just got here${pageCtx} and I want to know what See - Why - LIVE is all about. Introduce yourself and break it down for me!`,
      });
    } catch {
      setLoading(false);
      setMessages([{ role: 'assistant', content: "Hey! I'm SwanyBot 👑 — your SeeWhy LIVE guide. Sign in to unlock my full AI features, or just ask me anything!" }]);
    }
  }, [hasGreeted, initConversation]);

  var sendMessage = async function(text) {
    var trimmed = (text || input).trim();
    if (!trimmed || loading) return;
    setInput('');
    setLoading(true);

    try {
      var conv = convRef.current || await initConversation();

      // Optimistically show user message
      setMessages(function(prev) { return [...prev, { role: 'user', content: trimmed }]; });

      await base44.agents.addMessage(conv, { role: 'user', content: trimmed });
    } catch {
      setLoading(false);
      setMessages(function(prev) { return [...prev, { role: 'assistant', content: "Sorry, I couldn't connect right now. Sign in for the full SwanyBot experience!" }]; });
      return;
    }

    // Auto-save conversation
    if (messages.length > 0) {
      saveConversationMutation.mutate({
        title: (messages[0] && messages[0].content && messages[0].content.substring(0, 50)) || 'Chat',
        message_count: messages.length + 1,
        last_message: trimmed,
      });
    }
  };

  var handleKeyDown = function(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  // Voice input via Web Speech API
  var toggleVoice = function() {
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
      toast.error('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    if (listening) {
      recognitionRef.current && recognitionRef.current.stop();
      setListening(false);
      return;
    }

    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    var rec = new SR();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = 'en-US';

    rec.onstart = function() { setListening(true); };
    rec.onend = function() { setListening(false); };

    rec.onresult = function(e) {
      var transcript = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        transcript += e.results[i][0].transcript;
      }
      setInput(transcript);
      if (e.results[e.results.length - 1].isFinal) {
        sendMessage(transcript);
      }
    };

    rec.onerror = function() { setListening(false); };
    recognitionRef.current = rec;
    rec.start();
  };

  var quickAsk = function(q) { return sendMessage(q); };

  var clearConversation = function() {
    setMessages([]);
    convRef.current = null;
    setConversation(null);
    setHasGreeted(false);
    setFeedback({});
    setCopiedIdx(null);
    if (window.speechSynthesis) window.speechSynthesis.cancel();
  };

  var copyMessage = function(text, idx) {
    navigator.clipboard.writeText(text).catch(function() {});
    setCopiedIdx(idx);
    setTimeout(function() { setCopiedIdx(null); }, 1600);
  };

  return (
    <>
      {/* FAB Button */}
      <AnimatePresence>
        {!open && (
          <motion.button
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0, opacity: 0 }}
            transition={{ delay: 0.5, type: 'spring', bounce: 0.5 }}
            onClick={openAndGreet}
            aria-label="Open SwanyBot chat"
            className="fixed bottom-36 left-4 z-40 w-14 h-14 rounded-2xl flex items-center justify-center md:bottom-20 md:left-6"
            style={{
              background: 'linear-gradient(135deg, #03030A 0%, #07070F 50%, #03030A 100%)',
              border: `1px solid ${G}40`,
              boxShadow: pulse
                ? `0 0 0 0 ${G}60, 0 4px 24px rgba(255,184,0,0.5)`
                : '0 4px 20px rgba(255,184,0,0.35)',
            }}
          >
            {pulse && (
              <motion.div
                className="absolute inset-0 rounded-2xl"
                animate={{ boxShadow: [`0 0 0 0px ${G}80`, `0 0 0 10px ${G}00`] }}
                transition={{ duration: 1.4, repeat: Infinity }}
              />
            )}
            <Sparkles className="w-6 h-6" style={{ color: G }} />
          </motion.button>
        )}
      </AnimatePresence>

      {/* Chat Panel */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 40, scale: 0.95 }}
            transition={{ type: 'spring', damping: 26, stiffness: 300 }}
            className="fixed bottom-4 left-2 right-2 z-50 rounded-2xl flex flex-col overflow-hidden md:left-auto md:right-6 md:w-[380px]"
            style={{
              background: BG,
              border: `1px solid ${BORDER}`,
              boxShadow: '0 8px 60px rgba(0,0,0,0.8), 0 0 40px rgba(255,184,0,0.15)',
              maxHeight: minimized ? '56px' : '520px',
            }}
          >
            {/* Header */}
            <div
              className="flex items-center justify-between px-4 py-3 shrink-0 cursor-pointer select-none"
              style={{ borderBottom: minimized ? 'none' : `1px solid ${BORDER}`, background: PANEL }}
              onClick={function() { setMinimized(function(v) { return !v; }); }}
            >
              <div className="flex items-center gap-2.5">
                <div className="relative w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                  style={{ background: 'linear-gradient(135deg, #FF1564, #B37F00)', border: `1px solid ${G}30` }}>
                  <Sparkles className="w-4 h-4" style={{ color: G }} />
                  {audioEnabled && (
                    <div className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#00FF88] border-2 border-black animate-pulse" />
                  )}
                </div>
                <div>
                  <p className="text-xs font-black uppercase tracking-widest" style={{ color: G, fontFamily: 'Barlow Condensed, sans-serif' }}>
                    SwanyBot
                  </p>
                  <p className="text-[11px]" style={{ color: 'rgba(255,255,255,0.3)' }}>Your SeeWhy Guide 🔥</p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                {/* Audio toggle */}
                <button
                  onClick={function(e) {
                    e.stopPropagation();
                    setAudioEnabled(!audioEnabled);
                    if (audioEnabled && window.speechSynthesis) window.speechSynthesis.cancel();
                  }}
                  className="w-8 h-8 flex items-center justify-center rounded-lg transition-all hover:bg-white/10"
                  title={audioEnabled ? 'Mute SwanyBot' : 'Unmute SwanyBot'}
                >
                  <Volume2 className="w-3 h-3" style={{ color: audioEnabled ? G : 'rgba(255,255,255,0.2)' }} />
                </button>
                {/* Clear conversation */}
                {messages.length > 0 && (
                  <button
                    onClick={function(e) { e.stopPropagation(); if (window.confirm('Clear this conversation?')) clearConversation(); }}
                    className="w-8 h-8 flex items-center justify-center rounded-lg transition-all hover:bg-white/10"
                    title="Clear conversation"
                  >
                    <RefreshCw className="w-3 h-3" style={{ color: 'rgba(255,255,255,0.25)' }} />
                  </button>
                )}
                <ChevronDown
                  className="w-4 h-4 transition-transform"
                  style={{ color: 'rgba(255,255,255,0.35)', transform: minimized ? 'rotate(180deg)' : 'rotate(0deg)' }}
                />
                <button
                  onClick={function(e) { e.stopPropagation(); setOpen(false); setMinimized(false); if (window.speechSynthesis) window.speechSynthesis.cancel(); }}
                  className="w-8 h-8 flex items-center justify-center rounded-lg transition-all hover:bg-white/10"
                  aria-label="Close chat"
                >
                  <X className="w-3 h-3" style={{ color: 'rgba(255,255,255,0.35)' }} />
                </button>
              </div>
            </div>

            {/* Body */}
            {!minimized && (
              <>
                {/* Messages */}
                <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3" style={{ minHeight: 0 }}>

                  {/* Empty state — history + quick prompts */}
                   {messages.length === 0 && !loading && (
                     <div className="space-y-3">
                       <div className="text-center pt-4 pb-2">
                         <div className="w-12 h-12 rounded-2xl mx-auto mb-3 flex items-center justify-center"
                           style={{ background: 'linear-gradient(135deg, #FF1564, #B37F00)' }}>
                           <Sparkles className="w-6 h-6" style={{ color: G }} />
                         </div>
                         <p className="font-black text-sm uppercase tracking-wider" style={{ color: G, fontFamily: 'Barlow Condensed, sans-serif' }}>
                           SwanyBot in the Building 👑
                         </p>
                         <p className="text-[11px] mt-1" style={{ color: 'rgba(255,255,255,0.4)' }}>
                           Your guide, your hype man — ask me anything!
                         </p>
                         </div>

                         {/* SwanyBot Pro launcher */}
                         <Link to="/SwanyBotPro" onClick={function() { setOpen(false); setMinimized(false); }} className="block">
                         <div className="rounded-xl p-3 flex items-center gap-3 transition-all" style={{ background: 'linear-gradient(135deg, rgba(139,92,246,0.18), rgba(255,184,0,0.10))', border: '1px solid rgba(139,92,246,0.45)' }}>
                           <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0" style={{ background: 'linear-gradient(135deg, #8B5CF6, #FFB800)' }}>
                             <Sparkles className="w-4 h-4 text-white" />
                           </div>
                           <div className="flex-1 min-w-0">
                             <p className="text-xs font-black uppercase tracking-wider" style={{ color: '#FFB800', fontFamily: 'Barlow Condensed, sans-serif' }}>SwanyBot Pro <span style={{ color: '#8B5CF6' }}>·</span> SeeWhy LIVE</p>
                             <p className="text-[10px] mt-0.5 leading-tight" style={{ color: 'rgba(255,255,255,0.55)' }}>Real-time video transform, voice clone, music videos, product ads — open the studio →</p>
                           </div>
                         </div>
                         </Link>

                         {/* History quick access */}
                       {conversationHistory && conversationHistory.length > 0 && (
                         <div>
                           <button
                             onClick={function() { setShowHistory(!showHistory); }}
                             className="w-full flex items-center gap-2 text-xs font-bold px-2 py-1.5 rounded-lg"
                             style={{ background: `${G}18`, color: G, fontFamily: 'Barlow Condensed, sans-serif' }}
                           >
                             <Clock className="w-3 h-3" /> History ({conversationHistory.length})
                           </button>
                           {showHistory && (
                             <div className="space-y-1 mt-2">
                               {conversationHistory.slice(0, 3).map(function(conv) { return (
                                 <div key={conv.id} className="text-xs p-2 rounded-lg" style={{ background: 'rgba(255,255,255,0.04)' }}>
                                   <p className="text-white/70 truncate">{conv.title}</p>
                                   <p className="text-white/30 text-[11px] mt-0.5">
                                     {new Date(conv.last_interaction).toLocaleDateString()}
                                   </p>
                                 </div>
                               ); })}
                             </div>
                           )}
                         </div>
                       )}

                       {/* Topic pills */}
                       <div>
                         <button onClick={function() { setShowTopics(function(t) { return !t; }); }}
                           className="text-[10px] font-bold px-2 py-1 rounded-lg mb-2 flex items-center gap-1"
                           style={{ color: showTopics ? G : 'rgba(255,255,255,0.3)', background: showTopics ? `${G}12` : 'transparent', border: `1px solid ${showTopics ? G + '30' : 'transparent'}` }}>
                           🗂 Topics {showTopics ? '▲' : '▼'}
                         </button>
                         {showTopics && (
                           <div className="flex flex-wrap gap-1.5 mb-2">
                             {TOPIC_PILLS.map(function(tp) { return (
                               <button key={tp.label} onClick={function() { quickAsk(tp.q); setShowTopics(false); }}
                                 className="text-[10px] font-bold px-2.5 py-1 rounded-full transition-all active:scale-95"
                                 style={{ background: `${G}10`, border: `1px solid ${G}25`, color: 'rgba(255,255,255,0.6)', fontFamily: 'Barlow Condensed, sans-serif' }}>
                                 {tp.label}
                               </button>
                             ); })}
                           </div>
                         )}
                       </div>

                       <div className="grid grid-cols-2 gap-1.5">
                         {getQuickPrompts(userPreferences, pageName).map(function(q) { return (
                           <button key={q} onClick={function() { quickAsk(q); }}
                             className="text-left px-2.5 py-2 rounded-lg text-[10px] font-bold transition-all active:scale-95 leading-tight"
                             style={{
                               background: 'rgba(255,184,0,0.06)',
                               border: `1px solid ${G}18`,
                               color: 'rgba(255,255,255,0.5)',
                               fontFamily: 'Barlow Condensed, sans-serif'
                             }}>
                             {q}
                           </button>
                         ); })}
                       </div>
                     </div>
                   )}

                  {/* Messages */}
                  {messages.filter(function(m) { return m.role === 'user' || m.role === 'assistant'; }).map(function(msg, i) {
                    var isUser = msg.role === 'user';
                    return (
                      <motion.div
                        key={i}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        className={`flex ${isUser ? 'justify-end' : 'justify-start'} gap-2`}
                      >
                        {!isUser && (
                          <div className="w-6 h-6 rounded-lg shrink-0 mt-0.5 flex items-center justify-center"
                            style={{ background: 'linear-gradient(135deg, #FF1564, #B37F00)', border: `1px solid ${G}20` }}>
                            <Sparkles className="w-3 h-3" style={{ color: G }} />
                          </div>
                        )}
                        <div className="flex flex-col gap-1 max-w-[82%]">
                          <div
                            className="rounded-2xl px-3 py-2 text-[11px] leading-relaxed"
                            style={isUser
                              ? { background: 'rgba(255,184,0,0.12)', border: `1px solid ${G}25`, color: CREAM }
                              : { background: PANEL, border: `1px solid rgba(255,255,255,0.07)`, color: 'rgba(255,255,255,0.8)' }
                            }
                          >
                            {isUser ? msg.content : (
                              <ReactMarkdown
                                components={{
                                  p: function({ children }) { return <p className="mb-1 last:mb-0">{children}</p>; },
                                  ul: function({ children }) { return <ul className="ml-3 list-disc space-y-0.5">{children}</ul>; },
                                  li: function({ children }) { return <li>{children}</li>; },
                                  strong: function({ children }) { return <strong style={{ color: G }}>{children}</strong>; },
                                  a: function({ children, href }) { return <a href={href} target="_blank" rel="noreferrer" style={{ color: G, textDecoration: 'underline' }}>{children}</a>; },
                                }}
                              >
                                {msg.content}
                              </ReactMarkdown>
                            )}
                          </div>
                          {/* Per-message actions for AI replies */}
                          {!isUser && (
                            <div className="flex items-center gap-1 px-1">
                              <button onClick={function() { copyMessage(msg.content, i); }}
                                className="w-6 h-6 rounded-lg flex items-center justify-center transition-all hover:bg-white/10"
                                title="Copy response">
                                {copiedIdx === i ? <Check className="w-3 h-3" style={{ color: G }} /> : <Copy className="w-3 h-3" style={{ color: 'rgba(255,255,255,0.25)' }} />}
                              </button>
                              <button onClick={function() { setFeedback(function(prev) { return Object.assign({}, prev, { [i]: prev[i] === 'up' ? null : 'up' }); }); }}
                                className="w-6 h-6 rounded-lg flex items-center justify-center transition-all hover:bg-white/10"
                                title="Helpful">
                                <ThumbsUp className="w-3 h-3" style={{ color: feedback[i] === 'up' ? G : 'rgba(255,255,255,0.25)' }} />
                              </button>
                              <button onClick={function() { setFeedback(function(prev) { return Object.assign({}, prev, { [i]: prev[i] === 'down' ? null : 'down' }); }); }}
                                className="w-6 h-6 rounded-lg flex items-center justify-center transition-all hover:bg-white/10"
                                title="Not helpful">
                                <ThumbsDown className="w-3 h-3" style={{ color: feedback[i] === 'down' ? '#FF2040' : 'rgba(255,255,255,0.25)' }} />
                              </button>
                            </div>
                          )}
                        </div>
                      </motion.div>
                    );
                  })}

                  {loading && (
                    <div className="flex justify-start gap-2">
                      <div className="w-6 h-6 rounded-lg shrink-0 flex items-center justify-center"
                        style={{ background: 'linear-gradient(135deg, #FF1564, #B37F00)', border: `1px solid ${G}20` }}>
                        <Sparkles className="w-3 h-3" style={{ color: G }} />
                      </div>
                      <div className="rounded-2xl" style={{ background: PANEL, border: '1px solid rgba(255,255,255,0.07)' }}>
                        <TypingDots />
                      </div>
                    </div>
                  )}

                  <div ref={messagesEndRef} />
                </div>

                {/* Input Bar */}
                <div className="shrink-0 px-3 py-2.5" style={{ borderTop: `1px solid ${BORDER}`, background: PANEL }}>
                  <div className="flex items-center gap-2">
                    {/* Voice button */}
                    <button
                      onClick={toggleVoice}
                      className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-all active:scale-90"
                      style={{
                        background: listening ? 'rgba(255,32,64,0.2)' : 'rgba(255,184,0,0.08)',
                        border: `1px solid ${listening ? 'rgba(255,32,64,0.4)' : G + '20'}`,
                        boxShadow: listening ? '0 0 12px rgba(255,32,64,0.4)' : 'none'
                      }}
                      title={listening ? 'Stop listening' : 'Speak your question'}
                      aria-label={listening ? 'Stop listening' : 'Speak your question'}
                    >
                      {listening
                        ? <motion.div animate={{ scale: [1, 1.2, 1] }} transition={{ repeat: Infinity, duration: 0.7 }}>
                            <Mic className="w-3.5 h-3.5 text-[#FF2040]" />
                          </motion.div>
                        : <Mic className="w-3.5 h-3.5" style={{ color: G }} />
                      }
                    </button>

                    <input
                      ref={inputRef}
                      value={input}
                      onChange={function(e) { setInput(e.target.value); }}
                      onKeyDown={handleKeyDown}
                      placeholder={listening ? '🎙 Listening…' : 'Ask SwanyBot anything…'}
                      className="flex-1 bg-transparent text-[11px] outline-none placeholder:text-white/25 min-w-0"
                      style={{ color: CREAM }}
                    />

                    <button
                      onClick={function() { sendMessage(); }}
                      disabled={!input.trim() || loading}
                      className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-all active:scale-90 disabled:opacity-30"
                      style={{ background: input.trim() ? G : 'rgba(255,184,0,0.15)', border: `1px solid ${G}30` }}
                      aria-label="Send message"
                    >
                      <Send className="w-3.5 h-3.5" style={{ color: input.trim() ? '#000' : G }} />
                    </button>
                  </div>

                  {listening && (
                    <motion.p
                      initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                      className="text-[11px] text-center mt-1.5"
                      style={{ color: 'rgba(255,32,64,0.7)' }}
                    >
                      🔴 Voice active — speak now, or tap mic to stop
                    </motion.p>
                  )}
                </div>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}