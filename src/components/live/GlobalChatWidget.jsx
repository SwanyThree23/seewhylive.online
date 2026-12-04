import React, { useState, useEffect, useRef, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'framer-motion';
import { MessageSquare, X, Send, Smile, Globe, ChevronDown, Minimize2 } from 'lucide-react';
var EMOJIS = ['😂', '❤️', '🔥', '👏', '😮', '🎉', '💯', '🤩', '🙏', '💪', '✨', '🎶'];
var LANGUAGES = [{
  code: 'en',
  label: 'English',
  flag: '🇺🇸'
}, {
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
}];
var GLOBAL_ROOM = 'global-chat';
export default function GlobalChatWidget() {
  var [open, setOpen] = useState(false);
  var [minimized, setMinimized] = useState(false);
  var [messages, setMessages] = useState([]);
  var [input, setInput] = useState('');
  var [lang, setLang] = useState(function () {
    try {
      return localStorage.getItem('gcw_lang') || 'en';
    } catch {
      return 'en';
    }
  });
  var [showLangPicker, setShowLangPicker] = useState(false);
  var [showEmoji, setShowEmoji] = useState(false);
  var [translating, setTranslating] = useState(false);
  var [unread, setUnread] = useState(0);
  var bottomRef = useRef(null);
  var inputRef = useRef(null);
  var {
    data: user
  } = useQuery({
    queryKey: ['currentUser'],
    queryFn: function () {
      return base44.auth.me();
    }
  });

  // No `= []` default on rawMessages: a fresh array each render would re-trigger
  // the sync effect below on every render (React's "maximum update depth exceeded").
  var {
    data: rawMessages
  } = useQuery({
    queryKey: ['global-chat'],
    queryFn: function () {
      return base44.entities.Message.filter({
        room_id: GLOBAL_ROOM
      }, 'created_date', 50);
    },
    refetchInterval: open ? 8000 : false
  });
  useEffect(function () {
    setMessages((rawMessages || []).slice(-100));
  }, [rawMessages]);
  useEffect(function () {
    var unsub = base44.entities.Message.subscribe(function (event) {
      if (event.data && event.data.room_id !== GLOBAL_ROOM) return;
      if (event.type === 'create') {
        setMessages(function (prev) {
          return [...prev.slice(-99), event.data];
        });
        if (!open) setUnread(function (u) {
          return u + 1;
        });
      }
    });
    return unsub;
  }, [open]);
  useEffect(function () {
    if (open) {
      setUnread(0);
      setTimeout(function () {
        return bottomRef.current && bottomRef.current.scrollIntoView({
          behavior: 'smooth'
        });
      }, 100);
    }
  }, [open, messages]);
  var sendMutation = useMutation({
    mutationFn: function (data) {
      return base44.entities.Message.create(data);
    },
    onError: function () {
      return toast.error('Failed to send message.');
    }
  });
  var sendMessage = useCallback(async function () {
    var trimmed = input.trim();
    if (!trimmed || !user) return;
    var finalContent = trimmed;
    // Auto-translate non-English messages
    if (lang !== 'en') {
      setTranslating(true);
      try {
        var res = await base44.integrations.Core.InvokeLLM({
          prompt: `Translate the following message to English. Return ONLY the translation, nothing else.\n\nOriginal (${lang}): "${trimmed}"`
        });
        finalContent = `${trimmed} [${res}]`;
      } catch {}
      setTranslating(false);
    }
    sendMutation.mutate({
      room_id: GLOBAL_ROOM,
      user_id: user.id,
      user_name: user.full_name || user.email,
      content: finalContent,
      message_type: 'regular',
      metadata: {
        lang
      }
    });
    setInput('');
    inputRef.current && inputRef.current.focus();
  }, [input, user, lang]);
  var translateMessage = async function (msg) {
    if (lang === 'en') return;
    setTranslating(true);
    try {
      var _langObj = LANGUAGES.find(function (l) {
        return l.code === lang;
      });
      var langLabel = _langObj && _langObj.label || lang;
      var res = await base44.integrations.Core.InvokeLLM({
        prompt: `Translate the following message to ${langLabel}. Return ONLY the translation, no extra text.\n\nMessage: "${msg.content}"`
      });
      setMessages(function (prev) {
        return prev.map(function (m) {
          return m.id === msg.id ? {
            ...m,
            translated: res
          } : m;
        });
      });
    } catch {}
    setTranslating(false);
  };
  var selectedLang = LANGUAGES.find(function (l) {
    return l.code === lang;
  }) || LANGUAGES[0];
  return <>
      {/* FAB */}
      <motion.button initial={{
      scale: 0
    }} animate={{
      scale: 1
    }} transition={{
      delay: 1,
      type: 'spring'
    }} whileTap={{
      scale: 0.9
    }} onClick={function () {
      setOpen(true);
      setMinimized(false);
    }} aria-label="Open global chat" className="fixed bottom-32 left-4 z-40 w-13 h-13 flex items-center justify-center rounded-2xl shadow-xl md:bottom-10" style={{
      width: 52,
      height: 52,
      background: 'linear-gradient(135deg, #2C1810, #B37F00)',
      border: '1px solid rgba(255,184,0,0.35)',
      boxShadow: '0 4px 20px rgba(0,0,0,0.5)'
    }}>
        <MessageSquare className="w-5 h-5" style={{
        color: '#FFB800'
      }} />
        {unread > 0 && <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-black" style={{
        background: '#FF8C00',
        color: '#fff'
      }}>{unread > 9 ? '9+' : unread}</span>}
      </motion.button>

      {/* Chat panel */}
      <AnimatePresence>
        {open && <motion.div initial={{
        opacity: 0,
        y: 20,
        scale: 0.95
      }} animate={{
        opacity: 1,
        y: 0,
        scale: 1
      }} exit={{
        opacity: 0,
        y: 20,
        scale: 0.95
      }} transition={{
        duration: 0.2
      }} className="fixed z-50 flex flex-col rounded-3xl overflow-hidden shadow-2xl" style={{
        bottom: minimized ? 'auto' : 80,
        top: minimized ? 'auto' : undefined,
        left: 12,
        right: 12,
        maxWidth: 440,
        margin: '0 auto',
        height: minimized ? 52 : 'min(520px, 70vh)',
        background: 'rgba(7,7,15,0.97)',
        border: '1px solid rgba(255,184,0,0.2)',
        backdropFilter: 'blur(20px)'
      }}>

            {/* Header */}
            <div className="shrink-0 flex items-center justify-between px-4 py-3" style={{
          borderBottom: '1px solid rgba(255,184,0,0.1)',
          background: 'rgba(7,7,15,0.8)'
        }}>
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4" style={{
              color: '#FFB800'
            }} />
                <span className="font-black text-sm" style={{
              color: '#FFB800',
              fontFamily: 'Barlow Condensed, sans-serif',
              letterSpacing: '0.08em'
            }}>
                  GLOBAL CHAT
                </span>
                <div className="w-1.5 h-1.5 rounded-full bg-[#00FF88] animate-pulse" />
              </div>
              <div className="flex items-center gap-1.5">
                {/* Language picker */}
                <div className="relative">
                  <button onClick={function () {
                return setShowLangPicker(!showLangPicker);
              }} aria-label="Select language" className="flex items-center gap-1 px-2 py-1 rounded-xl text-xs font-bold transition-all" style={{
                background: 'rgba(255,184,0,0.1)',
                border: '1px solid rgba(255,184,0,0.2)',
                color: '#FFB800'
              }}>
                    <span>{selectedLang.flag}</span>
                    <span className="hidden sm:inline" style={{
                  fontFamily: 'Barlow Condensed, sans-serif'
                }}>{selectedLang.code.toUpperCase()}</span>
                    <ChevronDown className="w-3 h-3" />
                  </button>
                  <AnimatePresence>
                    {showLangPicker && <motion.div initial={{
                  opacity: 0,
                  y: -8
                }} animate={{
                  opacity: 1,
                  y: 0
                }} exit={{
                  opacity: 0
                }} className="absolute right-0 top-9 z-10 rounded-2xl overflow-hidden shadow-2xl" style={{
                  background: 'rgba(7,7,15,0.99)',
                  border: '1px solid rgba(255,184,0,0.2)',
                  width: 180,
                  maxHeight: 280,
                  overflowY: 'auto'
                }}>
                        {LANGUAGES.map(function (l) {
                    return <button key={l.code} onClick={function () {
                      setLang(l.code);
                      setShowLangPicker(false);
                      try {
                        localStorage.setItem('gcw_lang', l.code);
                      } catch {}
                    }} className="w-full flex items-center gap-2 px-3 py-2 text-xs transition-all" style={{
                      background: lang === l.code ? 'rgba(255,184,0,0.1)' : 'transparent',
                      color: lang === l.code ? '#FFB800' : 'rgba(255,255,255,0.6)'
                    }}>
                            <span className="text-base">{l.flag}</span>
                            <span>{l.label}</span>
                          </button>;
                  })}
                      </motion.div>}
                  </AnimatePresence>
                </div>

                <button onClick={function () {
              return setMinimized(!minimized);
            }} aria-label="Minimize chat" className="w-9 h-9 rounded-xl flex items-center justify-center" style={{
              background: 'rgba(255,255,255,0.05)'
            }}>
                  <Minimize2 className="w-3.5 h-3.5 text-white/50" />
                </button>
                <button onClick={function () {
              return setOpen(false);
            }} aria-label="Close chat" className="w-9 h-9 rounded-xl flex items-center justify-center" style={{
              background: 'rgba(255,255,255,0.05)'
            }}>
                  <X className="w-3.5 h-3.5 text-white/50" />
                </button>
              </div>
            </div>

            {!minimized && <>
                {/* Messages */}
                <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1" style={{
            overscrollBehavior: 'contain',
            WebkitOverflowScrolling: 'touch'
          }}>
                  {messages.length === 0 && <div className="flex flex-col items-center justify-center h-full gap-2 py-10">
                      <Globe className="w-10 h-10 opacity-20" style={{
                color: '#FFB800'
              }} />
                      <p className="text-xs text-center" style={{
                color: 'rgba(255,255,255,0.3)'
              }}>
                        No messages yet.<br />Be the first to say hello! 👋
                      </p>
                    </div>}
                  {messages.map(function (msg) {
              var isMe = msg.user_id === (user && user.id);
              var msgLang = msg.metadata && msg.metadata.lang;
              return <div key={msg.id} className={`flex gap-2 ${isMe ? 'flex-row-reverse' : ''}`}>
                        <div className="w-6 h-6 rounded-full shrink-0 flex items-center justify-center text-[11px] font-black mt-1" style={{
                  background: isMe ? 'rgba(255,184,0,0.2)' : 'rgba(255,184,0,0.15)',
                  color: isMe ? '#FFB800' : '#FFB800'
                }}>
                          {(msg.user_name || '?').charAt(0).toUpperCase()}
                        </div>
                        <div className={`max-w-[75%] ${isMe ? 'items-end' : 'items-start'} flex flex-col gap-0.5`}>
                          <div className="flex items-center gap-1.5">
                            {msgLang && msgLang !== 'en' && <span className="text-[11px]">{function () {
                        var _lo = LANGUAGES.find(function (l) {
                          return l.code === msgLang;
                        });
                        return _lo && _lo.flag;
                      }()}</span>}
                            <span className="text-[10px] font-bold" style={{
                      color: isMe ? '#FFB800' : '#FFB800'
                    }}>
                              {msg.user_name}
                            </span>
                          </div>
                          <div className={`px-3 py-2 rounded-2xl text-xs leading-relaxed`} style={{
                    background: isMe ? 'rgba(255,184,0,0.1)' : 'rgba(255,255,255,0.07)',
                    border: isMe ? '1px solid rgba(255,184,0,0.2)' : '1px solid rgba(255,255,255,0.07)',
                    color: 'rgba(255,255,255,0.85)'
                  }}>
                            {msg.translated || msg.content}
                          </div>
                          {!isMe && lang !== 'en' && !msg.translated && <button onClick={function () {
                    return translateMessage(msg);
                  }} disabled={translating} className="text-[11px] px-1.5 py-0.5 rounded" style={{
                    color: 'rgba(255,184,0,0.5)',
                    fontFamily: 'Barlow Condensed, sans-serif'
                  }}>
                              {translating ? '…' : `Translate →${selectedLang.flag}`}
                            </button>}
                        </div>
                      </div>;
            })}
                  <div ref={bottomRef} />
                </div>

                {/* Emoji picker */}
                <AnimatePresence>
                  {showEmoji && <motion.div initial={{
              opacity: 0,
              y: 6
            }} animate={{
              opacity: 1,
              y: 0
            }} exit={{
              opacity: 0
            }} className="px-3 pb-1 grid grid-cols-6 gap-1" style={{
              borderTop: '1px solid rgba(255,255,255,0.05)'
            }}>
                      {EMOJIS.map(function (e) {
                return <button key={e} onClick={function () {
                  setInput(function (p) {
                    return p + e;
                  });
                  setShowEmoji(false);
                }} className="text-xl py-1 rounded-xl text-center active:scale-90 transition-transform hover:bg-white/5">
                          {e}
                        </button>;
              })}
                    </motion.div>}
                </AnimatePresence>

                {/* Input */}
                <div className="shrink-0 px-3 pb-3 pt-2" style={{
            borderTop: '1px solid rgba(255,255,255,0.05)'
          }}>
                  <div className="flex gap-2 items-end">
                    <button onClick={function () {
                return setShowEmoji(!showEmoji);
              }} aria-label="Emoji picker" className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{
                background: showEmoji ? 'rgba(255,184,0,0.12)' : 'rgba(255,255,255,0.05)',
                border: '1px solid rgba(255,255,255,0.08)'
              }}>
                      <Smile className="w-4 h-4" style={{
                  color: showEmoji ? '#FFB800' : 'rgba(255,255,255,0.4)'
                }} />
                    </button>
                    <div className="flex-1 relative">
                      <input ref={inputRef} value={input} onChange={function (e) {
                  return setInput(e.target.value.slice(0, 200));
                }} onKeyDown={function (e) {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    sendMessage();
                  }
                }} placeholder={`Chat in ${selectedLang.label}…`} className="w-full rounded-xl px-3 h-10 text-sm text-white placeholder:text-white/25 outline-none" style={{
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  fontSize: 14
                }} />
                    </div>
                    <button onClick={sendMessage} disabled={!input.trim() || translating} aria-label="Send message" className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-all active:scale-90 disabled:opacity-30" style={{
                background: input.trim() ? '#FFB800' : 'rgba(255,184,0,0.12)'
              }}>
                      <Send className="w-4 h-4" style={{
                  color: input.trim() ? '#000' : '#FFB800'
                }} />
                    </button>
                  </div>
                  <p className="text-[11px] mt-1 text-center" style={{
              color: 'rgba(255,255,255,0.2)'
            }}>
                    {selectedLang.flag} Messages auto-translated • SeeWhy Global Chat
                  </p>
                </div>
              </>}
          </motion.div>}
      </AnimatePresence>
    </>;
}