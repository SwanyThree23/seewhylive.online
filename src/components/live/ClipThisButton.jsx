import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { Zap, Check, X } from 'lucide-react';
import { toast } from 'sonner';
var G = '#FFB800';
var T = {
  fontFamily: 'Barlow Condensed, sans-serif'
};
var CLIP_SECONDS = 30;
var SOCIALS = [{
  id: 'instagram',
  label: 'Instagram',
  emoji: '📸'
}, {
  id: 'tiktok',
  label: 'TikTok',
  emoji: '🎵'
}, {
  id: 'x',
  label: 'X',
  emoji: '𝕏'
}, {
  id: 'youtube',
  label: 'YouTube',
  emoji: '▶️'
}];
export default function ClipThisButton({
  roomId,
  sessionId,
  creatorId,
  elapsedSeconds = 0
}) {
  var [savedClip, setSavedClip] = useState(null);
  var [tags, setTags] = useState([]);
  var [editTitle, setEditTitle] = useState('');
  var [editingTitle, setEditingTitle] = useState(false);
  var {
    data: currentUser
  } = useQuery({
    queryKey: ['currentUser'],
    queryFn: function () {
      return base44.auth.me();
    }
  });
  var startSec = Math.max(0, Math.round(elapsedSeconds) - CLIP_SECONDS);
  var endSec = Math.max(CLIP_SECONDS, Math.round(elapsedSeconds));
  var autoTitle = `Quick clip — ${new Date().toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit'
  })}`;
  function fmtSec(s) {
    var m = Math.floor(s / 60);
    var sec = s % 60;
    return `${m}:${String(sec).padStart(2, '0')}`;
  }
  var saveClip = useMutation({
    mutationFn: function () {
      return base44.entities.StreamClip.create({
        room_id: roomId,
        stream_session_id: sessionId || roomId,
        creator_id: creatorId,
        clipped_by_id: currentUser && currentUser.id,
        clipped_by_username: currentUser && currentUser.full_name || currentUser && currentUser.email,
        title: autoTitle,
        start_timestamp_seconds: startSec,
        end_timestamp_seconds: endSec,
        duration_seconds: CLIP_SECONDS,
        is_vault: true,
        social_tags: []
      });
    },
    onSuccess: function (clip) {
      setSavedClip(clip);
      setEditTitle(clip.title || autoTitle);
      setTags([]);
      if (navigator.vibrate) navigator.vibrate([40, 30, 60]);
      toast.success('Last 30s saved to your Vault');
    },
    onError: function () {
      return toast.error('Could not save clip');
    }
  });
  var renameClip = useMutation({
    mutationFn: function (title) {
      return base44.entities.StreamClip.update(savedClip.id, {
        title
      });
    },
    onSuccess: function (_r, title) {
      setSavedClip(function (c) {
        return {
          ...c,
          title
        };
      });
      setEditingTitle(false);
    },
    onError: function () {
      return toast.error('Could not rename clip');
    }
  });
  var tagMutation = useMutation({
    mutationFn: function (next) {
      return base44.entities.StreamClip.update(savedClip.id, {
        social_tags: next
      });
    },
    onSuccess: function (_r, next) {
      return setTags(next);
    },
    onError: function () {
      return toast.error('Could not tag clip');
    }
  });
  var toggleTag = function (id) {
    if (!savedClip) return;
    var next = tags.includes(id) ? tags.filter(function (t) {
      return t !== id;
    }) : [...tags, id];
    tagMutation.mutate(next);
  };
  var close = function () {
    setSavedClip(null);
    setTags([]);
  };
  return <div className="relative">
      <motion.button whileTap={{
      scale: 0.93
    }} onClick={function () {
      return saveClip.mutate();
    }} disabled={saveClip.isPending} title="Save the last 30 seconds" aria-label="Clip This — save the last 30 seconds" className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase transition-all disabled:opacity-50" style={{
      ...T,
      background: `linear-gradient(90deg, rgba(255,32,64,0.25), rgba(255,184,0,0.22))`,
      border: `1px solid ${G}55`,
      color: G
    }}>
        <Zap className="w-3 h-3" />
        {saveClip.isPending ? 'Saving…' : 'Clip This'}
      </motion.button>

      <AnimatePresence>
        {savedClip && <motion.div initial={{
        opacity: 0,
        y: 6,
        scale: 0.96
      }} animate={{
        opacity: 1,
        y: 0,
        scale: 1
      }} exit={{
        opacity: 0,
        y: 6,
        scale: 0.96
      }} className="absolute bottom-full mb-2 right-0 z-50 rounded-2xl p-3" style={{
        background: '#03030A',
        border: `1px solid ${G}30`,
        width: 230,
        boxShadow: '0 8px 32px rgba(0,0,0,0.6)'
      }}>

            <div className="flex items-center justify-between mb-2">
              <span className="flex items-center gap-1.5 text-[11px] font-black uppercase" style={{
            ...T,
            color: '#00FF88'
          }}>
                <Check className="w-3 h-3" /> Saved to Vault
              </span>
              <button onClick={close} aria-label="Close" className="p-1 rounded-lg hover:bg-white/10">
                <X className="w-3 h-3" style={{
              color: 'rgba(255,255,255,0.35)'
            }} />
              </button>
            </div>

            {/* Time range */}
            <p className="text-[10px] mb-2" style={{
          ...T,
          color: 'rgba(255,255,255,0.3)'
        }}>
              {fmtSec(startSec)} – {fmtSec(endSec)} · {CLIP_SECONDS}s
            </p>

            {/* Editable title */}
            {editingTitle ? <div className="flex gap-1 mb-2">
                <input autoFocus value={editTitle} onChange={function (e) {
            return setEditTitle(e.target.value);
          }} onKeyDown={function (e) {
            if (e.key === 'Enter') renameClip.mutate(editTitle);
            if (e.key === 'Escape') setEditingTitle(false);
          }} className="flex-1 text-[11px] bg-white/5 border border-white/15 rounded px-2 py-1 text-white outline-none" style={T} />
                <button onClick={function () {
            return renameClip.mutate(editTitle);
          }} className="text-[10px] font-black px-2 rounded" style={{
            background: G + '22',
            color: G,
            border: `1px solid ${G}44`,
            ...T
          }}>
                  Save
                </button>
              </div> : <button onClick={function () {
          return setEditingTitle(true);
        }} className="flex items-center gap-1 text-[10px] mb-2 hover:opacity-80" style={{
          color: 'rgba(255,255,255,0.4)',
          ...T
        }}>
                <span className="truncate max-w-[160px]">{savedClip.title}</span>
                <span style={{
            opacity: 0.4
          }}>✏️</span>
              </button>}

            <p className="text-[10px] uppercase font-black tracking-widest mb-1.5" style={{
          ...T,
          color: 'rgba(255,255,255,0.3)'
        }}>
              Tag for social <span style={{
            color: 'rgba(255,255,255,0.15)'
          }}>(optional)</span>
            </p>

            <div className="grid grid-cols-2 gap-1.5">
              {SOCIALS.map(function (s) {
            var active = tags.includes(s.id);
            return <button key={s.id} onClick={function () {
              return toggleTag(s.id);
            }} className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-[10px] font-bold transition-all active:scale-95" style={{
              ...T,
              background: active ? `${G}1f` : 'rgba(255,255,255,0.05)',
              border: `1px solid ${active ? G + '60' : 'rgba(255,255,255,0.1)'}`,
              color: active ? G : 'rgba(255,255,255,0.5)'
            }}>
                    <span>{s.emoji}</span>{s.label}
                  </button>;
          })}
            </div>
          </motion.div>}
      </AnimatePresence>
    </div>;
}