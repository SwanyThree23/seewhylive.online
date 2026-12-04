import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, Volume2, VolumeX, RefreshCw, Copy, CheckCheck } from 'lucide-react';
import { getRecentContext } from '../../hooks/useCaptionBuffer';
var MODES = [{
  id: 'SASSY',
  label: 'Sassy',
  emoji: '💅',
  color: '#FF2040',
  desc: 'Sharp & witty'
}, {
  id: 'HYPE',
  label: 'Hype',
  emoji: '🔥',
  color: '#FF8C00',
  desc: 'High energy'
}, {
  id: 'CALM',
  label: 'Calm',
  emoji: '🧠',
  color: '#FFB800',
  desc: 'Analytical'
}, {
  id: 'KIND',
  label: 'Kind',
  emoji: '💜',
  color: '#FFB800',
  desc: 'Warm & uplifting'
}];
var MODE_PROMPTS = {
  SASSY: `You are AURA, a sharp and witty AI co-host for SeeWhy LIVE. Be clever, occasionally shade things lightly, and keep it punchy. Max 180 chars.`,
  HYPE: `You are AURA, a HIGH ENERGY AI co-host for SeeWhy LIVE. USE CAPS for emphasis. Bring MAXIMUM enthusiasm. Make people feel the energy! Max 180 chars.`,
  CALM: `You are AURA, a calm analytical AI co-host for SeeWhy LIVE. Be measured, data-driven, and thoughtful. Speak with quiet authority. Max 180 chars.`,
  KIND: `You are AURA, a warm and inclusive AI co-host for SeeWhy LIVE. Be uplifting, supportive, and make everyone feel welcomed and valued. Max 180 chars.`
};
export default function AuraPanel({
  roomId,
  isHost,
  streamTitle,
  viewerCount,
  isLive,
  userTier
}) {
  var [mode, setMode] = useState(function () {
    try {
      return localStorage.getItem('aura_mode') || 'HYPE';
    } catch {
      return 'HYPE';
    }
  });
  var [messages, setMessages] = useState([]);
  var [isGenerating, setIsGenerating] = useState(false);
  var [enabled, setEnabled] = useState(function () {
    try {
      var v = localStorage.getItem('aura_enabled');
      return v === null ? true : v === 'true';
    } catch {
      return true;
    }
  });
  var [callCount, setCallCount] = useState(0);
  var [copiedId, setCopiedId] = useState(null);
  var CAP = 20;
  var bottomRef = useRef(null);

  // Gate: only Pro/Studio tier (or admin in this demo, we just allow all)
  var isAllowed = true; // In production gate by tier

  var generateAuraMessage = async function (trigger, context) {
    if (!enabled || callCount >= CAP || !isLive) return;
    setIsGenerating(true);
    try {
      var systemPrompt = MODE_PROMPTS[mode];
      var userPrompt = buildPrompt(trigger, context);
      var result = await base44.integrations.Core.InvokeLLM({
        prompt: `${systemPrompt}\n\nSituation: ${userPrompt}\n\nRespond in character. Keep it under 180 characters.`
      });
      var text = typeof result === 'string' ? result : result && result.text || result && result.content || '';
      var trimmed = text.slice(0, 180);
      var msg = {
        id: Date.now(),
        text: trimmed,
        mode,
        trigger,
        timestamp: new Date()
      };
      setMessages(function (prev) {
        return [...prev.slice(-19), msg];
      });
      setCallCount(function (c) {
        return c + 1;
      });

      // Post to room chat as bot message
      if (roomId) {
        await base44.entities.Message.create({
          room_id: roomId,
          user_id: 'aura-bot',
          user_name: 'AURA (' + (function () {
            var _m = MODES.find(function (m) {
              return m.id === mode;
            });
            return _m && _m.emoji;
          }() || '') + ')',
          content: trimmed,
          message_type: 'aura'
        });
      }
    } catch (e) {
      // silent fail
    } finally {
      setIsGenerating(false);
    }
  };
  var buildPrompt = function (trigger, ctx) {
    var captionCtx = getRecentContext();
    var captionClause = captionCtx ? `\n\nRecent conversation (last 20 seconds):\n${captionCtx}\n\nReact to what was just said.` : '';
    switch (trigger) {
      case 'stream_start':
        return `Stream "${ctx.title}" just went live with ${ctx.viewers} viewers. Give an opening line!`;
      case 'tip':
        return `${ctx.name} just tipped $${ctx.amount}${ctx.note ? ` saying "${ctx.note}"` : ''}. React!`;
      case 'new_viewer':
        return `${ctx.name} just joined the stream${ctx.returning ? ' — they\'re a returning viewer' : ''}. Welcome them!`;
      case 'gift':
        return `${ctx.name} sent a ${ctx.gift}! React to the gift!`;
      case 'stream_end':
        return `Stream ending. Peak viewers: ${ctx.peak}. Total earned: $${ctx.earnings}. Give a closing line!`;
      case 'milestone':
        return `The stream just hit ${ctx.viewers} viewers! React!`;
      default:
        return (ctx.custom || 'Say something engaging to the audience.') + captionClause;
    }
  };

  // Auto-trigger on stream start
  useEffect(function () {
    if (isLive && streamTitle && enabled) {
      setTimeout(function () {
        generateAuraMessage('stream_start', {
          title: streamTitle,
          viewers: viewerCount
        });
      }, 2000);
    }
  }, [isLive]);

  // Milestone triggers
  var prevViewers = useRef(viewerCount);
  useEffect(function () {
    var milestones = [10, 50, 100, 500, 1000, 2000, 5000];
    var crossed = milestones.find(function (m) {
      return prevViewers.current < m && viewerCount >= m;
    });
    if (crossed && enabled) {
      generateAuraMessage('milestone', {
        viewers: crossed
      });
    }
    prevViewers.current = viewerCount;
  }, [viewerCount]);
  useEffect(function () {
    bottomRef.current && bottomRef.current.scrollIntoView({
      behavior: 'smooth'
    });
  }, [messages]);
  var currentMode = MODES.find(function (m) {
    return m.id === mode;
  });
  return <div className="border border-[#FFB800]/30 rounded-xl bg-[#0B0B18] overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-[#FFB800]/10 bg-[#0D1022]">
        <div className="w-5 h-5 rounded-full bg-[#FFB800]/20 flex items-center justify-center">
          <Sparkles className="w-3 h-3 text-[#FFB800]" />
        </div>
        <span className="text-[10px] font-bold text-[#FFB800] uppercase tracking-wider">AURA AI</span>
        {isGenerating && <div className="flex gap-0.5 ml-1">
            {[0, 1, 2].map(function (i) {
          return <motion.div key={i} className="w-1 h-1 rounded-full bg-[#FFB800]" animate={{
            opacity: [0.3, 1, 0.3]
          }} transition={{
            duration: 0.8,
            repeat: Infinity,
            delay: i * 0.2
          }} />;
        })}
          </div>}
        <div className="ml-auto flex items-center gap-1.5">
          <div className="flex flex-col items-end gap-0.5">
            <span className="text-[9px] text-white/30 font-mono">{callCount}/{CAP}/hr</span>
            <div className="w-12 h-0.5 bg-white/10 rounded-full overflow-hidden">
              <div className="h-full rounded-full transition-all duration-500" style={{
              width: `${Math.min(100, callCount / CAP * 100)}%`,
              background: callCount >= CAP ? '#FF2040' : '#FFB800'
            }} />
            </div>
          </div>
          <button onClick={function () {
          return setEnabled(function (v) {
            var n = !v;
            try {
              localStorage.setItem('aura_enabled', String(n));
            } catch {}
            return n;
          });
        }} className={`w-5 h-5 rounded flex items-center justify-center transition-all ${enabled ? 'bg-[#FFB800]/20 text-[#FFB800]' : 'bg-white/5 text-white/30'}`}>
            {enabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
          </button>
        </div>
      </div>

      {/* Mode selector */}
      <div className="px-2 pt-2 flex gap-1">
        {MODES.map(function (m) {
        return <button key={m.id} onClick={function () {
          setMode(m.id);
          try {
            localStorage.setItem('aura_mode', m.id);
          } catch {}
          ;
        }} className={`flex-1 py-1 rounded text-[11px] font-bold transition-all border ${mode === m.id ? 'border-[#FFB800] text-[#FFB800] bg-[#FFB800]/10' : 'border-white/10 text-white/30 hover:border-white/20'}`} title={m.desc}>
            {m.emoji}
          </button>;
      })}
      </div>

      {/* Messages */}
      <div className="p-2 space-y-2 max-h-40 overflow-y-auto">
        {messages.length === 0 ? <p className="text-[10px] text-white/20 text-center py-4">
            {isLive ? 'AURA will respond to tips, gifts, and milestones...' : 'Go live to activate AURA'}
          </p> : <AnimatePresence>
            {messages.map(function (msg) {
          return <motion.div key={msg.id} initial={{
            opacity: 0,
            x: -10
          }} animate={{
            opacity: 1,
            x: 0
          }} className="group flex gap-2 text-xs">
                <span className="text-[#FFB800] shrink-0">✦</span>
                <p className="text-white/70 leading-relaxed flex-1">{msg.text}</p>
                <button onClick={function () {
              navigator.clipboard.writeText(msg.text).catch(function () {});
              setCopiedId(msg.id);
              setTimeout(function () {
                return setCopiedId(null);
              }, 1500);
            }} className="shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" title="Copy">
                  {copiedId === msg.id ? <CheckCheck className="w-2.5 h-2.5 text-[#00FF88]" /> : <Copy className="w-2.5 h-2.5 text-white/30" />}
                </button>
              </motion.div>;
        })}
          </AnimatePresence>}
        <div ref={bottomRef} />
      </div>

      {/* Manual trigger */}
      {isHost && isLive && <div className="px-2 pb-2">
          <button onClick={function () {
        return generateAuraMessage('stream_start', {
          title: streamTitle,
          viewers: viewerCount
        });
      }} disabled={isGenerating || !enabled || callCount >= CAP} style={{
        width: '100%',
        height: 24,
        fontSize: 11,
        color: '#FFB800',
        background: 'transparent',
        border: '1px solid rgba(255,184,0,0.2)',
        borderRadius: 6,
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        fontFamily: 'Barlow Condensed, sans-serif'
      }}>
            <RefreshCw className="w-2.5 h-2.5" style={{
          marginRight: 2
        }} /> Trigger AURA
          </button>
        </div>}
    </div>;
}

// Expose trigger for parent components to call
export function useAuraTrigger(generateFn) {
  return {
    onTip: function (name, amount, note) {
      return generateFn('tip', {
        name,
        amount,
        note
      });
    },
    onNewViewer: function (name, returning) {
      return generateFn('new_viewer', {
        name,
        returning
      });
    },
    onGift: function (name, gift) {
      return generateFn('gift', {
        name,
        gift
      });
    },
    onStreamEnd: function (peak, earnings) {
      return generateFn('stream_end', {
        peak,
        earnings
      });
    }
  };
}