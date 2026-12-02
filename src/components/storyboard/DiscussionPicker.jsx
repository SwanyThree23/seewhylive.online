import React from 'react';
import { MessageSquare, Check } from 'lucide-react';

const T = { fontFamily: 'Barlow Condensed, sans-serif' };
const GOLD = '#FFB800';

export default function DiscussionPicker({ discussions = [], selected = [], onToggle }) {
  if (discussions.length === 0) {
    return (
      <p className="text-xs px-1 py-3" style={{ ...T, color: 'rgba(255,255,255,0.35)' }}>
        No panel discussions yet — describe your idea below instead.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {discussions.map(d => {
        const active = selected.includes(d.id);
        return (
          <button key={d.id} onClick={() => onToggle(d.id)} type="button"
            className="text-left rounded-xl px-3 py-2.5 transition-all active:scale-[0.99]"
            style={{
              background: active ? 'rgba(255,184,0,0.10)' : 'rgba(255,255,255,0.03)',
              border: `1px solid ${active ? 'rgba(255,184,0,0.4)' : 'rgba(255,255,255,0.07)'}`,
            }}>
            <div className="flex items-center gap-2">
              <MessageSquare className="w-3.5 h-3.5 shrink-0" style={{ color: active ? GOLD : 'rgba(255,255,255,0.35)' }} />
              <span className="text-xs font-bold truncate" style={{ ...T, color: active ? GOLD : 'rgba(255,255,255,0.75)' }}>
                {d.title || d.user_name || 'Panel post'}
              </span>
              {active && <Check className="w-3.5 h-3.5 ml-auto shrink-0" style={{ color: GOLD }} />}
            </div>
            <p className="text-[11px] mt-1 line-clamp-2" style={{ ...T, color: 'rgba(255,255,255,0.4)' }}>
              {d.content}
            </p>
          </button>
        );
      })}
    </div>
  );
}