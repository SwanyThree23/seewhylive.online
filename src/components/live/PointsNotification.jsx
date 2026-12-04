import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
var pendingPoints = 0;
var notifTimer = null;
var listeners = new Set();
var pendingReason = null;
export function awardPoints(pts, reason) {
  pendingPoints += pts;
  if (reason && !pendingReason) pendingReason = reason;
  clearTimeout(notifTimer);
  notifTimer = setTimeout(function () {
    if (pendingPoints > 0) {
      listeners.forEach(function (fn) {
        return fn(pendingPoints, pendingReason);
      });
      pendingPoints = 0;
      pendingReason = null;
    }
  }, 800);
}
var MILESTONE_THRESHOLDS = [100, 500];
function ptsTier(pts) {
  if (pts >= 50) return {
    border: 'rgba(255,32,64,0.6)',
    text: '#FF2040',
    bg: 'rgba(255,32,64,0.15)'
  };
  if (pts >= 10) return {
    border: 'rgba(255,140,0,0.6)',
    text: '#FF8C00',
    bg: 'rgba(255,140,0,0.15)'
  };
  return {
    border: 'rgba(255,184,0,0.4)',
    text: '#FFB800',
    bg: 'rgba(255,184,0,0.08)'
  };
}
export default function PointsNotification({
  userId
}) {
  var [notifications, setNotifications] = useState([]);
  var [sessionPts, setSessionPts] = useState(0);
  var [milestone, setMilestone] = useState(null);
  var idRef = useRef(0);
  var sessionRef = useRef(0);
  useEffect(function () {
    var handler = function (pts, reason) {
      var id = ++idRef.current;
      setNotifications(function (prev) {
        return [...prev.slice(-3), {
          id,
          pts,
          reason
        }];
      });
      setTimeout(function () {
        return setNotifications(function (prev) {
          return prev.filter(function (n) {
            return n.id !== id;
          });
        });
      }, 2500);

      // Milestone check
      var prev = sessionRef.current;
      sessionRef.current += pts;
      setSessionPts(sessionRef.current);
      var crossed = MILESTONE_THRESHOLDS.find(function (m) {
        return prev < m && sessionRef.current >= m;
      });
      if (crossed) {
        setMilestone(crossed);
        setTimeout(function () {
          return setMilestone(null);
        }, 3000);
      }
    };
    listeners.add(handler);
    return function () {
      return listeners.delete(handler);
    };
  }, []);
  return <div className="absolute bottom-20 left-3 z-20 flex flex-col gap-1 pointer-events-none">
      <AnimatePresence>
        {milestone && <motion.div key={`milestone-${milestone}`} initial={{
        opacity: 0,
        scale: 0.7,
        x: -20
      }} animate={{
        opacity: 1,
        scale: 1,
        x: 0
      }} exit={{
        opacity: 0,
        scale: 1.1,
        y: -20
      }} transition={{
        type: 'spring',
        stiffness: 350,
        damping: 18
      }} className="flex items-center gap-1.5 rounded-full px-3 py-1.5" style={{
        background: 'rgba(255,184,0,0.2)',
        border: '1px solid rgba(255,184,0,0.6)'
      }}>
            <span className="text-base">🏆</span>
            <span className="text-sm font-black" style={{
          color: '#FFB800'
        }}>{milestone} pts milestone!</span>
          </motion.div>}
        {notifications.map(function (n) {
        var tier = ptsTier(n.pts);
        return <motion.div key={n.id} initial={{
          opacity: 0,
          x: -10,
          y: 0
        }} animate={{
          opacity: 1,
          x: 0,
          y: -5
        }} exit={{
          opacity: 0,
          y: -20
        }} transition={{
          duration: 0.3
        }} className="flex items-center gap-1.5 rounded-full px-3 py-1.5" style={{
          background: tier.bg,
          border: `1px solid ${tier.border}`
        }}>
              <motion.span animate={{
            rotate: [0, 20, -20, 0]
          }} transition={{
            duration: 0.4
          }} className="text-base">🪙</motion.span>
              <div className="flex flex-col leading-none">
                <span className="text-sm font-bold" style={{
              color: tier.text
            }}>+{n.pts} pts</span>
                {n.reason && <span className="text-[9px] opacity-60" style={{
              color: tier.text
            }}>{n.reason}</span>}
              </div>
            </motion.div>;
      })}
      </AnimatePresence>
    </div>;
}