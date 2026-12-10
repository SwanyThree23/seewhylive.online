import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { motion, AnimatePresence } from 'framer-motion';
import { Coins } from 'lucide-react';
import { toast } from 'sonner';
import { startStripeTip } from '@/lib/stripeTip';
// Tip sizes in tenths of a dollar (10 = $1, the card minimum). Paid by card
// through Stripe Checkout, 90% to the creator (src/lib/stripeTip.js).
var TIP_AMOUNTS = [{
  coins: 10,
  emoji: '⚡',
  label: 'Spark',
  color: '#FFB800'
}, {
  coins: 20,
  emoji: '🔥',
  label: 'Fire',
  color: '#FF8C00'
}, {
  coins: 50,
  emoji: '💎',
  label: 'Diamond',
  color: '#FFB800'
}, {
  coins: 100,
  emoji: '👑',
  label: 'Royal',
  color: '#FFB800'
}, {
  coins: 200,
  emoji: '🚀',
  label: 'Legend',
  color: '#FF2040'
}];

// Floating coin animation
function FloatingTip({
  tip,
  onDone
}) {
  return <motion.div initial={{
    opacity: 1,
    y: 0,
    scale: 1
  }} animate={{
    opacity: 0,
    y: -80,
    scale: 1.3
  }} transition={{
    duration: 1.8,
    ease: 'easeOut'
  }} onAnimationComplete={onDone} className="absolute bottom-16 left-1/2 -translate-x-1/2 z-50 pointer-events-none">
      <div className="flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-black shadow-2xl" style={{
      background: tip.color + '22',
      border: `2px solid ${tip.color}`,
      color: tip.color,
      fontFamily: 'Barlow Condensed, sans-serif'
    }}>
        <span className="text-lg">{tip.emoji}</span>
        <span>{tip.senderName} tipped ${(tip.coins / 10).toFixed(2)}!</span>
      </div>
    </motion.div>;
}
export default function VirtualCurrencyTips({
  roomId,
  creatorId,
  currentUser,
  isHost
}) {
  var [floatingTips, setFloatingTips] = useState([]);
  var [sending, setSending] = useState(null);


  // Subscribe to incoming tips for host
  useEffect(function () {
    if (!roomId) return;
    var unsub = base44.entities.Transaction.subscribe(function (event) {
      if (event.type !== 'create') return;
      var t = event.data;
      if ((t && t.room_id) !== roomId) return;
      var tGross = (t.creator_payout || 0) + (t.platform_cut || 0);
      var tipDef = TIP_AMOUNTS.find(function (a) {
        return a.coins === Math.round(tGross * 10);
      });
      var floatTip = {
        id: Date.now(),
        coins: Math.round(tGross * 10),
        emoji: tipDef && tipDef.emoji || '🪙',
        color: tipDef && tipDef.color || '#FFB800',
        senderName: t.sender_name || 'Viewer'
      };
      setFloatingTips(function (prev) {
        return [...prev, floatTip];
      });
    });
    return unsub;
  }, [roomId]);
  var sendTip = async function (tipDef) {
    if (!(currentUser && currentUser.id)) {
      toast.error('Sign in to send a tip');
      return;
    }
    if (!creatorId) return;
    setSending(tipDef.coins);
    try {
      await startStripeTip({
        creatorId: creatorId,
        roomId: roomId,
        amountUsd: tipDef.coins / 10,
        kind: 'tip',
        label: tipDef.emoji + ' ' + tipDef.label,
        sender: currentUser
      });
    } catch (err) {
      toast.error(err && err.message || 'Failed to send tip. Please try again.');
    } finally {
      setSending(null);
    }
  };
  if (isHost) {
    // Host sees incoming tips summary
    return <div className="rounded-xl p-3 space-y-2 relative" style={{
      background: 'rgba(255,184,0,0.06)',
      border: '1px solid rgba(255,184,0,0.2)'
    }}>
        <div className="flex items-center gap-2">
          <Coins className="w-4 h-4" style={{
          color: '#FFB800'
        }} />
          <span className="text-[11px] font-black uppercase tracking-wider" style={{
          color: '#FFB800',
          fontFamily: 'Barlow Condensed, sans-serif'
        }}>Virtual Tips Active</span>
        </div>
        <p className="text-[11px]" style={{
        color: 'rgba(255,255,255,0.4)'
      }}>Viewers tip you by card through Stripe; 90% goes to you. Tips appear as floating animations.</p>
        <AnimatePresence>
          {floatingTips.map(function (tip) {
          return <FloatingTip key={tip.id} tip={tip} onDone={function () {
            return setFloatingTips(function (prev) {
              return prev.filter(function (t) {
                return t.id !== tip.id;
              });
            });
          }} />;
        })}
        </AnimatePresence>
      </div>;
  }
  return <div className="rounded-xl overflow-hidden relative" style={{
    background: 'rgba(3,3,10,0.98)',
    border: '1px solid rgba(255,184,0,0.2)'
  }}>
      {/* Floating tip animations */}
      <AnimatePresence>
        {floatingTips.map(function (tip) {
        return <FloatingTip key={tip.id} tip={tip} onDone={function () {
          return setFloatingTips(function (prev) {
            return prev.filter(function (t) {
              return t.id !== tip.id;
            });
          });
        }} />;
      })}
      </AnimatePresence>

      {/* Header: coin balance */}
      <div className="flex items-center justify-between px-3 py-2" style={{
      background: 'rgba(255,184,0,0.08)',
      borderBottom: '1px solid rgba(255,184,0,0.15)'
    }}>
        <div className="flex items-center gap-1.5">
          <Coins className="w-4 h-4" style={{
          color: '#FFB800'
        }} />
          <span className="text-[11px] font-black uppercase" style={{
          color: '#FFB800',
          fontFamily: 'Barlow Condensed, sans-serif'
        }}>Card Tips</span>
        </div>
        <div className="flex items-center gap-1 text-[13px] font-black" style={{
        color: '#FFB800',
        fontFamily: 'Barlow Condensed, sans-serif'
      }}>
          90% to creator
        </div>
      </div>

      {/* Tip buttons */}
      <div className="p-3 space-y-3">
        <p className="text-[10px] font-bold uppercase tracking-wider" style={{
        color: 'rgba(255,255,255,0.3)',
        fontFamily: 'Barlow Condensed, sans-serif'
      }}>Send a Tip</p>
        <div className="grid grid-cols-5 gap-1.5">
          {TIP_AMOUNTS.map(function (tip) {
          return <motion.button key={tip.coins} whileTap={{
            scale: 0.9
          }} disabled={sending !== null} onClick={function () {
            return sendTip(tip);
          }} className="flex flex-col items-center gap-1 py-2 rounded-xl text-center transition-all disabled:opacity-40" style={{
            background: `${tip.color}12`,
            border: `1px solid ${tip.color}30`
          }}>
              <span className="text-lg">{tip.emoji}</span>
              <span className="text-[11px] font-bold" style={{
              color: tip.color,
              fontFamily: 'Barlow Condensed, sans-serif'
            }}>${(tip.coins / 10).toFixed(0)}</span>
            </motion.button>;
        })}
        </div>

        <p className="text-[11px] text-center" style={{
        color: 'rgba(255,255,255,0.3)'
      }}>Paid by card through Stripe · 90% goes to the creator</p>
      </div>
    </div>;
}