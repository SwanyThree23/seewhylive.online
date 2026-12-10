import React, { useState, useEffect, useRef, useCallback } from 'react';
import { MobileSelect } from '@/components/ui/MobileSelect';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'framer-motion';
import { Send, Pin, Trash2, Reply, Smile, Sliders, ChevronDown, X, Languages, Shield } from 'lucide-react';
import { Drawer } from 'vaul';
var EMOJIS = ['😂', '❤️', '🔥', '👏', '😮', '🎉', '💯', '🤩', '😍', '💪', '🙏', '👀', '✨', '🎶', '😭', '🤣', '😊', '🥳', '💰', '⭐'];
var LANGUAGES = [{
  code: 'es',
  label: 'Español',
  flag: '🇪🇸'
}, {
  code: 'fr',
  label: 'Français',
  flag: '🇫🇷'
}, {
  code: 'pt',
  label: 'Português',
  flag: '🇧🇷'
}, {
  code: 'de',
  label: 'Deutsch',
  flag: '🇩🇪'
}, {
  code: 'ar',
  label: 'العربية',
  flag: '🇸🇦'
}, {
  code: 'zh',
  label: '中文',
  flag: '🇨🇳'
}, {
  code: 'hi',
  label: 'हिन्दी',
  flag: '🇮🇳'
}, {
  code: 'ja',
  label: '日本語',
  flag: '🇯🇵'
}, {
  code: 'ko',
  label: '한국어',
  flag: '🇰🇷'
}, {
  code: 'ru',
  label: 'Русский',
  flag: '🇷🇺'
}, {
  code: 'sw',
  label: 'Kiswahili',
  flag: '🇰🇪'
}, {
  code: 'it',
  label: 'Italiano',
  flag: '🇮🇹'
}, {
  code: 'tr',
  label: 'Türkçe',
  flag: '🇹🇷'
}, {
  code: 'vi',
  label: 'Tiếng Việt',
  flag: '🇻🇳'
}, {
  code: 'th',
  label: 'ภาษาไทย',
  flag: '🇹🇭'
}, {
  code: 'pl',
  label: 'Polski',
  flag: '🇵🇱'
}, {
  code: 'nl',
  label: 'Nederlands',
  flag: '🇳🇱'
}, {
  code: 'id',
  label: 'Bahasa',
  flag: '🇮🇩'
}, {
  code: 'el',
  label: 'Ελληνικά',
  flag: '🇬🇷'
}, {
  code: 'ro',
  label: 'Română',
  flag: '🇷🇴'
}, {
  code: 'uk',
  label: 'Українська',
  flag: '🇺🇦'
}];

// ── Guardian AI moderation ────────────────────────────────────────────────
var OFFENSIVE = ['spam', 'scam', 'hack', 'inappropriate', 'offensive', 'violence', 'hate', 'abuse', 'exploit', 'racist', 'sexist', 'harassment', 'doxx', 'doxxing', 'swat', 'threat', 'kill', 'bomb'];
var SPAM_RX = [/(.)\1{6,}/g, /(?:visit|click|buy|now|free\s*\$)[^\s]*/gi, /https?:\/\/(?!(?:youtube|youtu\.be|twitch\.tv|seewhylive\.online|app\.seewhylive\.online))[^\s]+/gi, /\b(?:dm\s*me|follow\s*me|check\s*bio|link\s*in\s*bio)\b/gi];
var EMOTES = {
  ':)': '😊',
  ':(': '😢',
  ':D': '😄',
  ':O': '😲',
  ':P': '😛',
  ':/': '😕',
  ';)': '😉',
  'B)': '😎',
  'PogU': '🎉',
  'Pog': '😲',
  'OMEGALUL': '😂',
  'Kappa': '😏',
  'GG': '👏',
  'LUL': '😂',
  'FIRE': '🔥',
  'EZ': '💪',
  'HYPE': '🙌',
  'W': '🏆',
  'L': '😬',
  'RIP': '🪦',
  'GOAT': '🐐',
  'BASED': '💯',
  'FROG': '🐸',
  'COPIUM': '🤡',
  'MonkaS': '😰',
  'PepeLaugh': '😆'
};
function guardianFilter(text) {
  var out = text;
  OFFENSIVE.forEach(function (w) {
    out = out.replace(new RegExp(`\\b${w}\\b`, 'gi'), '***');
  });
  SPAM_RX.forEach(function (rx) {
    out = out.replace(rx, '');
  });
  return out.trim();
}
// Word emotes (GG, LUL, W) only match as standalone words so ordinary text is
// never rewritten, and ":/" never eats the "//" inside a posted URL.
var EMOTE_ORDER = Object.keys(EMOTES).sort(function (a, b) {
  return b.length - a.length;
});
var EMOTE_RX = new RegExp(EMOTE_ORDER.map(function (k) {
  var esc = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (k === ':/') return ':/(?![/\\w])';
  if (/^[A-Za-z]+$/.test(k)) return '\\b' + esc + '\\b';
  return esc;
}).join('|'), 'g');
function processEmotes(text) {
  if (!text) return text;
  return text.replace(EMOTE_RX, function (match) {
    return EMOTES[match] || match;
  });
}
function userColor(uid = '') {
  var h = 0;
  for (var i = 0; i < uid.length; i++) h = h * 31 + uid.charCodeAt(i) & 0xffff;
  return `hsl(${h % 360}, 65%, 62%)`;
}

// In-memory translation cache keyed by "text|lang" to avoid redundant API calls
var _translationCache = new Map();
async function translateText(text, targetLang) {
  var key = `${text}|${targetLang}`;
  if (_translationCache.has(key)) return _translationCache.get(key);
  try {
    var res = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.slice(0, 500))}&langpair=en|${targetLang}`);
    if (!res.ok) return null;
    var data = await res.json();
    var result = data.responseData && data.responseData.translatedText || null;
    if (result) _translationCache.set(key, result);
    return result;
  } catch {
    return null;
  }
}
var REACTION_EMOJIS = ['❤️', '🔥', '😂', '😮', '👏', '💯'];
function getReactionKey(msgId) {
  return `rxn_${msgId}`;
}
var MSG_BG = {
  poll: {
    background: 'rgba(0,255,136,0.15)'
  }
};
var MSG_STYLES = {
  regular: '',
  tip: 'border-l-2 border-[#FFB800] bg-[#FFB800]/8',
  subscription: 'border-l-2 border-[#FFB800] bg-[#FF1564]/15',
  moderation: 'border-l-2 border-red-600 bg-red-900/15',
  qa: 'border-l-2 border-blue-500 bg-blue-900/15',
  poll: 'border-l-2 border-green-500',
  cohost: 'border-l-2 border-[#FFB800] bg-[#FFB800]/8'
};
function MessageBadge({
  type
}) {
  var badges = {
    tip: <span className="text-[11px] bg-[#FFB800] text-black px-1 py-0.5 rounded font-black">💰 TIP</span>,
    subscription: <span className="text-[11px] bg-[#FF1564] text-[#FFB800] px-1 py-0.5 rounded font-black">⭐ SUB</span>,
    moderation: <span className="text-[11px] bg-red-700 text-white px-1 py-0.5 rounded font-black">🚫 SYS</span>,
    qa: <span className="text-[11px] bg-blue-700 text-white px-1 py-0.5 rounded font-black">❓ Q&A</span>,
    poll: <span className="text-[11px] px-1 py-0.5 rounded font-black" style={{
      background: 'rgba(0,255,136,0.15)',
      color: '#00FF88'
    }}>📊 POLL</span>,
    cohost: <span className="text-[11px] bg-[#FFB800]/80 text-black px-1 py-0.5 rounded font-black">🤖 AI</span>
  };
  return badges[type] || null;
}
export default function UnifiedChat({
  roomId,
  currentUser,
  isHost
}) {
  var [messages, setMessages] = useState([]);
  var [input, setInput] = useState('');
  var [pinnedMsg, setPinnedMsg] = useState(null);
  var [slowMode, setSlowMode] = useState(false);
  var [slowInterval, setSlowInterval] = useState(5);
  var [subOnly, setSubOnly] = useState(false);
  var [showControls, setShowControls] = useState(false);
  var [showEmojiPicker, setShowEmojiPicker] = useState(false);
  var [replyTo, setReplyTo] = useState(null);
  var [msgPerMin, setMsgPerMin] = useState(0);
  var [activeChatters, setActiveChatters] = useState(0);
  var [lastSentAt, setLastSentAt] = useState(0);
  var [translateLang, setTranslateLang] = useState(function () {
    try {
      return localStorage.getItem('chat_translate_lang') || null;
    } catch {
      return null;
    }
  });
  var [translationMap, setTranslationMap] = useState({});
  var [langSheetOpen, setLangSheetOpen] = useState(false);
  var [reactions, setReactions] = useState({}); // { [msgId]: { [emoji]: count } }
  var [reactionPickerFor, setReactionPickerFor] = useState(null);
  var [searchQuery, setSearchQuery] = useState('');
  var [showSearch, setShowSearch] = useState(false);
  var bottomRef = useRef(null);
  var textareaRef = useRef(null);
  var qc = useQueryClient();
  var {
    data: rawMessages = []
  } = useQuery({
    queryKey: ['chat-messages', roomId],
    queryFn: function () {
      return base44.entities.Message.filter({
        room_id: roomId
      }, 'created_date', 100);
    },
    enabled: !!roomId
  });
  // Merge the server page with whatever the realtime stream already delivered,
  // so a refetch never drops a message that just arrived on screen.
  useEffect(function () {
    setMessages(function (prev) {
      var seen = {};
      var merged = [];
      rawMessages.forEach(function (m) {
        if (!m.id || seen[m.id]) return;
        seen[m.id] = true;
        merged.push(m);
      });
      prev.forEach(function (m) {
        if (!m.id || seen[m.id] || (m.room_id && m.room_id !== roomId)) return;
        seen[m.id] = true;
        merged.push(m);
      });
      merged.sort(function (a, b) {
        return new Date(a.created_date || 0) - new Date(b.created_date || 0);
      });
      return merged.slice(-200);
    });
  }, [rawMessages, roomId]);
  useEffect(function () {
    if (!roomId) return;
    var unsub = base44.entities.Message.subscribe(function (event) {
      if (event.data && event.data.room_id !== roomId) return;
      if (event.type === 'create') {
        setMessages(function (prev) {
          if (prev.some(function (m) { return m.id === event.data.id; })) return prev;
          var next = [...prev.slice(-199), event.data];
          setActiveChatters(new Set(next.map(function (m) {
            return m.user_id;
          })).size);
          return next;
        });
      } else if (event.type === 'delete') {
        setMessages(function (prev) {
          return prev.filter(function (m) {
            return m.id !== event.id;
          });
        });
      }
    });
    return unsub;
  }, [roomId]);
  useEffect(function () {
    bottomRef.current && bottomRef.current.scrollIntoView({
      behavior: 'smooth'
    });
  }, [messages]);

  // Auto-translate new messages when a target language is selected
  useEffect(function () {
    if (!translateLang) return;
    var cancelled = false;
    var pending = messages.filter(function (m) {
      return !translationMap[m.id] && m.content && m.message_type !== 'moderation';
    });
    // Translate up to 20 pending messages per tick
    pending.slice(-20).forEach(async function (msg) {
      var translated = await translateText(msg.content, translateLang);
      if (!cancelled && translated && translated.toLowerCase() !== msg.content.toLowerCase()) {
        setTranslationMap(function (prev) {
          return {
            ...prev,
            [msg.id]: translated
          };
        });
      }
    });
    return function () {
      cancelled = true;
    };
  }, [messages, translateLang]);
  useEffect(function () {
    var recent = messages.filter(function (m) {
      return Date.now() - new Date(m.created_date).getTime() < 60000;
    });
    setMsgPerMin(recent.length);
  }, [messages]);
  var sendMutation = useMutation({
    mutationFn: function (data) {
      return base44.entities.Message.create(data);
    },
    // Show the sender's own message the instant it is saved — never wait on the
    // realtime round-trip.
    onSuccess: function (created) {
      if (!created || !created.id) return;
      setMessages(function (prev) {
        if (prev.some(function (m) { return m.id === created.id; })) return prev;
        return [...prev.slice(-199), created];
      });
    },
    onError: function () {
      return toast.error('Failed to send message.');
    }
  });
  var deleteMutation = useMutation({
    mutationFn: function (id) {
      return base44.entities.Message.delete(id);
    },
    onError: function () {
      return toast.error('Failed to delete message.');
    },
    onSuccess: function () {
      return qc.invalidateQueries({
        queryKey: ['chat-messages', roomId]
      });
    }
  });
  var sendMessage = useCallback(function () {
    var trimmed = input.trim();
    if (!trimmed || !currentUser) return;
    if (subOnly && !isHost) {
      toast.error('Subscriber-only mode — become a subscriber to chat');
      return;
    }
    if (slowMode && Date.now() - lastSentAt < slowInterval * 1000) return;
    var withEmotes = processEmotes(trimmed);
    var filtered = guardianFilter(withEmotes);
    if (!filtered) {
      toast.error('Message blocked by Guardian AI');
      return;
    }
    sendMutation.mutate({
      room_id: roomId,
      user_id: currentUser.id,
      user_name: currentUser.full_name || currentUser.email,
      content: replyTo ? `@${replyTo.user_name}: ${filtered}` : filtered,
      message_type: 'regular',
      reply_to_id: replyTo && replyTo.id
    });
    setInput('');
    setReplyTo(null);
    setLastSentAt(Date.now());
    textareaRef.current && textareaRef.current.focus();
  }, [input, currentUser, roomId, slowMode, slowInterval, lastSentAt, replyTo, subOnly, isHost]);
  var clearChat = function () {
    if (window.confirm('Clear all chat messages?')) {
      messages.forEach(function (m) {
        return deleteMutation.mutate(m.id);
      });
    }
  };
  var addReaction = function (msgId, emoji) {
    setReactions(function (prev) {
      var cur = prev[msgId] || {};
      return {
        ...prev,
        [msgId]: {
          ...cur,
          [emoji]: (cur[emoji] || 0) + 1
        }
      };
    });
    setReactionPickerFor(null);
  };
  var displayedMessages = searchQuery.trim() ? messages.filter(function (m) {
    return m.content && m.content.toLowerCase().includes(searchQuery.toLowerCase());
  }) : messages;
  var activeLang = LANGUAGES.find(function (l) {
    return l.code === translateLang;
  });
  return <div className="flex flex-col h-full" style={{
    background: 'rgba(3,3,10,0.97)'
  }}>

      {/* Guardian AI badge + search */}
      <div className="flex items-center gap-1.5 px-3 pt-2 pb-1.5" style={{
      borderBottom: '1px solid rgba(255,255,255,0.04)'
    }}>
        <Shield className="w-2.5 h-2.5 text-[#00FF88]" />
        <span className="text-[9px] font-black uppercase tracking-wider flex-1" style={{
        color: 'rgba(0,255,136,0.6)',
        fontFamily: 'Barlow Condensed, sans-serif'
      }}>
          Guardian AI active · {messages.length} msgs
        </span>
        <button onClick={function () {
        setShowSearch(function (s) {
          return !s;
        });
        if (showSearch) setSearchQuery('');
      }} className="text-[10px] px-2 py-0.5 rounded-lg transition-all" style={{
        color: showSearch ? '#FFB800' : 'rgba(255,255,255,0.3)',
        background: showSearch ? 'rgba(255,184,0,0.1)' : 'transparent',
        border: `1px solid ${showSearch ? 'rgba(255,184,0,0.3)' : 'rgba(255,255,255,0.08)'}`
      }}>
          🔍
        </button>
      </div>

      {/* Search bar */}
      <AnimatePresence>
        {showSearch && <motion.div initial={{
        height: 0,
        opacity: 0
      }} animate={{
        height: 'auto',
        opacity: 1
      }} exit={{
        height: 0,
        opacity: 0
      }} className="overflow-hidden">
            <div className="px-3 py-2" style={{
          borderBottom: '1px solid rgba(255,255,255,0.04)'
        }}>
              <input autoFocus type="text" value={searchQuery} onChange={function (e) {
            return setSearchQuery(e.target.value);
          }} placeholder="Search messages..." className="w-full rounded-lg px-3 py-1.5 text-xs text-white outline-none" style={{
            background: 'rgba(255,255,255,0.06)',
            border: '1px solid rgba(255,255,255,0.1)'
          }} />
              {searchQuery && <p className="text-[9px] mt-1" style={{
            color: 'rgba(255,255,255,0.3)'
          }}>{displayedMessages.length} result{displayedMessages.length !== 1 ? 's' : ''}</p>}
            </div>
          </motion.div>}
      </AnimatePresence>

      {/* Host controls toggle */}
      {isHost && <div className="px-3 pt-2 pb-1" style={{
      borderBottom: '1px solid rgba(255,255,255,0.05)'
    }}>
          <button onClick={function () {
        return setShowControls(!showControls);
      }} className="flex items-center gap-1.5 text-[10px] transition-colors" style={{
        color: showControls ? '#FFB800' : 'rgba(255,184,0,0.5)'
      }}>
            <Sliders className="w-3 h-3" /> Controls
            <ChevronDown className={`w-3 h-3 transition-transform ${showControls ? 'rotate-180' : ''}`} />
          </button>
          <AnimatePresence>
            {showControls && <motion.div initial={{
          height: 0,
          opacity: 0
        }} animate={{
          height: 'auto',
          opacity: 1
        }} exit={{
          height: 0,
          opacity: 0
        }} className="overflow-hidden mt-2 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-white/50">Slow Mode</span>
                    {slowMode && <MobileSelect value={String(slowInterval)} onChange={function (v) {
                return setSlowInterval(Number(v));
              }} options={[3, 5, 10, 30].map(function (s) {
                return {
                  value: String(s),
                  label: `${s}s`
                };
              })} placeholder="Interval" />}
                  </div>
                  <div onClick={function () {
              return setSlowMode(!slowMode);
            }} style={{
              width: 40,
              height: 22,
              borderRadius: 99,
              background: slowMode ? '#FF1564' : 'rgba(255,255,255,0.1)',
              position: 'relative',
              cursor: 'pointer',
              transition: 'background 0.2s',
              flexShrink: 0
            }}>
                    <div style={{
                position: 'absolute',
                top: 3,
                left: slowMode ? 21 : 3,
                width: 16,
                height: 16,
                borderRadius: '50%',
                background: '#fff',
                transition: 'left 0.2s'
              }} />
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-white/50">Subs Only</span>
                  <div onClick={function () {
              return setSubOnly(!subOnly);
            }} style={{
              width: 40,
              height: 22,
              borderRadius: 99,
              background: subOnly ? '#FFB800' : 'rgba(255,255,255,0.1)',
              position: 'relative',
              cursor: 'pointer',
              transition: 'background 0.2s',
              flexShrink: 0
            }}>
                    <div style={{
                position: 'absolute',
                top: 3,
                left: subOnly ? 21 : 3,
                width: 16,
                height: 16,
                borderRadius: '50%',
                background: '#fff',
                transition: 'left 0.2s'
              }} />
                  </div>
                </div>
                <button onClick={clearChat} className="w-full text-[10px] py-1.5 rounded-lg text-[#FF2040] flex items-center justify-center gap-1" style={{
            border: '1px solid rgba(255,32,64,0.2)',
            background: 'rgba(255,32,64,0.05)'
          }}>
                  <Trash2 className="w-3 h-3" /> Clear Chat
                </button>
              </motion.div>}
          </AnimatePresence>
        </div>}

      {/* Pinned */}
      <AnimatePresence>
        {pinnedMsg && <motion.div initial={{
        height: 0
      }} animate={{
        height: 'auto'
      }} exit={{
        height: 0
      }} className="overflow-hidden">
            <div className="mx-3 my-1 px-3 py-2 rounded-xl flex items-start gap-2" style={{
          background: 'rgba(255,184,0,0.08)',
          border: '1px solid rgba(255,184,0,0.2)'
        }}>
              <Pin className="w-3 h-3 mt-0.5 shrink-0 text-[#FFB800]" />
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-bold mb-0.5" style={{
              color: '#FFB800'
            }}>Pinned</p>
                <p className="text-xs text-white/75 line-clamp-2">{pinnedMsg.content}</p>
              </div>
              {isHost && <button onClick={function () {
            return setPinnedMsg(null);
          }} className="text-white/30 hover:text-white shrink-0">
                  <X className="w-3 h-3" />
                </button>}
            </div>
          </motion.div>}
      </AnimatePresence>

      {/* Messages feed */}
      <div className="flex-1 overflow-y-auto px-2 py-2 space-y-0.5" style={{
      overscrollBehavior: 'contain',
      WebkitOverflowScrolling: 'touch'
    }} onClick={function () {
      return setReactionPickerFor(null);
    }}>
        <AnimatePresence initial={false}>
          {displayedMessages.map(function (msg) {
          return <motion.div key={msg.id} initial={{
            opacity: 0,
            y: 6
          }} animate={{
            opacity: 1,
            y: 0
          }} exit={{
            opacity: 0,
            height: 0
          }} transition={{
            duration: 0.12
          }} className={`group px-2 py-1.5 rounded-lg ${MSG_STYLES[msg.message_type || 'regular']}`} style={MSG_BG[msg.message_type] || undefined}>
              <div className="flex items-start gap-2">
                {/* Avatar dot */}
                <div className="w-5 h-5 rounded-full shrink-0 flex items-center justify-center text-[11px] font-black mt-0.5" style={{
                background: msg.user_id === (currentUser && currentUser.id) ? 'rgba(255,184,0,0.2)' : 'rgba(255,184,0,0.15)',
                color: msg.user_id === (currentUser && currentUser.id) ? '#FFB800' : '#FFB800'
              }}>
                  {(msg.user_name || '?').charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-bold" style={{
                    color: msg.user_id === (currentUser && currentUser.id) ? '#FFB800' : userColor(msg.user_id)
                  }}>
                      {msg.user_name}
                    </span>
                    <MessageBadge type={msg.message_type} />
                    {msg.message_type === 'tip' && msg.tip_amount && <span className="text-xs font-black text-[#FFB800]">${msg.tip_amount}</span>}
                  </div>
                  <p className="text-xs text-white/80 break-words leading-relaxed mt-0.5">{msg.content}</p>
                  {translateLang && translationMap[msg.id] && <p className="text-xs italic break-words leading-relaxed mt-0.5" style={{
                  color: 'rgba(0,255,136,0.7)'
                }}>
                      {activeLang && activeLang.flag} {translationMap[msg.id]}
                    </p>}
                  {/* Reactions display */}
                  {reactions[msg.id] && Object.keys(reactions[msg.id]).length > 0 && <div className="flex flex-wrap gap-1 mt-1">
                      {Object.entries(reactions[msg.id]).map(function ([emoji, count]) {
                    return <button key={emoji} onClick={function () {
                      return addReaction(msg.id, emoji);
                    }} className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[11px] transition-all active:scale-90" style={{
                      background: 'rgba(255,184,0,0.1)',
                      border: '1px solid rgba(255,184,0,0.2)',
                      color: 'rgba(255,255,255,0.7)'
                    }}>
                          {emoji} <span style={{
                        color: 'rgba(255,255,255,0.5)',
                        fontSize: 9
                      }}>{count}</span>
                        </button>;
                  })}
                    </div>}
                  {/* Reaction picker popup */}
                  {reactionPickerFor === msg.id && <div className="flex gap-1 mt-1 p-1.5 rounded-xl z-20" style={{
                  background: '#03030A',
                  border: '1px solid rgba(255,184,0,0.2)',
                  width: 'fit-content'
                }} onClick={function (e) {
                  return e.stopPropagation();
                }}>
                      {REACTION_EMOJIS.map(function (e) {
                    return <button key={e} onClick={function () {
                      return addReaction(msg.id, e);
                    }} className="text-base rounded-lg p-1 active:scale-90 transition-transform hover:bg-white/5">
                          {e}
                        </button>;
                  })}
                    </div>}
                </div>
                {/* Touch-friendly actions */}
                <div className="flex flex-col gap-1 shrink-0 opacity-0 group-hover:opacity-100 active:opacity-100 transition-opacity">
                  <button onClick={function () {
                  return setReplyTo(msg);
                }} className="w-7 h-7 rounded-lg flex items-center justify-center" style={{
                  background: 'rgba(255,255,255,0.06)'
                }}>
                    <Reply className="w-3 h-3 text-white/50" />
                  </button>
                  <button onClick={function (e) {
                  e.stopPropagation();
                  setReactionPickerFor(reactionPickerFor === msg.id ? null : msg.id);
                }} className="w-7 h-7 rounded-lg flex items-center justify-center text-[13px]" style={{
                  background: 'rgba(255,255,255,0.06)'
                }}>
                    😊
                  </button>
                </div>
              </div>
            </motion.div>;
        })}
        </AnimatePresence>
        <div ref={bottomRef} />
      </div>

      {/* Reply preview */}
      <AnimatePresence>
        {replyTo && <motion.div initial={{
        height: 0
      }} animate={{
        height: 'auto'
      }} exit={{
        height: 0
      }} className="overflow-hidden">
            <div className="mx-3 mb-1 px-3 py-1.5 rounded-xl flex items-center gap-2" style={{
          background: 'rgba(255,255,255,0.05)',
          border: '1px solid rgba(255,255,255,0.08)'
        }}>
              <Reply className="w-3 h-3 text-white/40 shrink-0" />
              <p className="text-[10px] text-white/50 flex-1 truncate">
                Replying to <strong className="text-white/70">{replyTo.user_name}</strong>: {replyTo.content}
              </p>
              <button onClick={function () {
            return setReplyTo(null);
          }} className="text-white/30 hover:text-white shrink-0">
                <X className="w-3 h-3" />
              </button>
            </div>
          </motion.div>}
      </AnimatePresence>

      {/* Emoji picker */}
      <AnimatePresence>
        {showEmojiPicker && <motion.div initial={{
        opacity: 0,
        y: 10,
        scale: 0.95
      }} animate={{
        opacity: 1,
        y: 0,
        scale: 1
      }} exit={{
        opacity: 0,
        y: 10
      }} className="mx-3 mb-1 rounded-2xl p-3 grid grid-cols-5 gap-2 z-20" style={{
        background: '#03030A',
        border: '1px solid rgba(255,184,0,0.2)'
      }}>
            {EMOJIS.map(function (e) {
          return <button key={e} onClick={function () {
            setInput(function (prev) {
              return prev + e;
            });
            setShowEmojiPicker(false);
          }} className="text-xl text-center py-1 rounded-lg active:scale-90 transition-transform hover:bg-white/5">
                {e}
              </button>;
        })}
          </motion.div>}
      </AnimatePresence>

      {/* Input — keyboard-safe with safe-area padding */}
      <div className="px-3 pb-3 pt-2" style={{
      borderTop: '1px solid rgba(255,255,255,0.05)'
    }}>
        <div className="flex gap-2 items-end">
          {/* Emoji toggle */}
          <button onClick={function () {
          return setShowEmojiPicker(!showEmojiPicker);
        }} className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-all active:scale-90" style={{
          background: showEmojiPicker ? 'rgba(255,184,0,0.15)' : 'rgba(255,255,255,0.05)',
          border: '1px solid rgba(255,255,255,0.08)'
        }}>
            <Smile className="w-4 h-4" style={{
            color: showEmojiPicker ? '#FFB800' : 'rgba(255,255,255,0.4)'
          }} />
          </button>

          {/* Language translate toggle */}
          <button onClick={function () {
          return setLangSheetOpen(true);
        }} className="rounded-xl flex items-center justify-center shrink-0 transition-all active:scale-90" title={translateLang ? `Translating to ${activeLang && activeLang.label}` : 'Translate chat'} style={{
          background: translateLang ? 'rgba(0,255,136,0.15)' : 'rgba(255,255,255,0.05)',
          border: `1px solid ${translateLang ? 'rgba(0,255,136,0.4)' : 'rgba(255,255,255,0.08)'}`,
          width: translateLang ? 'auto' : 40,
          height: 40,
          padding: translateLang ? '0 10px' : 0,
          gap: 4
        }}>
            {translateLang ? <>
                <span className="text-base leading-none">{activeLang && activeLang.flag}</span>
                <span className="text-[10px] font-bold" style={{
              color: '#00FF88'
            }}>{((activeLang && activeLang.label) || '').split(' ')[0]}</span>
              </> : <Languages className="w-4 h-4" style={{
            color: 'rgba(255,255,255,0.4)'
          }} />}
          </button>

          <div className="flex-1 relative">
            <textarea ref={textareaRef} value={input} onChange={function (e) {
            return setInput(e.target.value.slice(0, 300));
          }} onKeyDown={function (e) {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              sendMessage();
            }
          }} rows={1} placeholder={replyTo ? `Reply to ${replyTo.user_name}...` : 'Say something...'} className="w-full rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-white/25 outline-none resize-none" style={{
            minHeight: 40,
            maxHeight: 96,
            background: 'rgba(255,255,255,0.06)',
            border: '1px solid rgba(255,255,255,0.1)',
            fontSize: 14,
            lineHeight: '1.4'
          }} />
          </div>

          <button onClick={sendMessage} disabled={!input.trim()} className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-all active:scale-90 disabled:opacity-30" style={{
          background: input.trim() ? '#FFB800' : 'rgba(255,184,0,0.15)'
        }}>
            <Send className="w-4 h-4" style={{
            color: input.trim() ? '#000' : '#FFB800'
          }} />
          </button>
        </div>

        {isHost && <div className="flex items-center gap-3 mt-1.5 text-[11px]" style={{
        color: 'rgba(255,255,255,0.25)'
      }}>
            <span>{msgPerMin} msg/min</span>
            <span>{activeChatters} chatters</span>
          </div>}
      </div>

      {/* Language picker — vaul bottom sheet */}
      <Drawer.Root open={langSheetOpen} onOpenChange={setLangSheetOpen}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-[190]" style={{
          background: 'rgba(0,0,0,0.6)'
        }} />
          <Drawer.Content className="fixed bottom-0 left-0 right-0 z-[200] rounded-t-2xl pb-8" style={{
          background: '#0D1022',
          border: '1px solid rgba(255,184,0,0.18)',
          maxHeight: '80vh',
          overflowY: 'auto'
        }}>
            <Drawer.Handle className="mx-auto mt-3 mb-4 w-10 h-1 rounded-full bg-white/15" />
            <div className="px-4 pb-4 space-y-2">
              <p className="text-sm font-black text-white mb-3" style={{
              fontFamily: 'Barlow Condensed, sans-serif',
              letterSpacing: '0.08em'
            }}>
                Translate Chat <span className="text-white/30 font-normal text-xs">— {LANGUAGES.length} languages · powered by MyMemory</span>
              </p>

              {/* Off option */}
              <button onClick={function () {
              setTranslateLang(null);
              setTranslationMap({});
              setLangSheetOpen(false);
              try {
                localStorage.setItem('chat_translate_lang', '');
              } catch {}
            }} className="w-full flex items-center gap-3 p-3 rounded-xl text-left transition-all" style={{
              background: !translateLang ? 'rgba(255,184,0,0.1)' : 'rgba(255,255,255,0.04)',
              border: `1px solid ${!translateLang ? '#FFB800' : 'rgba(255,255,255,0.08)'}`
            }}>
                <span className="text-xl">🌐</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-white">Original (no translation)</p>
                  <p className="text-[11px] text-white/40">Show messages as sent</p>
                </div>
                {!translateLang && <div className="w-2 h-2 rounded-full bg-[#FFB800] shrink-0" />}
              </button>

              {/* Language options */}
              {LANGUAGES.map(function (lang) {
              return <button key={lang.code} onClick={function () {
                setTranslateLang(lang.code);
                setTranslationMap({});
                setLangSheetOpen(false);
                try {
                  localStorage.setItem('chat_translate_lang', lang.code);
                } catch {}
              }} className="w-full flex items-center gap-3 p-3 rounded-xl text-left transition-all" style={{
                background: translateLang === lang.code ? 'rgba(0,255,136,0.1)' : 'rgba(255,255,255,0.04)',
                border: `1px solid ${translateLang === lang.code ? '#00FF88' : 'rgba(255,255,255,0.08)'}`
              }}>
                  <span className="text-xl">{lang.flag}</span>
                  <p className="text-sm font-bold text-white flex-1">{lang.label}</p>
                  {translateLang === lang.code && <div className="w-2 h-2 rounded-full bg-[#00FF88] shrink-0" />}
                </button>;
            })}
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </div>;
}