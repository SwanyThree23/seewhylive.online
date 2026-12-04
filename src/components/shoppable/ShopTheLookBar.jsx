import React from 'react';
import { motion } from 'framer-motion';
import { ShoppingCart, X } from 'lucide-react';

var GOLD = '#D4AF37';
var CREAM = '#F0E8D4';
var CRIMSON = '#800020';

export default function ShopTheLookBar({ item, onClose, onAddToCart }) {
  if (!item) return null;

  return (
    <motion.div
      initial={{ y: 130, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 130, opacity: 0 }}
      transition={{ type: 'spring', damping: 26, stiffness: 300 }}
      style={{
        position: 'absolute',
        left: 10,
        right: 10,
        bottom: 10,
        zIndex: 9,
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: 8,
        borderRadius: 16,
        background: 'rgba(8,11,24,0.86)',
        border: '1px solid rgba(212,175,55,0.4)',
        backdropFilter: 'blur(18px)',
        boxShadow: '0 12px 44px rgba(0,0,0,0.65)',
      }}
    >
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: 10,
          overflow: 'hidden',
          flexShrink: 0,
          background: 'rgba(255,255,255,0.05)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 20,
        }}
      >
        {item.image_url ? (
          <img src={item.image_url} alt={item.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : (
          <span>🛍</span>
        )}
      </div>

      <div style={{ flex: 1, minWidth: 0 }}>
        <p
          style={{
            fontSize: 13,
            fontWeight: 900,
            color: CREAM,
            fontFamily: 'Barlow Condensed, sans-serif',
            textTransform: 'uppercase',
            letterSpacing: '0.03em',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {item.name}
        </p>
        <p style={{ fontSize: 13, fontWeight: 900, color: GOLD, fontFamily: 'Orbitron, monospace' }}>${item.price_usd}</p>
      </div>

      <button
        type="button"
        onClick={function () {
          onAddToCart(item);
        }}
        aria-label={'Add ' + item.name + ' to cart'}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          minHeight: 44,
          padding: '0 14px',
          borderRadius: 12,
          border: 'none',
          background: 'linear-gradient(90deg, ' + CRIMSON + ', ' + GOLD + ')',
          color: '#07050A',
          fontSize: 12,
          fontWeight: 900,
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          cursor: 'pointer',
          fontFamily: 'Barlow Condensed, sans-serif',
          flexShrink: 0,
        }}
      >
        <ShoppingCart style={{ width: 14, height: 14 }} />
        Add
      </button>

      <button
        type="button"
        onClick={onClose}
        aria-label="Close shop the look bar"
        style={{
          width: 44,
          height: 44,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 12,
          border: '1px solid rgba(255,255,255,0.1)',
          background: 'transparent',
          color: 'rgba(240,232,212,0.5)',
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        <X style={{ width: 14, height: 14 }} />
      </button>
    </motion.div>
  );
}