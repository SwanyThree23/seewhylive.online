import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { X, Swords } from 'lucide-react';
import { toast } from 'sonner';
import AppSelect from '@/components/ui/AppSelect';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';

function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var G = '#D4AF37';
var PANEL = '#0D1022';
var BORDER = 'rgba(212,175,55,0.18)';

var inputStyle = {
  width: '100%', padding: '10px 14px', background: 'rgba(8,11,24,0.85)',
  border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#fff',
  fontSize: 13, outline: 'none', boxSizing: 'border-box',
  fontFamily: 'Barlow Condensed, sans-serif',
};

export default function PKInviteModal({ isOpen, onClose, creators, user }) {
  var [selectedDefenderId, setSelectedDefenderId] = useState('');
  var [duration, setDuration] = useState('5');
  var [loading, setLoading] = useState(false);

  var handleInvite = function() {
    if (!selectedDefenderId) { toast.error('Select a creator to challenge'); return; }
    if (!user) { toast.error('Sign in to start a battle'); return; }
    var t = getToken();
    if (!t) { toast.error('Sign in to start a battle'); return; }
    var selectedCreator = (creators || []).filter(function(c) { return c.id === selectedDefenderId; })[0] || null;
    var durationMinutes = Math.min(Math.max(parseInt(duration, 10) || 5, 1), 60);
    setLoading(true);
    fetch(API_BASE + '/battles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t },
      body: JSON.stringify({
        defenderId: selectedDefenderId,
        defenderName: (selectedCreator && (selectedCreator.displayName || selectedCreator.display_name)) || 'Unknown',
        challengerName: (user && (user.full_name || user.email || 'Challenger')) || 'Challenger',
        durationMinutes: durationMinutes,
      }),
    })
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (d.error) { toast.error(d.error); return; }
        toast.success('Battle invite sent!');
        setSelectedDefenderId('');
        onClose();
      })
      .catch(function() { toast.error('Failed to send invite'); })
      .finally(function() { setLoading(false); });
  };

  if (!isOpen) return null;

  var creatorsList = creators || [];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, background: 'rgba(0,0,0,0.8)' }}>
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        style={{ borderRadius: 12, padding: 24, maxWidth: 448, width: '100%', background: PANEL, border: '1px solid ' + BORDER }}>
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Swords className="w-5 h-5" style={{ color: '#C0392B' }} />
            <h2 className="text-lg font-black" style={{ color: G, fontFamily: 'Barlow Condensed, sans-serif' }}>
              Start PK Battle
            </h2>
          </div>
          <button onClick={onClose}
            style={{ width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 4, background: 'transparent', border: 'none', cursor: 'pointer' }}>
            <X className="w-4 h-4 text-white/50" />
          </button>
        </div>

        {/* Form */}
        <div className="space-y-4">
          {/* Creator selector */}
          <div>
            <label className="text-xs font-bold text-white/60 block mb-1" style={{ fontFamily: 'Barlow Condensed, sans-serif' }}>Challenge Creator</label>
            <AppSelect
              value={selectedDefenderId}
              onChange={function(e) { setSelectedDefenderId(e.target.value); }}
              style={Object.assign({}, inputStyle, { appearance: 'none' })}>
              <option value="">Select a creator…</option>
              {creatorsList.map(function(c) {
                return (
                  <option key={c.id} value={c.id}>{c.displayName || c.display_name || c.id}</option>
                );
              })}
            </AppSelect>
          </div>

          {/* Duration */}
          <div>
            <label className="text-xs font-bold text-white/60 block mb-1" style={{ fontFamily: 'Barlow Condensed, sans-serif' }}>Duration (minutes)</label>
            <AppSelect
              value={duration}
              onChange={function(e) { setDuration(e.target.value); }}
              style={Object.assign({}, inputStyle, { appearance: 'none' })}>
              <option value="3">3 min</option>
              <option value="5">5 min</option>
              <option value="10">10 min</option>
              <option value="15">15 min</option>
              <option value="30">30 min</option>
            </AppSelect>
          </div>

          {/* Action buttons */}
          <div className="flex gap-2 pt-2">
            <button onClick={onClose}
              style={{ flex: 1, padding: '10px 0', borderRadius: 8, background: 'transparent', color: 'rgba(255,255,255,0.4)', border: '1px solid rgba(255,255,255,0.1)', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif' }}>
              Cancel
            </button>
            <button onClick={handleInvite} disabled={loading || !selectedDefenderId}
              style={{ flex: 2, padding: '10px 0', borderRadius: 8, background: loading || !selectedDefenderId ? 'rgba(192,57,43,0.4)' : 'linear-gradient(90deg, #800020, #D4AF37)', color: '#000', border: 'none', fontSize: 13, fontWeight: 900, cursor: loading || !selectedDefenderId ? 'not-allowed' : 'pointer', fontFamily: 'Barlow Condensed, sans-serif' }}>
              {loading ? 'Sending…' : 'Send Challenge'}
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
