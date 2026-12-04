import React, { useRef, useState } from 'react';
import { Play, ChevronUp, Film } from 'lucide-react';
import ReelCard from './ReelCard';
import { useShoppableVideos, resolveVideo } from '../../hooks/useShoppableVideos';

var GOLD = '#D4AF37';
var CREAM = '#F0E8D4';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };

export default function ShoppableReel({ items, isOwner, onAddToCart, onOpenProduct }) {
  var reel = useShoppableVideos(items);
  var scrollRef = useRef(null);
  var [activeIndex, setActiveIndex] = useState(0);

  function handleScroll() {
    var el = scrollRef.current;
    if (!el || !el.clientHeight) return;
    var next = Math.round(el.scrollTop / el.clientHeight);
    if (next !== activeIndex) setActiveIndex(next);
  }

  if (!items || items.length === 0) return null;

  var missingVideo = items.every(function (item) {
    return !resolveVideo(item, reel.videos);
  });

  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Film style={{ width: 14, height: 14, color: GOLD }} />
          <p
            style={{
              fontSize: 12,
              fontWeight: 900,
              color: GOLD,
              textTransform: 'uppercase',
              letterSpacing: '0.12em',
              ...T,
            }}
          >
            Shop the Reel
          </p>
        </div>
        <p style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 10, color: 'rgba(240,232,212,0.4)', ...T }}>
          {activeIndex + 1} / {items.length}
          <ChevronUp style={{ width: 11, height: 11 }} />
          swipe
        </p>
      </div>

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        style={{
          height: 'min(62vh, 520px)',
          overflowY: 'auto',
          scrollSnapType: 'y mandatory',
          overscrollBehavior: 'contain',
          WebkitOverflowScrolling: 'touch',
          borderRadius: 20,
          border: '1px solid rgba(212,175,55,0.18)',
          background: '#07050A',
        }}
      >
        {items.map(function (item, index) {
          return (
            <ReelCard
              key={item.id}
              item={item}
              video={resolveVideo(item, reel.videos)}
              active={index === activeIndex}
              onAddToCart={onAddToCart}
              onOpenProduct={onOpenProduct}
            />
          );
        })}
      </div>

      {isOwner && missingVideo ? (
        <p
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            marginTop: 8,
            fontSize: 10,
            color: 'rgba(240,232,212,0.4)',
            ...T,
          }}
        >
          <Play style={{ width: 10, height: 10, color: GOLD }} />
          Add a product video, or connect the video vendor, to play real clips here.
        </p>
      ) : null}
    </div>
  );
}