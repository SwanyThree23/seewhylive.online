import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { ChevronDown, ChevronUp, AlignLeft } from 'lucide-react';
var PRESETS = ['🔴 LIVE NOW — StreamSpace', '💬 Drop your questions below!', '⭐ Subscribe for exclusive content!', '🎯 Stream Goal: 100 viewers!', '💰 Tips appreciated! All support matters'];
var DURATIONS = [{
  label: '5s',
  value: 5
}, {
  label: '10s',
  value: 10
}, {
  label: '30s',
  value: 30
}, {
  label: '∞',
  value: 0
}];
var inputStyle = {
  width: '100%',
  padding: '10px 14px',
  background: 'rgba(3,3,10,0.85)',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: 8,
  color: '#fff',
  fontSize: 13,
  outline: 'none',
  boxSizing: 'border-box',
  fontFamily: 'Barlow Condensed, sans-serif'
};
export default function LowerThirdsBanner({
  onBannerChange
}) {
  var [collapsed, setCollapsed] = useState(function () {
    try {
      return localStorage.getItem('lt_collapsed') === 'true';
    } catch (e) {
      return false;
    }
  });
  var [enabled, setEnabled] = useState(false);
  var [text, setText] = useState(function () {
    try {
      return localStorage.getItem('lt_text') || '🔴 LIVE NOW — StreamSpace';
    } catch (e) {
      return '🔴 LIVE NOW — StreamSpace';
    }
  });
  var [style, setStyle] = useState(function () {
    try {
      return localStorage.getItem('lt_style') || 'gradient';
    } catch (e) {
      return 'gradient';
    }
  });
  var [color, setColor] = useState(function () {
    try {
      return localStorage.getItem('lt_color') || '#FFB800';
    } catch (e) {
      return '#FFB800';
    }
  });
  var [duration, setDuration] = useState(0);
  var [progress, setProgress] = useState(100);
  var [scroll, setScroll] = useState(false);
  var [fontSize, setFontSize] = useState(function () {
    try {
      return localStorage.getItem('lt_fontsize') || 'medium';
    } catch (e) {
      return 'medium';
    }
  });
  var [position, setPosition] = useState(function () {
    try {
      return localStorage.getItem('lt_position') || 'bottom';
    } catch (e) {
      return 'bottom';
    }
  });
  var FONT_SIZES = {
    small: 11,
    medium: 14,
    large: 18
  };
  useEffect(function () {
    if (onBannerChange) onBannerChange({
      enabled,
      text,
      style,
      color,
      scroll,
      fontSize,
      position
    });
  }, [enabled, text, style, color, scroll, fontSize, position]);
  useEffect(function () {
    if (!enabled || duration === 0) {
      setProgress(100);
      return;
    }
    setProgress(100);
    var start = Date.now();
    var total = duration * 1000;
    var tick = setInterval(function () {
      var elapsed = Date.now() - start;
      var pct = Math.max(0, 100 - elapsed / total * 100);
      setProgress(pct);
      if (pct <= 0) {
        setEnabled(false);
        clearInterval(tick);
      }
    }, 100);
    return function () {
      clearInterval(tick);
    };
  }, [enabled, duration]);
  var bgStyle = {
    gradient: 'linear-gradient(90deg, rgba(255,21,100,0.9) 0%, rgba(255,184,0,0.9) 100%)',
    solid: 'rgba(3,3,10,0.95)',
    transparent: 'transparent'
  };
  return <div className="bg-[rgba(3,3,10,0.9)] border border-[rgba(255,184,0,0.2)] rounded-xl overflow-hidden" style={{
    backdropFilter: 'blur(12px)'
  }}>
      <button onClick={function () {
      var n = !collapsed;
      setCollapsed(n);
      try {
        localStorage.setItem('lt_collapsed', String(n));
      } catch {}
    }} className="w-full px-3 py-2 flex items-center justify-between hover:bg-white/5">
        <div className="flex items-center gap-2">
          <AlignLeft className="w-3 h-3 text-[#FFB800]" />
          <span className="text-xs font-semibold text-[#FFB800] uppercase tracking-wider">Lower Thirds</span>
          {enabled && <div className="w-1.5 h-1.5 rounded-full bg-[#00FF88] animate-pulse" />}
        </div>
        {collapsed ? <ChevronDown className="w-3 h-3 text-white/40" /> : <ChevronUp className="w-3 h-3 text-white/40" />}
      </button>

      {!collapsed && <motion.div initial={{
      height: 0
    }} animate={{
      height: 'auto'
    }} className="overflow-hidden px-3 pb-3 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-white/60">Enable Banner</span>
            <div onClick={function () {
          return setEnabled(function (v) {
            return !v;
          });
        }} style={{
          width: 40,
          height: 22,
          borderRadius: 99,
          background: enabled ? '#FF1564' : 'rgba(255,255,255,0.1)',
          position: 'relative',
          cursor: 'pointer',
          transition: 'background 0.2s',
          flexShrink: 0
        }}>
              <div style={{
            position: 'absolute',
            top: 3,
            left: enabled ? 21 : 3,
            width: 16,
            height: 16,
            borderRadius: '50%',
            background: '#fff',
            transition: 'left 0.2s'
          }} />
            </div>
          </div>

          <div className="space-y-1">
            <p className="text-[10px] text-white/40">Banner Text</p>
            <input value={text} onChange={function (e) {
          setText(e.target.value);
          try {
            localStorage.setItem('lt_text', e.target.value);
          } catch {}
        }} placeholder="Enter banner text..." style={{
          ...inputStyle,
          height: 28,
          padding: '0 10px',
          fontSize: 12
        }} />
          </div>

          <div className="space-y-1">
            <p className="text-[10px] text-white/40">Presets</p>
            <div className="flex flex-col gap-1">
              {PRESETS.map(function (p) {
            return <button key={p} onClick={function () {
              return setText(p);
            }} className="text-left text-[10px] text-white/60 hover:text-white px-2 py-1 rounded hover:bg-white/10 truncate">
                  {p}
                </button>;
          })}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {['gradient', 'solid', 'transparent'].map(function (s) {
          return <button key={s} onClick={function () {
            setStyle(s);
            try {
              localStorage.setItem('lt_style', s);
            } catch {}
          }} className={`text-[10px] py-1 rounded capitalize border transition-all ${style === s ? 'border-[#FFB800] text-[#FFB800] bg-[#FFB800]/10' : 'border-white/10 text-white/50 hover:border-white/20'}`}>
                {s}
              </button>;
        })}
          </div>

          <div className="flex items-center gap-2">
            <p className="text-[10px] text-white/40">Color</p>
            <input type="color" value={color} onChange={function (e) {
          setColor(e.target.value);
          try {
            localStorage.setItem('lt_color', e.target.value);
          } catch {}
        }} className="w-6 h-6 rounded cursor-pointer bg-transparent border-0" />
            <p className="text-[10px] text-white/40 ml-auto">Duration</p>
            <div className="flex gap-1">
              {DURATIONS.map(function (d) {
            return <button key={d.label} onClick={function () {
              return setDuration(d.value);
            }} className={`text-[10px] px-1.5 py-0.5 rounded border transition-all ${duration === d.value ? 'border-[#FFB800] text-[#FFB800]' : 'border-white/10 text-white/50'}`}>{d.label}</button>;
          })}
            </div>
          </div>

          {/* Font size + Position + Scroll */}
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-[10px] text-white/40">Size</p>
            {['small', 'medium', 'large'].map(function (s) {
          return <button key={s} onClick={function () {
            setFontSize(s);
            try {
              localStorage.setItem('lt_fontsize', s);
            } catch {}
          }} className={`text-[10px] px-1.5 py-0.5 rounded border capitalize transition-all ${fontSize === s ? 'border-[#FFB800] text-[#FFB800]' : 'border-white/10 text-white/50'}`}>{s[0].toUpperCase()}</button>;
        })}
            <p className="text-[10px] text-white/40 ml-1">Pos</p>
            {['bottom', 'top'].map(function (p) {
          return <button key={p} onClick={function () {
            setPosition(p);
            try {
              localStorage.setItem('lt_position', p);
            } catch {}
          }} className={`text-[10px] px-1.5 py-0.5 rounded border capitalize transition-all ${position === p ? 'border-[#FFB800] text-[#FFB800]' : 'border-white/10 text-white/50'}`}>{p[0].toUpperCase() + p.slice(1)}</button>;
        })}
            <button onClick={function () {
          return setScroll(function (v) {
            return !v;
          });
        }} className={`text-[10px] px-1.5 py-0.5 rounded border transition-all ${scroll ? 'border-[#FFB800] text-[#FFB800]' : 'border-white/10 text-white/50'}`}>Scroll</button>
          </div>

          {enabled && duration > 0 && <div className="h-1 bg-white/10 rounded-full overflow-hidden">
              <motion.div className="h-full rounded-full bg-[#FFB800]" style={{
          width: `${progress}%`
        }} />
            </div>}

          {/* Live Preview */}
          {enabled && <div className="rounded overflow-hidden relative h-10">
              <div className="absolute inset-0" style={{
          background: bgStyle[style]
        }} />
              <div className="relative h-full flex items-center px-3 overflow-hidden">
                <p className="font-bold whitespace-nowrap" style={{
            color,
            fontSize: FONT_SIZES[fontSize],
            textShadow: '0 1px 4px rgba(0,0,0,0.8)',
            animation: scroll ? 'marquee 8s linear infinite' : 'none'
          }}>{text}</p>
              </div>
              <style>{`@keyframes marquee { 0% { transform: translateX(100%) } 100% { transform: translateX(-100%) } }`}</style>
            </div>}
        </motion.div>}
    </div>;
}