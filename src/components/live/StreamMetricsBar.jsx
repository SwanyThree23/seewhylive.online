import React, { useState, useEffect, useRef } from 'react';
var F = {
  fontFamily: 'Barlow Condensed, sans-serif'
};

// Derive bar color from quality string
function qualityToColor(quality) {
  if (quality === 'excellent') return '#22c55e';
  if (quality === 'good') return '#00FF88';
  if (quality === 'fair') return '#F59E0B';
  if (quality === 'poor') return '#EF4444';
  if (quality === 'offline') return '#6B7280';
  return '#00FF88'; // default good
}
function qualityToLabel(quality) {
  if (quality === 'excellent') return 'Excellent';
  if (quality === 'good') return 'HD';
  if (quality === 'fair') return 'SD';
  if (quality === 'poor') return 'Poor';
  if (quality === 'offline') return 'Offline';
  return 'HD';
}
function qualityToBars(quality) {
  if (quality === 'excellent') return 4;
  if (quality === 'good') return 3;
  if (quality === 'fair') return 2;
  if (quality === 'poor') return 1;
  if (quality === 'offline') return 0;
  return 3;
}

/**
 * StreamMetricsBar — live stream status strip.
 *
 * Props:
 *   startTime    number|null   — Date.now() when stream started
 *   memberCount  number        — current viewer/participant count
 *   tipTotal     number        — accumulated tips in dollars
 *   peakViewers  number        — peak concurrent viewers
 *   netQuality   string|null   — 'excellent'|'good'|'fair'|'poor'|'offline'
 *   netRtt       number|null   — RTT in ms (shown as tooltip)
 */
export default function StreamMetricsBar({
  startTime,
  memberCount = 0,
  tipTotal = 0,
  peakViewers = 0,
  subCount = 0,
  netQuality = null,
  netRtt = null
}) {
  var [elapsed, setElapsed] = useState(0);
  var [peak, setPeak] = useState(peakViewers);
  var [newPeak, setNewPeak] = useState(false);
  var prevPeakRef = useRef(peakViewers);
  useEffect(function () {
    var t0 = startTime || Date.now();
    var iv = setInterval(function () {
      return setElapsed(Math.floor((Date.now() - t0) / 1000));
    }, 1000);
    return function () {
      return clearInterval(iv);
    };
  }, [startTime]);
  useEffect(function () {
    if (memberCount > peak) {
      setPeak(memberCount);
      if (memberCount > prevPeakRef.current) {
        setNewPeak(true);
        setTimeout(function () {
          return setNewPeak(false);
        }, 3000);
      }
      prevPeakRef.current = memberCount;
    }
  }, [memberCount, peak]);
  function fmt(s) {
    var h = Math.floor(s / 3600);
    var m = Math.floor(s % 3600 / 60);
    var sec = s % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    return `${m}:${String(sec).padStart(2, '0')}`;
  }
  var barColor = qualityToColor(netQuality);
  var barCount = qualityToBars(netQuality);
  var barLabel = qualityToLabel(netQuality);
  var rttTitle = netRtt != null ? `${Math.round(netRtt)}ms RTT · ${netQuality || ''}` : netQuality || undefined;
  return <div style={{
    display: 'flex',
    alignItems: 'center',
    gap: 0,
    padding: '4px 12px',
    background: 'rgba(0,0,0,0.35)',
    borderTop: '1px solid rgba(255,255,255,0.04)',
    overflowX: 'auto'
  }}>
      {/* Live timer */}
      <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: 5,
      paddingRight: 10,
      borderRight: '1px solid rgba(255,255,255,0.08)',
      marginRight: 10
    }}>
        <div style={{
        width: 6,
        height: 6,
        borderRadius: '50%',
        background: '#FF2040',
        animation: 'pulse 1.5s infinite',
        flexShrink: 0
      }} />
        <span style={{
        fontSize: 12,
        fontWeight: 900,
        letterSpacing: '0.04em',
        color: '#FF2040',
        ...F,
        fontVariantNumeric: 'tabular-nums'
      }}>
          {fmt(elapsed)}
        </span>
      </div>

      {/* Viewers */}
      <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: 4,
      paddingRight: 10,
      borderRight: '1px solid rgba(255,255,255,0.08)',
      marginRight: 10
    }}>
        <span style={{
        fontSize: 10
      }}>👁</span>
        <span style={{
        fontSize: 12,
        fontWeight: 900,
        color: 'rgba(255,255,255,0.8)',
        ...F
      }}>{memberCount}</span>
        <span style={{
        fontSize: 11,
        color: 'rgba(255,255,255,0.3)',
        ...F
      }}>live</span>
        {peak > memberCount && <span style={{
        fontSize: 11,
        color: 'rgba(255,255,255,0.2)',
        ...F
      }}>· {peak} peak</span>}
      </div>

      {/* Tips */}
      {tipTotal > 0 && <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: 4,
      paddingRight: 10,
      borderRight: '1px solid rgba(255,255,255,0.08)',
      marginRight: 10
    }}>
          <span style={{
        fontSize: 10
      }}>💰</span>
          <span style={{
        fontSize: 12,
        fontWeight: 900,
        color: '#FFB800',
        ...F
      }}>${tipTotal.toFixed(2)}</span>
          <span style={{
        fontSize: 11,
        color: 'rgba(255,255,255,0.3)',
        ...F
      }}>earned</span>
        </div>}

      {/* Subs */}
      {subCount > 0 && <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: 4,
      paddingRight: 10,
      borderRight: '1px solid rgba(255,255,255,0.08)',
      marginRight: 10
    }}>
          <span style={{
        fontSize: 10
      }}>⭐</span>
          <span style={{
        fontSize: 12,
        fontWeight: 900,
        color: '#FFB800',
        ...F
      }}>{subCount}</span>
          <span style={{
        fontSize: 11,
        color: 'rgba(255,255,255,0.3)',
        ...F
      }}>subs</span>
        </div>}

      {/* New peak flash */}
      {newPeak && <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: 3,
      paddingRight: 10,
      borderRight: '1px solid rgba(255,255,255,0.08)',
      marginRight: 10,
      animation: 'pulse 1s ease-in-out 2'
    }}>
          <span style={{
        fontSize: 10
      }}>📈</span>
          <span style={{
        fontSize: 11,
        fontWeight: 900,
        color: '#00FF88',
        ...F
      }}>NEW PEAK</span>
        </div>}

      <div style={{
      flex: 1
    }} />

      {/* Network quality indicator */}
      <div style={{
      display: 'flex',
      alignItems: 'flex-end',
      gap: 2,
      cursor: rttTitle ? 'default' : undefined
    }} title={rttTitle}>
        {[4, 6, 8, 10].map(function (h, i) {
        return <div key={i} style={{
          width: 3,
          height: h,
          borderRadius: 1,
          background: i < barCount ? barColor : 'rgba(255,255,255,0.15)',
          transition: 'background 0.4s ease'
        }} />;
      })}
        <span style={{
        fontSize: 11,
        marginLeft: 3,
        ...F,
        color: barColor,
        transition: 'color 0.4s ease'
      }}>
          {barLabel}
        </span>
      </div>
    </div>;
}