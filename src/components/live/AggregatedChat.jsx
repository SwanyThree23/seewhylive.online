import React, { useState, useEffect, useRef, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { clampStr, LIMITS } from '@/lib/security';
import { Languages, ShieldAlert, Send, Rocket, ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import BottomSheet from '../ui/BottomSheet';
import AppSelect from '@/components/ui/AppSelect';
var LANG_OPTIONS = [{
  value: 'en',
  label: 'English',
  flag: '🇺🇸'
}, {
  value: 'es',
  label: 'Español',
  flag: '🇪🇸'
}, {
  value: 'fr',
  label: 'Français',
  flag: '🇫🇷'
}, {
  value: 'de',
  label: 'Deutsch',
  flag: '🇩🇪'
}, {
  value: 'pt',
  label: 'Português',
  flag: '🇧🇷'
}, {
  value: 'ja',
  label: '日本語',
  flag: '🇯🇵'
}];
var PLATFORM_ICONS = {
  twitch: {
    label: 'Twitch',
    color: '#9146ff',
    icon: '🟣'
  },
  youtube: {
    label: 'YouTube',
    color: '#ff0000',
    icon: '🔴'
  },
  platform: {
    label: 'SeeWhy',
    color: '#FFB800',
    icon: '⭐'
  }
};

// Heuristic toxic detection — before hitting the AI, catches obvious cases cheap
var TOXIC_RE = /\b(kill|die|idiot|stupid|hate|slur|n\*gger|f\*ggot|retard|cancer|kys|go die|moron|trash|garbage)\b/i;
function platCfg(p) {
  return PLATFORM_ICONS[p] || PLATFORM_ICONS.platform;
}

// ── Moderation status badge ──────────────────────────────────────────────────
function ModBadge({
  status,
  onAppeal,
  msgId,
  roomId
}) {
  if (!status || status === 'safe') return null;
  var isFlagged = status === 'flagged';
  return <span className={`ml-1 cursor-pointer ${isFlagged ? 'text-yellow-400' : 'text-[#FF2040]'}`} title={`${isFlagged ? 'Flagged for review' : status} — click to appeal`} onClick={function () {
    if (onAppeal) onAppeal(msgId, roomId);
  }}>
      {isFlagged ? <ShieldAlert className="w-3 h-3 inline" /> : <ShieldAlert className="w-3 h-3 inline" />}
    </span>;
}
export default function AggregatedChat({
  roomId,
  currentUser,
  isHost,
  onMessagesChange
}) {
  var qc = useQueryClient();
  var [messages, setMessages] = useState([]);
  var [input, setInput] = useState('');
  var [translateEnabled, setTranslateEnabled] = useState(function () {
    try {
      return localStorage.getItem('agg_translate_enabled') === 'true';
    } catch {
      return false;
    }
  });
  var [targetLang, setTargetLang] = useState(function () {
    try {
      return localStorage.getItem('agg_target_lang') || 'en';
    } catch {
      return 'en';
    }
  });
  var [langSheetOpen, setLangSheetOpen] = useState(false);
  var [modMap, setModMap] = useState({}); // msgId → status string
  var [translationMap, setTranslationMap] = useState({});
  var [isTranslating, setIsTranslating] = useState(false);
  var [appealingId, setAppealingId] = useState(null);
  var [boostMode, setBoostMode] = useState(false);
  var [pinnedMsg, setPinnedMsg] = useState(null);
  var [pinCountdown, setPinCountdown] = useState(0);
  var bottomRef = useRef(null);
  var translateTimerRef = useRef(null);

  // ── DB messages ─────────────────────────────────────────────────────────────
  var {
    data: dbMessages = []
  } = useQuery({
    queryKey: ['room-messages', roomId],
    queryFn: function () {
      return base44.entities.Message.filter({
        room_id: roomId
      }, '-created_date', 50).then(function (r) {
        return r.reverse();
      });
    },
    enabled: !!roomId,
    refetchInterval: 5000
  });

  // ── Merge DB messages (cross-platform messages arrive via webhook → DB) ─────
  useEffect(function () {
    var combined = dbMessages.map(function (m) {
      return {
        ...m,
        platform: m.platform || 'platform'
      };
    });
    setMessages(combined);
    if (onMessagesChange) onMessagesChange(combined);
  }, [dbMessages]);

  // ── Real-time new messages ───────────────────────────────────────────────────
  useEffect(function () {
    if (!roomId) return;
    var unsub = base44.entities.Message.subscribe(function (event) {
      if (event.data && event.data.room_id !== roomId) return;
      if (event.type === 'create') {
        var msg = {
          ...event.data,
          platform: 'platform'
        };
        setMessages(function (prev) {
          var next = [...prev, msg];
          if (onMessagesChange) onMessagesChange(next);
          return next;
        });
        // Auto-screen new incoming messages for toxicity
        autoModerateSingle(msg);
      }
    });
    return unsub;
  }, [roomId]);
  useEffect(function () {
    bottomRef.current && bottomRef.current.scrollIntoView({
      behavior: 'smooth'
    });
  }, [messages]);

  // ── AUTO-MODERATION: screen new messages ────────────────────────────────────
  var autoModerateSingle = useCallback(async function (msg) {
    if (!(msg && msg.content) || msg.id && msg.id.startsWith('sim-')) return;
    // Fast heuristic first — no LLM call for obvious cases
    if (TOXIC_RE.test(msg.content)) {
      setModMap(function (prev) {
        return {
          ...prev,
          [msg.id]: 'flagged'
        };
      });
      // Persist moderation record
      base44.entities.ContentModeration.create({
        content_id: msg.id,
        content_type: 'message',
        content_text: msg.content,
        violation_type: 'flagged',
        reported_by: 'auto',
        status: 'pending',
        room_id: roomId
      }).catch(function () {});
      return;
    }
    // Deeper AI check via LLM for borderline content
    try {
      var result = await base44.integrations.Core.InvokeLLM({
        prompt: `Moderate this chat message strictly and briefly. Is it toxic, harassing, hate speech, or spam?
Message: "${msg.content}"
Return JSON: { "status": "safe" | "spam" | "harassment" | "hate_speech" | "inappropriate", "severity": 0-1 }`,
        response_json_schema: {
          type: 'object',
          properties: {
            status: {
              type: 'string'
            },
            severity: {
              type: 'number'
            }
          }
        }
      });
      if (result && result.status && result.status !== 'safe' && result.severity > 0.6) {
        setModMap(function (prev) {
          return {
            ...prev,
            [msg.id]: result.status
          };
        });
        base44.entities.ContentModeration.create({
          content_id: msg.id,
          content_type: 'message',
          content_text: msg.content,
          violation_type: result.status,
          reported_by: 'ai_auto',
          status: 'pending',
          room_id: roomId
        }).catch(function () {});
      }
    } catch {
      // Silently skip — moderation failing should not break chat
    }
  }, [roomId]);

  // ── AI APPEAL ────────────────────────────────────────────────────────────────
  var handleAppeal = useCallback(async function (msgId, room_id) {
    if (appealingId === msgId) return;
    setAppealingId(msgId);
    try {
      var msg = messages.find(function (m) {
        return m.id === msgId;
      });
      var result = await base44.integrations.Core.InvokeLLM({
        prompt: `A chat message was flagged as "${modMap[msgId] || 'inappropriate'}". Re-evaluate if this is genuinely harmful or a false positive.
Message: "${msg && msg.content || ''}"
Return JSON: { "appeal_approved": true or false, "reason": "brief explanation" }`,
        response_json_schema: {
          type: 'object',
          properties: {
            appeal_approved: {
              type: 'boolean'
            },
            reason: {
              type: 'string'
            }
          }
        }
      });
      if (result && result.appeal_approved) {
        setModMap(function (prev) {
          return {
            ...prev,
            [msgId]: 'safe'
          };
        });
        toast.success('Appeal approved — message cleared ✅');
      } else {
        toast('Appeal denied — flag remains', {
          icon: '🛡'
        });
      }
    } catch {
      toast.error('Appeal failed');
    } finally {
      setAppealingId(null);
    }
  }, [appealingId, modMap, roomId, messages]);

  // ── TRANSLATE ALL via InvokeLLM ─────────────────────────────────────────────
  var translateAll = useCallback(async function () {
    var untranslated = messages.filter(function (m) {
      return !translationMap[m.id];
    }).slice(0, LIMITS.TRANSLATE_BATCH);
    if (!untranslated.length) return;
    setIsTranslating(true);
    var _langOpt = LANG_OPTIONS.find(function (l) {
      return l.value === targetLang;
    });
    var langLabel = _langOpt && _langOpt.label || targetLang;
    try {
      var results = await Promise.allSettled(untranslated.map(function (msg) {
        return base44.integrations.Core.InvokeLLM({
          prompt: `Translate to ${langLabel}. Return only the translated text:\n${msg.content}`
        }).then(function (translated) {
          return {
            id: msg.id,
            translated: translated || msg.content
          };
        });
      }));
      var newMap = {
        ...translationMap
      };
      results.forEach(function (r) {
        if (r.status === 'fulfilled') newMap[r.value.id] = r.value.translated;
      });
      setTranslationMap(newMap);
    } catch {
      toast.error('Translation failed');
    } finally {
      setIsTranslating(false);
    }
  }, [messages, translationMap, targetLang]);

  // Debounced auto-translate when toggle is on
  useEffect(function () {
    if (!translateEnabled || messages.length === 0) return;
    clearTimeout(translateTimerRef.current);
    translateTimerRef.current = setTimeout(function () {
      return translateAll();
    }, 800);
    return function () {
      return clearTimeout(translateTimerRef.current);
    };
  }, [translateEnabled, messages.length, targetLang]);
  useEffect(function () {
    if (!pinnedMsg) return;
    var iv = setInterval(function () {
      var remaining = Math.max(0, Math.floor((pinnedMsg.expiresAt - Date.now()) / 1000));
      setPinCountdown(remaining);
      if (remaining === 0) {
        setPinnedMsg(null);
        clearInterval(iv);
      }
    }, 1000);
    return function () {
      return clearInterval(iv);
    };
  }, [pinnedMsg]);

  // ── SEND (with optimistic update) ────────────────────────────────────────────
  var sendMessage = async function () {
    if (!input.trim() || !currentUser) return;
    var content = clampStr(input.trim(), LIMITS.CHAT_MESSAGE);
    var isRocket = boostMode;
    setInput('');
    setBoostMode(false);

    // Optimistic: show the message instantly with a temp ID
    var tempId = `opt-${Date.now()}`;
    var optimisticMsg = {
      id: tempId,
      room_id: roomId,
      user_id: currentUser.id,
      user_name: currentUser.full_name || currentUser.email,
      content,
      platform: 'platform',
      created_date: new Date().toISOString(),
      _optimistic: true
    };
    setMessages(function (prev) {
      var next = [...prev, optimisticMsg];
      if (onMessagesChange) onMessagesChange(next);
      return next;
    });
    if (isRocket) {
      setPinnedMsg({
        text: content,
        sender: currentUser && currentUser.full_name || currentUser && currentUser.email,
        timestamp: Date.now(),
        expiresAt: Date.now() + 30000
      });
      setPinCountdown(30);
      toast.success('🚀 RocketChat launched! Message pinned for 30s');
    }
    try {
      var msg = await base44.entities.Message.create({
        room_id: roomId,
        user_id: currentUser.id,
        user_name: currentUser.full_name || currentUser.email,
        content,
        type: 'text'
      });
      // Replace the optimistic entry with the real one
      if (msg) {
        setMessages(function (prev) {
          return prev.map(function (m) {
            return m.id === tempId ? {
              ...msg,
              platform: 'platform'
            } : m;
          });
        });
        autoModerateSingle({
          ...msg,
          id: msg.id
        });
      }
    } catch {
      // Roll back optimistic message on failure
      setMessages(function (prev) {
        return prev.filter(function (m) {
          return m.id !== tempId;
        });
      });
      toast.error('Message failed to send');
    }
  };

  // ── RENDER ────────────────────────────────────────────────────────────────────
  return <div className="flex flex-col h-full">
      {/* Header toolbar */}
      <div className="shrink-0 px-3 py-2 border-b border-white/10 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          {Object.values(PLATFORM_ICONS).map(function (p) {
          return <span key={p.label} className="text-xs opacity-60 hover:opacity-100 cursor-default" title={p.label}>
              {p.icon}
            </span>;
        })}
          <span className="text-[10px] text-white/30 ml-1">Aggregated</span>
        </div>
        <div className="flex items-center gap-1.5">
          {/* Language picker — BottomSheet instead of <AppSelect> */}
          <button onClick={function () {
          return setLangSheetOpen(true);
        }} className="flex items-center gap-1 h-6 px-2 rounded text-[10px] font-bold" style={{
          background: 'rgba(255,255,255,0.06)',
          border: '1px solid rgba(255,255,255,0.1)',
          color: 'rgba(255,255,255,0.6)',
          fontFamily: 'Barlow Condensed, sans-serif'
        }}>
            {function () {
            var _o = LANG_OPTIONS.find(function (l) {
              return l.value === targetLang;
            });
            return _o && _o.flag;
          }()}{' '}
            {targetLang.toUpperCase()}
            <ChevronDown className="w-2.5 h-2.5 ml-0.5" />
          </button>
          <button onClick={function () {
          var n = !translateEnabled;
          setTranslateEnabled(n);
          try {
            localStorage.setItem('agg_translate_enabled', String(n));
          } catch {}
          if (n) translateAll();
        }} disabled={isTranslating} style={{
          height: 24,
          padding: '0 8px',
          fontSize: 10,
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          background: 'transparent',
          border: 'none',
          cursor: 'pointer',
          color: translateEnabled ? '#00F5FF' : 'rgba(255,255,255,0.4)',
          fontFamily: 'Barlow Condensed, sans-serif'
        }}>
            <Languages className="w-3 h-3" />
            {isTranslating ? '…' : translateEnabled ? 'On' : 'Translate'}
          </button>
        </div>
      </div>

      {pinnedMsg && Date.now() < pinnedMsg.expiresAt && <div style={{
      margin: '4px 8px',
      background: 'linear-gradient(135deg, rgba(255,184,0,0.2), rgba(255,32,64,0.1))',
      border: '1px solid rgba(255,184,0,0.4)',
      borderRadius: 12,
      padding: '8px 12px',
      display: 'flex',
      alignItems: 'center',
      gap: 8
    }}>
          <span style={{
        fontSize: 16
      }}>🚀</span>
          <div style={{
        flex: 1,
        minWidth: 0
      }}>
            <span style={{
          color: '#FFB800',
          fontWeight: 700,
          fontSize: 11,
          fontFamily: 'Barlow Condensed, sans-serif'
        }}>{pinnedMsg.sender} </span>
            <span style={{
          color: 'rgba(255,255,255,0.9)',
          fontSize: 12
        }}>{pinnedMsg.text}</span>
          </div>
          <span style={{
        color: 'rgba(255,255,255,0.4)',
        fontSize: 11,
        whiteSpace: 'nowrap',
        flexShrink: 0
      }}>{pinCountdown}s</span>
        </div>}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1.5 min-h-0">
        {messages.map(function (msg) {
        var p = platCfg(msg.platform);
        var modStatus = modMap[msg.id];
        var isViolation = modStatus && modStatus !== 'safe';
        var displayText = translateEnabled && translationMap[msg.id] ? translationMap[msg.id] : msg.content;
        var isAppealing = appealingId === msg.id;
        return <div key={msg.id} className={`group flex gap-2 text-xs rounded-lg px-2 py-1.5 transition-all ${isViolation ? 'bg-red-900/20 border border-red-800/30 opacity-70' : 'hover:bg-white/3'}`}>
              <span title={p.label} className="shrink-0 mt-0.5">{p.icon}</span>
              <div className="flex-1 min-w-0">
                <span className="font-semibold text-white/80 mr-1">{msg.user_name}</span>
                {isViolation && <span className="text-[#FFB800] mr-1">
                    {isAppealing ? <span className="text-[11px] text-white/30">reviewing…</span> : <ShieldAlert className="w-3 h-3 inline cursor-pointer hover:text-[#FFB800]/80" title={`Flagged: ${modStatus} — click to appeal`} onClick={function () {
                return handleAppeal(msg.id, roomId);
              }} />}
                  </span>}
                <span className="text-white/60 break-words leading-relaxed">
                  {isViolation ? <span className="italic text-white/30">[flagged: {modStatus}]</span> : displayText}
                </span>
                {translateEnabled && translationMap[msg.id] && translationMap[msg.id] !== msg.content && <p className="text-[#00F5FF]/40 text-[10px] mt-0.5 italic">original: {msg.content}</p>}
              </div>
            </div>;
      })}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="shrink-0 px-3 py-2 border-t border-white/10 flex gap-2">
        <input value={input} onChange={function (e) {
        return setInput(e.target.value);
      }} onKeyDown={function (e) {
        return e.key === 'Enter' && sendMessage();
      }} placeholder={boostMode ? 'RocketChat — pinned 30s (50 Love)…' : 'Send a message...'} maxLength={LIMITS.CHAT_MESSAGE} className="flex-1 rounded-lg px-3 py-1.5 pr-8 text-xs text-white placeholder-white/30 focus:outline-none" style={{
        background: 'rgba(255,255,255,0.05)',
        border: boostMode ? '1px solid #FFB800' : '1px solid rgba(255,255,255,0.1)',
        boxShadow: boostMode ? '0 0 12px rgba(255,184,0,0.5)' : 'none',
        transition: 'all 0.2s'
      }} />
        {input.length > LIMITS.CHAT_MESSAGE * 0.8 && <span className="absolute right-[76px] bottom-[18px] text-[9px] font-mono pointer-events-none" style={{
        color: input.length >= LIMITS.CHAT_MESSAGE ? '#FF2040' : 'rgba(255,255,255,0.3)'
      }}>
            {LIMITS.CHAT_MESSAGE - input.length}
          </span>}
        <div style={{
        position: 'relative'
      }}>
          <button onClick={function () {
          return setBoostMode(function (v) {
            return !v;
          });
        }} title="RocketChat — pin your message for 30s (costs 50 Love)" style={{
          width: 32,
          height: 32,
          padding: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 6,
          cursor: 'pointer',
          background: boostMode ? 'rgba(255,184,0,0.3)' : 'rgba(255,255,255,0.06)',
          border: boostMode ? '1px solid rgba(255,184,0,0.6)' : '1px solid rgba(255,255,255,0.1)',
          color: boostMode ? '#FFB800' : 'rgba(255,255,255,0.4)'
        }}>
            <Rocket className="w-3.5 h-3.5" />
          </button>
        </div>
        <button onClick={sendMessage} disabled={!input.trim()} style={{
        width: 32,
        height: 32,
        padding: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 6,
        cursor: 'pointer',
        background: 'rgba(255,184,0,0.8)',
        color: '#000',
        border: 'none'
      }}>
          <Send className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Language picker sheet */}
      <BottomSheet isOpen={langSheetOpen} onClose={function () {
      return setLangSheetOpen(false);
    }} title="Translate to…" maxHeight="60vh">
        <div style={{
        padding: '8px 0'
      }}>
          {LANG_OPTIONS.map(function (opt) {
          return <button key={opt.value} onClick={function () {
            setTargetLang(opt.value);
            try {
              localStorage.setItem('agg_target_lang', opt.value);
            } catch {}
            setLangSheetOpen(false);
            if (translateEnabled) setTimeout(translateAll, 100);
          }} style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '10px 20px',
            background: targetLang === opt.value ? 'rgba(255,184,0,0.12)' : 'transparent',
            border: 'none',
            cursor: 'pointer',
            color: targetLang === opt.value ? '#FFB800' : '#fff',
            fontFamily: 'Barlow Condensed, sans-serif',
            fontSize: 14,
            fontWeight: targetLang === opt.value ? 700 : 400
          }}>
              <span style={{
              fontSize: 18
            }}>{opt.flag}</span>
              <span>{opt.label}</span>
              {targetLang === opt.value && <span style={{
              marginLeft: 'auto',
              color: '#FFB800'
            }}>✓</span>}
            </button>;
        })}
        </div>
      </BottomSheet>
    </div>;
}