import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Shield, X, ChevronDown, ChevronUp, Plus, Eye, EyeOff, Loader2 } from 'lucide-react';
var PRESET_WORDS = ['spam', 'scam', 'hate', 'racist', 'nsfw', 'promo', 'follow4follow'];
var TIMEOUT_OPTIONS = [{
  label: '1 min',
  value: 1
}, {
  label: '5 min',
  value: 5
}, {
  label: '10 min',
  value: 10
}, {
  label: '1 hr',
  value: 60
}];
var ACTIONS = {
  hide: {
    label: 'Hide',
    icon: EyeOff,
    color: '#FF2040',
    bg: 'rgba(255,32,64,0.25)',
    border: 'rgba(255,32,64,0.4)'
  },
  flag: {
    label: 'Flag',
    icon: Eye,
    color: '#FF8C00',
    bg: 'rgba(255,140,0,0.2)',
    border: 'rgba(255,140,0,0.4)'
  }
};
export default function ChatModeration({
  collapsed: initCollapsed = true
}) {
  var [collapsed, setCollapsed] = useState(initCollapsed);
  var [wordInput, setWordInput] = useState('');
  var [newAction, setNewAction] = useState(function () {
    try {
      return localStorage.getItem('swmod_new_action') || 'hide';
    } catch {
      return 'hide';
    }
  });
  var [blockLinks, setBlockLinks] = useState(function () {
    try {
      var v = localStorage.getItem('swmod_blockLinks');
      return v === null ? true : v === 'true';
    } catch {
      return true;
    }
  });
  var [blockCaps, setBlockCaps] = useState(function () {
    try {
      var v = localStorage.getItem('swmod_blockCaps');
      return v === null ? true : v === 'true';
    } catch {
      return true;
    }
  });
  var [blockSpam, setBlockSpam] = useState(function () {
    try {
      var v = localStorage.getItem('swmod_blockSpam');
      return v === null ? true : v === 'true';
    } catch {
      return true;
    }
  });
  var [newAccountGate, setNewAccountGate] = useState(function () {
    try {
      return localStorage.getItem('swmod_account_gate') === 'true';
    } catch {
      return false;
    }
  });
  var [accountAge, setAccountAge] = useState(function () {
    try {
      var s = localStorage.getItem('swmod_account_age');
      return s ? Number(s) : 7;
    } catch {
      return 7;
    }
  });
  var [timeoutDuration, setTimeoutDuration] = useState(function () {
    try {
      var s = localStorage.getItem('swmod_timeout_dur');
      return s ? Number(s) : 5;
    } catch {
      return 5;
    }
  });
  useEffect(function () {
    try {
      localStorage.setItem('swmod_blockLinks', String(blockLinks));
    } catch {}
  }, [blockLinks]);
  useEffect(function () {
    try {
      localStorage.setItem('swmod_blockCaps', String(blockCaps));
    } catch {}
  }, [blockCaps]);
  useEffect(function () {
    try {
      localStorage.setItem('swmod_blockSpam', String(blockSpam));
    } catch {}
  }, [blockSpam]);
  useEffect(function () {
    try {
      localStorage.setItem('swmod_new_action', newAction);
    } catch {}
  }, [newAction]);
  useEffect(function () {
    try {
      localStorage.setItem('swmod_account_gate', String(newAccountGate));
    } catch {}
  }, [newAccountGate]);
  useEffect(function () {
    try {
      localStorage.setItem('swmod_account_age', String(accountAge));
    } catch {}
  }, [accountAge]);
  useEffect(function () {
    try {
      localStorage.setItem('swmod_timeout_dur', String(timeoutDuration));
    } catch {}
  }, [timeoutDuration]);
  var queryClient = useQueryClient();
  var {
    data: user
  } = useQuery({
    queryKey: ['currentUser'],
    queryFn: function () {
      return base44.auth.me();
    }
  });
  var wordsKey = ['blocked-words-own', user && user.id];
  var {
    data: words = [],
    isLoading
  } = useQuery({
    queryKey: wordsKey,
    queryFn: function () {
      return base44.entities.BlockedWord.filter({
        creator_id: user.id
      }, '-created_date', 200);
    },
    enabled: !!(user && user.id)
  });
  var addWord = useMutation({
    mutationFn: function (word) {
      return base44.entities.BlockedWord.create({
        creator_id: user.id,
        word,
        action: newAction
      });
    },
    onSuccess: function () {
      return queryClient.invalidateQueries({
        queryKey: wordsKey
      });
    },
    onError: function () {
      return toast.error('Could not save that word');
    }
  });
  var removeWord = useMutation({
    mutationFn: function (id) {
      return base44.entities.BlockedWord.delete(id);
    },
    onSuccess: function () {
      return queryClient.invalidateQueries({
        queryKey: wordsKey
      });
    },
    onError: function () {
      return toast.error('Could not remove that word');
    }
  });
  var setWordAction = useMutation({
    mutationFn: function ({
      id,
      action
    }) {
      return base44.entities.BlockedWord.update(id, {
        action
      });
    },
    onSuccess: function () {
      return queryClient.invalidateQueries({
        queryKey: wordsKey
      });
    },
    onError: function () {
      return toast.error('Could not update that word');
    }
  });
  var clearAll = useMutation({
    mutationFn: function () {
      return Promise.all(words.map(function (w) {
        return base44.entities.BlockedWord.delete(w.id);
      }));
    },
    onSuccess: function () {
      return queryClient.invalidateQueries({
        queryKey: wordsKey
      });
    },
    onError: function () {
      return toast.error('Could not clear list');
    }
  });
  var handleAdd = function () {
    var w = wordInput.trim().toLowerCase();
    if (!w) return;
    if (words.some(function (x) {
      return (x.word || '').toLowerCase() === w;
    })) {
      toast.error('Already watching that word');
      setWordInput('');
      return;
    }
    addWord.mutate(w);
    setWordInput('');
  };
  var hideCount = words.filter(function (w) {
    return w.action === 'hide';
  }).length;
  var flagCount = words.filter(function (w) {
    return w.action !== 'hide';
  }).length;
  return <div className="bg-[rgba(3,3,10,0.9)] border border-[rgba(255,184,0,0.2)] rounded-xl overflow-hidden" style={{
    backdropFilter: 'blur(12px)'
  }}>
      <button onClick={function () {
      return setCollapsed(!collapsed);
    }} className="w-full px-3 py-2 flex items-center justify-between hover:bg-white/5">
        <div className="flex items-center gap-2">
          <Shield className="w-3 h-3 text-[#00F5FF]" />
          <span className="text-xs font-semibold text-[#FFB800] uppercase tracking-wider">Auto-Moderation</span>
          <span style={{
          fontSize: 11,
          fontWeight: 900,
          padding: '2px 8px',
          borderRadius: 99,
          background: 'rgba(0,245,255,0.1)',
          color: '#00F5FF',
          border: '1px solid rgba(0,245,255,0.3)'
        }}>
            {words.length} watching
          </span>
        </div>
        {collapsed ? <ChevronDown className="w-3 h-3 text-white/40" /> : <ChevronUp className="w-3 h-3 text-white/40" />}
      </button>

      {!collapsed && <motion.div initial={{
      height: 0
    }} animate={{
      height: 'auto'
    }} className="overflow-hidden px-3 pb-3 space-y-3">
          {/* Live tally of the word filter */}
          <div className="grid grid-cols-3 gap-1">
            <div className="bg-white/5 rounded p-1.5 text-center">
              <p className="text-[10px] text-white/40">Watching</p>
              <p className="text-sm font-bold text-[#FFB800]">{words.length}</p>
            </div>
            <div className="bg-white/5 rounded p-1.5 text-center">
              <p className="text-[10px] text-white/40">Hidden</p>
              <p className="text-sm font-bold text-[#FF2040]">{hideCount}</p>
            </div>
            <div className="bg-white/5 rounded p-1.5 text-center">
              <p className="text-[10px] text-white/40">Flagged</p>
              <p className="text-sm font-bold text-[#FF8C00]">{flagCount}</p>
            </div>
          </div>

          {/* Word filter */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <p className="text-[10px] text-white/40 uppercase">Watch List</p>
              {words.length > 0 && <button onClick={function () {
            return clearAll.mutate();
          }} disabled={clearAll.isPending} className="text-[9px] font-bold disabled:opacity-40" style={{
            color: 'rgba(255,32,64,0.6)'
          }}>
                  Clear all
                </button>}
            </div>
            <p className="text-[10px] leading-snug" style={{
          color: 'rgba(255,255,255,0.3)'
        }}>
              These words are checked on every chat message in your live streams.
            </p>
            <div className="flex gap-1">
              <input value={wordInput} onChange={function (e) {
            return setWordInput(e.target.value);
          }} onKeyDown={function (e) {
            return e.key === 'Enter' && handleAdd();
          }} placeholder="Add word..." aria-label="Add a word to watch for" style={{
            width: '100%',
            padding: '10px 14px',
            background: 'rgba(3,3,10,0.85)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: 8,
            color: '#fff',
            fontSize: 10,
            outline: 'none',
            boxSizing: 'border-box',
            fontFamily: 'Barlow Condensed, sans-serif',
            height: 24,
            flex: 1
          }} />
              <button onClick={handleAdd} disabled={addWord.isPending} aria-label="Add word" className="w-6 h-6 rounded bg-[#FFB800]/10 border border-[#FFB800]/30 flex items-center justify-center hover:bg-[#FFB800]/20 disabled:opacity-40">
                <Plus className="w-3 h-3 text-[#FFB800]" />
              </button>
            </div>

            {/* What a new word should do */}
            <div className="flex gap-1">
              {Object.entries(ACTIONS).map(function ([id, cfg]) {
            var Icon = cfg.icon;
            var active = newAction === id;
            return <button key={id} onClick={function () {
              return setNewAction(id);
            }} className="flex-1 flex items-center justify-center gap-1 py-1 rounded border text-[10px] font-bold transition-all" style={{
              background: active ? cfg.bg : 'transparent',
              borderColor: active ? cfg.border : 'rgba(255,255,255,0.1)',
              color: active ? cfg.color : 'rgba(255,255,255,0.4)'
            }}>
                    <Icon className="w-3 h-3" /> {cfg.label} new words
                  </button>;
          })}
            </div>

            {/* Quick-add presets */}
            <div className="flex flex-wrap gap-1">
              {PRESET_WORDS.filter(function (p) {
            return !words.some(function (w) {
              return w.word === p;
            });
          }).map(function (p) {
            return <button key={p} onClick={function () {
              addWord.mutate(p);
            }} className="text-[9px] font-bold px-1.5 py-0.5 rounded border transition-all hover:opacity-80" style={{
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.1)',
              color: 'rgba(255,255,255,0.35)'
            }}>
                  + {p}
                </button>;
          })}
            </div>

            {isLoading ? <div className="flex items-center gap-2 py-2 text-[10px] text-white/30">
                <Loader2 className="w-3 h-3 animate-spin" /> Loading your list…
              </div> : words.length === 0 ? <p className="text-[10px] py-1" style={{
          color: 'rgba(255,255,255,0.25)'
        }}>
                No words yet — add one above and it applies to your next live stream.
              </p> : <div className="flex flex-wrap gap-1">
                {words.map(function (w) {
            var cfg = ACTIONS[w.action] || ACTIONS.hide;
            var Icon = cfg.icon;
            var nextAction = w.action === 'hide' ? 'flag' : 'hide';
            return <span key={w.id} style={{
              fontSize: 11,
              fontWeight: 900,
              padding: '2px 6px',
              borderRadius: 99,
              background: cfg.bg,
              border: `1px solid ${cfg.border}`,
              color: cfg.color,
              display: 'flex',
              alignItems: 'center',
              gap: 4
            }}>
                      <button onClick={function () {
                return setWordAction.mutate({
                  id: w.id,
                  action: nextAction
                });
              }} title={`Switch to ${ACTIONS[nextAction].label.toLowerCase()}`} aria-label={`${w.word} — currently ${cfg.label.toLowerCase()}, tap to ${ACTIONS[nextAction].label.toLowerCase()}`} style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                padding: 0,
                color: 'inherit',
                display: 'flex',
                alignItems: 'center'
              }}>
                        <Icon className="w-2.5 h-2.5" />
                      </button>
                      {w.word}
                      <button onClick={function () {
                return removeWord.mutate(w.id);
              }} aria-label={`Remove ${w.word}`} style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                padding: 0,
                color: 'inherit',
                display: 'flex',
                alignItems: 'center'
              }}>
                        <X className="w-2 h-2" />
                      </button>
                    </span>;
          })}
              </div>}
          </div>

          {/* Toggles */}
          <div className="space-y-2">
            {[{
          label: 'Block URLs in chat',
          state: blockLinks,
          set: setBlockLinks
        }, {
          label: 'Block >70% caps messages',
          state: blockCaps,
          set: setBlockCaps
        }, {
          label: 'Spam detection (10s)',
          state: blockSpam,
          set: setBlockSpam
        }].map(function (item) {
          return <div key={item.label} className="flex items-center justify-between">
                <span className="text-[10px] text-white/60">{item.label}</span>
                <div onClick={function () {
              return item.set(!item.state);
            }} style={{
              width: 40,
              height: 22,
              borderRadius: 99,
              background: item.state ? '#FF1564' : 'rgba(255,255,255,0.1)',
              position: 'relative',
              cursor: 'pointer',
              transition: 'background 0.2s',
              flexShrink: 0
            }}><div style={{
                position: 'absolute',
                top: 3,
                left: item.state ? 21 : 3,
                width: 16,
                height: 16,
                borderRadius: '50%',
                background: '#fff',
                transition: 'left 0.2s'
              }} /></div>
              </div>;
        })}
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-white/60">Account age gate</span>
              <div className="flex items-center gap-1">
                {newAccountGate && <input type="number" value={accountAge} onChange={function (e) {
              return setAccountAge(Number(e.target.value));
            }} style={{
              width: 40,
              height: 20,
              fontSize: 11,
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.2)',
              borderRadius: 4,
              color: '#fff',
              textAlign: 'center',
              padding: 0,
              outline: 'none',
              boxSizing: 'border-box'
            }} />}
                <div onClick={function () {
              return setNewAccountGate(function (v) {
                return !v;
              });
            }} style={{
              width: 40,
              height: 22,
              borderRadius: 99,
              background: newAccountGate ? '#FF1564' : 'rgba(255,255,255,0.1)',
              position: 'relative',
              cursor: 'pointer',
              transition: 'background 0.2s',
              flexShrink: 0
            }}><div style={{
                position: 'absolute',
                top: 3,
                left: newAccountGate ? 21 : 3,
                width: 16,
                height: 16,
                borderRadius: '50%',
                background: '#fff',
                transition: 'left 0.2s'
              }} /></div>
              </div>
            </div>
          </div>

          {/* Timeout duration */}
          <div className="space-y-1">
            <p className="text-[10px] text-white/40">Auto-timeout duration</p>
            <div className="flex gap-1">
              {TIMEOUT_OPTIONS.map(function (o) {
            return <button key={o.value} onClick={function () {
              return setTimeoutDuration(o.value);
            }} className={`flex-1 text-[10px] py-1 rounded border transition-all ${timeoutDuration === o.value ? 'border-[#FFB800] text-[#FFB800] bg-[#FFB800]/10' : 'border-white/10 text-white/40'}`}>
                  {o.label}
                </button>;
          })}
            </div>
          </div>
        </motion.div>}
    </div>;
}