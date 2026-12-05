import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Heart, Gift } from 'lucide-react';
import { toast } from 'sonner';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';

function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var G = '#D4AF37';
var PANEL = '#0D1022';
var BORDER = 'rgba(212,175,55,0.18)';

var TIP_AMOUNTS = [
  { label: '$1', cents: 100 },
  { label: '$2', cents: 200 },
  { label: '$5', cents: 500 },
  { label: '$10', cents: 1000 },
];

export default function PKBattleVotePanel({ battle, user }) {
  var [selectedSide, setSelectedSide] = useState(null);
  var [selectedCents, setSelectedCents] = useState(null);
  var [loading, setLoading] = useState(false);

  var handleVote = function() {
    if (!selectedSide || !selectedCents) return;
    if (!user) { toast.error('Sign in to vote'); return; }
    var t = getToken();
    if (!t) { toast.error('Sign in to vote'); return; }
    setLoading(true);
    fetch(API_BASE + '/battles/' + battle.id + '/vote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t },
      body: JSON.stringify({ side: selectedSide, giftValueCents: selectedCents }),
    })
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (d.error) { toast.error(d.error); return; }
        toast.success('+$' + (selectedCents / 100).toFixed(2) + ' for ' + selectedSide + '!');
        setSelectedCents(null);
      })
      .catch(function() { toast.error('Vote failed'); })
      .finally(function() { setLoading(false); });
  };

  if (!battle) return null;

  var sides = [
    { id: 'defender', name: battle.defender_name || 'Defender', color: '#C0392B' },
    { id: 'challenger', name: battle.challenger_name || 'Challenger', color: '#D4AF37' },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-lg p-4 space-y-4"
      style={{ background: PANEL, border: '1px solid ' + BORDER }}
    >
      <h3 className="text-sm font-black" style={{ color: G, fontFamily: 'Barlow Condensed, sans-serif' }}>
        <Heart className="w-4 h-4 inline mr-2" style={{ color: '#C0392B' }} />
        Support Your Creator
      </h3>

      {/* Side selection */}
      <div className="grid grid-cols-2 gap-2">
        {sides.map(function(side) {
          return (
            <motion.button
              key={side.id}
              whileHover={{ scale: 1.02 }}
              onClick={function() { setSelectedSide(side.id); }}
              className="p-3 rounded-lg transition-all text-center"
              style={{
                background: selectedSide === side.id ? side.color + '20' : 'rgba(255,255,255,0.03)',
                border: selectedSide === side.id ? '1px solid ' + side.color : '1px solid ' + BORDER,
                color: selectedSide === side.id ? side.color : 'rgba(255,255,255,0.5)',
              }}>
              <p className="text-xs font-black">{side.name}</p>
            </motion.button>
          );
        })}
      </div>

      {/* Tip amounts */}
      <div>
        <p className="text-[10px] text-white/50 mb-2 font-bold">Select Amount</p>
        <div className="grid grid-cols-4 gap-1">
          {TIP_AMOUNTS.map(function(item) {
            return (
              <motion.button
                key={item.cents}
                whileHover={{ scale: 1.05 }}
                onClick={function() { setSelectedCents(item.cents); }}
                disabled={!selectedSide || loading}
                className="py-2 rounded text-xs font-black transition-all disabled:opacity-40"
                style={{
                  background: selectedCents === item.cents ? G : 'rgba(255,255,255,0.08)',
                  color: selectedCents === item.cents ? '#000' : '#fff',
                }}>
                {item.label}
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Action button */}
      <button
        onClick={handleVote}
        disabled={!selectedSide || !selectedCents || loading}
        style={{ width: '100%', height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, fontSize: 12, fontWeight: 900, borderRadius: 6, cursor: 'pointer', background: G, color: '#000', border: 'none', opacity: (!selectedSide || !selectedCents || loading) ? 0.5 : 1 }}>
        <Gift className="w-3.5 h-3.5" />
        {loading ? 'Processing...' : 'Send Support'}
      </button>

      <p className="text-[10px] text-white/40 text-center">
        Every contribution helps them win the battle!
      </p>
    </motion.div>
  );
}
