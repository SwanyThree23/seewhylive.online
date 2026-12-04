import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import ProductHotspot from './ProductHotspot';
import ReactionsTray from './ReactionsTray';
import ShopTheLookBar from './ShopTheLookBar';

var GOLD = '#D4AF37';
var CREAM = '#F0E8D4';
var CRIMSON = '#800020';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };

function hotspotsFor(item) {
  var list = item.video_hotspots;
  if (list && list.length > 0) return list;
  return [{ x: 64, y: 42, label: item.name }];
}

export default function ReelCard({ item, video, active, onAddToCart, onOpenProduct }) {
  var videoRef = useRef(null);
  var [tagOpen, setTagOpen] = useState(false);

  var videoUrl = video && video.url ? video.url : '';
  var poster = (video && video.poster) || item.image_url || '';

  useEffect(
    function () {
      var el = videoRef.current;
      if (!el) return;
      if (active) {
        var started = el.play();
        if (started && started.catch) started.catch(function () {});
      } else {
        el.pause();
      }
    },
    [active, videoUrl]
  );

  useEffect(
    function () {
      if (!active) setTagOpen(false);
    },
    [active]
  );

  return (
    <div
      style={{
        position: 'relative',
        height: '100%',
        scrollSnapAlign: 'start',
        scrollSnapStop: 'always',
        overflow: 'hidden',
        background: '#07050A',
      }}
    >
      {videoUrl ? (
        <video
          ref={videoRef}
          src={videoUrl}
          poster={poster || undefined}
          muted
          loop
          playsInline
          preload="metadata"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
        />
      ) : poster ? (
        <motion.img
          src={poster}
          alt={item.name}
          animate={{ scale: [1, 1.09] }}
          transition={{ duration: 14, repeat: Infinity, repeatType: 'reverse', ease: 'easeInOut' }}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
        />
      ) : (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'linear-gradient(160deg, #1A0B12, #07050A)',
            color: GOLD,
            fontSize: 54,
            fontWeight: 900,
            fontFamily: 'Orbitron, monospace',
          }}
        >
          {String(item.name || '?').charAt(0)}
        </div>
      )}

      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'linear-gradient(to bottom, rgba(7,5,10,0.7) 0%, rgba(7,5,10,0) 28%, rgba(7,5,10,0) 45%, rgba(7,5,10,0.92) 100%)',
          pointerEvents: 'none',
        }}
      />

      <div
        style={{
          position: 'absolute',
          top: 12,
          left: 12,
          right: 12,
          zIndex: 5,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          flexWrap: 'wrap',
        }}
      >
        <span
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            padding: '4px 9px',
            borderRadius: 999,
            background: 'rgba(212,175,55,0.14)',
            border: '1px solid rgba(212,175,55,0.35)',
            color: GOLD,
            fontSize: 10,
            fontWeight: 900,
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            ...T,
          }}
        >
          90% creator · 10% platform
        </span>
        <span
          style={{
            padding: '4px 9px',
            borderRadius: 999,
            background: 'rgba(8,11,24,0.5)',
            border: '1px solid rgba(255,255,255,0.12)',
            color: 'rgba(240,232,212,0.65)',
            fontSize: 10,
            fontWeight: 900,
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            ...T,
          }}
        >
          {videoUrl ? 'Shoppable clip' : 'Photo'}
        </span>
      </div>

      {hotspotsFor(item).map(function (spot, index) {
        return (
          <ProductHotspot
            key={index}
            x={typeof spot.x === 'number' ? spot.x : 64}
            y={typeof spot.y === 'number' ? spot.y : 42}
            label={spot.label || item.name}
            price={item.price_usd}
            active={tagOpen}
            onTap={function () {
              setTagOpen(true);
            }}
          />
        );
      })}

      <ReactionsTray />

      {!tagOpen ? (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 5,
            padding: '0 14px 16px',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <p
              style={{
                fontSize: 18,
                fontWeight: 900,
                color: CREAM,
                lineHeight: 1.1,
                textTransform: 'uppercase',
                letterSpacing: '0.02em',
                ...T,
              }}
            >
              {item.name}
            </p>
            {item.description ? (
              <p
                style={{
                  fontSize: 11,
                  marginTop: 3,
                  color: 'rgba(240,232,212,0.55)',
                  maxWidth: 240,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {item.description}
              </p>
            ) : null}
            <p style={{ fontSize: 15, fontWeight: 900, color: GOLD, marginTop: 4, fontFamily: 'Orbitron, monospace' }}>
              ${item.price_usd}
            </p>
          </div>

          <button
            type="button"
            onClick={function () {
              onOpenProduct(item);
            }}
            aria-label={'Open ' + item.name}
            style={{
              minHeight: 44,
              padding: '0 16px',
              borderRadius: 12,
              border: '1px solid rgba(212,175,55,0.45)',
              background: 'rgba(212,175,55,0.12)',
              color: GOLD,
              fontSize: 12,
              fontWeight: 900,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              cursor: 'pointer',
              flexShrink: 0,
              ...T,
            }}
          >
            View
          </button>
        </div>
      ) : null}

      <AnimatePresence>
        {tagOpen ? (
          <ShopTheLookBar
            item={item}
            onClose={function () {
              setTagOpen(false);
            }}
            onAddToCart={function (product) {
              onAddToCart(product);
              setTagOpen(false);
            }}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}