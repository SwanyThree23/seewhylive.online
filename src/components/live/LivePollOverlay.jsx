import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BarChart2, Trophy, Clock, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
var G = '#FFB800';
var T = {
  fontFamily: 'Barlow Condensed, sans-serif'
};
function PollCountdown({
  endsAt,
  onExpire
}) {
  var [rem, setRem] = useState(0);
  useEffect(function () {
    var tick = function () {
      var r = Math.max(0, Math.floor((new Date(endsAt).getTime() - Date.now()) / 1000));
      setRem(r);
      if (r === 0 && onExpire) onExpire();
    };
    tick();
    var iv = setInterval(tick, 1000);
    return function () {
      return clearInterval(iv);
    };
  }, [endsAt, onExpire]);
  var m = Math.floor(rem / 60),
    s = rem % 60;
  var urgent = rem <= 10 && rem > 0;
  return <motion.span animate={urgent ? {
    scale: [1, 1.15, 1]
  } : {}} transition={{
    duration: 0.5,
    repeat: urgent ? Infinity : 0
  }} style={{
    color: rem === 0 ? 'rgba(255,255,255,0.3)' : rem < 30 ? '#FF4444' : G
  }}>
      {rem === 0 ? 'Ended' : `${m}:${String(s).padStart(2, '0')}`}
    </motion.span>;
}

// Animated progress bar for each option
function PollBar({
  pct,
  isWinner,
  hasVoted,
  color
}) {
  return <motion.div className="absolute inset-y-0 left-0 rounded-lg" initial={{
    width: 0
  }} animate={{
    width: `${pct}%`
  }} transition={{
    duration: 0.6,
    ease: 'easeOut'
  }} style={{
    background: hasVoted ? `linear-gradient(90deg, ${G}40, ${G}20)` : isWinner ? 'linear-gradient(90deg, rgba(255,184,0,0.25), rgba(255,184,0,0.08))' : 'rgba(255,255,255,0.06)'
  }} />;
}
export default function LivePollOverlay({
  roomId,
  currentUser,
  isHost,
  position = 'bottom-left'
}) {
  var [activePoll, setActivePoll] = useState(null);
  var [myVote, setMyVote] = useState(null);
  var [isVisible, setIsVisible] = useState(false);
  var [prevVotes, setPrevVotes] = useState({});
  var qc = useQueryClient();

  // Real-time subscription to Poll changes
  useEffect(function () {
    if (!roomId) return;
    var unsub = base44.entities.Poll.subscribe(function (event) {
      if (!event.data || event.data.room_id !== roomId) return;
      if (event.type === 'create' && event.data.status === 'active') {
        setActivePoll(event.data);
        setIsVisible(true);
        setMyVote(null);
      } else if (event.type === 'update') {
        if (event.data.status !== 'active') {
          // Poll ended — show results briefly then hide
          setActivePoll(event.data);
          setTimeout(function () {
            return setIsVisible(false);
          }, 5000);
        } else {
          setActivePoll(function (prev) {
            // Track which options just got new votes for flash effect
            if (prev) {
              var flashes = {};
              (event.data.options || []).forEach(function (opt, i) {
                var newVotes = typeof opt === 'object' ? opt.votes || 0 : 0;
                var oldVotes = prev.options && typeof prev.options[i] === 'object' ? prev.options[i].votes || 0 : 0;
                if (newVotes > oldVotes) flashes[i] = true;
              });
              if (Object.keys(flashes).length) setPrevVotes(flashes);
              setTimeout(function () {
                return setPrevVotes({});
              }, 600);
            }
            return event.data;
          });
        }
      } else if (event.type === 'delete') {
        setIsVisible(false);
      }
    });

    // Also load any currently active poll on mount
    base44.entities.Poll.filter({
      room_id: roomId,
      status: 'active'
    }, '-created_date', 1).then(function (polls) {
      if (polls.length > 0) {
        setActivePoll(polls[0]);
        setIsVisible(true);
      }
    }).catch(function () {});

    // Load my existing vote
    if (currentUser && currentUser.id) {
      base44.entities.PollVote.filter({
        room_id: roomId,
        user_id: currentUser.id
      }, '-created_date', 20).then(function (votes) {
        if (votes.length > 0 && activePoll) {
          var v = votes.find(function (v) {
            return v.poll_id === activePoll.id;
          });
          if (v) setMyVote(v.option_index);
        }
      }).catch(function () {});
    }
    return unsub;
  }, [roomId]);

  // Keep myVote in sync when activePoll changes
  useEffect(function () {
    if (!currentUser && currentUser.id || !activePoll) return;
    base44.entities.PollVote.filter({
      poll_id: activePoll.id,
      user_id: currentUser.id
    }, '-created_date', 1).then(function (votes) {
      if (votes.length > 0) setMyVote(votes[0].option_index);else setMyVote(null);
    }).catch(function () {});
  }, [activePoll && activePoll.id, currentUser && currentUser.id]);
  var voteMut = useMutation({
    mutationFn: async function (optionIndex) {
      if (myVote !== null || !activePoll) return;
      await base44.entities.PollVote.create({
        poll_id: activePoll.id,
        room_id: roomId,
        user_id: currentUser && currentUser.id,
        option_index: optionIndex
      });
      var opts = [...(activePoll.options || [])];
      if (typeof opts[optionIndex] === 'object') {
        opts[optionIndex] = {
          ...opts[optionIndex],
          votes: (opts[optionIndex].votes || 0) + 1
        };
      }
      await base44.entities.Poll.update(activePoll.id, {
        options: opts,
        total_votes: (activePoll.total_votes || 0) + 1
      });
      setMyVote(optionIndex);
    },
    onError: function () {
      return toast.error('Failed to submit vote.');
    }
  });
  var positionClass = {
    'bottom-left': 'bottom-4 left-4',
    'bottom-right': 'bottom-4 right-4',
    'top-left': 'top-4 left-4',
    'top-right': 'top-4 right-4'
  }[position] || 'bottom-4 left-4';
  if (!isVisible || !activePoll) return null;
  var opts = Array.isArray(activePoll.options) ? activePoll.options : [];
  var total = Math.max(activePoll.total_votes || 1, 1);
  var ended = activePoll.status !== 'active';
  var winnerIdx = opts.reduce(function (max, o, i) {
    var v = typeof o === 'object' ? o.votes || 0 : 0;
    var mv = typeof opts[max] === 'object' ? opts[max] && opts[max].votes || 0 : 0;
    return v > mv ? i : max;
  }, 0);
  return <AnimatePresence>
      <motion.div key={activePoll.id} initial={{
      opacity: 0,
      y: 20,
      scale: 0.96
    }} animate={{
      opacity: 1,
      y: 0,
      scale: 1
    }} exit={{
      opacity: 0,
      y: 20,
      scale: 0.96
    }} transition={{
      type: 'spring',
      damping: 22,
      stiffness: 260
    }} className={`absolute ${positionClass} z-30 w-64 pointer-events-auto`} style={{
      background: 'rgba(8,5,18,0.92)',
      border: `1px solid ${G}30`,
      borderRadius: 14,
      backdropFilter: 'blur(16px)',
      boxShadow: `0 8px 40px rgba(0,0,0,0.7), 0 0 0 1px ${G}10`
    }}>
        {/* Header */}
        <div className="flex items-center justify-between px-3 py-2.5" style={{
        borderBottom: '1px solid rgba(255,255,255,0.07)'
      }}>
          <div className="flex items-center gap-1.5">
            <BarChart2 className="w-3.5 h-3.5" style={{
            color: G
          }} />
            <span className="text-[11px] font-black uppercase tracking-wider" style={{
            color: G,
            ...T
          }}>
              {ended ? 'Poll Results' : 'Live Poll'}
            </span>
            {!ended && <motion.div className="w-1.5 h-1.5 rounded-full bg-[#00FF88]" animate={{
            opacity: [1, 0.3, 1]
          }} transition={{
            duration: 1.2,
            repeat: Infinity
          }} />}
          </div>
          <button onClick={function () {
          return setIsVisible(false);
        }} className="w-5 h-5 flex items-center justify-center rounded" style={{
          background: 'rgba(255,255,255,0.06)',
          color: 'rgba(255,255,255,0.35)'
        }} title="Dismiss">
            <svg width="8" height="8" viewBox="0 0 8 8" fill="currentColor"><path d="M1 1l6 6M7 1L1 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
          </button>
          <div className="flex items-center gap-1 text-[11px]" style={{
          ...T
        }}>
            <Clock className="w-3 h-3" style={{
            color: 'rgba(255,255,255,0.3)'
          }} />
            {activePoll.ends_at ? <PollCountdown endsAt={activePoll.ends_at} onExpire={function () {}} /> : <span style={{
            color: 'rgba(255,255,255,0.3)'
          }}>—</span>}
          </div>
        </div>

        {/* Question */}
        <div className="px-3 pt-2.5 pb-1">
          <p className="text-[12px] font-bold text-white leading-snug">{activePoll.question}</p>
        </div>

        {/* Options */}
        <div className="px-3 pb-2.5 space-y-1.5">
          {opts.map(function (opt, i) {
          var label = typeof opt === 'object' ? opt.text : opt;
          var votes = typeof opt === 'object' ? opt.votes || 0 : 0;
          var pct = Math.round(votes / total * 100);
          var isWinner = i === winnerIdx && votes > 0;
          var hasVoted = myVote === i;
          var justVoted = prevVotes[i];
          var canVote = myVote === null && !ended && !isHost;
          return <motion.button key={i} onClick={function () {
            return canVote && voteMut.mutate(i);
          }} animate={justVoted ? {
            scale: [1, 1.03, 1]
          } : {}} transition={{
            duration: 0.3
          }} className="w-full relative overflow-hidden rounded-lg text-left" style={{
            border: hasVoted ? `1px solid ${G}70` : isWinner && (ended || myVote !== null) ? `1px solid ${G}40` : '1px solid rgba(255,255,255,0.08)',
            background: 'rgba(255,255,255,0.02)',
            cursor: canVote ? 'pointer' : 'default',
            minHeight: 34
          }} whileHover={canVote ? {
            scale: 1.01
          } : {}} whileTap={canVote ? {
            scale: 0.98
          } : {}}>
                <PollBar pct={myVote !== null || ended ? pct : 0} isWinner={isWinner} hasVoted={hasVoted} />
                <div className="relative flex items-center justify-between px-2.5 py-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {ended && isWinner && votes > 0 && <Trophy className="w-3 h-3 shrink-0" style={{
                  color: G
                }} />}
                    {hasVoted && <CheckCircle2 className="w-3 h-3 shrink-0" style={{
                  color: G
                }} />}
                    <span className="text-[10px] font-bold truncate" style={{
                  color: hasVoted ? G : ended && isWinner ? G : 'rgba(245,230,211,0.75)'
                }}>
                      {label}
                    </span>
                  </div>
                  {(myVote !== null || ended) && <motion.span key={`${i}-${pct}`} initial={{
                opacity: 0,
                x: 4
              }} animate={{
                opacity: 1,
                x: 0
              }} className="text-[11px] font-black shrink-0 ml-1" style={{
                color: isWinner ? G : 'rgba(255,255,255,0.4)',
                ...T
              }}>
                      {pct}%
                    </motion.span>}
                </div>
              </motion.button>;
        })}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-3 py-1.5" style={{
        borderTop: '1px solid rgba(255,255,255,0.06)'
      }}>
          <span className="text-[11px]" style={{
          color: 'rgba(255,255,255,0.25)',
          ...T
        }}>
            {activePoll.total_votes || 0} {activePoll.total_votes === 1 ? 'vote' : 'votes'}
          </span>
          {myVote === null && !ended && !isHost && <span className="text-[11px]" style={{
          color: 'rgba(255,255,255,0.25)',
          ...T
        }}>Tap to vote</span>}
          {myVote !== null && !ended && <span className="text-[11px]" style={{
          color: '#00FF88',
          ...T
        }}>✓ Voted</span>}
          {ended && <span className="text-[11px] font-bold uppercase" style={{
          color: 'rgba(255,255,255,0.35)',
          ...T
        }}>Final</span>}
        </div>
      </motion.div>
    </AnimatePresence>;
}