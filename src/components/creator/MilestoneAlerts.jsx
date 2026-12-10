import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { fetchPaidSubscribers } from '@/lib/stripeTip';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { Trophy, X, Star, Users, DollarSign, Radio } from 'lucide-react';

var MILESTONES = [
  { type: 'subscribers', thresholds: [1, 5, 10, 25, 50, 100, 250, 500, 1000], icon: Users, label: 'subscribers', color: 'from-[#FF1564] to-[#FF2040]' },
  { type: 'rooms', thresholds: [1, 5, 10, 25, 50], icon: Radio, label: 'streams', color: 'from-[#FF2040] to-[#FF8C00]' },
  { type: 'revenue', thresholds: [10, 50, 100, 500, 1000, 5000], icon: DollarSign, label: 'earned', color: 'from-[#4A9B5E] to-[#00FF88]' },
];

function MilestoneToast({ milestone, onDismiss }) {
  var Icon = milestone.icon;
  return (
    <motion.div
      initial={{ opacity: 0, y: 60, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 60, scale: 0.9 }}
      className={`relative flex items-center gap-4 p-4 pr-10 rounded-2xl bg-gradient-to-r ${milestone.color} text-white shadow-2xl max-w-sm w-full`}
    >
      <div className="w-12 h-12 bg-white/20 rounded-full flex items-center justify-center shrink-0">
        <Trophy className="w-6 h-6" />
      </div>
      <div>
        <p className="font-bold text-sm">🎉 Milestone Reached!</p>
        <p className="text-white/90 text-sm font-medium">
          {milestone.value} {milestone.label}
        </p>
        <div className="flex items-center gap-1 mt-0.5">
          {[...Array(5)].map(function(_, i) { return <Star key={i} className="w-3 h-3 fill-white/80 text-white/80" />; })}
        </div>
      </div>
      <button
        onClick={onDismiss}
        className="absolute top-2 right-2 w-6 h-6 rounded-full bg-white/20 flex items-center justify-center hover:bg-white/30 transition-colors"
      >
        <X className="w-3 h-3" />
      </button>
    </motion.div>
  );
}

export default function MilestoneAlerts({ creatorId, userId, roomId }) {
  creatorId = creatorId || userId;
  var [shown, setShown] = useState(function() {
    try { return JSON.parse(localStorage.getItem('shownMilestones') || '[]'); } catch { return []; }
  });
  var [queue, setQueue] = useState([]);
  var [current, setCurrent] = useState(null);

  var { data: subscriptions = [] } = useQuery({
    queryKey: ['milestone-subs', creatorId],
    queryFn: function() { return fetchPaidSubscribers(creatorId); },   // paying (Stripe) subscribers only
    enabled: !!creatorId,
    refetchInterval: 60000,
  });

  var { data: rooms = [] } = useQuery({
    queryKey: ['milestone-rooms', creatorId],
    queryFn: function() { return base44.entities.Room.filter({ host_id: creatorId }); },
    enabled: !!creatorId,
    refetchInterval: 60000,
  });

  var { data: transactions = [] } = useQuery({
    queryKey: ['milestone-txns', creatorId],
    queryFn: function() { return base44.entities.Transaction.filter({ recipient_id: creatorId }); },
    enabled: !!creatorId,
    refetchInterval: 60000,
  });

  useEffect(function() {
    var counts = {
      subscribers: subscriptions.length,
      rooms: rooms.length,
      revenue: transactions.reduce(function(s, t) { return s + (t.creator_payout || t.amount || 0); }, 0),
    };

    var newMilestones = [];
    MILESTONES.forEach(function({ type, thresholds, icon, label, color }) {
      thresholds.forEach(function(threshold) {
        var key = `${type}_${threshold}`;
        if (counts[type] >= threshold && !shown.includes(key)) {
          newMilestones.push({ key, value: type === 'revenue' ? `$${threshold}` : threshold, icon, label, color });
        }
      });
    });

    if (newMilestones.length > 0) {
      var newKeys = newMilestones.map(function(m) { return m.key; });
      var updatedShown = [...shown, ...newKeys];
      setShown(updatedShown);
      localStorage.setItem('shownMilestones', JSON.stringify(updatedShown));
      setQueue(function(prev) { return [...prev, ...newMilestones]; });
      newMilestones.forEach(function(m) {
        base44.entities.Activity.create({
          user_id: creatorId,
          type: 'milestone',
          title: `Reached ${m.value} ${m.label}!`,
        }).catch(function() {});
      });
    }
  }, [subscriptions, rooms, transactions]);

  // Process queue one at a time
  useEffect(function() {
    if (!current && queue.length > 0) {
      var [next, ...rest] = queue;
      setCurrent(next);
      setQueue(rest);
      setTimeout(function() { setCurrent(null); }, 6000);
    }
  }, [queue, current]);

  return (
    <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-3 pointer-events-none">
      <AnimatePresence>
        {current && (
          <div className="pointer-events-auto">
            <MilestoneToast
              key={current.key}
              milestone={current}
              onDismiss={function() { setCurrent(null); }}
            />
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}