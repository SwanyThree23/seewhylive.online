import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Layers, Grid3X3, Monitor, Maximize, PictureInPicture2,
  Layout, Plus, Check, Star, Trash2, Edit3,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import AlertConfig from '../components/live/AlertConfig';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import ShopDashboard from '../components/merch/ShopDashboard';
import CreatorBridge from '../components/social/CreatorBridge';
import StreamGoals from '../components/live/StreamGoals';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import HostAlertCenter from '../components/live/HostAlertCenter';
import ViewerCount from '../components/live/ViewerCount';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import ContentRecommendations from '../components/social/ContentRecommendations';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import StreamEventBus from '../components/live/StreamEventBus';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var BG      = '#080B18';
var GOLD    = '#D4AF37';
var CRIMSON = '#800020';
var PINK    = '#C0392B';
var TEAL    = '#C9A84C';
var T       = { fontFamily: 'Barlow Condensed, sans-serif' };

var OCT = 'polygon(25% 0%, 75% 0%, 100% 25%, 100% 75%, 75% 100%, 25% 100%, 0% 75%, 0% 25%)';

// ─── Preset data ──────────────────────────────────────────────────────────────
var PRESETS = [
  { id: 'single',    name: 'Full Screen',    desc: 'One camera, full coverage',   icon: Maximize },
  { id: 'split',     name: 'Split Screen',   desc: 'Side-by-side dual cameras',   icon: Layout },
  { id: 'pip',       name: 'Picture-in-Pic', desc: 'Main + guest overlay',        icon: PictureInPicture2 },
  { id: 'grid4',     name: '2×2 Grid',       desc: 'Four equal panels',           icon: Grid3X3 },
  { id: 'grid6',     name: '2×3 Grid',       desc: 'Six panel broadcast',         icon: Grid3X3 },
  { id: 'newsdesk',  name: 'News Desk',      desc: 'Host + content side',         icon: Monitor },
  { id: 'gaming',    name: 'Gaming',         desc: 'Game + facecam',              icon: Monitor },
  { id: 'interview', name: 'Interview',      desc: 'Host + two guests',           icon: Layout },
];

// ─── Layout preview renderers ─────────────────────────────────────────────────
var MAIN  = CRIMSON;
var SEC   = 'rgba(212,175,55,0.4)';
var GHOST = 'rgba(255,255,255,0.08)';

function LayoutPreview({ id }) {
  var wrap = {
    position: 'relative',
    width: '100%',
    height: '120px',
    background: 'rgba(0,0,0,0.4)',
    borderRadius: '8px',
    overflow: 'hidden',
    marginBottom: '12px',
  };

  var r = function(style) { return (
    <div style={{
      position: 'absolute',
      borderRadius: '4px',
      ...style,
    }} />
  ); };

  var previews = {
    single: (
      <div style={wrap}>
        {r({ background: MAIN, width: '85%', height: '70%', top: '15%', left: '7.5%' })}
      </div>
    ),
    split: (
      <div style={wrap}>
        {r({ background: MAIN, width: '48%', height: '80%', top: '10%', left: '2%' })}
        {r({ background: MAIN, width: '48%', height: '80%', top: '10%', right: '2%' })}
      </div>
    ),
    pip: (
      <div style={wrap}>
        {r({ background: MAIN, width: '88%', height: '82%', top: '5%', left: '5%' })}
        {r({ background: SEC,  width: '26%', height: '28%', bottom: '8%', right: '7%', border: `2px solid ${GOLD}` })}
      </div>
    ),
    grid4: (
      <div style={wrap}>
        {r({ background: MAIN, width: '47%', height: '45%', top: '5%',  left: '2%'  })}
        {r({ background: MAIN, width: '47%', height: '45%', top: '5%',  right: '2%' })}
        {r({ background: MAIN, width: '47%', height: '45%', bottom: '5%', left: '2%'  })}
        {r({ background: MAIN, width: '47%', height: '45%', bottom: '5%', right: '2%' })}
      </div>
    ),
    grid6: (
      <div style={wrap}>
        {r({ background: MAIN, width: '31%', height: '45%', top: '5%',  left: '2%'    })}
        {r({ background: MAIN, width: '31%', height: '45%', top: '5%',  left: '34.5%' })}
        {r({ background: MAIN, width: '31%', height: '45%', top: '5%',  right: '2%'   })}
        {r({ background: MAIN, width: '31%', height: '45%', bottom: '5%', left: '2%'    })}
        {r({ background: MAIN, width: '31%', height: '45%', bottom: '5%', left: '34.5%' })}
        {r({ background: MAIN, width: '31%', height: '45%', bottom: '5%', right: '2%'   })}
      </div>
    ),
    newsdesk: (
      <div style={wrap}>
        {r({ background: MAIN, width: '62%', height: '80%', top: '10%', left: '3%'  })}
        {r({ background: SEC,  width: '29%', height: '80%', top: '10%', right: '3%' })}
      </div>
    ),
    gaming: (
      <div style={wrap}>
        {r({ background: MAIN, width: '75%', height: '75%', top: '5%', left: '3%' })}
        {r({ background: SEC,  width: '24%', height: '28%', bottom: '8%', right: '4%', border: `1.5px solid ${GOLD}` })}
      </div>
    ),
    interview: (
      <div style={wrap}>
        {r({ background: SEC,  width: '22%', height: '72%', top: '14%', left: '2%'  })}
        {r({ background: MAIN, width: '48%', height: '82%', top: '9%',  left: '26%' })}
        {r({ background: SEC,  width: '22%', height: '72%', top: '14%', right: '2%' })}
      </div>
    ),
  };

  return previews[id] || <div style={{ ...wrap, background: GHOST }} />;
}

// ─── Preset card ──────────────────────────────────────────────────────────────
function PresetCard({ preset, isActive, onApply }) {
  var Icon = preset.icon;
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ scale: 1.015 }}
      transition={{ duration: 0.2 }}
      style={{
        background: 'rgba(8,11,24,0.9)',
        border: `1px solid ${isActive ? `rgba(212,175,55,0.45)` : 'rgba(212,175,55,0.1)'}`,
        borderRadius: '16px',
        padding: '14px',
        cursor: 'default',
        transition: 'border-color 0.2s',
      }}
    >
      <LayoutPreview id={preset.id} />

      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px', marginBottom: '10px' }}>
        <div>
          <div style={{ ...T, fontWeight: 700, fontSize: '15px', color: '#fff', lineHeight: 1.1 }}>
            {preset.name}
          </div>
          <div style={{ ...T, fontSize: '11px', color: 'rgba(255,255,255,0.45)', marginTop: '2px' }}>
            {preset.desc}
          </div>
        </div>
        <div style={{
          width: '28px', height: '28px', borderRadius: '6px', flexShrink: 0,
          background: isActive ? `rgba(212,175,55,0.15)` : 'rgba(255,255,255,0.05)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Icon size={14} color={isActive ? GOLD : 'rgba(255,255,255,0.4)'} />
        </div>
      </div>

      <motion.button
        whileTap={{ scale: 0.96 }}
        onClick={function() { return onApply(preset); }}
        style={{
          ...T,
          width: '100%',
          padding: '7px 0',
          borderRadius: '8px',
          border: isActive ? `1px solid ${GOLD}` : 'none',
          background: isActive ? 'transparent' : CRIMSON,
          color: isActive ? GOLD : GOLD,
          fontWeight: 700,
          fontSize: '13px',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '5px',
          letterSpacing: '0.05em',
        }}
      >
        {isActive ? (
          <>
            <Check size={13} />
            Applied
          </>
        ) : 'Apply'}
      </motion.button>
    </motion.div>
  );
}

// ─── Custom template card ─────────────────────────────────────────────────────
function CustomCard({ tpl, isActive, onApply, onEdit, onDelete }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ scale: 1.015 }}
      transition={{ duration: 0.2 }}
      style={{
        background: 'rgba(8,11,24,0.9)',
        border: `1px solid ${isActive ? `rgba(212,175,55,0.45)` : 'rgba(212,175,55,0.1)'}`,
        borderRadius: '16px',
        padding: '14px',
      }}
    >
      <LayoutPreview id={tpl.layout_type || 'single'} />

      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px', marginBottom: '10px' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ ...T, fontWeight: 700, fontSize: '15px', color: '#fff', lineHeight: 1.1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {tpl.name || 'Untitled'}
          </div>
          {tpl.description && (
            <div style={{ ...T, fontSize: '11px', color: 'rgba(255,255,255,0.45)', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {tpl.description}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
          <button
            onClick={function() { return onEdit(tpl); }}
            style={{
              width: '26px', height: '26px', borderRadius: '6px',
              background: 'rgba(255,255,255,0.05)', border: 'none', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <Edit3 size={12} color='rgba(255,255,255,0.5)' />
          </button>
          <button
            onClick={function() { return onDelete(tpl); }}
            style={{
              width: '26px', height: '26px', borderRadius: '6px',
              background: 'rgba(255,50,50,0.08)', border: 'none', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <Trash2 size={12} color='rgba(255,80,80,0.7)' />
          </button>
        </div>
      </div>

      <motion.button
        whileTap={{ scale: 0.96 }}
        onClick={function() { return onApply(tpl); }}
        style={{
          ...T,
          width: '100%',
          padding: '7px 0',
          borderRadius: '8px',
          border: isActive ? `1px solid ${GOLD}` : 'none',
          background: isActive ? 'transparent' : CRIMSON,
          color: GOLD,
          fontWeight: 700,
          fontSize: '13px',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '5px',
          letterSpacing: '0.05em',
        }}
      >
        {isActive ? <><Check size={13} /> Applied</> : 'Apply'}
      </motion.button>
    </motion.div>
  );
}

// ─── Create form ──────────────────────────────────────────────────────────────
function CreateForm({ userId, onSuccess }) {
  var qc = useQueryClient();
  var [name, setName]         = useState('');
  var [description, setDesc]  = useState('');
  var [selectedBase, setBase] = useState('single');

  var { mutate: save, isPending } = useMutation({
    mutationFn: function() {
      return fetch(API_BASE + '/scene-templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ name: name, description: description, base_layout: selectedBase, elements: [] }),
      }).then(function(r) { return r.ok ? r.json() : {}; });
    },
    onSuccess: function(template) {
      toast.success('Template saved!');
      qc.invalidateQueries({ queryKey: ['scene-templates', userId] });
      setName('');
      setDesc('');
      setBase('single');
      if (userId) {
        fetch(API_BASE + '/notifications/broadcast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
          body: JSON.stringify({ message: 'Scene template saved: ' + name }),
        }).catch(function() {});
      }
      if (onSuccess) onSuccess();
    },
    onError: function(err) {
      toast.error((err && err.message) || 'Failed to save template');
    },
  });

  var inputStyle = {
    ...T,
    width: '100%',
    padding: '10px 12px',
    borderRadius: '8px',
    background: 'rgba(255,255,255,0.05)',
    border: '1px solid rgba(212,175,55,0.15)',
    color: '#fff',
    fontSize: '14px',
    outline: 'none',
    boxSizing: 'border-box',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div>
        <label style={{ ...T, fontSize: '11px', color: 'rgba(255,255,255,0.45)', letterSpacing: '0.08em', textTransform: 'uppercase', display: 'block', marginBottom: '5px' }}>
          Template Name
        </label>
        <input
          value={name}
          onChange={function(e) { return setName(e.target.value); }}
          placeholder="e.g. My Sports Layout"
          style={inputStyle}
        />
      </div>

      <div>
        <label style={{ ...T, fontSize: '11px', color: 'rgba(255,255,255,0.45)', letterSpacing: '0.08em', textTransform: 'uppercase', display: 'block', marginBottom: '5px' }}>
          Description
        </label>
        <input
          value={description}
          onChange={function(e) { return setDesc(e.target.value); }}
          placeholder="Short description (optional)"
          style={inputStyle}
        />
      </div>

      <div>
        <label style={{ ...T, fontSize: '11px', color: 'rgba(255,255,255,0.45)', letterSpacing: '0.08em', textTransform: 'uppercase', display: 'block', marginBottom: '8px' }}>
          Base Layout
        </label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {PRESETS.map(function(p) { return (
            <button
              key={p.id}
              onClick={function() { return setBase(p.id); }}
              style={{
                ...T,
                padding: '5px 12px',
                borderRadius: '100px',
                border: `1px solid ${selectedBase === p.id ? GOLD : 'rgba(212,175,55,0.2)'}`,
                background: selectedBase === p.id ? `rgba(212,175,55,0.15)` : 'transparent',
                color: selectedBase === p.id ? GOLD : 'rgba(255,255,255,0.5)',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'all 0.15s',
              }}
            >
              {p.name}
            </button>
          ); })}
        </div>
      </div>

      <motion.button
        whileTap={{ scale: 0.97 }}
        onClick={function() { return name.trim() && save(); }}
        disabled={!name.trim() || isPending}
        style={{
          ...T,
          marginTop: '4px',
          padding: '11px 0',
          borderRadius: '10px',
          border: 'none',
          background: !name.trim() || isPending ? 'rgba(128,0,32,0.35)' : CRIMSON,
          color: GOLD,
          fontWeight: 700,
          fontSize: '15px',
          letterSpacing: '0.06em',
          cursor: !name.trim() || isPending ? 'not-allowed' : 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '7px',
        }}
      >
        {isPending ? (
          <>
            <span style={{ display: 'inline-block', width: '14px', height: '14px', border: `2px solid ${GOLD}`, borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.7s linear infinite' }} />
            Saving…
          </>
        ) : (
          <><Star size={14} /> Save Template</>
        )}
      </motion.button>

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

// ─── Edit modal ───────────────────────────────────────────────────────────────
function EditModal({ tpl, onClose, onSave, isSaving }) {
  var [name, setName]   = useState(tpl.name || '');
  var [desc, setDesc]   = useState(tpl.description || '');
  var inputStyle = {
    ...T,
    width: '100%',
    padding: '10px 12px',
    borderRadius: '8px',
    background: 'rgba(255,255,255,0.05)',
    border: '1px solid rgba(212,175,55,0.2)',
    color: '#fff',
    fontSize: '14px',
    outline: 'none',
    boxSizing: 'border-box',
  };
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      style={{
        position: 'fixed', inset: 0, zIndex: 200,
        background: 'rgba(0,0,0,0.75)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '20px',
      }}
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.92, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.92, opacity: 0 }}
        style={{
          background: '#0D1022',
          border: '1px solid rgba(212,175,55,0.25)',
          borderRadius: '16px',
          padding: '24px',
          width: '100%',
          maxWidth: '380px',
        }}
        onClick={function(e) { return e.stopPropagation(); }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px' }}>
          <span style={{ ...T, fontSize: '18px', fontWeight: 800, color: GOLD }}>Edit Template</span>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.4)', fontSize: '18px' }}>×</button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label style={{ ...T, fontSize: '11px', color: 'rgba(255,255,255,0.45)', letterSpacing: '0.08em', textTransform: 'uppercase', display: 'block', marginBottom: '5px' }}>
              Name
            </label>
            <input value={name} onChange={function(e) { return setName(e.target.value); }} style={inputStyle} maxLength={80} />
          </div>
          <div>
            <label style={{ ...T, fontSize: '11px', color: 'rgba(255,255,255,0.45)', letterSpacing: '0.08em', textTransform: 'uppercase', display: 'block', marginBottom: '5px' }}>
              Description
            </label>
            <input value={desc} onChange={function(e) { return setDesc(e.target.value); }} placeholder="Short description (optional)" style={inputStyle} maxLength={160} />
          </div>
          <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
            <motion.button
              whileTap={{ scale: 0.97 }}
              onClick={function() { return onSave({ name: name.trim(), description: desc.trim() }); }}
              disabled={!name.trim() || isSaving}
              style={{
                ...T, flex: 1, padding: '10px 0', borderRadius: '10px', border: 'none',
                background: !name.trim() || isSaving ? 'rgba(128,0,32,0.35)' : CRIMSON,
                color: GOLD, fontWeight: 700, fontSize: '14px', letterSpacing: '0.05em',
                cursor: !name.trim() || isSaving ? 'not-allowed' : 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
              }}
            >
              {isSaving ? '…Saving' : <><Check size={13} /> Save Changes</>}
            </motion.button>
            <button
              onClick={onClose}
              style={{ ...T, padding: '10px 16px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.1)', background: 'transparent', color: 'rgba(255,255,255,0.4)', fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}
            >
              Cancel
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────
export default function SceneTemplates() {
  var qc = useQueryClient();
  var [activeTemplate, setActiveTemplate] = useState('single');
  var [showCreate, setShowCreate]         = useState(false);
  var [editingTpl, setEditingTpl]         = useState(null);

  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); }});
  var { data: activeRoom } = useQuery({
    queryKey: ['scenetemplates-active-room', (user && user.id)],
    queryFn: function() { return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
    enabled: !!(user && user.id),
    refetchInterval: 30000,
  });
  var activeRoomId = (activeRoom && activeRoom.id) || null;
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, activeRoomId);

  var { data: customTemplates = [], isLoading: loadingCustom } = useQuery({
    queryKey: ['scene-templates', (user && user.id)],
    queryFn:  function() {
      return fetch(API_BASE + '/scene-templates', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; });
    },
    enabled:  !!(user && user.id),
  });

  var { mutate: deleteTemplate } = useMutation({
    mutationFn: function(tpl) {
      return fetch(API_BASE + '/scene-templates/' + encodeURIComponent(tpl.id), {
        method: 'DELETE',
        headers: { 'Authorization': 'Bearer ' + getToken() },
      }).then(function(r) { return r.ok ? r.json() : {}; });
    },
    onSuccess: function() {
      toast.success('Template deleted');
      qc.invalidateQueries({ queryKey: ['scene-templates', (user && user.id)] });
    },
    onError: function() { return toast.error('Failed to delete template'); },
  });

  var { mutate: updateTemplate, isPending: isUpdating } = useMutation({
    mutationFn: function(args) {
      var id = args.id;
      var fields = Object.assign({}, args);
      delete fields.id;
      return fetch(API_BASE + '/scene-templates/' + encodeURIComponent(id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify(fields),
      }).then(function(r) { return r.ok ? r.json() : {}; });
    },
    onSuccess: function() {
      toast.success('Template updated');
      qc.invalidateQueries(['scene-templates', (user && user.id)]);
      setEditingTpl(null);
    },
    onError: function() { return toast.error('Failed to update template'); },
  });

  function handleApply(item) {
    var key = item.id || item.layout_type || 'single';
    setActiveTemplate(key);
    toast.success(`${item.name} applied!`);
  }

  function handleEdit(tpl) {
    setEditingTpl(tpl);
  }

  function handleDelete(tpl) {
    deleteTemplate(tpl);
  }

  return (
    <div style={{ minHeight: '100vh', background: BG, ...T }}>
      <AnimatePresence>
        {editingTpl && (
          <EditModal
            tpl={editingTpl}
            isSaving={isUpdating}
            onClose={function() { return setEditingTpl(null); }}
            onSave={function(fields) { return updateTemplate({ id: editingTpl.id, ...fields }); }}
          />
        )}
      </AnimatePresence>
      {/* ── Sticky header ─────────────────────────────────────────────────── */}
      <div style={{
        position: 'sticky',
        top: 0,
        zIndex: 50,
        background: 'rgba(8,11,24,0.85)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        borderBottom: '1px solid rgba(212,175,55,0.1)',
        padding: '14px 20px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{
            width: '34px', height: '34px', background: `rgba(128,0,32,0.25)`,
            clipPath: OCT, display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Layers size={16} color={GOLD} />
          </div>
          <span style={{ ...T, fontSize: '22px', fontWeight: 800, color: GOLD, letterSpacing: '0.04em' }}>
            Scene Templates
          </span>
        </div>

        <motion.button
          whileTap={{ scale: 0.95 }}
          onClick={function() { return setShowCreate(function(v) { return !v; }); }}
          style={{
            ...T,
            display: 'flex', alignItems: 'center', gap: '6px',
            padding: '8px 16px',
            borderRadius: '10px',
            background: CRIMSON,
            border: 'none',
            color: GOLD,
            fontWeight: 700,
            fontSize: '14px',
            cursor: 'pointer',
            letterSpacing: '0.05em',
          }}
        >
          <Plus size={15} />
          New Template
        </motion.button>
      </div>

      {/* ── Body ─────────────────────────────────────────────────────────── */}
      <div style={{ padding: '24px 20px', maxWidth: '900px', margin: '0 auto' }}>

        {/* ── Presets section ─────────────────────────────────────────────── */}
        <div style={{ marginBottom: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
            <span style={{
              ...T, fontSize: '11px', fontWeight: 800, letterSpacing: '0.12em',
              textTransform: 'uppercase', color: GOLD,
            }}>
              Presets
            </span>
            <div style={{ flex: 1, height: '1px', background: 'rgba(212,175,55,0.12)' }} />
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, 1fr)',
            gap: '12px',
          }}>
            {PRESETS.map(function(preset) { return (
              <PresetCard
                key={preset.id}
                preset={preset}
                isActive={activeTemplate === preset.id}
                onApply={handleApply}
              />
            ); })}
          </div>
        </div>

        {/* ── My Templates section ─────────────────────────────────────────── */}
        <div style={{ marginBottom: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
            <span style={{
              ...T, fontSize: '11px', fontWeight: 800, letterSpacing: '0.12em',
              textTransform: 'uppercase', color: GOLD,
            }}>
              My Templates
            </span>
            {customTemplates.length > 0 && (
              <span style={{
                ...T, fontSize: '10px', fontWeight: 700,
                background: `rgba(212,175,55,0.15)`,
                color: GOLD,
                border: `1px solid rgba(212,175,55,0.3)`,
                borderRadius: '100px',
                padding: '1px 7px',
              }}>
                {customTemplates.length}
              </span>
            )}
            <div style={{ flex: 1, height: '1px', background: 'rgba(212,175,55,0.12)' }} />
          </div>

          {loadingCustom ? (
            <div style={{ textAlign: 'center', padding: '32px 0', color: 'rgba(255,255,255,0.3)', ...T, fontSize: '14px' }}>
              Loading…
            </div>
          ) : customTemplates.length === 0 ? (
            <div style={{
              background: 'rgba(8,11,24,0.7)',
              border: '1px dashed rgba(212,175,55,0.15)',
              borderRadius: '14px',
              padding: '32px',
              textAlign: 'center',
            }}>
              <Layers size={28} color='rgba(212,175,55,0.25)' style={{ margin: '0 auto 10px' }} />
              <p style={{ ...T, color: 'rgba(255,255,255,0.35)', fontSize: '14px', margin: 0 }}>
                No custom templates yet. Create one below.
              </p>
            </div>
          ) : (
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, 1fr)',
              gap: '12px',
            }}>
              {customTemplates.map(function(tpl) { return (
                <CustomCard
                  key={tpl.id}
                  tpl={tpl}
                  isActive={activeTemplate === tpl.id}
                  onApply={handleApply}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                />
              ); })}
            </div>
          )}
        </div>

        {/* ── Create Template (collapsible) ─────────────────────────────────── */}
        <div>
          <button
            onClick={function() { return setShowCreate(function(v) { return !v; }); }}
            style={{
              ...T,
              width: '100%',
              padding: '13px 18px',
              borderRadius: '12px',
              background: showCreate ? 'rgba(128,0,32,0.2)' : 'rgba(255,255,255,0.03)',
              border: `1px solid ${showCreate ? `rgba(128,0,32,0.5)` : 'rgba(212,175,55,0.1)'}`,
              color: showCreate ? '#fff' : 'rgba(255,255,255,0.55)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              cursor: 'pointer',
              fontSize: '15px',
              fontWeight: 700,
              letterSpacing: '0.04em',
              transition: 'all 0.2s',
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Plus size={15} color={showCreate ? GOLD : 'rgba(255,255,255,0.4)'} />
              Create Custom Template
            </span>
            <motion.span
              animate={{ rotate: showCreate ? 45 : 0 }}
              transition={{ duration: 0.2 }}
              style={{ display: 'flex' }}
            >
              <Plus size={14} color='rgba(255,255,255,0.3)' />
            </motion.span>
          </button>

          <AnimatePresence>
            {showCreate && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.25, ease: 'easeInOut' }}
                style={{ overflow: 'hidden' }}
              >
                <div style={{
                  background: 'rgba(8,11,24,0.9)',
                  border: '1px solid rgba(212,175,55,0.12)',
                  borderTop: 'none',
                  borderRadius: '0 0 14px 14px',
                  padding: '20px 18px 22px',
                }}>
                  <CreateForm
                    userId={(user && user.id)}
                    onSuccess={function() { return setShowCreate(false); }}
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
      <div style={{ maxWidth: 640, margin: '16px auto 0', padding: '0 16px' }}>
        <div style={{ borderRadius: 14, padding: '14px', background: 'rgba(8,11,24,0.95)', border: '1px solid rgba(123,45,139,0.22)', marginBottom: 16 }}>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'rgba(176,102,204,0.7)', marginBottom: 10 }}>🎬 Studio Scene Presets</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            {[
              { emoji: '🎬', label: 'Drama Scene', sub: 'Micro Drama layouts', color: '#7B2D8B', href: 'EpisodeCreatorStudio' },
              { emoji: '🎵', label: 'Music Stage', sub: 'AI Music sessions', color: '#D4AF37', href: 'AIMusic' },
              { emoji: '🎙', label: 'Podcast Set', sub: 'Podcast recording', color: '#00A8E8', href: 'PodcastStudio' },
            ].map(function(item) {
              return (
                <Link key={item.href} to={createPageUrl(item.href)} style={{ textDecoration: 'none' }}>
                  <div style={{ borderRadius: 10, padding: '10px 8px', textAlign: 'center', background: item.color + '0D', border: '1px solid ' + item.color + '28', cursor: 'pointer' }}>
                    <div style={{ fontSize: 20, marginBottom: 4 }}>{item.emoji}</div>
                    <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, fontWeight: 900, color: item.color }}>{item.label}</p>
                    <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 9, color: 'rgba(255,255,255,0.35)', marginTop: 2 }}>{item.sub}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </div>
      <SwanAIRecommendations roomId={activeRoomId} currentLayout="overlay" viewerCount={(activeRoom && activeRoom.viewer_count) || 0} />
      <MilestoneAlerts userId={(user && user.id)} roomId={activeRoomId} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(user && user.id) && <ShopDashboard creatorId={user.id} />}
      <SwanyBotWidget />
      <CollaborationMatcher />
      <ContentRecommendations />
      <CreatorBridge user={user || null} />
      {activeRoomId && <StreamEventBus roomId={activeRoomId} isHost={true} sessionId={activeRoomId} onTipReceived={goalMetrics.onTipReceived} />}
      <StreamGoals isHost={true} currentTips={goalMetrics.tipTotal} currentSubs={goalMetrics.subCount} currentViewers={(activeRoom && activeRoom.viewer_count) || 0} />
      <StreamerMonetizationCenter />
      <NotificationBell />
      <RewardShop creatorId={(user && user.id) || null} roomId={activeRoomId} currentUser={user || null} />
      <HostAlertCenter />
      <ViewerCount count={(activeRoom && activeRoom.viewer_count) || 0} peakViewers={(activeRoom && activeRoom.peak_viewers) || 0} />
      {/* Creator Studios */}
      <div style={{ margin: '0 0 16px', padding: 16, borderRadius: 16, border: '1px solid rgba(123,45,139,0.22)', background: 'rgba(13,6,24,0.5)' }}>
        <p style={{ fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(176,102,204,0.7)', marginBottom: 12 }}>Creator Studios</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 10 }}>
          {[
            { emoji: '🎬', label: 'Micro Drama', sub: 'Episode creator', href: 'EpisodeCreatorStudio', color: '#7B2D8B' },
            { emoji: '🎵', label: 'AI Music', sub: 'Beat & vocal studio', href: 'AIMusic', color: '#00A8E8' },
            { emoji: '🎙️', label: 'Podcast Studio', sub: 'AI-assisted pods', href: 'PodcastStudio', color: '#B066CC' },
          ].map(function(s) {
            return (
              <Link key={s.href} to={createPageUrl(s.href)} style={{ textDecoration: 'none' }}>
                <div style={{ borderRadius: 12, padding: '10px 12px', border: '1px solid rgba(123,45,139,0.18)', background: 'rgba(255,255,255,0.03)', cursor: 'pointer' }}>
                  <div style={{ fontSize: 20, marginBottom: 4 }}>{s.emoji}</div>
                  <div style={{ fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', color: s.color, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{s.label}</div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif', marginTop: 2 }}>{s.sub}</div>
                </div>
              </Link>
            );
          })}
        </div>
        <Link to={createPageUrl('EpisodeCreatorStudio')} style={{ textDecoration: 'none' }}>
          <div style={{ borderRadius: 12, padding: '8px 12px', textAlign: 'center', fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', textTransform: 'uppercase', letterSpacing: '0.08em', background: 'rgba(123,45,139,0.1)', border: '1px solid rgba(123,45,139,0.3)', color: '#B066CC', cursor: 'pointer' }}>
            🎬 Launch Episode Creator Studio →
          </div>
        </Link>
      </div>
      <BackgroundCustomizer />
    </div>
  );
}
