import React from 'react';
import { Clapperboard, Trash2 } from 'lucide-react';

const T = { fontFamily: 'Barlow Condensed, sans-serif' };
const GOLD = '#FFB800';

export default function SavedStoryboards({ items = [], onOpen, onDelete }) {
  if (items.length === 0) {
    return (
      <p className="text-xs" style={{ ...T, color: 'rgba(255,255,255,0.32)' }}>
        Saved storyboards will show up here.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {items.map(s => (
        <div key={s.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5"
          style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
          <Clapperboard className="w-4 h-4 shrink-0" style={{ color: GOLD }} />
          <button onClick={() => onOpen(s)} className="flex-1 min-w-0 text-left">
            <p className="text-xs font-bold truncate" style={{ ...T, color: 'rgba(255,255,255,0.8)' }}>{s.title}</p>
            <p className="text-[11px]" style={{ ...T, color: 'rgba(255,255,255,0.35)' }}>
              {(s.scenes || []).length} frames · {s.aspect_ratio || '9:16'} · {s.tone || 'Cinematic'}
            </p>
          </button>
          <button onClick={() => onDelete(s.id)} aria-label="Delete storyboard"
            className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 active:scale-90 transition-transform"
            style={{ background: 'rgba(255,32,64,0.1)', border: '1px solid rgba(255,32,64,0.2)' }}>
            <Trash2 className="w-3.5 h-3.5" style={{ color: '#FF2040' }} />
          </button>
        </div>
      ))}
    </div>
  );
}