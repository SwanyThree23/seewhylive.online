import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useRoomPresence } from '@/hooks/useRoomPresence';
function initials(name) {
  if (!name) return '?';
  return name.trim().split(/\s+/).map(function (w) {
    return w[0];
  }).join('').slice(0, 2).toUpperCase();
}

/**
 * Live roster for whoever is in this room right now — updates in real time on
 * every device as people arrive and leave.
 */
export default function RoomPresenceStrip({
  roomId,
  user
}) {
  var {
    watchers,
    count
  } = useRoomPresence(roomId, user);
  var [open, setOpen] = useState(false);
  var stack = watchers.slice(0, 3);
  return <div className="relative">
      <button onClick={function () {
      return setOpen(function (v) {
        return !v;
      });
    }} aria-label="Who is in this room" className="flex items-center gap-1.5 px-2 py-1 rounded-full transition-all active:scale-95" style={{
      background: 'rgba(0,255,136,0.1)',
      border: '1px solid rgba(0,255,136,0.28)'
    }}>
        <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{
        background: '#00FF88'
      }} />
        <span className="text-[10px] font-black" style={{
        color: '#00FF88',
        fontFamily: 'Barlow Condensed, sans-serif',
        letterSpacing: '0.06em'
      }}>
          {count} HERE
        </span>
        <span className="flex -space-x-1.5">
          {stack.map(function (w) {
          return <span key={w.id} className="w-4 h-4 rounded-full flex items-center justify-center text-[7px] font-black" style={{
            background: 'linear-gradient(135deg,#B37F00,#FFB800)',
            color: '#0B0B18',
            border: '1px solid rgba(3,3,10,0.9)'
          }}>
              {initials(w.user_name)}
            </span>;
        })}
        </span>
      </button>

      <AnimatePresence>
        {open && <motion.div initial={{
        opacity: 0,
        y: -6
      }} animate={{
        opacity: 1,
        y: 0
      }} exit={{
        opacity: 0,
        y: -6
      }} className="absolute right-0 top-full mt-1 w-52 rounded-xl overflow-hidden z-50" style={{
        background: '#0B0B18',
        border: '1px solid rgba(255,184,0,0.25)',
        boxShadow: '0 10px 30px rgba(0,0,0,0.6)'
      }}>
            <p className="px-3 py-2 text-[10px] font-black uppercase tracking-widest" style={{
          color: 'rgba(255,255,255,0.4)',
          fontFamily: 'Barlow Condensed, sans-serif',
          borderBottom: '1px solid rgba(255,255,255,0.06)'
        }}>
              In this room · {count}
            </p>
            <div className="max-h-48 overflow-y-auto scrollbar-hide py-1">
              {watchers.length === 0 && <p className="px-3 py-2 text-[11px] text-white/40">Just you so far.</p>}
              {watchers.map(function (w) {
            return <div key={w.id} className="flex items-center gap-2 px-3 py-1.5">
                  <span className="w-5 h-5 rounded-full flex items-center justify-center text-[8px] font-black shrink-0" style={{
                background: 'rgba(255,184,0,0.18)',
                color: '#FFB800'
              }}>
                    {initials(w.user_name)}
                  </span>
                  <span className="text-[11px] font-bold text-white/75 truncate">{w.user_name || 'Guest'}</span>
                  {user && w.user_id === user.id && <span className="ml-auto text-[9px] font-black" style={{
                color: '#00FF88'
              }}>YOU</span>}
                </div>;
          })}
            </div>
          </motion.div>}
      </AnimatePresence>
    </div>;
}