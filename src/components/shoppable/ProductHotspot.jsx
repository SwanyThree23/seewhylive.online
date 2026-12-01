import React from 'react';
import { motion } from 'framer-motion';

var GOLD = '#D4AF37';
var CREAM = '#F0E8D4';
var INK = '#07050A';

export default function ProductHotspot({ x, y, label, price, active, onTap }) {
  return (
    <motion.button
      type="button"
      onClick={onTap}
      aria-label={'Shop ' + label}
      initial={{ scale: 0.5, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      whileTap={{ scale: 0.92 }}
      style={{
        position: 'absolute',
        left: x + '%',
        top: y + '%',
        transform: 'translate(-50%, -50%)',
        zIndex: 7,
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        minHeight: 44,
        padding: '5px 12px 5px 5px',
        borderRadius: 999,
        border: '1px solid rgba(212,175,55,0.65)',
        background: active ? 'rgba(212,175,55,0.95)' : 'rgba(8,11,24,0.55)',
        backdropFilter: 'blur(12px)',
        color: active ? INK : CREAM,
        cursor: 'pointer',
        fontFamily: 'Barlow Condensed, sans-serif',
        boxShadow: '0 6px 22px rgba(0,0,0,0.45)',
      }}
    >
      <span
        style={{
          width: 20,
          height: 20,
          borderRadius: 999,
          background: active ? INK : GOLD,
          color: active ? GOLD : INK,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 12,
          fontWeight: 900,
          flexShrink: 0,
        }}
      >
        +
      </span>
      <span
        style={{
          fontSize: 12,
          fontWeight: 900,
          textTransform: 'uppercase',
          letterSpacing: '0.04em',
          maxWidth: 132,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {label}
      </span>
      {price != null ? <span style={{ fontSize: 11, fontWeight: 900, opacity: 0.8 }}>${price}</span> : null}
    </motion.button>
  );
}