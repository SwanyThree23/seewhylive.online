import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { BarChart2, Plus, X, ChevronRight, Check, Trash2, Clock } from 'lucide-react';
import { toast } from 'sonner';
import AppSelect from '@/components/ui/AppSelect';
var POLL_TEMPLATES = [{
  q: 'Which topic next?',
  opts: ['Deep dive', 'Quick tips', 'Q&A']
}, {
  q: "How's the stream?",
  opts: ['Loving it!', "It's okay", 'Lost me...']
}, {
  q: 'Pick the vibe!',
  opts: ['Chill', 'Hype', 'Educational']
}, {
  q: 'Your skill level?',
  opts: ['Beginner', 'Intermediate', 'Expert']
}];
function PollResults({
  poll,
  votes,
  currentUser,
  onVote,
  onEnd
}) {
  var totalVotes = Object.values(votes).reduce(function (a, b) {
    return a + b;
  }, 0);
  var userVote = poll.options ? poll.options.findIndex(function (_, i) {
    return votes['user_' + (currentUser && currentUser.id) + '_' + i];
  }) : -1;
  return <div className="space-y-2">
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs font-bold text-white">{poll.question}</p>
        {onEnd && <button onClick={onEnd} style={{
        height: 24,
        padding: '0 4px',
        fontSize: 10,
        background: 'transparent',
        border: 'none',
        cursor: 'pointer',
        color: '#FF4444',
        fontFamily: 'Barlow Condensed, sans-serif'
      }}>
            End Poll
          </button>}
      </div>
      {poll.options && poll.options.map(function (option, i) {
      var count = votes[i] || 0;
      var pct = totalVotes > 0 ? Math.round(count / totalVotes * 100) : 0;
      var isWinner = totalVotes > 0 && count === Math.max(...poll.options.map(function (_, j) {
        return votes[j] || 0;
      }));
      return <button key={i} onClick={function () {
        return onVote && onVote(i);
      }} disabled={!onVote} className="w-full text-left">
            <div className="relative h-8 rounded-lg overflow-hidden border border-white/10">
              <motion.div initial={{
            width: 0
          }} animate={{
            width: `${pct}%`
          }} transition={{
            duration: 0.6,
            ease: 'easeOut'
          }} className={`absolute inset-y-0 left-0 ${isWinner ? 'bg-[#FFB800]/30' : 'bg-white/10'}`} />
              <div className="absolute inset-0 flex items-center justify-between px-2.5">
                <span className="text-[11px] font-medium text-white">{option}</span>
                <span className={`text-[11px] font-bold ${isWinner ? 'text-[#FFB800]' : 'text-white/60'}`}>{pct}%</span>
              </div>
            </div>
          </button>;
    })}
      <p className="text-[10px] text-white/30 text-right">{totalVotes} vote{totalVotes !== 1 ? 's' : ''}</p>
    </div>;
}
export default function LivePoll({
  roomId,
  isHost
}) {
  var {
    data: currentUser
  } = useQuery({
    queryKey: ['currentUser'],
    queryFn: function () {
      return base44.auth.me();
    }
  });
  var qc = useQueryClient();
  var [creating, setCreating] = useState(false);
  var [question, setQuestion] = useState('');
  var [options, setOptions] = useState(['', '']);
  var [votes, setVotes] = useState({});
  var [userVotedOption, setUserVotedOption] = useState(null);
  var [pollDuration, setPollDuration] = useState(function () {
    try {
      var s = localStorage.getItem('poll_duration');
      return s !== null ? Number(s) : 0;
    } catch {
      return 0;
    }
  });
  var [pollSecondsLeft, setPollSecondsLeft] = useState(null);
  var {
    data: activePoll
  } = useQuery({
    queryKey: ['livepoll', roomId],
    queryFn: function () {
      return base44.entities.Poll.filter({
        room_id: roomId,
        status: 'active'
      }).then(function (r) {
        return r[0];
      });
    },
    enabled: !!roomId,
    refetchInterval: 5000
  });

  // Restore voted option from localStorage when active poll loads
  useEffect(function () {
    if (!activePoll && activePoll.id) return;
    try {
      var saved = localStorage.getItem(`poll_voted_${activePoll.id}`);
      if (saved !== null) setUserVotedOption(Number(saved));
    } catch {}
  }, [activePoll && activePoll.id]);

  // Subscribe to poll vote updates in real-time
  useEffect(function () {
    if (!activePoll && activePoll.id) return;
    var unsub = base44.entities.PollVote.subscribe(function (event) {
      if (!event.data || event.data.poll_id !== activePoll.id) return;
      qc.invalidateQueries({
        queryKey: ['pollvotes', activePoll.id]
      });
    });
    return unsub;
  }, [activePoll && activePoll.id, qc]);
  var {
    data: pollVotes = []
  } = useQuery({
    queryKey: ['pollvotes', activePoll && activePoll.id],
    queryFn: function () {
      return base44.entities.PollVote.filter({
        poll_id: activePoll.id
      });
    },
    enabled: !!activePoll && activePoll.id,
    refetchInterval: 3000
  });

  // Tally votes by option index
  var voteTally = pollVotes.reduce(function (acc, v) {
    acc[v.option_index] = (acc[v.option_index] || 0) + 1;
    return acc;
  }, {});

  // Poll countdown timer
  useEffect(function () {
    if (!activePoll) {
      setPollSecondsLeft(null);
      return;
    }
    if (!activePoll.duration_seconds) return;
    var elapsed = Math.floor((Date.now() - new Date(activePoll.created_at).getTime()) / 1000);
    var left = activePoll.duration_seconds - elapsed;
    if (left <= 0) {
      setPollSecondsLeft(0);
      return;
    }
    setPollSecondsLeft(left);
    var tick = setInterval(function () {
      return setPollSecondsLeft(function (s) {
        return s !== null && s > 0 ? s - 1 : 0;
      });
    }, 1000);
    return function () {
      return clearInterval(tick);
    };
  }, [activePoll && activePoll.id]);
  var createPollMutation = useMutation({
    mutationFn: function () {
      return base44.entities.Poll.create({
        room_id: roomId,
        question: question.trim(),
        options: options.filter(function (o) {
          return o.trim();
        }),
        status: 'active',
        created_at: new Date().toISOString(),
        ...(pollDuration > 0 && {
          duration_seconds: pollDuration
        })
      });
    },
    onSuccess: function () {
      qc.invalidateQueries({
        queryKey: ['livepoll', roomId]
      });
      setCreating(false);
      setQuestion('');
      setOptions(['', '']);
      setPollDuration(0);
      toast.success('Poll launched!');
    },
    onError: function () {
      return toast.error('Failed to launch poll.');
    }
  });
  var endPollMutation = useMutation({
    mutationFn: function () {
      return base44.entities.Poll.update(activePoll.id, {
        status: 'ended'
      });
    },
    onSuccess: async function () {
      qc.invalidateQueries({
        queryKey: ['livepoll', roomId]
      });
      // Post summary to activity feed
      var _sorted = Object.entries(voteTally).sort(function (a, b) {
        return b[1] - a[1];
      });
      var _winIdx = _sorted[0] && _sorted[0][0] || null;
      var winner = activePoll.options && _winIdx !== null ? activePoll.options[_winIdx] : null;
      if (winner) {
        base44.entities.Activity.create({
          user_id: roomId,
          type: 'room_joined',
          title: `Poll ended: "${activePoll.question}"`,
          description: `Winner: "${winner}" with ${Object.values(voteTally)[0] || 0} votes`,
          is_public: true
        }).catch(function () {});
      }
      toast.success('Poll ended');
    },
    onError: function () {
      return toast.error('Failed to end poll.');
    }
  });
  var voteMutation = useMutation({
    mutationFn: async function (optionIndex) {
      var {
        data: me
      } = await base44.auth.me().catch(function () {
        return {
          data: null
        };
      });
      return base44.entities.PollVote.create({
        poll_id: activePoll.id,
        option_index: optionIndex,
        user_id: me && me.id || 'anonymous'
      });
    },
    onMutate: async function (optionIndex) {
      await qc.cancelQueries({
        queryKey: ['pollvotes', activePoll && activePoll.id]
      });
      var prevVotes = qc.getQueryData(['pollvotes', activePoll && activePoll.id]);
      // Optimistically add a vote
      qc.setQueryData(['pollvotes', activePoll && activePoll.id], function (old) {
        return (old || []).concat({
          poll_id: activePoll.id,
          option_index: optionIndex,
          user_id: 'optimistic'
        });
      });
      setUserVotedOption(optionIndex);
      try {
        if (activePoll && activePoll.id) localStorage.setItem(`poll_voted_${activePoll.id}`, String(optionIndex));
      } catch {}
      return {
        prevVotes
      };
    },
    onError: function (_err, _optionIndex, context) {
      if (context) qc.setQueryData(['pollvotes', activePoll && activePoll.id], context.prevVotes);
      setUserVotedOption(null);
      try {
        if (activePoll && activePoll.id) localStorage.removeItem(`poll_voted_${activePoll.id}`);
      } catch {}
      toast.error('Could not record vote');
    },
    onSettled: function () {
      qc.invalidateQueries({
        queryKey: ['pollvotes', activePoll && activePoll.id]
      });
    }
  });
  var handleVote = function (i) {
    if (userVotedOption !== null) return;
    voteMutation.mutate(i);
  };
  if (!activePoll && !isHost) return null;
  var inputStyle = {
    width: '100%',
    padding: '10px 14px',
    background: 'rgba(3,3,10,0.85)',
    border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: 8,
    color: '#fff',
    fontSize: 13,
    outline: 'none',
    boxSizing: 'border-box',
    fontFamily: 'Barlow Condensed, sans-serif'
  };
  var inputSmStyle = {
    ...inputStyle,
    height: 28,
    padding: '0 10px',
    fontSize: 12
  };
  return <div className="bg-white/5 border border-[rgba(255,184,0,0.15)] rounded-xl p-3">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-1.5">
          <BarChart2 className="w-3.5 h-3.5 text-[#FFB800]" />
          <span className="text-[11px] font-bold text-[#FFB800] uppercase tracking-wide">Live Poll</span>
        </div>
        {isHost && !activePoll && <button onClick={function () {
        return setCreating(function (c) {
          return !c;
        });
      }} style={{
        height: 24,
        padding: '0 6px',
        fontSize: 10,
        background: 'transparent',
        border: 'none',
        cursor: 'pointer',
        color: 'rgba(255,255,255,0.5)',
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        fontFamily: 'Barlow Condensed, sans-serif'
      }}>
            {creating ? <X className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
            {creating ? '' : 'New Poll'}
          </button>}
      </div>

      <AnimatePresence mode="wait">
        {activePoll ? <motion.div key="poll" initial={{
        opacity: 0
      }} animate={{
        opacity: 1
      }}>
            <div className="flex items-center gap-1.5 mb-2">
              <span style={{
            fontSize: 11,
            fontWeight: 900,
            padding: '2px 8px',
            borderRadius: 99,
            background: 'rgba(255,32,64,0.8)',
            color: '#fff',
            border: 'none',
            display: 'inline-block'
          }}>LIVE</span>
              {pollSecondsLeft !== null && pollSecondsLeft > 0 && <span className="flex items-center gap-1" style={{
            fontSize: 11,
            fontWeight: 700,
            color: pollSecondsLeft < 10 ? '#FF2040' : 'rgba(255,255,255,0.5)',
            fontFamily: 'Barlow Condensed, sans-serif'
          }}>
                  <Clock className="w-3 h-3" />{pollSecondsLeft}s
                </span>}
              {pollSecondsLeft === 0 && <span style={{
            fontSize: 11,
            fontWeight: 700,
            color: '#00FF88',
            fontFamily: 'Barlow Condensed, sans-serif'
          }}>Ended</span>}
            </div>
            <PollResults poll={activePoll} votes={voteTally} currentUser={currentUser || null} onVote={userVotedOption === null ? handleVote : null} onEnd={isHost ? function () {
          return endPollMutation.mutate();
        } : null} />
            {userVotedOption !== null && <p className="text-[10px] text-[#00FF88] flex items-center gap-1 mt-1">
                <Check className="w-3 h-3" /> Your vote was recorded
              </p>}
          </motion.div> : creating && isHost ? <motion.div key="create" initial={{
        opacity: 0,
        y: -6
      }} animate={{
        opacity: 1,
        y: 0
      }} className="space-y-2">
            <div className="flex flex-wrap gap-1">
              {POLL_TEMPLATES.map(function (t, i) {
            return <button key={i} onClick={function () {
              setQuestion(t.q);
              setOptions(t.opts);
            }} style={{
              padding: '2px 8px',
              borderRadius: 6,
              border: '1px solid rgba(255,255,255,0.1)',
              background: 'transparent',
              color: 'rgba(255,255,255,0.35)',
              cursor: 'pointer',
              fontSize: 9,
              fontFamily: 'Barlow Condensed, sans-serif',
              fontWeight: 700
            }}>
                  {t.q}
                </button>;
          })}
            </div>
            <input value={question} onChange={function (e) {
          return setQuestion(e.target.value);
        }} placeholder="Ask your audience..." style={inputSmStyle} />
            {options.map(function (opt, i) {
          return <div key={i} className="flex gap-1.5">
                <input value={opt} onChange={function (e) {
              return setOptions(function (prev) {
                return prev.map(function (o, j) {
                  return j === i ? e.target.value : o;
                });
              });
            }} placeholder={`Option ${i + 1}`} style={inputSmStyle} />
                {options.length > 2 && <button style={{
              height: 28,
              width: 28,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              color: 'rgba(255,255,255,0.3)',
              flexShrink: 0
            }} onClick={function () {
              return setOptions(function (prev) {
                return prev.filter(function (_, j) {
                  return j !== i;
                });
              });
            }}>
                    <Trash2 className="w-3 h-3" />
                  </button>}
              </div>;
        })}
            {options.length < 5 && <button onClick={function () {
          return setOptions(function (prev) {
            return [...prev, ''];
          });
        }} className="text-[10px] text-white/30 hover:text-[#FFB800] transition-colors flex items-center gap-1">
                <Plus className="w-3 h-3" /> Add option
              </button>}
            <div className="flex items-center gap-2">
              <Clock className="w-3 h-3 shrink-0" style={{
            color: 'rgba(255,255,255,0.3)'
          }} />
              <AppSelect value={pollDuration} onChange={function (e) {
            var v = Number(e.target.value);
            setPollDuration(v);
            try {
              localStorage.setItem('poll_duration', String(v));
            } catch {}
          }} style={{
            flex: 1,
            padding: '2px 6px',
            background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: 6,
            color: 'rgba(255,255,255,0.7)',
            fontSize: 11,
            fontFamily: 'Barlow Condensed, sans-serif'
          }}>
                <option value={0}>No timer</option>
                <option value={30}>30s</option>
                <option value={60}>1 min</option>
                <option value={120}>2 min</option>
                <option value={300}>5 min</option>
              </AppSelect>
            </div>
            <button style={{
          width: '100%',
          height: 28,
          fontSize: 12,
          background: '#FFB800',
          color: '#000',
          border: 'none',
          borderRadius: 8,
          cursor: 'pointer',
          fontWeight: 700,
          fontFamily: 'Barlow Condensed, sans-serif',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          marginTop: 4,
          opacity: !question.trim() || options.filter(function (o) {
            return o.trim();
          }).length < 2 || createPollMutation.isPending ? 0.5 : 1
        }} disabled={!question.trim() || options.filter(function (o) {
          return o.trim();
        }).length < 2 || createPollMutation.isPending} onClick={function () {
          return createPollMutation.mutate();
        }}>
              <ChevronRight className="w-3.5 h-3.5" /> Launch Poll
            </button>
          </motion.div> : isHost ? <p className="text-[10px] text-white/30 text-center py-1">No active poll</p> : null}
      </AnimatePresence>
    </div>;
}