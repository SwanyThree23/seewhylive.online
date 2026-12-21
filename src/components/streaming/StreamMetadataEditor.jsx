import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import { Save, Tag, Edit2 } from 'lucide-react';
import { toast } from 'sonner';
import AppSelect from '@/components/ui/AppSelect';

var CATEGORIES = ['Gaming', 'Music', 'Education', 'Talk Show', 'Sports', 'Art & Creative', 'Technology', 'Lifestyle'];

export default function StreamMetadataEditor({ roomId, initialTitle, initialCategory, initialTags }) {
  var [isEditing, setIsEditing] = useState(false);
  var [title, setTitle] = useState(initialTitle || '');
  var [category, setCategory] = useState(initialCategory || '');
  var [tags, setTags] = useState('');
  var [tagList, setTagList] = useState(initialTags || []);
  var [saving, setSaving] = useState(false);

  var addTag = function(e) {
    if (e.key === 'Enter' && tags.trim()) {
      var newTag = tags.trim().toLowerCase().replace(/\s+/g, '-');
      if (!tagList.includes(newTag)) setTagList([...tagList, newTag]);
      setTags('');
    }
  };

  var removeTag = function(tag) {
    setTagList(tagList.filter(function(t) { return t !== tag; }));
  };

  var handleSave = async function() {
    if (!roomId) return;
    setSaving(true);
    try {
      await base44.entities.Room.update(roomId, {
        name: title,
        category,
        tags: tagList,
      });
      toast.success('Stream details updated!');
      setIsEditing(false);
    } catch {
      toast.error('Failed to update stream details');
    } finally {
      setSaving(false);
    }
  };

  if (!isEditing) {
    return (
      <div className="bg-[#0F1428]/50 border border-[#ffb800]/15 rounded-lg p-3">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-bold text-white">Stream Details</h3>
          <button
            onClick={function() { setIsEditing(true); }}
            className="flex items-center gap-1 text-[11px] text-white/50 hover:text-white/80"
          >
            <Edit2 className="w-3 h-3" />
            Edit
          </button>
        </div>
        <p className="text-[11px] text-white/80 font-semibold">{title || 'No title set'}</p>
        {category && <p className="text-[11px] text-[#ffb800]/70 mt-0.5">{category}</p>}
        {tagList.length > 0 && (
          <div className="flex gap-1 flex-wrap mt-2">
            {tagList.map(function(tag) {
              return (
                <span key={tag} className="text-[11px] bg-white/10 text-white/60 px-1.5 py-0.5 rounded">
                  #{tag}
                </span>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="bg-[#0F1428]/50 border border-[#ffb800]/15 rounded-lg p-3 space-y-3"
    >
      <div>
        <label className="text-[10px] text-white/60 uppercase block mb-1 font-semibold">Stream Title</label>
        <input
          value={title}
          onChange={function(e) { setTitle(e.target.value); }}
          placeholder="Give your stream a title..."
          className="w-full bg-white/5 border border-white/10 rounded px-3 py-1.5 text-[11px] text-white placeholder-white/40 outline-none"
        />
      </div>

      <div>
        <label className="text-[10px] text-white/60 uppercase block mb-1 font-semibold">Category</label>
        <AppSelect
          value={category}
          onChange={function(e) { setCategory(e.target.value); }}
          className="w-full bg-white/5 border border-white/10 rounded px-3 py-1.5 text-[11px] text-white/80"
        >
          <option value="">Select category...</option>
          {CATEGORIES.map(function(cat) {
            return <option key={cat} value={cat}>{cat}</option>;
          })}
        </AppSelect>
      </div>

      <div>
        <label className="text-[10px] text-white/60 uppercase block mb-1 font-semibold">Tags</label>
        <input
          value={tags}
          onChange={function(e) { setTags(e.target.value); }}
          onKeyDown={addTag}
          placeholder="Press Enter to add tag..."
          className="w-full bg-white/5 border border-white/10 rounded px-3 py-1.5 text-[11px] text-white placeholder-white/40 outline-none"
        />
        {tagList.length > 0 && (
          <div className="flex gap-1 flex-wrap mt-2">
            {tagList.map(function(tag) {
              return (
                <span
                  key={tag}
                  className="flex items-center gap-1 text-[11px] bg-white/10 text-white/60 px-1.5 py-0.5 rounded cursor-pointer hover:bg-red-500/20"
                  onClick={function() { removeTag(tag); }}
                >
                  <Tag className="w-2 h-2" />
                  {tag}
                </span>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex gap-2">
        <button
          onClick={function() { setIsEditing(false); }}
          className="flex-1 text-[11px] bg-white/5 hover:bg-white/10 rounded px-3 py-1.5 text-white/50"
        >
          Cancel
        </button>
        <button
          onClick={handleSave}
          disabled={saving}
          className="flex-1 flex items-center justify-center gap-1.5 text-[11px] rounded px-3 py-1.5 text-white font-semibold"
          style={{ background: saving ? 'rgba(255,184,0,0.3)' : '#FFB800', color: '#000' }}
        >
          <Save className="w-3 h-3" />
          {saving ? 'Saving...' : 'Save'}
        </button>
      </div>
    </motion.div>
  );
}
