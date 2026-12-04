import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Mic, MicOff, MessageSquare, DollarSign, MoreHorizontal, RotateCcw } from 'lucide-react';
export default function MobileStreamControls({
  micMuted,
  onMicToggle,
  onReact,
  onQuickTip,
  onWebSource,
  onGoal,
  onClip,
  onRaid,
  onPoll,
  onQA,
  roomId
}) {
  var [showChat, setShowChat] = useState(function () {
    try {
      return localStorage.getItem('mobile_chat_visible') !== 'false';
    } catch {
      return true;
    }
  });
  var [showMore, setShowMore] = useState(false);
  var [facing, setFacing] = useState(function () {
    try {
      return localStorage.getItem('mobile_facing') || 'user';
    } catch {
      return 'user';
    }
  });
  var [hypeCount, setHypeCount] = useState(0);
  var [floatEmojis, setFloatEmojis] = useState([]);
  var [reactIdx, setReactIdx] = useState(0);
  var floatId = useRef(0);
  var handleFlipCamera = function () {
    setFacing(function (f) {
      var n = f === 'user' ? 'environment' : 'user';
      try {
        localStorage.setItem('mobile_facing', n);
      } catch {}
      return n;
    });
  };
  var addFloat = function (emoji) {
    var id = ++floatId.current;
    var x = Math.random() * 120 - 60;
    setFloatEmojis(function (prev) {
      return [...prev.slice(-14), {
        id,
        emoji,
        x
      }];
    });
    setTimeout(function () {
      return setFloatEmojis(function (prev) {
        return prev.filter(function (r) {
          return r.id !== id;
        });
      });
    }, 2400);
    onReact && onReact(emoji);
  };
  var REACT_EMOJIS = ['❤️', '🔥', '😍', '🎉', '💯', '👏'];
  var handleHype = function () {
    for (var i = 0; i < 5; i++) setTimeout(function () {
      return addFloat('🔥');
    }, i * 80);
    setHypeCount(function (c) {
      return c + 5;
    });
    setTimeout(function () {
      return setHypeCount(0);
    }, 2000);
  };
  var handleReactCycle = function () {
    var emoji = REACT_EMOJIS[reactIdx % REACT_EMOJIS.length];
    setReactIdx(function (i) {
      return i + 1;
    });
    addFloat(emoji);
  };
  return <>
      {/* Fixed bottom control strip */}
      <motion.div initial={{
      y: 80
    }} animate={{
      y: 0
    }} className="fixed bottom-0 left-0 right-0 z-30 md:hidden">
        <div className="bg-black/80 border-t border-white/10 px-4 py-3" style={{
        backdropFilter: 'blur(16px)',
        paddingBottom: 'calc(env(safe-area-inset-bottom) + 12px)'
      }}>
          <div className="flex items-center justify-around">
            {/* Mic */}
            <motion.button whileTap={{
            scale: 0.9
          }} onClick={onMicToggle} className={`w-12 h-12 rounded-full flex flex-col items-center justify-center gap-0.5 ${micMuted ? 'bg-red-700/80 border-2 border-red-600' : 'bg-white/10 border border-white/20'}`}>
              {micMuted ? <MicOff className="w-5 h-5 text-white" /> : <Mic className="w-5 h-5 text-white" />}
              <span className="text-[11px] text-white/60">{micMuted ? 'Muted' : 'Live'}</span>
            </motion.button>

            {/* Flip Camera */}
            <motion.button whileTap={{
            scale: 0.9
          }} onClick={handleFlipCamera} className="w-12 h-12 rounded-full bg-white/10 border border-white/20 flex flex-col items-center justify-center gap-0.5">
              <RotateCcw className="w-5 h-5 text-white" />
              <span className="text-[11px] text-white/60">Flip</span>
            </motion.button>

            {/* Toggle Chat */}
            <motion.button whileTap={{
            scale: 0.9
          }} onClick={function () {
            var n = !showChat;
            setShowChat(n);
            try {
              localStorage.setItem('mobile_chat_visible', String(n));
            } catch {}
          }} className={`w-12 h-12 rounded-full flex flex-col items-center justify-center gap-0.5 ${showChat ? 'bg-[#FFB800]/20 border border-[#FFB800]/50' : 'bg-white/10 border border-white/20'}`}>
              <MessageSquare className="w-5 h-5 text-white" />
              <span className="text-[11px] text-white/60">Chat</span>
            </motion.button>

            {/* Hype */}
            <motion.button whileTap={{
            scale: 0.8
          }} onClick={handleHype} className="w-12 h-12 rounded-full bg-orange-900/40 border border-orange-700/40 flex flex-col items-center justify-center gap-0.5 relative">
              <span className="text-xl">🔥</span>
              <span className="text-[11px] text-white/60">Hype</span>
            </motion.button>

            {/* Quick React (cycles emoji) */}
            <motion.button whileTap={{
            scale: 0.8
          }} onClick={handleReactCycle} className="w-12 h-12 rounded-full bg-red-900/40 border border-red-700/40 flex flex-col items-center justify-center gap-0.5">
              <span className="text-xl">{REACT_EMOJIS[reactIdx % REACT_EMOJIS.length]}</span>
              <span className="text-[11px] text-white/60">React</span>
            </motion.button>

            {/* Quick Tip */}
            <motion.button whileTap={{
            scale: 0.9
          }} onClick={onQuickTip} className="w-12 h-12 rounded-full bg-[#FFB800]/20 border border-[#FFB800]/40 flex flex-col items-center justify-center gap-0.5">
              <DollarSign className="w-5 h-5 text-[#FFB800]" />
              <span className="text-[11px] text-white/60">Tip</span>
            </motion.button>

            {/* More */}
            <motion.button whileTap={{
            scale: 0.9
          }} onClick={function () {
            return setShowMore(!showMore);
          }} className="w-12 h-12 rounded-full bg-white/10 border border-white/20 flex flex-col items-center justify-center gap-0.5">
              <MoreHorizontal className="w-5 h-5 text-white" />
              <span className="text-[11px] text-white/60">More</span>
            </motion.button>
          </div>
        </div>
      </motion.div>

      {/* More options drawer */}
      <AnimatePresence>
        {showMore && <>
            <motion.div initial={{
          opacity: 0
        }} animate={{
          opacity: 1
        }} exit={{
          opacity: 0
        }} className="fixed inset-0 bg-black/60 z-40 md:hidden" onClick={function () {
          return setShowMore(false);
        }} />
            <motion.div initial={{
          y: '100%'
        }} animate={{
          y: 0
        }} exit={{
          y: '100%'
        }} transition={{
          type: 'spring',
          damping: 20
        }} className="fixed bottom-0 left-0 right-0 bg-[#03030A] border-t border-[rgba(255,184,0,0.2)] rounded-t-2xl z-50 md:hidden p-4">
              <div className="w-10 h-1 bg-white/20 rounded-full mx-auto mb-4" />
              <p className="text-sm font-semibold text-white/60 mb-3">Quick Actions</p>
              <div className="grid grid-cols-3 gap-3">
                {[{
              icon: '🎯',
              label: 'Goals',
              action: function () {
                return onGoal && onGoal();
              }
            }, {
              icon: '✂️',
              label: 'Clip',
              action: function () {
                return onClip && onClip();
              }
            }, {
              icon: '🚀',
              label: 'Raid',
              action: function () {
                return onRaid && onRaid();
              }
            }, {
              icon: '📊',
              label: 'Poll',
              action: function () {
                return onPoll && onPoll();
              }
            }, {
              icon: '❓',
              label: 'Q&A',
              action: function () {
                return onQA && onQA();
              }
            }, {
              icon: '🌐',
              label: 'Web Source',
              action: function () {
                return onWebSource && onWebSource();
              }
            }].map(function (item) {
              return <button key={item.label} onClick={function () {
                item.action();
                setShowMore(false);
              }} className="flex flex-col items-center gap-1.5 p-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5">
                    <span className="text-2xl">{item.icon}</span>
                    <span className="text-[10px] text-white/60">{item.label}</span>
                  </button>;
            })}
              </div>
            </motion.div>
          </>}
      </AnimatePresence>

      {/* Hype counter */}
      <AnimatePresence>
        {hypeCount > 0 && <motion.div initial={{
        opacity: 0,
        y: 10,
        scale: 0.8
      }} animate={{
        opacity: 1,
        y: 0,
        scale: 1
      }} exit={{
        opacity: 0,
        y: -20
      }} className="fixed bottom-24 left-4 bg-red-600 text-white font-bold rounded-full px-3 py-1 text-sm z-40 md:hidden">
            +{hypeCount} 🔥
          </motion.div>}
      </AnimatePresence>

      {/* Floating emoji reactions */}
      <div className="fixed bottom-24 right-4 w-32 h-48 pointer-events-none z-40 md:hidden overflow-hidden">
        <AnimatePresence>
          {floatEmojis.map(function (r) {
          return <motion.div key={r.id} initial={{
            y: 0,
            opacity: 1,
            scale: 0.8,
            x: r.x
          }} animate={{
            y: -160,
            opacity: 0,
            scale: 1.5
          }} exit={{
            opacity: 0
          }} transition={{
            duration: 2.2,
            ease: 'easeOut'
          }} className="absolute bottom-0 text-3xl select-none">
              {r.emoji}
            </motion.div>;
        })}
        </AnimatePresence>
      </div>
    </>;
}