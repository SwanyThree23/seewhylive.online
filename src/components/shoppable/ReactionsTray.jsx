import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

var REACTIONS = ['🔥', '😍', '🤤', '👏'];
var GOLD = '#D4AF37';

export default function ReactionsTray() {
  var [floaters, setFloaters] = useState([]);

  function fire(emoji) {
    var id = String(Date.now()) + String(Math.round(Math.random() * 1000));
    var drift = Math.round(Math.random() * 70) - 35;
    setFloaters(function (prev) {
      return prev.concat([{ id: id, emoji: emoji, drift: drift }]);
    });
    setTimeout(function () {
      setFloaters(function (prev) {
        return prev.filter(function (f) {
          return f.id !== id;
        });
      });
    }, 1700);
  }

  return (
    <div
      style={{
        position: 'absolute',
        right: 10,
        bottom: 104,
        zIndex: 6,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        alignItems: 'center',
      }}
    >
      <div style={{ position: 'absolute', bottom: 0, right: 2, width: 48, height: 240, pointerEvents: 'none' }}>
        <AnimatePresence>
          {floaters.map(function (f) {
            return (
              <motion.span
                key={f.id}
                initial={{ opacity: 0, y: 0, scale: 0.6 }}
                animate={{ opacity: [0, 1, 1, 0], y: -200, x: f.drift, scale: 1.4 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 1.7, ease: 'easeOut' }}
                style={{ position: 'absolute', bottom: 0, right: 6, fontSize: 22, lineHeight: 1 }}
              >
                {f.emoji}
              </motion.span>
            );
          })}
        </AnimatePresence>
      </div>

      {REACTIONS.map(function (emoji) {
        return (
          <motion.button
            key={emoji}
            type="button"
            whileTap={{ scale: 0.82 }}
            onClick={function () {
              fire(emoji);
            }}
            aria-label={'React with ' + emoji}
            style={{
              width: 44,
              height: 44,
              borderRadius: 999,
              border: '1px solid rgba(212,175,55,0.35)',
              background: 'rgba(8,11,24,0.5)',
              backdropFilter: 'blur(10px)',
              cursor: 'pointer',
              fontSize: 18,
              lineHeight: 1,
              color: GOLD,
            }}
          >
            {emoji}
          </motion.button>
        );
      })}
    </div>
  );
}