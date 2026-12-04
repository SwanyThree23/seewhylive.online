import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Check, Tag, Globe, X, Plus } from 'lucide-react';
import { MobileSelect } from '@/components/ui/MobileSelect';
import { toast } from 'sonner';
var CATEGORIES = ['gaming', 'music', 'education', 'talk', 'fitness', 'cooking', 'art', 'tech', 'irl', 'other'];
var LANGUAGES = ['English', 'Spanish', 'French', 'German', 'Portuguese', 'Japanese', 'Korean', 'Chinese', 'Arabic', 'Hindi', 'Russian', 'Italian', 'Dutch', 'Polish', 'Turkish', 'Vietnamese', 'Thai', 'Indonesian', 'Swedish', 'Norwegian'];
var RATINGS = [{
  id: 'all',
  label: '👶 All Ages'
}, {
  id: 'teen',
  label: '🧑 Teen (13+)'
}, {
  id: 'mature',
  label: '🔞 Mature (17+)'
}];
export default function StreamMetadata({
  room,
  isHost
}) {
  var qc = useQueryClient();
  var [title, setTitle] = useState(room && room.title || '');
  var [category, setCategory] = useState(room && room.type || 'gaming');
  var [language, setLanguage] = useState(function () {
    try {
      return localStorage.getItem('stream_language') || 'English';
    } catch {
      return 'English';
    }
  });
  var [rating, setRating] = useState(function () {
    try {
      return localStorage.getItem('stream_rating') || 'all';
    } catch {
      return 'all';
    }
  });
  var [tags, setTags] = useState(room && room.tags || []);
  var [tagInput, setTagInput] = useState('');
  var [saved, setSaved] = useState(false);
  useEffect(function () {
    setTitle(room && room.title || '');
    setTags(room && room.tags || []);
  }, [room && room.id]);
  var updateMutation = useMutation({
    mutationFn: function (data) {
      return base44.entities.Room.update(room.id, data);
    },
    onSuccess: function () {
      qc.invalidateQueries({
        queryKey: ['room', room.id]
      });
      setSaved(true);
      setTimeout(function () {
        return setSaved(false);
      }, 2000);
    },
    onError: function () {
      return toast.error('Action failed.');
    }
  });
  var handleSave = function () {
    updateMutation.mutate({
      title,
      tags
    });
    toast.success('Stream info updated');
  };
  var addTag = function () {
    var t = tagInput.trim().toLowerCase().replace(/\s+/g, '-');
    if (t && !tags.includes(t) && tags.length < 10) {
      setTags(function (prev) {
        return [...prev, t];
      });
      setTagInput('');
    }
  };
  if (!isHost) return null;
  return <div className="p-4 space-y-4 h-full overflow-y-auto">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Globe className="w-5 h-5 text-[#FFB800]" />
          <h3 className="font-semibold text-white">Stream Info</h3>
        </div>
        <motion.button onClick={handleSave} disabled={updateMutation.isPending} animate={{
        scale: saved ? [1, 1.2, 1] : 1
      }} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${saved ? 'text-white' : 'bg-[#FFB800] text-black hover:bg-[#f5e6a3]'}`} style={saved ? {
        background: '#00FF88'
      } : undefined}>
          <Check className="w-3.5 h-3.5" />
          {saved ? 'Saved!' : 'Save'}
        </motion.button>
      </div>

      {/* Title */}
      <div className="space-y-1.5">
        <div className="flex justify-between">
          <label className="text-xs text-white/50">Stream Title</label>
          <span className="text-[10px] text-white/30">{title.length}/100</span>
        </div>
        <input value={title} onChange={function (e) {
        return setTitle(e.target.value.slice(0, 100));
      }} placeholder="Stream title..." style={{
        width: '100%',
        padding: '10px 14px',
        background: 'rgba(3,3,10,0.85)',
        border: '1px solid rgba(255,255,255,0.2)',
        borderRadius: 8,
        color: '#fff',
        fontSize: 13,
        outline: 'none',
        boxSizing: 'border-box',
        fontFamily: 'Barlow Condensed, sans-serif'
      }} />
      </div>

      {/* Category */}
      <div className="space-y-1.5">
        <label className="text-xs text-white/50">Category</label>
        <div className="grid grid-cols-3 gap-1">
          {CATEGORIES.map(function (c) {
          return <button key={c} onClick={function () {
            return setCategory(c);
          }} className={`text-xs py-1.5 px-2 rounded-lg border capitalize transition-all ${category === c ? 'border-[#FFB800] bg-[#FFB800]/10 text-white' : 'border-white/10 text-white/40 hover:border-white/20'}`}>
              {c}
            </button>;
        })}
        </div>
      </div>

      {/* Tags */}
      <div className="space-y-1.5">
        <label className="text-xs text-white/50 flex items-center gap-1"><Tag className="w-3 h-3" /> Tags ({tags.length}/10)</label>
        <div className="flex gap-1.5">
          <input value={tagInput} onChange={function (e) {
          return setTagInput(e.target.value);
        }} onKeyDown={function (e) {
          return e.key === 'Enter' && addTag();
        }} placeholder="Add a tag..." style={{
          flex: 1,
          padding: '10px 14px',
          background: 'rgba(3,3,10,0.85)',
          border: '1px solid rgba(255,255,255,0.2)',
          borderRadius: 8,
          color: '#fff',
          fontSize: 13,
          outline: 'none',
          boxSizing: 'border-box',
          fontFamily: 'Barlow Condensed, sans-serif'
        }} />
          <button onClick={addTag} className="w-8 h-8 rounded-lg bg-[#FFB800]/10 border border-[#FFB800]/30 flex items-center justify-center text-[#FFB800] hover:bg-[#FFB800]/20">
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
        {tags.length > 0 && <div className="flex flex-wrap gap-1.5 mt-1">
            {tags.map(function (t) {
          return <span key={t} style={{
            fontSize: 10,
            fontWeight: 900,
            padding: '2px 8px',
            borderRadius: 99,
            background: 'rgba(255,255,255,0.05)',
            color: 'rgba(255,255,255,0.6)',
            border: '1px solid rgba(255,255,255,0.1)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4
          }}>
                #{t}
                <button onClick={function () {
              return setTags(function (prev) {
                return prev.filter(function (x) {
                  return x !== t;
                });
              });
            }} style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'inherit',
              padding: 0,
              display: 'flex'
            }}>
                  <X className="w-2.5 h-2.5" />
                </button>
              </span>;
        })}
          </div>}
      </div>

      {/* Content Rating */}
      <div className="space-y-1.5">
        <label className="text-xs text-white/50">Content Rating</label>
        <div className="flex gap-1.5">
          {RATINGS.map(function (r) {
          return <button key={r.id} onClick={function () {
            setRating(r.id);
            try {
              localStorage.setItem('stream_rating', r.id);
            } catch {}
          }} className={`flex-1 text-[10px] py-1.5 rounded-lg border transition-all ${rating === r.id ? 'border-[#FFB800] bg-[#FFB800]/10 text-white' : 'border-white/10 text-white/40'}`}>
              {r.label}
            </button>;
        })}
        </div>
      </div>

      {/* Language */}
      <div className="space-y-1.5">
        <label className="text-xs text-white/50">Stream Language</label>
        <MobileSelect value={language} onChange={function (v) {
        setLanguage(v);
        try {
          localStorage.setItem('stream_language', v);
        } catch {}
      }} options={LANGUAGES.map(function (l) {
        return {
          value: l,
          label: l
        };
      })} placeholder="Select language" />
      </div>
    </div>;
}