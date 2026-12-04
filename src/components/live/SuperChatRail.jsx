import React, { useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { DollarSign } from 'lucide-react';
import { base44 } from '@/api/base44Client';

var TIER_COLORS = {
  1:   { bg: 'rgba(255,184,0,0.12)',  border: 'rgba(255,184,0,0.3)',  text: '#FFB800', badge: null },
  5:   { bg: 'rgba(255,184,0,0.15)', border: 'rgba(255,184,0,0.4)', text: '#FFB800', badge: null },
  10:  { bg: 'rgba(255,21,100,0.25)',   border: 'rgba(255,32,64,0.5)', text: '#FF2040', badge: null },
  20:  { bg: 'rgba(255,184,0,0.25)', border: 'rgba(255,184,0,0.5)', text: '#FFB800', badge: null },
  50:  { bg: 'rgba(255,140,0,0.28)', border: 'rgba(255,140,0,0.6)', text: '#FF8C00', badge: '🔥' },
  100: { bg: 'rgba(255,32,64,0.32)',  border: 'rgba(255,32,64,0.75)', text: '#FF2040', badge: '👑' },
};

function getTierStyle(amount) {
  if (amount >= 100) return TIER_COLORS[100];
  if (amount >= 50)  return TIER_COLORS[50];
  if (amount >= 20)  return TIER_COLORS[20];
  if (amount >= 10)  return TIER_COLORS[10];
  if (amount >= 5)   return TIER_COLORS[5];
  return TIER_COLORS[1];
}

var F = { fontFamily: 'Barlow Condensed, sans-serif' };

export default function SuperChatRail({ superchats: propSuperchats, roomId, currentUser }) {
  var railRef = useRef(null);

  var { data: fetchedMessages } = useQuery({
    queryKey: ['superchats', roomId],
    queryFn: function() {
      return base44.entities.Message.filter({ room_id: roomId, message_type: 'super_chat' }, '-created_date', 20);
    },
    enabled: !!roomId && !propSuperchats,
    refetchInterval: 8000,
  });

  var superchats = propSuperchats || (fetchedMessages ? fetchedMessages.map(function(m) {
    return {
      id: m.id,
      senderName: m.sender_name || m.sender_id || 'Viewer',
      amount: m.tip_amount || m.super_chat_amount || 0,
      message: m.content || '',
      emoji: m.emoji || '',
    };
  }) : []);

  useEffect(function() {
    if (railRef.current && superchats.length > 0) {
      railRef.current.scrollLeft = railRef.current.scrollWidth;
    }
  }, [superchats.length]);

  if (superchats.length === 0) return null;

  return (
    <div style={{
      background: 'rgba(0,0,0,0.5)',
      borderTop: '1px solid rgba(255,184,0,0.12)',
      padding: '6px 0',
      flexShrink: 0,
    }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 5, paddingLeft: 12, marginBottom: 5 }}>
        <DollarSign style={{ width: 10, height: 10, color: '#FFB800' }} />
        <span style={{ fontSize: 11, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#FFB800', ...F }}>
          Super Chats
        </span>
      </div>

      {/* Scrolling cards */}
      <div
        ref={railRef}
        style={{
          display: 'flex',
          gap: 6,
          overflowX: 'auto',
          paddingLeft: 12,
          paddingRight: 12,
          scrollbarWidth: 'none',
          msOverflowStyle: 'none',
        }}
      >
        <AnimatePresence initial={false}>
          {superchats.slice(-20).map(function(sc, i) {
            var tier = getTierStyle(sc.amount || 0);
            return (
              <motion.div
                key={sc.id || i}
                initial={{ opacity: 0, scale: 0.7, y: 10 }}
                animate={(sc.amount || 0) >= 100
                  ? { opacity: 1, scale: 1, y: 0, boxShadow: [`0 0 6px ${tier.border}`, `0 0 18px ${tier.border}`, `0 0 6px ${tier.border}`] }
                  : { opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.7 }}
                transition={{ type: 'spring', stiffness: 400, damping: 25,
                  boxShadow: (sc.amount || 0) >= 100 ? { duration: 1.5, repeat: Infinity } : undefined }}
                style={{
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '5px 10px',
                  borderRadius: 99,
                  background: tier.bg,
                  border: `1px solid ${tier.border}`,
                  maxWidth: sc.message ? 240 : 200,
                }}
              >
                {/* Tier badge */}
                {tier.badge && <span style={{ fontSize: 12, flexShrink: 0 }}>{tier.badge}</span>}
                {/* Avatar */}
                <div style={{
                  width: 20,
                  height: 20,
                  borderRadius: '50%',
                  background: 'rgba(255,255,255,0.15)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 10,
                  fontWeight: 900,
                  color: '#fff',
                  flexShrink: 0,
                  ...F,
                }}>
                  {(sc.senderName || '?')[0].toUpperCase()}
                </div>
                {/* Name + amount + message */}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 10, fontWeight: 900, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 80, ...F }}>
                    {sc.senderName || 'Someone'}
                  </div>
                  {(sc.amount || 0) > 0 && (
                    <div style={{ fontSize: 11, fontWeight: 900, color: tier.text, ...F }}>
                      ${sc.amount}
                    </div>
                  )}
                  {sc.message && (
                    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 120, marginTop: 1, ...F }}>
                      {sc.message.slice(0, 40)}{sc.message.length > 40 ? '…' : ''}
                    </div>
                  )}
                </div>
                {/* Emoji */}
                {sc.emoji && <span style={{ fontSize: 14, flexShrink: 0 }}>{sc.emoji}</span>}
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}