import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation } from '@tanstack/react-query';
import { Bot, ChevronDown, Plus, X, Clock } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import AppSelect from '@/components/ui/AppSelect';
var COMMANDS = [{
  trigger: '!uptime',
  description: 'Stream uptime'
}, {
  trigger: '!host',
  description: 'Who is hosting'
}, {
  trigger: '!social',
  description: 'Social links'
}, {
  trigger: '!discord',
  description: 'Discord invite'
}, {
  trigger: '!tip',
  description: 'How to tip the creator'
}, {
  trigger: '!viewers',
  description: 'Current viewer count'
}, {
  trigger: '!gifters',
  description: 'Top gifters shoutout'
}, {
  trigger: '!today',
  description: "Today's stream topic"
}, {
  trigger: '!clip',
  description: 'How to clip moments'
}, {
  trigger: '!commands',
  description: 'List all commands'
}];
var BOT_NAME = '🤖 SeeWhyBot';
var MAX_LOG = 5;
export default function StreamChatbot({
  roomId,
  isHost,
  elapsedSeconds,
  hostName,
  room,
  viewerCount = 0,
  topGifters = []
}) {
  var [enabled, setEnabled] = useState(function () {
    try {
      return localStorage.getItem('chatbot_enabled') === 'true';
    } catch {
      return false;
    }
  });
  var [expanded, setExpanded] = useState(function () {
    try {
      return localStorage.getItem('chatbot_expanded') === 'true';
    } catch {
      return false;
    }
  });
  var [customCmd, setCustomCmd] = useState('');
  var [customReply, setCustomReply] = useState('');
  var [customCmds, setCustomCmds] = useState(function () {
    try {
      var s = localStorage.getItem('chatbot_custom_cmds');
      return s ? JSON.parse(s) : [];
    } catch {
      return [];
    }
  });
  var [sentLog, setSentLog] = useState([]);
  var [schedMsg, setSchedMsg] = useState(function () {
    try {
      return localStorage.getItem('chatbot_sched_msg') || '';
    } catch {
      return '';
    }
  });
  var [schedInterval, setSchedInterval] = useState(function () {
    try {
      var s = localStorage.getItem('chatbot_sched_interval');
      return s ? Number(s) : 10;
    } catch {
      return 10;
    }
  });
  var [schedActive, setSchedActive] = useState(false);
  var processedIds = useRef(new Set());
  var schedTimerRef = useRef(null);
  var sendBotMessage = useMutation({
    mutationFn: function (content) {
      return base44.entities.Message.create({
        room_id: roomId,
        user_id: 'bot',
        user_name: BOT_NAME,
        content,
        message_type: 'cohost'
      });
    },
    onSuccess: function (_, content) {
      setSentLog(function (prev) {
        return [{
          content,
          ts: new Date()
        }, ...prev].slice(0, MAX_LOG);
      });
    },
    onError: function () {
      return toast.error('Failed to send bot message.');
    }
  });
  var formatUptime = function (s) {
    var h = Math.floor(s / 3600);
    var m = Math.floor(s % 3600 / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };
  var getAutoReply = function (text, customList) {
    var t = text.toLowerCase().trim();
    if (t === '!uptime') return `⏱ Stream has been live for ${formatUptime(elapsedSeconds)}`;
    if (t === '!host') return `👑 ${hostName || 'Unknown'} is your host today!`;
    if (t === '!social') return `🔗 Follow on all platforms to stay connected!`;
    if (t === '!discord') return `💬 Join our Discord community for more!`;
    if (t === '!tip') return `💰 Show love by tipping! Tap the tip button or send a gift in the Gift Shop 🎁`;
    if (t === '!viewers') return `👀 ${(viewerCount || 0).toLocaleString()} viewers watching right now!`;
    if (t === '!clip') return `✂️ Hit the ✂ Clip button in the stream controls to save your favorite moments!`;
    if (t === '!today') return room && room.description ? `🎯 Today: ${room.description}` : `🎯 Today's stream: ${room && room.title || 'hang out and vibe!'}`;
    if (t === '!gifters') {
      var names = topGifters.slice(0, 3).map(function (g) {
        return g.sender_name || 'Anonymous';
      }).join(', ');
      return names ? `🎁 Top gifters today: ${names} — huge thank you! 👑` : `🎁 Be the first to send a gift and get a shoutout!`;
    }
    if (t === '!commands') return `📋 Commands: !uptime · !host · !social · !discord · !tip · !viewers · !gifters · !today · !clip + custom`;
    var custom = customList.find(function (c) {
      return t === c.trigger.toLowerCase();
    });
    if (custom) return custom.reply;
    return null;
  };

  // Message subscriber
  useEffect(function () {
    if (!enabled || !roomId) return;
    var unsub = base44.entities.Message.subscribe(async function (event) {
      if (event.type !== 'create') return;
      if (event.data && event.data.room_id !== roomId) return;
      if (event.data && event.data.user_id === 'bot') return;
      if (processedIds.current.has(event.id)) return;
      processedIds.current.add(event.id);
      var content = event.data && event.data.content || '';
      var reply = getAutoReply(content, customCmds);
      if (reply) {
        setTimeout(function () {
          return sendBotMessage.mutate(reply);
        }, 600);
        return;
      }

      // AI Q&A for questions
      if (content.endsWith('?') && content.length > 10) {
        try {
          var aiReply = await base44.integrations.Core.InvokeLLM({
            prompt: `You are a helpful live stream chatbot named SeeWhyBot. A viewer asked: "${content}".
          Stream context: hosted by ${hostName}, room: "${room && room.title}", category: ${room && room.category}.
          Give a friendly, concise answer in 1-2 sentences. If you don't know, say so politely.`
          });
          setTimeout(function () {
            return sendBotMessage.mutate(`💬 ${aiReply}`);
          }, 1000);
        } catch {}
      }
    });
    return unsub;
  }, [enabled, roomId, customCmds, elapsedSeconds, hostName, viewerCount, topGifters]);

  // Scheduled announcements
  useEffect(function () {
    if (schedTimerRef.current) clearInterval(schedTimerRef.current);
    if (!schedActive || !schedMsg.trim() || !enabled || !roomId) return;
    schedTimerRef.current = setInterval(function () {
      sendBotMessage.mutate(schedMsg.trim());
    }, schedInterval * 60 * 1000);
    return function () {
      return clearInterval(schedTimerRef.current);
    };
  }, [schedActive, schedMsg, schedInterval, enabled, roomId]);
  if (!isHost) return null;
  return <div className="bg-[rgba(255,184,0,0.05)] border border-[#FFB800]/20 rounded-xl overflow-hidden">
      <button onClick={function () {
      var n = !expanded;
      setExpanded(n);
      try {
        localStorage.setItem('chatbot_expanded', String(n));
      } catch {}
    }} className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-white/5 transition-colors">
        <div className="flex items-center gap-2">
          <Bot className={`w-4 h-4 ${enabled ? 'text-[#FFB800]' : 'text-white/40'}`} />
          <span className="text-xs font-semibold text-white/70">Stream Chatbot</span>
          {enabled && <span className="text-[11px] text-[#00FF88] border border-green-600/30 px-1.5 py-0.5 rounded-full font-bold" style={{
          background: 'rgba(0,255,136,0.15)'
        }}>ACTIVE</span>}
        </div>
        <ChevronDown className={`w-3 h-3 text-white/30 transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {expanded && <motion.div initial={{
        height: 0,
        opacity: 0
      }} animate={{
        height: 'auto',
        opacity: 1
      }} exit={{
        height: 0,
        opacity: 0
      }} className="overflow-hidden">
            <div className="px-3 pb-3 space-y-3 border-t border-white/5 pt-2">
              {/* Enable toggle */}
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-white/60">Enable Chatbot</span>
                <div onClick={function () {
              var n = !enabled;
              setEnabled(n);
              try {
                localStorage.setItem('chatbot_enabled', String(n));
              } catch {}
            }} style={{
              width: 40,
              height: 22,
              borderRadius: 99,
              background: enabled ? '#FF1564' : 'rgba(255,255,255,0.1)',
              position: 'relative',
              cursor: 'pointer',
              transition: 'background 0.2s',
              flexShrink: 0
            }}>
                  <div style={{
                position: 'absolute',
                top: 3,
                left: enabled ? 21 : 3,
                width: 16,
                height: 16,
                borderRadius: '50%',
                background: '#fff',
                transition: 'left 0.2s'
              }} />
                </div>
              </div>

              {/* Built-in commands */}
              <div>
                <p className="text-[10px] text-white/30 uppercase tracking-wider mb-1.5">Built-in Commands</p>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                  {COMMANDS.map(function (cmd) {
                return <div key={cmd.trigger} className="flex items-center gap-1.5 text-[10px]">
                      <code className="bg-white/10 rounded px-1 py-0.5 text-[#FFB800] font-mono shrink-0">{cmd.trigger}</code>
                      <span className="text-white/35 truncate">{cmd.description}</span>
                    </div>;
              })}
                </div>
              </div>

              {/* Custom command */}
              <div>
                <p className="text-[10px] text-white/30 uppercase tracking-wider mb-1.5">Custom Command</p>
                <div className="flex gap-1.5">
                  <input placeholder="!mycommand" value={customCmd} onChange={function (e) {
                return setCustomCmd(e.target.value);
              }} className="flex-1 bg-white/5 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/20 outline-none focus:border-[#FFB800]/40" />
                  <input placeholder="Bot reply..." value={customReply} onChange={function (e) {
                return setCustomReply(e.target.value);
              }} className="flex-1 bg-white/5 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/20 outline-none focus:border-[#FFB800]/40" />
                  <button onClick={function () {
                if (!customCmd || !customReply) return;
                setCustomCmds(function (p) {
                  var next = [...p, {
                    trigger: customCmd,
                    reply: customReply
                  }];
                  try {
                    localStorage.setItem('chatbot_custom_cmds', JSON.stringify(next));
                  } catch {}
                  return next;
                });
                setCustomCmd('');
                setCustomReply('');
              }} className="text-[10px] px-2 py-1 bg-[#FFB800]/20 text-[#FFB800] rounded border border-[#FFB800]/30 hover:bg-[#FFB800]/30 shrink-0">
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
                {customCmds.map(function (c, i) {
              return <div key={i} className="flex items-center gap-2 mt-1 text-[10px]">
                    <code className="bg-white/10 rounded px-1.5 py-0.5 text-[#FFB800] font-mono">{c.trigger}</code>
                    <span className="text-white/40 flex-1 truncate">{c.reply}</span>
                    <button onClick={function () {
                  return setCustomCmds(function (p) {
                    var next = p.filter(function (_, j) {
                      return j !== i;
                    });
                    try {
                      localStorage.setItem('chatbot_custom_cmds', JSON.stringify(next));
                    } catch {}
                    return next;
                  });
                }} className="text-[#FF2040]/60 hover:text-[#FF2040]">
                      <X className="w-3 h-3" />
                    </button>
                  </div>;
            })}
              </div>

              {/* Scheduled announcements */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <p className="text-[10px] text-white/30 uppercase tracking-wider">Scheduled Announcement</p>
                  <div onClick={function () {
                return setSchedActive(function (v) {
                  return !v;
                });
              }} style={{
                width: 32,
                height: 18,
                borderRadius: 99,
                background: schedActive ? '#FF1564' : 'rgba(255,255,255,0.1)',
                position: 'relative',
                cursor: 'pointer',
                transition: 'background 0.2s',
                flexShrink: 0
              }}>
                    <div style={{
                  position: 'absolute',
                  top: 2,
                  left: schedActive ? 16 : 2,
                  width: 14,
                  height: 14,
                  borderRadius: '50%',
                  background: '#fff',
                  transition: 'left 0.2s'
                }} />
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <input placeholder="Announcement text…" value={schedMsg} onChange={function (e) {
                setSchedMsg(e.target.value);
                try {
                  localStorage.setItem('chatbot_sched_msg', e.target.value);
                } catch {}
              }} className="flex-1 bg-white/5 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/20 outline-none" />
                  <AppSelect value={schedInterval} className="bg-white/5 border border-white/10 rounded px-2 py-1 text-[11px] text-white/70 outline-none" onChange={function (e) {
                var v = Number(e.target.value);
                setSchedInterval(v);
                try {
                  localStorage.setItem('chatbot_sched_interval', String(v));
                } catch {}
              }}>
                    {[5, 10, 15, 20, 30].map(function (n) {
                  return <option key={n} value={n}>{n}m</option>;
                })}
                  </AppSelect>
                </div>
              </div>

              {/* Sent log */}
              {sentLog.length > 0 && <div>
                  <p className="text-[10px] text-white/25 uppercase tracking-wider mb-1 flex items-center gap-1">
                    <Clock className="w-2.5 h-2.5" /> Recent sends
                  </p>
                  <div className="space-y-0.5">
                    {sentLog.map(function (entry, i) {
                return <div key={i} className="flex items-start gap-2 text-[10px] text-white/30">
                        <span className="font-mono shrink-0">{entry.ts.toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit'
                    })}</span>
                        <span className="truncate">{entry.content}</span>
                      </div>;
              })}
                  </div>
                </div>}

              <p className="text-[11px] text-white/25 italic">
                AI auto-answers viewer questions ending with "?"
              </p>
            </div>
          </motion.div>}
      </AnimatePresence>
    </div>;
}