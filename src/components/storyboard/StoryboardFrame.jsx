import React from 'react';
import { Camera, MessageCircle } from 'lucide-react';

const T = { fontFamily: 'Barlow Condensed, sans-serif' };
const GOLD = '#FFB800';
const PURPLE = '#8B5CF6';

export default function StoryboardFrame({ scene, index, aspect = '9:16' }) {
  const n = scene.frame || index + 1;
  const box = aspect === '16:9' ? { aspectRatio: '16 / 9' } : { aspectRatio: '9 / 16', maxWidth: 200 };

  return (
    <div className="rounded-2xl overflow-hidden"
      style={{ background: 'rgba(11,11,24,0.72)', border: '1px solid rgba(255,184,0,0.16)' }}>
      {/* Frame art */}
      <div className="relative flex items-center justify-center"
        style={{
          ...box,
          background: 'linear-gradient(150deg, rgba(255,184,0,0.16), rgba(255,21,100,0.12) 45%, rgba(139,92,246,0.20))',
          borderBottom: '1px solid rgba(255,255,255,0.06)',
        }}>
        <span className="text-3xl font-black" style={{ ...T, color: 'rgba(255,255,255,0.18)', letterSpacing: '0.08em' }}>
          {String(n).padStart(2, '0')}
        </span>
        <span className="absolute top-2 left-2 text-[10px] font-black px-2 py-0.5 rounded-full"
          style={{ ...T, background: 'rgba(0,0,0,0.45)', color: GOLD, letterSpacing: '0.1em' }}>
          FRAME {n}
        </span>
        {scene.duration && (
          <span className="absolute bottom-2 right-2 text-[10px] font-bold px-2 py-0.5 rounded-full"
            style={{ ...T, background: 'rgba(0,0,0,0.45)', color: 'rgba(255,255,255,0.6)' }}>
            {scene.duration}
          </span>
        )}
      </div>

      <div className="p-3 space-y-1.5">
        <p className="text-sm font-black" style={{ ...T, color: '#fff' }}>{scene.heading}</p>
        <p className="text-[12px] leading-snug" style={{ ...T, color: 'rgba(255,255,255,0.62)' }}>{scene.visual}</p>
        {scene.camera && (
          <p className="text-[11px] flex items-center gap-1.5" style={{ ...T, color: PURPLE }}>
            <Camera className="w-3 h-3" /> {scene.camera}
          </p>
        )}
        {scene.dialogue && (
          <p className="text-[11px] flex items-start gap-1.5" style={{ ...T, color: 'rgba(255,255,255,0.5)' }}>
            <MessageCircle className="w-3 h-3 mt-0.5 shrink-0" /> {scene.dialogue}
          </p>
        )}
      </div>
    </div>
  );
}