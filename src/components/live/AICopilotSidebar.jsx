import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, MessageSquare, Zap, TrendingUp, Heart, AlertTriangle, Copy, RefreshCw, ChevronDown, ChevronUp, X, Pin, PinOff, ToggleLeft, ToggleRight, Send } from 'lucide-react';
import { toast } from 'sonner';
var INSIGHT_CONFIG = {
  conversation_starter: {
    icon: MessageSquare,
    color: '#FFB800',
    label: 'Talk About',
    bg: 'rgba(255,184,0,0.08)'
  },
  thank_you: {
    icon: Heart,
    color: '#FF2040',
    label: 'Thank You',
    bg: 'rgba(255,32,64,0.08)'
  },
  chat_spike: {
    icon: Zap,
    color: '#FFB800',
    label: '⚡ Spike',
    bg: 'rgba(255,184,0,0.08)'
  },
  trending_topic: {
    icon: TrendingUp,
    color: '#FFB800',
    label: 'Trending',
    bg: 'rgba(255,184,0,0.08)'
  },
  performance_tip: {
    icon: TrendingUp,
    color: '#00FF88',
    label: 'Pro Tip',
    bg: 'rgba(0,255,136,0.08)'
  },
  sentiment_shift: {
    icon: AlertTriangle,
    color: '#FF8C00',
    label: 'Mood Shift',
    bg: 'rgba(255,140,0,0.08)'
  }
};
var QUICK_RESPONSES = [{
  label: '🙏 Thanks',
  text: 'Thank you all so much! You guys are the best! 🙏'
}, {
  label: '🔥 Hype',
  text: 'LET\'S GOOO!! This is insane! 🔥🔥🔥'
}, {
  label: '📣 CTA',
  text: 'If you\'re enjoying this, smash that follow button! It really helps! 💪'
}, {
  label: '🎯 Poll',
  text: 'Drop a 1 or 2 in chat — I\'m about to launch a poll!'
}, {
  label: '👋 Welcome',
  text: 'Hey welcome everyone just joining! We\'re live right now! 👋'
}, {
  label: '💬 Q&A',
  text: 'Q&A mode — ask me ANYTHING in chat right now!'
}];
function SentimentMeter({
  score
}) {
  var color = score >= 70 ? '#00FF88' : score >= 40 ? '#FFB800' : '#FF2040';
  var label = score >= 70 ? 'Positive' : score >= 40 ? 'Neutral' : 'Negative';
  return <div className="space-y-1.5">
      <div className="flex justify-between items-center">
        <span className="text-[11px] font-bold uppercase text-white/40" style={{
        fontFamily: 'Barlow Condensed, sans-serif',
        letterSpacing: '0.1em'
      }}>
          Chat Sentiment
        </span>
        <span className="text-[10px] font-black" style={{
        color
      }}>{label} · {score}</span>
      </div>
      <div className="h-1.5 rounded-full overflow-hidden" style={{
      background: 'rgba(255,255,255,0.08)'
    }}>
        <motion.div className="h-full rounded-full" animate={{
        width: `${score}%`
      }} transition={{
        duration: 0.8
      }} style={{
        background: `linear-gradient(90deg, ${color}66, ${color})`
      }} />
      </div>
    </div>;
}
function InsightCard({
  insight,
  onDismiss,
  onCopy,
  onPin,
  pinned
}) {
  var cfg = INSIGHT_CONFIG[insight.type] || INSIGHT_CONFIG.conversation_starter;
  var Icon = cfg.icon;
  return <motion.div initial={{
    opacity: 0,
    y: -8
  }} animate={{
    opacity: 1,
    y: 0
  }} exit={{
    opacity: 0,
    x: 20
  }} className="rounded-xl p-3 space-y-2 relative group" style={{
    background: pinned ? `${cfg.color}18` : cfg.bg,
    border: `1px solid ${pinned ? cfg.color + '50' : cfg.color + '25'}`
  }}>
      <div className="flex items-start gap-2">
        <div className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5" style={{
        background: `${cfg.color}15`
      }}>
          <Icon className="w-3 h-3" style={{
          color: cfg.color
        }} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-black uppercase" style={{
            color: cfg.color,
            fontFamily: 'Barlow Condensed, sans-serif',
            letterSpacing: '0.08em'
          }}>
              {cfg.label}
            </span>
            {pinned && <span className="text-[9px] font-bold px-1 rounded" style={{
            background: `${cfg.color}20`,
            color: cfg.color
          }}>PINNED</span>}
          </div>
          <p className="text-[11px] text-white/80 leading-relaxed mt-0.5">{insight.content}</p>
        </div>
        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
          <button onClick={function () {
          return onPin(insight.id);
        }} className="w-5 h-5 flex items-center justify-center rounded text-white/30 hover:text-[#FFB800] transition-colors" title={pinned ? 'Unpin' : 'Pin'}>
            {pinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
          </button>
          <button onClick={function () {
          return onCopy(insight.content);
        }} className="w-5 h-5 flex items-center justify-center rounded text-white/30 hover:text-white transition-colors">
            <Copy className="w-3 h-3" />
          </button>
          <button onClick={function () {
          return onDismiss(insight.id);
        }} className="w-5 h-5 flex items-center justify-center rounded text-white/30 hover:text-[#FF2040] transition-colors">
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>
      {insight.urgency === 'high' && <div className="flex items-center gap-1">
          <div className="w-1.5 h-1.5 rounded-full animate-pulse" style={{
        background: cfg.color
      }} />
          <span className="text-[11px] font-bold uppercase" style={{
        color: cfg.color,
        opacity: 0.7
      }}>Act Now</span>
        </div>}
    </motion.div>;
}
export default function AICopilotSidebar({
  roomId,
  isHost,
  viewerCount,
  onSendToChat
}) {
  var [collapsed, setCollapsed] = useState(function () {
    try {
      return localStorage.getItem('ai_copilot_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  var [showResponses, setShowResponses] = useState(false);
  var [customPrompt, setCustomPrompt] = useState('');
  var [customAnswer, setCustomAnswer] = useState(null);
  var [insights, setInsights] = useState([]);
  var [sentimentScore, setSentimentScore] = useState(65);
  var [trendingTopics, setTrendingTopics] = useState([]);
  var [retentionPrediction, setRetentionPrediction] = useState(null);
  var [lastAnalyzed, setLastAnalyzed] = useState(null);
  var [dismissed, setDismissed] = useState(new Set());
  var [pinned, setPinned] = useState(new Set());
  var [autoAnalyze, setAutoAnalyze] = useState(function () {
    try {
      return localStorage.getItem('ai_copilot_auto_analyze') !== 'false';
    } catch {
      return true;
    }
  });
  var analyzeIntervalRef = useRef(null);
  var {
    data: recentMessages = []
  } = useQuery({
    queryKey: ['copilot-messages', roomId],
    queryFn: function () {
      return base44.entities.Message.filter({
        room_id: roomId
      }, '-created_date', 40);
    },
    enabled: !!roomId && isHost,
    refetchInterval: 15000
  });
  var analyzeMutation = useMutation({
    mutationFn: function () {
      var msgLines = recentMessages.map(function (m) {
        return `${m.user_name || 'User'}: ${m.content}`;
      }).join('\n');
      return base44.integrations.Core.InvokeLLM({
        prompt: `Analyze these live stream chat messages (${viewerCount} viewers) and return host insights as JSON with:
- sentiment_score: number 0-100
- trending_topics: array of strings (top 5 words/phrases)
- retention_prediction: number 0-100 (likelihood viewers stay for next 5 min)
- insights: array of { type: "conversation_starter"|"thank_you"|"chat_spike"|"trending_topic"|"performance_tip"|"sentiment_shift", content: string, urgency: "low"|"medium"|"high" }

Messages:\n${msgLines}`,
        response_json_schema: {
          type: 'object',
          properties: {
            sentiment_score: {
              type: 'number'
            },
            trending_topics: {
              type: 'array',
              items: {
                type: 'string'
              }
            },
            retention_prediction: {
              type: 'number'
            },
            insights: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  type: {
                    type: 'string'
                  },
                  content: {
                    type: 'string'
                  },
                  urgency: {
                    type: 'string'
                  }
                }
              }
            }
          }
        }
      });
    },
    onSuccess: function (data) {
      if (!data) return;
      setSentimentScore(data.sentiment_score != null ? data.sentiment_score : 65);
      setTrendingTopics(data.trending_topics || []);
      if (data.retention_prediction != null) setRetentionPrediction(data.retention_prediction);
      var newInsights = (data.insights || []).map(function (ins, i) {
        return {
          ...ins,
          id: `${Date.now()}-${i}`
        };
      });
      setInsights(function (prev) {
        return [...newInsights, ...prev].slice(0, 6);
      });
      setLastAnalyzed(new Date());
    },
    onError: function () {
      return toast.error('Failed to analyze chat.');
    }
  });
  useEffect(function () {
    if (!isHost || !roomId) return;
    analyzeIntervalRef.current = setInterval(function () {
      if (autoAnalyze && recentMessages.length >= 3) analyzeMutation.mutate();
    }, 45000);
    return function () {
      return clearInterval(analyzeIntervalRef.current);
    };
  }, [isHost, roomId, autoAnalyze, recentMessages.length]);
  var customMutation = useMutation({
    mutationFn: function (prompt) {
      return base44.integrations.Core.InvokeLLM({
        prompt: `You are a live stream AI copilot. The host asks: "${prompt}"\nContext: ${viewerCount} viewers, recent messages: ${recentMessages.slice(0, 10).map(function (m) {
          return m.content;
        }).join(' | ')}\nRespond in 1-2 concise sentences.`
      });
    },
    onSuccess: function (data) {
      setCustomAnswer(typeof data === 'string' ? data : data && data.content || JSON.stringify(data));
    },
    onError: function () {
      return toast.error('AI query failed');
    }
  });
  var handleDismiss = function (id) {
    setDismissed(function (prev) {
      return new Set([...prev, id]);
    });
    setPinned(function (prev) {
      var n = new Set(prev);
      n.delete(id);
      return n;
    });
  };
  var handleCopy = function (text) {
    return navigator.clipboard.writeText(text).then(function () {
      return toast.success('Copied!');
    }).catch(function () {
      return toast.error('Copy failed.');
    });
  };
  var handlePin = function (id) {
    return setPinned(function (prev) {
      var n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };
  var handleQuickResponse = function (text) {
    if (onSendToChat) {
      onSendToChat(text);
      toast.success('Sent to chat!');
    } else {
      navigator.clipboard.writeText(text).then(function () {
        return toast.success('Copied! Paste in chat');
      });
    }
  };
  var visibleInsights = insights.filter(function (i) {
    return !dismissed.has(i.id);
  });
  var pinnedInsights = visibleInsights.filter(function (i) {
    return pinned.has(i.id);
  });
  var otherInsights = visibleInsights.filter(function (i) {
    return !pinned.has(i.id);
  });
  var sortedInsights = [...pinnedInsights, ...otherInsights];

  // Word cloud: top-5 topics rendered as sized pills
  var topicBubbles = trendingTopics.slice(0, 5);
  if (!isHost) return null;
  return <div className="rounded-2xl overflow-hidden" style={{
    background: 'rgba(11,11,24,0.95)',
    border: '1px solid rgba(255,184,0,0.2)'
  }}>
      {/* Header */}
      <button onClick={function () {
      var n = !collapsed;
      setCollapsed(n);
      try {
        localStorage.setItem('ai_copilot_collapsed', String(n));
      } catch {}
    }} className="w-full flex items-center justify-between px-3 py-2.5 transition-all hover:bg-white/5">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg flex items-center justify-center" style={{
          background: 'linear-gradient(135deg, rgba(255,184,0,0.3), rgba(255,184,0,0.3))'
        }}>
            <Sparkles className="w-3.5 h-3.5 text-[#FF8C00]" />
          </div>
          <span className="text-xs font-black uppercase" style={{
          fontFamily: 'Barlow Condensed, sans-serif',
          color: '#FFB800',
          letterSpacing: '0.08em'
        }}>
            AI Copilot
          </span>
          {visibleInsights.length > 0 && <span className="text-[11px] px-1.5 py-0.5 rounded-full font-bold" style={{
          background: 'rgba(255,184,0,0.2)',
          color: '#FFB800'
        }}>
              {visibleInsights.length}
            </span>}
        </div>
        <div className="flex items-center gap-2">
          {/* Auto-analyze toggle */}
          <button onClick={function (e) {
          e.stopPropagation();
          var n = !autoAnalyze;
          setAutoAnalyze(n);
          try {
            localStorage.setItem('ai_copilot_auto_analyze', String(n));
          } catch {}
          ;
        }} className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold transition-all" style={{
          color: autoAnalyze ? '#00FF88' : 'rgba(255,255,255,0.25)'
        }} title={autoAnalyze ? 'Auto-analyze ON' : 'Auto-analyze OFF'}>
            {autoAnalyze ? <ToggleRight className="w-3.5 h-3.5" /> : <ToggleLeft className="w-3.5 h-3.5" />}
            Auto
          </button>
          <button onClick={function (e) {
          e.stopPropagation();
          analyzeMutation.mutate();
        }} disabled={analyzeMutation.isPending || recentMessages.length < 3} className="flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold transition-all disabled:opacity-40" style={{
          background: 'rgba(255,184,0,0.15)',
          color: '#FFB800',
          border: '1px solid rgba(255,184,0,0.2)'
        }}>
            <RefreshCw className={`w-2.5 h-2.5 ${analyzeMutation.isPending ? 'animate-spin' : ''}`} />
            Analyze
          </button>
          {collapsed ? <ChevronDown className="w-3.5 h-3.5 text-white/40" /> : <ChevronUp className="w-3.5 h-3.5 text-white/40" />}
        </div>
      </button>

      <AnimatePresence initial={false}>
        {!collapsed && <motion.div initial={{
        height: 0,
        opacity: 0
      }} animate={{
        height: 'auto',
        opacity: 1
      }} exit={{
        height: 0,
        opacity: 0
      }} className="overflow-hidden">
            <div className="px-3 pb-3 space-y-3">
              <SentimentMeter score={sentimentScore} />

              {/* Retention prediction */}
              {retentionPrediction != null && <div className="flex items-center justify-between text-[11px]">
                  <span className="text-white/40 uppercase font-bold" style={{
              fontFamily: 'Barlow Condensed, sans-serif'
            }}>
                    Viewer Retention (5min)
                  </span>
                  <span className="font-black" style={{
              color: retentionPrediction >= 70 ? '#00FF88' : retentionPrediction >= 40 ? '#FFB800' : '#FF2040'
            }}>
                    {retentionPrediction}%
                  </span>
                </div>}

              {/* Trending word cloud */}
              {topicBubbles.length > 0 && <div>
                  <p className="text-[10px] text-white/30 uppercase font-bold mb-1.5" style={{
              fontFamily: 'Barlow Condensed, sans-serif'
            }}>Trending in chat</p>
                  <div className="flex flex-wrap gap-1.5">
                    {topicBubbles.map(function (t, i) {
                return <span key={t} className="px-2 py-0.5 rounded-full font-bold" style={{
                  fontSize: `${Math.max(9, 12 - i * 0.6)}px`,
                  background: 'rgba(255,184,0,0.12)',
                  color: '#FFB800',
                  border: '1px solid rgba(255,184,0,0.18)',
                  opacity: 1 - i * 0.12
                }}>
                        #{t}
                      </span>;
              })}
                  </div>
                </div>}

              {/* Quick responses */}
              <div>
                <button onClick={function () {
              return setShowResponses(function (v) {
                return !v;
              });
            }} className="flex items-center gap-1.5 text-[11px] font-bold uppercase transition-colors" style={{
              color: showResponses ? '#FFB800' : 'rgba(255,255,255,0.35)',
              fontFamily: 'Barlow Condensed, sans-serif'
            }}>
                  <Send className="w-3 h-3" />
                  Quick Responses
                  {showResponses ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
                <AnimatePresence>
                  {showResponses && <motion.div initial={{
                height: 0,
                opacity: 0
              }} animate={{
                height: 'auto',
                opacity: 1
              }} exit={{
                height: 0,
                opacity: 0
              }} className="overflow-hidden mt-1.5 grid grid-cols-2 gap-1.5">
                      {QUICK_RESPONSES.map(function (r) {
                  return <button key={r.label} onClick={function () {
                    return handleQuickResponse(r.text);
                  }} className="text-[10px] font-bold px-2 py-1.5 rounded-lg text-left transition-all hover:bg-white/10" style={{
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    color: 'rgba(255,255,255,0.7)'
                  }}>
                          {r.label}
                        </button>;
                })}
                    </motion.div>}
                </AnimatePresence>
              </div>

              {/* Ask AI anything */}
              <div className="space-y-1.5">
                <p className="text-[10px] uppercase font-bold text-white/30" style={{
              fontFamily: 'Barlow Condensed, sans-serif'
            }}>Ask AI</p>
                <div className="flex gap-1">
                  <input value={customPrompt} onChange={function (e) {
                return setCustomPrompt(e.target.value);
              }} onKeyDown={function (e) {
                return e.key === 'Enter' && customPrompt.trim() && customMutation.mutate(customPrompt.trim());
              }} placeholder="e.g. Should I take a break soon?" style={{
                flex: 1,
                padding: '6px 8px',
                background: 'rgba(3,3,10,0.85)',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: 8,
                color: '#fff',
                fontSize: 11,
                outline: 'none'
              }} />
                  <button onClick={function () {
                return customPrompt.trim() && customMutation.mutate(customPrompt.trim());
              }} disabled={!customPrompt.trim() || customMutation.isPending} className="px-2 py-1 rounded-lg text-[11px] font-bold disabled:opacity-40" style={{
                background: 'rgba(255,184,0,0.15)',
                color: '#FFB800',
                border: '1px solid rgba(255,184,0,0.2)'
              }}>
                    <Send className="w-3 h-3" />
                  </button>
                </div>
                {customAnswer && <motion.div initial={{
              opacity: 0
            }} animate={{
              opacity: 1
            }} className="px-2 py-2 rounded-lg text-[11px] text-white/70 leading-relaxed" style={{
              background: 'rgba(255,184,0,0.06)',
              border: '1px solid rgba(255,184,0,0.15)'
            }}>
                    {customAnswer}
                  </motion.div>}
              </div>

              {/* Insights */}
              {sortedInsights.length === 0 ? <div className="text-center py-4">
                  <p className="text-[10px] text-white/30">
                    {recentMessages.length < 3 ? 'Waiting for chat activity...' : 'Click Analyze to get suggestions'}
                  </p>
                </div> : <div className="space-y-2">
                  <AnimatePresence>
                    {sortedInsights.map(function (insight) {
                return <InsightCard key={insight.id} insight={insight} onDismiss={handleDismiss} onCopy={handleCopy} onPin={handlePin} pinned={pinned.has(insight.id)} />;
              })}
                  </AnimatePresence>
                </div>}

              {lastAnalyzed && <p className="text-[11px] text-white/20 text-right">Last: {lastAnalyzed.toLocaleTimeString()}</p>}
            </div>
          </motion.div>}
      </AnimatePresence>
    </div>;
}