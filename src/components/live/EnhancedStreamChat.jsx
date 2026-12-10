import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { scanMessage } from '@/lib/wordFilter';
import { Send, AlertCircle, Shield, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import EmojiReactionBar from './EmojiReactionBar';
var OFFENSIVE_WORDS = ['spam', 'scam', 'hack', 'inappropriate', 'offensive', 'violence', 'hate', 'abuse', 'exploit', 'cheating'];
var SPAM_PATTERNS = [/(.)\1{5,}/g,
// 5+ repeated characters (aaaaaaa)
/(?:visit|click|buy|now|free\s+\$)[^\s]*/gi // spam keywords with context
];
function userHue(id = '') {
  var h = 0;
  for (var i = 0; i < id.length; i++) h = h * 31 + id.charCodeAt(i) & 0xffff;
  return h % 360;
}
var EMOTES = {
  ':)': '😊',
  ':(': '😢',
  ':D': '😄',
  ':O': '😲',
  'PogU': '🎉',
  'Kappa': '😏',
  'GG': '👏',
  'LUL': '😂',
  'FIRE': '🔥',
  'EZ': '💪'
};

// Stable per-user color derived from userId — same user always same hue
function userColor(uid = '') {
  var h = 0;
  for (var i = 0; i < uid.length; i++) h = h * 31 + uid.charCodeAt(i) & 0xffff;
  return `hsl(${h % 360}, 70%, 60%)`;
}
var BADGE_TYPES = {
  admin: {
    color: '#FF8C00',
    label: 'Admin',
    icon: '👑'
  },
  moderator: {
    color: '#6B5CF6',
    label: 'Mod',
    icon: '🛡️'
  },
  subscriber: {
    color: '#FFB800',
    label: 'Sub',
    icon: '⭐'
  },
  verified: {
    color: '#FFB800',
    label: 'VIP',
    icon: '✓'
  }
};
var filterMessage = function (text) {
  var filtered = text;

  // Check for offensive words
  OFFENSIVE_WORDS.forEach(function (word) {
    var regex = new RegExp(`\\b${word}\\b`, 'gi');
    filtered = filtered.replace(regex, '***');
  });

  // Check spam patterns
  SPAM_PATTERNS.forEach(function (pattern) {
    filtered = filtered.replace(pattern, '');
  });
  return filtered.trim();
};
// One alternation, longest key first. Word emotes (GG, LUL, FIRE) only match as
// standalone words so ordinary text like "FIREFOX" is never rewritten.
var EMOTE_ORDER = Object.keys(EMOTES).sort(function (a, b) {
  return b.length - a.length;
});
var EMOTE_RX = new RegExp(EMOTE_ORDER.map(function (k) {
  var esc = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return /^[A-Za-z]+$/.test(k) ? '\\b' + esc + '\\b' : esc;
}).join('|'), 'g');
var processEmotes = function (text) {
  if (!text) return text;
  return text.replace(EMOTE_RX, function (match) {
    return EMOTES[match] || match;
  });
};
var ChatMessage = function ({
  message,
  isOwn,
  flagged
}) {
  var badges = message.user_badges || [];
  var processedText = processEmotes(message.content);
  return <motion.div initial={{
    opacity: 0,
    y: 10
  }} animate={{
    opacity: 1,
    y: 0
  }} exit={{
    opacity: 0
  }} className={`flex gap-2 px-3 py-1.5 ${isOwn ? 'flex-row-reverse' : 'flex-row'}`}>
      {!isOwn && <div className="w-6 h-6 rounded-full flex-shrink-0" style={{
      background: `linear-gradient(135deg, ${message.user_color || '#FFB800'}, ${message.user_color || '#6B4423'})`
    }} />}
      <div className={`flex flex-col gap-1 ${isOwn ? 'items-end' : 'items-start'}`}>
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-bold text-white/70">{message.user_name}</span>
          {flagged && <span className="px-1.5 py-0.5 rounded text-[11px] font-bold" style={{
          background: 'rgba(255,140,0,0.2)',
          border: '1px solid rgba(255,140,0,0.45)',
          color: '#FF8C00'
        }} title="Flagged by the word filter">
              ⚠️
            </span>}
          {badges.map(function (badge) {
          var badgeInfo = BADGE_TYPES[badge];
          return badgeInfo ? <div key={badge} className="px-1.5 py-0.5 rounded text-[11px] font-bold text-white" style={{
            background: badgeInfo.color + '40',
            border: `1px solid ${badgeInfo.color}`
          }} title={badgeInfo.label}>
                {badgeInfo.icon}
              </div> : null;
        })}
        </div>
        <div className="rounded-lg px-2.5 py-1.5 text-[11px] leading-relaxed max-w-xs break-words" style={{
        background: isOwn ? 'rgba(255,184,0,0.15)' : 'rgba(255,255,255,0.05)',
        border: isOwn ? '1px solid rgba(255,184,0,0.3)' : '1px solid rgba(255,255,255,0.1)',
        color: 'rgba(255,255,255,0.9)'
      }}>
          {processedText}
        </div>
      </div>
    </motion.div>;
};
var HiddenMessage = function () {
  return <div className="mx-3 my-1 px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-[10px]" style={{
    background: 'rgba(255,32,64,0.1)',
    border: '1px dashed rgba(255,32,64,0.35)'
  }}>
    <Shield className="w-3 h-3 flex-shrink-0" style={{
      color: '#FF2040'
    }} />
    <span style={{
      color: 'rgba(255,255,255,0.35)'
    }}>Message hidden by the word filter</span>
  </div>;
};
var ModerationAlert = function ({
  message,
  onDismiss
}) {
  return <motion.div initial={{
    opacity: 0,
    y: -10
  }} animate={{
    opacity: 1,
    y: 0
  }} exit={{
    opacity: 0,
    y: -10
  }} className="mx-3 mb-2 p-2 rounded-lg flex items-center gap-2 text-[10px]" style={{
    background: 'rgba(255,32,64,0.15)',
    border: '1px solid rgba(255,32,64,0.3)'
  }}>
    <AlertCircle className="w-3 h-3 text-[#FF2040] flex-shrink-0" />
    <span className="text-red-300 flex-1">{message}</span>
    <button onClick={onDismiss} className="text-[#FF2040]/50 hover:text-[#FF2040] transition">
      ✕
    </button>
  </motion.div>;
};
export default function EnhancedStreamChat({
  roomId,
  userId,
  userName,
  userRole
}) {
  var [messages, setMessages] = useState([]);
  var [input, setInput] = useState('');
  var [loading, setLoading] = useState(false);
  var [modAlerts, setModAlerts] = useState([]);
  var messagesEndRef = useRef(null);
  var scrollBoxRef = useRef(null);
  var [scrolledUp, setScrolledUp] = useState(false);
  var unreadCount = useRef(0);
  var [unreadDisplay, setUnreadDisplay] = useState(0);
  var queryClient = useQueryClient();

  // Initial page of messages. The realtime subscription below is the live feed;
  // this refetch is only a slow safety net, so it no longer fights the stream.
  useQuery({
    queryKey: ['chat-messages', roomId],
    queryFn: async function () {
      var msgs = await base44.entities.Message.filter({
        room_id: roomId
      }, '-created_date', 50);
      var ordered = msgs.reverse();
      setMessages(function (prev) {
        var seen = {};
        ordered.forEach(function (m) {
          if (m.id) seen[m.id] = true;
        });
        var extra = prev.filter(function (m) {
          return m.id && !seen[m.id] && m.room_id === roomId;
        });
        return ordered.concat(extra).slice(-50);
      });
      return ordered;
    },
    refetchInterval: 10000,
    enabled: !!roomId
  });

  // The host's watched-word list drives live moderation for this room
  var {
    data: hostWords = []
  } = useQuery({
    queryKey: ['blocked-words-room', roomId],
    queryFn: async function () {
      var room = await base44.entities.Room.get(roomId);
      var hostId = room && room.host_id || room && room.created_by_id;
      if (!hostId) return [];
      return base44.entities.BlockedWord.filter({
        creator_id: hostId
      }, '-created_date', 200);
    },
    enabled: !!roomId,
    refetchInterval: 15000
  });

  // Subscribe to real-time messages
  useEffect(function () {
    var unsubscribe = base44.entities.Message.subscribe(function (event) {
      if (!event || !event.data) return;
      if (event.type === 'delete') {
        setMessages(function (prev) {
          return prev.filter(function (m) {
            return m.id !== event.id;
          });
        });
        return;
      }
      if (event.type !== 'create' || event.data.room_id !== roomId) return;
      setMessages(function (prev) {
        if (prev.some(function (m) { return m.id === event.data.id; })) return prev;
        return [...prev, event.data].slice(-50);
      });
    });
    return unsubscribe;
  }, [roomId]);

  // Auto-scroll to latest — but not if user has scrolled up to read history
  useEffect(function () {
    if (!scrolledUp) {
      unreadCount.current = 0;
      setUnreadDisplay(0);
      messagesEndRef.current && messagesEndRef.current.scrollIntoView({
        behavior: 'smooth'
      });
    } else {
      unreadCount.current++;
      setUnreadDisplay(unreadCount.current);
    }
  }, [messages, scrolledUp]);
  var sendMessageMutation = useMutation({
    mutationFn: async function (content) {
      var scan = scanMessage(content, hostWords);

      // A watched word set to "hide" — the message never reaches chat
      if (scan.shouldHide) {
        setModAlerts(function (prev) {
          return [...prev, `Blocked — "${scan.matched[0]}" is on the watch list`];
        });
        setTimeout(function () {
          setModAlerts(function (prev) {
            return prev.slice(1);
          });
        }, 3000);
        return null;
      }
      var filtered = filterMessage(content);

      // Check if moderation filtered the message significantly
      if (filtered.length < content.length * 0.5) {
        setModAlerts(function (prev) {
          return [...prev, 'Message filtered for spam/offensive content'];
        });
        setTimeout(function () {
          setModAlerts(function (prev) {
            return prev.slice(1);
          });
        }, 3000);
        return null;
      }
      return base44.entities.Message.create({
        room_id: roomId,
        user_id: userId,
        user_name: userName,
        content: filtered,
        user_color: userColor(userId),
        user_badges: userRole === 'admin' ? ['admin'] : userRole === 'moderator' ? ['moderator'] : []
      });
    },
    onError: function () {
      return toast.error('Message failed to send.');
    },
    onSuccess: function (data) {
      if (!data) return;
      // Show the sender's own message immediately, without waiting for the
      // realtime round-trip back to this client.
      setMessages(function (prev) {
        if (prev.some(function (m) { return m.id === data.id; })) return prev;
        return [...prev, data].slice(-50);
      });
      setInput('');
    }
  });
  var handleSend = function () {
    if (!input.trim()) return;
    setLoading(true);
    sendMessageMutation.mutate(input, {
      onSettled: function () {
        return setLoading(false);
      }
    });
  };
  var handleKeyDown = function (e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };
  return <div className="flex flex-col h-full" style={{
    background: 'rgba(3,3,10,0.8)',
    border: '1px solid rgba(255,255,255,0.08)'
  }}>
      {/* Header */}
      <div className="px-4 py-2 border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#FF8C00]" />
          <h3 className="text-xs font-bold uppercase tracking-wide text-white/70" style={{
          fontFamily: 'Barlow Condensed'
        }}>
            Live Chat
          </h3>
          <span className="text-[11px] text-white/40">({messages.length})</span>
          {(userRole === 'admin' || userRole === 'moderator') && <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full uppercase" style={{
          background: 'rgba(107,92,246,0.2)',
          color: '#6B5CF6',
          border: '1px solid rgba(107,92,246,0.35)'
        }}>MOD</span>}
        </div>
        <Shield className="w-3 h-3 text-[#00FF88]" title="Automated moderation active" />
      </div>

      {/* Moderation Alerts */}
      <AnimatePresence>
        {modAlerts.map(function (alert, i) {
        return <ModerationAlert key={i} message={alert} onDismiss={function () {
          return setModAlerts(function (prev) {
            return prev.filter(function (_, idx) {
              return idx !== i;
            });
          });
        }} />;
      })}
      </AnimatePresence>

      {/* Messages */}
      <div ref={scrollBoxRef} className="flex-1 overflow-y-auto space-y-1 px-2 py-2 min-h-0 relative" onScroll={function () {
      var el = scrollBoxRef.current;
      if (!el) return;
      var atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      setScrolledUp(!atBottom);
    }}>
        <AnimatePresence>
          {messages.map(function (msg, i) {
          var scan = scanMessage(msg.content, hostWords);
          var rowKey = msg.id || i;
          if (scan.shouldHide) return <HiddenMessage key={rowKey} />;
          return <ChatMessage key={rowKey} message={msg} isOwn={msg.user_id === userId} flagged={scan.matched.length > 0} />;
        })}
        </AnimatePresence>
        <div ref={messagesEndRef} />
      </div>

      {/* "Scroll to bottom" pill — shown when user has scrolled up */}
      {scrolledUp && <button onClick={function () {
      unreadCount.current = 0;
      setUnreadDisplay(0);
      setScrolledUp(false);
      messagesEndRef.current && messagesEndRef.current.scrollIntoView({
        behavior: 'smooth'
      });
    }} className="mx-auto mb-1 flex items-center gap-1 px-3 py-1 rounded-full text-[10px] font-bold uppercase transition-all" style={{
      background: 'rgba(255,184,0,0.18)',
      border: '1px solid rgba(255,184,0,0.35)',
      color: '#FFB800'
    }}>
          ↓ {unreadDisplay > 0 ? `${unreadDisplay} new` : 'Latest'}
        </button>}

      {/* Input */}
      <div className="px-2 py-2 border-t border-white/10 space-y-1.5">
        <div className="flex items-center justify-between px-1">
          <span className="text-[11px] text-white/40">
            Emotes: {Object.keys(EMOTES).slice(0, 5).join(' ')}...
          </span>
          {input.length > 160 && <span className="text-[10px] font-mono" style={{
          color: input.length > 190 ? '#FF4444' : '#FFB800'
        }}>
              {200 - input.length}
            </span>}
        </div>
        <div className="flex items-end gap-2">
          <input value={input} onChange={function (e) {
          return setInput(e.target.value);
        }} onKeyDown={handleKeyDown} placeholder="Say something... :)" maxLength={200} className="flex-1 bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-[11px] outline-none placeholder:text-white/25" style={{
          color: 'rgba(255,255,255,0.9)'
        }} />
          <button onClick={handleSend} disabled={!input.trim() || loading} className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-all active:scale-90 disabled:opacity-30" style={{
          background: input.trim() ? '#FFB800' : 'rgba(255,184,0,0.15)',
          border: '1px solid rgba(255,184,0,0.3)'
        }}>
            <Send className="w-3.5 h-3.5" style={{
            color: input.trim() ? '#000' : '#FFB800'
          }} />
          </button>
        </div>
      </div>
      <EmojiReactionBar roomId={roomId} userId={userId} userName={userName} />
    </div>;
}