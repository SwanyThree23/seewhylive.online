import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Flame, Trophy } from 'lucide-react';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';

function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var TIP_AMOUNTS_CENTS = [100, 200, 500];

var G = '#D4AF37';
var PANEL = '#0D1022';
var BORDER = 'rgba(212,175,55,0.18)';
var OCT = 'polygon(25% 0%, 75% 0%, 100% 25%, 100% 75%, 75% 100%, 25% 100%, 0% 75%, 0% 25%)';

export default function PKBattleProgress({ battle, user }) {
  var qc = useQueryClient();
  var [tipTarget, setTipTarget] = useState(null);

  var tipMutation = useMutation({
    mutationFn: function(params) {
      var side = params.side;
      var amountCents = params.amountCents;
      var t = getToken();
      return fetch(API_BASE + '/battles/' + battle.id + '/vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t },
        body: JSON.stringify({ side: side, giftValueCents: amountCents }),
      }).then(function(r) { return r.json(); }).then(function(d) {
        if (d.error) throw new Error(d.error);
        return d;
      });
    },
    onSuccess: function(_, params) {
      toast.success('Tipped $' + (params.amountCents / 100).toFixed(2) + ' to ' + params.side + '!');
      qc.invalidateQueries({ queryKey: ['activePKBattles'] });
      setTipTarget(null);
    },
    onError: function(err) { toast.error('Tip failed: ' + err.message); },
  });

  if (!battle) return null;

  var defTotal = battle.defender_points || 0;
  var chalTotal = battle.challenger_points || 0;
  var totalScore = defTotal + chalTotal || 1;
  var defPercent = (defTotal / totalScore) * 100;
  var chalPercent = (chalTotal / totalScore) * 100;

  var isEnded = battle.status === 'ended';
  var isActive = battle.status === 'active';

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-xl overflow-hidden"
      style={{ background: PANEL, border: '1px solid ' + BORDER }}
    >
      {/* Header */}
      <div className="px-4 py-3 flex items-center justify-between"
        style={{ background: 'rgba(0,0,0,0.3)', borderBottom: '1px solid ' + BORDER }}>
        <div className="flex items-center gap-2">
          <Flame className="w-5 h-5" style={{ color: '#C0392B' }} />
          <h3 className="font-black text-sm" style={{ color: G, fontFamily: 'Barlow Condensed, sans-serif' }}>
            PK BATTLE
          </h3>
        </div>
        <div className="text-xs px-2 py-1 rounded-full"
          style={{
            background: isActive ? 'rgba(109,191,126,0.15)' : isEnded ? 'rgba(192,57,43,0.15)' : 'rgba(212,175,55,0.15)',
            color: isActive ? '#6DBF7E' : isEnded ? '#C0392B' : G,
            fontFamily: 'Barlow Condensed, sans-serif',
            fontWeight: 'bold',
          }}>
          {isActive ? '🟢 LIVE' : isEnded ? '🏁 ENDED' : '⏱️ PENDING'}
        </div>
      </div>

      {/* Battleground */}
      <div className="p-4 space-y-4">
        {/* Defender side */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 flex-1">
              <div className="relative w-8 h-8 shrink-0">
                <div className="absolute inset-0" style={{ clipPath: OCT, background: 'rgba(212,175,55,0.4)' }} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-black truncate" style={{ color: '#fff' }}>
                  {battle.defender_name || 'Defender'}
                </p>
                <p className="text-[10px] text-white/50">Defender</p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-lg font-black" style={{ color: G }}>{defTotal}</p>
              <p className="text-[10px] text-white/50">points</p>
            </div>
          </div>
          <div className="h-3 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.08)' }}>
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: defPercent + '%' }}
              transition={{ duration: 0.6, ease: 'easeOut' }}
              className="h-full rounded-full"
              style={{ background: 'linear-gradient(90deg, #C0392B, #D4AF37)' }}
            />
          </div>
        </div>

        {/* VS Badge */}
        <div className="flex items-center justify-center py-2">
          <div className="text-xs font-black px-3 py-1 rounded-full"
            style={{ background: 'rgba(212,175,55,0.12)', color: G, fontFamily: 'Barlow Condensed, sans-serif' }}>
            VS
          </div>
        </div>

        {/* Challenger side */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 flex-1">
              <div className="relative w-8 h-8 shrink-0">
                <div className="absolute inset-0" style={{ clipPath: OCT, background: 'rgba(212,175,55,0.3)' }} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-black truncate" style={{ color: '#fff' }}>
                  {battle.challenger_name || 'Challenger'}
                </p>
                <p className="text-[10px] text-white/50">Challenger</p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-lg font-black" style={{ color: G }}>{chalTotal}</p>
              <p className="text-[10px] text-white/50">points</p>
            </div>
          </div>
          <div className="h-3 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.08)' }}>
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: chalPercent + '%' }}
              transition={{ duration: 0.6, ease: 'easeOut' }}
              className="h-full rounded-full"
              style={{ background: 'linear-gradient(90deg, #D4AF37, #C9A84C)' }}
            />
          </div>
        </div>
      </div>

      {/* Winner announcement */}
      {isEnded && battle.winner_id && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="px-4 py-3 text-center"
          style={{ background: 'rgba(109,191,126,0.1)', borderTop: '1px solid rgba(109,191,126,0.2)' }}
        >
          <div className="flex items-center justify-center gap-2 mb-1">
            <Trophy className="w-4 h-4" style={{ color: '#6DBF7E' }} />
            <p className="text-xs font-black" style={{ color: '#6DBF7E', fontFamily: 'Barlow Condensed, sans-serif' }}>
              {battle.winner_id === battle.defender_id ? battle.defender_name : battle.challenger_name} WINS
            </p>
          </div>
        </motion.div>
      )}

      {/* Tip buttons */}
      {isActive && user && (
        <div className="px-4 py-3 space-y-2" style={{ background: 'rgba(0,0,0,0.2)', borderTop: '1px solid ' + BORDER }}>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={function() { setTipTarget(tipTarget === 'defender' ? null : 'defender'); }}
              style={{ fontSize: 12, fontWeight: 900, height: 32, borderRadius: 6, cursor: 'pointer', background: tipTarget === 'defender' ? 'rgba(192,57,43,0.35)' : 'rgba(192,57,43,0.2)', color: '#C0392B', border: '1px solid rgba(192,57,43,0.3)' }}>
              💰 Tip Defender
            </button>
            <button
              onClick={function() { setTipTarget(tipTarget === 'challenger' ? null : 'challenger'); }}
              style={{ fontSize: 12, fontWeight: 900, height: 32, borderRadius: 6, cursor: 'pointer', background: tipTarget === 'challenger' ? 'rgba(212,175,55,0.35)' : 'rgba(212,175,55,0.2)', color: '#D4AF37', border: '1px solid rgba(212,175,55,0.3)' }}>
              💛 Tip Challenger
            </button>
          </div>
          {tipTarget && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="grid grid-cols-3 gap-1.5"
            >
              {TIP_AMOUNTS_CENTS.map(function(cents) {
                return (
                  <button
                    key={cents}
                    onClick={function() { tipMutation.mutate({ side: tipTarget, amountCents: cents }); }}
                    disabled={tipMutation.isPending}
                    style={{ height: 28, fontSize: 11, fontWeight: 900, borderRadius: 6, cursor: 'pointer', background: tipTarget === 'defender' ? 'rgba(192,57,43,0.25)' : 'rgba(212,175,55,0.2)', color: tipTarget === 'defender' ? '#C0392B' : '#D4AF37', border: '1px solid ' + (tipTarget === 'defender' ? 'rgba(192,57,43,0.35)' : 'rgba(212,175,55,0.3)'), opacity: tipMutation.isPending ? 0.6 : 1 }}>
                    {'$' + (cents / 100).toFixed(2)}
                  </button>
                );
              })}
            </motion.div>
          )}
        </div>
      )}
    </motion.div>
  );
}
