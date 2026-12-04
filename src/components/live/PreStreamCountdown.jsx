import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, Radio, Share2, Users } from 'lucide-react';
import { toast } from 'sonner';
function FlipUnit({
  value,
  label
}) {
  return <div className="flex flex-col items-center gap-1">
      <div className="relative w-16 h-20 md:w-24 md:h-28">
        {/* Back */}
        <div className="absolute inset-0 bg-[rgba(255,255,255,0.06)] rounded-xl border border-[rgba(255,184,0,0.2)] flex items-center justify-center">
          <span className="text-3xl md:text-5xl font-bold font-mono text-[#FFB800]">{String(value).padStart(2, '0')}</span>
        </div>
        {/* Center divider */}
        <div className="absolute left-0 right-0 top-1/2 h-px bg-black/60 z-10" />
      </div>
      <span className="text-[10px] text-white/30 uppercase tracking-widest">{label}</span>
    </div>;
}

// CSS particles background
function Particles() {
  var dots = Array.from({
    length: 30
  }, function (_, i) {
    return {
      x: Math.random() * 100,
      y: Math.random() * 100,
      size: Math.random() * 3 + 1,
      delay: Math.random() * 4,
      duration: Math.random() * 6 + 4
    };
  });
  return <div className="absolute inset-0 overflow-hidden pointer-events-none">
      {dots.map(function (d, i) {
      return <motion.div key={i} style={{
        left: `${d.x}%`,
        top: `${d.y}%`,
        width: d.size,
        height: d.size
      }} className="absolute rounded-full bg-[#FFB800]" animate={{
        opacity: [0, 0.6, 0],
        y: [0, -40]
      }} transition={{
        duration: d.duration,
        delay: d.delay,
        repeat: Infinity,
        ease: 'easeOut'
      }} />;
    })}
    </div>;
}
export default function PreStreamCountdown({
  room,
  currentUser,
  onGoLive
}) {
  var qc = useQueryClient();
  var [timeLeft, setTimeLeft] = useState(null);
  var [reminderSet, setReminderSet] = useState(false);
  useEffect(function () {
    if (!(room && room.scheduled_start)) return;
    var tick = function () {
      var diff = new Date(room.scheduled_start) - new Date();
      if (diff <= 0) {
        setTimeLeft(null);
        onGoLive && onGoLive();
        return;
      }
      setTimeLeft(diff);
    };
    tick();
    var interval = setInterval(tick, 1000);
    return function () {
      return clearInterval(interval);
    };
  }, [room && room.scheduled_start]);
  var reminderMutation = useMutation({
    mutationFn: function () {
      return base44.entities.Notification.create({
        user_id: currentUser && currentUser.id,
        type: 'room_invite',
        title: `${room && room.title} starts soon!`,
        message: `Your stream reminder for "${room && room.title}" is set.`
      });
    },
    onSuccess: function () {
      return setReminderSet(true);
    },
    onError: function () {
      return toast.error('Failed to set reminder.');
    }
  });
  if (!timeLeft && timeLeft !== 0) return null;
  var days = Math.floor(timeLeft / 86400000);
  var hours = Math.floor(timeLeft % 86400000 / 3600000);
  var minutes = Math.floor(timeLeft % 3600000 / 60000);
  var seconds = Math.floor(timeLeft % 60000 / 1000);
  return <div className="absolute inset-0 z-20 bg-[#03030A] flex flex-col items-center justify-center overflow-hidden">
      <Particles />

      <motion.div initial={{
      opacity: 0,
      y: 30
    }} animate={{
      opacity: 1,
      y: 0
    }} className="relative z-10 flex flex-col items-center gap-6 px-6 text-center">
        {/* Pulsing badge */}
        <span style={{
        fontSize: 10,
        fontWeight: 900,
        padding: '2px 8px',
        borderRadius: 99,
        background: 'rgba(255,184,0,0.2)',
        color: '#FFB800',
        border: '1px solid rgba(255,184,0,0.4)',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        animation: 'pulse 2s infinite'
      }}>
          <Radio className="w-3 h-3" /> Going Live Soon
        </span>

        {/* Creator info */}
        <div>
          <div className="w-20 h-20 rounded-full bg-gradient-to-br from-[#FF1564] to-[#FFB800] flex items-center justify-center text-3xl font-bold text-white mx-auto mb-3 shadow-[0_0_40px_rgba(255,184,0,0.4)]">
            {((room && room.title && (room && room.title).charAt)(0) && ((room && room.title && (room && room.title).charAt)(0)).toUpperCase)()}
          </div>
          <h2 className="text-2xl md:text-3xl font-bold text-white mb-1">{room && room.title}</h2>
          {room && room.description && <p className="text-white/50 text-sm max-w-md mx-auto">{room.description}</p>}
        </div>

        {/* Countdown */}
        <div className="flex items-start gap-3 md:gap-5">
          {days > 0 && <FlipUnit value={days} label="days" />}
          <FlipUnit value={hours} label="hours" />
          <span className="text-[#FFB800] text-3xl md:text-5xl font-bold mt-2">:</span>
          <FlipUnit value={minutes} label="min" />
          <span className="text-[#FFB800] text-3xl md:text-5xl font-bold mt-2">:</span>
          <FlipUnit value={seconds} label="sec" />
        </div>

        {/* Viewer queue */}
        {(room && room.viewer_count) > 0 && <div className="flex items-center gap-1.5 text-xs text-white/50">
            <Users className="w-3.5 h-3.5" />
            <span><span style={{
            color: '#FFB800',
            fontWeight: 700
          }}>{room.viewer_count}</span> viewers waiting</span>
          </div>}

        {/* CTA row */}
        <div className="flex items-center gap-3 flex-wrap justify-center">
          {currentUser && <button onClick={function () {
          return !reminderSet && reminderMutation.mutate();
        }} disabled={reminderSet} style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '10px 20px',
          borderRadius: 8,
          border: 'none',
          background: reminderSet ? '#4A9B5E' : '#FFB800',
          color: reminderSet ? '#fff' : '#000',
          fontWeight: 700,
          cursor: reminderSet ? 'default' : 'pointer',
          fontSize: 14,
          fontFamily: 'Barlow Condensed, sans-serif'
        }}>
              <Bell className="w-4 h-4" />
              {reminderSet ? 'Reminder Set ✓' : 'Set Reminder'}
            </button>}
          <button onClick={function () {
          navigator.clipboard && navigator.clipboard.writeText(window.location.href).then(function () {
            return toast.success('Link copied!');
          }).catch(function () {
            return toast.error('Copy failed.');
          });
        }} style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '10px 20px',
          borderRadius: 8,
          border: '1px solid rgba(255,184,0,0.4)',
          background: 'rgba(255,184,0,0.1)',
          color: '#FFB800',
          fontWeight: 700,
          cursor: 'pointer',
          fontSize: 14,
          fontFamily: 'Barlow Condensed, sans-serif'
        }}>
            <Share2 className="w-4 h-4" />
            Share
          </button>
        </div>

        <p className="text-xs text-white/30">Chat is active while you wait 👇</p>
      </motion.div>
    </div>;
}