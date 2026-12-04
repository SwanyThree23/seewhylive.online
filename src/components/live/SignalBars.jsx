import React from 'react';
import { motion } from 'framer-motion';

var QUALITY_COLOR = {
  excellent: '#22c55e',
  good:      '#00FF88',
  fair:      '#F59E0B',
  poor:      '#EF4444',
  offline:   '#6B7280',
};

var QUALITY_LABEL = {
  excellent: 'Excellent',
  good:      'Good',
  fair:      'Fair',
  poor:      'Poor',
  offline:   'Offline',
};

/**
 * SignalBars — animated broadcast signal indicator.
 *
 * Props:
 *   count    number   — how many bars to show (default 5)
 *   active   boolean  — whether the bars animate (default true)
 *   size     string   — 'xs' | 'sm' | 'md' | 'lg'
 *   quality  string   — 'excellent'|'good'|'fair'|'poor'|'offline'
 *                       when provided, overrides the default green gradient
 *   filledBars number — how many bars appear "lit" (default: all)
 */
export default function SignalBars({
  count = 5,
  active = true,
  size = 'sm',
  quality,
  filledBars,
  className = '',
}) {
  var heights = [3, 5, 7, 9, 11];
  var scale = size === 'xs' ? 0.7 : size === 'sm' ? 1 : size === 'md' ? 1.4 : 1.8;
  var qualityColor = quality ? QUALITY_COLOR[quality] : null;
  var lit = (filledBars != null ? filledBars : count);
  var showLabel = (size === 'md' || size === 'lg') && quality;
  var labelText = quality ? QUALITY_LABEL[quality] : '';
  var titleAttr = quality ? `${QUALITY_LABEL[quality] || quality}${quality === 'offline' ? '' : ''}` : undefined;

  return (
    <div className={`flex items-center gap-1 ${className}`} title={titleAttr}>
      <div className="flex items-end gap-[2px]">
      {Array.from({ length: count }).map(function(_, i) {
        var isFilled = i < lit;
        var barColor = isFilled
          ? (qualityColor !== undefined && qualityColor !== null ? qualityColor : ('hsl(' + (100 + i * 10) + ', 100%, 55%)'))
          : 'rgba(255,255,255,0.12)';

        return (
          <motion.div
            key={i}
            className="rounded-[1px]"
            style={{
              width: Math.round(3 * scale),
              height: Math.round(heights[Math.min(i, heights.length - 1)] * scale),
              background: active ? barColor : 'rgba(255,255,255,0.15)',
            }}
            animate={active && isFilled ? {
              scaleY: [1, 1.4 + i * 0.1, 0.7, 1.2, 1],
              opacity: [0.7, 1, 0.8, 1, 0.7],
            } : { scaleY: 1, opacity: isFilled ? 0.5 : 0.2 }}
            transition={active && isFilled ? {
              duration: 0.8 + i * 0.1,
              repeat: Infinity,
              delay: i * 0.12,
              ease: 'easeInOut',
            } : {}}
          />
        );
      })}
      </div>
      {showLabel && (
        <span style={{ fontSize: size === 'lg' ? 13 : 11, fontWeight: 700, color: qualityColor, fontFamily: 'Barlow Condensed, sans-serif', transition: 'color 0.4s ease' }}>
          {labelText}
        </span>
      )}
    </div>
  );
}